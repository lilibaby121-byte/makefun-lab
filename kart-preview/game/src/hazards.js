// hazards.js — bananas, homing rockets, and spin/shield/star hit rules.
// One clear job: world hazards after an item is used, and who they hit.
(function () {
  'use strict';
  var NK = (window.NeonKart = window.NeonKart || {});
  function makeHazards() { return { bananas: [], rockets: [] }; }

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

  NK.Hazards = { makeHazards: makeHazards, hitKart: hitKart, stepHazards: stepHazards };
})();
