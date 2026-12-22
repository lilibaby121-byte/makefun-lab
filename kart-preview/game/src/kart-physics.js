// kart-physics.js — how a kart accelerates, steers, drifts and boosts.
// One clear job: move one kart one fixed step from a driver's inputs.
(function () {
  'use strict';
  var NK = (window.NeonKart = window.NeonKart || {});

  var TUNING = {
    engine: 355,          // px/s^2 at full throttle
    brake: 520,
    reverseTop: 150,
    topSpeed: 468,        // px/s on the ice road
    snowTop: 205,         // deep snow bogs you down
    icecutTop: 392,       // the shortcut is quick, not free
    boostTop: 640,
    drag: 0.55,           // 1/s velocity damping toward heading
    grip: 7.5,            // how fast sideways velocity bleeds off
    driftGrip: 2.1,       // drifting keeps the slide alive
    steerRate: 2.55,      // rad/s at speed
    driftSteerBonus: 1.45,
    driftChargeTime: 0.85, // seconds of drift for a full mini-turbo
    miniTurboTime: 0.95,
    spinTime: 1.15        // a hit spins you exactly once, then you recover
  };

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  function makeKart(id, name, color, dark, isPlayer, slot) {
    var g = NK.Track.gridSlot(slot);
    return {
      id: id, name: name, color: color, dark: dark, isPlayer: !!isPlayer,
      x: g.x, y: g.y, angle: g.angle, vx: 0, vy: 0,
      nearIndex: g.index, side: 0, surface: 'road',
      lap: 1, progress: -slot * 0.001, raceDist: 0, place: slot + 1,
      item: null, itemRoll: 0, shield: 0, star: 0, boost: 0,
      drift: 0, driftDir: 0, driftCharge: 0, spin: 0, spinAngle: 0,
      finished: false, finishTime: 0, bestLap: 0, lapStart: 0,
      aiSkill: 0.9, aiOffset: 0, aiWobble: id * 1.7, stuck: 0
    };
  }

  // inputs: {throttle:-1..1, steer:-1..1, drift:bool}
  function stepKart(kart, inputs, dt, raceLive) {
    var fx = Math.cos(kart.angle), fy = Math.sin(kart.angle);
    var forwardSpeed = kart.vx * fx + kart.vy * fy;
    var sideSpeed = -kart.vx * fy + kart.vy * fx;

    if (kart.spin > 0) {
      kart.spin -= dt;
      kart.spinAngle += dt * 11;
      inputs = { throttle: 0, steer: 0, drift: false };
      if (kart.spin <= 0) { kart.spin = 0; kart.spinAngle = 0; }
    }
    if (!raceLive) inputs = { throttle: 0, steer: 0, drift: false };

    // Steering bites harder with speed, and a drift turns the kart with intent.
    var speedFactor = clamp(Math.abs(forwardSpeed) / 240, 0, 1);
    var drifting = inputs.drift && Math.abs(forwardSpeed) > 190 && inputs.steer !== 0;
    if (drifting && kart.drift === 0) { kart.driftDir = inputs.steer; }
    kart.drift = drifting ? 1 : 0;
    var steer = inputs.steer * TUNING.steerRate * speedFactor;
    if (drifting) steer *= TUNING.driftSteerBonus;
    if (forwardSpeed < 0) steer = -steer;
    kart.angle += steer * dt;

    // Drift charge: hold the slide, release for a mini-turbo.
    if (drifting) {
      kart.driftCharge = Math.min(1, kart.driftCharge + dt / TUNING.driftChargeTime);
    } else if (kart.driftCharge > 0) {
      if (kart.driftCharge >= 0.45) {
        kart.boost = Math.max(kart.boost, TUNING.miniTurboTime * kart.driftCharge);
        kart.justBoosted = true;
      }
      kart.driftCharge = 0;
    }

    // Surface caps the top speed; boost overrides the cap, snow punishes.
    var cap = TUNING.topSpeed;
    if (kart.surface === 'snow') cap = TUNING.snowTop;
    if (kart.surface === 'icecut') cap = TUNING.icecutTop;
    if (kart.boost > 0 || kart.star > 0) cap = TUNING.boostTop;
    if (kart.surface === 'boost' && raceLive) {
      kart.boost = Math.max(kart.boost, 0.85);
      kart.justBoosted = true;
    }
    kart.boost = Math.max(0, kart.boost - dt);
    kart.shield = Math.max(0, kart.shield - dt);
    kart.star = Math.max(0, kart.star - dt);

    var accel = 0;
    if (inputs.throttle > 0) accel = TUNING.engine * inputs.throttle;
    else if (inputs.throttle < 0) {
      accel = forwardSpeed > 24 ? -TUNING.brake : -TUNING.engine * 0.55;
    }
    forwardSpeed += accel * dt;
    // Ease toward the cap instead of slamming into it.
    if (forwardSpeed > cap) forwardSpeed -= (forwardSpeed - cap) * Math.min(1, dt * 2.4);
    if (forwardSpeed < -TUNING.reverseTop) forwardSpeed = -TUNING.reverseTop;
    if (inputs.throttle === 0) forwardSpeed -= forwardSpeed * TUNING.drag * dt;

    var grip = drifting ? TUNING.driftGrip : TUNING.grip;
    sideSpeed -= sideSpeed * Math.min(1, grip * dt);

    fx = Math.cos(kart.angle); fy = Math.sin(kart.angle);
    kart.vx = fx * forwardSpeed - fy * sideSpeed;
    kart.vy = fy * forwardSpeed + fx * sideSpeed;
    kart.x += kart.vx * dt;
    kart.y += kart.vy * dt;
    kart.speed = forwardSpeed;

    // Keep karts inside the snowfield fence.
    kart.x = clamp(kart.x, 60, 2620);
    kart.y = clamp(kart.y, 60, 1740);
  }

  // Soft kart-to-kart contact: push apart, trade a little speed, no tunneling.
  function collideKarts(a, b) {
    var dx = b.x - a.x, dy = b.y - a.y;
    var d = Math.hypot(dx, dy), min = 44;
    if (d === 0 || d >= min) return;
    var push = (min - d) / 2, ux = dx / d, uy = dy / d;
    a.x -= ux * push; a.y -= uy * push;
    b.x += ux * push; b.y += uy * push;
    var rel = (b.vx - a.vx) * ux + (b.vy - a.vy) * uy;
    if (rel < 0) {
      a.vx += ux * rel * 0.5; a.vy += uy * rel * 0.5;
      b.vx -= ux * rel * 0.5; b.vy -= uy * rel * 0.5;
    }
  }

  NK.Physics = { TUNING: TUNING, makeKart: makeKart, stepKart: stepKart, collideKarts: collideKarts, clamp: clamp };
})();
