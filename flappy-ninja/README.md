# Flappy Ninja

An endless, one-touch ninja arcade game for mobile browsers, built on a reusable **Flappy Engine**.

- **Phaser 4.2.1** (latest stable at the time of writing, WebGL renderer, Arcade Physics), JavaScript ES modules, **Vite 8**
- Portrait 9:16 (720×1280 logical), touch / mouse / keyboard
- All art and audio are generated procedurally at runtime: no image or audio files, no network, no backend
- Works offline once loaded (service worker in production builds)

> **Status: Phase 2 of 5 (core + combat).** Phase 1 (core loop) and Phase 2 (shadow energy, four ninja arts,
> auto-shuriken, six enemies) are done. Bosses, extra environments, progression screens and Capacitor packaging
> come in later phases (see *Roadmap*).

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
| Use equipped ninja art | round button, bottom right | click it | E / Shift |
| Choose ninja art (before a run) | tap one of the 4 icons | click | 1 – 4 |
| Pause | ⏸ button | ⏸ button | Esc / P |
| Retry after defeat | RETRY | RETRY | Space / Enter |

- Fly through the gaps between bamboo bundles. Touching bamboo or the ground ends the run.
- **+10** per gate. Passing within 20 px of an edge is a **near miss (+15)**. **Mon coins** give **+5** and go to your wallet.
- Near misses and coins build a **chain**. Keep it alive (3 s window) to reach **x2 → x5** multipliers on all points.
- Difficulty ramps over ~70 gates: faster scrolling, tighter gaps, closer gates, then moving gates.
- The game auto-pauses when the tab or app loses focus. Resuming shows a 3-2-1 countdown.

### Combat (Phase 2)

The game stays **one-touch**: the ninja throws **shuriken automatically** at the nearest foe ahead (free, every 0.8 s,
with lead aiming). The **ability button** is optional. It fires the one **ninja art** you equipped before the run and
costs **shadow energy**.

**Shadow energy** (0–100) starts at 25. You earn it from gates (+5), near misses (+8), coins (+2), defeated foes
(+8 to +30) and a slow trickle (+1.5/s). A purple bar shows it, with a tick at the equipped art's cost.

| Art | Cost | Cooldown | Effect |
| --- | --- | --- | --- |
| **Shadow Dash** | 30 | 3.5 s | 0.55 s glide (gravity ×0.15). You pass through foes, **shuriken traps and enemy projectiles**, cutting them (5 damage, once per foe), with 0.25 s of grace after. Bamboo and the ground stay solid. |
| **Katana Slash** | 25 | 2.5 s | Instant circular cut, radius 210: 3 damage to every foe and destroys enemy projectiles inside it |
| **Shadow Clone** | 45 | 9 s | A twin trails you for 7 s and throws its own shuriken. It **absorbs one hit** from a foe or projectile, then you get 1 s of grace. |
| **Slow Time** | 50 | 12 s | 4 s at 45 % world speed (scrolling, moving gates, enemies, their shots and spawns); you keep full speed. The colour grade shifts. |

A cooldown starts only after the effect ends. The button shows each state: gold ring = ready; filling violet ring =
charging energy (cost in red); dark sweep + seconds = cooling down; draining ring = active. A denied press shakes
the button and plays a buzz. The game also chimes when the art becomes ready.

**Enemies** appear progressively, by gates passed. Each one's first appearance is announced (*NEW FOE*). Touching a foe or its
projectile ends the run, unless you are dashing or the clone takes the hit.

| Foe | From gate | HP | Behaviour |
| --- | --- | --- | --- |
| Demon Bat | 6 | 1 | Fast and wobbly, flies straight through |
| Rival Ninja | 15 | 2 | Hovers on the right and throws aimed shuriken after a 0.5 s "!" warning, then leaps away |
| Shuriken Trap | 24 | 2 | Spinning blade between two gates. It is placed **off the safe line** and only sweeps away from it. **Deflects shuriken**, so cut it with Slash or Dash. |
| Shadow Spirit | 34 | 1 | Drifts toward you and phases in and out. It is harmless and immune while faded, and flickers before turning solid. |
| Flying Samurai | 46 | 2 | Marks a red lane (tracks you, then locks for 0.45 s), then charges straight along it |
| Oni Warrior | 60 | 6 | Mini-boss: bobs on the right for 8 s and lobs telegraphed fireballs (0.65 s warning). Retreats right. |

Defeating a foe scores *10 × its value* (20 to 120 points) and counts as a style action for the chain.

## What Phase 1 contains (core)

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

Combat fairness rules (Phase 2): every ranged attack and charge has a visible and audible warning of at least 0.5 s;
nothing enters from the left or leaves through the player's column; traps never enter the corridor between two gaps
(unit-tested over 500 random gate pairs). Enemies are announced the first time they appear.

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
    modules/         reusable gameplay modules (Phase 2, no Flappy Ninja code)
      combat/        EnergyMeter, ProjectileSystem (pooled), Targeting (pick + lead aim)
      abilities/     AbilitySystem (costs, cooldowns, durations, exclusivity, equip slot)
      enemies/       EnemyDirector (when / what, progressive intros), EnemyManager (pooling, damage, death)
    games/ninja/     everything specific to Flappy Ninja
      config/        gameConfig, abilities, enemies, palette, sounds + music, effects, saveSchema
      art/           procedural textures (ninja, Bamboo Forest, enemies, FX, UI)
      combat/        NinjaCombat (energy, arts, auto-shuriken, enemies, overlaps, Slow Time filter)
      enemies/       enemyTypes (6 behaviours + trap placement), Telegraphs (warnings)
      characters/    Ninja, Scarf
      environments/  BambooForest
      obstacles/     BambooGateView, CoinView
      ui/            Button, Slider/Toggle, HUD, CombatHUD (ability button, energy bar, banner, art selector), theme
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

Combat numbers are in `config/abilities.js` (energy gains, auto-shuriken, each art's cost, cooldown, duration and
effect) and `config/enemies.js` (per-foe stats, unlock gate, weights, caps and spawn pacing).

See **docs/ENGINE.md** for each module's API and how to build another flappy game on the engine.

## Testing done

Phase 2 additions:

- `npm test`: 41 tests in total. The 13 new ones cover energy, ability cooldown/duration/exclusivity/denial, target
  picking, lead aiming (simulated intercept), director pacing, caps, progressive intros of all six foes, and trap placement
  fairness.
- `npm run test:e2e`: 35 checks in total. The 13 new ones cover the art selector by touch (doesn't start the run),
  persistence of the equipped art, enemies spawning in an autopilot run, the ability button by touch, the clone absorbing
  a hit, auto-shuriken kills (score + energy), denial without energy, Slash killing a foe and cutting a projectile, Dash
  passing through a foe and a fireball, Slow Time slowing the world and adding then removing its camera filter, death by
  enemy projectile, and combat stats saved.
- Exploratory autopilot runs with natural spawning (up to 65 gates and an 18-foe run, all six types seen) had no console errors.
  Game logic stayed at about 0.7–1.0 ms per frame.

Phase 1:

- `npm test`: 28 tests (physics, generator fairness, scoring, gate passage, stats, save manager incl. corruption,
  migrations, newer-version backup, storage failure, pooling, event bus, difficulty curve).
- `npm run test:e2e`: 22 checks in headless Chromium emulating a Pixel 7 with touch: WebGL active, splash → menu → game
  via touch, flap physics, collision → defeat, game over, Space restart, no listener duplication after repeated restarts,
  autopilot clears 10+ gates with real Arcade Physics, pool reuse, pause freezes the world, countdown, save persists
  across reloads, settings screen, corrupt-save recovery, audio unlock, **no console errors**.
- Game logic (input, gameplay, physics, particles) measured at about 0.7–0.9 ms per frame in the test container.

## Known limitations

Phase 2:

- **Balance comes from automated play, not human playtests.** In the autopilot runs, enemies were never the cause of
  death; that bot steers only for gates and uses arts automatically. A human may find the later foes (Samurai, Oni)
  harder or easier than intended. All numbers are in `config/enemies.js` / `config/abilities.js`.
- New sounds (shuriken, arts, warnings, roar) are synthesised like the rest. They were checked to play without errors, but
  not listened to.
- One-hit defeat stays the rule. There is no health bar; the Shadow Clone is the only shield.

Phase 1:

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
| 2 ✅ | Shadow energy, Shadow Dash, Katana Slash, auto-Shuriken, Shadow Clone, Slow Time; enemies (Rival Ninja, Flying Samurai, Shadow Spirit, Demon Bat, Oni Warrior, shuriken traps) |
| 3 | Moonlight Village, Ancient Temple, Haunted Mountain, Crimson Castle; bosses (Crimson Samurai, Shadow Oni, Spirit Dragon); XP / levels, characters, skins, shop, achievements, daily challenges, statistics |
| 4 | Audio-visual polish, performance profiling on devices, mobile testing |
| 5 | Capacitor Android / iOS projects, cloud build docs; disabled-by-default service interfaces for ads, IAP, analytics, leaderboards |
