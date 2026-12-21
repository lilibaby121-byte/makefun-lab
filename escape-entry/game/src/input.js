// input.js — mouse aim, click hit-testing, keypad keys, wrong-click feedback
import { W, H, ROOMS } from './rooms.js';
import { actOnSpot, pressDigit, clearEntry, closeOverlay } from './state.js';
import { overlayButtons, HINT_RECT, RESTART_RECT } from './hud.js';

function inside(x, y, r) {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

export function spotAt(state, x, y) {
  return ROOMS[state.room].spots.find((s) => inside(x, y, s)) || null;
}

export function createInput(canvas, state, view, hooks) {
  function toGame(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) / rect.width * W,
      y: (event.clientY - rect.top) / rect.height * H,
    };
  }

  function annotatePickup(x, y) {
    for (const e of state.fx) {
      if (e.kind === 'pickup' && e.x === undefined) {
        e.x = x;
        e.y = y;
      }
    }
  }

  canvas.addEventListener('pointermove', (event) => {
    const p = toGame(event);
    view.target.x = p.x;
    view.target.y = p.y;
    const spot = state.started && !state.overlay && !state.over ? spotAt(state, p.x, p.y) : null;
    const id = spot ? spot.id : null;
    if (id !== view.hoverId) {
      view.hoverId = id;
      view.hoverSince = view.now;
    }
    canvas.style.cursor = spot ? 'pointer' : 'crosshair';
  });

  canvas.addEventListener('pointerdown', (event) => {
    const p = toGame(event);
    view.target.x = p.x;
    view.target.y = p.y;
    if (!state.started) {
      state.started = true;
      state.message = ''; // bottom bar stays empty until a real hint
      return;
    }
    if (state.over) {
      if (inside(p.x, p.y, RESTART_RECT)) hooks.restart();
      return;
    }
    if (state.overlay) {
      const button = overlayButtons(state).find((b) => inside(p.x, p.y, b));
      if (button) {
        view.pressed = button.value;
        view.pressedAt = view.now;
        if (button.value === '清') clearEntry(state);
        else if (button.value === '关') closeOverlay(state);
        else pressDigit(state, button.value, view.now);
      }
      return;
    }
    if (state.stall > 40 && inside(p.x, p.y, HINT_RECT)) {
      state.hintShown = true;
      return;
    }
    const spot = spotAt(state, p.x, p.y);
    if (spot) {
      actOnSpot(state, spot.id, view.now);
      annotatePickup(p.x, p.y);
    } else if (p.y > 46 && p.y < H - 80) {
      // A wrong click answers at once: 2px shake and a red edge, no hint text.
      state.fx.push({ kind: 'shake', born: view.now });
      state.fx.push({ kind: 'redEdge', born: view.now });
    }
  });

  window.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();
    if (!state.started) {
      state.started = true;
      return;
    }
    if (state.overlay) {
      if (/^[0-9]$/.test(key)) {
        view.pressed = key;
        view.pressedAt = view.now;
        pressDigit(state, key, view.now);
      } else if (key === 'backspace') clearEntry(state);
      else if (key === 'escape') closeOverlay(state);
      return;
    }
    if (key === 'f') view.lightOn = !view.lightOn;
    else if (key === 'd') view.dustOn = !view.dustOn;
    else if (key === 'tab') {
      event.preventDefault();
      const spots = ROOMS[state.room].spots;
      const at = spots.findIndex((s) => s.id === view.hoverId);
      const next = spots[(at + 1) % spots.length];
      view.hoverId = next.id;
      view.hoverSince = view.now;
      view.target.x = next.x + next.w / 2;
      view.target.y = next.y + next.h / 2;
    } else if (key === 'enter' && view.hoverId) {
      const spot = ROOMS[state.room].spots.find((s) => s.id === view.hoverId);
      actOnSpot(state, spot.id, view.now);
      annotatePickup(spot.x + spot.w / 2, spot.y + spot.h / 2);
    } else if (key.startsWith('arrow')) {
      event.preventDefault();
      const step = 42;
      if (key === 'arrowleft') view.target.x -= step;
      if (key === 'arrowright') view.target.x += step;
      if (key === 'arrowup') view.target.y -= step;
      if (key === 'arrowdown') view.target.y += step;
    }
  });
}
