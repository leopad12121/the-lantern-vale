// The Lantern Vale — a small software 3D renderer on a 2D canvas.
// Everything is flat-shaded low-poly polygons sorted back-to-front
// (painter's algorithm), lit by one directional sun plus ambient skylight,
// and blended into distance fog. No library, no images: every colour is
// computed here.

import {
  heightAt, groundNormal, roadDistance, tintNoise, WATER_Y, LAKE,
  VILLAGE, WINDMILL, LIGHTHOUSE, STONE_CIRCLE, DOCK,
  QUEST_LANTERNS, VILLAGE_LANTERNS,
} from './world.js';

// ---------- colour helpers ----------
const clamp01 = (v) => Math.max(0, Math.min(1, v));
export function mix(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
function scale(c, s) { return [c[0] * s, c[1] * s, c[2] * s]; }
function css(c, alpha) {
  const r = Math.max(0, Math.min(255, Math.round(c[0])));
  const g = Math.max(0, Math.min(255, Math.round(c[1])));
  const b = Math.max(0, Math.min(255, Math.round(c[2])));
  return alpha === undefined ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${alpha})`;
}

// ---------- sky / light keyframes over the day ----------
const SKY_STOPS = [
  // hour, zenith, horizon, ambient, sun strength
  [0.0, [10, 16, 38], [34, 42, 68], 0.30, 0.0],
  [5.0, [12, 20, 46], [52, 56, 84], 0.32, 0.0],
  [6.6, [74, 104, 158], [248, 176, 116], 0.52, 0.35],
  [8.5, [86, 150, 222], [196, 226, 244], 0.72, 0.85],
  [12.5, [74, 146, 228], [204, 234, 248], 0.80, 1.0],
  [16.0, [82, 142, 216], [214, 228, 238], 0.74, 0.9],
  [18.2, [92, 104, 172], [252, 158, 96], 0.56, 0.5],
  [19.4, [44, 52, 104], [196, 112, 104], 0.42, 0.12],
  [20.6, [12, 20, 48], [40, 48, 78], 0.31, 0.0],
  [24.0, [10, 16, 38], [34, 42, 68], 0.30, 0.0],
];

export function skyFor(timeH) {
  let i = 0;
  while (i < SKY_STOPS.length - 2 && SKY_STOPS[i + 1][0] < timeH) i++;
  const a = SKY_STOPS[i], b = SKY_STOPS[i + 1];
  const t = clamp01((timeH - a[0]) / Math.max(0.001, b[0] - a[0]));
  const ang = ((timeH - 6.1) / 12.6) * Math.PI; // sunrise ~06:06, sunset ~18:42
  let sunDir = [Math.cos(ang), Math.sin(ang) * 0.95, 0.42 * Math.sin(ang)];
  const len = Math.hypot(...sunDir) || 1;
  sunDir = sunDir.map((v) => v / len);
  const darkness = clamp01(1 - (a[3] + (b[3] - a[3]) * t - 0.3) / 0.42);
  return {
    top: mix(a[1], b[1], t),
    horizon: mix(a[2], b[2], t),
    ambient: a[3] + (b[3] - a[3]) * t,
    sun: a[4] + (b[4] - a[4]) * t,
    sunDir,
    sunAlt: Math.sin(ang),
    darkness,
    fog: mix(a[2], b[2], t),
  };
}

// ---------- precomputed terrain mesh ----------
const GRID_STEP = 12.5;
const GRID_MIN = -448;
const GRID_N = Math.round((448 - GRID_MIN) / GRID_STEP) + 1;
let terrain = null;

function terrainColour(x, z, h, slope) {
  // Smooth meadow variation (no hard-edged patchwork).
  const n = 0.5 + 0.5 * Math.sin(x * 0.045 + Math.sin(z * 0.038) * 2.1)
    * Math.cos(z * 0.041 - Math.sin(x * 0.03) * 1.7);
  let c = mix([94, 146, 66], [118, 164, 76], n);             // meadow greens
  c = mix(c, [146, 168, 92], clamp01((h - 16) / 26) * 0.5);  // drier high grass
  if (slope > 0.42) c = mix(c, [128, 118, 104], clamp01((slope - 0.42) * 1.7)); // rock
  if (h > 52) c = mix(c, [232, 238, 244], clamp01((h - 52) / 13));             // snowcap
  if (h < WATER_Y + 1.1) c = mix(c, [196, 178, 128], clamp01((WATER_Y + 1.1 - h) / 1.6)); // shore sand
  if (h < WATER_Y - 0.4) c = mix(c, [74, 96, 78], 0.6);                          // lake bed
  const rd = roadDistance(x, z);
  if (rd < 5.2) c = mix(c, [168, 132, 92], clamp01((5.2 - rd) / 2.4) * 0.92);   // dirt road
  const plaza = Math.hypot(x - VILLAGE.x, z - VILLAGE.z);
  if (plaza < 34) c = mix(c, [172, 146, 104], clamp01((34 - plaza) / 14) * 0.75);
  return c;
}

function buildTerrain() {
  const verts = [];
  for (let j = 0; j < GRID_N; j++) {
    for (let i = 0; i < GRID_N; i++) {
      const x = GRID_MIN + i * GRID_STEP;
      const z = GRID_MIN + j * GRID_STEP;
      verts.push({ x, z, h: heightAt(x, z) });
    }
  }
  const tris = [];
  const at = (i, j) => verts[j * GRID_N + i];
  for (let j = 0; j < GRID_N - 1; j++) {
    for (let i = 0; i < GRID_N - 1; i++) {
      const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1);
      const ia = j * GRID_N + i, ib = ia + 1, ic = ia + GRID_N, id = ic + 1;
      // Alternate the diagonal so the mesh does not look combed.
      const quad = (i + j) % 2 === 0
        ? [[[a, ia], [b, ib], [d, id]], [[a, ia], [d, id], [c, ic]]]
        : [[[a, ia], [b, ib], [c, ic]], [[b, ib], [d, id], [c, ic]]];
      for (const tri of quad) {
        const cx = (tri[0][0].x + tri[1][0].x + tri[2][0].x) / 3;
        const cz = (tri[0][0].z + tri[1][0].z + tri[2][0].z) / 3;
        const ch = (tri[0][0].h + tri[1][0].h + tri[2][0].h) / 3;
        const nrm = groundNormal(cx, cz);
        tris.push({
          idx: tri.map((v) => v[1]),
          cx, cz, ch, nrm,
          colour: terrainColour(cx, cz, ch, 1 - nrm[1]),
        });
      }
    }
  }
  return { verts, tris };
}

// Stars and clouds live on a far shell, placed once.
const STARS = [];
const CLOUDS = [];
{
  let s = 1234567;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < 260; i++) {
    const az = rnd() * Math.PI * 2;
    const alt = 0.12 + rnd() * 1.25;
    STARS.push({ az, alt, tw: rnd() * Math.PI * 2, r: 0.7 + rnd() * 1.3 });
  }
  for (let i = 0; i < 26; i++) {
    CLOUDS.push({
      x: (rnd() * 2 - 1) * 520, z: (rnd() * 2 - 1) * 520,
      y: 95 + rnd() * 55, w: 46 + rnd() * 70, drift: 0.6 + rnd() * 0.9,
    });
  }
}

const WALL_COLOURS = [[232, 220, 196], [226, 204, 172], [214, 192, 168], [236, 226, 208]];
const ROOF_COLOURS = [[168, 82, 58], [122, 88, 64], [150, 66, 52]];
const FLOWER_COLOURS = [[244, 240, 230], [238, 150, 190], [250, 206, 92], [176, 150, 240], [240, 120, 110]];

export function drawScene(ctx, W, H, state, world) {
  if (!terrain) terrain = buildTerrain();
  const sky = skyFor(state.timeH);
  const t = state.animT;

  // ----- camera basis -----
  const yaw = state.camYaw, pitch = state.camPitch;
  const fwdH = [Math.sin(yaw), 0, -Math.cos(yaw)];
  const fwd = [fwdH[0] * Math.cos(pitch), -Math.sin(pitch), fwdH[2] * Math.cos(pitch)];
  const right = [Math.cos(yaw), 0, Math.sin(yaw)];
  const up = [
    right[1] * fwd[2] - right[2] * fwd[1],
    right[2] * fwd[0] - right[0] * fwd[2],
    right[0] * fwd[1] - right[1] * fwd[0],
  ];
  const target = [state.px, state.py + 2.4, state.pz];
  const cam = [
    target[0] - fwd[0] * state.camDist,
    target[1] - fwd[1] * state.camDist,
    target[2] - fwd[2] * state.camDist,
  ];
  // Keep the camera out of the hillside.
  const camGround = heightAt(cam[0], cam[2]) + 1.4;
  if (cam[1] < camGround) cam[1] = camGround;
  const focal = H * 0.92;

  function project(x, y, z) {
    const vx = x - cam[0], vy = y - cam[1], vz = z - cam[2];
    const cz = vx * fwd[0] + vy * fwd[1] + vz * fwd[2];
    if (cz < 0.7) return null;
    const cx = vx * right[0] + vy * right[1] + vz * right[2];
    const cy = vx * up[0] + vy * up[1] + vz * up[2];
    return [W / 2 + (cx / cz) * focal, H / 2 - (cy / cz) * focal, cz];
  }
  function projectDir(d) {
    const cz = d[0] * fwd[0] + d[1] * fwd[1] + d[2] * fwd[2];
    if (cz < 0.05) return null;
    const cx = d[0] * right[0] + d[1] * right[1] + d[2] * right[2];
    const cy = d[0] * up[0] + d[1] * up[1] + d[2] * up[2];
    return [W / 2 + (cx / cz) * focal, H / 2 - (cy / cz) * focal];
  }

  // ----- sky -----
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, css(sky.top));
  grad.addColorStop(0.42, css(mix(sky.top, sky.horizon, 0.65)));
  grad.addColorStop(0.6, css(sky.horizon));
  grad.addColorStop(0.7, css(mix([92, 130, 66], [34, 46, 38], sky.darkness)));
  grad.addColorStop(1, css(mix([76, 112, 56], [26, 38, 32], sky.darkness)));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  if (sky.darkness > 0.25) {
    ctx.fillStyle = '#ffffff';
    for (const star of STARS) {
      const d = [
        Math.sin(star.az) * Math.cos(star.alt),
        Math.sin(star.alt),
        -Math.cos(star.az) * Math.cos(star.alt),
      ];
      const p = projectDir(d);
      if (!p || p[0] < 0 || p[0] > W || p[1] < 0 || p[1] > H * 0.75) continue;
      const tw = 0.55 + 0.45 * Math.sin(t * 2.2 + star.tw);
      ctx.globalAlpha = (sky.darkness - 0.2) * tw;
      ctx.fillRect(p[0], p[1], star.r, star.r);
    }
    ctx.globalAlpha = 1;
  }

  // Sun and moon discs with halos.
  const sunP = projectDir(sky.sunDir);
  if (sunP && sky.sunAlt > -0.12) {
    const warm = clamp01(1 - Math.max(0, sky.sunAlt) * 2.4);
    const halo = ctx.createRadialGradient(sunP[0], sunP[1], 4, sunP[0], sunP[1], 190);
    halo.addColorStop(0, `rgba(255,${Math.round(226 - warm * 70)},160,${0.75 * (1 - sky.darkness)})`);
    halo.addColorStop(1, 'rgba(255,210,140,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(sunP[0] - 200, sunP[1] - 200, 400, 400);
    ctx.fillStyle = css(mix([255, 244, 214], [255, 176, 96], warm));
    ctx.beginPath(); ctx.arc(sunP[0], sunP[1], 26, 0, Math.PI * 2); ctx.fill();
  }
  const moonDir = [-sky.sunDir[0], Math.max(0.18, -sky.sunDir[1] + 0.35), -sky.sunDir[2] - 0.2];
  const moonP = projectDir(moonDir);
  if (moonP && sky.darkness > 0.35) {
    ctx.globalAlpha = sky.darkness;
    ctx.fillStyle = '#e8ecf4';
    ctx.beginPath(); ctx.arc(moonP[0], moonP[1], 17, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = css(sky.top);
    ctx.beginPath(); ctx.arc(moonP[0] + 8, moonP[1] - 4, 14, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }

  // Clouds: soft clustered ellipses drifting east.
  for (const cloud of CLOUDS) {
    const cx = ((cloud.x + t * cloud.drift * 1.6 + 560) % 1120) - 560;
    const p = project(cx, cloud.y, cloud.z);
    if (!p || p[2] > 900) continue;
    const wpx = (cloud.w / p[2]) * focal;
    if (wpx < 8 || p[0] < -wpx || p[0] > W + wpx) continue;
    const base = mix([255, 255, 255], sky.horizon, 0.35 + sky.darkness * 0.4);
    ctx.fillStyle = css(base, 0.2 * (1 - sky.darkness * 0.55));
    for (const [ox, oy, s] of [[0, 0, 1], [-0.42, 0.1, 0.62], [0.45, 0.08, 0.7], [0.08, -0.16, 0.55]]) {
      ctx.beginPath();
      ctx.ellipse(p[0] + ox * wpx, p[1] + oy * wpx * 0.32, wpx * 0.5 * s, wpx * 0.16 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ----- polygon collection -----
  const polys = [];
  const glows = [];
  const warmLight = [255, 196, 110];

  function shadeColour(colour, nrm, depth, emissive) {
    let c;
    if (emissive) {
      c = colour;
    } else {
      const diff = Math.max(0, nrm[0] * sky.sunDir[0] + nrm[1] * sky.sunDir[1] + nrm[2] * sky.sunDir[2]);
      const moon = sky.darkness * Math.max(0, nrm[1]) * 0.14;
      c = scale(colour, sky.ambient + 0.07 + sky.sun * diff * 0.46 + moon);
      // Warm the lit side at dawn and dusk.
      const warmAmt = clamp01(1 - Math.abs(sky.sunAlt) * 3.2) * diff * sky.sun;
      if (warmAmt > 0.02) c = mix(c, scale(warmLight, 0.85), warmAmt * 0.24);
    }
    const fogF = Math.min(0.86, 1 - Math.exp(-depth / 330));
    return mix(c, sky.fog, fogF);
  }

  function addPoly(points, colour, opts = {}) {
    const projected = [];
    let depth = 0;
    for (const p of points) {
      const q = project(p[0], p[1], p[2]);
      if (!q) return;
      projected.push(q);
      depth += q[2];
    }
    depth /= points.length;
    if (depth > 640) return;
    let nrm = opts.normal;
    if (!nrm && points.length >= 3) {
      const [a, b, c] = points;
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      nrm = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const len = Math.hypot(...nrm) || 1;
      nrm = nrm.map((x) => x / len);
      // Face the camera so two-sided props (sails, blades) shade sensibly.
      const toCam = [cam[0] - a[0], cam[1] - a[1], cam[2] - a[2]];
      if (nrm[0] * toCam[0] + nrm[1] * toCam[1] + nrm[2] * toCam[2] < 0) {
        nrm = nrm.map((x) => -x);
      }
    }
    const lit = shadeColour(colour, nrm || [0, 1, 0], opts.noFog ? 0 : depth, opts.emissive);
    polys.push({ pts: projected, depth: depth + (opts.depthBias || 0), fill: css(lit, opts.alpha) });
  }

  function addGlow(x, y, z, radius, colour, alpha) {
    const p = project(x, y, z);
    if (!p) return;
    const rpx = (radius / p[2]) * focal;
    if (rpx < 2) return;
    glows.push({ x: p[0], y: p[1], r: rpx, colour, alpha, depth: p[2] });
  }

  // Local-frame helper: rotate a point by yaw around a centre.
  function local(cx, cy, cz, yawA, lx, ly, lz) {
    const s = Math.sin(yawA), c = Math.cos(yawA);
    return [cx + lx * c + lz * s, cy + ly, cz - lx * s + lz * c];
  }

  function addBox(cx, cy, cz, w, h, d, yawA, colour, opts = {}) {
    const hw = w / 2, hd = d / 2;
    const corner = (lx, ly, lz) => local(cx, cy, cz, yawA, lx, ly, lz);
    const faces = [
      [corner(-hw, 0, hd), corner(hw, 0, hd), corner(hw, h, hd), corner(-hw, h, hd)],
      [corner(hw, 0, -hd), corner(-hw, 0, -hd), corner(-hw, h, -hd), corner(hw, h, -hd)],
      [corner(hw, 0, hd), corner(hw, 0, -hd), corner(hw, h, -hd), corner(hw, h, hd)],
      [corner(-hw, 0, -hd), corner(-hw, 0, hd), corner(-hw, h, hd), corner(-hw, h, -hd)],
      [corner(-hw, h, hd), corner(hw, h, hd), corner(hw, h, -hd), corner(-hw, h, -hd)],
    ];
    for (const f of faces) addPoly(f, colour, opts);
  }

  function addRoof(cx, cy, cz, w, h, d, yawA, colour) {
    const hw = w / 2, hd = d / 2;
    const p = (lx, ly, lz) => local(cx, cy, cz, yawA, lx, ly, lz);
    addPoly([p(-hw, 0, hd), p(hw, 0, hd), p(hw, h, 0), p(-hw, h, 0)], colour);
    addPoly([p(hw, 0, -hd), p(-hw, 0, -hd), p(-hw, h, 0), p(hw, h, 0)], colour);
    addPoly([p(hw, 0, hd), p(hw, 0, -hd), p(hw, h, 0)], scale(colour, 0.82));
    addPoly([p(-hw, 0, -hd), p(-hw, 0, hd), p(-hw, h, 0)], scale(colour, 0.82));
  }

  function addCone(cx, cy, cz, r, h, seg, colour, yawOff = 0) {
    const apex = [cx, cy + h, cz];
    for (let i = 0; i < seg; i++) {
      const a1 = yawOff + (i / seg) * Math.PI * 2;
      const a2 = yawOff + ((i + 1) / seg) * Math.PI * 2;
      addPoly([
        [cx + Math.sin(a1) * r, cy, cz + Math.cos(a1) * r],
        [cx + Math.sin(a2) * r, cy, cz + Math.cos(a2) * r],
        apex,
      ], colour);
    }
  }

  function addCylinder(cx, cy, cz, rBot, rTop, h, seg, colour, capTop = true) {
    for (let i = 0; i < seg; i++) {
      const a1 = (i / seg) * Math.PI * 2;
      const a2 = ((i + 1) / seg) * Math.PI * 2;
      addPoly([
        [cx + Math.sin(a1) * rBot, cy, cz + Math.cos(a1) * rBot],
        [cx + Math.sin(a2) * rBot, cy, cz + Math.cos(a2) * rBot],
        [cx + Math.sin(a2) * rTop, cy + h, cz + Math.cos(a2) * rTop],
        [cx + Math.sin(a1) * rTop, cy + h, cz + Math.cos(a1) * rTop],
      ], colour);
    }
    if (capTop) {
      const cap = [];
      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        cap.push([cx + Math.sin(a) * rTop, cy + h, cz + Math.cos(a) * rTop]);
      }
      addPoly(cap, scale(colour, 1.06), { normal: [0, 1, 0] });
    }
  }

  // ----- terrain -----
  const projectedVerts = terrain.verts.map((v) => project(v.x, v.h, v.z));
  for (const tri of terrain.tris) {
    const dx = tri.cx - state.px, dz = tri.cz - state.pz;
    if (dx * dx + dz * dz > 560 * 560) continue;
    const pts = tri.idx.map((i) => projectedVerts[i]);
    if (pts.some((p) => !p)) continue;
    const depth = (pts[0][2] + pts[1][2] + pts[2][2]) / 3;
    if (depth > 640) continue;
    const lit = shadeColour(tri.colour, tri.nrm, depth, false);
    polys.push({ pts, depth: depth + 0.6, fill: css(lit) });
  }

  // ----- Mirror Lake water -----
  const waterBase = mix([82, 138, 172], [40, 64, 104], sky.darkness);
  for (let gz = LAKE.z - LAKE.r; gz < LAKE.z + LAKE.r; gz += 9) {
    for (let gx = LAKE.x - LAKE.r; gx < LAKE.x + LAKE.r; gx += 9) {
      const cx = gx + 4.5, cz = gz + 4.5;
      if (Math.hypot(cx - LAKE.x, cz - LAKE.z) > LAKE.r * 0.99) continue;
      // Only where the basin is truly below the waterline, so the shore
      // sand shows instead of blue slabs over the grass.
      if (heightAt(cx, cz) > WATER_Y + 0.25) continue;
      const sparkle = 0.5 + 0.5 * Math.sin(cx * 0.55 + cz * 0.8 + t * 1.7);
      const c = mix(waterBase, [176, 220, 236], sparkle * 0.18 * (1 - sky.darkness * 0.6));
      addPoly(
        [[gx, WATER_Y, gz], [gx + 9, WATER_Y, gz], [gx + 9, WATER_Y, gz + 9], [gx, WATER_Y, gz + 9]],
        c, { normal: [0, 1, 0], depthBias: -0.25 },
      );
    }
  }

  // ----- houses and market stalls -----
  const windowGlow = clamp01(sky.darkness * 1.6 - 0.15);
  for (const house of world.houses) {
    const { x, z, yaw: hy, s } = house;
    const base = house.h - 0.3;
    const wall = WALL_COLOURS[house.wall];
    const roof = ROOF_COLOURS[house.roof];
    addBox(x, base, z, 7.5 * s, 4.2 * s, 6 * s, hy, wall);
    addRoof(x, base + 4.2 * s, z, 8.6 * s, 2.7 * s, 7.1 * s, hy, roof);
    // Door and two windows on the front face.
    const front = 3.02 * s;
    const door = [
      local(x, base, z, hy, -0.55 * s, 0, front), local(x, base, z, hy, 0.55 * s, 0, front),
      local(x, base, z, hy, 0.55 * s, 2.3 * s, front), local(x, base, z, hy, -0.55 * s, 2.3 * s, front),
    ];
    addPoly(door, [96, 66, 42], { depthBias: -0.15 });
    const winColour = mix([70, 92, 110], [255, 196, 104], windowGlow);
    for (const wx of [-2.2, 2.2]) {
      const win = [
        local(x, base, z, hy, (wx - 0.55) * s, 1.7 * s, front),
        local(x, base, z, hy, (wx + 0.55) * s, 1.7 * s, front),
        local(x, base, z, hy, (wx + 0.55) * s, 2.9 * s, front),
        local(x, base, z, hy, (wx - 0.55) * s, 2.9 * s, front),
      ];
      addPoly(win, winColour, { emissive: windowGlow > 0.4, depthBias: -0.15 });
    }
    // Chimney with a lazy smoke puff in the morning.
    const chim = local(x, base, z, hy, 2.4 * s, 5.6 * s, 0);
    addBox(chim[0], chim[1], chim[2], 0.8 * s, 1.6 * s, 0.8 * s, hy, [150, 128, 112]);
    if (sky.darkness < 0.6) {
      const puff = (t * 0.14 + house.x * 0.01) % 1;
      addGlow(chim[0] + puff * 2.4, chim[1] + 1.8 + puff * 3.2, chim[2], 1.1 + puff * 1.8,
        [235, 238, 242], 0.16 * (1 - puff));
    }
  }
  for (const stall of world.stalls) {
    const { x, z, yaw: sy } = stall;
    const base = stall.h;
    addBox(x, base + 0.85, z, 3.4, 0.18, 1.9, sy, [140, 104, 66]);
    for (const [lx, lz] of [[-1.55, -0.8], [1.55, -0.8], [-1.55, 0.8], [1.55, 0.8]]) {
      const leg = local(x, base, z, sy, lx, 0, lz);
      addBox(leg[0], base, leg[2], 0.16, 2.5, 0.16, sy, [110, 80, 50]);
    }
    const awning = [
      local(x, base, z, sy, -1.95, 2.35, 1.25), local(x, base, z, sy, 1.95, 2.35, 1.25),
      local(x, base, z, sy, 1.95, 2.95, -1.1), local(x, base, z, sy, -1.95, 2.95, -1.1),
    ];
    addPoly(awning, [186, 92, 66]);
    const valance = [
      local(x, base, z, sy, -1.95, 1.95, 1.25), local(x, base, z, sy, 1.95, 1.95, 1.25),
      local(x, base, z, sy, 1.95, 2.35, 1.25), local(x, base, z, sy, -1.95, 2.35, 1.25),
    ];
    addPoly(valance, [168, 78, 56]);
    const crate = local(x, base, z, sy, -0.9, 1.0, 0.2);
    addBox(crate[0], crate[1], crate[2], 1.1, 0.55, 1.1, sy + 0.2, [196, 140, 72]);
    const crate2 = local(x, base, z, sy, 0.75, 1.0, -0.15);
    addBox(crate2[0], crate2[1], crate2[2], 1.0, 0.5, 1.0, sy - 0.15, [150, 176, 84]);
  }

  // ----- windmill -----
  {
    const { x, z } = WINDMILL;
    const base = heightAt(x, z) - 0.3;
    addCylinder(x, base, z, 4.6, 3.1, 13, 10, [228, 214, 188]);
    addCone(x, base + 13, z, 4.0, 3.6, 10, [122, 88, 64]);
    const doorY = base;
    addPoly([
      [x - 0.8, doorY, z + 4.45], [x + 0.8, doorY, z + 4.45],
      [x + 0.8, doorY + 2.6, z + 4.3], [x - 0.8, doorY + 2.6, z + 4.3],
    ], [96, 66, 42], { depthBias: -0.15 });
    // Four sail blades turning on the south face.
    const hub = [x, base + 11.6, z + 4.1];
    const spin = t * 0.55;
    for (let i = 0; i < 4; i++) {
      const a = spin + (i * Math.PI) / 2;
      const dirx = Math.cos(a), diry = Math.sin(a);
      const tip = [hub[0] + dirx * 8.6, hub[1] + diry * 8.6, hub[2] + 0.4];
      const side = [-diry * 1.15, dirx * 1.15, 0];
      addPoly([
        [hub[0] + dirx * 1.2, hub[1] + diry * 1.2, hub[2]],
        [tip[0], tip[1], tip[2]],
        [tip[0] + side[0], tip[1] + side[1], tip[2]],
        [hub[0] + dirx * 1.2 + side[0], hub[1] + diry * 1.2 + side[1], hub[2]],
      ], [240, 232, 210]);
      addPoly([hub, tip, [hub[0] + dirx * 0.2, hub[1] + diry * 0.2, hub[2]]], [110, 80, 50]);
    }
    addGlow(hub[0], hub[1], hub[2], 0.8, [120, 88, 56], 0.5);
  }

  // ----- lighthouse -----
  {
    const { x, z } = LIGHTHOUSE;
    const base = heightAt(x, z) - 0.3;
    const bands = [[196, 74, 58], [242, 238, 228], [196, 74, 58], [242, 238, 228], [196, 74, 58]];
    let y = base;
    for (let i = 0; i < bands.length; i++) {
      const rBot = 3.6 - i * 0.34;
      addCylinder(x, y, z, rBot, rBot - 0.34, 3.4, 12, bands[i], i === bands.length - 1);
      y += 3.4;
    }
    addCylinder(x, y, z, 2.5, 2.5, 0.5, 12, [70, 70, 82]);
    const lampColour = state.lampLit ? [255, 214, 120] : [120, 140, 150];
    addCylinder(x, y + 0.5, z, 1.7, 1.7, 2.2, 8, lampColour);
    addCone(x, y + 2.7, z, 2.3, 1.9, 8, [58, 58, 72]);
    const lampY = y + 1.6;
    if (state.lampLit) {
      const beamOn = 0.25 + sky.darkness * 0.75;
      addGlow(x, lampY, z, 9, warmLight, 0.55 * beamOn);
      const beamYaw = t * 0.32;
      for (const flip of [0, Math.PI]) {
        const a = beamYaw + flip;
        const ex = x + Math.sin(a) * 165;
        const ez = z - Math.cos(a) * 165;
        const ey = lampY - 14;
        addPoly([
          [x, lampY + 1.1, z], [x, lampY - 1.1, z],
          [ex, ey - 7, ez], [ex, ey + 7, ez],
        ], [255, 224, 150], { alpha: 0.13 * beamOn, emissive: true, noFog: true, depthBias: -2 });
      }
    }
  }

  // ----- stone circle and the ember stone -----
  {
    const { x, z } = STONE_CIRCLE;
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.35;
      const sx = x + Math.sin(a) * 13;
      const sz = z + Math.cos(a) * 13;
      const hgt = 3.4 + ((i * 37) % 3) * 0.7;
      addBox(sx, heightAt(sx, sz) - 0.4, sz, 1.7, hgt, 1.1, a + (i % 2 ? 0.16 : -0.1),
        mix([128, 126, 122], [104, 108, 104], (i % 4) / 4));
    }
    const emberH = heightAt(x, z);
    const emberColour = state.emberLit ? [255, 150, 64] : [150, 96, 70];
    addCone(x, emberH - 0.2, z, 1.5, 2.6, 7, emberColour, 0.4);
    const pulse = 0.6 + 0.4 * Math.sin(t * 2.4);
    addGlow(x, emberH + 1.6, z, state.emberLit ? 7 : 3.2, [255, 160, 80],
      (state.emberLit ? 0.6 : 0.3) * pulse * (0.35 + sky.darkness * 0.65));
  }

  // ----- dock -----
  {
    const base = WATER_Y + 0.35;
    // A long plank walk from the shore out to the boat.
    addBox(DOCK.x + 16, base, DOCK.z - 5, 34, 0.35, 3.2, -0.31, [138, 104, 68]);
    for (const off of [-14, -7, 0, 7, 14]) {
      const p = local(DOCK.x + 16, 0, DOCK.z - 5, -0.31, off, 0, 1.3);
      addBox(p[0], WATER_Y - 1.2, p[2], 0.4, 2.0, 0.4, 0, [104, 78, 50]);
      const q = local(DOCK.x + 16, 0, DOCK.z - 5, -0.31, off, 0, -1.3);
      addBox(q[0], WATER_Y - 1.2, q[2], 0.4, 2.0, 0.4, 0, [104, 78, 50]);
    }
  }

  // ----- lanterns -----
  function drawLantern(lx, lz, lit, quest) {
    const base = heightAt(lx, lz);
    addBox(lx, base, lz, 0.22, 3.1, 0.22, 0.3, [74, 58, 44]);
    addCone(lx, base + 3.55, lz, 0.62, 0.55, 4, [58, 52, 48], Math.PI / 4);
    const lampC = lit ? [255, 206, 116] : [96, 104, 108];
    addBox(lx, base + 2.95, lz, 0.62, 0.62, 0.62, 0.3, lampC, { emissive: lit });
    if (lit) {
      const flicker = 0.85 + 0.15 * Math.sin(t * 7 + lx);
      addGlow(lx, base + 3.26, lz, 4.6, warmLight, 0.5 * flicker * (0.3 + sky.darkness * 0.7));
    } else if (quest) {
      // A faint cold shimmer so the keeper can spot an unlit lantern.
      addGlow(lx, base + 3.26, lz, 2.0, [170, 200, 230], 0.16 + 0.1 * Math.sin(t * 2.6 + lz));
    }
  }
  QUEST_LANTERNS.forEach((l, i) => drawLantern(l.x, l.z, state.litLanterns[i], true));
  for (const l of VILLAGE_LANTERNS) drawLantern(l.x, l.z, true, false);

  // ----- trees, rocks -----
  for (const tree of world.trees) {
    const dx = tree.x - state.px, dz = tree.z - state.pz;
    const d2 = dx * dx + dz * dz;
    if (d2 > 380 * 380) continue;
    const s = tree.s;
    const sway = Math.sin(t * 0.9 + tree.x * 0.4) * 0.06 * s;
    addBox(tree.x, tree.h - 0.2, tree.z, 0.42 * s, 2.2 * s, 0.42 * s, tree.lean, [104, 76, 50]);
    const green = mix([44, 102, 58], [74, 138, 70], tree.tone);
    addCone(tree.x + sway, tree.h + 1.5 * s, tree.z, 2.5 * s, 4.6 * s, 7, green, tree.x);
    addCone(tree.x + sway * 1.6, tree.h + 4.1 * s, tree.z, 1.75 * s, 3.8 * s, 7,
      scale(green, 1.1), tree.z);
    addCone(tree.x + sway * 2.2, tree.h + 6.4 * s, tree.z, 1.05 * s, 2.9 * s, 7,
      scale(green, 1.2), tree.x + tree.z);
  }
  for (const rock of world.rocks) {
    const dx = rock.x - state.px, dz = rock.z - state.pz;
    if (dx * dx + dz * dz > 300 * 300) continue;
    const grey = mix([138, 136, 130], [108, 110, 108], rock.tone);
    addCone(rock.x, rock.h - rock.s * 0.35, rock.z, rock.s * 1.25, rock.s * 1.5, 6, grey, rock.rot);
  }

  // ----- figures -----
  function drawFigure(x, z, feetY, yawA, coat, hat, walkPhase, moving, carrying) {
    const bob = moving ? Math.abs(Math.sin(walkPhase)) * 0.14 : Math.sin(t * 1.8 + x) * 0.03;
    const base = feetY + bob;
    const swing = moving ? Math.sin(walkPhase) * 0.42 : 0;
    const fwdX = Math.sin(yawA), fwdZ = -Math.cos(yawA);
    for (const side of [-1, 1]) {
      const legSwing = side * swing;
      const lx = x + Math.cos(yawA) * side * 0.21 + fwdX * legSwing;
      const lz = z + Math.sin(yawA) * side * 0.21 + fwdZ * legSwing;
      addBox(lx, base, lz, 0.3, 1.05, 0.34, yawA, [74, 62, 54]);
    }
    // Coat: a tapered cylinder reads as a cloak from behind.
    addCylinder(x, base + 0.95, z, 0.52, 0.4, 1.15, 8, coat);
    for (const side of [-1, 1]) {
      const armSwing = carrying ? 0.55 : -side * swing * 0.8;
      const ax = x + Math.cos(yawA) * side * 0.55 + fwdX * armSwing;
      const az = z + Math.sin(yawA) * side * 0.55 + fwdZ * armSwing;
      addBox(ax, base + 1.15, az, 0.24, 0.95, 0.28, yawA, scale(coat, 0.9));
    }
    if (carrying) {
      const sx = x + fwdX * 0.62, sz = z + fwdZ * 0.62;
      addBox(sx, base + 1.25, sz, 0.85, 0.95, 0.6, yawA, [196, 168, 112]);
    }
    addBox(x, base + 2.12, z, 0.52, 0.55, 0.52, yawA, [232, 188, 152]);
    addCylinder(x, base + 2.62, z, 0.52, 0.52, 0.09, 9, hat);
    addCone(x, base + 2.68, z, 0.4, 0.72, 9, hat);
  }

  for (const v of world.villagers) {
    const dx = v.x - state.px, dz = v.z - state.pz;
    if (dx * dx + dz * dz > 260 * 260) continue;
    drawFigure(v.x, v.z, heightAt(v.x, v.z), v.yaw, v.coat, v.hat,
      v.walkPhase || 0, !!v.moving, false);
  }

  // ----- wind cart -----
  function drawCart(cart, withDriver) {
    const { x, z } = cart;
    const cy = -cart.yaw; // model front is local -Z; heading forward is (sin, -cos)
    const base = heightAt(x, z) + 0.55;
    addBox(x, base + 0.45, z, 2.3, 0.9, 3.6, cy, [146, 106, 64]);
    addBox(x, base + 1.3, z, 2.5, 0.22, 3.8, cy, [120, 86, 52]);
    // Wheels are vertical discs in the cart's local YZ plane, rolling with speed.
    const roll = state.animT * Math.abs(cart.speed) * 0.9;
    for (const [lx, lz] of [[-1.35, 1.25], [1.35, 1.25], [-1.35, -1.25], [1.35, -1.25]]) {
      const rim = [];
      for (let i = 0; i < 10; i++) {
        const a = roll + (i / 10) * Math.PI * 2;
        rim.push(local(x, base, z, cy, lx, 0.18 + Math.sin(a) * 0.74, lz + Math.cos(a) * 0.74));
      }
      addPoly(rim, [96, 68, 42]);
    }
    // Mast and sail: the wind does the pulling on the vale roads.
    const mast = local(x, base, z, cy, 0, 0, -0.4);
    addBox(mast[0], base + 1.2, mast[2], 0.18, 5.6, 0.18, cy, [104, 78, 50]);
    const billow = 0.9 + Math.min(0.9, Math.abs(cart.speed) * 0.05);
    const sailTop = local(x, base, z, cy, 0, 6.6, -0.4);
    const sailFoot = local(x, base, z, cy, 0, 1.7, -0.4);
    const sailClew = local(x, base, z, cy, billow, 2.3, 2.4);
    addPoly([sailTop, sailFoot, sailClew], [244, 236, 216]);
    const flagTip = local(x, base, z, cy, 1.15 + Math.sin(t * 6) * 0.12, 6.75, -0.4);
    addPoly([sailTop, flagTip, local(x, base, z, cy, 0, 6.15, -0.4)], [216, 96, 64]);
    // A lantern on the cart's tail so it glows at dusk.
    const tail = local(x, base, z, cy, 0, 1.9, 2.0);
    addBox(tail[0], tail[1], tail[2], 0.4, 0.45, 0.4, cy, [255, 206, 116], { emissive: true });
    addGlow(tail[0], tail[1] + 0.22, tail[2], 3.2, warmLight, 0.4 * (0.3 + sky.darkness * 0.7));
    if (withDriver) {
      const seat = local(x, base, z, cy, 0, 1.5, 1.05);
      // Seated low in the bed so the legs hide inside it.
      drawFigure(seat[0], seat[2], base + 0.3, cart.yaw, [38, 104, 110], [30, 84, 92], 0, false, false);
    }
  }

  // ----- rowing boat -----
  function drawBoat(boat, withDriver) {
    const { x, z } = boat;
    const by = -boat.yaw;
    const bobY = WATER_Y + 0.12 + Math.sin(t * 1.6 + x * 0.1) * 0.07;
    const p = (lx, ly, lz) => local(x, bobY, z, by, lx, ly, lz);
    // Hull: a tapered trough from four quads and a bow wedge.
    addPoly([p(-1.05, 0.75, 2.3), p(1.05, 0.75, 2.3), p(0.72, 0.05, 1.7), p(-0.72, 0.05, 1.7)], [128, 88, 54]);
    addPoly([p(1.05, 0.75, 2.3), p(0.55, 0.85, -2.6), p(0.3, 0.1, -1.9), p(0.72, 0.05, 1.7)], [140, 98, 60]);
    addPoly([p(0.55, 0.85, -2.6), p(-0.55, 0.85, -2.6), p(-0.3, 0.1, -1.9), p(0.3, 0.1, -1.9)], [128, 88, 54]);
    addPoly([p(-0.55, 0.85, -2.6), p(-1.05, 0.75, 2.3), p(-0.72, 0.05, 1.7), p(-0.3, 0.1, -1.9)], [140, 98, 60]);
    addBox(x, bobY + 0.5, z, 1.7, 0.16, 0.5, by, [160, 118, 74]);
    const oarSwing = withDriver && Math.abs(boat.speed) > 0.4 ? Math.sin(t * 2.6) * 0.5 : 0.15;
    for (const side of [-1, 1]) {
      const grip = p(side * 0.8, 0.95, 0.4);
      const blade = p(side * 2.3, 0.25 + oarSwing * 0.3, 0.4 + oarSwing);
      addPoly([grip, blade, [blade[0], blade[1] - 0.3, blade[2]]], [150, 112, 70]);
    }
    const bowLamp = p(0, 1.15, -2.45);
    addBox(bowLamp[0], bowLamp[1], bowLamp[2], 0.36, 0.42, 0.36, by, [255, 206, 116], { emissive: true });
    addGlow(bowLamp[0], bowLamp[1] + 0.2, bowLamp[2], 3.0, warmLight, 0.4 * (0.3 + sky.darkness * 0.7));
    if (withDriver) {
      drawFigure(x, z, bobY + 0.35, boat.yaw, [38, 104, 110], [30, 84, 92], 0, false, false);
    }
  }

  drawCart(state.cart, state.mode === 'cart');
  drawBoat(state.boat, state.mode === 'boat');

  // The grain sack waiting at the market (quest two) until it is picked up.
  if (state.grainWaiting) {
    const gx = state.grainX, gz = state.grainZ;
    addBox(gx, heightAt(gx, gz), gz, 0.95, 1.05, 0.8, 0.4, [196, 168, 112]);
    addGlow(gx, heightAt(gx, gz) + 1.5, gz, 2.2, warmLight, 0.28 + 0.14 * Math.sin(t * 3));
  }

  // ----- ember motes -----
  world.motes.forEach((mote, i) => {
    if (state.motesTaken[i]) return;
    const y = mote.h + Math.sin(t * 1.9 + mote.phase) * 0.35;
    const r = 0.34;
    const spinA = t * 1.4 + mote.phase;
    const dx = Math.sin(spinA) * r, dz = Math.cos(spinA) * r;
    addPoly([[mote.x, y + r * 1.5, mote.z], [mote.x + dx, y, mote.z + dz], [mote.x, y - r * 1.5, mote.z]],
      [255, 186, 92], { emissive: true, depthBias: -0.3 });
    addPoly([[mote.x, y + r * 1.5, mote.z], [mote.x - dz, y, mote.z + dx], [mote.x, y - r * 1.5, mote.z]],
      [255, 160, 70], { emissive: true, depthBias: -0.3 });
    addGlow(mote.x, y, mote.z, 2.6, [255, 180, 92], 0.42 * (0.4 + sky.darkness * 0.6));
  });

  // ----- the keeper -----
  if (state.mode === 'foot') {
    drawFigure(state.px, state.pz, state.py, state.facing,
      [38, 104, 110], [30, 84, 92], state.walkPhase, state.moving, state.carrying);
    // The keeper's hand lantern, always lit.
    const hx = state.px + Math.cos(state.facing) * 0.72 + Math.sin(state.facing) * 0.3;
    const hz = state.pz + Math.sin(state.facing) * 0.72 - Math.cos(state.facing) * 0.3;
    addBox(hx, state.py + 1.05, hz, 0.34, 0.42, 0.34, state.facing, [255, 206, 116], { emissive: true });
    addGlow(hx, state.py + 1.28, hz, 4.2, warmLight, 0.5 * (0.25 + sky.darkness * 0.75));
  }

  // ----- paint back to front -----
  polys.sort((a, b) => b.depth - a.depth);
  for (const poly of polys) {
    ctx.fillStyle = poly.fill;
    ctx.beginPath();
    ctx.moveTo(poly.pts[0][0], poly.pts[0][1]);
    for (let i = 1; i < poly.pts.length; i++) ctx.lineTo(poly.pts[i][0], poly.pts[i][1]);
    ctx.closePath();
    ctx.fill();
  }

  // Flowers as tiny four-petal sprites, only near the keeper.
  for (const flower of world.flowers) {
    const dx = flower.x - state.px, dz = flower.z - state.pz;
    if (dx * dx + dz * dz > 75 * 75) continue;
    const sway = Math.sin(t * 1.7 + flower.phase) * 0.08;
    const p = project(flower.x + sway, flower.h + 0.42, flower.z);
    if (!p) continue;
    const size = Math.max(1.6, (0.3 / p[2]) * focal);
    if (size > 13 || p[2] < 7) continue;
    const colour = FLOWER_COLOURS[Math.floor(flower.tone * FLOWER_COLOURS.length) % FLOWER_COLOURS.length];
    ctx.fillStyle = css(scale(colour, sky.ambient + 0.3));
    for (const [ox, oy] of [[-0.5, 0], [0.5, 0], [0, -0.5], [0, 0.5]]) {
      ctx.beginPath();
      ctx.arc(p[0] + ox * size, p[1] + oy * size, size * 0.52, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = css([250, 206, 92]);
    ctx.beginPath(); ctx.arc(p[0], p[1], size * 0.34, 0, Math.PI * 2); ctx.fill();
  }

  // Additive-feeling glows on top of the world.
  glows.sort((a, b) => b.depth - a.depth);
  for (const glow of glows) {
    if (glow.alpha <= 0.01) continue;
    const g = ctx.createRadialGradient(glow.x, glow.y, 0, glow.x, glow.y, glow.r);
    const [r, gg, b] = glow.colour;
    g.addColorStop(0, `rgba(${r},${gg},${b},${glow.alpha})`);
    g.addColorStop(0.4, `rgba(${r},${gg},${b},${glow.alpha * 0.35})`);
    g.addColorStop(1, `rgba(${r},${gg},${b},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(glow.x - glow.r, glow.y - glow.r, glow.r * 2, glow.r * 2);
  }

  // Birds: little chevrons circling the lake by day.
  if (sky.darkness < 0.45) {
    ctx.strokeStyle = `rgba(40,48,58,${0.65 * (1 - sky.darkness)})`;
    ctx.lineWidth = 1.8;
    for (let i = 0; i < 7; i++) {
      const a = t * 0.07 + i * 0.9;
      const bx = LAKE.x + Math.sin(a) * (55 + i * 7);
      const bz = LAKE.z + Math.cos(a) * (55 + i * 7);
      const p = project(bx, 34 + Math.sin(t * 0.8 + i) * 3, bz);
      if (!p) continue;
      const flap = Math.sin(t * 7 + i * 1.7) * 4;
      const s = Math.max(3, 260 / p[2]);
      ctx.beginPath();
      ctx.moveTo(p[0] - s, p[1] + flap * 0.4);
      ctx.lineTo(p[0], p[1] - flap * 0.3);
      ctx.lineTo(p[0] + s, p[1] + flap * 0.4);
      ctx.stroke();
    }
  }

  // Gentle vignette to seat the HUD.
  const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
  vig.addColorStop(0, 'rgba(10,14,20,0)');
  vig.addColorStop(1, 'rgba(10,14,20,0.24)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);
}
