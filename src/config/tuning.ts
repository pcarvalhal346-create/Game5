/** Every gameplay number lives here. Units: metres, seconds, radians. */
export const TUNING = {
  loop: { step: 1 / 120, maxFrame: 0.1 },

  vehicle: {
    halfLength: 2.15,
    halfWidth: 0.92,
    wheelRadius: 0.355,
    mass: 1150,
    // Longitudinal
    maxAccel: 9.2, // traction limit at low speed
    power: 228, // power / mass: accel = power / v once above the traction limit
    airDrag: 0.00063,
    rolling: 0.25,
    engineBrake: 1.6,
    brake: 15,
    handbrake: 6.5,
    reverseAccel: 5,
    reverseMax: 12,
    shiftTime: 0.16,
    gearTops: [17, 28, 39, 50, 61, 72], // m/s at the rev limiter
    // Grip steering
    latGrip: 18, // max lateral acceleration
    slipKill: 9, // how quickly sideways velocity is removed (1/s)
    minTurnRadius: 7.5,
    steerIn: 5.5, // keyboard steering smoothing (1/s)
    steerOut: 8,
    steerCalm: 0.5, // share of the steering speed left at top speed
    // Driving help for people (rivals drive without it)
    assistSettle: 1.8, // 1/s, lines the car up with the road when the wheel is released
    assistBend: 0.65, // share of the road's own curvature steered automatically
    assistEdge: 1.1, // rad/s, strongest nudge away from a barrier
    assistEdgeZone: 3.2, // metres from the barrier where the nudge starts
    easeBrake: 0.6, // strongest automatic braking with the automatic throttle
    easeMargin: 0.94, // share of the ideal corner speed allowed before it helps
    yawResponse: 9,
    brakeTurnIn: 0.14, // weight on the nose sharpens the turn-in
    throttlePush: 0.05,
    // Drift
    driftMinSpeed: 15,
    driftBase: 0.34, // slip angle held with neutral steering
    driftSteer: 0.3, // extra slip from steering into / out of the slide
    driftLift: 0.2, // slip lost when lifting off the throttle
    driftLat: 17.5, // cornering acceleration while sliding
    driftScrub: 5.2, // speed lost per radian of slip
    driftSpring: 6.5,
    driftYawResponse: 8,
    driftExit: 0.09,
    gripRecovery: 2.2, // 1/s, back to full grip after a slide
    // Vertical
    gravity: 22,
    snap: 0.12,
  },

  nitro: {
    start: 0.3, // tank on the grid
    min: 0.12, // smallest charge that lights
    // One tap burns; a second tap inside the marked zone is a perfect; two quick taps on a full tank are the shockwave.
    stages: [
      { burn: 0.3, push: 8.5, top: 84 }, // tank per second, extra acceleration fading out at `top` (m/s)
      { burn: 0.21, push: 10.5, top: 88 },
      { burn: 0.3, push: 15, top: 96 },
    ],
    zone: [0.36, 0.6], // share of the tank left at ignition where a second tap is perfect
    full: 0.97, quick: 0.45, // shockwave: tank needed, seconds between the taps
    bottle: 0.2, air: 0.14, stunt: 0.14, takedown: 0.3, whirl: 0.06, // air is per second
    trickle: 0.012, // per second, always
    drift: 0.2, // per second of a deep slide
    draft: 0.1, // per second in another car's wake
    overtake: 0.16, // per car passed
    draftRange: 26, draftWidth: 1.9, draftDrag: 0.7, // air drag left in the wake
  },

  stunt: {
    lift: 12, // fastest climb off a ramp, m/s
    whirl: 0.75, whirlRest: 1.6, tapGap: 0.32, // 360: length, pause before the next, seconds between DRIFT taps
    swipe: 2.2, ram: 7, // closing speed that wrecks a rival: with nitro, without
    wreck: 2.2, shield: 2.5, // seconds out of the race, then untouchable
    slow: 0.32, slowTime: 0.75, // slow motion after a takedown
    lane: 11, // m/s across the road with automatic steering
  },

  traffic: {
    speed: [19, 25], // m/s, slowest and fastest civilian
    nearSpeed: 12, nearGap: 1.15, near: 0.1, // a close pass: speed difference, metres between the doors, nitro earned
    sweep: 0.08, // nitro for knocking one away with nitro lit
    keep: 0.66, keepNitro: 0.93, // speed left after hitting one, without and with nitro
    wreck: 2.4, // seconds before it returns somewhere else
    brakeRange: 1.5, // seconds ahead that the rivals look for it
  },

  surface: {
    asphalt: { grip: 1, drag: 0, rough: 0 },
    curb: { grip: 0.96, drag: 0.2, rough: 0.35 },
    grass: { grip: 0.62, drag: 5, rough: 0.8 },
    gravel: { grip: 0.55, drag: 7, rough: 1 },
  },

  collision: { wallBounce: 0.28, wallFriction: 0.12, carBounce: 0.35, carRadius: 1.0, carAxle: 1.15 },

  suspension: { stiffness: 95, damping: 11, roll: 0.0042, pitch: 0.0032, heave: 0.02 },

  track: {
    halfWidth: 8,
    curb: 1.1,
    bankMax: 0.075,
    sampleSpacing: 2,
  },

  race: { laps: 3, checkpoints: 8, countdown: 3, opponents: 3, gridGap: 9 },

  ai: {
    lateral: 15.2, // cornering acceleration the drivers plan for
    brake: 10,
    lookBase: 9,
    lookSpeed: 0.42,
    passDistance: 26,
    passOffset: 3.1,
    skills: [0.985, 0.955, 0.925],
    attack: { facil: 0, normal: 0.45, dificil: 1 }, attackEvery: 5.5, attackTime: 0.9, // rivals leaning on the player: strength, seconds between and length
    levels: { facil: 0.82, normal: 0.9, dificil: 0.99 }, // pace of the whole field
    rubberRange: 160,
    rubberAhead: 0.07, // leader slows a little…
    rubberBehind: 0.045, // …and stragglers find some pace
  },

  camera: {
    distance: 6,
    height: 1.85,
    look: 1.0,
    lookAhead: 7,
    follow: 7,
    driftFollow: 0.55, // share of the slip angle the camera follows
    fov: 50,
    fovSpeed: 18,
    fovBoost: 13,
    anticipation: 0.16,
    hood: { fov: 56 },
  },
} as const;

export type SurfaceKind = keyof typeof TUNING.surface;
