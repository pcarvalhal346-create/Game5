/** Every gameplay number lives here. Units: metres, seconds, radians. */
export const TUNING = {
  loop: { step: 1 / 120, maxFrame: 0.1 },

  vehicle: {
    halfLength: 2.15,
    halfWidth: 0.92,
    wheelRadius: 0.33,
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
    burn: 0.3, // tank per second
    push: 8.5, // extra acceleration, fading out at `top`
    top: 84, // m/s
    trickle: 0.012, // per second, always
    drift: 0.2, // per second of a deep slide
    draft: 0.1, // per second in another car's wake
    overtake: 0.16, // per car passed
    draftRange: 26, draftWidth: 1.9, draftDrag: 0.7, // air drag left in the wake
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
    verge: 3.2, // space between asphalt and barrier on straights
    runoff: 11, // the same, on the outside of corners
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
    levels: { facil: 0.82, normal: 0.9, dificil: 0.99 }, // pace of the whole field
    rubberRange: 160,
    rubberAhead: 0.07, // leader slows a little…
    rubberBehind: 0.045, // …and stragglers find some pace
  },

  camera: {
    distance: 6.1,
    height: 2.15,
    look: 1.05,
    lookAhead: 7,
    follow: 7,
    driftFollow: 0.55, // share of the slip angle the camera follows
    fov: 50,
    fovSpeed: 17,
    fovBoost: 9,
    anticipation: 0.16,
    hood: { fov: 56 },
  },
} as const;

export type SurfaceKind = keyof typeof TUNING.surface;
