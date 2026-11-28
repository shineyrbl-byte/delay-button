import './style.css';
import { planAppliance, delayLabel, kmDriven, DEFAULT_APPLIANCES, type Appliance, type Plan, type Slot } from './plan';
import { fetchGrid, fetchSolar, geocode, FUEL_COLORS, type GridForecast, type SolarForecast } from './data';

type Mode = 'grid' | 'solar';
type Saved = { mode: Mode; postcode: string; place: string; kwp: number; appliances: Appliance[] };

const KEY = 'delay-button:v1';
const PRESETS: Omit<Appliance, 'id'>[] = [
  ...DEFAULT_APPLIANCES.map(({ id: _id, ...rest }) => rest),
  { name: 'Hot water (immersion)', icon: '🚿', kwh: 3, minutes: 60, deadlineHour: 7, delayStep: 0.5, maxDelay: 12, runsPerWeek: 7 },
  { name: 'Robot vacuum dock', icon: '🧹', kwh: 0.05, minutes: 90, deadlineHour: null, delayStep: 1, maxDelay: 24, runsPerWeek: 3 },
  { name: 'E-bike battery', icon: '🚲', kwh: 0.5, minutes: 240, deadlineHour: 8, delayStep: 1, maxDelay: 12, runsPerWeek: 3 },
];

function load(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null;
    if (s?.appliances?.length) return s;
  } catch { /* first visit or storage blocked */ }
  return { mode: 'grid', postcode: 'SW1A', place: 'Madrid, Spain', kwp: 3, appliances: DEFAULT_APPLIANCES.slice(0, 3) };
}
const state = {
  ...load(),
  forecast: null as GridForecast | SolarForecast | null,
  loading: false,
  error: '',
  editing: null as string | null,
  copied: false,
};
const save = () => {
  try {
    const { mode, postcode, place, kwp, appliances } = state;
    localStorage.setItem(KEY, JSON.stringify({ mode, postcode, place, kwp, appliances }));
  } catch { /* storage blocked: settings last for this visit */ }
};

const $ = (s: string) => document.querySelector(s) as HTMLElement;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
// round to 5 minutes: runs start when you press the button, so seconds-precise times are noise
const time = (ms: number) => new Date(Math.round(ms / 300_000) * 300_000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const day = (ms: number) => {
  const d = new Date(ms), t = new Date();
  const tomorrow = new Date(t.getTime() + 86_400_000);
  return d.toDateString() === t.toDateString() ? 'today' : d.toDateString() === tomorrow.toDateString() ? 'tomorrow' : d.toLocaleDateString([], { weekday: 'short' });
};
const grams = (g: number) => (g >= 1000 ? `${(g / 1000).toFixed(g >= 10_000 ? 0 : 1)} kg` : `${Math.round(g)} g`);
const kwh = (k: number) => `${k < 10 ? k.toFixed(2) : k.toFixed(0)} kWh`;

async function refresh() {
  state.loading = true;
  state.error = '';
  render();
  try {
    if (state.mode === 'grid') state.forecast = await fetchGrid(state.postcode);
    else {
      const g = await geocode(state.place);
      if (!g) throw new Error('Couldn’t find that place. Try a city name.');
      state.forecast = await fetchSolar(g.name, g.lat, g.lon, state.kwp);
    }
  } catch (e) {
    state.forecast = null;
    state.error = e instanceof Error ? e.message : 'Couldn’t load the forecast.';
  }
  state.loading = false;
  render();
}

function plans(): Plan[] {
  const f = state.forecast;
  if (!f) return [];
  const now = Date.now();
  return state.appliances.map((a) => planAppliance(a, f.slots, state.mode, now)).filter((p): p is Plan => p !== null);
}

// ---------- chart ----------
function chart(slots: Slot[], ps: Plan[]): string {
  if (!slots.length) return '';
  const Wd = 720, Hd = 170, padL = 34, padB = 26, padT = 10;
  const t0 = Math.max(Date.now() - 30 * 60_000, slots[0]!.start), t1 = slots[slots.length - 1]!.end;
  const vs = slots.map((s) => s.value);
  const max = Math.max(...vs, state.mode === 'solar' ? 0.5 : 1), min = state.mode === 'solar' ? 0 : Math.min(...vs) * 0.85;
  const x = (t: number) => padL + ((t - t0) / (t1 - t0)) * (Wd - padL - 4);
  const y = (v: number) => padT + (1 - (v - min) / (max - min)) * (Hd - padT - padB);
  const vis = slots.filter((s) => s.end > t0);
  const pts = vis.map((s) => `${x(Math.max(s.start, t0)).toFixed(1)},${y(s.value).toFixed(1)} ${x(s.end).toFixed(1)},${y(s.value).toFixed(1)}`).join(' ');
  const area = `M${x(t0)},${Hd - padB} L${pts.replace(/ /g, ' L')} L${x(t1)},${Hd - padB} Z`;
  const ticks: string[] = [];
  const first = new Date(t0); first.setMinutes(0, 0, 0);
  for (let t = first.getTime() + 3_600_000; t < t1; t += 3_600_000) {
    const h = new Date(t).getHours();
    if (h % 6 === 0) ticks.push(`<line x1="${x(t)}" x2="${x(t)}" y1="${padT}" y2="${Hd - padB}" class="grid"/><text x="${x(t)}" y="${Hd - 8}" text-anchor="middle" class="tick">${h === 0 ? day(t) : time(t).replace(':00', '')}</text>`);
  }
  const grad = state.mode === 'grid'
    ? '<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f97316" stop-opacity=".55"/><stop offset="1" stop-color="#22c55e" stop-opacity=".35"/></linearGradient>'
    : '<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#facc15" stop-opacity=".7"/><stop offset="1" stop-color="#facc15" stop-opacity=".1"/></linearGradient>';
  const runs = ps.map((p, i) => {
    const yy = padT + 4 + (i % 4) * 14;
    return `<g><rect x="${x(p.best.start)}" y="${yy}" width="${Math.max(4, x(p.best.end) - x(p.best.start))}" height="11" rx="5.5" class="run"/><text x="${x(p.best.start) + 4}" y="${yy + 8.5}" class="runlabel">${p.appliance.icon}</text></g>`;
  }).join('');
  const unit = state.mode === 'grid' ? 'gCO₂/kWh' : 'kW';
  return `<svg viewBox="0 0 ${Wd} ${Hd}" class="chart" role="img" aria-label="${state.mode === 'grid' ? 'Carbon intensity forecast' : 'Solar output forecast'} for the next 48 hours, with each appliance's best run marked">
    <defs>${grad}</defs>
    ${ticks.join('')}
    <path d="${area}" fill="url(#g)"/>
    <polyline points="${pts}" fill="none" class="line"/>
    <text x="4" y="${y(max) + 4}" class="tick">${state.mode === 'grid' ? Math.round(max) : max.toFixed(1)}</text>
    <text x="4" y="${Hd - padB}" class="tick">${state.mode === 'grid' ? Math.round(min) : 0}</text>
    <text x="${Wd - 6}" y="${padT + 8}" text-anchor="end" class="tick">${unit}</text>
    <line x1="${x(Date.now())}" x2="${x(Date.now())}" y1="${padT}" y2="${Hd - padB}" class="nowline"/>
    <text x="${x(Date.now()) + 4}" y="${Hd - padB - 4}" class="tick now">now</text>
    ${runs}
  </svg>`;
}

function mixBar(f: GridForecast, at: number) {
  const s = f.slots.find((x) => x.start <= at && x.end > at) ?? f.slots[0];
  if (!s) return '';
  const parts = s.mix.filter((m) => m.perc >= 1).sort((a, b) => b.perc - a.perc);
  return `<div class="mix" title="Electricity mix">${parts.map((m) => `<span style="width:${m.perc}%;background:${FUEL_COLORS[m.fuel] ?? '#ccc'}" title="${m.fuel} ${m.perc}%"></span>`).join('')}</div>
    <div class="mixlegend">${parts.slice(0, 4).map((m) => `<span><i style="background:${FUEL_COLORS[m.fuel] ?? '#ccc'}"></i>${m.fuel} ${Math.round(m.perc)}%</span>`).join('')}</div>`;
}

// ---------- render ----------
function render() {
  const f = state.forecast;
  const ps = plans();
  const grid = state.mode === 'grid';
  const totalNow = ps.reduce((s, p) => s + p.now.score, 0);
  const totalSaved = ps.reduce((s, p) => s + p.saved, 0);
  const yearly = ps.reduce((s, p) => s + p.yearly, 0);
  const nowSlot = f?.slots.find((s) => s.start <= Date.now() && s.end > Date.now());
  const minSlot = f?.slots.reduce((m, s) => (grid ? s.value < m.value : s.value > m.value) ? s : m, f.slots[0]!);

  $('#app').innerHTML = `
  <header class="hero">
    <div class="wrap">
      <p class="eyebrow">⏱️ Delay Button</p>
      <h1>Your dishwasher already has a climate feature.<br><span>It’s the Delay button.</span></h1>
      <p class="lede">The same load can emit far more at 6pm than at 3am. Tell us what you’re running and when it must be done. We’ll tell you exactly what delay to press.</p>
    </div>
  </header>

  <main class="wrap">
    <section class="card setup">
      <div class="tabs" role="tablist">
        <button role="tab" aria-selected="${grid}" data-mode="grid">⚡ Grid electricity <small>live · Great Britain</small></button>
        <button role="tab" aria-selected="${!grid}" data-mode="solar">☀️ Rooftop solar <small>anywhere</small></button>
      </div>
      <form id="where" class="where">
        ${grid
          ? `<label>Your postcode <input name="postcode" value="${esc(state.postcode)}" placeholder="e.g. SW1A, M1, EH1" autocomplete="postal-code"></label>`
          : `<label>Your town <input name="place" value="${esc(state.place)}" placeholder="e.g. Pune, India or Phoenix"></label>
             <label class="small">Panels <span class="inline"><input name="kwp" type="number" min="0.5" max="50" step="0.5" value="${state.kwp}"> kWp</span></label>`}
        <button class="btn">${state.loading ? 'Loading…' : 'Update forecast'}</button>
      </form>
      ${state.error ? `<p class="error" role="alert">${esc(state.error)}</p>` : ''}
      ${f ? `
        <div class="now-row">
          <div>
            <p class="muted small">${grid ? `Grid right now · ${esc((f as GridForecast).region)}` : `Your panels right now · ${esc((f as SolarForecast).place)}`}</p>
            <p class="big">${nowSlot ? (grid ? `${Math.round(nowSlot.value)} <small>gCO₂/kWh</small>` : `${nowSlot.value.toFixed(1)} <small>kW</small>`) : '–'}</p>
          </div>
          <div>
            <p class="muted small">${grid ? 'Cleanest in the next 48h' : 'Sunniest in the next 48h'}</p>
            <p class="big good">${minSlot ? (grid ? `${Math.round(minSlot.value)} <small>at ${time(minSlot.start)} ${day(minSlot.start)}</small>` : `${minSlot.value.toFixed(1)} kW <small>at ${time(minSlot.start)} ${day(minSlot.start)}</small>`) : '–'}</p>
          </div>
        </div>
        ${grid && nowSlot ? mixBar(f as GridForecast, Date.now()) : ''}
        ${chart(f.slots, ps)}` : state.loading ? '<p class="muted">Fetching the forecast…</p>' : ''}
    </section>

    ${ps.length ? `
    <section class="summary card">
      <div>
        <p class="muted small">If you press these delays today</p>
        <p class="huge">${grid ? grams(totalSaved) : kwh(totalSaved)} <small>${grid ? 'CO₂ saved' : 'less from the grid'}</small></p>
        <p class="muted">${totalSaved > (grid ? 0.5 : 0.005) ? `${Math.round((totalSaved / totalNow) * 100)}% less than pressing Start now` : 'Right now is already the best time to run everything.'}</p>
      </div>
      <div>
        <p class="muted small">Every time, for a year</p>
        <p class="huge">${grid ? grams(yearly) : kwh(yearly)}</p>
        <p class="muted">${grid ? `like not driving ${Math.round(kmDriven(yearly))} km in a petrol car` : `of your own sunshine used instead of bought`}</p>
      </div>
      <button class="btn ghost" id="copy">${state.copied ? '✓ Copied' : '📋 Copy tonight’s plan'}</button>
    </section>` : ''}

    <section class="appliances">
      ${state.appliances.map((a) => applianceCard(a, ps.find((p) => p.appliance.id === a.id))).join('')}
      <details class="add card">
        <summary>➕ Add an appliance</summary>
        <div class="presets">${PRESETS.map((p, i) => `<button class="chip" data-preset="${i}">${p.icon} ${esc(p.name)}</button>`).join('')}</div>
      </details>
    </section>

    <section class="card about">
      <h2>How it works</h2>
      <ol>
        <li><b>Grid mode</b> uses the official 48-hour regional carbon intensity forecast for Great Britain (National Energy System Operator), half-hour by half-hour. <b>Solar mode</b> uses Open-Meteo’s sunshine forecast for your town and your panel size.</li>
        <li>For each appliance we try every delay your machine offers (for example 1h steps up to 24h) that still finishes before your “done by” time, and score each run by the energy it draws in each half hour.</li>
        <li>We pick the cleanest one (the earliest, if several tie) and show the button to press and the CO₂ or grid electricity you avoid.</li>
      </ol>
      <h3>Limits, honestly</h3>
      <ul>
        <li>Forecasts can change. Re-check before a big run like an EV charge.</li>
        <li>We use <i>average</i> intensity (what the grid is made of at that time). The emissions effect of shifting demand at the margin can be larger or smaller.</li>
        <li>Appliances are modelled as drawing power evenly. Real cycles peak while heating water, so savings are estimates.</li>
        <li>Solar is a simple estimate (no panel tilt, orientation or shading) with an assumed 0.3 kW background load.</li>
        <li>Live grid data covers Great Britain. Elsewhere, use solar mode.</li>
        <li>All times and “done by” deadlines use your device’s time zone.</li>
      </ul>
    </section>
  </main>
  <footer class="wrap foot">Built for Green Shift Hacks 2026 · <a href="https://github.com/shineyrbl-byte/delay-button" target="_blank" rel="noreferrer">Source on GitHub</a> · Data: Carbon Intensity API (NESO), Open-Meteo</footer>`;
}

function applianceCard(a: Appliance, p: Plan | undefined): string {
  const grid = state.mode === 'grid';
  const editing = state.editing === a.id;
  const result = !p
    ? `<p class="muted">${state.forecast ? 'No run fits before your deadline in the forecast.' : ''}</p>`
    : `<div class="press ${p.best.delayHours === 0 ? 'nowbest' : ''}">
        <span class="muted small">Press</span>
        <span class="button-face">${delayLabel(p.best.delayHours)}</span>
      </div>
      <p class="when">Runs ${time(p.best.start)}–${time(p.best.end)} ${day(p.best.end)}</p>
      <div class="compare" aria-label="Compared with starting now">
        <div class="bar"><span class="lbl">Start now</span><span class="fill now" style="width:100%"></span><span class="val">${grid ? grams(p.now.score) : kwh(p.now.score)}</span></div>
        <div class="bar"><span class="lbl">${delayLabel(p.best.delayHours)}</span><span class="fill best" style="width:${p.now.score > 0 ? Math.max(2, (p.best.score / p.now.score) * 100) : 100}%"></span><span class="val">${grid ? grams(p.best.score) : kwh(p.best.score)}</span></div>
      </div>
      <p class="saving">${p.saved > (grid ? 0.5 : 0.005)
        ? `Saves <b>${grid ? grams(p.saved) : kwh(p.saved)}</b>${grid ? ' CO₂' : ' from the grid'} (${Math.round(p.savedPct * 100)}%) · <b>${grid ? grams(p.yearly) : kwh(p.yearly)}</b> a year`
        : p.options.length > 1 ? 'Starting now is already the best option before your deadline.' : 'Your deadline is too close to delay this run.'}</p>`;
  return `<article class="card appliance">
    <header>
      <h3><span class="icon">${a.icon}</span>${esc(a.name)}</h3>
      <button class="link" data-edit="${a.id}">${editing ? 'Done' : 'Edit'}</button>
    </header>
    <p class="muted small" title="Times are in your device's time zone">${a.kwh} kWh · ${a.minutes} min · done by ${a.deadlineHour === null ? 'anytime' : `${a.deadlineHour}:00`}</p>
    ${editing ? `
      <form class="edit" data-form="${a.id}">
        <label>Name <input name="name" value="${esc(a.name)}"></label>
        <label>Energy per run <span class="inline"><input name="kwh" type="number" step="0.05" min="0.01" value="${a.kwh}"> kWh</span></label>
        <label>Run time <span class="inline"><input name="minutes" type="number" step="5" min="5" value="${a.minutes}"> min</span></label>
        <label>Done by <select name="deadlineHour"><option value="">Anytime (24h)</option>${Array.from({ length: 24 }, (_, h) => `<option value="${h}" ${a.deadlineHour === h ? 'selected' : ''}>${h}:00</option>`).join('')}</select></label>
        <label>Delay steps <select name="delayStep">${[0.5, 1, 2, 3].map((s) => `<option value="${s}" ${a.delayStep === s ? 'selected' : ''}>${s}h</option>`).join('')}</select></label>
        <label>Longest delay <span class="inline"><input name="maxDelay" type="number" step="1" min="1" max="48" value="${a.maxDelay}"> h</span></label>
        <label>Runs per week <input name="runsPerWeek" type="number" step="1" min="0" max="21" value="${a.runsPerWeek}"></label>
        <button type="button" class="link danger" data-remove="${a.id}">Remove</button>
      </form>` : ''}
    ${result}
  </article>`;
}

// ---------- events ----------
document.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  const mode = t.closest<HTMLElement>('[data-mode]')?.dataset.mode as Mode | undefined;
  if (mode && mode !== state.mode) { state.mode = mode; state.forecast = null; save(); void refresh(); return; }
  const edit = t.closest<HTMLElement>('[data-edit]')?.dataset.edit;
  if (edit) { state.editing = state.editing === edit ? null : edit; render(); return; }
  const remove = t.closest<HTMLElement>('[data-remove]')?.dataset.remove;
  if (remove) { state.appliances = state.appliances.filter((a) => a.id !== remove); state.editing = null; save(); render(); return; }
  const preset = t.closest<HTMLElement>('[data-preset]')?.dataset.preset;
  if (preset !== undefined) {
    const p = PRESETS[Number(preset)];
    if (p) { state.appliances.push({ ...p, id: `${Date.now()}` }); save(); render(); }
    return;
  }
  if (t.id === 'copy') {
    const lines = plans().map((p) => `${p.appliance.icon} ${p.appliance.name}: ${delayLabel(p.best.delayHours)} (runs ${time(p.best.start)}–${time(p.best.end)})`);
    navigator.clipboard?.writeText(`Tonight's Delay Button plan\n${lines.join('\n')}`).then(() => { state.copied = true; render(); setTimeout(() => { state.copied = false; render(); }, 2000); }).catch(() => {});
  }
});

document.addEventListener('submit', (e) => {
  e.preventDefault();
  const form = e.target as HTMLFormElement;
  const data = new FormData(form);
  if (form.id === 'where') {
    if (state.mode === 'grid') state.postcode = String(data.get('postcode') ?? '');
    else { state.place = String(data.get('place') ?? ''); state.kwp = Number(data.get('kwp')) || 3; }
    save();
    void refresh();
  }
});

// edits apply as you type, without losing focus
document.addEventListener('change', (e) => {
  const form = (e.target as HTMLElement).closest<HTMLFormElement>('form[data-form]');
  if (!form) return;
  const a = state.appliances.find((x) => x.id === form.dataset.form);
  if (!a) return;
  const d = new FormData(form);
  a.name = String(d.get('name') || a.name);
  a.kwh = Math.max(0.01, Number(d.get('kwh')) || a.kwh);
  a.minutes = Math.max(5, Number(d.get('minutes')) || a.minutes);
  a.deadlineHour = d.get('deadlineHour') === '' ? null : Number(d.get('deadlineHour'));
  a.delayStep = Number(d.get('delayStep')) || 1;
  a.maxDelay = Math.max(1, Number(d.get('maxDelay')) || a.maxDelay);
  a.runsPerWeek = Math.max(0, Number(d.get('runsPerWeek')) || 0);
  save();
  render();
});

render();
void refresh();
