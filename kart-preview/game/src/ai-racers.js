// ai-racers.js — the four rival drivers: racing line, mistakes, item sense.
// One clear job: turn a rival kart's situation into throttle/steer/drift inputs.
(function () {
  'use strict';
  var NK = (window.NeonKart = window.NeonKart || {});

  function angleDiff(a, b) {
    return ((a - b + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  }

  // Each rival aims at a point ahead on the centreline, offset to its own line.
  // Faster rivals look further ahead and hold a tighter offset through bends.
  function driveAI(state, kart, dt) {
    var lookAhead = 26 + Math.abs(kart.speed || 0) * 0.075;
    var target = NK.Track.sampleAt(kart.nearIndex + Math.round(lookAhead));
    var wobble = Math.sin(state.time * 0.35 + kart.aiWobble) * 26;
    var tx = target.x + target.nx * (kart.aiOffset + wobble);
    var ty = target.y + target.ny * (kart.aiOffset + wobble);

    // Steer around bananas and the kart directly ahead when close.
    state.hazards.bananas.forEach(function (b) {
      var d = Math.hypot(b.x - kart.x, b.y - kart.y);
      if (d < 130) { tx += (kart.x - b.x) * 0.7; ty += (kart.y - b.y) * 0.7; }
    });

    var want = Math.atan2(ty - kart.y, tx - kart.x);
    var diff = angleDiff(want, kart.angle);
    var steer = Math.max(-1, Math.min(1, diff * 2.4));

    // Brake for sharp bends, judged by heading change a little further on.
    var far = NK.Track.sampleAt(kart.nearIndex + 64);
    var bend = Math.abs(angleDiff(Math.atan2(far.hy, far.hx), kart.angle));
    var targetSpeed = 470 * kart.aiSkill;
    if (bend > 0.85) targetSpeed *= 0.58;
    else if (bend > 0.5) targetSpeed *= 0.76;
    else if (bend > 0.3) targetSpeed *= 0.9;
    // Mild rubber-banding keeps the pack honest without teleporting anyone.
    var player = state.karts[0];
    var gap = kart.raceDist - player.raceDist;
    if (gap > 2600) targetSpeed *= 0.94;
    if (gap < -2600) targetSpeed *= 1.05;

    var throttle = (kart.speed || 0) < targetSpeed ? 1 : -0.35;
    var drift = Math.abs(diff) > 0.62 && Math.abs(kart.speed || 0) > 300;

    // Unstick: if barely moving while racing, reverse and re-aim briefly.
    if ((state.phase === 'racing' || state.phase === 'go') && Math.abs(kart.speed || 0) < 26 && kart.spin <= 0) {
      kart.stuck += dt;
      if (kart.stuck > 1.1) {
        kart.angle += dt * 2.2 * (steer >= 0 ? 1 : -1);
        throttle = -0.8;
        if (kart.stuck > 1.9) kart.stuck = 0;
      }
    } else {
      kart.stuck = 0;
    }

    // Item sense: shield early, rocket at a visible rival, turbo on straights.
    if (kart.item && kart.itemRoll <= 0 && (state.phase === 'racing' || state.phase === 'go')) {
      var use = false;
      if (kart.item === 'shield' || kart.item === 'star') use = true;
      if (kart.item === 'turbo' && bend < 0.25) use = true;
      if (kart.item === 'banana' && kart.place <= 3) use = true;
      if (kart.item === 'rocket') {
        use = state.karts.some(function (other) {
          return other.id !== kart.id && !other.finished &&
            other.raceDist > kart.raceDist && other.raceDist - kart.raceDist < 1500;
        });
      }
      if (use && state.rnd() < 0.02) NK.Items.useItem(state, kart);
    }

    return { throttle: throttle, steer: steer, drift: drift };
  }

  NK.AI = { driveAI: driveAI, angleDiff: angleDiff };
})();
