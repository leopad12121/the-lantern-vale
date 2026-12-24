// A small software 3D renderer on a 2D canvas: flat-shaded faces, painter
// sorted, with distance fog. The terrain draws in four resolution rings
// around the camera, so the meadow at your feet is crisp and Snowpeak
// still stands on the horizon.

import { clamp, lerp, mixColor, cssColor, makeRng } from './random.js';
import { WORLD_HALF, WATER_LEVEL } from './world.js';

const RING_RADII = [118, 248, 488, 1520];

function makeGlowSprite(r, g, b) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  grad.addColorStop(0, `rgba(${r},${g},${b},0.95)`);
  grad.addColorStop(0.35, `rgba(${r},${g},${b},0.42)`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return c;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const glowWarm = makeGlowSprite(255, 196, 100);
  const glowCool = makeGlowSprite(170, 205, 255);
  const glowWhite = makeGlowSprite(255, 250, 235);
  const rng = makeRng(777);
  const stars = [];
  for (let i = 0; i < 340; i++) {
    stars.push({ az: rng() * Math.PI * 2, el: 0.12 + rng() * 1.35, size: 0.6 + rng() * 1.7, tw: rng() * 6.28 });
  }
  const clouds = [];
  for (let i = 0; i < 46; i++) {
    clouds.push({
      x: (rng() * 2 - 1) * 1500, z: (rng() * 2 - 1) * 1500,
      y: 205 + rng() * 95, r: 90 + rng() * 170, drift: 1.2 + rng() * 1.6,
    });
  }

  let W = 0;
  let H = 0;
  let focal = 0;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    focal = (H / 2) / Math.tan((68 * Math.PI) / 360);
  }

  // One frame. `scene` carries the camera, the sun, the terrain grids,
  // every placed model instance, glow sprites and ground shadows.
  function draw(scene) {
    const cam = scene.camera;
    const sun = scene.sun;
    const cosYaw = Math.cos(cam.yaw);
    const sinYaw = Math.sin(cam.yaw);
    const cosPitch = Math.cos(cam.pitch);
    const sinPitch = Math.sin(cam.pitch);

    // World point -> camera space: x right, y up, z forward.
    function toCamera(x, y, z, out) {
      const dx = x - cam.x;
      const dy = y - cam.y;
      const dz = z - cam.z;
      const rx = dx * cosYaw - dz * sinYaw;
      const rz = dx * sinYaw + dz * cosYaw;
      out[0] = rx;
      out[1] = dy * cosPitch - rz * sinPitch;
      out[2] = dy * sinPitch + rz * cosPitch;
      return out;
    }

    function project(p) {
      const z = Math.max(p[2], 0.55);
      return [W / 2 + (focal * p[0]) / z, H / 2 - (focal * p[1]) / z, p[2]];
    }

    drawSky(scene, toCamera, project);

    const faces = [];
    collectTerrain(scene, faces);
    collectWater(scene, faces);
    for (const inst of scene.instances) collectInstance(inst, faces);
    for (const f of faces) {
      let depth = 0;
      for (const p of f.pts) {
        toCamera(p[0], p[1], p[2], p);
        depth += p[2];
      }
      f.depth = depth / f.pts.length;
    }
    faces.sort((a, b) => b.depth - a.depth);

    drawShadows(scene, toCamera, project);
    for (const f of faces) {
      if (f.depth < 0.4) continue;
      drawFace(f, scene, project);
    }
    drawSprites(scene, toCamera, project);
  }

  function drawSky(scene, toCamera, project) {
    const sun = scene.sun;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, cssColor(sun.skyTop));
    grad.addColorStop(0.55, cssColor(mixColor(sun.skyTop, sun.skyHorizon, 0.62)));
    grad.addColorStop(1, cssColor(sun.skyHorizon));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    if (sun.night > 0.03) {
      ctx.fillStyle = `rgba(255,252,240,${0.85 * sun.night})`;
      const cam = scene.camera;
      for (const star of stars) {
        const dirX = Math.sin(star.az) * Math.cos(star.el);
        const dirY = Math.sin(star.el);
        const dirZ = Math.cos(star.az) * Math.cos(star.el);
        const p = toCamera(cam.x + dirX * 900, cam.y + dirY * 900, cam.z + dirZ * 900, [0, 0, 0]);
        if (p[2] < 10) continue;
        const s = project(p);
        if (s[0] < -4 || s[0] > W + 4 || s[1] < -4 || s[1] > H * 0.75) continue;
        const twinkle = 0.7 + 0.3 * Math.sin(scene.time * 2.4 + star.tw);
        ctx.globalAlpha = sun.night * twinkle;
        ctx.fillRect(s[0], s[1], star.size, star.size);
      }
      ctx.globalAlpha = 1;
    }

    // Sun disc with a halo, placed far along the sun direction.
    const cam = scene.camera;
    const sunP = toCamera(
      cam.x + sun.dir[0] * 1400, cam.y + sun.dir[1] * 1400, cam.z + sun.dir[2] * 1400, [0, 0, 0],
    );
    if (sunP[2] > 10) {
      const s = project(sunP);
      const halo = focal * 0.2;
      ctx.globalAlpha = 0.5 * sun.daylight + 0.08;
      ctx.drawImage(glowWhite, s[0] - halo, s[1] - halo, halo * 2, halo * 2);
      ctx.globalAlpha = 1;
      ctx.fillStyle = cssColor(sun.disc);
      ctx.beginPath();
      ctx.arc(s[0], s[1], Math.max(9, focal * 0.045), 0, Math.PI * 2);
      ctx.fill();
    }

    // Drifting clouds: stretched glow sprites, soft-edged and translucent.
    for (const cloud of clouds) {
      const cx = ((cloud.x + scene.time * cloud.drift + 1500) % 3000) - 1500;
      const p = toCamera(cx, cloud.y, cloud.z, [0, 0, 0]);
      if (p[2] < 60) continue;
      const s = project(p);
      const r = (focal * cloud.r) / p[2];
      if (s[0] < -r * 2 || s[0] > W + r * 2 || s[1] < -r || s[1] > H) continue;
      ctx.globalAlpha = 0.32 * sun.daylight + 0.05;
      ctx.drawImage(glowWhite, s[0] - r, s[1] - r * 0.3, r * 2, r * 0.6);
      ctx.globalAlpha = 0.22 * sun.daylight + 0.04;
      ctx.drawImage(glowWhite, s[0] - r * 0.55, s[1] - r * 0.42, r * 1.1, r * 0.5);
      ctx.globalAlpha = 1;
    }
  }

  function collectTerrain(scene, faces) {
    const cam = scene.camera;
    scene.grids.forEach((grid, ring) => {
      const outer = RING_RADII[ring];
      const inner = ring === 0 ? 0 : RING_RADII[ring - 1] - grid.cell * 1.6;
      const cell = grid.cell;
      const n = grid.n;
      const i0 = clamp(Math.floor((cam.x - outer + WORLD_HALF) / cell), 0, n - 2);
      const i1 = clamp(Math.ceil((cam.x + outer + WORLD_HALF) / cell), 0, n - 2);
      const j0 = clamp(Math.floor((cam.z - outer + WORLD_HALF) / cell), 0, n - 2);
      const j1 = clamp(Math.ceil((cam.z + outer + WORLD_HALF) / cell), 0, n - 2);
      for (let j = j0; j <= j1; j++) {
        const z0 = -WORLD_HALF + j * cell;
        for (let i = i0; i <= i1; i++) {
          const x0 = -WORLD_HALF + i * cell;
          const cx = x0 + cell / 2 - cam.x;
          const cz = z0 + cell / 2 - cam.z;
          const d2 = cx * cx + cz * cz;
          if (d2 > outer * outer || d2 < inner * inner) continue;
          // Frustum-ish cull: skip cells well behind the camera.
          const forward = cx * Math.sin(cam.yaw) + cz * Math.cos(cam.yaw);
          if (forward < -cell * 2.2) continue;
          const h00 = grid.heights[j * n + i];
          const h10 = grid.heights[j * n + i + 1];
          const h01 = grid.heights[(j + 1) * n + i];
          const h11 = grid.heights[(j + 1) * n + i + 1];
          const o = (j * (n - 1) + i) * 3;
          const color = [grid.colors[o], grid.colors[o + 1], grid.colors[o + 2]];
          faces.push({
            pts: [[x0, h00, z0], [x0 + cell, h10, z0], [x0 + cell, h11, z0 + cell], [x0, h01, z0 + cell]],
            color, alpha: 1, glow: false, terrain: true,
          });
        }
      }
    });
  }

  function collectWater(scene, faces) {
    const cam = scene.camera;
    const cell = 17;
    const x0 = Math.floor((cam.x - 640) / cell) * cell;
    const z0 = Math.floor((cam.z - 640) / cell) * cell;
    for (let gz = z0; gz < cam.z + 640; gz += cell) {
      for (let gx = x0; gx < cam.x + 640; gx += cell) {
        const dx = gx + cell / 2 + 310;
        const dz = gz + cell / 2 - 40;
        if (dx * dx + dz * dz > 330 * 330) continue;
        const sparkle = 0.5 + 0.5 * Math.sin(scene.time * 1.7 + gx * 0.13 + gz * 0.09);
        const color = mixColor([92, 164, 192], [150, 205, 220], sparkle * 0.26);
        faces.push({
          pts: [
            [gx, WATER_LEVEL, gz], [gx + cell, WATER_LEVEL, gz],
            [gx + cell, WATER_LEVEL, gz + cell], [gx, WATER_LEVEL, gz + cell],
          ],
          color, alpha: 0.74, glow: false, flat: true,
        });
      }
    }
  }

  function collectInstance(inst, faces) {
    const cos = Math.cos(inst.rot);
    const sin = Math.sin(inst.rot);
    const scale = inst.scale ?? 1;
    for (const f of inst.faces) {
      const pts = f.pts.map(([lx, ly, lz]) => [
        inst.x + (lx * cos + lz * sin) * scale,
        inst.y + ly * scale,
        inst.z + (-lx * sin + lz * cos) * scale,
      ]);
      faces.push({ pts, color: f.color, alpha: f.alpha, glow: f.glow, flat: f.flat });
    }
  }

  function drawShadows(scene, toCamera, project) {
    ctx.fillStyle = `rgba(30,46,34,${0.2 * scene.sun.daylight + 0.05})`;
    for (const shadow of scene.shadows) {
      const p = toCamera(shadow.x, shadow.y + 0.12, shadow.z, [0, 0, 0]);
      if (p[2] < 2 || p[2] > 420) continue;
      const s = project(p);
      const r = (focal * shadow.r) / p[2];
      if (s[0] < -r || s[0] > W + r || s[1] < -r || s[1] > H + r) continue;
      ctx.beginPath();
      ctx.ellipse(s[0], s[1], r, r * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawFace(f, scene, project) {
    const sun = scene.sun;
    let color;
    if (f.glow) {
      color = f.color;
    } else {
      // Flat shading from the face normal in camera space; the sun
      // direction is carried into the same space by the scene.
      const [a, b, c] = f.pts;
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      nx /= len; ny /= len; nz /= len;
      const sd = sun.dirCam;
      const diffuse = Math.max(0, nx * sd[0] + ny * sd[1] + nz * sd[2]);
      const light = sun.ambient + diffuse * sun.strength;
      color = [
        f.color[0] * light * sun.tint[0],
        f.color[1] * light * sun.tint[1],
        f.color[2] * light * sun.tint[2],
      ];
    }
    const fogT = clamp((f.depth - sun.fogNear) / (sun.fogFar - sun.fogNear), 0, 1);
    if (fogT > 0) color = mixColor(color, sun.fogColor, fogT * fogT * 0.92);
    ctx.fillStyle = cssColor(color, f.alpha);
    ctx.beginPath();
    for (let i = 0; i < f.pts.length; i++) {
      const s = project(f.pts[i]);
      if (i === 0) ctx.moveTo(s[0], s[1]);
      else ctx.lineTo(s[0], s[1]);
    }
    ctx.closePath();
    ctx.fill();
    // Stroking terrain in its own colour seals the hairline seams.
    if (f.terrain) {
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  function drawSprites(scene, toCamera, project) {
    const sprites = scene.sprites
      .map((sprite) => {
        const p = toCamera(sprite.x, sprite.y, sprite.z, [0, 0, 0]);
        return { sprite, p };
      })
      .filter(({ p }) => p[2] > 1.2)
      .sort((a, b) => b.p[2] - a.p[2]);
    for (const { sprite, p } of sprites) {
      const s = project(p);
      const scale = focal / p[2];
      if (sprite.kind === 'glow') {
        const r = sprite.r * scale;
        if (s[0] < -r || s[0] > W + r || s[1] < -r || s[1] > H + r) continue;
        ctx.globalAlpha = sprite.alpha;
        const img = sprite.tone === 'cool' ? glowCool : sprite.tone === 'white' ? glowWhite : glowWarm;
        ctx.drawImage(img, s[0] - r, s[1] - r, r * 2, r * 2);
        ctx.globalAlpha = 1;
      } else if (sprite.kind === 'flower') {
        if (p[2] > 130) continue;
        const size = clamp(sprite.r * scale, 1, 8.5);
        if (s[0] < -20 || s[0] > W + 20 || s[1] < -20 || s[1] > H + 20) continue;
        ctx.strokeStyle = 'rgba(62,120,58,0.9)';
        ctx.lineWidth = Math.max(1, size * 0.14);
        ctx.beginPath();
        ctx.moveTo(s[0], s[1] + size * 1.5);
        ctx.lineTo(s[0], s[1]);
        ctx.stroke();
        ctx.fillStyle = sprite.color;
        for (const [ox, oy] of [[0, -0.5], [-0.55, 0], [0.55, 0], [0, 0.45]]) {
          ctx.beginPath();
          ctx.arc(s[0] + ox * size, s[1] + oy * size, size * 0.52, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = 'rgba(255,214,92,0.95)';
        ctx.beginPath();
        ctx.arc(s[0], s[1], size * 0.34, 0, Math.PI * 2);
        ctx.fill();
      } else if (sprite.kind === 'mote') {
        const r = clamp(sprite.r * scale, 3, 46);
        ctx.globalAlpha = sprite.alpha;
        ctx.drawImage(glowWarm, s[0] - r, s[1] - r, r * 2, r * 2);
        ctx.globalAlpha = 1;
        ctx.fillStyle = 'rgba(255,224,150,0.95)';
        ctx.beginPath();
        ctx.arc(s[0], s[1], Math.max(1.4, r * 0.14), 0, Math.PI * 2);
        ctx.fill();
      } else if (sprite.kind === 'bird') {
        if (p[2] > 620) continue;
        const size = clamp(2.6 * scale, 2, 26);
        const flap = Math.sin(scene.time * 9 + sprite.phase) * size * 0.55;
        ctx.strokeStyle = `rgba(44,52,66,${0.75 * scene.sun.daylight + 0.15})`;
        ctx.lineWidth = Math.max(1.2, size * 0.12);
        ctx.beginPath();
        ctx.moveTo(s[0] - size, s[1] - flap);
        ctx.quadraticCurveTo(s[0] - size * 0.3, s[1] + size * 0.22, s[0], s[1]);
        ctx.quadraticCurveTo(s[0] + size * 0.3, s[1] + size * 0.22, s[0] + size, s[1] - flap);
        ctx.stroke();
      }
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, resize, get width() { return W; }, get height() { return H; } };
}

// The sun's journey: dawn gold, noon blue, dusk ember, lantern night.
// `t` is the fraction of the day, 0 at midnight.
export function sunForTime(t, camera) {
  const angle = (t - 0.25) * Math.PI * 2; // sunrise at 06:00
  const elevation = Math.sin(angle);
  const azimuth = Math.cos(angle);
  const dir = normalize3([azimuth * 0.82, Math.max(elevation, -0.24), 0.42]);
  const daylight = clamp(elevation * 2.6 + 0.34, 0, 1);
  const dusk = clamp(1 - Math.abs(elevation) * 3.4, 0, 1) * (elevation > -0.16 ? 1 : 0);
  const night = clamp(-elevation * 3.2, 0, 1);
  const skyTop = mixColor(mixColor([18, 28, 58], [74, 146, 214], daylight), [92, 84, 140], dusk * 0.55);
  const skyHorizon = mixColor(mixColor([26, 34, 62], [196, 226, 238], daylight), [252, 164, 92], dusk * 0.85);
  const fogColor = mixColor(skyHorizon, [240, 214, 178], dusk * 0.35);
  const tint = mixColor([0.62, 0.7, 0.92], [1.04, 1.0, 0.94], daylight);
  const warmTint = mixColor(tint, [1.12, 0.82, 0.62], dusk * 0.7);
  const cosYaw = Math.cos(camera.yaw);
  const sinYaw = Math.sin(camera.yaw);
  const cosPitch = Math.cos(camera.pitch);
  const sinPitch = Math.sin(camera.pitch);
  const rx = dir[0] * cosYaw - dir[2] * sinYaw;
  const rz = dir[0] * sinYaw + dir[2] * cosYaw;
  const dirCam = normalize3([rx, dir[1] * cosPitch - rz * sinPitch, dir[1] * sinPitch + rz * cosPitch]);
  return {
    dir, dirCam, daylight, dusk, night, elevation,
    skyTop, skyHorizon, fogColor, tint: warmTint,
    disc: mixColor([255, 244, 214], [255, 170, 92], dusk),
    ambient: 0.44 + daylight * 0.3,
    strength: 0.25 + daylight * 0.62,
    fogNear: 350 - night * 120,
    fogFar: 1450 - night * 480,
  };
}

function normalize3(v) {
  const len = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

export { lerp };
