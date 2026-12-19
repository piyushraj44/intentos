import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";

const BASE = process.env.PLAYTEST_URL ?? "http://localhost:8787";
const SHOTS = process.env.SHOTS ?? "/tmp/intentos-shots/edge";
const CODE = process.env.OPERATOR_CODE ?? readFileSync(new URL("../.dev.vars", import.meta.url), "utf8").match(/OPERATOR_CODE=(.+)/)[1].trim();
const ENGLISH = "I can't see where to save the match";
const BENGALI = "শুধু একটা তারা দেখছি, সেভ কোথায়?";
mkdirSync(SHOTS, { recursive: true });

const log = [];
const step = (s) => {
  log.push(`${new Date().toISOString()} ${s}`);
  console.log(s);
};
const started = Date.now();

const browser = await chromium.launch({ channel: "chrome", headless: process.env.HEADLESS === "1", args: ["--window-size=1440,1000"] });
const consoleErrors = [];
const watch = (page, name) => {
  page.on("console", (m) => m.type() === "error" && consoleErrors.push(`${name}: ${m.text()}`));
  page.on("pageerror", (e) => consoleErrors.push(`${name}: ${e.message}`));
  page.on("response", (r) => r.status() >= 400 && consoleErrors.push(`${name}: HTTP ${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`));
};
try {
  const hostCtx = await browser.newContext({ viewport: null });
  const host = await hostCtx.newPage();
  watch(host, "host");
  await host.goto(`${BASE}/playtest/`);
  await host.getByRole("heading", { name: "Can someone try this?" }).waitFor();
  await host.screenshot({ path: `${SHOTS}/01-host-setup.png`, fullPage: true });
  step("host setup page loaded");

  await host.locator("#operator-code").fill("wrong-code-123");
  await host.getByRole("button", { name: "Create test room" }).click();
  await host.getByText("That access code is not right.").waitFor();
  step("wrong operator code rejected in UI");
  await host.locator("#operator-code").fill(CODE);
  await host.getByRole("button", { name: "Create test room" }).click();
  await host.getByRole("heading", { name: "Invite a tester" }).waitFor();
  await host.getByText("Waiting for the first tester").first().waitFor();
  await host.waitForTimeout(800);
  await host.screenshot({ path: `${SHOTS}/02-host-empty-room.png` });
  const hostFrame = host.frames().find((f) => f !== host.mainFrame());
  const geo = await hostFrame.evaluate(() => { const h1 = document.querySelector("h1"); return { innerWidth, sw: h1.scrollWidth, cw: h1.clientWidth, docSw: document.documentElement.scrollWidth }; });
  step(`host preview frame geometry ${JSON.stringify(geo)}`);
  if (geo.innerWidth !== 360 || geo.sw > geo.cw || geo.docSw > 360) throw new Error("host preview frame is not laid out at 360 px or its heading overflows");
  const joinUrl = await host.locator("input.link").inputValue();
  step(`room created, join link path ${new URL(joinUrl).pathname}`);
  if (!joinUrl.includes("/playtest/join#")) throw new Error("join link has wrong shape");

  const phone = { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
  const aCtx = await browser.newContext(phone);
  const a = await aCtx.newPage();
  watch(a, "guestA");
  await a.goto(joinUrl);
  await a.getByRole("button", { name: "Start" }).waitFor();
  if (new URL(a.url()).hash) throw new Error("invite token left in the address bar");
  await a.screenshot({ path: `${SHOTS}/03-guest-consent-360.png` });
  await a.getByRole("button", { name: "Start" }).click();
  const af = a.frameLocator("iframe.site-frame");
  await af.locator('[data-row="m4"]').first().waitFor();
  await a.waitForTimeout(600);
  await a.screenshot({ path: `${SHOTS}/04-guest-task-360.png` });
  step("guest A joined by link");

  const rowA = af.locator('[data-row="m4"]').first();
  const box = await rowA.boundingBox();
  await rowA.click({ position: { x: 12, y: Math.min(10, box.height / 2) } });
  await a.waitForTimeout(300);
  await rowA.click({ position: { x: 20, y: Math.min(14, box.height / 2) } });
  step("guest A tapped the 4 PM row twice without hitting save");
  await a.getByRole("button", { name: "This confused me" }).click();
  await a.getByText("Tap the part of the page that confused you.").waitFor();
  await a.screenshot({ path: `${SHOTS}/05-guest-point-mode-360.png` });
  await af.locator('[data-act="primary"][data-target="m4"]').click();
  await a.getByRole("dialog").waitFor();
  await a.getByRole("textbox").fill(ENGLISH);
  await a.screenshot({ path: `${SHOTS}/06-guest-note-sheet-360.png` });
  await a.getByRole("button", { name: "Send note" }).click();
  await a.getByText("Thanks. Your note was sent.").waitFor();
  step("guest A pointed at the save control and sent an English note");

  const bCtx = await browser.newContext(phone);
  const b = await bCtx.newPage();
  watch(b, "guestB");
  await b.goto(joinUrl);
  await b.getByRole("button", { name: "Start" }).click();
  const bf = b.frameLocator("iframe.site-frame");
  await bf.locator('[data-row="m4"]').first().waitFor();
  await bf.locator('[data-row="m4"]').first().click({ position: { x: 14, y: 10 } });
  await b.getByRole("button", { name: "This confused me" }).click();
  await bf.locator('[data-row="m4"]').first().click({ position: { x: 30, y: 12 } });
  await b.getByRole("dialog").waitFor();
  await b.getByRole("textbox").fill(BENGALI);
  await b.getByRole("button", { name: "Send note" }).click();
  await b.getByText("Thanks. Your note was sent.").waitFor();
  await b.getByRole("button", { name: "I can't do it" }).click();
  step("guest B missed, pointed at the row, sent a Bengali note and gave up");

  await host.getByText(BENGALI).first().waitFor({ timeout: 10_000 });
  await host.getByText(ENGLISH).first().waitFor();
  await host.waitForTimeout(800);
  await host.screenshot({ path: `${SHOTS}/07-host-live-evidence.png` });
  step("host received both notes live");

  await host.getByRole("button", { name: "Find the problem" }).click();
  await host.getByRole("heading", { name: "Smallest change that fits the evidence" }).waitFor({ timeout: 20_000 });
  await host.waitForTimeout(1200);
  await host.locator(".hypothesis").scrollIntoViewIfNeeded();
  await host.screenshot({ path: `${SHOTS}/08-host-diagnosis.png` });
  const aiLine = await host.locator(".ai-line").innerText();
  step(`analysis: ${aiLine.replace(/\s+/g, " ")}`);
  const confirm = host.locator(".confirm");
  if (await confirm.count()) {
    await confirm.first().getByRole("button", { name: "Could not tell what a control does" }).click();
    await host.waitForTimeout(1200);
    step("host confirmed the abstained Bengali note by hand");
  }
  const changeTitle = await host.locator(".change-title").innerText();
  step(`suggested change: ${changeTitle}`);
  await host.locator(".change").scrollIntoViewIfNeeded();
  await host.waitForTimeout(600);
  await host.screenshot({ path: `${SHOTS}/09-host-change.png` });
  await host.locator(".why").first().evaluate((d) => (d.open = true));
  await host.locator(".why").first().scrollIntoViewIfNeeded();
  await host.screenshot({ path: `${SHOTS}/09b-host-why.png` });
  await host.getByRole("button", { name: "Approve and send to testers" }).click();
  await host.getByText("v1").first().waitFor();
  step("host approved the change");

  await a.getByText("The page was just updated. Please try the task again.").waitFor({ timeout: 10_000 });
  await a.waitForTimeout(500);
  await a.screenshot({ path: `${SHOTS}/10-guest-updated-360.png` });
  step("guest A received v1");
  await af.locator('[data-act="primary"][data-target="m4"]').click();
  await a.getByText("Done. You finished the task.").waitFor();
  await a.screenshot({ path: `${SHOTS}/11-guest-success-360.png` });
  step("guest A retried on v1 and reached the goal");

  await host.getByRole("heading", { name: "Retested" }).waitFor();
  await host.waitForTimeout(1200);
  await host.getByRole("heading", { name: "Retested" }).scrollIntoViewIfNeeded();
  await host.screenshot({ path: `${SHOTS}/12-host-retested.png` });
  const attempts = await host.evaluate(async () => {
    const s = JSON.parse(sessionStorage.getItem("intentos.host"));
    const r = await fetch(`/api/rooms/${s.roomId}/state`, { headers: { authorization: `Bearer ${s.hostToken}` } });
    return (await r.json()).attempts.map((a) => `${a.session.slice(0, 4)} v${a.rev} ${a.outcome} a${a.actions} m${a.misses} ${a.durationMs ?? "-"}ms`);
  });
  step(`server attempts: ${attempts.join(" | ")}`);
  const retest = await host.locator("table.results").first().innerText();
  step(`retested table: ${retest.replace(/\s+/g, " ")}`);

  const [download] = await Promise.all([host.waitForEvent("download"), host.getByRole("button", { name: "Download approved change (JSON)" }).click()]);
  const exportPath = `${SHOTS}/export.json`;
  await download.saveAs(exportPath);
  const exp = JSON.parse(readFileSync(exportPath, "utf8"));
  step(`exported patch ${exp.patch.id}, base digest ${exp.base.digest.slice(0, 12)}`);

  await host.getByRole("button", { name: "Undo last change" }).click();
  await a.getByText("The page was just updated. Please try the task again.").waitFor({ timeout: 10_000 });
  await host.waitForTimeout(800);
  await host.screenshot({ path: `${SHOTS}/13-host-after-undo.png` });
  const pressed = await af.locator('[data-act="primary"][data-target="m4"]').getAttribute("class");
  step(`undo broadcast; guest control classes now: ${pressed}`);
  await a.screenshot({ path: `${SHOTS}/14-guest-after-undo-360.png` });

  await b.getByRole("button", { name: "Leave" }).click();
  await b.getByText("Thanks for helping").waitFor();
  await host.waitForTimeout(800);
  const bengaliLeft = await host.getByText(BENGALI).count();
  step(`guest B left; Bengali note still shown on host: ${bengaliLeft > 0}`);

  const shopPath = `${SHOTS}/sample-shop.json`;
  const { SAMPLE_SHOP } = await import("../../../packages/contracts/src/fixtures.ts");
  writeFileSync(shopPath, JSON.stringify({ format: "intentos.playtest.v1", spec: { ...SAMPLE_SHOP, locked: [] }, goal: { id: "filter-cold", text: "Find the cold drinks", kind: "filtered", filterId: "cold" } }));
  const h2Ctx = await browser.newContext({ viewport: null });
  const h2 = await h2Ctx.newPage();
  watch(h2, "host2");
  await h2.goto(`${BASE}/playtest/`);
  await h2.locator("#spec-file").setInputFiles(shopPath);
  await h2.getByText("Loaded sample-shop.json.").waitFor();
  const preselected = await h2.locator("#goal-select option:checked").textContent();
  if (preselected !== "Show only cold drinks.") throw new Error(`studio share file goal not kept: ${preselected}`);
  await h2.screenshot({ path: `${SHOTS}/15-host-upload-shop.png` });
  await h2.locator("#operator-code").fill(CODE);
  await h2.getByRole("button", { name: "Create test room" }).click();
  await h2.getByRole("heading", { name: "Invite a tester" }).waitFor();
  step("uploaded a studio share file; its filter goal was kept; created a second room");
  h2.once("dialog", (d) => d.accept());
  await h2.getByRole("button", { name: "Close room and delete data" }).click();
  await h2.getByRole("heading", { name: "Room closed" }).waitFor();
  step("host closed the second room");

  step(`console errors: ${consoleErrors.length ? consoleErrors.join(" | ") : "none"}`);
  step(`elapsed ${((Date.now() - started) / 1000).toFixed(1)} s`);
  writeFileSync(`${SHOTS}/journey-log.txt`, log.join("\n") + "\n");
} finally {
  await browser.close();
}
