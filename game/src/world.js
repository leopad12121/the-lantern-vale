// The Lantern Vale — world definition.
// One analytic heightfield drives the terrain mesh, the player's feet, the
// cart and boat physics and the painted minimap, so they can never disagree.
// North is -Z, east is +X, Y is up. The vale is about 880 metres across.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const WORLD_R = 440;
export const WATER_Y = 2.1;

export const LAKE = { x: 140, z: 40, r: 88 };
export const VILLAGE = { x: -10, z: 70 };
export const WINDMILL = { x: -185, z: -125 };
export const LIGHTHOUSE = { x: 252, z: -52 };
export const STONE_CIRCLE = { x: -45, z: 265 };
export const PEAK = { x: 55, z: -345 };
export const DOCK = { x: 58, z: 84 };

// The dirt road loop: village -> lake shore -> lighthouse -> north pass ->
// windmill hill -> west fields -> stone circle -> back to the village.
export const ROAD = [
  [-10, 70], [38, 84], [72, 96], [96, 118], [122, 164], [186, 166],
  [230, 122], [246, 44], [252, -20], [238, -96], [196, -152], [128, -178],
  [40, -186], [-52, -172], [-128, -150], [-185, -125], [-216, -62],
  [-204, 22], [-168, 104], [-118, 176], [-72, 232], [-45, 262],
  [-30, 196], [-18, 128], [-10, 70],
];

function distToSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const len2 = dx * dx + dz * dz || 1;
  let t = ((px - ax) * dx + (pz - az) * dz) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + dx * t, cz = az + dz * t;
  return Math.hypot(px - cx, pz - cz);
}

export function roadDistance(x, z) {
  let best = Infinity;
  for (let i = 0; i < ROAD.length - 1; i++) {
    const d = distToSegment(x, z, ROAD[i][0], ROAD[i][1], ROAD[i + 1][0], ROAD[i + 1][1]);
    if (d < best) best = d;
  }
  return best;
}

function gauss(x, z, cx, cz, sigma, amp) {
  const dx = x - cx, dz = z - cz;
  return amp * Math.exp(-(dx * dx + dz * dz) / (2 * sigma * sigma));
}

function smoothstep(a, b, v) {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// Analytic terrain height. Gentle rolling meadow, a rim of hills so the vale
// feels enclosed, landmark hills, a carved lake basin and flattened pads
// under the village and the stone circle.
export function heightAt(x, z) {
  let h = 7
    + 2.6 * Math.sin(x * 0.011 + 1.7) * Math.cos(z * 0.009 - 0.6)
    + 1.5 * Math.sin(x * 0.023 - z * 0.017)
    + 0.7 * Math.cos(x * 0.051 + z * 0.043);
  const r = Math.hypot(x, z);
  h += 26 * smoothstep(300, 440, r);                    // enclosing rim
  h += gauss(x, z, PEAK.x, PEAK.z, 88, 66);             // snow peak, north
  h += gauss(x, z, WINDMILL.x, WINDMILL.z, 62, 17);     // windmill hill
  h += gauss(x, z, LIGHTHOUSE.x, LIGHTHOUSE.z, 55, 15); // lighthouse bluff
  h += gauss(x, z, -285, 190, 80, 20);                  // south-west shoulder
  h += gauss(x, z, 300, 230, 85, 18);                   // south-east shoulder
  // Mirror Lake basin: pull the ground down under the waterline.
  const lakeD = Math.hypot(x - LAKE.x, z - LAKE.z);
  const lakeBlend = 1 - smoothstep(LAKE.r * 0.72, LAKE.r * 1.06, lakeD);
  h = h * (1 - lakeBlend) + (-3.5) * lakeBlend;
  // Flatten pads where people build.
  const pads = [
    [VILLAGE.x, VILLAGE.z, 58, 7.2],
    [STONE_CIRCLE.x, STONE_CIRCLE.z, 30, 8.4],
    [WINDMILL.x, WINDMILL.z, 20, null],
    [LIGHTHOUSE.x, LIGHTHOUSE.z, 18, null],
  ];
  for (const [cx, cz, rad, target] of pads) {
    const d = Math.hypot(x - cx, z - cz);
    if (d < rad * 1.7) {
      const t = 1 - smoothstep(rad * 0.55, rad * 1.7, d);
      const goal = target === null ? h : target;
      // For hilltop pads, blend toward the height at the pad centre.
      const centreH = target === null ? padCentreHeight(cx, cz) : goal;
      h = h * (1 - t * 0.92) + centreH * (t * 0.92);
    }
  }
  // Roads are graded a little toward their local average so carts roll well.
  return h;
}

// Height at a hilltop pad centre without the pad flattening (avoids recursion
// by recomputing the unflattened sum for just those two spots).
const padCache = new Map();
function padCentreHeight(cx, cz) {
  const key = cx + ',' + cz;
  if (padCache.has(key)) return padCache.get(key);
  let h = 7
    + 2.6 * Math.sin(cx * 0.011 + 1.7) * Math.cos(cz * 0.009 - 0.6)
    + 1.5 * Math.sin(cx * 0.023 - cz * 0.017)
    + 0.7 * Math.cos(cx * 0.051 + cz * 0.043);
  h += gauss(cx, cz, PEAK.x, PEAK.z, 88, 66);
  h += gauss(cx, cz, WINDMILL.x, WINDMILL.z, 62, 17);
  h += gauss(cx, cz, LIGHTHOUSE.x, LIGHTHOUSE.z, 55, 15);
  padCache.set(key, h);
  return h;
}

export function groundNormal(x, z) {
  const e = 2.2;
  const hx = heightAt(x + e, z) - heightAt(x - e, z);
  const hz = heightAt(x, z + e) - heightAt(x, z - e);
  const n = [-hx / (2 * e), 1, -hz / (2 * e)];
  const len = Math.hypot(n[0], n[1], n[2]) || 1;
  return [n[0] / len, n[1] / len, n[2] / len];
}

// Small deterministic value noise for grass tint variation.
export function tintNoise(x, z) {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

const HOUSE_SPOTS = [
  // x, z, yaw, wall colour index, roof colour index, scale
  [-38, 38, 0.4, 0, 0, 1.0], [-14, 30, -0.2, 1, 1, 0.9], [14, 36, 0.9, 2, 0, 1.1],
  [34, 56, 1.6, 0, 2, 0.95], [-44, 66, 1.2, 3, 1, 1.05], [26, 92, -2.4, 1, 0, 1.0],
  [-30, 98, -0.7, 2, 2, 0.9], [2, 108, 3.0, 0, 1, 1.15], [-56, 90, 0.8, 1, 0, 0.85],
  [44, 30, 2.2, 3, 2, 0.9], [-2, 14, 0.1, 2, 1, 0.95], [52, 78, -1.4, 0, 0, 1.0],
];

const STALL_SPOTS = [
  [-20, 58, 0.5], [4, 52, -0.4], [16, 74, 1.9], [-26, 80, 2.6], [8, 88, 3.4],
];

// The five cold way-lanterns of the first quest, spread around the road loop,
// plus extra always-lit lanterns in the village and at the dock.
export const QUEST_LANTERNS = [
  { x: 72, z: 100 }, { x: 232, z: 116 }, { x: 196, z: -146 },
  { x: -132, z: -142 }, { x: -112, z: 182 },
];
export const VILLAGE_LANTERNS = [
  { x: -18, z: 62 }, { x: 10, z: 66 }, { x: -6, z: 92 }, { x: 62, z: 86 },
];

export const VILLAGER_DEFS = [
  { name: 'Miller Bram', x: WINDMILL.x + 9, z: WINDMILL.z + 7, coat: [122, 88, 58], hat: [84, 62, 40],
    lines: ['Mind the sail, keeper — she pulls hard downhill.', 'Grain in, flour out. That is the whole of my philosophy.', 'The mill stones sing when the north wind comes.'] },
  { name: 'Old Sella', x: -16, z: 60, coat: [112, 74, 118], hat: [150, 60, 60],
    lines: ['Five lanterns cold, keeper. The road forgets itself after dark.', 'I lit those lamps for forty years. My knees retired before I did.', 'Ember motes gather where the light is kind.'] },
  { name: 'Tomas the Carter', x: 12, z: 72, coat: [70, 96, 64], hat: [96, 78, 48],
    lines: ['Wind cart beats walking, if the road is kind.', 'Keep her on the dirt and she flies. Grass drags at the wheels.', 'Delivered three sacks before breakfast. Nearly.'] },
  { name: 'Wren', x: 58, z: 84, coat: [58, 110, 128], hat: [210, 170, 70],
    lines: ['The boat is mine but you may row her, keeper.', 'Mirror Lake keeps the sky better than the sky does.', 'I counted thirty ember motes once. Then I lost count.'] },
  { name: 'Hessa', x: -34, z: 84, coat: [160, 84, 52], hat: [70, 60, 90],
    lines: ['Fresh plums! Well — fresh-ish. The vale provides.', 'Dusk is my favourite hour. Everything turns to honey.', 'The lighthouse beam used to sweep my roof. I miss it.'] },
  { name: 'Brother Ansel', x: STONE_CIRCLE.x + 12, z: STONE_CIRCLE.z + 6, coat: [88, 84, 96], hat: [52, 50, 62],
    lines: ['The stones were old when the village was a campfire.', 'Touch the ember stone at night, keeper. It remembers.', 'I come here to think. The stones do most of it.'] },
];

export function makeWorld(seed) {
  const rng = mulberry32(seed);
  const trees = [];
  const rocks = [];
  const flowers = [];
  let guard = 0;
  while (trees.length < 240 && guard++ < 6000) {
    const x = (rng() * 2 - 1) * 415;
    const z = (rng() * 2 - 1) * 415;
    const h = heightAt(x, z);
    if (h < WATER_Y + 0.7 || h > 46) continue;
    if (roadDistance(x, z) < 9) continue;
    if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < 52) continue;
    if (Math.hypot(x - STONE_CIRCLE.x, z - STONE_CIRCLE.z) < 24) continue;
    if (Math.hypot(x - WINDMILL.x, z - WINDMILL.z) < 18) continue;
    if (Math.hypot(x - LIGHTHOUSE.x, z - LIGHTHOUSE.z) < 16) continue;
    trees.push({ x, z, h, s: 0.75 + rng() * 0.9, lean: (rng() - 0.5) * 0.08, tone: rng() });
  }
  guard = 0;
  while (rocks.length < 90 && guard++ < 3000) {
    const x = (rng() * 2 - 1) * 420;
    const z = (rng() * 2 - 1) * 420;
    const h = heightAt(x, z);
    if (h < WATER_Y - 0.4) continue;
    if (roadDistance(x, z) < 6.5) continue;
    if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < 40) continue;
    rocks.push({ x, z, h, s: 0.5 + rng() * 1.7, rot: rng() * Math.PI * 2, tone: rng() });
  }
  guard = 0;
  while (flowers.length < 420 && guard++ < 6000) {
    const x = (rng() * 2 - 1) * 400;
    const z = (rng() * 2 - 1) * 400;
    const h = heightAt(x, z);
    if (h < WATER_Y + 0.5 || h > 34) continue;
    if (roadDistance(x, z) < 4.2) continue;
    flowers.push({ x, z, h, tone: rng(), phase: rng() * Math.PI * 2 });
  }
  // Thirty ember motes: some on the road, some at landmarks, some hidden.
  const motes = [];
  const moteAnchors = [
    [72, 96], [124, 160], [230, 112], [252, -20], [196, -152], [40, -182],
    [-128, -146], [-185, -112], [-204, 22], [-118, 176], [-45, 252], [-18, 128],
    [62, 84], [150, 55], [110, 20], [196, 66], [-60, -60], [90, -120],
    [-260, 120], [300, 160], [-90, 300], [60, 250], [150, 260], [-300, -40],
    [20, -260], [-150, -230], [280, -160], [-40, 40], [16, 60], [-24, 76],
  ];
  for (const [x, z] of moteAnchors) {
    motes.push({ x, z, h: Math.max(heightAt(x, z), WATER_Y) + 1.6, phase: rng() * Math.PI * 2 });
  }
  const houses = HOUSE_SPOTS.map(([x, z, yaw, wall, roof, s]) => (
    { x, z, yaw, wall, roof, s, h: heightAt(x, z) }
  ));
  const stalls = STALL_SPOTS.map(([x, z, yaw]) => ({ x, z, yaw, h: heightAt(x, z) }));
  const villagers = VILLAGER_DEFS.map((d, i) => ({
    ...d, homeX: d.x, homeZ: d.z, yaw: rng() * Math.PI * 2,
    wanderT: rng() * 6, tx: d.x, tz: d.z, lineIdx: 0, seedPhase: i * 1.37,
  }));
  return { seed, trees, rocks, flowers, motes, houses, stalls, villagers };
}
