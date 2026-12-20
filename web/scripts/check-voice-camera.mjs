// Drives the refiner UI in real Chrome with fake camera and mic. Usage: BASE_URL=http://localhost:5341 node web/scripts/check-voice-camera.mjs
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";

const BASE = process.env.BASE_URL ?? "http://localhost:5341";
const SHOT = process.env.SHOT ?? "/tmp/intentos-voice-camera.png";
const assert = (ok, msg) => {
  if (!ok) throw new Error(`FAILED: ${msg}`);
  console.log(`ok - ${msg}`);
};

const browser = await chromium.launch({
  headless: false,
  channel: "chrome",
  args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"],
});
const context = await browser.newContext({ viewport: null, permissions: ["camera", "microphone"] });
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
// Every paid provider call asks for consent first; accept it as a user would.
page.on("dialog", (d) => d.accept());
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
let signBody = null;
page.on("request", (r) => r.url().endsWith("/api/sign") && (signBody = JSON.parse(r.postData() ?? "{}")));

try {
  await page.goto(BASE);
  await page.getByLabel("Your name").fill("Tester");
  await page.getByRole("button", { name: /start|continue|enter|go/i }).first().click();

  const gemini = page.getByRole("radio", { name: "Gemini" });
  await gemini.waitFor();
  await page.waitForFunction(() => !document.querySelector('input[value="gemini"]')?.disabled, null, { timeout: 10000 });
  assert(await gemini.isEnabled(), "Gemini engine is selectable when the server reports it");

  await page.getByRole("button", { name: "Turn camera on" }).click();
  await page.waitForFunction(() => (document.querySelector(".camera-view video")?.videoWidth ?? 0) > 0, null, { timeout: 10000 });
  assert(true, "camera preview is playing");
  await page.getByText(/Gesture shortcuts are on|could not load/).waitFor({ timeout: 45000 });
  const gestureText = await page.locator(".camera-body p.muted").first().innerText();
  assert(/are on/.test(gestureText), `MediaPipe gesture recognizer loaded from CDN (${gestureText.slice(0, 40)})`);

  await page.getByRole("button", { name: "Read my sign with Gemini" }).click();
  await page.locator(".sign-result").getByText("Gemini suggests").waitFor({ timeout: 15000 });
  assert(signBody?.frames?.length === 4 && signBody.frames.every((f) => /^[A-Za-z0-9+/]+=*$/.test(f) && f.length > 1000), "four base64 JPEG frames were sent to /api/sign");
  const transcript = page.locator("#transcript");
  assert((await transcript.inputValue()) === "", "a sign reading is not added until the user chooses it");
  await page.getByRole("button", { name: "Add “thank you”" }).click();
  assert((await transcript.inputValue()) === "thank you", "choosing the suggestion adds it to the request");

  await page.keyboard.press("Control+m");
  await page.locator(".mic-status").getByText(/^Recording/).waitFor({ timeout: 8000 });
  assert(true, "Control+M starts recording");
  await page.waitForTimeout(1500);
  await page.keyboard.press("Control+m");
  await page.locator(".mic-status").getByText(/^Heard:/).waitFor({ timeout: 15000 });
  const afterMic = await transcript.inputValue();
  assert(afterMic.startsWith("thank you ") && afterMic.length > "thank you ".length, "Control+M stops, and the transcription is appended and announced");

  await gemini.check();
  await page.getByRole("button", { name: "Refine", exact: true }).click();
  await page.locator(".engine-used").getByText(/Answered by Gemini on Google AI Studio/).waitFor({ timeout: 15000 });
  assert(true, "refining with Gemini reports Gemini as the engine");

  const read = page.getByRole("button", { name: "Read result aloud" });
  await read.click();
  await page.getByRole("button", { name: "Stop reading" }).waitFor({ timeout: 10000 });
  await page.keyboard.press("Escape");
  await read.waitFor({ timeout: 5000 });
  assert(true, "read-aloud plays and Escape stops it");

  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  const serious = axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  for (const v of serious) console.log(`axe ${v.impact}: ${v.id} ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
  assert(serious.length === 0, "no serious or critical axe violations with camera and result showing");

  await page.screenshot({ path: SHOT, fullPage: true });
  const real = errors.filter((e) => !/favicon/.test(e) && !/^INFO: Created TensorFlow Lite/.test(e));
  assert(real.length === 0, `no page errors${real.length ? `: ${real.join(" | ")}` : ""}`);
} catch (e) {
  await page.screenshot({ path: SHOT, fullPage: true }).catch(() => {});
  const used = await page.locator(".engine-used, .inline-error, [role=alert]").allInnerTexts().catch(() => []);
  console.log(`page said: ${used.join(" | ")}; screenshot at ${SHOT}`);
  throw e;
} finally {
  await browser.close();
}
