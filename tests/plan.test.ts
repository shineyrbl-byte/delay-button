import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gridGrams, solarGridKwh, planAppliance, deadlineFrom, delayLabel, type Slot, type Appliance } from '../src/plan.ts';

const H = 3_600_000;
const t0 = Date.UTC(2026, 10, 28, 18, 0); // 18:00 UTC
// 24 hourly slots: dirty in the evening, cleanest at 03:00–05:00
const grid: Slot[] = Array.from({ length: 24 }, (_, i) => {
  const hour = (18 + i) % 24;
  const value = hour >= 3 && hour < 5 ? 80 : hour >= 17 && hour < 21 ? 260 : 170;
  return { start: t0 + i * H, end: t0 + (i + 1) * H, value };
});
const dishwasher: Appliance = { id: 'd', name: 'Dishwasher', icon: '', kwh: 1, minutes: 120, deadlineHour: 7, delayStep: 1, maxDelay: 24, runsPerWeek: 5 };

test('grams for a run are the energy-weighted average of the slots it overlaps', () => {
  assert.equal(gridGrams(grid, 1, t0, t0 + 2 * H), 260); // 18–20, all 260
  assert.equal(gridGrams(grid, 2, t0 + 2.5 * H, t0 + 3.5 * H), (0.5 * 260 + 0.5 * 170) * 2); // half and half
  assert.equal(gridGrams(grid, 1, t0 + 23 * H, t0 + 25 * H), null); // runs past the forecast
});

test('the plan picks the cleanest delay that still finishes by the deadline', () => {
  const p = planAppliance(dishwasher, grid, 'grid', t0, { tzOffsetMin: 0 });
  assert.ok(p);
  assert.equal(p.now.delayHours, 0);
  assert.equal(p.best.delayHours, 9); // starts 03:00, ends 05:00, all at 80 g/kWh
  assert.equal(p.best.score, 80);
  assert.equal(p.saved, 180);
  assert.ok(Math.abs(p.savedPct - 180 / 260) < 1e-9);
  assert.equal(p.yearly, 180 * 5 * 52);
  assert.ok(p.options.every((o) => o.end <= deadlineFrom(t0, 7, 0)));
});

test('a tight deadline limits the choice', () => {
  const p = planAppliance({ ...dishwasher, deadlineHour: 22 }, grid, 'grid', t0, { tzOffsetMin: 0 });
  assert.ok(p);
  assert.ok(p.best.end <= t0 + 4 * H);
  assert.equal(p.best.delayHours, 2); // 20:00–22:00 is 170, better than 260
});

test('machines that only delay in big steps are respected', () => {
  const p = planAppliance({ ...dishwasher, delayStep: 3, maxDelay: 9 }, grid, 'grid', t0, { tzOffsetMin: 0 });
  assert.ok(p);
  assert.deepEqual(p.options.map((o) => o.delayHours), [0, 3, 6, 9]);
  assert.equal(p.best.delayHours, 9);
});

test('deadlines are local times and roll to tomorrow when already passed', () => {
  // 18:00 UTC = 23:30 in India (UTC+5:30, offset -330). "Done by 7" = 07:00 IST next day = 01:30 UTC
  assert.equal(new Date(deadlineFrom(t0, 7, -330)).toISOString(), '2026-11-29T01:30:00.000Z');
  assert.equal(new Date(deadlineFrom(t0, 20, 0)).toISOString(), '2026-11-28T20:00:00.000Z');
  assert.equal(new Date(deadlineFrom(t0, 17, 0)).toISOString(), '2026-11-29T17:00:00.000Z');
});

test('solar mode minimises the electricity you have to buy', () => {
  // panels make 0 kW at night, 3 kW from 10:00–14:00 UTC the next day
  const sun: Slot[] = Array.from({ length: 24 }, (_, i) => {
    const hour = (18 + i) % 24;
    return { start: t0 + i * H, end: t0 + (i + 1) * H, value: hour >= 10 && hour < 14 ? 3 : 0 };
  });
  assert.equal(solarGridKwh(sun, 1, t0, t0 + 2 * H, 0.3), 1); // night: all from the grid
  assert.equal(solarGridKwh(sun, 1, t0 + 16 * H, t0 + 18 * H, 0.3), 0); // 10:00–12:00: all solar
  const p = planAppliance({ ...dishwasher, deadlineHour: 16 }, sun, 'solar', t0, { tzOffsetMin: 0 });
  assert.ok(p);
  assert.equal(p.best.score, 0);
  assert.equal(p.best.delayHours, 16);
  assert.equal(p.saved, 1);
});

test('delay labels match what machines show', () => {
  assert.equal(delayLabel(0), 'Start now');
  assert.equal(delayLabel(5), 'Delay 5h');
  assert.equal(delayLabel(2.5), 'Delay 2h 30m');
});
