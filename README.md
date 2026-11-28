# ⏱️ Delay Button

**Your dishwasher already has a climate feature. It's the Delay button.**

> ✅ **Submitted to Green Shift Hacks 2026** on 28 Nov 2026. Judges: open the [live app](https://delay-button.vercel.app) (no sign-up) or watch the [1:42 demo](https://youtu.be/N_C_iKf6yEg). The judging criterion is environmental impact; see [Why it matters](#why-it-matters) and [Limitations](#limitations).

**Live app → https://delay-button.vercel.app** (no sign-up, works on your phone)

**▶️ Demo video (1:42) → https://youtu.be/N_C_iKf6yEg**

Most dishwashers, washing machines, dryers and EV chargers already let you delay the start. Almost nobody uses it, because nobody knows *what* to set it to. Delay Button tells you: the exact delay to press so the run lands on the cleanest electricity before your "done by" time, and how much CO₂ that saves.

- **⚡ Grid mode (Great Britain, live):** the official 48-hour regional carbon intensity forecast for your postcode, half-hour by half-hour, with today's fuel mix.
- **☀️ Rooftop solar mode (anywhere):** the sunshine forecast for your town and panel size, to run appliances on your own solar instead of buying from the grid.

Built for **Green Shift Hacks 2026**.

![Delay Button](docs/gallery/1-cover.png)

## Why it matters

Grid electricity isn't equally dirty all day. In Great Britain the same kilowatt-hour can carry roughly twice the CO₂ in an evening gas peak as on a windy night. Flexible loads such as dishwashers, laundry, hot water and EV charging don't care when they run, as long as they're done in time.

With the live London forecast on 28 Nov 2026 (the one in the demo video), the planner recommended:

| Appliance | Press | CO₂ vs starting now |
|---|---|---|
| 🍽️ Dishwasher (1.1 kWh, done by 7am) | Delay 5h | 180 g → 134 g (−26%) |
| 🧺 Washing machine (0.8 kWh) | Delay 5h | 132 g → 97 g (−26%) |
| 🌀 Tumble dryer (2.5 kWh, done by 8pm) | Delay 1h | 415 g → 407 g (−2%) |

That's about **20 kg of CO₂ a year** for one household (≈ 80 kg with twice-weekly EV charging), from a button that's already on the machine and costs nothing. The numbers change with each day's forecast; on a calm evening they're bigger. In solar mode (Madrid, 3 kWp) it moved the washing machine to midday tomorrow, where it runs entirely on the panels.

Shifting demand away from peaks also eases the grid at the times it most needs help, which is when the dirtiest power stations get switched on.

## Gallery

| | |
|---|---|
| ![The exact delay to press](docs/gallery/2-the-button-to-press.png) | ![Live grid forecast](docs/gallery/3-live-grid-forecast.png) |
| ![Impact](docs/gallery/4-impact.png) | ![Rooftop solar](docs/gallery/5-rooftop-solar.png) |

## How it works

1. **Forecast.** Grid mode uses the [Carbon Intensity API](https://carbonintensity.org.uk/) (National Energy System Operator), regional by postcode. Solar mode uses [Open-Meteo](https://open-meteo.com/)'s 15-minute sunshine forecast: output ≈ kWp × irradiance ÷ 1000 × 0.8.
2. **Options.** For each appliance it tries every delay the machine actually offers (1h steps up to 24h, or 30-minute steps for an EV charger) that still finishes before the deadline.
3. **Score.** Each option is scored by the energy drawn in each half hour it overlaps: grams of CO₂ in grid mode, or kWh bought from the grid in solar mode (after a 0.3 kW background household load).
4. **Pick.** It chooses the cleanest option, or the earliest one if several tie, and shows it as the button to press, alongside a "Start now" comparison and a yearly total.

The planner (`src/plan.ts`) is pure, has no dependencies, and is covered by unit tests. Your appliances and settings stay in your browser's local storage, with no accounts and no server.

## Limitations

- Forecasts change, so re-check before a big run like an EV charge.
- It uses **average** carbon intensity. The marginal effect of shifting demand can be larger or smaller.
- Appliances are modelled as drawing power evenly. Real cycles peak while heating water, so the savings are estimates.
- Solar output is a simple estimate: no panel tilt, orientation or shading.
- Live grid data covers Great Britain only. Elsewhere, use solar mode.
- Times and deadlines use your device's time zone.

## Run it yourself

```bash
git clone https://github.com/shineyrbl-byte/delay-button
cd delay-button
npm install
npm run dev     # http://localhost:5173
npm test        # planner unit tests
npm run build   # static site in dist/
```

Requirements: Node 22+. No API keys are needed.

## Built with

TypeScript, Vite, SVG charts (no chart library), the Carbon Intensity API (NESO), the Open-Meteo forecast and geocoding APIs, and Vercel for hosting. Developed with Claude Code as a coding assistant.

## License

MIT
