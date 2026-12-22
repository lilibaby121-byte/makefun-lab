// main.js — boot, fixed-step loop, and staged screenshot scenes (?shot=...).
// One clear job: wire input, race state, rendering and sound together.
(function () {
  'use strict';
  var NK = window.NeonKart;
  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');
  NK.Input.bind(canvas);

  var params = new URLSearchParams(window.location.search);
  var shot = params.get('shot');
  var state = NK.Race.createRace(20261222);

  // Demo driver: the AI brain drives the player kart for staged scenes and
  // for anyone who just watches. Same inputs a human would produce.
  function demoInputs() {
    var inputs = NK.AI.driveAI(state, state.karts[0], 1 / 60);
    inputs.pressed = true;
    inputs.useItem = false;
    inputs.restart = false;
    return inputs;
  }

  // Run the real simulation headlessly to a lively moment, then freeze it.
  // Screenshots are therefore genuine renders of this game's own code.
  function stageShot(name) {
    var dt = 1 / 60;
    function run(seconds, tweak) {
      var steps = Math.round(seconds / dt);
      for (var i = 0; i < steps; i++) {
        if (tweak) tweak(i / steps);
        NK.Race.stepRace(state, demoInputs(), dt);
        if (state.phase === 'grid') NK.Race.startCountdown(state);
      }
    }
    if (name === 'grid') {
      state.phase = 'countdown';
      state.countdown = 2.4;
      state.karts[0].item = 'rocket';
    } else if (name === 'items') {
      run(26);
      // Freeze mid-pack at the item row with a rocket in hand and one flying.
      state.karts[0].item = 'rocket';
      state.karts[0].itemRoll = 0;
      var ahead = state.ranked[1] || state.karts[1];
      state.hazards.rockets.push({
        x: state.karts[0].x + Math.cos(state.karts[0].angle) * 150,
        y: state.karts[0].y + Math.sin(state.karts[0].angle) * 150,
        angle: state.karts[0].angle, speed: 700, owner: 0, age: 0.4, target: ahead
      });
      state.hazards.bananas.push({ x: state.karts[0].x - 90, y: state.karts[0].y + 40, owner: 1, age: 3 });
      state.banner = 'ROCKET AWAY!';
      state.bannerTime = state.time;
    } else if (name === 'drift') {
      run(34);
      var p = state.karts[0];
      p.drift = 1;
      p.driftCharge = 1;
      p.boost = 1.2;
      p.item = 'turbo';
      state.banner = 'DRIFT TURBO!';
      state.bannerTime = state.time;
    } else if (name === 'finish') {
      // Simulate the full race: player AI is strong, items fly, 3 laps run.
      state.karts[0].aiSkill = 1.02;
      var guard = 0;
      while (state.phase !== 'results' && guard++ < 60 * 420) {
        NK.Race.stepRace(state, demoInputs(), dt);
        if (state.phase === 'grid') NK.Race.startCountdown(state);
        if (state.karts[0].item && guard % 240 === 0) NK.Items.useItem(state, state.karts[0]);
      }
      state.shotZoom = 0.34;
    }
    NK.Timing.updatePlaces(state);
  }

  if (shot) stageShot(shot);

  var last = performance.now();
  var accumulator = 0;
  var STEP = 1 / 60;

  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!shot) {
      accumulator += dt;
      while (accumulator >= STEP) {
        var inputs = NK.Input.read();
        if (inputs.pressed) NK.Sfx.ensure();
        if (inputs.restart) {
          state = NK.Race.createRace(20261222 + Math.floor(now % 100000));
        } else if (state.phase === 'results' && inputs.useItem) {
          state = NK.Race.createRace(20261222 + Math.floor(now % 100000));
        } else {
          NK.Race.stepRace(state, inputs, STEP);
        }
        accumulator -= STEP;
      }
      var player = state.karts[0];
      NK.Sfx.engine((player.speed || 0) / NK.Physics.TUNING.boostTop, state.phase === 'race');
    }
    NK.Render.drawWorld(ctx, state);
    NK.Hud.drawHud(ctx, state);
  }
  requestAnimationFrame(frame);

  // Exposed for play-testing in the console; not used by the game itself.
  window.NeonOrchardGP = { state: function () { return state; } };
})();
