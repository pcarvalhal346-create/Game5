# Flappy Engine reference

The engine (`src/engine`) contains the rules every flappy-style game shares. It never imports from `src/games`.
Most modules are pure JavaScript and run in Node (unit-tested); only a few are Phaser adapters.

| Module | Phaser? | Responsibility |
| --- | --- | --- |
| `core/Random` | no | Seedable mulberry32 PRNG (`next`, `range`, `int`, `chance`, `pick`, `weighted`, `seedFromString`) |
| `core/Pool` | no | Object pool with `obtain` / `release` hooks and prewarming |
| `core/EventBus` | no | Small emitter; `on()` returns an unsubscribe function |
| `core/math`, `core/deepMerge` | no | clamp / lerp / damp / easing; immutable config merge + `deepFreeze` |
| `core/SafeArea` | DOM | CSS `env(safe-area-inset-*)` converted to game pixels for a FIT-scaled canvas |
| `core/PerformanceMonitor` | no | Samples FPS and lowers a 0.4–1 quality level on slow devices |
| `physics/FlappyPhysics` | no | Arcade-matching integration (`stepBody`, `simulate`), `apexHeight`, `verticalReach`, `minimumFairGap` |
| `physics/FlappyBodyController` | yes | Drives an Arcade body: flap, gravity on/off, ceiling clamp, tilt |
| `input/InputController` | yes | Pointer + keyboard → `action` / `pause` / `ability`; ignores taps on UI; removes itself on scene shutdown |
| `input/Haptics` | DOM | Vibration with a swappable backend (for `@capacitor/haptics` later) |
| `input/AutoPilot` | no | Predictive flap bot for tests and attract modes |
| `obstacles/DifficultyCurve` | no | Data-driven parameter ramps |
| `obstacles/GapGenerator` | no | Fair, seeded gate generation |
| `obstacles/GateField` | no | Scrolls gates and coins, spawns by distance, tracks passes, drives game-supplied views |
| `collision/GateTracker` | no | Per-gate pass and near-miss measurement |
| `collision/shapes` | no | Circle/rect/gate intersection helpers |
| `particles/ParticleFX` | yes | Named emitters created once per scene; `burst(name, x, y)` |
| `audio/AudioEngine` | Web Audio | Gesture unlock, music / sfx buses, shared reverb, recipe-based synth voices |
| `audio/MusicSequencer` | Web Audio | Look-ahead generative music from a scale + instrument recipes |
| `scoring/ScoreSystem` | no | Points, chain, multiplier tiers, events (`score`, `comboTier`, `comboBreak`) |
| `progression/StatsTracker` | no | Folds a run into lifetime stats |
| `storage/SaveManager` | localStorage | Versioned saves, migrations, defaults merge, corruption backup, memory fallback |

## Gameplay modules (`src/modules`, Phase 2)

Reusable building blocks above the engine: they may import from `src/engine` but never from `src/games`.

| Module | Phaser? | Responsibility |
| --- | --- | --- |
| `combat/EnergyMeter` | no | Clamped resource with `add`, `canSpend`, `spend`, `ratio`, change callback |
| `combat/Targeting` | no | `pickTarget(shooter, targets, {minRange, maxRange, maxVertical})`, `leadDirection(shooter, target, speed)` |
| `combat/ProjectileSystem` | yes | Pooled kinematic projectiles with circle bodies; `fire(spec)`, `update(dt, timeScale)`, `kill`, `clear` |
| `abilities/AbilitySystem` | no | Ability defs `{id, cost, cooldown, duration, exclusive}`; `use`, `canUse`/`blockReason`, `equip`, `cancel`; events `activated` / `ended` / `denied` / `ready`. The cooldown starts when the effect ends. |
| `enemies/EnemyDirector` | no | Pacing by progress (interval and max-alive ramps, jitter), per-type unlock / weight / growth / cap; forces and flags the first spawn of each new type (`intro`) |
| `enemies/EnemyManager` | yes | Per-type pools of physics sprites; behaviour objects `{spawn, update, onDamage, onDeath, canSpawn?}`; `damage` with hit flash, `kill`, out-of-bounds release, `data.cleanup` hook; flags `vulnerable`, `harmful`, `targetable` |

A game wires them together in one place (Flappy Ninja: `games/ninja/combat/NinjaCombat.js`). That place owns the
Arcade overlaps (player ↔ enemies, player ↔ enemy shots, player shots ↔ enemies) and gates them in process callbacks by
run state, dash / grace / clone shield, and `harmful` / `vulnerable`.

**Time scaling (Slow Time):** `NinjaCombat.worldScale` (eased) is passed as the scroll speed factor and as
`GateField.timeScale` (gate motion). It also scales enemy updates, enemy projectiles and the director clock. The player's
physics and shuriken are never scaled. The colour grade is a Phaser 4 camera filter
(`camera.filters.internal.addColorMatrix()`), which is added only while active and removed afterwards.

## Frame order (GameScene)

Arcade Physics runs with `customUpdate: true` and `fixedStep: false`. The scene steps the world itself with a
clamped delta (max 50 ms), which keeps motion smooth on 60, 90 and 120 Hz screens and makes pausing exact:

1. input: a flap sets the body's vertical velocity
2. `ninja.preStep`: ceiling clamp, tilt, pose
3. `GateField.update`: moves gates and coins (kinematic bodies, `body.moves = false`), measures passes
4. `NinjaCombat.update`: energy, abilities, Slow Time, spawns, enemy AI, projectiles, auto-shuriken, clone
5. `physics.world.update`: integrates the player and runs overlaps (gate = defeat, coin = pickup, combat overlaps)
6. Phaser `POST_UPDATE`: Arcade writes positions back; the scarf follows the head

Gate, enemy and projectile bodies follow their sprites because Arcade re-reads each body's position from its game
object at the start of every step. That is why Slow Time can scale them without touching the player.

## Building another game on the engine

1. Create `src/games/<name>/config` with physics, layout, difficulty, scoring, sounds and save schema objects.
2. Provide a player sprite with an Arcade body and wrap it in `FlappyBodyController`.
3. Implement gate and coin **views** with `show(entity)`, `sync(entity)` and `hide()`, and pass factories to `GateField`.
4. Feed `gatePassed` events and overlap callbacks into `ScoreSystem`. At the end of a run, save with `SaveManager.update` and `applyRunToStats`.
5. Re-run `tests/generator.test.js` against your config to confirm the layouts stay fair.

## Save format

```json
{ "version": 1, "savedAt": 1764950000000, "data": { "profile": {}, "stats": {}, "settings": {} } }
```

Stored under `flappy-ninja.save`. To change the shape, bump `SAVE_VERSION` in `games/ninja/config/saveSchema.js`
and add `SAVE_MIGRATIONS[oldVersion] = (data) => newData`. Purely additive fields only need a default.
