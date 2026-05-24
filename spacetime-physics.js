const WORLD_BOUNDS = 18;
const GRID_SEGMENTS = 120;
const TRAIL_LIMIT = 220;
const SURFACE_SCALE = 0.095;
const FIELD_SCALE = 0.3;
const MASS_SOFTENING = 1.3;
const PHOTON_SPEED = 8.8;

let massCounter = 0;
let bodyCounter = 0;

function createSimulationState() {
  return {
    bounds: WORLD_BOUNDS,
    worldSize: WORLD_BOUNDS * 2,
    gridSegments: GRID_SEGMENTS,
    masses: [],
    bodies: [],
    maxMasses: 6,
    pendingMass: 42,
    pendingBlackHole: false,
    simulationSpeed: 1,
    physicsMode: "relativistic",
    visual: {
      heatmap: true,
      showVectors: true,
      showLensingRings: true
    },
    emitter: {
      x: -12,
      y: 0,
      angle: 0,
      particleSpeed: 4.3,
      photonBurst: 3,
      photonSpeed: PHOTON_SPEED
    }
  };
}

function setMaxMasses(state, value) {
  state.maxMasses = value;

  while (state.masses.length > state.maxMasses) {
    state.masses.shift();
  }
}

function addMass(state, x, y, mass, options = {}) {
  const blackHole = Boolean(options.blackHole);
  const horizonRadius = blackHole ? computeEventHorizonRadius(mass) : 0;

  const source = {
    id: `mass-${++massCounter}`,
    x: clamp(x, -state.bounds + 0.5, state.bounds - 0.5),
    y: clamp(y, -state.bounds + 0.5, state.bounds - 0.5),
    mass,
    type: blackHole ? "black-hole" : "mass",
    horizonRadius,
    lensRadius: blackHole ? horizonRadius * 1.85 : 0
  };

  state.masses.push(source);

  while (state.masses.length > state.maxMasses) {
    state.masses.shift();
  }

  return source;
}

function resetSimulation(state) {
  state.masses.length = 0;
  state.bodies.length = 0;
}

function launchParticle(state, options = {}) {
  const angle = options.angle ?? state.emitter.angle;
  const speed = options.speed ?? state.emitter.particleSpeed;
  const originX = options.x ?? state.emitter.x;
  const originY = options.y ?? state.emitter.y;

  const buildParticle = (mode, color, ghost, speedScale) => ({
    id: `body-${++bodyCounter}`,
    kind: "particle",
    mode,
    ghost,
    color,
    x: originX,
    y: originY,
    z: surfaceHeightAt(state, originX, originY) + 0.28,
    vx: Math.cos(angle) * speed * speedScale,
    vy: Math.sin(angle) * speed * speedScale,
    trail: []
  });

  if (state.physicsMode === "compare") {
    state.bodies.push(
      buildParticle("relativistic", "#f6b65c", false, 1),
      buildParticle("newtonian", "#ff7352", true, 0.94)
    );
  } else if (state.physicsMode === "newtonian") {
    state.bodies.push(buildParticle("newtonian", "#ff9f63", false, 1));
  } else {
    state.bodies.push(buildParticle("relativistic", "#f6b65c", false, 1));
  }
}

function launchOrbiter(state) {
  if (!state.masses.length) {
    launchParticle(state);
    return;
  }

  const anchor = findNearestMass(state, state.emitter.x, state.emitter.y) || state.masses[0];
  const dx = state.emitter.x - anchor.x;
  const dy = state.emitter.y - anchor.y;
  const radialAngle = Math.atan2(dy, dx);
  const orbitRadius = Math.max(
    anchor.type === "black-hole" ? anchor.horizonRadius + 2.4 : 3.2,
    Math.hypot(dx, dy)
  );
  const orbitX = anchor.x + Math.cos(radialAngle) * orbitRadius;
  const orbitY = anchor.y + Math.sin(radialAngle) * orbitRadius;
  const tangentialAngle = radialAngle + Math.PI / 2;
  const orbitalSpeed = Math.sqrt((FIELD_SCALE * anchor.mass * 6.4) / (orbitRadius + 0.8));

  launchParticle(state, {
    x: orbitX,
    y: orbitY,
    angle: tangentialAngle,
    speed: orbitalSpeed
  });
}

function emitPhotonBurst(state, options = {}) {
  const count = options.count ?? state.emitter.photonBurst;
  const originX = options.x ?? state.emitter.x;
  const originY = options.y ?? state.emitter.y;
  const baseAngle = options.angle ?? state.emitter.angle;
  const spread = count > 1 ? Math.min(0.09 * count, 0.42) : 0;
  const speed = state.emitter.photonSpeed;

  const buildPhoton = (angle, mode, color, ghost) => ({
    id: `body-${++bodyCounter}`,
    kind: "photon",
    mode,
    ghost,
    color,
    x: originX,
    y: originY,
    z: surfaceHeightAt(state, originX, originY) + 0.18,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    speed,
    trail: []
  });

  for (let index = 0; index < count; index += 1) {
    const t = count === 1 ? 0.5 : index / (count - 1);
    const angle = baseAngle + (t - 0.5) * spread;

    if (state.physicsMode === "compare") {
      state.bodies.push(
        buildPhoton(angle, "relativistic", "#7fe0ff", false),
        buildPhoton(angle, "newtonian", "#f2717a", true)
      );
    } else if (state.physicsMode === "newtonian") {
      state.bodies.push(buildPhoton(angle, "newtonian", "#9ad2ff", false));
    } else {
      state.bodies.push(buildPhoton(angle, "relativistic", "#7fe0ff", false));
    }
  }
}

function advanceSimulation(state, deltaSeconds) {
  if (!state.bodies.length) {
    return;
  }

  const scaledDelta = Math.min(deltaSeconds * state.simulationSpeed, 0.05);
  const steps = 2;
  const stepDelta = scaledDelta / steps;

  for (let step = 0; step < steps; step += 1) {
    for (const body of state.bodies) {
      stepBody(state, body, stepDelta);
    }
  }

  state.bodies = state.bodies.filter((body) => body.active !== false);
}

function surfaceHeightAt(state, x, y) {
  if (!state.masses.length) {
    return 0;
  }

  let depth = 0;

  for (const source of state.masses) {
    const dx = x - source.x;
    const dy = y - source.y;
    const distanceSq = dx * dx + dy * dy;
    const softening = getSourceSoftening(source);
    const denominator = Math.sqrt(distanceSq + softening * softening);
    const baseWell = getEffectiveMass(source) / denominator;
    const singularityBoost =
      source.type === "black-hole"
        ? source.mass * 0.22 / (Math.sqrt(distanceSq) + 0.45)
        : 0;

    depth += baseWell + singularityBoost;
  }

  return Math.max(-10.5, -depth * SURFACE_SCALE);
}

function curvatureStrengthAt(state, x, y) {
  return clamp(Math.abs(surfaceHeightAt(state, x, y)) / 9.4, 0, 1);
}

function strongestCurvature(state) {
  if (!state.masses.length) {
    return 0;
  }

  return state.masses.reduce((peak, source) => {
    const sampleX = source.x + (source.type === "black-hole" ? source.horizonRadius * 1.15 : 0.7);
    return Math.max(peak, curvatureStrengthAt(state, sampleX, source.y));
  }, 0);
}

function stepBody(state, body, deltaSeconds) {
  const field = sampleField(state, body.x, body.y, body.mode, body.kind);
  const timeScale = sampleTimeScale(state, body.x, body.y, body.mode);

  if (body.kind === "particle") {
    body.vx += field.x * deltaSeconds;
    body.vy += field.y * deltaSeconds;
    body.x += body.vx * deltaSeconds * timeScale;
    body.y += body.vy * deltaSeconds * timeScale;
  } else {
    body.vx += field.x * deltaSeconds * (body.mode === "relativistic" ? 1.65 : 0.82);
    body.vy += field.y * deltaSeconds * (body.mode === "relativistic" ? 1.65 : 0.82);

    const speed = Math.hypot(body.vx, body.vy) || 1;
    const normalized = body.speed / speed;
    body.vx *= normalized;
    body.vy *= normalized;

    body.x += body.vx * deltaSeconds * timeScale;
    body.y += body.vy * deltaSeconds * timeScale;
  }

  body.z = surfaceHeightAt(state, body.x, body.y) + (body.kind === "photon" ? 0.18 : 0.28);
  trackTrail(body);

  if (crossedEventHorizon(state, body)) {
    body.active = false;
    return;
  }

  if (Math.abs(body.x) > state.bounds * 1.35 || Math.abs(body.y) > state.bounds * 1.35) {
    body.active = false;
  }
}

function sampleField(state, x, y, mode, kind) {
  let ax = 0;
  let ay = 0;

  for (const source of state.masses) {
    const dx = source.x - x;
    const dy = source.y - y;
    const softening = getSourceSoftening(source);
    const radiusSq = dx * dx + dy * dy + softening * softening;
    const radius = Math.sqrt(radiusSq);
    const invRadiusCubed = 1 / (radiusSq * radius);
    const compactness =
      source.type === "black-hole"
        ? source.horizonRadius / Math.max(radius, source.horizonRadius + 0.15)
        : clamp(source.mass / ((radius + 3) * 120), 0, 0.32);

    const relativisticBoost =
      mode === "relativistic"
        ? 1 +
          (kind === "photon" ? 3.1 : 1.7) *
            Math.pow(compactness, source.type === "black-hole" ? 1.35 : 1.1)
        : 1;
    const effectiveMass = getEffectiveMass(source);
    const scale = kind === "photon" ? FIELD_SCALE * 0.55 : FIELD_SCALE;
    const pull = scale * effectiveMass * invRadiusCubed * relativisticBoost;

    ax += dx * pull;
    ay += dy * pull;
  }

  return { x: ax, y: ay };
}

function sampleTimeScale(state, x, y, mode) {
  if (mode !== "relativistic" || !state.masses.length) {
    return 1;
  }

  let slowest = 1;

  for (const source of state.masses) {
    if (source.type !== "black-hole") {
      continue;
    }

    const radius = Math.max(Math.hypot(x - source.x, y - source.y), source.horizonRadius + 0.05);
    const localScale = Math.sqrt(
      Math.max(0.16, 1 - source.horizonRadius / Math.max(radius, source.horizonRadius + 0.25))
    );

    slowest = Math.min(slowest, localScale);
  }

  return clamp(slowest, 0.26, 1);
}

function crossedEventHorizon(state, body) {
  for (const source of state.masses) {
    if (source.type !== "black-hole") {
      continue;
    }

    const radius = Math.hypot(body.x - source.x, body.y - source.y);

    if (radius <= source.horizonRadius) {
      return true;
    }
  }

  return false;
}

function trackTrail(body) {
  body.trail.push({ x: body.x, y: body.y, z: body.z });

  if (body.trail.length > TRAIL_LIMIT) {
    body.trail.shift();
  }
}

function findNearestMass(state, x, y) {
  let nearest = null;
  let distance = Number.POSITIVE_INFINITY;

  for (const source of state.masses) {
    const candidate = Math.hypot(source.x - x, source.y - y);
    if (candidate < distance) {
      nearest = source;
      distance = candidate;
    }
  }

  return nearest;
}

function computeEventHorizonRadius(mass) {
  return Math.max(1.05, Math.sqrt(mass) * 0.46);
}

function getSourceSoftening(source) {
  return source.type === "black-hole"
    ? Math.max(0.62, source.horizonRadius * 0.55)
    : MASS_SOFTENING;
}

function getEffectiveMass(source) {
  return source.type === "black-hole" ? source.mass * 1.55 : source.mass;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

window.RelativitySandbox = window.RelativitySandbox || {};
window.RelativitySandbox.physics = {
  createSimulationState,
  setMaxMasses,
  addMass,
  resetSimulation,
  launchParticle,
  launchOrbiter,
  emitPhotonBurst,
  advanceSimulation,
  surfaceHeightAt,
  curvatureStrengthAt,
  strongestCurvature
};
