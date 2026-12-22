// race-state.js — one race: grid, countdown, racing, finish, results.
// One clear job: own the state and advance it one fixed step at a time.
(function () {
  'use strict';
  var NK = (window.NeonKart = window.NeonKart || {});

  var ROSTER = [
    { name: 'YOU',    color: '#ffd94d', dark: '#b8860b', player: true },
    { name: 'Frost',  color: '#57c8ff', dark: '#2a7fb8' },
    { name: 'Ember',  color: '#ff8a3c', dark: '#b85a1e' },
    { name: 'Pine',   color: '#3ecf8e', dark: '#1f8a5c' },
    { name: 'Aurora', color: '#ff7ad9', dark: '#b84a99' }
  ];
  // Grid order 2-2-1: player starts 5th and earns the comeback.
  var GRID_ORDER = [1, 2, 3, 4, 0];
  var AI_SKILL = [1, 0.965, 0.95, 0.94, 0.925];

  function seededRandom(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function createRace(seed) {
    var state = {
      phase: 'grid',           // grid -> lights -> go -> racing -> results
      phaseTime: 0, phaseLog: [{ phase: 'grid', at: 0 }],
      time: 0, raceTime: 0, countdown: 2.4,
      karts: [], ranked: [], finishOrder: [],
      hazards: NK.Hazards.makeHazards(),
      banner: '', bannerTime: -10,
      rnd: seededRandom(seed || 20261222),
      events: []
    };
    // Reset item boxes for a fresh race.
    NK.Track.itemRows.forEach(function (row) {
      row.forEach(function (box) { box.taken = 0; });
    });
    GRID_ORDER.forEach(function (rosterIndex, slot) {
      var r = ROSTER[rosterIndex];
      var kart = NK.Physics.makeKart(rosterIndex, r.name, r.color, r.dark, r.player, slot);
      kart.aiSkill = AI_SKILL[slot];
      kart.aiOffset = (slot % 2 === 0 ? -1 : 1) * (18 + slot * 5);
      kart.progress = -[64, 64, 146, 146, 228][slot] / NK.Track.lapLength - slot * 0.00001;
      kart.raceDist = kart.progress * NK.Track.lapLength;
      kart.place = slot + 1;
      state.karts[rosterIndex] = kart;
    });
    NK.Timing.updatePlaces(state);
    return state;
  }

  function setPhase(state, phase) {
    state.phase = phase;
    state.phaseTime = 0;
    state.phaseLog.push({ phase: phase, at: state.time });
  }

  function startLights(state) {
    if (state.phase !== 'grid') return;
    setPhase(state, 'lights');
    state.countdown = 2.4; // three red lights, 0.8s apart, karts held
    state.lastBeep = 4;
  }

  // Advance the whole race by dt (fixed 1/60 from main). playerInputs come from
  // the keyboard/mouse, or from the demo driver in screenshot mode.
  function stepRace(state, playerInputs, dt) {
    state.time += dt;
    state.phaseTime += dt;
    state.events = [];

    if (state.phase === 'grid') {
      // Tutorial grid holds at least 0.7s before any press starts the lights.
      if (state.phaseTime >= 0.7 && (playerInputs.pressed || playerInputs.useItem)) startLights(state);
      return;
    }
    if (state.phase === 'lights') {
      state.countdown -= dt;
      var beep = Math.ceil(state.countdown);
      if (beep !== state.lastBeep && beep >= 0) {
        state.lastBeep = beep;
        NK.Sfx.countBeep(beep === 0);
      }
      if (state.countdown <= 0) {
        setPhase(state, 'go'); // green lights, karts released for 0.8s of GO
        state.raceTime = 0;
        state.banner = 'GO!';
        state.bannerTime = state.time;
        state.karts.forEach(function (k) { k.lapStart = 0; });
      }
      return;
    }
    if (state.phase === 'go' && state.phaseTime >= 0.8) setPhase(state, 'racing');
    if (state.phase === 'results') {
      // Winners keep rolling slowly behind the results card.
      state.karts.forEach(function (kart) {
        NK.Physics.stepKart(kart, { throttle: 0.4, steer: 0, drift: false }, dt, true);
        NK.Timing.updateProgress(state, kart);
      });
      return;
    }

    // Racing.
    state.raceTime += dt;
    var player = state.karts[0];
    if (playerInputs.useItem && !player.finished) {
      var used = NK.Items.useItem(state, player);
      if (used === 'turbo' || used === 'star') NK.Sfx.boost();
    }
    state.karts.forEach(function (kart) {
      var inputs;
      if (kart.isPlayer) {
        inputs = player.finished
          ? NK.AI.driveAI(state, kart, dt)
          : { throttle: playerInputs.throttle, steer: playerInputs.steer, drift: playerInputs.drift };
      } else {
        inputs = NK.AI.driveAI(state, kart, dt);
      }
      var hadItem = !!kart.item;
      NK.Physics.stepKart(kart, inputs, dt, true);
      if (kart.justBoosted) {
        kart.justBoosted = false;
        if (kart.isPlayer) NK.Sfx.boost();
      }
      if (!hadItem && kart.item && kart.isPlayer) NK.Sfx.itemReady();
    });
    for (var i = 0; i < state.karts.length; i++) {
      for (var j = i + 1; j < state.karts.length; j++) {
        NK.Physics.collideKarts(state.karts[i], state.karts[j]);
      }
    }
    state.karts.forEach(function (kart) { NK.Timing.updateProgress(state, kart); });
    NK.Timing.updatePlaces(state);

    var pickupEvents = NK.Items.stepItemBoxes(state, dt, state.rnd);
    pickupEvents.forEach(function (e) { if (e.kart.isPlayer) NK.Sfx.pickup(); });
    var hitEvents = NK.Hazards.stepHazards(state, dt);
    hitEvents.forEach(function (e) {
      if (e.result === 'spin') NK.Sfx.hit();
      if (e.result === 'shield' && e.kart.isPlayer) NK.Sfx.shieldPop();
      if (e.kart.isPlayer && e.result === 'spin') {
        state.banner = e.by === 'rocket' ? 'ROCKET HIT!' : 'BANANA SLIP!';
        state.bannerTime = state.time;
      }
    });
    state.events = pickupEvents.concat(hitEvents);

    // Race ends when the player finishes (rivals keep their live places), or
    // when every kart is home.
    if (player.finished && (state.phase === 'racing' || state.phase === 'go')) {
      setPhase(state, 'results');
      NK.Sfx.finish();
    }
  }

  NK.Race = { createRace: createRace, stepRace: stepRace, startLights: startLights, ROSTER: ROSTER };
})();
