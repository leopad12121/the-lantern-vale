// The keeper's apprentice, on foot, in the wind cart and in the rowing
// boat. Movement has weight: acceleration, slope resistance, stamina for
// running, a sail that loves a road and a boat that only loves water.

import { clamp, lerp, smoothstep } from './random.js';
import { heightAt, nearestRoad, WATER_LEVEL, WORLD_HALF } from './world.js';

export function createPlayer() {
  return {
    x: 190, z: 286, y: 0, heading: Math.PI, speed: 0,
    mode: 'foot', // foot | cart | boat
    stamina: 1, walkPhase: 0, stride: 0, bob: 0,
    camYaw: Math.PI, camPitch: 0.16, camDist: 13,
    wheelSpin: 0, oarPhase: 0, sail: 0, splash: 0,
  };
}

export function createVehicles() {
  return {
    cart: { x: 204, z: 272, heading: -0.6, speed: 0 },
    boat: { x: -112, z: 34, heading: -Math.PI / 2, speed: 0 },
  };
}

function groundSpeedFactor(x, z) {
  const road = nearestRoad(x, z);
  return road.distance < 6 ? 1 : 0.82;
}

export function updatePlayer(player, vehicles, input, dt, time) {
  const look = input.takeLook();
  player.camYaw -= look.dx * 0.0042;
  player.camPitch = clamp(player.camPitch - look.dy * 0.0032, -0.12, 0.85);
  player.camDist = clamp(player.camDist + look.wheel * 2.2, 7, 30);

  if (player.mode === 'foot') updateOnFoot(player, input, dt);
  else if (player.mode === 'cart') updateCart(player, vehicles.cart, input, dt);
  else updateBoat(player, vehicles.boat, input, dt, time);

  const ground = heightAt(player.x, player.z);
  const inWater = ground < WATER_LEVEL - 0.4;
  if (player.mode === 'boat') player.y = WATER_LEVEL + 0.25 + Math.sin(time * 1.6) * 0.12;
  else if (inWater && player.mode === 'foot') player.y = WATER_LEVEL - 0.55;
  else player.y = ground;
  player.swimming = inWater && player.mode === 'foot';
}

function updateOnFoot(player, input, dt) {
  const forward = (input.down('w', 'arrowup') ? 1 : 0) - (input.down('s', 'arrowdown') ? 1 : 0);
  const strafe = (input.down('d', 'arrowright') ? 1 : 0) - (input.down('a', 'arrowleft') ? 1 : 0);
  const running = input.down('shift') && player.stamina > 0.02 && forward > 0;
  const ground = heightAt(player.x, player.z);
  const swimming = ground < WATER_LEVEL - 0.4;
  const topSpeed = swimming ? 3.4 : running ? 11.5 : 6.4;
  if (running) player.stamina = clamp(player.stamina - dt * 0.16, 0, 1);
  else player.stamina = clamp(player.stamina + dt * 0.11, 0, 1);

  if (forward !== 0 || strafe !== 0) {
    const moveYaw = player.camYaw + Math.atan2(strafe, forward);
    player.heading = turnToward(player.heading, moveYaw, dt * 9);
    player.speed = lerp(player.speed, topSpeed * groundSpeedFactor(player.x, player.z), 1 - Math.exp(-dt * 5));
  } else {
    player.speed = lerp(player.speed, 0, 1 - Math.exp(-dt * 7));
  }
  moveAlongHeading(player, dt, true);
  player.stride = clamp(player.speed / 7, 0, 1.5);
  player.walkPhase += dt * (2.2 + player.speed * 1.15);
  player.bob = swimming ? Math.sin(player.walkPhase * 0.7) * 0.16 : 0;
}

function updateCart(player, cart, input, dt) {
  const throttle = (input.down('w', 'arrowup') ? 1 : 0) - (input.down('s', 'arrowdown') ? 1 : 0);
  const steer = (input.down('a', 'arrowleft') ? 1 : 0) - (input.down('d', 'arrowright') ? 1 : 0);
  const onRoad = nearestRoad(cart.x, cart.z).distance < 7;
  const topSpeed = onRoad ? 21 : 12.5;
  const ahead = heightAt(cart.x + Math.sin(cart.heading) * 6, cart.z + Math.cos(cart.heading) * 6);
  const slopePush = clamp((heightAt(cart.x, cart.z) - ahead) * 0.55, -4.5, 4.5);
  if (throttle > 0) cart.speed = lerp(cart.speed, topSpeed + slopePush, 1 - Math.exp(-dt * 0.55));
  else if (throttle < 0) cart.speed = lerp(cart.speed, -4, 1 - Math.exp(-dt * 1.6));
  else cart.speed = lerp(cart.speed, slopePush * 0.4, 1 - Math.exp(-dt * 0.35));
  cart.heading += steer * dt * clamp(Math.abs(cart.speed) / 9, 0, 1.15) * Math.sign(cart.speed || 1);
  cart.x += Math.sin(cart.heading) * cart.speed * dt;
  cart.z += Math.cos(cart.heading) * cart.speed * dt;
  keepInWorld(cart);
  player.x = cart.x;
  player.z = cart.z;
  player.heading = cart.heading;
  player.speed = Math.abs(cart.speed);
  player.wheelSpin += (cart.speed * dt) / 1.05;
  player.sail = lerp(player.sail, clamp(Math.abs(cart.speed) / 18, 0, 1), dt * 2);
  player.stride = 0;
}

function updateBoat(player, boat, input, dt, time) {
  const throttle = (input.down('w', 'arrowup') ? 1 : 0) - (input.down('s', 'arrowdown') ? 1 : 0);
  const steer = (input.down('a', 'arrowleft') ? 1 : 0) - (input.down('d', 'arrowright') ? 1 : 0);
  if (throttle > 0) boat.speed = lerp(boat.speed, 9.5, 1 - Math.exp(-dt * 0.7));
  else if (throttle < 0) boat.speed = lerp(boat.speed, -3, 1 - Math.exp(-dt * 1.2));
  else boat.speed = lerp(boat.speed, 0, 1 - Math.exp(-dt * 0.45));
  boat.heading += steer * dt * 0.75 * clamp(Math.abs(boat.speed) / 5 + 0.25, 0, 1.1);
  const nextX = boat.x + Math.sin(boat.heading) * boat.speed * dt;
  const nextZ = boat.z + Math.cos(boat.heading) * boat.speed * dt;
  if (heightAt(nextX, nextZ) < WATER_LEVEL - 0.7) {
    boat.x = nextX;
    boat.z = nextZ;
  } else {
    boat.speed *= 0.4; // the hull finds the shore
  }
  player.x = boat.x;
  player.z = boat.z;
  player.heading = boat.heading;
  player.speed = Math.abs(boat.speed);
  player.oarPhase += dt * (1 + Math.abs(boat.speed) * 0.55);
  player.stride = 0;
  player.bob = Math.sin(time * 1.6) * 0.05;
}

function moveAlongHeading(player, dt, climbLimit) {
  const nextX = player.x + Math.sin(player.heading) * player.speed * dt;
  const nextZ = player.z + Math.cos(player.heading) * player.speed * dt;
  const rise = heightAt(nextX, nextZ) - heightAt(player.x, player.z);
  const step = Math.max(0.001, player.speed * dt);
  if (!climbLimit || rise / step < 1.5) {
    player.x = nextX;
    player.z = nextZ;
  } else {
    player.speed *= 0.55; // too steep: scramble, don't teleport
  }
  keepInWorld(player);
}

function keepInWorld(body) {
  body.x = clamp(body.x, -WORLD_HALF + 24, WORLD_HALF - 24);
  body.z = clamp(body.z, -WORLD_HALF + 24, WORLD_HALF - 24);
}

export function turnToward(current, target, maxStep) {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + clamp(diff, -maxStep, maxStep);
}

// The follow camera: behind and above, easing so the distance stays framed.
export function cameraFor(player, time) {
  const dist = player.mode === 'foot' ? player.camDist : player.camDist * 1.35;
  const pitch = player.camPitch;
  const back = Math.cos(pitch) * dist;
  const x = player.x - Math.sin(player.camYaw) * back;
  const z = player.z - Math.cos(player.camYaw) * back;
  let y = player.y + 2.6 + Math.sin(pitch) * dist;
  const floor = heightAt(x, z) + 1.7;
  if (y < floor) y = floor;
  // camPitch lifts the camera; the view tilts down a little less, so the
  // keeper sits in the lower third and the horizon stays in frame.
  return { x, y, z, yaw: player.camYaw, pitch: -pitch * 0.58 + Math.sin(time * 0.4) * 0.002 };
}

export function slopeResistance(x, z, heading) {
  const ahead = heightAt(x + Math.sin(heading) * 5, z + Math.cos(heading) * 5);
  return smoothstep(0, 6, ahead - heightAt(x, z));
}
