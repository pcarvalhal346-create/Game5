# Flappy Ninja

An endless, one-touch ninja arcade game for mobile browsers, built on a reusable **Flappy Engine**.

- **Phaser 4.2.1** (latest stable at the time of writing, WebGL renderer, Arcade Physics), JavaScript ES modules, **Vite 8**
- Portrait 9:16 (720×1280 logical), touch / mouse / keyboard
- All art and audio are generated procedurally at runtime: no image or audio files, no network, no backend
- Works offline once loaded (service worker in production builds)

> **Status: Phase 1 of 5 (playable core).** Combat, enemies, abilities, bosses, extra environments,
> progression screens and Capacitor packaging are planned for later phases (see *Roadmap*).

## Quick start

```bash
cd flappy-ninja
npm install
npm run dev        # dev server on http://localhost:5173 (also on your LAN for phone testing)
npm run build      # production build into dist/
npm run preview    # serve the production build on http://localhost:4173
npm test           # unit + fairness tests (Vitest)
npm run test:e2e   # browser smoke test (needs `npm run build` first and Playwright with Chromium)
```

URL flags: `?debug` draws Arcade Physics bodies; `?autopilot` lets a bot fly (demo / testing);
`?test` exposes `window.__flappyNinja` for automated tests.

## How to play

| Action | Touch | Mouse | Keyboard |
| --- | --- | --- | --- |
| Fly (flap) | tap anywhere | click | Space / ↑ / W / Enter |
| Pause | ⏸ button | ⏸ button | Esc / P |
| Retry after defeat | RETRY | RETRY | Space / Enter |

- Fly through the gaps between bamboo bundles. Touching bamboo or the ground ends the run.
- **+10** per gate. Passing within 20 px of an edge is a **near miss (+15)**. **Mon coins** give **+5** and go to your wallet.
- Near misses and coins build a **chain**. Keep it alive (3 s window) to reach **x2 → x5** multipliers on all points.
- Difficulty ramps over ~70 gates: faster scrolling, tighter gaps, closer gates, then moving gates.
- The game auto-pauses when the tab or app loses focus. Resuming shows a 3-2-1 countdown.

## What Phase 1 contains

| Area | Implemented |
| --- | --- |
| Core loop | Ready → playing → defeat → instant restart; pause / resume with countdown; auto-pause on blur |
| Movement | Gravity, flap impulse, terminal velocity, non-lethal ceiling, velocity-based tilt, squash on flap |
| Obstacles | Procedural gates with a **fairness guarantee** (see below), moving gates, object pooling |
| Scoring | Gates, near misses, coins, chain/multiplier tiers, animated HUD, popups |
| Persistence | Versioned `localStorage` save: best score, wallet, lifetime stats, settings; corrupt-save recovery |
| Presentation | Splash, main menu, HUD, pause, game over, settings (music / sfx volume, vibration, screen shake, reset) |
| Art | Rim-lit ninja with a verlet-simulated scarf, Bamboo Forest with 6 parallax layers, moon, mist, fireflies, sakura petals, falling leaves, shadow trail, hit sparks, flash, shake, hit-stop |
| Audio | Web Audio synth: jump, coin, gate, near miss, combo, hit, game over, new best, UI; generative koto / taiko / shakuhachi-style music; unlocks on first gesture |
| Mobile | FIT scaling, safe-area aware HUD, no scroll / zoom / long-press menu, multi-touch, large buttons |

### Fairness guarantee

`GapGenerator` uses the same physics model as the game to bound every transition:

- each gap is at least *hitbox + one flap arc + margin* tall;
- the centre shift between two gates never exceeds 65 % of what is reachable in the available time,
  assuming a pessimistic start (already falling or rising) and 0.12 s of reaction time;
- moving gates are slower than the climb rate, widen their gap, and are counted in the reach budget.

`tests/generator.test.js` plays 40 seeds × 250 gates (into the hardest difficulty) with a bot limited to one tap per 0.12 s, and all must be cleared.

## Project structure

```
flappy-ninja/
  index.html, vite.config.js, package.json
  public/            manifest, icon, service worker
  scripts/smoke.mjs  Playwright end-to-end test
  tests/             Vitest unit + fairness tests
  docs/ENGINE.md     engine modules and configuration reference
  src/
    main.js          Phaser game config, gesture lock, service-worker registration
    engine/          reusable Flappy Engine (no Flappy Ninja code)
      core/          Random, Pool, EventBus, math, deepMerge, SafeArea, PerformanceMonitor
      physics/       FlappyPhysics (pure maths), FlappyBodyController (Arcade body driver)
      input/         InputController, Haptics, AutoPilot
      obstacles/     DifficultyCurve, GapGenerator, GateField
      collision/     GateTracker (pass / near miss), shapes
      particles/     ParticleFX (named, pre-created emitters)
      audio/         AudioEngine (Web Audio synth), MusicSequencer
      scoring/       ScoreSystem
      progression/   StatsTracker
      storage/       SaveManager (versioned, migrations, fallbacks)
    games/ninja/     everything specific to Flappy Ninja
      config/        gameConfig, palette, sounds + music, effects, saveSchema
      art/           procedural textures (ninja, Bamboo Forest, FX, UI)
      characters/    Ninja, Scarf
      environments/  BambooForest
      obstacles/     BambooGateView, CoinView
      ui/            Button, Slider/Toggle, HUD, text theme
      services.js    save / audio / haptics singletons
    scenes/          Boot, Menu, Game, Pause, GameOver, Settings (+ OverlayScene base)
```

The suggested `public/assets/{sprites,backgrounds,audio,effects}` folders are not used yet: everything is generated in `src/games/ninja/art`
and `src/games/ninja/config/sounds.js`. Files added there later can be loaded with Phaser's loader in `BootScene`.

## Configuration

Gameplay numbers are in `src/games/ninja/config/gameConfig.js`, not in scene code:

| Key | Purpose |
| --- | --- |
| `layout` | player x, ceiling, ground line, spawn / despawn lines, generator band |
| `physics` | gravity, flap velocity, terminal speeds, hitbox radius, comfortable tap interval |
| `gates` | visual / collision width, cap forgiveness, near-miss distance |
| `generator` | fairness budget (safety, start-state pessimism, reaction time, moving-gate limits) |
| `difficulty` | per-parameter ramps (`from`, `to`, `startAt`, `length`, `ease`, `overtime`, `limit`) by gates passed |
| `scoring` | points per action, combo window and multiplier tiers |
| `coins`, `feel` | pickup radius and spacing; hit-stop, shake, delays, countdown |

See **docs/ENGINE.md** for each module's API and how to build another flappy game on the engine.

## Testing done

- `npm test`: 28 tests (physics, generator fairness, scoring, gate passage, stats, save manager incl. corruption,
  migrations, newer-version backup, storage failure, pooling, event bus, difficulty curve).
- `npm run test:e2e`: 22 checks in headless Chromium emulating a Pixel 7 with touch: WebGL active, splash → menu → game
  via touch, flap physics, collision → defeat, game over, Space restart, no listener duplication after repeated restarts,
  autopilot clears 10+ gates with real Arcade Physics, pool reuse, pause freezes the world, countdown, save persists
  across reloads, settings screen, corrupt-save recovery, audio unlock, **no console errors**.
- Game logic (input, gameplay, physics, particles) measured at about 0.7–0.9 ms per frame in the test container.

## Known limitations (Phase 1)

- **Not tested on physical phones or iOS Safari.** Mobile behaviour was verified in Chromium device emulation only.
  Frame rate was measured only with software rendering (~13 FPS, not representative), so 60 FPS on real devices is
  still to be confirmed.
- Audio was verified to unlock and play without errors, but the mix has not been listened to on real speakers.
- FIT scaling letterboxes very tall phones (e.g. 20:9) with dark bars above and below the 9:16 play area.
- Vibration uses the Web Vibration API, which iOS Safari does not support.
- The offline service worker is only registered in production builds outside iframes, and has not been tested yet.

## Roadmap

| Phase | Scope |
| --- | --- |
| 1 ✅ | Playable core: one ninja, Bamboo Forest, gates, physics, scoring, restart, persistence |
| 2 | Shadow energy, Shadow Dash, Katana Slash, auto-Shuriken, Shadow Clone, Slow Time; enemies (Rival Ninja, Flying Samurai, Shadow Spirit, Demon Bat, Oni Warrior, shuriken traps) |
| 3 | Moonlight Village, Ancient Temple, Haunted Mountain, Crimson Castle; bosses (Crimson Samurai, Shadow Oni, Spirit Dragon); XP / levels, characters, skins, shop, achievements, daily challenges, statistics |
| 4 | Audio-visual polish, performance profiling on devices, mobile testing |
| 5 | Capacitor Android / iOS projects, cloud build docs; disabled-by-default service interfaces for ads, IAP, analytics, leaderboards |
