// The Lantern Vale itself: one analytic heightfield for the whole valley,
// so physics, the painted map and the rendered mesh can never disagree.
// A lake in the west, Ember Village in the south-east meadows, a lighthouse
// on the north-west hill, a windmill to the south-east, a stone circle in
// the south and a snow peak watching from the north-east. Dirt roads loop
// between them all, with way-lanterns standing along the route.

import { makeRng, fbm, clamp, lerp, smoothstep, dist2d, mixColor } from './random.js';

export const WORLD_HALF = 800;
export const WATER_LEVEL = 1.6;

export const PLACES = {
  village: { x: 190, z: 250, name: 'Ember Village' },
  lighthouse: { x: -590, z: -300, name: 'Lantern Lighthouse' },
  windmill: { x: 450, z: 400, name: 'Windmill Hill' },
  stones: { x: -70, z: 570, name: 'The Stone Circle' },
  lake: { x: -310, z: 40, name: 'Mirror Lake' },
  dock: { x: -92, z: 34, name: 'The Old Dock' },
  peak: { x: 540, z: -540, name: 'Snowpeak' },
  forest: { x: 60, z: -430, name: 'Pinewood' },
};

// The road network, as polylines the keeper's cart can follow end to end.
export const ROAD_LINES = [
  // Village west to the dock, then around the north shore to the lighthouse.
  [[190, 250], [96, 196], [8, 128], [-70, 66], [-92, 34], [-118, -118], [-228, -212], [-378, -244], [-512, -258], [-590, -300]],
  // Village south-east up to the windmill.
  [[190, 250], [292, 306], [384, 362], [450, 400]],
  // Village south to the stone circle.
  [[190, 250], [96, 372], [6, 478], [-70, 570]],
  // Stone circle west, then north up the lake's west shore to the lighthouse road.
  [[-70, 570], [-238, 472], [-398, 362], [-502, 186], [-572, 22], [-538, -148], [-470, -232], [-512, -258]],
];

function gaussian(x, z, cx, cz, radius, height) {
  const dx = x - cx;
  const dz = z - cz;
  const d2 = (dx * dx + dz * dz) / (radius * radius);
  return height * Math.exp(-d2 * 1.6);
}

// Rolling meadow base before lakes, peaks and flattening are carved in.
function baseHeight(x, z) {
  let h = 13 + fbm(x * 0.0016 + 7, z * 0.0016 + 3, 41, 4) * 26;
  h += fbm(x * 0.008, z * 0.008, 97, 3) * 3.2;
  h += smoothstep(-200, -800, z) * 34; // land rises to the pinewood north
  h += smoothstep(300, 800, x) * 22; // and to the eastern hills
  h += gaussian(x, z, PLACES.peak.x, PLACES.peak.z, 330, 168);
  h += gaussian(x, z, PLACES.lighthouse.x, PLACES.lighthouse.z, 210, 46);
  h += gaussian(x, z, PLACES.windmill.x, PLACES.windmill.z, 190, 30);
  h += gaussian(x, z, -640, 420, 260, 40); // south-west shoulder
  // Mirror Lake: a smooth bowl sunk below the water line.
  const lakeD = dist2d(x, z, PLACES.lake.x, PLACES.lake.z);
  const lakeT = smoothstep(300, 150, lakeD);
  h = lerp(h, -7 + fbm(x * 0.01, z * 0.01, 55, 2) * 2, lakeT);
  // Flattened ground where people live and gather.
  h = flattenToward(h, x, z, PLACES.village.x, PLACES.village.z, 150, 15.5);
  h = flattenToward(h, x, z, PLACES.stones.x, PLACES.stones.z, 86, 17);
  h = flattenToward(h, x, z, PLACES.lighthouse.x, PLACES.lighthouse.z, 64, 58);
  h = flattenToward(h, x, z, PLACES.windmill.x, PLACES.windmill.z, 78, 40);
  h = flattenToward(h, x, z, PLACES.dock.x, PLACES.dock.z, 52, 5.5);
  return h;
}

function flattenToward(h, x, z, cx, cz, radius, target) {
  const d = dist2d(x, z, cx, cz);
  const t = smoothstep(radius, radius * 0.45, d);
  return lerp(h, target + fbm(x * 0.02, z * 0.02, 71, 2) * 0.7, t);
}

// Dense samples along every road, bucketed so distance queries stay cheap.
const ROAD_SAMPLES = [];
const ROAD_BUCKETS = new Map();
const BUCKET = 48;

function buildRoadSamples() {
  for (const line of ROAD_LINES) {
    for (let i = 0; i < line.length - 1; i++) {
      const [ax, az] = line[i];
      const [bx, bz] = line[i + 1];
      const len = dist2d(ax, az, bx, bz);
      const steps = Math.max(1, Math.round(len / 6));
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        const x = lerp(ax, bx, t);
        const z = lerp(az, bz, t);
        ROAD_SAMPLES.push({ x, z, h: baseHeight(x, z) });
      }
    }
  }
  for (const sample of ROAD_SAMPLES) {
    const key = `${Math.floor(sample.x / BUCKET)},${Math.floor(sample.z / BUCKET)}`;
    if (!ROAD_BUCKETS.has(key)) ROAD_BUCKETS.set(key, []);
    ROAD_BUCKETS.get(key).push(sample);
  }
}
buildRoadSamples();

export function nearestRoad(x, z) {
  let best = null;
  let bestD = Infinity;
  const bx = Math.floor(x / BUCKET);
  const bz = Math.floor(z / BUCKET);
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      const bucket = ROAD_BUCKETS.get(`${bx + i},${bz + j}`);
      if (!bucket) continue;
      for (const sample of bucket) {
        const d = dist2d(x, z, sample.x, sample.z);
        if (d < bestD) {
          bestD = d;
          best = sample;
        }
      }
    }
  }
  return { distance: bestD, sample: best };
}

// The one height everything stands on: base land, eased flat near roads so
// the cart route is a real route and not a suggestion.
export function heightAt(x, z) {
  let h = baseHeight(x, z);
  const road = nearestRoad(x, z);
  if (road.sample && road.distance < 13) {
    const t = smoothstep(13, 4, road.distance);
    h = lerp(h, road.sample.h, t * 0.92);
  }
  return h;
}

export function slopeAt(x, z) {
  const e = 3;
  const dx = heightAt(x + e, z) - heightAt(x - e, z);
  const dz = heightAt(x, z + e) - heightAt(x, z - e);
  return Math.sqrt(dx * dx + dz * dz) / (2 * e);
}

const GRASS = [104, 168, 74];
const GRASS_DRY = [168, 178, 92];
const FOREST_FLOOR = [70, 128, 66];
const SAND = [226, 205, 150];
const ROCK = [128, 124, 120];
const SNOW = [242, 246, 250];
const DIRT_ROAD = [176, 140, 96];
const COBBLE = [158, 148, 138];
const WHEAT = [222, 186, 96];
const LAKE_BED = [96, 128, 110];

// Albedo of one patch of ground, before sun and fog have their say.
export function terrainColor(x, z, h, slope) {
  const patch = fbm(x * 0.006 + 20, z * 0.006, 123, 3);
  let color = mixColor(GRASS, GRASS_DRY, smoothstep(0.42, 0.72, patch));
  const woods = smoothstep(-180, -420, z) + smoothstep(0.58, 0.8, fbm(x * 0.004, z * 0.004 + 9, 31, 3)) * 0.7;
  color = mixColor(color, FOREST_FLOOR, clamp(woods, 0, 1) * 0.75);
  // Wheat fields in stripes below the windmill.
  const millD = dist2d(x, z, PLACES.windmill.x, PLACES.windmill.z);
  if (millD > 60 && millD < 210) {
    const stripe = 0.5 + 0.5 * Math.sin(Math.atan2(z - PLACES.windmill.z, x - PLACES.windmill.x) * 9);
    color = mixColor(color, WHEAT, smoothstep(210, 120, millD) * (0.35 + stripe * 0.5));
  }
  if (h < WATER_LEVEL + 0.4) color = mixColor(color, LAKE_BED, smoothstep(WATER_LEVEL + 0.4, WATER_LEVEL - 2, h));
  else if (h < WATER_LEVEL + 2.4) color = mixColor(color, SAND, smoothstep(WATER_LEVEL + 2.4, WATER_LEVEL + 0.5, h));
  color = mixColor(color, ROCK, smoothstep(0.55, 1.05, slope));
  color = mixColor(color, SNOW, smoothstep(96, 128, h + fbm(x * 0.01, z * 0.01, 61, 2) * 14));
  // Village plaza cobbles.
  const plazaD = dist2d(x, z, PLACES.village.x, PLACES.village.z);
  if (plazaD < 46) color = mixColor(color, COBBLE, smoothstep(46, 30, plazaD) * 0.9);
  // The dirt road itself, soft-edged.
  const road = nearestRoad(x, z);
  if (road.distance < 5.6) {
    const worn = 0.85 + fbm(x * 0.05, z * 0.05, 87, 2) * 0.3;
    color = mixColor(color, [DIRT_ROAD[0] * worn, DIRT_ROAD[1] * worn, DIRT_ROAD[2] * worn], smoothstep(5.6, 3.1, road.distance));
  }
  const jitter = 0.94 + fbm(x * 0.03, z * 0.03, 149, 2) * 0.12;
  return [color[0] * jitter, color[1] * jitter, color[2] * jitter];
}

// Pre-sampled height + colour grids at the renderer's four resolutions.
export function buildTerrainGrids() {
  const resolutions = [5, 10, 20, 40];
  return resolutions.map((cell) => {
    const n = Math.round((WORLD_HALF * 2) / cell) + 1;
    const heights = new Float32Array(n * n);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        heights[j * n + i] = heightAt(-WORLD_HALF + i * cell, -WORLD_HALF + j * cell);
      }
    }
    const colors = new Uint8ClampedArray((n - 1) * (n - 1) * 3);
    for (let j = 0; j < n - 1; j++) {
      for (let i = 0; i < n - 1; i++) {
        const x = -WORLD_HALF + (i + 0.5) * cell;
        const z = -WORLD_HALF + (j + 0.5) * cell;
        const h00 = heights[j * n + i];
        const h10 = heights[j * n + i + 1];
        const h01 = heights[(j + 1) * n + i];
        const slope = Math.sqrt((h10 - h00) ** 2 + (h01 - h00) ** 2) / cell;
        const c = terrainColor(x, z, (h00 + h10 + h01) / 3, slope);
        const o = (j * (n - 1) + i) * 3;
        colors[o] = c[0];
        colors[o + 1] = c[1];
        colors[o + 2] = c[2];
      }
    }
    return { cell, n, heights, colors };
  });
}

function clearOfRoadsAndWater(x, z, roadClearance) {
  if (heightAt(x, z) < WATER_LEVEL + 1.2) return false;
  return nearestRoad(x, z).distance > roadClearance;
}

// Everything that stands on the land, placed once from the seed.
export function buildPlacements(seed = 20261224) {
  const rng = makeRng(seed);
  const trees = [];
  for (let tries = 0; tries < 5200 && trees.length < 760; tries++) {
    const x = (rng() * 2 - 1) * 770;
    const z = (rng() * 2 - 1) * 770;
    const h = heightAt(x, z);
    if (h < WATER_LEVEL + 1.5 || h > 118) continue;
    if (slopeAt(x, z) > 0.85) continue;
    if (!clearOfRoadsAndWater(x, z, 11)) continue;
    if (dist2d(x, z, PLACES.village.x, PLACES.village.z) < 105) continue;
    if (dist2d(x, z, PLACES.stones.x, PLACES.stones.z) < 52) continue;
    if (dist2d(x, z, PLACES.lighthouse.x, PLACES.lighthouse.z) < 40) continue;
    if (dist2d(x, z, PLACES.windmill.x, PLACES.windmill.z) < 56) continue;
    // Density follows the woods: thick in the north, parkland in the south.
    const density = 0.16 + smoothstep(-60, -460, z) * 0.75 + smoothstep(0.55, 0.85, fbm(x * 0.003, z * 0.003 + 4, 17, 3)) * 0.45;
    if (rng() > density) continue;
    const kind = h > 44 || z < -240 ? 'pine' : rng() < 0.24 ? 'birch' : 'oak';
    trees.push({ x, z, h, kind, scale: 0.8 + rng() * 0.75, rot: rng() * Math.PI * 2, tint: rng() });
  }

  const rocks = [];
  for (let tries = 0; tries < 900 && rocks.length < 240; tries++) {
    const x = (rng() * 2 - 1) * 780;
    const z = (rng() * 2 - 1) * 780;
    const h = heightAt(x, z);
    if (h < WATER_LEVEL - 1) continue;
    if (!clearOfRoadsAndWater(x, z, 7) && h > WATER_LEVEL + 1) continue;
    rocks.push({ x, z, h, scale: 0.5 + rng() * 2.4, rot: rng() * Math.PI * 2, squash: 0.55 + rng() * 0.5 });
  }

  const flowers = [];
  for (let tries = 0; tries < 2600 && flowers.length < 620; tries++) {
    const nearRoad = ROAD_SAMPLES[Math.floor(rng() * ROAD_SAMPLES.length)];
    const x = rng() < 0.62 ? nearRoad.x + (rng() * 2 - 1) * 26 : (rng() * 2 - 1) * 720;
    const z = rng() < 0.62 ? nearRoad.z + (rng() * 2 - 1) * 26 : (rng() * 2 - 1) * 720;
    const h = heightAt(x, z);
    if (h < WATER_LEVEL + 1 || h > 70 || slopeAt(x, z) > 0.5) continue;
    if (nearestRoad(x, z).distance < 5) continue;
    flowers.push({ x, z, h, hue: rng(), scale: 0.7 + rng() * 0.8 });
  }

  // Houses ring the plaza, doors facing it; a few outlying cottages too.
  const houses = [];
  const housePalette = [
    { wall: [238, 224, 196], roof: [176, 84, 62] },
    { wall: [232, 214, 182], roof: [120, 92, 70] },
    { wall: [240, 232, 210], roof: [96, 118, 128] },
    { wall: [226, 198, 168], roof: [150, 70, 58] },
    { wall: [234, 220, 200], roof: [104, 128, 92] },
  ];
  for (let i = 0; i < 13; i++) {
    const angle = (i / 13) * Math.PI * 2 + 0.22;
    const radius = 58 + (i % 3) * 17;
    const x = PLACES.village.x + Math.cos(angle) * radius;
    const z = PLACES.village.z + Math.sin(angle) * radius;
    houses.push({
      x, z, h: heightAt(x, z), rot: Math.atan2(PLACES.village.x - x, PLACES.village.z - z),
      w: 9 + rng() * 4, d: 8 + rng() * 3, tall: 5.2 + rng() * 2.2,
      ...housePalette[i % housePalette.length],
    });
  }
  houses.push({ x: PLACES.lighthouse.x + 26, z: PLACES.lighthouse.z + 18, h: 0, rot: -0.7, w: 10, d: 8, tall: 5.4, ...housePalette[2], cottage: 'keeper' });
  houses.push({ x: PLACES.windmill.x - 34, z: PLACES.windmill.z + 26, h: 0, rot: 0.9, w: 11, d: 9, tall: 5.8, ...housePalette[0], cottage: 'miller' });
  houses.push({ x: PLACES.dock.x + 30, z: PLACES.dock.z - 26, h: 0, rot: -1.9, w: 9, d: 7, tall: 4.8, ...housePalette[3], cottage: 'dock' });
  for (const house of houses) house.h = heightAt(house.x, house.z);

  const stalls = [];
  for (let i = 0; i < 5; i++) {
    const angle = i * 1.32 + 0.6;
    const x = PLACES.village.x + Math.cos(angle) * 30;
    const z = PLACES.village.z + Math.sin(angle) * 30;
    stalls.push({ x, z, h: heightAt(x, z), rot: angle + Math.PI / 2, hue: rng() });
  }

  // Way-lanterns stand beside the road; five of them are the keeper's round.
  const lanterns = [];
  let sinceLast = 999;
  let lastX = 0;
  let lastZ = 0;
  for (const sample of ROAD_SAMPLES) {
    sinceLast = dist2d(sample.x, sample.z, lastX, lastZ);
    if (sinceLast < 118) continue;
    if (dist2d(sample.x, sample.z, PLACES.village.x, PLACES.village.z) < 60) continue;
    const side = lanterns.length % 2 === 0 ? 1 : -1;
    const x = sample.x + side * 6.5;
    const z = sample.z + side * 3.5;
    lanterns.push({ x, z, h: heightAt(x, z), lit: false, quest: false, id: lanterns.length });
    lastX = sample.x;
    lastZ = sample.z;
  }
  // The five quest lanterns: dock road, north shore, lighthouse path,
  // stone-circle road and windmill road, picked nearest their landmarks.
  const questSpots = [[-40, 92], [-228, -212], [-470, -232], [6, 478], [330, 336]];
  for (const [qx, qz] of questSpots) {
    let best = null;
    let bestD = Infinity;
    for (const lantern of lanterns) {
      const d = dist2d(lantern.x, lantern.z, qx, qz);
      if (d < bestD) { bestD = d; best = lantern; }
    }
    if (best) best.quest = true;
  }

  // Ember motes drift at beauty spots; gathering them is the free-roam game.
  const motes = [];
  const moteSpots = [
    [PLACES.lighthouse.x, PLACES.lighthouse.z], [PLACES.windmill.x, PLACES.windmill.z],
    [PLACES.stones.x, PLACES.stones.z], [PLACES.dock.x, PLACES.dock.z],
    [-352, 238], [-150, -52], [96, 372], [384, 362], [60, -430], [420, -300],
  ];
  for (const [mx, mz] of moteSpots) {
    for (let i = 0; i < 3; i++) {
      const x = mx + (rng() * 2 - 1) * 42;
      const z = mz + (rng() * 2 - 1) * 42;
      motes.push({ x, z, h: Math.max(heightAt(x, z), WATER_LEVEL) + 2.2 + rng() * 2, taken: false, phase: rng() * 6.28 });
    }
  }

  return { trees, rocks, flowers, houses, stalls, lanterns, motes };
}
