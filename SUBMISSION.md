# Devpost submission: Green Shift Hacks 2026

> ✅ Submitted 28 Nov 2026 · solo entry · results pending.

**Project name:** Delay Button

**Tagline:** Your dishwasher already has a climate feature. It's the Delay button. We tell you what to set it to.

**Links**
- Try it: https://delay-button.vercel.app
- Code: https://github.com/shineyrbl-byte/delay-button
- Video demo link: https://youtu.be/N_C_iKf6yEg

**Image gallery (upload in this order, from ~/Downloads):** delay-button-1-cover, 2-the-button-to-press, 3-live-grid-forecast, 4-impact, 5-rooftop-solar, 6-editable-and-mobile

**Built with:** typescript, vite, svg, carbon-intensity-api, open-meteo, vercel

---

## About the project (paste into "Story")

## Inspiration
Almost every dishwasher, washing machine, dryer and EV charger has a **Delay** button. It may be the most widely owned climate tool on Earth, and almost nobody uses it, because nobody knows what to set it to. Meanwhile the electricity those machines use isn't equally clean all day. In Great Britain a kilowatt-hour can carry about twice the CO₂ during the evening gas peak as on a windy night. We wanted to turn that gap into one simple instruction: *press Delay 5h.*

## What it does
You tell Delay Button what you're running and when it must be done (for example "dishwasher, done by 7am"). It replies with the exact delay to press on your machine, when the run will happen, and how much CO₂ that saves compared with pressing Start now, plus the yearly total.

- **Grid mode (Great Britain, live):** uses the official 48-hour regional carbon intensity forecast for your postcode, with the current fuel mix.
- **Rooftop solar mode (anywhere):** uses the sunshine forecast for your town and panel size, so appliances run on your own solar instead of electricity bought from the grid.

A forecast chart marks where each appliance's best run lands. Appliances are fully editable (energy per run, run time, deadline, the delay steps your machine allows, runs per week), with presets for EV charging, immersion hot water and e-bikes. "Copy tonight's plan" gives the household a plan to share.

## Environmental impact
With the live London forecast while we built this (28 Nov 2026):
- Dishwasher: **Delay 5h**, 180 g → 134 g CO₂ (−26%)
- Washing machine: **Delay 5h**, 132 g → 97 g (−26%)
- Tumble dryer (needed by 8pm): **Delay 1h**, only −2%, and the app says so honestly

Together that's about **20 kg of CO₂ a year for one household**, at zero cost, using hardware people already own. Adding twice-weekly EV charging takes it to about 80 kg a year. Savings vary with each day's forecast. In solar mode (Madrid, 3 kWp) it moved the washing machine to midday tomorrow, where it runs entirely on the panels. Shifting flexible demand off evening peaks also reduces how often the dirtiest "peaker" plants have to run, which matters more as grids add wind and solar.

## How we built it
- **Planner:** a pure TypeScript module with unit tests. For each appliance it tries every delay the machine actually offers that still finishes by the deadline, scores each run by the energy it draws in every half-hour it overlaps (grams of CO₂, or kWh bought from the grid after a background household load), and picks the cleanest, choosing the earliest when there's a tie.
- **Data:** the Carbon Intensity API from the National Energy System Operator (regional, by postcode), plus Open-Meteo's 15-minute shortwave radiation forecast and geocoding. Both are free, keyless and work straight from the browser.
- **App:** Vite and TypeScript with a hand-drawn SVG chart, no framework and no backend. Settings stay in local storage, so there are no accounts and no personal data leaves the device. Hosted on Vercel.

## Challenges we ran into
- **Making the answer something you can press.** Machines only delay in fixed steps (usually whole hours), so the planner searches those steps rather than an ideal start time.
- **Deadlines in local time.** "Done by 7am" has to roll over to tomorrow when it's already past 7, and fit the whole run, not just the start.
- **Edge cases in the APIs.** An unknown postcode returns `null` with status 200, and small towns can geocode to the wrong country, so we filter by country and prefer the most populous match.
- **Being honest about savings.** We show the "Start now" comparison next to every recommendation, and say plainly when starting now is already the best option.

## Accomplishments that we're proud of
It turns an abstract forecast into one concrete action on hardware almost every household already owns, needing no smart plug, no new device and no account. It works in a few seconds on a phone.

## What we learned
How much the carbon intensity of the British grid swings within a single day, and that the barrier to "load shifting" isn't technology. It's knowing what number to press.

## Limitations
- Forecasts change, so re-check before big runs.
- It uses average rather than marginal intensity.
- Appliances are modelled with even power draw, so savings are estimates.
- The solar model ignores tilt, orientation and shading.
- Live grid data covers Great Britain only; elsewhere it falls back to solar mode.
- Times use the device's time zone.

## What's next for Delay Button
- Grid data for more countries, through regional operators or Electricity Maps.
- A home-screen PWA with a "time to start" reminder.
- Price-aware mode for time-of-use tariffs.
- Smart-plug and EV charger integrations that press the button for you.

## AI disclosure
We used Claude Code as a coding assistant while building the project. All data comes from public APIs at run time, and no AI runs in the app.
