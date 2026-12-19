import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
const file = process.argv[2]!;
const b = await chromium.launch({ channel: "chrome", headless: false });
const errs: string[] = [];
try {
  for (const [w, h, name, rm] of [[1440, 900, "report-1440", false], [360, 780, "report-360", false], [360, 780, "report-360-reduced", true]] as const) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, reducedMotion: rm ? "reduce" : "no-preference", offline: true });
    const p = await ctx.newPage();
    p.on("console", (m) => { if (m.type() === "error") errs.push(`${name}: ${m.text()}`); });
    p.on("pageerror", (e) => errs.push(`${name}: ${e.message}`));
    p.on("request", (r) => { if (!r.url().startsWith("file:") && !r.url().startsWith("data:")) errs.push(`${name}: network ${r.url()}`); });
    await p.goto(pathToFileURL(file).href);
    await p.waitForTimeout(rm ? 300 : 22000);
    const ov = await p.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    console.log(name, "overflow", ov, "reveal hidden", await p.locator("#reveal").isHidden());
    await p.screenshot({ path: `/tmp/intentos-shots/bench/${name}-top.png` });
    await p.screenshot({ path: `/tmp/intentos-shots/bench/${name}-full.png`, fullPage: true });
    await ctx.close();
  }
} finally { await b.close(); }
console.log("errors", errs);
