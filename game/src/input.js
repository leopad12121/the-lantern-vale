// Keyboard and mouse: WASD to walk, Shift to run, E to interact,
// drag or pointer-lock to look around the vale.

export function createInput(canvas) {
  const keys = new Set();
  const pressed = new Set();
  let lookDX = 0;
  let lookDY = 0;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let wheel = 0;

  window.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
    if (!keys.has(key)) pressed.add(key);
    keys.add(key);
  });
  window.addEventListener('keyup', (event) => keys.delete(event.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('pointerdown', (event) => {
    dragging = true;
    lastX = event.clientX;
    lastY = event.clientY;
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (document.pointerLockElement === canvas) {
      lookDX += event.movementX;
      lookDY += event.movementY;
    } else if (dragging) {
      lookDX += event.clientX - lastX;
      lookDY += event.clientY - lastY;
      lastX = event.clientX;
      lastY = event.clientY;
    }
  });
  const endDrag = () => { dragging = false; };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('dblclick', () => {
    if (document.pointerLockElement !== canvas) canvas.requestPointerLock?.();
  });
  canvas.addEventListener('wheel', (event) => {
    wheel += Math.sign(event.deltaY);
    event.preventDefault();
  }, { passive: false });

  return {
    down(...names) {
      return names.some((name) => keys.has(name));
    },
    justPressed(...names) {
      return names.some((name) => pressed.has(name));
    },
    takeLook() {
      const look = { dx: lookDX, dy: lookDY, wheel };
      lookDX = 0;
      lookDY = 0;
      wheel = 0;
      return look;
    },
    endFrame() {
      pressed.clear();
    },
  };
}
