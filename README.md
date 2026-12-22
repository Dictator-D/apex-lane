# Apex Lane

A 3D highway motorcycle racing game built with **Three.js**, **Vite**, and **TypeScript**, designed for mobile landscape touch controls as well as keyboard and gamepad play.

## Features

- Endless 4-lane daylight highway with procedural road texture, lane markings, guardrails, and roadside scenery
- Local GLB vehicle assets (player motorcycle, sedan traffic, truck traffic) with graceful fallback geometry if any asset fails to load
- Near-miss combo scoring (up to `×5` multiplier), damage/invulnerability feedback, top speed & distance tracking, and local leaderboard
- Layered Web Audio engine loop, highway ambience, traffic pass, near-miss, impact, crash, and UI tap sounds with independent music/SFX volume controls
- Mobile-first landscape multi-touch controls (separate pointer tracking so steering and throttle/brake work smoothly simultaneously)
- Cross-browser **Fullscreen** toggle inside Settings → Display (uses the Fullscreen API with `navigationUI: 'hide'` and WebKit fallback)
- Graphics quality presets (Low / Medium / High), reduced motion option, steering sensitivity slider, and English / Simplified Chinese localization

## Development

```bash
pnpm install
pnpm dev        # local dev server
pnpm test       # Vitest unit tests
pnpm typecheck  # TypeScript check
pnpm build      # typecheck + production bundle + size report
pnpm preview    # preview production build locally
```

## Controls

| Input | Steer | Throttle | Brake | Pause |
| --- | --- | --- | --- | --- |
| Touch (landscape) | `LEFT` / `RIGHT` zones | `GAS` zone | `BRAKE` zone | Pause button |
| Keyboard | `A` / `D` or `←` / `→` | `W` or `↑` | `S` or `↓` | `Esc` or `P` |
| Gamepad | Left stick / D-pad | `RT` | `LT` | `Start` |

## Deployment (GitHub Pages)

The repository includes `.github/workflows/deploy.yml`, which runs tests, builds with `VITE_BASE=/<repo-name>/`, and publishes `dist/` to GitHub Pages on every push to `main`.

## Credits

- Bundled typography: ManusCC0 (Regular, Medium, Bold) — CC0 1.0 (see `public/fonts/ManusCC0-LICENSE.txt`).
- 3D rendering: [Three.js](https://threejs.org/) (MIT).
