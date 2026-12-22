# Apex Lane

A 3D highway motorcycle racing game built with **Three.js**, **Vite**, and **TypeScript**, designed for mobile landscape touch controls as well as keyboard and gamepad play.

## Features

- Endless 4-lane golden-hour / twilight urban expressway with Poly Haven HDRI `PMREMGenerator` lighting, atmospheric fog, tiled asphalt & concrete PBR maps (`albedo`, `normal`, `roughness`, `ao`), steel W-beam guardrails, LED streetlights, concrete overpasses, billboards, jersey barriers, modern skyscrapers/apartments/storefronts, and realistic linden & elm trees
- Seated sportbike rider (`rider.glb`) posed via two-bone analytical IK directly on `player-motorcycle.glb` (hands gripping handlebars, pelvis flush in saddle, knees flanking tank, boots on footpegs), dressed in dark armored leather with subtle gunmetal accents
- Local GLB traffic vehicles (sedan, SUV, truck) with graceful fallback geometry if any asset fails to load
- Closer chase camera with spring-damped steering sway, high-speed FOV warp (200+ km/h), micro camera shake, interactive touch/mouse drag-to-orbit with `1.8s` spring-back, and `Chase` / `Low` / `Wide` camera modes
- Cinematic 3D Lobby (`844×390` baseline landscape with `env(safe-area-inset-*)` support), glassmorphic utility pills, Best Distance / Top Speed card, and translucent racing HUD with side-by-side steering buttons and ergonomic `BRAKE` / `GAS` pedals
- Near-miss combo scoring (up to `×5` multiplier), damage/invulnerability feedback, top speed & distance tracking, and local leaderboard
- Layered Web Audio engine loop, highway ambience, traffic pass, near-miss, impact, crash, and UI tap sounds with independent music/SFX volume controls
- Two-column zero-scroll Settings modal with cross-browser **Fullscreen** toggle (Fullscreen API with `navigationUI: 'hide'` and WebKit fallback), Graphics Quality (`High` / `Ultra`), Camera Mode, steering sensitivity, and English / Simplified Chinese localization

## Development

```bash
pnpm install
pnpm dev        # local dev server
pnpm test       # Vitest unit tests
pnpm typecheck  # TypeScript check
pnpm build      # typecheck + production bundle + size report
pnpm smoke      # headless Chromium E2E & screenshot verification (844×390)
pnpm preview    # preview production build locally
```

## Controls

| Input | Steer | Throttle | Brake | Camera | Pause |
| --- | --- | --- | --- | --- | --- |
| Touch (landscape) | `LEFT` / `RIGHT` buttons | `GAS` pedal | `BRAKE` pedal | Drag outside controls / Camera button | Pause button |
| Keyboard | `A` / `D` or `←` / `→` | `W` or `↑` | `S` or `↓` | Drag canvas / Camera button | `Esc` or `P` |
| Gamepad | Left stick / D-pad | `RT` | `LT` | — | `Start` |

## Deployment (GitHub Pages)

The repository includes `.github/workflows/deploy.yml`, which runs tests, builds with `VITE_BASE=/<repo-name>/`, and publishes `dist/` to GitHub Pages on every push to `main`.

## Credits

- HDRI & PBR road/concrete textures: [Poly Haven](https://polyhaven.com/) (`highway_bridge_sunset_1k.hdr`, `asphalt_02`, `concrete_floor_02`) — CC0 1.0.
- City buildings, street props, foliage, SUV, and base rider model: [mintdotgg/free-3d-models](https://github.com/mintdotgg/free-3d-models) catalog — CC0 1.0.
- Bundled typography: ManusCC0 (Regular, Medium, Bold) — CC0 1.0 (see `public/fonts/ManusCC0-LICENSE.txt`).
- 3D rendering: [Three.js](https://threejs.org/) (MIT).
