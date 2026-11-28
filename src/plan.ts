// Delay Button's planner. Pure functions: given a forecast and an appliance, find the delay setting
// (in the steps your machine actually offers) that makes the run cleanest, and how much it saves.

export type Slot = { start: number; end: number; value: number };
// Grid mode: value = gCO2 per kWh for that half hour.
// Solar mode: value = kW your panels are expected to produce in that slot.

export type Appliance = {
  id: string;
  name: string;
  icon: string;
  kwh: number; // energy per run
  minutes: number; // how long a run takes
  deadlineHour: number | null; // must be finished by this local hour (0–23); null = within 24h
  delayStep: number; // hours between delay settings on the machine (usually 1)
  maxDelay: number; // longest delay the machine allows, in hours
  runsPerWeek: number;
};

export type Choice = {
  delayHours: number;
  start: number;
  end: number;
  score: number; // grid: grams CO2 for the run; solar: kWh bought from the grid
};

export type Plan = {
  appliance: Appliance;
  now: Choice;
  best: Choice;
  options: Choice[];
  saved: number; // grid: grams; solar: kWh of grid electricity avoided
  savedPct: number;
  yearly: number; // saved × runs per year (grams or kWh)
};

const HOUR = 3_600_000;

/** Weighted average of slot values over [start, end): how the run overlaps each slot. */
export function overlapProfile(slots: Slot[], start: number, end: number): { slot: Slot; hours: number }[] {
  const out: { slot: Slot; hours: number }[] = [];
  for (const s of slots) {
    const a = Math.max(s.start, start), b = Math.min(s.end, end);
    if (b > a) out.push({ slot: s, hours: (b - a) / HOUR });
  }
  return out;
}

/** Grams of CO2 for a run that draws power evenly over [start, end). Null if the forecast doesn't cover it. */
export function gridGrams(slots: Slot[], kwh: number, start: number, end: number): number | null {
  const parts = overlapProfile(slots, start, end);
  const covered = parts.reduce((s, p) => s + p.hours, 0);
  const runH = (end - start) / HOUR;
  if (covered < runH - 1e-6) return null;
  return parts.reduce((g, p) => g + (kwh * p.hours) / runH * p.slot.value, 0);
}

/**
 * kWh you'd have to buy from the grid for a run, given your panels' forecast output (kW per slot)
 * and a steady background household load that the panels cover first.
 */
export function solarGridKwh(slots: Slot[], kwh: number, start: number, end: number, baseLoadKw = 0.3): number | null {
  const parts = overlapProfile(slots, start, end);
  const covered = parts.reduce((s, p) => s + p.hours, 0);
  const runH = (end - start) / HOUR;
  if (covered < runH - 1e-6) return null;
  const powerKw = kwh / runH;
  return parts.reduce((sum, p) => {
    const spare = Math.max(0, p.slot.value - baseLoadKw);
    return sum + Math.max(0, powerKw - spare) * p.hours;
  }, 0);
}

/** The latest allowed finish time, from a local "done by" hour. */
export function deadlineFrom(now: number, deadlineHour: number | null, tzOffsetMin = new Date(now).getTimezoneOffset()): number {
  if (deadlineHour === null) return now + 24 * HOUR;
  const local = new Date(now - tzOffsetMin * 60_000);
  const target = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), deadlineHour) + tzOffsetMin * 60_000;
  // "done by 7am" means the next 7am; if that's less than one run away, it means tomorrow's
  return target <= now ? target + 24 * HOUR : target;
}

export function planAppliance(a: Appliance, slots: Slot[], mode: 'grid' | 'solar', now: number, opts: { tzOffsetMin?: number; baseLoadKw?: number } = {}): Plan | null {
  const runMs = a.minutes * 60_000;
  let deadline = deadlineFrom(now, a.deadlineHour, opts.tzOffsetMin);
  if (deadline < now + runMs) deadline += 24 * HOUR;
  const score = (start: number) =>
    mode === 'grid' ? gridGrams(slots, a.kwh, start, start + runMs) : solarGridKwh(slots, a.kwh, start, start + runMs, opts.baseLoadKw);
  const options: Choice[] = [];
  for (let d = 0; d <= a.maxDelay + 1e-9; d += a.delayStep) {
    const start = now + d * HOUR, end = start + runMs;
    if (end > deadline) break;
    const s = score(start);
    if (s === null) break;
    options.push({ delayHours: Math.round(d * 100) / 100, start, end, score: s });
  }
  const first = options[0];
  if (!first) return null;
  // the cleanest option; on a tie, the earliest (less waiting for the same benefit)
  const best = options.reduce((b, o) => (o.score < b.score - 1e-9 ? o : b), first);
  const saved = first.score - best.score;
  return {
    appliance: a,
    now: first,
    best,
    options,
    saved,
    savedPct: first.score > 0 ? saved / first.score : 0,
    yearly: saved * a.runsPerWeek * 52,
  };
}

/** Human delay label for the machine's display. */
export function delayLabel(hours: number): string {
  if (hours === 0) return 'Start now';
  const h = Math.floor(hours), m = Math.round((hours - h) * 60);
  return `Delay ${h ? `${h}h` : ''}${m ? ` ${m}m` : ''}`.trim();
}

/** Kilometres in an average petrol car that emit the same CO2 (UK government factor ≈ 0.164 kg/km, 2024). */
export const kmDriven = (grams: number) => grams / 164;

export const DEFAULT_APPLIANCES: Appliance[] = [
  { id: 'dishwasher', name: 'Dishwasher', icon: '🍽️', kwh: 1.1, minutes: 150, deadlineHour: 7, delayStep: 1, maxDelay: 24, runsPerWeek: 5 },
  { id: 'washer', name: 'Washing machine', icon: '🧺', kwh: 0.8, minutes: 120, deadlineHour: 18, delayStep: 1, maxDelay: 24, runsPerWeek: 4 },
  { id: 'dryer', name: 'Tumble dryer', icon: '🌀', kwh: 2.5, minutes: 90, deadlineHour: 20, delayStep: 1, maxDelay: 24, runsPerWeek: 2 },
  { id: 'ev', name: 'EV charge (25 kWh)', icon: '🔌', kwh: 25, minutes: 360, deadlineHour: 8, delayStep: 0.5, maxDelay: 12, runsPerWeek: 2 },
];
