// Screenshot staging: ?shot=cover|village|cart|dusk places the keeper, the
// camera, the hour and the quest exactly, so the four pictures in
// screenshots/ are honest renders of the game at its best.

export const SHOT_SCENES = {
  cover: {
    // On the lighthouse road above Mirror Lake: keeper and wind cart in
    // front, the lake below, Ember Village and Snowpeak beyond.
    player: { x: -490, z: -238, heading: 1.0, mode: 'foot' },
    cart: { x: -481, z: -230, heading: 1.0 },
    camYaw: 1.0, camPitch: 0.3, camDist: 17,
    dayT: 0.345, step: 1, lanternsLit: 2, carrying: false, motes: 7,
    message: 'Two way-lanterns lit — three to go before dusk.',
  },
  village: {
    // Market morning in the plaza, grain sack on your shoulder.
    player: { x: 186, z: 272, heading: Math.PI, mode: 'foot' },
    cart: { x: 204, z: 272, heading: -0.6 },
    camYaw: Math.PI, camPitch: 0.17, camDist: 14,
    dayT: 0.42, step: 2, lanternsLit: 5, carrying: true, motes: 11,
    message: 'Bram’s grain, ready for the windmill road.',
  },
  cart: {
    // Full sail on the north-shore road, lighthouse ahead, lake alongside.
    player: { x: -382, z: -242, heading: -1.68, mode: 'cart' },
    cart: { x: -382, z: -242, heading: -1.68, speed: 19 },
    camYaw: -1.68, camPitch: 0.2, camDist: 15,
    dayT: 0.585, step: 3, lanternsLit: 5, carrying: false, motes: 16,
    message: 'The lake breeze fills the sail — the great lamp waits.',
  },
  dusk: {
    // The great lamp lit, every way-lantern glowing down the valley.
    player: { x: -545, z: -255, heading: -2.36, mode: 'foot' },
    cart: { x: -532, z: -242, heading: -2.36 },
    camYaw: -2.36, camPitch: 0.24, camDist: 17,
    dayT: 0.742, step: 4, lanternsLit: 5, carrying: false, motes: 21,
    message: 'The great lamp is lit. One last walk: the Stone Circle.',
    lampLit: true, allLanterns: true,
  },
};

export function applyShotScene(name, game) {
  const scene = SHOT_SCENES[name];
  if (!scene) return false;
  const { player, vehicles, quest, placements } = game;
  Object.assign(player, scene.player);
  player.speed = scene.player.mode === 'cart' ? 19 : 0;
  player.camYaw = scene.camYaw;
  player.camPitch = scene.camPitch;
  player.camDist = scene.camDist;
  player.sail = scene.player.mode === 'cart' ? 1 : 0.25;
  Object.assign(vehicles.cart, scene.cart);
  quest.step = scene.step;
  quest.lanternsLit = scene.lanternsLit;
  quest.carryingGrain = scene.carrying;
  quest.motes = scene.motes;
  quest.message = scene.message;
  quest.messageUntil = Infinity;
  game.dayT = scene.dayT;
  game.lampLit = !!scene.lampLit;
  let lit = 0;
  for (const lantern of placements.lanterns) {
    lantern.lit = scene.allLanterns || (lantern.quest && lit < scene.lanternsLit);
    if (lantern.quest && lantern.lit) lit++;
  }
  game.started = true;
  game.shotMode = true;
  return true;
}
