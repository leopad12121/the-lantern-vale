// The Lantern Vale — game logic: the keeper, the quest chain, the wind cart,
// the rowing boat, the day cycle and the HUD. Rendering lives in render.js,
// the world in world.js, sound in audio.js.

import {
  makeWorld, heightAt, roadDistance, WATER_Y, LAKE, VILLAGE, WINDMILL,
  LIGHTHOUSE, STONE_CIRCLE, PEAK, DOCK, QUEST_LANTERNS,
} from './world.js';
import { drawScene, skyFor, mix } from './render.js';
import { createAudio } from './audio.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || 20261224;
const shot = params.get('shot');
const world = makeWorld(seed);
const audio = createAudio();

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const els = {
  questKicker: document.getElementById('questKicker'),
  questTitle: document.getElementById('questTitle'),
  questWhere: document.getElementById('questWhere'),
  clock: document.getElementById('clock'),
  motes: document.getElementById('motes'),
  mode: document.getElementById('mode'),
  prompt: document.getElementById('prompt'),
  toast: document.getElementById('toast'),
  title: document.getElementById('title'),
  help: document.getElementById('help'),
  bigmap: document.getElementById('bigmap'),
  minimap: document.getElementById('minimap'),
  compass: document.getElementById('compass'),
  staminaWrap: document.getElementById('staminaWrap'),
  stamina: document.getElementById('stamina'),
  soundBtn: document.getElementById('soundBtn'),
};

const GRAIN = { x: 6, z: 62 };
const BRAM = world.villagers[0];

const state = {
  px: -6, pz: 98, py: 0, facing: 0, walkPhase: 0, moving: false,
  camYaw: 0, camPitch: 0.34, camDist: 17,
  timeH: 8.0, animT: 0,
  mode: 'foot', carrying: false,
  cart: { x: 24, z: 82, yaw: 1.2, speed: 0 },
  boat: { x: DOCK.x + 34, z: DOCK.z - 14, yaw: 1.35, speed: 0 },
  litLanterns: [false, false, false, false, false],
  lampLit: false, emberLit: false,
  motesTaken: world.motes.map(() => false), moteCount: 0,
  grainWaiting: false, grainX: GRAIN.x, grainZ: GRAIN.z,
  quest: 0, stamina: 1, started: false,
};
state.py = heightAt(state.px, state.pz);

const discovered = new Set();
let toastUntil = 0;
let waterHintAt = 0;

function toast(text, seconds = 4.2) {
  els.toast.textContent = text;
  els.toast.style.opacity = '1';
  toastUntil = performance.now() + seconds * 1000;
}

// ---------- quest chain ----------
function questInfo() {
  const lit = state.litLanterns.filter(Boolean).length;
  switch (state.quest) {
    case 0: {
      let best = null, bestD = Infinity;
      QUEST_LANTERNS.forEach((l, i) => {
        if (state.litLanterns[i]) return;
        const d = Math.hypot(l.x - state.px, l.z - state.pz);
        if (d < bestD) { bestD = d; best = l; }
      });
      return {
        kicker: "The Keeper's Round",
        title: `Light the five way-lanterns along the roads (${lit}/5)`,
        target: best, label: 'Way-lantern',
      };
    }
    case 1:
      if (!state.carrying) {
        return {
          kicker: 'Grain for the Miller',
          title: "Pick up Bram's grain sack at the market",
          target: GRAIN, label: 'Grain sack',
        };
      }
      return {
        kicker: 'Grain for the Miller',
        title: 'Carry the grain sack to Bram at Windmill Hill — the wind cart is fastest',
        target: { x: BRAM.x, z: BRAM.z }, label: 'Miller Bram',
      };
    case 2:
      return {
        kicker: 'The Great Lamp',
        title: 'Climb to the lighthouse and wake the great lamp before dark',
        target: LIGHTHOUSE, label: 'The Great Lamp',
      };
    case 3:
      return {
        kicker: 'Ring in the Night',
        title: 'Touch the ember stone at the Stone Circle',
        target: STONE_CIRCLE, label: 'Ember Stone',
      };
    default:
      return {
        kicker: 'The Vale at Peace',
        title: state.moteCount >= 30
          ? 'Every lantern lit, every mote gathered. The vale is yours, keeper.'
          : `Free roam — gather ember motes (${state.moteCount}/30), row the lake, visit friends`,
        target: null, label: '',
      };
  }
}

// ---------- input ----------
const keys = new Set();
let dragging = false, lastMX = 0, lastMY = 0;

addEventListener('keydown', (e) => {
  if (e.repeat) return;
  const k = e.key.toLowerCase();
  keys.add(k);
  audio.unlock();
  if (k === 'e') interact();
  if (k === 'm') toggleMap();
  if (k === 'h') toggleHelp();
  if (k === 'enter' && !state.started) startGame();
  if (['arrowup', 'arrowdown', ' '].includes(k)) e.preventDefault();
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
canvas.addEventListener('pointerdown', (e) => {
  dragging = true; lastMX = e.clientX; lastMY = e.clientY;
  canvas.setPointerCapture(e.pointerId);
  audio.unlock();
});
canvas.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  state.camYaw -= (e.clientX - lastMX) * 0.0052;
  state.camPitch = Math.max(-0.06, Math.min(1.15, state.camPitch + (e.clientY - lastMY) * 0.0042));
  lastMX = e.clientX; lastMY = e.clientY;
});
canvas.addEventListener('pointerup', () => { dragging = false; });
addEventListener('wheel', (e) => {
  state.camDist = Math.max(8, Math.min(34, state.camDist + Math.sign(e.deltaY) * 2.2));
}, { passive: true });

function startGame() {
  if (state.started) return;
  state.started = true;
  els.title.classList.add('hidden');
  audio.unlock();
  toast('Five way-lanterns have gone cold. The compass and map will guide you.', 5.5);
}
document.getElementById('startBtn').addEventListener('click', startGame);
document.getElementById('mapBtn').addEventListener('click', () => toggleMap());
els.soundBtn.addEventListener('click', () => {
  els.soundBtn.textContent = audio.toggle() ? 'Sound on' : 'Sound off';
});
els.help.addEventListener('click', () => toggleHelp());
els.bigmap.addEventListener('click', () => toggleMap());
function toggleHelp() {
  els.help.style.display = els.help.style.display === 'flex' ? 'none' : 'flex';
}
function toggleMap() {
  const open = els.bigmap.style.display !== 'flex';
  els.bigmap.style.display = open ? 'flex' : 'none';
  if (open) drawBigMap();
}

// ---------- interaction ----------
function nearestInteract() {
  const d = (x, z) => Math.hypot(x - state.px, z - state.pz);
  if (state.mode === 'cart') return { label: 'step down from the wind cart', act: dismount };
  if (state.mode === 'boat') return { label: 'step ashore', act: dismount };
  const options = [];
  QUEST_LANTERNS.forEach((l, i) => {
    if (!state.litLanterns[i] && d(l.x, l.z) < 4.6) {
      options.push({ dist: d(l.x, l.z), label: 'light the way-lantern', act: () => lightLantern(i) });
    }
  });
  if (state.quest === 1 && !state.carrying && state.grainWaiting && d(GRAIN.x, GRAIN.z) < 4) {
    options.push({ dist: d(GRAIN.x, GRAIN.z), label: 'shoulder the grain sack', act: pickUpGrain });
  }
  if (state.carrying && d(BRAM.x, BRAM.z) < 5.5) {
    options.push({ dist: d(BRAM.x, BRAM.z), label: 'hand Bram his grain', act: deliverGrain });
  }
  if (d(LIGHTHOUSE.x, LIGHTHOUSE.z) < 9 && !state.lampLit) {
    options.push({ dist: d(LIGHTHOUSE.x, LIGHTHOUSE.z), label: 'wake the great lamp', act: lightLamp });
  }
  if (d(STONE_CIRCLE.x, STONE_CIRCLE.z) < 7 && !state.emberLit) {
    options.push({ dist: d(STONE_CIRCLE.x, STONE_CIRCLE.z), label: 'touch the ember stone', act: touchEmber });
  }
  if (d(state.cart.x, state.cart.z) < 5.5) {
    options.push({ dist: d(state.cart.x, state.cart.z), label: 'board the wind cart', act: boardCart });
  }
  if (d(state.boat.x, state.boat.z) < 7.5) {
    options.push({ dist: d(state.boat.x, state.boat.z), label: 'take the rowing boat', act: boardBoat });
  }
  for (const v of world.villagers) {
    if (state.carrying && v === BRAM) continue;
    if (d(v.x, v.z) < 4.2) {
      options.push({ dist: d(v.x, v.z), label: `talk to ${v.name}`, act: () => talk(v) });
    }
  }
  options.sort((a, b) => a.dist - b.dist);
  return options[0] || null;
}

function interact() {
  if (!state.started || shot) return;
  const option = nearestInteract();
  if (option) option.act();
}

function lightLantern(i) {
  state.litLanterns[i] = true;
  audio.chime(false);
  const lit = state.litLanterns.filter(Boolean).length;
  if (lit >= 5) {
    state.quest = 1;
    state.grainWaiting = true;
    toast('All five way-lanterns burn again. Now — Bram\'s grain waits at the market.', 5.5);
    audio.chime(true);
  } else {
    const words = ['One', 'Two', 'Three', 'Four'];
    toast(`${words[lit - 1]} way-lantern${lit > 1 ? 's' : ''} lit — ${5 - lit} to go before dusk.`);
  }
}

function pickUpGrain() {
  state.carrying = true;
  state.grainWaiting = false;
  audio.thud();
  toast('Bram\'s grain, ready for the windmill road. The cart stands by the market.');
}

function deliverGrain() {
  state.carrying = false;
  state.quest = 2;
  audio.chime(true);
  toast('Bram: "Fine grain, keeper! Now wake the great lamp — dusk is coming."', 5.5);
}

function lightLamp() {
  if (state.quest < 2) {
    toast('The great lamp sleeps. Finish the round first, keeper.');
    return;
  }
  state.lampLit = true;
  state.quest = 3;
  if (state.timeH < 17.2) state.timeH = 17.2; // the lighting waits for dusk
  audio.chime(true);
  toast('The great lamp wakes and sweeps the vale. One last walk: the Stone Circle.', 6);
}

function touchEmber() {
  if (state.quest < 3) {
    toast('The ember stone is cool and quiet. It is not your hour yet.');
    return;
  }
  state.emberLit = true;
  state.quest = 4;
  if (state.timeH < 19.6 && state.timeH > 6) state.timeH = 19.6;
  audio.chime(true);
  toast('The ember stone kindles. Lanterns lit, grain delivered, lamp awake — the vale rests, keeper.', 7);
}

function talk(v) {
  const line = v.lines[v.lineIdx % v.lines.length];
  v.lineIdx++;
  v.yaw = Math.atan2(state.px - v.x, -(state.pz - v.z));
  toast(`${v.name}: "${line}"`, 5);
  audio.chime(false);
}

function boardCart() {
  state.mode = 'cart';
  state.cart.speed = 0;
  toast('The lake breeze fills the sail. W to roll, A/D to steer, E to step down.');
}
function boardBoat() {
  state.mode = 'boat';
  state.boat.speed = 0;
  audio.splash();
  toast('Mirror Lake, smooth as its name. W to row, A/D to turn, E to step ashore.');
}
function dismount() {
  if (state.mode === 'cart') {
    state.px = state.cart.x + Math.cos(state.cart.yaw) * 3;
    state.pz = state.cart.z + Math.sin(state.cart.yaw) * 3;
    state.cart.speed = 0;
  } else if (state.mode === 'boat') {
    // Step onto the nearest dry ground, searching outward in a ring.
    let placed = false;
    for (let r = 4; r < 90 && !placed; r += 3) {
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 10) {
        const x = state.boat.x + Math.sin(a) * r;
        const z = state.boat.z + Math.cos(a) * r;
        if (heightAt(x, z) > WATER_Y + 0.35) {
          state.px = x; state.pz = z; placed = true; break;
        }
      }
    }
    if (!placed) { state.px = DOCK.x; state.pz = DOCK.z; }
    state.boat.speed = 0;
    audio.splash();
  }
  state.mode = 'foot';
  state.py = heightAt(state.px, state.pz);
}

// Distance to the dock plank walk, shore (DOCK) out to the boat.
function dockDistance(x, z) {
  const ax = DOCK.x - 2, az = DOCK.z + 2;
  const bx = DOCK.x + 33, bz = DOCK.z - 15;
  const dx = bx - ax, dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - (ax + dx * t), z - (az + dz * t));
}

// ---------- movement ----------
function collide(x, z) {
  // Keep out of buildings and landmarks; slide around them.
  const solids = [
    ...world.houses.map((h) => [h.x, h.z, 5.2 * h.s]),
    [WINDMILL.x, WINDMILL.z, 5.4], [LIGHTHOUSE.x, LIGHTHOUSE.z, 4.6],
  ];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.35;
    solids.push([STONE_CIRCLE.x + Math.sin(a) * 13, STONE_CIRCLE.z + Math.cos(a) * 13, 1.6]);
  }
  for (const [sx, sz, r] of solids) {
    const dx = x - sx, dz = z - sz;
    const d = Math.hypot(dx, dz);
    if (d < r && d > 0.001) {
      x = sx + (dx / d) * r;
      z = sz + (dz / d) * r;
    }
  }
  const rr = Math.hypot(x, z);
  if (rr > 428) { x *= 428 / rr; z *= 428 / rr; }
  return [x, z];
}

function updateFoot(dt) {
  const fwd = [Math.sin(state.camYaw), -Math.cos(state.camYaw)];
  const right = [Math.cos(state.camYaw), Math.sin(state.camYaw)];
  let ix = 0, iz = 0;
  if (keys.has('w') || keys.has('arrowup')) { ix += fwd[0]; iz += fwd[1]; }
  if (keys.has('s') || keys.has('arrowdown')) { ix -= fwd[0]; iz -= fwd[1]; }
  if (keys.has('d') || keys.has('arrowright')) { ix += right[0]; iz += right[1]; }
  if (keys.has('a') || keys.has('arrowleft')) { ix -= right[0]; iz -= right[1]; }
  const len = Math.hypot(ix, iz);
  state.moving = len > 0.01;
  const wantRun = keys.has('shift') && state.stamina > 0.02 && !state.carrying;
  if (state.moving && wantRun) state.stamina = Math.max(0, state.stamina - dt * 0.24);
  else state.stamina = Math.min(1, state.stamina + dt * 0.16);
  if (!state.moving) return;
  ix /= len; iz /= len;
  let speed = wantRun ? 12.6 : 7.0;
  if (state.carrying) speed = 6.0;
  const aheadH = heightAt(state.px + ix * 3, state.pz + iz * 3);
  const slope = (aheadH - state.py) / 3;
  speed *= Math.max(0.42, 1 - Math.max(0, slope) * 0.85);
  let nx = state.px + ix * speed * dt;
  let nz = state.pz + iz * speed * dt;
  // The dock planks carry the keeper out over the water to the boat.
  const onDock = dockDistance(nx, nz) < 2.4;
  if (heightAt(nx, nz) < WATER_Y - 0.25 && !onDock) {
    // Too deep to wade: stop at the shore and hint at the boat.
    if (performance.now() - waterHintAt > 6000) {
      waterHintAt = performance.now();
      toast('Mirror Lake is deep here. Wren\'s boat waits at the dock.');
    }
    nx = state.px; nz = state.pz;
  }
  [nx, nz] = collide(nx, nz);
  state.px = nx; state.pz = nz;
  state.py = onDock && heightAt(nx, nz) < WATER_Y + 0.7 ? WATER_Y + 0.7 : heightAt(nx, nz);
  const targetFacing = Math.atan2(ix, -iz);
  let diff = targetFacing - state.facing;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  state.facing += diff * Math.min(1, dt * 10);
  state.walkPhase += dt * (wantRun ? 11.5 : 8.2);
}

function updateCart(dt) {
  const cart = state.cart;
  const onRoad = roadDistance(cart.x, cart.z) < 4.6;
  const maxSpeed = onRoad ? 27 : 11.5;
  if (keys.has('w')) cart.speed += (onRoad ? 13 : 7) * dt;
  if (keys.has('s')) cart.speed -= 16 * dt;
  // Slope pulls at the cart; grass drags at the wheels.
  const fx = Math.sin(cart.yaw), fz = -Math.cos(cart.yaw);
  const slope = (heightAt(cart.x + fx * 4, cart.z + fz * 4) - heightAt(cart.x, cart.z)) / 4;
  cart.speed -= slope * 9.5 * dt;
  cart.speed -= cart.speed * (onRoad ? 0.16 : 0.85) * dt;
  cart.speed = Math.max(-6, Math.min(maxSpeed, cart.speed));
  const steer = (keys.has('a') ? -1 : 0) + (keys.has('d') ? 1 : 0);
  if (steer !== 0 && Math.abs(cart.speed) > 0.4) {
    cart.yaw += steer * dt * 1.15 * Math.sign(cart.speed) * Math.min(1, Math.abs(cart.speed) / 9);
  }
  let nx = cart.x + fx * cart.speed * dt;
  let nz = cart.z + fz * cart.speed * dt;
  if (heightAt(nx, nz) < WATER_Y - 0.1) {
    cart.speed = 0;
    toast('The cart will not swim. Back her up with S.');
    nx = cart.x; nz = cart.z;
  }
  [nx, nz] = collide(nx, nz);
  cart.x = nx; cart.z = nz;
  state.px = nx; state.pz = nz;
  state.py = heightAt(nx, nz);
  state.facing = cart.yaw;
  state.moving = Math.abs(cart.speed) > 0.5;
  // The camera eases in behind the cart while rolling.
  if (Math.abs(cart.speed) > 4 && !dragging) {
    let diff = cart.yaw - state.camYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    state.camYaw += diff * Math.min(1, dt * 1.1);
  }
}

function updateBoat(dt) {
  const boat = state.boat;
  if (keys.has('w')) boat.speed += 5.2 * dt;
  if (keys.has('s')) boat.speed -= 4.2 * dt;
  boat.speed -= boat.speed * 0.34 * dt;
  boat.speed = Math.max(-3.4, Math.min(9.5, boat.speed));
  const steer = (keys.has('a') ? -1 : 0) + (keys.has('d') ? 1 : 0);
  if (steer !== 0) boat.yaw += steer * dt * 0.85 * (0.4 + Math.min(1, Math.abs(boat.speed) / 6));
  const fx = Math.sin(boat.yaw), fz = -Math.cos(boat.yaw);
  const nx = boat.x + fx * boat.speed * dt;
  const nz = boat.z + fz * boat.speed * dt;
  if (heightAt(nx, nz) > WATER_Y - 0.55) {
    boat.speed *= -0.25; // bump the shore and drift back
  } else {
    boat.x = nx; boat.z = nz;
  }
  state.px = boat.x; state.pz = boat.z;
  state.py = WATER_Y;
  state.facing = boat.yaw;
  state.moving = Math.abs(boat.speed) > 0.4;
  if (Math.abs(boat.speed) > 2.5 && !dragging) {
    let diff = boat.yaw - state.camYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    state.camYaw += diff * Math.min(1, dt * 0.9);
  }
}

function updateVillagers(dt) {
  for (const v of world.villagers) {
    v.wanderT -= dt;
    const dx = v.tx - v.x, dz = v.tz - v.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.6 || v.wanderT <= 0) {
      v.moving = false;
      if (v.wanderT <= -2.5 - (v.seedPhase % 2)) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * (v === BRAM ? 7 : 13);
        v.tx = v.homeX + Math.sin(a) * r;
        v.tz = v.homeZ + Math.cos(a) * r;
        v.wanderT = 9;
      }
    } else {
      v.moving = true;
      v.yaw = Math.atan2(dx, -dz);
      v.x += (dx / dist) * 1.7 * dt;
      v.z += (dz / dist) * 1.7 * dt;
      v.walkPhase = (v.walkPhase || 0) + dt * 6.4;
    }
  }
}

const LANDMARKS = [
  ['Ember Village', VILLAGE, 46, 'Ember Village — market day, as every day.'],
  ['Mirror Lake', LAKE, 108, 'Mirror Lake, keeping the sky.'],
  ['Windmill Hill', WINDMILL, 40, 'Windmill Hill. The sails never quite stop.'],
  ['The Lighthouse', LIGHTHOUSE, 42, 'The lighthouse, its great lamp sleeping.'],
  ['The Stone Circle', STONE_CIRCLE, 38, 'The Stone Circle, older than the village.'],
  ['The Snow Peak', PEAK, 120, 'The snow peak watches over the vale.'],
];

function updateDiscoveries() {
  for (const [name, pos, radius, line] of LANDMARKS) {
    if (discovered.has(name)) continue;
    if (Math.hypot(pos.x - state.px, pos.z - state.pz) < radius) {
      discovered.add(name);
      if (state.started) toast(line);
    }
  }
}

function collectMotes() {
  world.motes.forEach((mote, i) => {
    if (state.motesTaken[i]) return;
    if (Math.hypot(mote.x - state.px, mote.z - state.pz) < 3.4) {
      state.motesTaken[i] = true;
      state.moteCount++;
      audio.chime(false);
      if (state.moteCount === 30) toast('Thirty ember motes! The vale glows a little warmer for you.', 6);
      else if (state.moteCount % 10 === 0) toast(`${state.moteCount} ember motes gathered.`);
    }
  });
}

// ---------- maps ----------
const mapPaint = document.createElement('canvas');
mapPaint.width = 440; mapPaint.height = 440;
{
  const mctx = mapPaint.getContext('2d');
  const img = mctx.createImageData(440, 440);
  for (let j = 0; j < 440; j++) {
    for (let i = 0; i < 440; i++) {
      const x = i * 2 - 440;
      const z = j * 2 - 440;
      const h = heightAt(x, z);
      let c;
      if (h < WATER_Y) c = [70, 128, 170];
      else if (h > 42) c = [228, 234, 240];
      else if (h > 24) c = [128, 146, 96];
      else c = mix([96, 148, 72], [128, 170, 84], Math.min(1, h / 18));
      if (h >= WATER_Y && roadDistance(x, z) < 4.4) c = [186, 152, 104];
      const o = (j * 440 + i) * 4;
      img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255;
    }
  }
  mctx.putImageData(img, 0, 0);
}
const worldToMap = (x, z, size) => [((x + 440) / 880) * size, ((z + 440) / 880) * size];

function drawMarkers(mctx, size, labels) {
  const spots = [
    ['Ember Village', VILLAGE], ['Mirror Lake', LAKE], ['Windmill', WINDMILL],
    ['Lighthouse', LIGHTHOUSE], ['Stone Circle', STONE_CIRCLE], ['Snow Peak', PEAK],
  ];
  mctx.font = '15px Georgia, serif';
  for (const [name, pos] of spots) {
    const [mx, mz] = worldToMap(pos.x, pos.z, size);
    mctx.fillStyle = '#fdf6e0';
    mctx.beginPath(); mctx.arc(mx, mz, 4, 0, Math.PI * 2); mctx.fill();
    mctx.strokeStyle = 'rgba(30,36,44,0.8)'; mctx.lineWidth = 1.4; mctx.stroke();
    if (labels) {
      mctx.fillStyle = 'rgba(20,26,34,0.92)';
      mctx.fillText(name, mx + 8, mz + 5);
    }
  }
  const info = questInfo();
  if (info.target) {
    const [tx, tz] = worldToMap(info.target.x, info.target.z, size);
    const [px, pz] = worldToMap(state.px, state.pz, size);
    mctx.strokeStyle = 'rgba(240,201,110,0.95)';
    mctx.lineWidth = 2.4;
    mctx.setLineDash([7, 6]);
    mctx.beginPath(); mctx.moveTo(px, pz); mctx.lineTo(tx, tz); mctx.stroke();
    mctx.setLineDash([]);
    const pulse = 6 + Math.sin(state.animT * 4) * 2;
    mctx.fillStyle = '#f0c96e';
    mctx.beginPath(); mctx.arc(tx, tz, pulse, 0, Math.PI * 2); mctx.fill();
    mctx.strokeStyle = '#7a5a1e'; mctx.lineWidth = 2; mctx.stroke();
  }
  const [px, pz] = worldToMap(state.px, state.pz, size);
  mctx.save();
  mctx.translate(px, pz);
  mctx.rotate(state.facing);
  mctx.fillStyle = '#fdf6e0';
  mctx.strokeStyle = 'rgba(30,36,44,0.9)';
  mctx.beginPath();
  mctx.moveTo(0, -10); mctx.lineTo(6.5, 7); mctx.lineTo(0, 3.4); mctx.lineTo(-6.5, 7);
  mctx.closePath(); mctx.fill(); mctx.stroke();
  mctx.restore();
}

function drawMinimap() {
  const mctx = els.minimap.getContext('2d');
  const size = 198;
  // Crop a 300-metre window of the painted map around the keeper.
  const srcSize = 150; // map pixels (1 px = 2 m)
  const [cx, cz] = worldToMap(state.px, state.pz, 440);
  mctx.clearRect(0, 0, size, size);
  mctx.drawImage(mapPaint, cx - srcSize / 2, cz - srcSize / 2, srcSize, srcSize, 0, 0, size, size);
  const toMini = (x, z) => [
    ((x - state.px) / 300 + 0.5) * size,
    ((z - state.pz) / 300 + 0.5) * size,
  ];
  const info = questInfo();
  if (info.target) {
    const [tx, tz] = toMini(info.target.x, info.target.z);
    mctx.strokeStyle = 'rgba(240,201,110,0.95)';
    mctx.lineWidth = 2.2;
    mctx.setLineDash([6, 5]);
    mctx.beginPath(); mctx.moveTo(size / 2, size / 2); mctx.lineTo(tx, tz); mctx.stroke();
    mctx.setLineDash([]);
    const pulse = 5.5 + Math.sin(state.animT * 4) * 1.8;
    mctx.fillStyle = '#f0c96e';
    mctx.beginPath(); mctx.arc(tx, tz, pulse, 0, Math.PI * 2); mctx.fill();
    mctx.strokeStyle = '#7a5a1e'; mctx.lineWidth = 1.8; mctx.stroke();
  }
  for (const [, pos] of [['', VILLAGE], ['', WINDMILL], ['', LIGHTHOUSE], ['', STONE_CIRCLE]]) {
    const [mx, mz] = toMini(pos.x, pos.z);
    if (mx < 4 || mx > size - 4 || mz < 4 || mz > size - 4) continue;
    mctx.fillStyle = 'rgba(253,246,224,0.95)';
    mctx.beginPath(); mctx.arc(mx, mz, 3.4, 0, Math.PI * 2); mctx.fill();
  }
  mctx.save();
  mctx.translate(size / 2, size / 2);
  mctx.rotate(state.facing);
  mctx.fillStyle = '#fdf6e0';
  mctx.strokeStyle = 'rgba(30,36,44,0.9)';
  mctx.beginPath();
  mctx.moveTo(0, -10); mctx.lineTo(6.5, 7); mctx.lineTo(0, 3.4); mctx.lineTo(-6.5, 7);
  mctx.closePath(); mctx.fill(); mctx.stroke();
  mctx.restore();
  mctx.fillStyle = 'rgba(253,246,224,0.95)';
  mctx.font = 'bold 12px Georgia, serif';
  mctx.textAlign = 'center';
  mctx.fillText('N', size / 2, 15);
  mctx.textAlign = 'left';
}

function drawBigMap() {
  const bctx = document.getElementById('bigmapCanvas').getContext('2d');
  bctx.drawImage(mapPaint, 0, 0, 620, 620);
  drawMarkers(bctx, 620, true);
}

// ---------- compass + HUD ----------
function drawCompass() {
  const cctx = els.compass.getContext('2d');
  const W = 440, H = 52;
  cctx.clearRect(0, 0, W, H);
  const bearing = ((state.camYaw * 180) / Math.PI % 360 + 360) % 360;
  const pxPerDeg = W / 130;
  const wrap = (deg) => {
    let d = deg - bearing;
    while (d > 180) d -= 360;
    while (d < -180) d += 360;
    return d;
  };
  cctx.textAlign = 'center';
  const labels = [[0, 'N'], [45, 'NE'], [90, 'E'], [135, 'SE'], [180, 'S'], [225, 'SW'], [270, 'W'], [315, 'NW']];
  for (let deg = 0; deg < 360; deg += 15) {
    const off = wrap(deg);
    if (Math.abs(off) > 66) continue;
    const x = W / 2 + off * pxPerDeg;
    cctx.fillStyle = 'rgba(240,230,204,0.85)';
    cctx.fillRect(x - 1, 34, 2, deg % 45 === 0 ? 11 : 7);
  }
  cctx.font = '17px Georgia, serif';
  for (const [deg, label] of labels) {
    const off = wrap(deg);
    if (Math.abs(off) > 64) continue;
    const x = W / 2 + off * pxPerDeg;
    cctx.fillStyle = deg === 0 ? '#f0c96e' : '#f2ead8';
    cctx.fillText(label, x, 26);
  }
  const info = questInfo();
  if (info.target) {
    const targetBearing = ((Math.atan2(info.target.x - state.px, -(info.target.z - state.pz)) * 180) / Math.PI + 360) % 360;
    const off = Math.max(-64, Math.min(64, wrap(targetBearing)));
    const x = W / 2 + off * pxPerDeg;
    cctx.fillStyle = '#f0c96e';
    cctx.beginPath();
    cctx.moveTo(x, 36); cctx.lineTo(x - 7, 48); cctx.lineTo(x + 7, 48);
    cctx.closePath(); cctx.fill();
  }
  cctx.fillStyle = '#fdf6e0';
  cctx.beginPath();
  cctx.moveTo(W / 2, 2); cctx.lineTo(W / 2 - 6, 12); cctx.lineTo(W / 2 + 6, 12);
  cctx.closePath(); cctx.fill();
  cctx.textAlign = 'left';
}

function updateHud() {
  const info = questInfo();
  els.questKicker.textContent = info.kicker;
  els.questTitle.textContent = info.title;
  if (info.target) {
    const dist = Math.round(Math.hypot(info.target.x - state.px, info.target.z - state.pz));
    els.questWhere.textContent = `${info.label} · ${dist} m`;
  } else {
    els.questWhere.textContent = 'The roads are lit. Wander well.';
  }
  const hh = Math.floor(state.timeH) % 24;
  const mm = Math.floor((state.timeH % 1) * 60);
  els.clock.textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  els.motes.textContent = `✦ ${state.moteCount} ember motes`;
  els.mode.textContent = state.mode === 'cart' ? 'Wind cart'
    : state.mode === 'boat' ? 'Rowing boat'
    : state.carrying ? 'Carrying grain' : 'On foot';
  const option = state.started ? nearestInteract() : null;
  if (option) {
    els.prompt.innerHTML = `<b>E</b> — ${option.label}`;
    els.prompt.style.opacity = '1';
  } else {
    els.prompt.style.opacity = '0';
  }
  if (performance.now() > toastUntil) els.toast.style.opacity = '0';
  els.staminaWrap.style.opacity = state.stamina < 0.98 && state.mode === 'foot' ? '1' : '0';
  els.stamina.style.width = `${Math.round(state.stamina * 100)}%`;
  drawCompass();
  drawMinimap();
}

// ---------- staged screenshot scenes (?shot=...) ----------
function stageShot(name) {
  state.started = true;
  state.animT = 14.25; // fixed phase: deterministic renders
  const setMotes = (n) => {
    state.moteCount = n;
    state.motesTaken = world.motes.map((_, i) => i < n);
  };
  const place = (x, z, yaw, pitch, dist, timeH) => {
    state.px = x; state.pz = z;
    state.py = heightAt(x, z);
    state.facing = yaw;
    state.camYaw = yaw; state.camPitch = pitch; state.camDist = dist;
    state.timeH = timeH;
  };
  if (name === 'cover') {
    state.litLanterns = [true, true, false, false, false];
    setMotes(7);
    place(52, 122, 0.95, 0.24, 22, 17.5);
    // Title stays up over the dusk vista.
    state.started = false;
    toastUntil = 0;
  } else if (name === 'village') {
    els.title.classList.add('hidden');
    state.litLanterns = [true, true, true, true, true];
    state.quest = 1;
    state.grainWaiting = true;
    setMotes(11);
    place(-4, 83, 0.12, 0.29, 14, 10.07);
    toast('Bram\'s grain, ready for the windmill road.', 3600);
  } else if (name === 'cart') {
    els.title.classList.add('hidden');
    state.litLanterns = [true, true, true, true, true];
    state.quest = 2;
    setMotes(16);
    state.mode = 'cart';
    state.cart = { x: 224, z: 130, yaw: 0.29, speed: 15 };
    place(224, 130, 0.29, 0.35, 20, 14.03);
    toast('The lake breeze fills the sail — the great lamp waits.', 3600);
  } else if (name === 'dusk') {
    els.title.classList.add('hidden');
    state.litLanterns = [true, true, true, true, true];
    state.quest = 3;
    state.lampLit = true;
    setMotes(21);
    place(230, -6, 0.45, 0.17, 30, 17.8);
    toast('The great lamp is lit. One last walk: the Stone Circle.', 3600);
  }
  updateHud();
}
if (shot) stageShot(shot);

// ---------- main loop ----------
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
}
addEventListener('resize', resize);
resize();

let lastNow = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastNow) / 1000);
  lastNow = now;
  if (!shot) {
    state.animT += dt;
    if (state.started) {
      state.timeH = (state.timeH + dt * (24 / 480)) % 24; // a day in ~8 minutes
      if (state.mode === 'foot') updateFoot(dt);
      else if (state.mode === 'cart') updateCart(dt);
      else updateBoat(dt);
      updateVillagers(dt);
      updateDiscoveries();
      collectMotes();
      const speed = state.mode === 'cart' ? state.cart.speed
        : state.mode === 'boat' ? state.boat.speed
        : state.moving ? 7 : 0;
      audio.update(dt, speed, skyFor(state.timeH).darkness);
    } else {
      // Behind the title, the vale drifts gently.
      state.camYaw = Math.sin(state.animT * 0.05) * 0.35;
      updateVillagers(dt);
    }
  }
  drawScene(ctx, canvas.width, canvas.height, state, world);
  if (!shot) updateHud();
}
requestAnimationFrame(frame);
