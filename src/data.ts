// Live data. Both APIs are free, keyless and allow browser requests.
//  • Grid: Carbon Intensity API (National Energy System Operator, Great Britain), 48h regional forecast by postcode.
//  • Solar: Open-Meteo forecast of sunshine (shortwave radiation), anywhere on Earth.
import type { Slot } from './plan';

export type Mix = { fuel: string; perc: number }[];
export type GridForecast = { kind: 'grid'; region: string; slots: (Slot & { mix: Mix; index: string })[] };
export type SolarForecast = { kind: 'solar'; place: string; kwp: number; slots: Slot[]; tz: string };

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 16) + 'Z';

export async function fetchGrid(postcode: string): Promise<GridForecast> {
  const outward = postcode.trim().toUpperCase().split(/\s+/)[0]?.replace(/[^A-Z0-9]/g, '') ?? '';
  const from = iso(Date.now() - 30 * 60_000);
  const url = outward
    ? `https://api.carbonintensity.org.uk/regional/intensity/${from}/fw48h/postcode/${outward}`
    : `https://api.carbonintensity.org.uk/regional/intensity/${from}/fw48h/regionid/18`; // 18 = GB as a whole
  const res = await fetch(url);
  if (!res.ok) throw new Error(res.status === 400 ? 'That postcode wasn’t recognised. Try the first part, like SW1A or M1.' : `Grid forecast unavailable (${res.status})`);
  const body = (await res.json().catch(() => null)) as null | {
    data: { shortname: string; data: { from: string; to: string; intensity: { forecast: number; index: string }; generationmix: Mix }[] } | { shortname: string; data: never }[];
  };
  // unknown postcodes come back as a bare `null` with status 200
  if (!body || !body.data) throw new Error('That postcode wasn’t recognised. Try the first part, like SW1A or M1.');
  const d = Array.isArray(body.data) ? body.data[0] : body.data;
  if (!d || !d.data?.length) throw new Error('No forecast came back for that area.');
  return {
    kind: 'grid',
    region: d.shortname,
    slots: d.data.map((x) => ({
      start: Date.parse(x.from),
      end: Date.parse(x.to),
      value: x.intensity.forecast,
      index: x.intensity.index,
      mix: x.generationmix,
    })),
  };
}

/** "Pune" or "Pune, India". Picks the most populous match (the API ranks fuzzy hits oddly for small towns). */
export async function geocode(query: string): Promise<{ name: string; lat: number; lon: number } | null> {
  const [place = '', country = ''] = query.split(',').map((x) => x.trim());
  if (!place) return null;
  const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=10&language=en&format=json&name=${encodeURIComponent(place)}`);
  if (!res.ok) return null;
  type Hit = { name: string; country?: string; latitude: number; longitude: number; population?: number };
  const body = (await res.json().catch(() => null)) as null | { results?: Hit[] };
  let hits = body?.results ?? [];
  if (country) {
    const c = country.toLowerCase();
    const inCountry = hits.filter((h) => h.country?.toLowerCase().startsWith(c));
    if (inCountry.length) hits = inCountry;
  }
  const r = hits.reduce<Hit | undefined>((best, h) => (!best || (h.population ?? 0) > (best.population ?? 0) ? h : best), undefined);
  return r ? { name: r.country ? `${r.name}, ${r.country}` : r.name, lat: r.latitude, lon: r.longitude } : null;
}

/**
 * Expected output of a rooftop system: kWp × sunshine / 1000 W/m² × 0.8 performance ratio.
 * Deliberately simple (no tilt or orientation), so it's an estimate, not a site survey.
 */
export async function fetchSolar(place: string, lat: number, lon: number, kwp: number): Promise<SolarForecast> {
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&minutely_15=shortwave_radiation&forecast_minutely_15=192&timezone=UTC`);
  if (!res.ok) throw new Error(`Solar forecast unavailable (${res.status})`);
  const body = (await res.json().catch(() => null)) as null | { minutely_15: { time: string[]; shortwave_radiation: (number | null)[] } };
  if (!body?.minutely_15) throw new Error('Solar forecast came back empty.');
  const { time, shortwave_radiation } = body.minutely_15;
  const now = Date.now();
  const slots: Slot[] = [];
  // group 15-minute values into half hours to match the grid view
  for (let i = 0; i + 1 < time.length; i += 2) {
    const start = Date.parse(time[i] + 'Z');
    const end = start + 30 * 60_000;
    if (end <= now - 30 * 60_000) continue;
    const w = ((shortwave_radiation[i] ?? 0) + (shortwave_radiation[i + 1] ?? 0)) / 2;
    slots.push({ start, end, value: (kwp * w * 0.8) / 1000 });
  }
  return { kind: 'solar', place, kwp, slots, tz: Intl.DateTimeFormat().resolvedOptions().timeZone };
}

export const FUEL_COLORS: Record<string, string> = {
  wind: '#38bdf8', solar: '#facc15', nuclear: '#a78bfa', hydro: '#22d3ee', biomass: '#84cc16',
  gas: '#f97316', coal: '#57534e', imports: '#94a3b8', other: '#cbd5e1',
};
