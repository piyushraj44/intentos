import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import type { GateResult } from "./gates";

export interface BrowserTarget {
  primaryTarget: string;
  filterId?: string;
}

export interface BrowserOutcome {
  gate: GateResult;
  screenshot: Buffer | null;
  chromeVersion: string | null;
  wallMs: number;
}

export async function browserGate(html: string, target: BrowserTarget | null): Promise<BrowserOutcome> {
  const t0 = performance.now();
  const dir = await mkdtemp(path.join(tmpdir(), "intentos-bench-"));
  const file = path.join(dir, "index.html");
  await writeFile(file, html);
  const problems: string[] = [];
  let screenshot: Buffer | null = null;
  let chromeVersion: string | null = null;
  const browser = await chromium.launch({ channel: "chrome", headless: true, timeout: 20_000 });
  try {
    chromeVersion = browser.version();
    const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 1, offline: true });
    const page = await ctx.newPage();
    page.on("console", (m) => {
      if (m.type() === "error") problems.push(`console error: ${m.text().slice(0, 200)}`);
    });
    page.on("pageerror", (e) => problems.push(`page error: ${e.message.slice(0, 200)}`));
    await page.goto(pathToFileURL(file).href, { waitUntil: "load", timeout: 10_000 });
    const overflow = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    if (overflow.sw > overflow.cw) problems.push(`horizontal overflow at 360 px: scrollWidth ${overflow.sw} > ${overflow.cw}`);
    if (target) {
      if (target.filterId) {
        const f = page.locator(`[data-act='filter'][data-filter='${target.filterId}']`).first();
        if ((await f.count()) === 0) problems.push(`filter control ${target.filterId} not found in the page`);
        else {
          await f.click({ timeout: 3000 });
          if ((await f.getAttribute("aria-pressed")) !== "true") problems.push("filter control did not report pressed after a click");
        }
      }
      const sel = target.primaryTarget ? `[data-act='primary'][data-target='${target.primaryTarget}']` : "[data-act='primary']";
      const b = page.locator(sel).first();
      if ((await b.count()) === 0) problems.push(`primary action control not found (${sel})`);
      else {
        await b.click({ timeout: 3000 });
        const pressed = await b.getAttribute("aria-pressed");
        const rsvp = target.primaryTarget ? true : await page.locator("[data-rsvp-done]").first().isVisible();
        if (pressed !== "true" && !rsvp) problems.push("primary action did not change state after a click");
        if (!target.primaryTarget && !rsvp) problems.push("RSVP confirmation did not appear after a click");
      }
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    screenshot = await page.screenshot({ fullPage: true, timeout: 10_000 });
    await ctx.close();
  } catch (e) {
    problems.push(`browser check could not complete: ${(e as Error).message.split("\n")[0]!.slice(0, 200)}`);
  } finally {
    await browser.close();
    await rm(dir, { recursive: true, force: true });
  }
  return { gate: { id: "browser", pass: problems.length === 0, detail: problems }, screenshot, chromeVersion, wallMs: Math.round(performance.now() - t0) };
}
