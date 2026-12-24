// The keeper's round: a short quest chain that walks you around the whole
// vale — village, lantern road, windmill, lighthouse, stone circle — and
// the villagers who live along the way.

import { PLACES, heightAt } from './world.js';
import { dist2d } from './random.js';
import { turnToward } from './player.js';

export const QUEST_STEPS = [
  {
    id: 'keeper',
    title: 'The Keeper’s Round',
    text: 'Speak with Keeper Wren in Ember Village',
  },
  {
    id: 'lanterns',
    title: 'The Keeper’s Round',
    text: 'Light the five way-lanterns along the roads',
  },
  {
    id: 'grain',
    title: 'Grain for the Miller',
    text: 'Carry the grain sack to Bram at Windmill Hill — the wind cart is fastest',
  },
  {
    id: 'lighthouse',
    title: 'The Great Lamp',
    text: 'Climb to the lighthouse and light the great lamp before dark',
  },
  {
    id: 'stones',
    title: 'Ring In the Night',
    text: 'Touch the ember stone at the Stone Circle',
  },
  {
    id: 'free',
    title: 'The Vale Is Yours',
    text: 'Free roam: gather ember motes, sail the lake, watch the sun go down',
  },
];

export function createQuestState() {
  return {
    step: 0,
    lanternsLit: 0,
    carryingGrain: false,
    motes: 0,
    startedAt: 0,
    finishedAt: 0,
    message: '',
    messageUntil: 0,
  };
}

export function objectiveFor(state, placements) {
  const step = QUEST_STEPS[state.step];
  switch (step.id) {
    case 'keeper':
      return { x: PLACES.village.x, z: PLACES.village.z, label: 'Keeper Wren' };
    case 'lanterns': {
      const next = placements.lanterns.find((l) => l.quest && !l.lit);
      return next ? { x: next.x, z: next.z, label: 'Way-lantern' } : null;
    }
    case 'grain':
      return { x: PLACES.windmill.x - 30, z: PLACES.windmill.z + 22, label: 'Miller Bram' };
    case 'lighthouse':
      return { x: PLACES.lighthouse.x, z: PLACES.lighthouse.z, label: 'The Great Lamp' };
    case 'stones':
      return { x: PLACES.stones.x, z: PLACES.stones.z, label: 'Ember Stone' };
    default:
      return null;
  }
}

const VILLAGER_PALETTES = [
  { tunic: [176, 92, 72], trousers: [92, 78, 66], skin: [238, 196, 160], hat: 'scarf' },
  { tunic: [92, 128, 150], trousers: [76, 70, 62], skin: [214, 164, 124], hat: 'cap' },
  { tunic: [128, 156, 92], trousers: [88, 76, 60], skin: [244, 206, 172], hat: 'hair', hair: [70, 48, 32] },
  { tunic: [196, 156, 84], trousers: [96, 82, 70], skin: [226, 178, 140], hat: 'cap' },
  { tunic: [146, 104, 160], trousers: [80, 72, 84], skin: [238, 196, 160], hat: 'scarf' },
];

export function createVillagers() {
  const villagers = [
    {
      name: 'Keeper Wren', role: 'keeper',
      x: PLACES.village.x + 4, z: PLACES.village.z - 6, heading: 2.6,
      palette: { tunic: [62, 96, 110], trousers: [70, 64, 58], skin: [240, 200, 166], hat: 'cap' },
      home: [PLACES.village.x + 4, PLACES.village.z - 6], wander: 7, phase: 0, lantern: true,
    },
    {
      name: 'Miller Bram', role: 'miller',
      x: PLACES.windmill.x - 30, z: PLACES.windmill.z + 22, heading: -0.8,
      palette: { tunic: [188, 150, 96], trousers: [96, 82, 66], skin: [232, 186, 148], hat: 'hair', hair: [120, 96, 70] },
      home: [PLACES.windmill.x - 30, PLACES.windmill.z + 22], wander: 9, phase: 2,
    },
    {
      name: 'Fisher Lio', role: 'fisher',
      x: PLACES.dock.x + 16, z: PLACES.dock.z + 8, heading: -1.7,
      palette: { tunic: [84, 124, 140], trousers: [72, 78, 80], skin: [220, 172, 132], hat: 'cap' },
      home: [PLACES.dock.x + 16, PLACES.dock.z + 8], wander: 8, phase: 4,
    },
  ];
  for (let i = 0; i < 6; i++) {
    const angle = i * 1.05 + 0.4;
    const x = PLACES.village.x + Math.cos(angle) * 38;
    const z = PLACES.village.z + Math.sin(angle) * 38;
    villagers.push({
      name: ['Moss', 'Tilda', 'Fen', 'Alba', 'Rook', 'Sella'][i], role: 'villager',
      x, z, heading: angle, palette: VILLAGER_PALETTES[i % VILLAGER_PALETTES.length],
      home: [x, z], wander: 26, phase: i * 1.7, plazaLoop: true,
    });
  }
  return villagers;
}

export function updateVillagers(villagers, player, time, dt) {
  for (const villager of villagers) {
    const nearPlayer = dist2d(villager.x, villager.z, player.x, player.z) < 9;
    if (nearPlayer) {
      villager.heading = turnToward(
        villager.heading,
        Math.atan2(player.x - villager.x, player.z - villager.z),
        dt * 3.2,
      );
      villager.stride = 0;
    } else if (villager.plazaLoop) {
      const angle = time * 0.045 + villager.phase;
      const tx = PLACES.village.x + Math.cos(angle) * 38;
      const tz = PLACES.village.z + Math.sin(angle) * 38;
      walkToward(villager, tx, tz, 2.1, dt);
    } else {
      const tx = villager.home[0] + Math.sin(time * 0.11 + villager.phase) * villager.wander;
      const tz = villager.home[1] + Math.cos(time * 0.09 + villager.phase * 1.3) * villager.wander;
      walkToward(villager, tx, tz, 1.5, dt);
    }
    villager.y = heightAt(villager.x, villager.z);
    villager.walkPhase = (villager.walkPhase ?? 0) + dt * (2 + (villager.stride ?? 0) * 5);
  }
}

function walkToward(villager, tx, tz, speed, dt) {
  const d = dist2d(villager.x, villager.z, tx, tz);
  if (d < 1.2) {
    villager.stride = 0;
    return;
  }
  villager.heading = turnToward(villager.heading, Math.atan2(tx - villager.x, tz - villager.z), dt * 2.6);
  villager.x += Math.sin(villager.heading) * speed * dt;
  villager.z += Math.cos(villager.heading) * speed * dt;
  villager.stride = speed / 6;
}

export function dialogueFor(villager, state) {
  if (villager.role === 'keeper') {
    if (state.step === 0) {
      return 'Wren: “There you are. Five way-lanterns on the roads have gone cold. Light them before dusk, and mind the lake road — it’s prettiest at this hour.”';
    }
    if (state.step === 1) return `Wren: “${state.lanternsLit} of five lit. The gold marker on your map knows the way.”`;
    if (state.step === 2) return 'Wren: “Bram’s grain is by the cart. The wind will do half the work if you let it.”';
    return 'Wren: “The vale glows again. You’ve a keeper’s eye, apprentice.”';
  }
  if (villager.role === 'miller') {
    if (state.step === 2) return 'Bram: “Grain! And before the wind turned, too. You’re a wonder.”';
    return 'Bram: “She turns sweetest when the lake breeze comes over the hill.”';
  }
  if (villager.role === 'fisher') {
    return 'Lio: “Boat’s yours if you want the far shore. Oars bite best slow and steady.”';
  }
  const lines = [
    `${villager.name}: “Best bread in the vale, and I’ll fight the windmill about it.”`,
    `${villager.name}: “Seen the stone circle at dusk? The ember stone hums.”`,
    `${villager.name}: “Motes gather where the view is best. Follow the gold sparks.”`,
    `${villager.name}: “Cart road to the lighthouse is my favourite walk in the world.”`,
  ];
  return lines[Math.abs(Math.floor(villager.phase * 3)) % lines.length];
}
