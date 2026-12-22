// items-and-hazards.js — item boxes and using the five items.
// One clear job: what you pick up and what using it does. Hits: hazards.js.
(function () {
  'use strict';
  var NK = (window.NeonKart = window.NeonKart || {});

  var ITEMS = {
    turbo:  { label: 'TURBO',  icon: '»', color: '#ffb02e' },
    shield: { label: 'SHIELD', icon: '◯', color: '#4fc3f7' },
    banana: { label: 'BANANA', icon: '◠', color: '#ffe14d' },
    rocket: { label: 'ROCKET', icon: '➤', color: '#ff5a5a' },
    star:   { label: 'STAR',   icon: '★', color: '#ffd94d' }
  };

  // Comeback weighting: leaders mostly draw defence, trailers draw rockets.
  // place 1..8 -> weights for [turbo, shield, banana, rocket, star]
  var WEIGHTS = [
    [2, 4, 5, 0, 0], [3, 4, 4, 1, 0], [4, 3, 3, 2, 0], [5, 2, 2, 3, 1],
    [5, 2, 1, 4, 1], [4, 1, 1, 5, 2], [3, 1, 0, 5, 3], [2, 0, 0, 5, 4]
  ];
  var KEYS = ['turbo', 'shield', 'banana', 'rocket', 'star'];

  function rollItem(place, rnd) {
    var w = WEIGHTS[Math.max(0, Math.min(7, place - 1))];
    var total = w.reduce(function (a, b) { return a + b; }, 0);
    var pick = rnd() * total;
    for (var i = 0; i < w.length; i++) {
      pick -= w[i];
      if (pick <= 0) return KEYS[i];
    }
    return 'turbo';
  }

  function useItem(state, kart) {
    if (!kart.item || kart.itemRoll > 0 || kart.spin > 0) return null;
    var item = kart.item;
    kart.item = null;
    if (item === 'turbo') {
      kart.boost = Math.max(kart.boost, 1.5);
      kart.justBoosted = true;
    } else if (item === 'shield') {
      kart.shield = 9;
    } else if (item === 'star') {
      kart.star = 5.5;
      kart.boost = Math.max(kart.boost, 5.5);
    } else if (item === 'banana') {
      var bx = kart.x - Math.cos(kart.angle) * 40;
      var by = kart.y - Math.sin(kart.angle) * 40;
      state.hazards.bananas.push({ x: bx, y: by, owner: kart.id, age: 0 });
    } else if (item === 'rocket') {
      state.hazards.rockets.push({
        x: kart.x + Math.cos(kart.angle) * 34,
        y: kart.y + Math.sin(kart.angle) * 34,
        angle: kart.angle, speed: 560, owner: kart.id, age: 0, target: null
      });
    }
    return item;
  }

  // Item boxes: drive through to roll an item; the box respawns after 6 s.
  function stepItemBoxes(state, dt, rnd) {
    var events = [];
    NK.Track.itemRows.forEach(function (row) {
      row.forEach(function (box) {
        if (box.taken > 0) { box.taken -= dt; return; }
        for (var i = 0; i < state.karts.length; i++) {
          var k = state.karts[i];
          if (k.item || k.itemRoll > 0 || k.finished) continue;
          if (Math.hypot(k.x - box.x, k.y - box.y) < 40) {
            box.taken = 6;
            k.itemRoll = 0.9;
            k.pendingItem = rollItem(k.place, rnd);
            events.push({ type: 'pickup', kart: k, x: box.x, y: box.y });
            break;
          }
        }
      });
    });
    state.karts.forEach(function (k) {
      if (k.itemRoll > 0) {
        k.itemRoll -= dt;
        if (k.itemRoll <= 0) { k.item = k.pendingItem; k.pendingItem = null; }
      }
    });
    return events;
  }

  NK.Items = { ITEMS: ITEMS, rollItem: rollItem, useItem: useItem,
    stepItemBoxes: stepItemBoxes };
})();
