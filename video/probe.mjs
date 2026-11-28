// Reads today's live recommendations from the deployed app, so the voiceover quotes real numbers.
import { chromium } from "/Users/avishasrivastava/moss-and-moon/node_modules/playwright/index.mjs";
import { writeFileSync } from "node:fs";
const U = process.env.U ?? "https://delay-button.vercel.app";
const b = await chromium.launch({ channel: "chrome" });
const read = async (tz, setup) => {
  const ctx = await b.newContext({ timezoneId: tz, viewport: { width: 1280, height: 720 } });
  const p = await ctx.newPage();
  await p.goto(U); await p.waitForSelector(".summary", { timeout: 20000 });
  if (setup) await setup(p);
  const r = await p.evaluate(() => ({
    now: document.querySelector(".now-row")?.innerText,
    summary: document.querySelector(".summary")?.innerText,
    cards: [...document.querySelectorAll(".appliance")].map((a) => ({ name: a.querySelector("h3").innerText.trim(), press: a.querySelector(".button-face")?.innerText, when: a.querySelector(".when")?.innerText, saving: a.querySelector(".saving")?.innerText })),
  }));
  await ctx.close(); return r;
};
const grid = await read("Europe/London", null);
const solar = await read("Europe/Madrid", async (p) => { await p.click("[data-mode=solar]"); await p.waitForTimeout(4000); });
writeFileSync("video/plan.json", JSON.stringify({ grid, solar }, null, 1));
console.log(JSON.stringify({ grid, solar }, null, 1));
await b.close();
