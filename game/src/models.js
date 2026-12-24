// Low-poly model builders. Every model is a list of flat-shaded faces in
// local space; the renderer places them in the world. One clear shape per
// function, named for what it builds, so the valley reads at a glance.

import { mixColor, shadeColor } from './random.js';

export function face(pts, color, opts = {}) {
  return { pts, color, glow: !!opts.glow, alpha: opts.alpha ?? 1, flat: !!opts.flat };
}

export function box(cx, cy, cz, w, h, d, color) {
  const x0 = cx - w / 2, x1 = cx + w / 2;
  const y0 = cy - h / 2, y1 = cy + h / 2;
  const z0 = cz - d / 2, z1 = cz + d / 2;
  const top = shadeColor(color, 1.12);
  const side = color;
  const dark = shadeColor(color, 0.78);
  return [
    face([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], top),
    face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], side),
    face([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], dark),
    face([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], shadeColor(color, 0.9)),
    face([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], shadeColor(color, 0.86)),
  ];
}

// A pitched roof: ridge along z, eaves overhanging the walls.
export function pitchedRoof(cx, cy, cz, w, h, d, color) {
  const x0 = cx - w / 2, x1 = cx + w / 2;
  const z0 = cz - d / 2, z1 = cz + d / 2;
  const ridge = cy + h;
  const lit = shadeColor(color, 1.08);
  const dark = shadeColor(color, 0.8);
  return [
    face([[x0, cy, z0], [cx, ridge, z0], [cx, ridge, z1], [x0, cy, z1]], lit),
    face([[cx, ridge, z0], [x1, cy, z0], [x1, cy, z1], [cx, ridge, z1]], dark),
    face([[x0, cy, z1], [x1, cy, z1], [cx, ridge, z1]], shadeColor(color, 0.92)),
    face([[x1, cy, z0], [x0, cy, z0], [cx, ridge, z0]], shadeColor(color, 0.85)),
  ];
}

export function cone(cx, cy, cz, radius, h, color, sides = 7) {
  const faces = [];
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2;
    const a1 = ((i + 1) / sides) * Math.PI * 2;
    const shade = 0.82 + 0.3 * Math.abs(Math.sin(a0 + 0.6));
    faces.push(face([
      [cx + Math.cos(a0) * radius, cy, cz + Math.sin(a0) * radius],
      [cx + Math.cos(a1) * radius, cy, cz + Math.sin(a1) * radius],
      [cx, cy + h, cz],
    ], shadeColor(color, shade)));
  }
  return faces;
}

export function cylinder(cx, cy, cz, rBottom, rTop, h, color, sides = 10, capColor = null) {
  const faces = [];
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2;
    const a1 = ((i + 1) / sides) * Math.PI * 2;
    const shade = 0.8 + 0.32 * Math.abs(Math.sin(a0 + 0.6));
    faces.push(face([
      [cx + Math.cos(a0) * rBottom, cy, cz + Math.sin(a0) * rBottom],
      [cx + Math.cos(a1) * rBottom, cy, cz + Math.sin(a1) * rBottom],
      [cx + Math.cos(a1) * rTop, cy + h, cz + Math.sin(a1) * rTop],
      [cx + Math.cos(a0) * rTop, cy + h, cz + Math.sin(a0) * rTop],
    ], shadeColor(color, shade)));
  }
  if (capColor) {
    const rim = [];
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      rim.push([cx + Math.cos(a) * rTop, cy + h, cz + Math.sin(a) * rTop]);
    }
    faces.push(face(rim, capColor));
  }
  return faces;
}

export function blob(cx, cy, cz, radius, color, squash = 0.8) {
  // A squashed octahedron: rocks, bushes and tree canopies in one shape.
  const top = [cx, cy + radius * squash, cz];
  const bottom = [cx, cy - radius * squash * 0.7, cz];
  const ring = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    ring.push([cx + Math.cos(a) * radius, cy, cz + Math.sin(a) * radius]);
  }
  const faces = [];
  for (let i = 0; i < 6; i++) {
    const shade = 0.8 + 0.34 * Math.abs(Math.sin(i * 1.1 + 0.5));
    faces.push(face([ring[i], ring[(i + 1) % 6], top], shadeColor(color, shade)));
    faces.push(face([ring[(i + 1) % 6], ring[i], bottom], shadeColor(color, shade * 0.72)));
  }
  return faces;
}

const TRUNK = [104, 76, 52];

export function pineTree(tint) {
  const green = mixColor([44, 96, 58], [66, 128, 70], tint);
  return [
    ...cylinder(0, 0, 0, 0.32, 0.22, 2.4, TRUNK, 6),
    ...cone(0, 1.8, 0, 2.5, 4.6, green, 7),
    ...cone(0, 4.2, 0, 1.8, 3.8, shadeColor(green, 1.1), 7),
    ...cone(0, 6.4, 0, 1.1, 3.0, shadeColor(green, 1.2), 7),
  ];
}

export function oakTree(tint) {
  const green = mixColor([86, 150, 66], [128, 176, 78], tint);
  return [
    ...cylinder(0, 0, 0, 0.42, 0.3, 3.0, TRUNK, 6),
    ...blob(0, 5.2, 0, 2.9, green, 0.86),
    ...blob(1.7, 4.1, 0.8, 1.8, shadeColor(green, 1.08), 0.85),
    ...blob(-1.6, 4.4, -0.7, 1.6, shadeColor(green, 0.94), 0.85),
  ];
}

export function birchTree(tint) {
  const green = mixColor([140, 190, 96], [176, 208, 116], tint);
  return [
    ...cylinder(0, 0, 0, 0.24, 0.16, 4.2, [232, 228, 218], 6),
    ...blob(0, 6.0, 0, 2.1, green, 1.05),
    ...blob(1.1, 5.0, -0.6, 1.3, shadeColor(green, 1.06), 1.0),
  ];
}

// Far-away trees: two shapes each, so the pinewood still reads as a forest
// on the horizon without costing a near tree's faces.
export function pineTreeFar(tint) {
  const green = mixColor([44, 96, 58], [66, 128, 70], tint);
  return [
    ...cone(0, 1.2, 0, 2.6, 6.4, green, 6),
    ...cone(0, 5.4, 0, 1.5, 4.2, shadeColor(green, 1.14), 6),
  ];
}

export function oakTreeFar(tint) {
  const green = mixColor([86, 150, 66], [128, 176, 78], tint);
  return [
    ...cylinder(0, 0, 0, 0.4, 0.3, 3.0, TRUNK, 5),
    ...blob(0, 5.4, 0, 3.1, green, 0.88),
  ];
}

export function rockModel(squash) {
  return blob(0, 0.4, 0, 1.3, [132, 128, 122], squash);
}

// A village house: plaster walls, timber beams, pitched roof, glowing
// windows and a door, all facing local +z.
export function houseModel(house) {
  const { w, d, tall, wall, roof } = house;
  const faces = [];
  faces.push(...box(0, tall / 2, 0, w, tall, d, wall));
  faces.push(...pitchedRoof(0, tall, 0, w + 1.6, tall * 0.52, d + 1.6, roof));
  const beam = [96, 70, 50];
  for (const bx of [-w / 2 + 0.3, 0, w / 2 - 0.3]) {
    faces.push(...box(bx, tall / 2, d / 2 + 0.06, 0.42, tall, 0.14, beam));
  }
  faces.push(...box(0, tall - 0.4, d / 2 + 0.06, w, 0.42, 0.14, beam));
  faces.push(...box(0, 1.5, d / 2 + 0.1, 1.5, 3.0, 0.2, [110, 76, 48])); // door
  const windowGlow = [255, 196, 96];
  for (const wx of [-w / 4 - 0.6, w / 4 + 0.6]) {
    faces.push(face([
      [wx - 0.65, 2.5, d / 2 + 0.12], [wx + 0.65, 2.5, d / 2 + 0.12],
      [wx + 0.65, 3.9, d / 2 + 0.12], [wx - 0.65, 3.9, d / 2 + 0.12],
    ], windowGlow, { glow: true }));
    faces.push(...box(wx, 2.32, d / 2 + 0.3, 1.7, 0.18, 0.5, [150, 84, 66])); // flower box
  }
  faces.push(...box(w / 4, tall + tall * 0.34, -d / 6, 0.9, 2.2, 0.9, [150, 140, 132])); // chimney
  return faces;
}

export function marketStall(hue) {
  const canopy = mixColor([196, 84, 72], [72, 128, 168], hue);
  const faces = [];
  faces.push(...box(0, 0.75, 0, 3.6, 1.5, 2.0, [140, 104, 70]));
  for (const [px, pz] of [[-1.7, -0.9], [1.7, -0.9], [-1.7, 0.9], [1.7, 0.9]]) {
    faces.push(...cylinder(px, 0, pz, 0.09, 0.09, 3.1, TRUNK, 5));
  }
  for (let i = 0; i < 5; i++) {
    const x0 = -2.1 + i * 0.84;
    const stripe = i % 2 === 0 ? canopy : [244, 238, 224];
    faces.push(face([[x0, 3.35, -1.35], [x0 + 0.84, 3.35, -1.35], [x0 + 0.84, 2.95, 1.35], [x0, 2.95, 1.35]], stripe));
  }
  const goods = [[222, 120, 60], [150, 190, 80], [200, 70, 80]];
  for (let i = 0; i < 3; i++) {
    faces.push(...blob(-1.1 + i * 1.1, 1.75, 0.2, 0.5, goods[i], 0.7));
  }
  return faces;
}

// The lighthouse: banded tower, gallery, lamp room and a keeper's beacon.
export function lighthouseModel() {
  const faces = [];
  const bands = [[244, 240, 232], [198, 74, 62], [244, 240, 232], [198, 74, 62], [244, 240, 232]];
  let y = 0;
  let r = 4.6;
  for (const band of bands) {
    faces.push(...cylinder(0, y, 0, r, r - 0.42, 5.4, band, 12));
    y += 5.4;
    r -= 0.42;
  }
  faces.push(...cylinder(0, y, 0, r + 0.9, r + 0.9, 0.7, [70, 74, 84], 12, [70, 74, 84]));
  faces.push(...cylinder(0, y + 0.7, 0, 1.9, 1.9, 3.0, [255, 214, 120], 8));
  faces.push(...cone(0, y + 3.7, 0, 2.7, 2.6, [58, 62, 76], 8));
  faces.push(...box(0, 2.0, 4.35, 1.7, 4.0, 0.4, [90, 64, 44]));
  return faces;
}

export function windmillModel(bladeAngle) {
  const faces = [];
  faces.push(...cylinder(0, 0, 0, 4.4, 3.1, 13, [238, 228, 204], 10));
  faces.push(...cone(0, 13, 0, 4.1, 4.2, [146, 96, 64], 10));
  faces.push(...box(0, 2.0, 4.1, 1.8, 4.0, 0.4, [104, 74, 50]));
  faces.push(face([[-0.8, 8.2, 3.62], [0.8, 8.2, 3.62], [0.8, 9.8, 3.62], [-0.8, 9.8, 3.62]], [255, 200, 104], { glow: true }));
  // Four lattice sails turning on the hub, facing local +z.
  const hubY = 14.6;
  const hubZ = 3.4;
  for (let i = 0; i < 4; i++) {
    const a = bladeAngle + (i * Math.PI) / 2;
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    const px = -dy;
    const py = dx;
    const tipX = dx * 10.5;
    const tipY = hubY + dy * 10.5;
    faces.push(face([
      [px * 0.5, hubY + py * 0.5, hubZ],
      [tipX + px * 1.5, tipY + py * 1.5, hubZ],
      [tipX - px * 0.4, tipY - py * 0.4, hubZ],
      [-px * 0.5, hubY - py * 0.5, hubZ],
    ], [246, 240, 226]));
    faces.push(face([
      [0, hubY, hubZ - 0.15], [tipX, tipY, hubZ - 0.15],
      [tipX + px * 0.22, tipY + py * 0.22, hubZ - 0.15], [px * 0.22, hubY + py * 0.22, hubZ - 0.15],
    ], [110, 82, 58]));
  }
  faces.push(...blob(0, hubY, hubZ + 0.2, 0.85, [120, 88, 60], 0.9));
  return faces;
}

export function stoneCircleModel() {
  const faces = [];
  const stone = [138, 134, 128];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const x = Math.cos(a) * 15;
    const z = Math.sin(a) * 15;
    const tall = 4.6 + ((i * 37) % 5) * 0.55;
    faces.push(...box(x, tall / 2 - 0.4, z, 2.2, tall, 1.4, shadeColor(stone, 0.92 + (i % 3) * 0.07)));
    if (i % 3 === 0) {
      const a2 = ((i + 1) / 9) * Math.PI * 2;
      const mx = Math.cos((a + a2) / 2) * 15;
      const mz = Math.sin((a + a2) / 2) * 15;
      faces.push(...box(mx, tall + 0.1, mz, 7.6, 1.1, 1.7, shadeColor(stone, 1.04)));
    }
  }
  faces.push(...cylinder(0, 0, 0, 2.6, 3.1, 1.1, [120, 114, 106], 9, [146, 140, 132]));
  faces.push(...blob(0, 2.2, 0, 1.15, [255, 176, 84], 1.15)); // the ember stone
  return faces;
}

export function wayLanternModel(lit) {
  const faces = [];
  faces.push(...cylinder(0, 0, 0, 0.16, 0.13, 3.6, [84, 66, 50], 6));
  faces.push(...box(0, 3.95, 0, 0.95, 1.15, 0.95, [62, 58, 66]));
  const glass = lit ? [255, 205, 110] : [150, 158, 166];
  faces.push(...box(0, 3.95, 0, 0.72, 0.88, 0.72, glass));
  faces.push(...cone(0, 4.55, 0, 0.85, 0.7, [52, 50, 60], 4));
  return faces;
}

export function dockModel() {
  const faces = [];
  const plank = [150, 116, 78];
  for (let i = 0; i < 9; i++) {
    faces.push(...box(-i * 2.1, 1.1, 0, 1.9, 0.28, 4.6, shadeColor(plank, 0.92 + (i % 3) * 0.06)));
  }
  for (const px of [0, -8, -16]) {
    for (const pz of [-2, 2]) {
      faces.push(...cylinder(px, -1.6, pz, 0.3, 0.3, 3.0, [104, 80, 56], 6));
    }
  }
  faces.push(...box(-17.5, 2.0, 1.6, 0.5, 1.8, 0.5, [104, 80, 56]));
  faces.push(...blob(-17.5, 3.3, 1.6, 0.55, [255, 205, 110], 1.0));
  return faces;
}

// A person: tunic, head, hat or hair, swinging arms and legs. `pose` carries
// the walk phase so the same builder serves the keeper, villagers and you.
export function personModel(palette, pose) {
  const { tunic, trousers, skin, hat } = palette;
  const swing = Math.sin(pose.walkPhase) * pose.stride;
  const bob = Math.abs(Math.cos(pose.walkPhase)) * 0.09 * pose.stride + pose.bob;
  const faces = [];
  const hipY = 1.02 + bob;
  for (const side of [-1, 1]) {
    const legSwing = side * swing;
    const footZ = Math.sin(legSwing) * 0.62;
    const footY = Math.max(0, Math.cos(legSwing) * 0.16 - 0.02) + bob * 0.4;
    faces.push(...box(side * 0.21, (hipY + footY) / 2, footZ / 2, 0.34, hipY - footY, 0.4, trousers));
    faces.push(...box(side * 0.21, footY + 0.09, footZ + 0.14, 0.36, 0.18, 0.72, [92, 66, 46]));
  }
  faces.push(...box(0, hipY + 0.52, 0, 0.94, 1.1, 0.56, tunic));
  faces.push(...box(0, hipY + 0.1, 0, 0.98, 0.24, 0.6, shadeColor(tunic, 0.72))); // belt
  for (const side of [-1, 1]) {
    const armSwing = pose.carrying ? 0.9 : -side * swing * 0.85;
    const handZ = Math.sin(armSwing) * 0.66;
    const handY = hipY + 0.42 - Math.cos(armSwing) * 0.34 + (pose.carrying ? 0.34 : 0);
    faces.push(...box(side * 0.62, (hipY + 0.95 + handY) / 2, handZ / 2, 0.3, hipY + 0.95 - handY, 0.34, shadeColor(tunic, 0.92)));
    faces.push(...blob(side * 0.62, handY - 0.08, handZ, 0.19, skin, 0.95));
  }
  if (pose.carrying) {
    faces.push(...box(0, hipY + 0.72, 0.62, 0.86, 0.72, 0.6, [196, 158, 104]));
    faces.push(...box(0, hipY + 0.72, 0.94, 0.9, 0.16, 0.06, [150, 110, 70]));
  }
  const headY = hipY + 1.42;
  faces.push(...blob(0, headY, 0, 0.42, skin, 1.08));
  if (hat === 'cap') {
    faces.push(...cone(0, headY + 0.3, 0, 0.52, 0.55, shadeColor(tunic, 0.8), 8));
    faces.push(...cylinder(0, headY + 0.24, 0, 0.56, 0.56, 0.1, shadeColor(tunic, 0.7), 8));
  } else if (hat === 'scarf') {
    faces.push(...blob(0, headY + 0.22, -0.06, 0.46, [196, 92, 84], 0.8));
  } else {
    faces.push(...blob(0, headY + 0.2, -0.08, 0.44, palette.hair ?? [84, 60, 40], 0.78));
  }
  if (pose.lantern) {
    faces.push(...box(0.78, hipY + 0.28, 0.42, 0.4, 0.52, 0.4, [255, 205, 110]));
    faces.push(...box(0.78, hipY + 0.6, 0.42, 0.46, 0.1, 0.46, [62, 58, 66]));
  }
  return faces;
}

// The wind cart: a sail wagon that runs the roads and meadows alike.
export function windCartModel(sailBillow, wheelSpin) {
  const faces = [];
  const wood = [156, 116, 76];
  faces.push(...box(0, 1.15, 0, 2.3, 0.5, 4.4, wood));
  faces.push(...box(-1.05, 1.75, 0, 0.22, 0.9, 4.4, shadeColor(wood, 0.9)));
  faces.push(...box(1.05, 1.75, 0, 0.22, 0.9, 4.4, shadeColor(wood, 0.9)));
  faces.push(...box(0, 1.75, -2.1, 2.3, 0.9, 0.22, shadeColor(wood, 0.85)));
  faces.push(...box(0, 1.6, 1.55, 2.0, 0.35, 0.9, [120, 88, 58])); // bench
  faces.push(...box(-0.55, 1.95, -1.2, 0.95, 0.8, 1.1, [196, 158, 104])); // cargo
  faces.push(...box(0.55, 1.9, -1.35, 0.8, 0.7, 0.9, [170, 132, 88]));
  for (const [wx, wz, r] of [[-1.35, 1.5, 0.95], [1.35, 1.5, 0.95], [-1.35, -1.6, 1.15], [1.35, -1.6, 1.15]]) {
    faces.push(...wheelModel(wx, r, wz, r, wheelSpin));
  }
  faces.push(...cylinder(0, 1.2, 0.4, 0.14, 0.11, 6.4, [110, 82, 56], 6)); // mast
  const belly = 0.55 + sailBillow * 0.5;
  faces.push(face([
    [0, 7.5, 0.4], [0, 2.6, 0.4], [belly, 4.9, -2.6],
  ], [248, 242, 228]));
  faces.push(face([
    [0, 7.5, 0.4], [belly, 4.9, -2.6], [0, 2.6, -2.9],
  ], [238, 226, 206]));
  faces.push(face([
    [0, 7.5, 0.4], [0.02, 6.4, 0.42], [1.5, 7.15, 0.4],
  ], [198, 84, 66])); // pennant
  faces.push(...box(0, 2.5, 2.35, 0.45, 0.6, 0.45, [255, 205, 110])); // cart lantern
  return faces;
}

function wheelModel(cx, cy, cz, radius, spin) {
  const faces = [];
  const sides = 10;
  for (let i = 0; i < sides; i++) {
    const a0 = spin + (i / sides) * Math.PI * 2;
    const a1 = spin + ((i + 1) / sides) * Math.PI * 2;
    faces.push(face([
      [cx, cy + Math.cos(a0) * radius, cz + Math.sin(a0) * radius],
      [cx, cy + Math.cos(a1) * radius, cz + Math.sin(a1) * radius],
      [cx, cy, cz],
    ], i % 2 === 0 ? [128, 94, 62] : [112, 82, 54]));
  }
  return faces;
}

// A little rowing boat for crossing Mirror Lake.
export function rowBoatModel(oarPhase) {
  const faces = [];
  const hull = [146, 96, 66];
  faces.push(face([[-1.1, 0.9, -2.6], [1.1, 0.9, -2.6], [0.8, 0.15, -2.2], [-0.8, 0.15, -2.2]], shadeColor(hull, 0.85)));
  faces.push(face([[1.1, 0.9, -2.6], [0.55, 0.95, 2.4], [0, 1.15, 3.1], [0.8, 0.15, -2.2]], hull));
  faces.push(face([[0.55, 0.95, 2.4], [-0.55, 0.95, 2.4], [0, 1.15, 3.1]], shadeColor(hull, 1.05)));
  faces.push(face([[-0.55, 0.95, 2.4], [-1.1, 0.9, -2.6], [-0.8, 0.15, -2.2]], shadeColor(hull, 0.92)));
  faces.push(face([[-0.8, 0.15, -2.2], [0.8, 0.15, -2.2], [0, 0.35, 2.6]], shadeColor(hull, 0.7)));
  faces.push(...box(0, 0.72, -0.4, 1.9, 0.16, 0.6, [176, 138, 96]));
  faces.push(...box(0, 0.72, 1.2, 1.6, 0.16, 0.6, [176, 138, 96]));
  const dip = Math.sin(oarPhase) * 0.35;
  for (const side of [-1, 1]) {
    faces.push(face([
      [side * 0.9, 0.95, -0.4], [side * 3.1, 0.45 + dip, -1.5],
      [side * 3.3, 0.35 + dip, -1.15], [side * 0.95, 0.85, -0.1],
    ], [160, 124, 84]));
  }
  faces.push(...box(0, 1.5, 2.75, 0.42, 0.55, 0.42, [255, 205, 110]));
  return faces;
}

export function fenceRunModel(length) {
  const faces = [];
  const posts = Math.max(2, Math.round(length / 3));
  for (let i = 0; i <= posts; i++) {
    faces.push(...box(-length / 2 + (i / posts) * length, 0.65, 0, 0.22, 1.3, 0.22, [124, 96, 66]));
  }
  faces.push(...box(0, 1.05, 0, length, 0.16, 0.1, [140, 108, 74]));
  faces.push(...box(0, 0.55, 0, length, 0.16, 0.1, [132, 100, 68]));
  return faces;
}

export function signpostModel() {
  const faces = [];
  faces.push(...cylinder(0, 0, 0, 0.14, 0.12, 3.4, [110, 82, 56], 6));
  faces.push(...box(0.75, 3.0, 0, 1.9, 0.42, 0.12, [168, 132, 88]));
  faces.push(...box(-0.7, 2.45, 0, 1.7, 0.42, 0.12, [156, 120, 80]));
  faces.push(...box(0, 3.62, 0, 0.5, 0.5, 0.5, [255, 205, 110]));
  return faces;
}
