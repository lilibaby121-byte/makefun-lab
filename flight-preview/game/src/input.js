// Keyboard and mouse flight controls. Keys are tracked as held state so the
// flight model can blend pitch, roll and throttle smoothly.
export function createInput(canvas, onAction) {
  const held = new Set();
  const mouse = { x: 0, y: 0, down: false, active: false };

  window.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
    if (!event.repeat) onAction(key);
    held.add(key);
  });
  window.addEventListener('keyup', (event) => held.delete(event.key.toLowerCase()));
  window.addEventListener('blur', () => held.clear());

  canvas.addEventListener('pointermove', (event) => {
    const rect = canvas.getBoundingClientRect();
    mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = ((event.clientY - rect.top) / rect.height) * 2 - 1;
    mouse.active = true;
  });
  canvas.addEventListener('pointerdown', (event) => {
    mouse.down = true;
    onAction('pointerdown');
    canvas.setPointerCapture?.(event.pointerId);
  });
  canvas.addEventListener('pointerup', () => { mouse.down = false; });
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    onAction(event.deltaY < 0 ? 'throttleup' : 'throttledown');
  }, { passive: false });

  const down = (...keys) => keys.some((key) => held.has(key));

  return {
    // Returns normalised control deflections in [-1, 1].
    readControls() {
      let pitch = 0, roll = 0, throttleDelta = 0;
      if (down('arrowup')) pitch += 1;          // nose up
      if (down('arrowdown')) pitch -= 1;        // nose down
      if (down('arrowleft', 'a')) roll -= 1;    // bank left
      if (down('arrowright', 'd')) roll += 1;   // bank right
      if (down('w')) throttleDelta += 1;
      if (down('s', 'control')) throttleDelta -= 1;
      const boost = down('shift', 'b');        // afterburner: fast, thirsty
      if (mouse.down && mouse.active) {
        roll += mouse.x * 1.15;
        pitch += -mouse.y * 1.05;
      }
      const clamp = (v) => Math.max(-1, Math.min(1, v));
      return { pitch: clamp(pitch), roll: clamp(roll), throttleDelta, boost };
    },
    isHeld: down,
  };
}
