// items-and-hazards.js — item boxes, the five items, bananas and rockets.
// One clear job: what you pick up, what it does, and who it hits.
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

  // World hazards dropped or fired during the race.
  function makeHazards() { return { bananas: [], rockets: [] }; }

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

  // A hit spins the kart once — unless a shield or star eats it.
  function hitKart(kart, source) {
    if (kart.finished) return 'none';
    if (kart.star > 0) return 'star';
    if (kart.shield > 0) { kart.shield = 0; return 'shield'; }
    if (kart.spin > 0) return 'none';
    kart.spin = NK.Physics.TUNING.spinTime;
    kart.boost = 0;
    kart.driftCharge = 0;
    kart.lastHitBy = source;
    return 'spin';
  }

  function stepHazards(state, dt) {
    var events = [];
    var bananas = state.hazards.bananas;
    for (var i = bananas.length - 1; i >= 0; i--) {
      var b = bananas[i];
      b.age += dt;
      if (b.age > 45) { bananas.splice(i, 1); continue; }
      for (var j = 0; j < state.karts.length; j++) {
        var k = state.karts[j];
        if (b.age < 0.8 && k.id === b.owner) continue;
        if (Math.hypot(k.x - b.x, k.y - b.y) < 30) {
          var res = hitKart(k, 'banana');
          events.push({ type: 'hit', kart: k, by: 'banana', result: res, x: b.x, y: b.y });
          bananas.splice(i, 1);
          break;
        }
      }
    }
    var rockets = state.hazards.rockets;
    for (var r = rockets.length - 1; r >= 0; r--) {
      var rocket = rockets[r];
      rocket.age += dt;
      // Home on the nearest kart ahead of the owner that is still racing.
      var best = null, bestScore = Infinity;
      state.karts.forEach(function (k) {
        if (k.id === rocket.owner || k.finished) return;
        var d = Math.hypot(k.x - rocket.x, k.y - rocket.y);
        var score = d + Math.max(0, 300 - k.raceDist % 300);
        if (d < 900 && score < bestScore) { bestScore = score; best = k; }
      });
      rocket.target = best;
      if (best) {
        var want = Math.atan2(best.y - rocket.y, best.x - rocket.x);
        var turn = ((want - rocket.angle + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        rocket.angle += Math.max(-2.6 * dt, Math.min(2.6 * dt, turn));
      }
      rocket.speed = Math.min(820, rocket.speed + 420 * dt);
      rocket.x += Math.cos(rocket.angle) * rocket.speed * dt;
      rocket.y += Math.sin(rocket.angle) * rocket.speed * dt;
      var dead = rocket.age > 6;
      for (var m = 0; m < state.karts.length && !dead; m++) {
        var victim = state.karts[m];
        if (victim.id === rocket.owner && rocket.age < 0.5) continue;
        if (Math.hypot(victim.x - rocket.x, victim.y - rocket.y) < 34) {
          var outcome = hitKart(victim, 'rocket');
          events.push({ type: 'hit', kart: victim, by: 'rocket', result: outcome, x: rocket.x, y: rocket.y });
          dead = true;
        }
      }
      if (dead) rockets.splice(r, 1);
    }
    return events;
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

  NK.Items = {
    ITEMS: ITEMS, rollItem: rollItem, makeHazards: makeHazards,
    useItem: useItem, hitKart: hitKart,
    stepHazards: stepHazards, stepItemBoxes: stepItemBoxes
  };
})();
