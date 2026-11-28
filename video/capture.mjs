// Records the Delay Button demo from the live site. It reads today's real recommendations first,
// writes the voiceover around them (macOS `say`), then records each scene paced to its line.
import { chromium } from "/Users/avishasrivastava/moss-and-moon/node_modules/playwright/index.mjs";
import { execFileSync } from "node:child_process";
import { writeFileSync, mkdirSync, rmSync } from "node:fs";

const U = process.env.U ?? "https://delay-button.vercel.app";
const GAP = 0.6;
const VIEW = { width: 1280, height: 720 };
const dur = (f) => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString());
const b = await chromium.launch({ channel: "chrome" });

const spoken = (press) => press === "Start now" ? "start now" : press.replace(/(\d+)h/, (_, h) => `${h} ${h === "1" ? "hour" : "hours"}`).replace(/(\d+)m/, "$1 minutes");
const num = (s, re) => (s.match(re) ?? [])[1];

async function readPage(p) {
  return p.evaluate(() => ({
    now: document.querySelector(".now-row")?.innerText ?? "",
    summary: document.querySelector(".summary")?.innerText ?? "",
    cards: [...document.querySelectorAll(".appliance")].map((a) => ({ press: a.querySelector(".button-face")?.innerText ?? "", saving: a.querySelector(".saving")?.innerText ?? "", when: a.querySelector(".when")?.innerText ?? "" })),
  }));
}

// ---- 1. probe the numbers ----
const probe = async (tz, setup) => {
  const ctx = await b.newContext({ timezoneId: tz, viewport: VIEW });
  const p = await ctx.newPage();
  await p.goto(U); await p.waitForSelector(".summary", { timeout: 20000 });
  if (setup) await setup(p);
  const r = await readPage(p); await ctx.close(); return r;
};
const g = await probe("Europe/London");
const s = await probe("Europe/Madrid", async (p) => { await p.click("[data-mode=solar]"); await p.waitForSelector(".summary .huge", { timeout: 20000 }); await p.waitForTimeout(1500); });

const gNow = num(g.now, /London\s+(\d+)/), gMin = num(g.now, /48h\s+(\d+)/);
const dish = g.cards[0];
const dishPct = num(dish.saving, /\((\d+)%\)/), dishYear = num(dish.saving, /·\s*([\d.]+ k?g) a year/);
const yearly = num(g.summary, /for a year\s+([\d.]+ k?g)/), km = num(g.summary, /driving (\d+) km/);
const washer = s.cards[1];
const washerPct = Number(num(washer.saving, /\((\d+)%\)/) ?? 0);
const kgWord = (x) => x?.replace(" kg", " kilograms").replace(/ g$/, " grams");

const lines = [
  "Almost every dishwasher, washing machine and E V charger already has a Delay button. Almost nobody uses it, because nobody knows what to set it to. Delay Button tells you.",
  `This is the live carbon intensity forecast for London, for the next forty-eight hours, from Britain's National Energy System Operator. Right now the grid is at ${gNow} grams of C O 2 per kilowatt hour. At its cleanest, it drops to ${gMin}.`,
  "Tell it what you're running and when it has to be done. For each appliance, it tries every delay your machine actually offers that still finishes in time, and picks the cleanest.",
  `So for the dishwasher, done by seven a.m., press: delay ${spoken(dish.press).replace(/^delay /i, "")}. That cuts its emissions by ${dishPct} percent, about ${kgWord(dishYear)} of C O 2 a year.`,
  `Across the house, that's ${kgWord(yearly)} a year, like not driving ${km} kilometres in a petrol car, from a button you already own.`,
  "Everything is editable: energy per run, run time, deadline, and the delay steps your machine allows. Add an E V charge, and the plan updates instantly.",
  `No British grid data where you live? Switch to rooftop solar. It uses the sunshine forecast for your town and panel size. In Madrid, the washing machine moves to ${washer.when.includes("tomorrow") ? "tomorrow" : "today"} at midday, and runs ${washerPct >= 95 ? "entirely" : `${washerPct} percent more`} on your own panels.`,
  "It's honest about its limits. Forecasts change, savings are estimates, and it tells you when starting now is already best. No account, no server. Your settings stay on your device.",
  "Delay Button. The cleanest kilowatt hour is the one you run at the right time. Try it at delay button dot vercel dot app.",
];
writeFileSync("video/lines.txt", lines.join("\n") + "\n");
lines.forEach((l, i) => execFileSync("say", ["-v", "Samantha", "-r", "178", "-o", `video/vo${String(i + 1).padStart(2, "0")}.aiff`, l]));
const scene = (i) => (dur(`video/vo${String(i).padStart(2, "0")}.aiff`) + GAP) * 1000;

// ---- 2. record ----
async function screencast(page, dir) {
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  cdp.on("Page.screencastFrame", async (f) => {
    const name = `${dir}/f${String(frames.length).padStart(5, "0")}.jpg`;
    writeFileSync(name, Buffer.from(f.data, "base64"));
    frames.push({ name, t: f.metadata.timestamp });
    await cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 90, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
  return async () => { await cdp.send("Page.stopScreencast").catch(() => {}); writeFileSync(`${dir}/frames.json`, JSON.stringify(frames)); return frames; };
}
const smooth = (p, sel, block = "center") => p.evaluate(([sel, block]) => document.querySelector(sel)?.scrollIntoView({ behavior: "smooth", block }), [sel, block]);
const scrollY = (p, y) => p.evaluate((y) => window.scrollTo({ top: y, behavior: "smooth" }), y);
const spot = (p, sel) => p.evaluate((sel) => {
  document.querySelectorAll(".spot").forEach((e) => e.classList.remove("spot"));
  if (sel) document.querySelector(sel)?.classList.add("spot");
}, sel);
const SPOT_CSS = ".spot{outline:4px solid #4ade80!important;outline-offset:4px;border-radius:20px;transition:outline .3s} *{scroll-behavior:auto}";

const marks = {};
async function record(tz, dir, run) {
  const ctx = await b.newContext({ timezoneId: tz, viewport: VIEW, deviceScaleFactor: 1.5, colorScheme: "dark" });
  const p = await ctx.newPage();
  await p.goto(U); await p.waitForSelector(".summary", { timeout: 20000 }); await p.addStyleTag({ content: SPOT_CSS });
  await p.waitForTimeout(800);
  const stop = await screencast(p, dir);
  const t0 = Date.now();
  const hold = async (i, start) => { const left = scene(i) - (Date.now() - start); if (left > 0) await p.waitForTimeout(left); };
  await run(p, (i) => (marks[i] = { dir, t: (Date.now() - t0) / 1000 }), hold);
  marks[`${dir}-end`] = (Date.now() - t0) / 1000;
  const frames = await stop();
  marks[`${dir}-t0`] = t0 / 1000;
  const after = await readPage(p);
  await ctx.close();
  return { frames: frames.length, after };
}

const A = await record("Europe/London", "video/raw-a", async (p, mark, hold) => {
  let t = Date.now(); mark(2); await p.waitForTimeout(1600); await smooth(p, ".setup", "start"); await p.waitForTimeout(1800); await spot(p, ".chart"); await hold(2, t);
  t = Date.now(); mark(3); await spot(p, null); await smooth(p, ".appliances", "start"); await hold(3, t);
  t = Date.now(); mark(4); await spot(p, ".appliance:nth-of-type(1)"); await hold(4, t);
  t = Date.now(); mark(5); await spot(p, null); await smooth(p, ".summary", "center"); await p.waitForTimeout(700); await spot(p, ".summary"); await hold(5, t);
  t = Date.now(); mark(6); await spot(p, null); await smooth(p, ".appliances", "start"); await p.waitForTimeout(800);
  await p.click("[data-edit=dishwasher]"); await p.waitForTimeout(1600);
  await p.selectOption(".edit select[name=deadlineHour]", "8"); await p.waitForTimeout(1400);
  await p.click("[data-edit=dishwasher]"); await p.waitForTimeout(700);
  await p.click(".add summary"); await p.waitForTimeout(700); await smooth(p, ".add", "center"); await p.waitForTimeout(900);
  await p.click("[data-preset='3']"); await p.waitForTimeout(500); await smooth(p, ".appliance:nth-of-type(4)", "center"); await p.waitForTimeout(300); await spot(p, ".appliance:nth-of-type(4)");
  await hold(6, t);
});
const B = await record("Europe/Madrid", "video/raw-b", async (p, mark, hold) => {
  let t = Date.now(); mark(7); await smooth(p, ".setup", "start"); await p.waitForTimeout(900);
  await p.click("[data-mode=solar]"); await p.waitForSelector(".summary .huge", { timeout: 20000 }); await p.waitForTimeout(2200);
  await smooth(p, ".appliances", "start"); await p.waitForTimeout(900); await spot(p, ".appliance:nth-of-type(2)"); await hold(7, t);
  t = Date.now(); mark(8); await spot(p, null); await smooth(p, ".about", "start"); await hold(8, t);
});
writeFileSync("video/marks.json", JSON.stringify(marks, null, 1));
console.log(JSON.stringify({ lines, A: A.frames, B: B.frames, check: { dishPress: dish.press, solarWasher: washer.saving } }, null, 1));
await b.close();
