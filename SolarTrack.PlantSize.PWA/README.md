# SolarTrack Plant Size — Offline Mobile PWA

Standalone, offline-first Progressive Web App (PWA) for the **Plant Size** page — **no login** and **no internet** required after first load/install.

## Features Included
- **Plant Size Note**: Ongrid / Offgrid / Hybrid sizing for Odisha (`3.5`, `3.2`, `2.9` kWh/kWp/day), `550Wp` DCR panel count, roof area, inverter kW/kVA & DISCOM phase, Offgrid Simultaneous Load Chart modal, Lithium & Tubular battery V/Ah coupling, solar-to-battery charge check, and **Copy Note**.
- **Standard Specs (1–1000 kW)**: Filter by Ongrid / Offgrid / Hybrid, search any kW, view **Monthly Generation** bar chart modal, and **Backup Time Graph** modal with 25/50/75/100% load curves.
- **Daily Unit Calculation**: 17 appliances with star/efficiency presets, connected load, daily/monthly kWh summary, and **Apply to Note →**.

## How to Install on Mobile (Android / iOS)
1. **Host once** (either via GitHub Pages / Netlify / Cloudflare Pages, or on your local Wi-Fi using `serve-pwa.bat`).
   > Note: Service Workers and "Install App" require **HTTPS** (like GitHub Pages / Netlify) or `localhost`. On Android Chrome over plain HTTP LAN IP, you can still use **Menu → Add to Home screen** or enable `chrome://flags/#unsafely-treat-insecure-origin-as-secure` for your PC IP, or simply host the `SolarTrack.PlantSize.PWA` folder on GitHub Pages/Netlify for instant HTTPS install.
2. Open the URL once on your phone.
3. Tap **Install App** (or browser menu → **Add to Home Screen**).
4. Turn off Wi-Fi / Mobile Data — the app opens directly to **Plant Size** with no login and works 100% offline.
