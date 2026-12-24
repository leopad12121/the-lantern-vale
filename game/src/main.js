// The Lantern Vale — an open-world keeper's round. Boot, the game loop,
// interactions, particles and the day turning over the valley.

import { buildTerrainGrids, buildPlacements, heightAt, PLACES, WATER_LEVEL } from './world.js';
import { createRenderer, sunForTime } from './render3d.js';
import { createInput } from './input.js';
import { createPlayer, createVehicles, updatePlayer, cameraFor } from './player.js';
import {
  QUEST_STEPS, createQuestState, objectiveFor, createVillagers, updateVillagers, dialogueFor,
} from './quests.js';
import { paintBaseMap, createHud } from './hud.js';
import { createAudio } from './audio.js';
import { applyShotScene } from './shots.js';
import * as models from './models.js';
import { clamp, dist2d, makeRng } from './random.js';

const canvas = document.getElementById('game');
const els = {
  minimap: document.getElementById('minimap'),
  bigmap: document.getElementById('bigmap'),
  compass: document.getElementById('compass'),
  questTitle: document.getElementById('quest-title'),
  questText: document.getElementById('quest-text'),
  questDist: document.getElementById('quest-dist'),
  motes: document.getElementById('motes'),
  clock: document.getElementById('clock'),
  staminaWrap: document.getElementById('stamina'),
  staminaFill: document.getElementById('stamina-fill'),
  prompt: document.getElementById('prompt'),
  toast: document.getElementById('toast'),
  mode: document.getElementById('mode'),
  title: document.getElementById('title-screen'),
  help: document.getElementById('help-screen'),
  mapWrap: document.getElementById('map-screen'),
  complete: document.getElementById('complete-screen'),
  completeStats: document.getElementById('complete-stats'),
};

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || 20261224;

const grids = buildTerrainGrids();
const placements = buildPlacements(seed);
const renderer = createRenderer(canvas);
const input = createInput(canvas);
const audio = createAudio();
const hud = createHud(els, paintBaseMap());

const game = {
  player: createPlayer(),
  vehicles: createVehicles(),
  quest: createQuestState(),
  villagers: createVillagers(),
  placements,
  dayT: 0.345,
  time: 0,
  started: false,
  shotMode: false,
  lampLit: false,
  mapOpen: false,
  helpOpen: false,
  particles: [],
  birds: [],
  stepAcc: 0,
};
game.player.y = heightAt(game.player.x, game.player.z);

const rng = makeRng(seed ^ 0x5eed);
for (let flock = 0; flock < 3; flock++) {
  const center = [[-310, 40], [60, -430], [300, 120]][flock];
  for (let i = 0; i < 7; i++) {
    game.birds.push({
      cx: center[0], cz: center[1], radius: 90 + rng() * 130,
      height: 62 + rng() * 42, phase: rng() * 6.28, speed: 0.05 + rng() * 0.03,
      offset: i * 0.55,
    });
  }
}

// Static model variants, built once and instanced every frame.
const treeModels = {
  pine: [0.15, 0.5, 0.85].map((t) => models.pineTree(t)),
  oak: [0.15, 0.5, 0.85].map((t) => models.oakTree(t)),
  birch: [0.3, 0.7].map((t) => models.birchTree(t)),
};
const treeModelsFar = {
  pine: [0.3, 0.7].map((t) => models.pineTreeFar(t)),
  oak: [0.3, 0.7].map((t) => models.oakTreeFar(t)),
  birch: [0.5].map((t) => models.oakTreeFar(t)),
};
const rockModels = [0.6, 0.85, 1.05].map((s) => models.rockModel(s));
const houseModels = placements.houses.map((house) => models.houseModel(house));
const stallModels = placements.stalls.map((stall) => models.marketStall(stall.hue));
const lighthouseFaces = models.lighthouseModel();
const stonesFaces = models.stoneCircleModel();
const dockFaces = models.dockModel();
const lanternLitFaces = models.wayLanternModel(true);
const lanternDarkFaces = models.wayLanternModel(false);
const signpostFaces = models.signpostModel();
const fenceFaces = models.fenceRunModel(24);
const signposts = [
  { x: 196, z: 244, rot: 0.8 }, { x: -84, z: 44, rot: -1.2 },
  { x: 8, z: 466, rot: 2.4 }, { x: 318, z: 322, rot: -0.5 },
];
const fences = [
  { x: 372, z: 330, rot: 0.7 }, { x: 396, z: 356, rot: 0.7 },
  { x: 128, z: 330, rot: -0.4 }, { x: 104, z: 356, rot: -0.4 },
  { x: -196, z: 452, rot: 1.1 }, { x: 250, z: 176, rot: 0.2 },
];
const flowerColors = ['#e86a92', '#f2f0e4', '#a678d8', '#e8a13c', '#d84f4f'];

const playerPalette = {
  tunic: [58, 122, 128], trousers: [84, 72, 60], skin: [242, 204, 168], hat: 'cap',
};

applyShotScene(params.get('shot'), game);
if (game.shotMode) els.title.style.display = 'none';

function say(message, seconds = 6) {
  game.quest.message = message;
  game.quest.messageUntil = game.time + seconds;
}

function burst(x, y, z, count, color, speed = 5) {
  for (let i = 0; i < count; i++) {
    const angle = rng() * Math.PI * 2;
    const up = rng() * 0.9 + 0.25;
    game.particles.push({
      x, y, z,
      vx: Math.cos(angle) * speed * rng(), vy: up * speed, vz: Math.sin(angle) * speed * rng(),
      life: 0.9 + rng() * 0.9, age: 0, color, size: 0.55 + rng() * 0.8,
    });
  }
}

function nearestInteractable() {
  const { player, quest } = game;
  if (player.mode === 'cart') return { label: 'E — step down from the wind cart', action: 'exit-cart' };
  if (player.mode === 'boat') return { label: 'E — leave the boat', action: 'exit-boat' };
  const candidates = [];
  for (const villager of game.villagers) {
    const d = dist2d(player.x, player.z, villager.x, villager.z);
    if (d < 6.5) candidates.push({ d, label: `E — talk with ${villager.name}`, action: 'talk', villager });
  }
  for (const lantern of placements.lanterns) {
    if (lantern.lit) continue;
    const d = dist2d(player.x, player.z, lantern.x, lantern.z);
    if (d < 6) {
      candidates.push({
        d, action: 'lantern', lantern,
        label: lantern.quest ? 'E — light the way-lantern' : 'E — light this lantern',
      });
    }
  }
  const cart = game.vehicles.cart;
  const cartD = dist2d(player.x, player.z, cart.x, cart.z);
  if (cartD < 7) candidates.push({ d: cartD, label: 'E — take the wind cart', action: 'enter-cart' });
  const boat = game.vehicles.boat;
  const boatD = dist2d(player.x, player.z, boat.x, boat.z);
  if (boatD < 8) candidates.push({ d: boatD, label: 'E — take the rowing boat', action: 'enter-boat' });
  const lampD = dist2d(player.x, player.z, PLACES.lighthouse.x, PLACES.lighthouse.z);
  if (lampD < 11 && !game.lampLit) {
    candidates.push({ d: lampD, label: 'E — light the great lamp', action: 'lamp' });
  }
  const stoneD = dist2d(player.x, player.z, PLACES.stones.x, PLACES.stones.z);
  if (stoneD < 9) candidates.push({ d: stoneD, label: 'E — touch the ember stone', action: 'stones' });
  candidates.sort((a, b) => a.d - b.d);
  return candidates[0] ?? null;
}

function doInteract(target) {
  const { player, quest } = game;
  if (!target) return;
  audio.start();
  if (target.action === 'talk') {
    const villager = target.villager;
    if (villager.role === 'keeper' && quest.step === 0) {
      quest.step = 1;
      quest.startedAt = game.time;
      say(dialogueFor(villager, { ...quest, step: 0 }), 9);
      audio.chime();
    } else if (villager.role === 'miller' && quest.step === 2 && quest.carryingGrain) {
      quest.carryingGrain = false;
      quest.step = 3;
      if (game.dayT < 0.68) game.dayT = 0.68;
      say('Bram: “Grain! And before the wind turned, too.” The light is going — the great lamp next.', 9);
      audio.fanfare();
    } else {
      say(dialogueFor(villager, quest), 7);
    }
  } else if (target.action === 'lantern') {
    const lantern = target.lantern;
    lantern.lit = true;
    burst(lantern.x, lantern.h + 4, lantern.z, 22, 'warm', 3.4);
    audio.chime();
    if (lantern.quest && quest.step === 1) {
      quest.lanternsLit++;
      if (quest.lanternsLit >= 5) {
        quest.step = 2;
        quest.carryingGrain = true;
        say('All five way-lanterns burn. Wren’s grain sack is on your shoulder — Bram waits at Windmill Hill.', 9);
        audio.fanfare();
      } else {
        say(`Way-lantern lit — ${quest.lanternsLit} of five.`, 5);
      }
    } else {
      say('The lantern catches with a soft gold sigh.', 4);
    }
  } else if (target.action === 'enter-cart') {
    player.mode = 'cart';
    player.x = game.vehicles.cart.x;
    player.z = game.vehicles.cart.z;
    say('Wind cart: W to roll, A/D to steer, E to step down. Roads are fastest.', 6);
  } else if (target.action === 'exit-cart') {
    player.mode = 'foot';
    player.x += Math.cos(player.heading) * 3.4;
    player.z -= Math.sin(player.heading) * 3.4;
    game.vehicles.cart.speed = 0;
  } else if (target.action === 'enter-boat') {
    player.mode = 'boat';
    player.x = game.vehicles.boat.x;
    player.z = game.vehicles.boat.z;
    say('Rowing boat: W to row, A/D to turn. Mirror Lake is yours.', 6);
    audio.splash();
  } else if (target.action === 'exit-boat') {
    player.mode = 'foot';
    game.vehicles.boat.speed = 0;
    audio.splash();
  } else if (target.action === 'lamp') {
    game.lampLit = true;
    if (game.dayT < 0.752) game.dayT = 0.752;
    burst(PLACES.lighthouse.x, heightAt(PLACES.lighthouse.x, PLACES.lighthouse.z) + 30, PLACES.lighthouse.z, 60, 'warm', 8);
    audio.fanfare();
    if (quest.step === 3) {
      quest.step = 4;
      say('The great lamp turns over the lake. One last walk: the ember stone at the Stone Circle.', 9);
    } else {
      say('The great lamp is lit.', 6);
    }
  } else if (target.action === 'stones') {
    burst(PLACES.stones.x, heightAt(PLACES.stones.x, PLACES.stones.z) + 3, PLACES.stones.z, 90, 'warm', 9);
    audio.fanfare();
    if (quest.step === 4) {
      quest.step = 5;
      quest.finishedAt = game.time;
      const minutes = Math.max(1, Math.round((quest.finishedAt - quest.startedAt) / 60));
      els.completeStats.textContent =
        `The round is complete in ${minutes} minute${minutes === 1 ? '' : 's'}, with ${quest.motes} ember motes gathered. ` +
        'Every lantern in the vale is burning. The valley stays open — sail, drive, wander.';
      els.complete.style.display = '';
      const best = Number(localStorage.getItem('lantern-vale-motes') || 0);
      if (quest.motes > best) localStorage.setItem('lantern-vale-motes', String(quest.motes));
      say('The ember stone hums, and the whole vale glows back.', 9);
    } else {
      say('The ember stone is warm as a held hand. It hums, faintly.', 6);
    }
  }
}

function collectMotes() {
  const { player, quest } = game;
  for (const mote of placements.motes) {
    if (mote.taken) continue;
    if (dist2d(player.x, player.z, mote.x, mote.z) < 4.6 && Math.abs(player.y + 2 - mote.h) < 6) {
      mote.taken = true;
      quest.motes++;
      burst(mote.x, mote.h, mote.z, 16, 'warm', 3);
      audio.mote();
      say(`Ember mote gathered — ${quest.motes} of ${placements.motes.length}.`, 3.5);
    }
  }
}

function buildScene(camera, sun) {
  const { player } = game;
  const instances = [];
  const shadows = [];
  const sprites = [];
  const darkness = clamp(1 - sun.daylight, 0, 1);
  const near = (x, z, r) => dist2d(player.x, player.z, x, z) < r;

  for (const tree of placements.trees) {
    const treeDist = dist2d(player.x, player.z, tree.x, tree.z);
    if (treeDist > 820) continue;
    const variants = treeDist < 360 ? treeModels[tree.kind] : treeModelsFar[tree.kind];
    instances.push({
      faces: variants[Math.floor(tree.tint * variants.length) % variants.length],
      x: tree.x, y: tree.h - 0.3, z: tree.z, rot: tree.rot, scale: tree.scale,
    });
    if (treeDist < 300) shadows.push({ x: tree.x, y: tree.h, z: tree.z, r: 3.2 * tree.scale });
  }
  for (const rock of placements.rocks) {
    if (!near(rock.x, rock.z, 420)) continue;
    instances.push({
      faces: rockModels[Math.floor(rock.squash * 3) % 3],
      x: rock.x, y: rock.h, z: rock.z, rot: rock.rot, scale: rock.scale,
    });
  }
  placements.houses.forEach((house, i) => {
    instances.push({ faces: houseModels[i], x: house.x, y: house.h - 0.4, z: house.z, rot: house.rot, scale: 1 });
    shadows.push({ x: house.x, y: house.h, z: house.z, r: house.w * 0.72 });
    if (darkness > 0.25) {
      sprites.push({
        kind: 'glow', tone: 'warm', x: house.x, y: house.h + 3.2, z: house.z,
        r: 7, alpha: darkness * 0.4,
      });
    }
  });
  for (let i = 0; i < placements.stalls.length; i++) {
    const stall = placements.stalls[i];
    instances.push({ faces: stallModels[i], x: stall.x, y: stall.h, z: stall.z, rot: stall.rot, scale: 1 });
    shadows.push({ x: stall.x, y: stall.h, z: stall.z, r: 2.6 });
  }
  const lighthouseY = heightAt(PLACES.lighthouse.x, PLACES.lighthouse.z);
  instances.push({ faces: lighthouseFaces, x: PLACES.lighthouse.x, y: lighthouseY - 0.5, z: PLACES.lighthouse.z, rot: 0.7, scale: 1 });
  shadows.push({ x: PLACES.lighthouse.x, y: lighthouseY, z: PLACES.lighthouse.z, r: 6 });
  if (game.lampLit) {
    const lampY = lighthouseY + 30.5;
    sprites.push({ kind: 'glow', tone: 'warm', x: PLACES.lighthouse.x, y: lampY, z: PLACES.lighthouse.z, r: 26, alpha: 0.55 + darkness * 0.45 });
    const beamAngle = game.time * 0.45;
    for (const flip of [0, Math.PI]) {
      const a = beamAngle + flip;
      instances.push({
        faces: [models.face([
          [0, 0, 0],
          [Math.sin(a) * 210, -16, Math.cos(a) * 210],
          [Math.sin(a + 0.09) * 210, -4, Math.cos(a + 0.09) * 210],
        ], [255, 226, 160], { glow: true, alpha: 0.16 + darkness * 0.2 })],
        x: PLACES.lighthouse.x, y: lampY, z: PLACES.lighthouse.z, rot: 0, scale: 1,
      });
    }
  }
  const windmillY = heightAt(PLACES.windmill.x, PLACES.windmill.z);
  instances.push({
    faces: models.windmillModel(game.time * (0.5 + sun.dusk * 0.2)),
    x: PLACES.windmill.x, y: windmillY - 0.4, z: PLACES.windmill.z, rot: -0.65, scale: 1,
  });
  shadows.push({ x: PLACES.windmill.x, y: windmillY, z: PLACES.windmill.z, r: 6 });
  const stonesY = heightAt(PLACES.stones.x, PLACES.stones.z);
  instances.push({ faces: stonesFaces, x: PLACES.stones.x, y: stonesY - 0.3, z: PLACES.stones.z, rot: 0.4, scale: 1 });
  sprites.push({
    kind: 'glow', tone: 'warm', x: PLACES.stones.x, y: stonesY + 2.4, z: PLACES.stones.z,
    r: 9 + Math.sin(game.time * 2.2) * 1.4, alpha: 0.35 + darkness * 0.55,
  });
  instances.push({
    faces: dockFaces, x: PLACES.dock.x, y: WATER_LEVEL - 0.4, z: PLACES.dock.z, rot: 0.12, scale: 1,
  });
  for (const sign of signposts) {
    instances.push({ faces: signpostFaces, x: sign.x, y: heightAt(sign.x, sign.z), z: sign.z, rot: sign.rot, scale: 1 });
  }
  for (const fence of fences) {
    instances.push({ faces: fenceFaces, x: fence.x, y: heightAt(fence.x, fence.z), z: fence.z, rot: fence.rot, scale: 1 });
  }
  for (const lantern of placements.lanterns) {
    if (!near(lantern.x, lantern.z, 720)) continue;
    instances.push({
      faces: lantern.lit ? lanternLitFaces : lanternDarkFaces,
      x: lantern.x, y: lantern.h, z: lantern.z, rot: lantern.id, scale: 1,
    });
    if (lantern.lit) {
      sprites.push({
        kind: 'glow', tone: 'warm', x: lantern.x, y: lantern.h + 4, z: lantern.z,
        r: 6.5, alpha: 0.24 + darkness * 0.72,
      });
    } else if (lantern.quest && game.quest.step === 1) {
      sprites.push({
        kind: 'glow', tone: 'cool', x: lantern.x, y: lantern.h + 4.6, z: lantern.z,
        r: 4.4 + Math.sin(game.time * 3.4) * 0.9, alpha: 0.5,
      });
    }
  }
  for (const flower of placements.flowers) {
    if (!near(flower.x, flower.z, 135)) continue;
    sprites.push({
      kind: 'flower', x: flower.x, y: flower.h + 0.85 * flower.scale, z: flower.z,
      r: 0.34 * flower.scale, color: flowerColors[Math.floor(flower.hue * flowerColors.length) % flowerColors.length],
    });
  }
  for (const mote of placements.motes) {
    if (mote.taken || !near(mote.x, mote.z, 340)) continue;
    sprites.push({
      kind: 'mote', x: mote.x, y: mote.h + Math.sin(game.time * 1.8 + mote.phase) * 0.7, z: mote.z,
      r: 2.6, alpha: 0.55 + darkness * 0.45,
    });
  }
  for (const villager of game.villagers) {
    if (!near(villager.x, villager.z, 460)) continue;
    instances.push({
      faces: models.personModel(villager.palette, {
        walkPhase: villager.walkPhase ?? 0, stride: villager.stride ?? 0,
        bob: 0, carrying: false, lantern: !!villager.lantern && darkness > 0.2,
      }),
      x: villager.x, y: villager.y ?? heightAt(villager.x, villager.z), z: villager.z,
      rot: villager.heading, scale: 1,
    });
    shadows.push({ x: villager.x, y: villager.y ?? 0, z: villager.z, r: 1.1 });
  }
  // Vehicles, then the keeper themself.
  const cart = game.vehicles.cart;
  instances.push({
    faces: models.windCartModel(player.sail, player.wheelSpin),
    x: cart.x, y: heightAt(cart.x, cart.z) + 0.15, z: cart.z, rot: cart.heading, scale: 1,
  });
  shadows.push({ x: cart.x, y: heightAt(cart.x, cart.z), z: cart.z, r: 3 });
  const boat = game.vehicles.boat;
  instances.push({
    faces: models.rowBoatModel(player.oarPhase),
    x: boat.x, y: WATER_LEVEL + 0.1 + Math.sin(game.time * 1.6) * 0.1, z: boat.z, rot: boat.heading, scale: 1,
  });
  if (player.mode === 'foot') {
    instances.push({
      faces: models.personModel(playerPalette, {
        walkPhase: player.walkPhase, stride: player.stride, bob: player.bob,
        carrying: game.quest.carryingGrain, lantern: darkness > 0.25,
      }),
      x: player.x, y: player.y, z: player.z, rot: player.heading, scale: 1.04,
    });
    shadows.push({ x: player.x, y: Math.max(player.y, WATER_LEVEL), z: player.z, r: 1.15 });
    if (darkness > 0.25) {
      sprites.push({ kind: 'glow', tone: 'warm', x: player.x, y: player.y + 2.1, z: player.z, r: 6, alpha: darkness * 0.65 });
    }
  } else {
    const seatY = player.mode === 'cart' ? heightAt(cart.x, cart.z) + 1.55 : WATER_LEVEL + 0.75;
    instances.push({
      faces: models.personModel(playerPalette, {
        walkPhase: 0, stride: 0, bob: player.bob, carrying: false, lantern: false,
      }),
      x: player.x - Math.sin(player.heading) * (player.mode === 'cart' ? 1.45 : 0.4),
      y: seatY,
      z: player.z - Math.cos(player.heading) * (player.mode === 'cart' ? 1.45 : 0.4),
      rot: player.heading, scale: 1.04,
    });
  }
  // Objective beacon: a gold pillar you can steer by.
  const objective = objectiveFor(game.quest, placements);
  if (objective && near(objective.x, objective.z, 520)) {
    const oy = heightAt(objective.x, objective.z);
    sprites.push({
      kind: 'glow', tone: 'warm', x: objective.x, y: oy + 7 + Math.sin(game.time * 2.6) * 1.2, z: objective.z,
      r: 5.5, alpha: 0.75,
    });
    const markerScale = clamp(dist2d(player.x, player.z, objective.x, objective.z) / 70, 0.32, 1);
    instances.push({
      faces: [models.face([[0, 0, 0], [1.1, 2.2, 0], [0, 4.4, 0], [-1.1, 2.2, 0]], [255, 214, 92], { glow: true, alpha: 0.9 })],
      x: objective.x, y: oy + 5.4 + Math.sin(game.time * 2.6) * 0.8, z: objective.z,
      rot: game.time * 1.8, scale: markerScale,
    });
  }
  for (const bird of game.birds) {
    const a = bird.phase + game.time * bird.speed + bird.offset;
    sprites.push({
      kind: 'bird',
      x: bird.cx + Math.cos(a) * bird.radius,
      y: bird.height + Math.sin(game.time * 0.7 + bird.offset * 3) * 4,
      z: bird.cz + Math.sin(a) * bird.radius,
      phase: bird.offset * 7,
    });
  }
  for (const particle of game.particles) {
    sprites.push({
      kind: 'glow', tone: particle.color === 'cool' ? 'cool' : 'warm',
      x: particle.x, y: particle.y, z: particle.z,
      r: particle.size * 2.2, alpha: clamp(1 - particle.age / particle.life, 0, 1) * 0.85,
    });
  }
  return { camera, sun, grids, instances, shadows, sprites, time: game.time };
}

function updateParticles(dt) {
  for (const particle of game.particles) {
    particle.age += dt;
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.z += particle.vz * dt;
    particle.vy -= 3.4 * dt;
    particle.vx *= 1 - dt * 0.7;
    particle.vz *= 1 - dt * 0.7;
  }
  game.particles = game.particles.filter((p) => p.age < p.life);
  // Dust off the cart wheels and spray off the oars.
  const { player } = game;
  if (player.mode === 'cart' && Math.abs(game.vehicles.cart.speed) > 7 && rng() < 0.55) {
    game.particles.push({
      x: player.x - Math.sin(player.heading) * 2.4 + (rng() - 0.5) * 2,
      y: player.y + 0.6, z: player.z - Math.cos(player.heading) * 2.4 + (rng() - 0.5) * 2,
      vx: (rng() - 0.5) * 1.6, vy: 1 + rng() * 1.6, vz: (rng() - 0.5) * 1.6,
      life: 0.8 + rng() * 0.6, age: 0, color: 'warm', size: 0.8 + rng(),
    });
  }
  if ((player.mode === 'boat' && Math.abs(game.vehicles.boat.speed) > 3) || player.swimming) {
    if (rng() < 0.4) {
      game.particles.push({
        x: player.x + (rng() - 0.5) * 3, y: WATER_LEVEL + 0.4, z: player.z + (rng() - 0.5) * 3,
        vx: (rng() - 0.5) * 1.2, vy: 1.4 + rng(), vz: (rng() - 0.5) * 1.2,
        life: 0.55, age: 0, color: 'cool', size: 0.55,
      });
    }
  }
}

let lastStamp = performance.now();
function frame(stamp) {
  requestAnimationFrame(frame);
  const dt = clamp((stamp - lastStamp) / 1000, 0.001, 0.05);
  lastStamp = stamp;
  game.time += dt;

  if (!game.started) {
    // Title backdrop: a slow orbit over the village at golden hour.
    const a = game.time * 0.05 + 2.4;
    const camera = {
      x: PLACES.village.x + Math.sin(a) * 120,
      y: heightAt(PLACES.village.x, PLACES.village.z) + 42,
      z: PLACES.village.z + Math.cos(a) * 120,
      yaw: a + Math.PI, pitch: 0.3,
    };
    updateVillagers(game.villagers, game.player, game.time, dt);
    renderer.draw(buildScene(camera, sunForTime(game.dayT, camera)));
    input.endFrame();
    return;
  }

  if (input.justPressed('m')) {
    game.mapOpen = !game.mapOpen;
    els.mapWrap.style.display = game.mapOpen ? '' : 'none';
  }
  if (input.justPressed('h')) {
    game.helpOpen = !game.helpOpen;
    els.help.style.display = game.helpOpen ? '' : 'none';
  }
  if (input.justPressed('escape')) {
    game.mapOpen = false;
    game.helpOpen = false;
    els.mapWrap.style.display = 'none';
    els.help.style.display = 'none';
    els.complete.style.display = 'none';
  }

  if (!game.mapOpen && !game.helpOpen) {
    updatePlayer(game.player, game.vehicles, input, dt, game.time);
    updateVillagers(game.villagers, game.player, game.time, dt);
    collectMotes();
    const target = nearestInteractable();
    if (input.justPressed('e')) doInteract(target);
    game.currentPrompt = target?.label ?? null;
    // Footsteps land with the stride.
    if (game.player.mode === 'foot' && game.player.speed > 1.2) {
      game.stepAcc += dt * game.player.speed;
      if (game.stepAcc > 3.1) {
        game.stepAcc = 0;
        if (game.player.swimming) audio.splash();
        else audio.footstep(game.player.speed > 8);
      }
    }
  }

  if (!game.shotMode) game.dayT = (game.dayT + dt / 480) % 1;
  updateParticles(dt);
  const camera = cameraFor(game.player, game.time);
  const sun = sunForTime(game.dayT, camera);
  renderer.draw(buildScene(camera, sun));
  audio.update(game.time, sun.daylight, game.player.speed, game.player.mode);
  hud.update({
    player: game.player,
    objective: objectiveFor(game.quest, placements),
    placements,
    quest: game.quest,
    step: QUEST_STEPS[game.quest.step],
    time: game.time,
    dayT: game.dayT,
    prompt: game.currentPrompt,
    message: game.time < game.quest.messageUntil ? game.quest.message : '',
    mapOpen: game.mapOpen,
  });
  input.endFrame();
}
requestAnimationFrame(frame);

function begin() {
  if (game.started) return;
  game.started = true;
  els.title.style.display = 'none';
  audio.start();
  say('Ember Village, market morning. Keeper Wren waits by the plaza lantern.', 7);
}
document.getElementById('begin-button').addEventListener('click', begin);
window.addEventListener('keydown', (event) => {
  if (!game.started && (event.key === 'Enter' || event.key === ' ')) begin();
});
document.getElementById('sound-button').addEventListener('click', (event) => {
  audio.start();
  const muted = audio.toggleMute();
  event.currentTarget.textContent = muted ? 'Sound off' : 'Sound on';
});
document.getElementById('map-button').addEventListener('click', () => {
  game.mapOpen = !game.mapOpen;
  els.mapWrap.style.display = game.mapOpen ? '' : 'none';
});
document.getElementById('complete-close').addEventListener('click', () => {
  els.complete.style.display = 'none';
});
