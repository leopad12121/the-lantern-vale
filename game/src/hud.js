// The heads-up display: quest tracker, compass strip, a painted minimap
// with the route to your objective, and the full map of the vale on M.

import { PLACES, ROAD_LINES, heightAt, terrainColor, WATER_LEVEL, WORLD_HALF } from './world.js';
import { clamp, cssColor, dist2d } from './random.js';

// Paint the whole valley top-down once; both maps crop from this canvas.
export function paintBaseMap(size = 360) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(size, size);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const x = (px / size) * WORLD_HALF * 2 - WORLD_HALF;
      const z = (py / size) * WORLD_HALF * 2 - WORLD_HALF;
      const h = heightAt(x, z);
      let color;
      if (h < WATER_LEVEL) {
        const depth = clamp((WATER_LEVEL - h) / 8, 0, 1);
        color = [86 - depth * 34, 150 - depth * 44, 178 - depth * 36];
      } else {
        const slope = Math.abs(heightAt(x + 9, z) - h) / 9 + Math.abs(heightAt(x, z + 9) - h) / 9;
        color = terrainColor(x, z, h, slope);
        const relief = clamp(0.82 + h / 260, 0.82, 1.22);
        color = [color[0] * relief, color[1] * relief, color[2] * relief];
      }
      const o = (py * size + px) * 4;
      image.data[o] = color[0];
      image.data[o + 1] = color[1];
      image.data[o + 2] = color[2];
      image.data[o + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  // Roads inked over the paint so the route reads at a glance.
  ctx.strokeStyle = 'rgba(246,232,200,0.9)';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  for (const line of ROAD_LINES) {
    ctx.beginPath();
    line.forEach(([x, z], i) => {
      const px = ((x + WORLD_HALF) / (WORLD_HALF * 2)) * size;
      const py = ((z + WORLD_HALF) / (WORLD_HALF * 2)) * size;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
  }
  return canvas;
}

function worldToMap(x, z, size) {
  return [
    ((x + WORLD_HALF) / (WORLD_HALF * 2)) * size,
    ((z + WORLD_HALF) / (WORLD_HALF * 2)) * size,
  ];
}

export function createHud(els, baseMap) {
  const mini = els.minimap.getContext('2d');
  const big = els.bigmap.getContext('2d');
  const compass = els.compass.getContext('2d');

  function drawMinimap(player, objective, placements, time) {
    const size = els.minimap.width;
    mini.clearRect(0, 0, size, size);
    mini.save();
    mini.beginPath();
    mini.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
    mini.clip();
    const view = 430; // world units across the minimap
    const scale = size / view;
    const srcScale = baseMap.width / (WORLD_HALF * 2);
    const sx = (player.x + WORLD_HALF) * srcScale - (view / 2) * srcScale;
    const sy = (player.z + WORLD_HALF) * srcScale - (view / 2) * srcScale;
    mini.drawImage(baseMap, sx, sy, view * srcScale, view * srcScale, 0, 0, size, size);
    const toMini = (x, z) => [size / 2 + (x - player.x) * scale, size / 2 + (z - player.z) * scale];
    // Lit lanterns as warm dots, the objective ringed in gold.
    for (const lantern of placements.lanterns) {
      if (!lantern.lit) continue;
      const [lx, ly] = toMini(lantern.x, lantern.z);
      if (lx < 0 || ly < 0 || lx > size || ly > size) continue;
      mini.fillStyle = 'rgba(255,205,110,0.95)';
      mini.beginPath();
      mini.arc(lx, ly, 2.6, 0, Math.PI * 2);
      mini.fill();
    }
    if (objective) {
      const [ox, oy] = toMini(objective.x, objective.z);
      const cx = clamp(ox, 16, size - 16);
      const cy = clamp(oy, 16, size - 16);
      mini.strokeStyle = 'rgba(255,214,92,0.95)';
      mini.lineWidth = 2.4;
      mini.setLineDash([6, 5]);
      mini.lineDashOffset = -time * 22;
      mini.beginPath();
      mini.moveTo(size / 2, size / 2);
      mini.lineTo(cx, cy);
      mini.stroke();
      mini.setLineDash([]);
      const pulse = 6 + Math.sin(time * 4) * 1.6;
      mini.fillStyle = '#ffd65c';
      mini.beginPath();
      mini.arc(cx, cy, pulse, 0, Math.PI * 2);
      mini.fill();
      mini.fillStyle = '#7a5210';
      mini.beginPath();
      mini.arc(cx, cy, 2.6, 0, Math.PI * 2);
      mini.fill();
    }
    // The player arrow, pointing where the camera looks.
    mini.save();
    mini.translate(size / 2, size / 2);
    mini.rotate(Math.atan2(Math.sin(player.camYaw), -Math.cos(player.camYaw)) + Math.PI);
    mini.fillStyle = '#ffffff';
    mini.strokeStyle = 'rgba(40,50,60,0.8)';
    mini.lineWidth = 1.6;
    mini.beginPath();
    mini.moveTo(0, -9);
    mini.lineTo(6, 7);
    mini.lineTo(0, 3.6);
    mini.lineTo(-6, 7);
    mini.closePath();
    mini.fill();
    mini.stroke();
    mini.restore();
    mini.restore();
    mini.strokeStyle = 'rgba(255,244,214,0.85)';
    mini.lineWidth = 3;
    mini.beginPath();
    mini.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
    mini.stroke();
    mini.fillStyle = 'rgba(255,244,214,0.95)';
    mini.font = 'bold 13px Georgia, serif';
    mini.textAlign = 'center';
    mini.fillText('N', size / 2, 17);
  }

  function drawBigMap(player, objective, placements) {
    const size = els.bigmap.width;
    big.clearRect(0, 0, size, size);
    big.drawImage(baseMap, 0, 0, size, size);
    big.strokeStyle = 'rgba(90,66,40,0.9)';
    big.lineWidth = 4;
    big.strokeRect(2, 2, size - 4, size - 4);
    big.font = '600 15px Georgia, serif';
    big.textAlign = 'center';
    for (const place of Object.values(PLACES)) {
      const [px, py] = worldToMap(place.x, place.z, size);
      big.fillStyle = 'rgba(255,248,230,0.92)';
      big.beginPath();
      big.arc(px, py, 4.5, 0, Math.PI * 2);
      big.fill();
      big.strokeStyle = 'rgba(90,66,40,0.85)';
      big.lineWidth = 1.6;
      big.stroke();
      big.fillStyle = 'rgba(52,40,24,0.95)';
      big.fillText(place.name, px, py - 11);
    }
    for (const lantern of placements.lanterns) {
      const [lx, ly] = worldToMap(lantern.x, lantern.z, size);
      big.fillStyle = lantern.lit ? '#ffb84d' : 'rgba(120,110,96,0.8)';
      big.beginPath();
      big.arc(lx, ly, lantern.quest ? 4 : 2.6, 0, Math.PI * 2);
      big.fill();
    }
    if (objective) {
      const [ox, oy] = worldToMap(objective.x, objective.z, size);
      const [px, py] = worldToMap(player.x, player.z, size);
      big.strokeStyle = 'rgba(214,150,30,0.95)';
      big.lineWidth = 3;
      big.setLineDash([8, 6]);
      big.beginPath();
      big.moveTo(px, py);
      big.lineTo(ox, oy);
      big.stroke();
      big.setLineDash([]);
      big.fillStyle = '#ffd65c';
      big.beginPath();
      big.arc(ox, oy, 8, 0, Math.PI * 2);
      big.fill();
    }
    const [px, py] = worldToMap(player.x, player.z, size);
    big.save();
    big.translate(px, py);
    big.rotate(Math.atan2(Math.sin(player.camYaw), -Math.cos(player.camYaw)) + Math.PI);
    big.fillStyle = '#ffffff';
    big.strokeStyle = 'rgba(40,50,60,0.9)';
    big.lineWidth = 2;
    big.beginPath();
    big.moveTo(0, -12);
    big.lineTo(8, 9);
    big.lineTo(0, 4.5);
    big.lineTo(-8, 9);
    big.closePath();
    big.fill();
    big.stroke();
    big.restore();
  }

  function drawCompass(player, objective) {
    const w = els.compass.width;
    const h = els.compass.height;
    compass.clearRect(0, 0, w, h);
    const heading = Math.atan2(Math.sin(player.camYaw), -Math.cos(player.camYaw));
    const points = [
      [0, 'N'], [Math.PI / 4, 'NE'], [Math.PI / 2, 'E'], [(3 * Math.PI) / 4, 'SE'],
      [Math.PI, 'S'], [(-3 * Math.PI) / 4, 'SW'], [-Math.PI / 2, 'W'], [-Math.PI / 4, 'NW'],
    ];
    compass.textAlign = 'center';
    for (const [angle, label] of points) {
      let diff = angle - heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) > 1.15) continue;
      const x = w / 2 + (diff / 1.15) * (w / 2);
      compass.fillStyle = label === 'N' ? '#ffd65c' : 'rgba(255,248,230,0.92)';
      compass.font = label.length === 1 ? 'bold 17px Georgia, serif' : '600 12px Georgia, serif';
      compass.fillText(label, x, 21);
      compass.fillRect(x - 1, 26, 2, 7);
    }
    if (objective) {
      const target = Math.atan2(objective.x - player.x, -(objective.z - player.z));
      let diff = target - heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) <= 1.15) {
        const x = w / 2 + (diff / 1.15) * (w / 2);
        compass.fillStyle = '#ffd65c';
        compass.beginPath();
        compass.moveTo(x, 30);
        compass.lineTo(x - 6, 42);
        compass.lineTo(x + 6, 42);
        compass.closePath();
        compass.fill();
      }
    }
    compass.fillStyle = 'rgba(255,248,230,0.95)';
    compass.beginPath();
    compass.moveTo(w / 2 - 5, 2);
    compass.lineTo(w / 2 + 5, 2);
    compass.lineTo(w / 2, 9);
    compass.closePath();
    compass.fill();
  }

  function update(view) {
    const { player, objective, placements, quest, step, time, dayT, prompt, message } = view;
    drawMinimap(player, objective, placements, time);
    drawCompass(player, objective);
    if (view.mapOpen) drawBigMap(player, objective, placements);
    els.questTitle.textContent = step.title;
    let questText = step.text;
    if (step.id === 'lanterns') questText += ` (${quest.lanternsLit}/5)`;
    els.questText.textContent = questText;
    if (objective) {
      const metres = Math.round(dist2d(player.x, player.z, objective.x, objective.z));
      els.questDist.textContent = `${objective.label} · ${metres} m`;
      els.questDist.style.display = '';
    } else {
      els.questDist.style.display = 'none';
    }
    els.motes.textContent = `✦ ${quest.motes} ember motes`;
    const hours = Math.floor(dayT * 24);
    const minutes = Math.floor((dayT * 24 - hours) * 60);
    els.clock.textContent = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
    els.staminaFill.style.width = `${Math.round(player.stamina * 100)}%`;
    els.staminaWrap.style.opacity = player.stamina < 0.98 ? '1' : '0';
    if (prompt) {
      els.prompt.textContent = prompt;
      els.prompt.style.display = '';
    } else {
      els.prompt.style.display = 'none';
    }
    if (message) {
      els.toast.textContent = message;
      els.toast.style.display = '';
    } else {
      els.toast.style.display = 'none';
    }
    els.mode.textContent = player.mode === 'cart' ? 'Wind cart' : player.mode === 'boat' ? 'Rowing boat' : player.swimming ? 'Swimming' : 'On foot';
  }

  return { update };
}

export { cssColor };
