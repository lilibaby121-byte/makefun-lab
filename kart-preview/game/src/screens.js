// screens.js — grid tutorial, start lights, GO, and the results card.
// One clear job: full-screen race phases. Panels live in hud-panels.js.
(function () {
  'use strict';
  var NK = (window.NeonKart = window.NeonKart || {});
  var W = 1280, H = 720;

  function drawStartSequence(ctx, state) {
    if (['grid', 'lights', 'go'].indexOf(state.phase) < 0) return;
    if (state.phase === 'grid') NK.stats.tutorialShown = true;
    var n = Math.ceil(state.countdown);
    var panel = NK.Hud.panel, text = NK.Hud.text;
    panel(ctx, W / 2 - 330, 92, 660, 104, 0.78);
    text(ctx, 'ON THE GRID — 5 KARTS', W / 2 - 40, 124, 30, '#ffffff', 'center');
    text(ctx, '3 laps on ice. Grab ? boxes for comebacks.',
      W / 2 - 40, 160, 19, '#cfe3ff', 'center', 'normal');
    // Start lights, inside the panel so the grid stays visible.
    for (var i = 0; i < 3; i++) {
      var litCount = state.phase === 'go' ? 0 : (state.countdown > 1.6 ? 1 : (state.countdown > 0.8 ? 2 : 3));
      var lit = state.phase === 'lights' && i < litCount;
      ctx.fillStyle = state.phase === 'go' ? '#3ddc68' : (lit ? '#e8453c' : 'rgba(255,255,255,0.2)');
      ctx.beginPath(); ctx.arc(W / 2 + 196 + i * 44, 144, 17, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.stroke();
    }
    if (state.phase === 'lights') {
      text(ctx, String(Math.max(1, n)), W / 2 + 238, 104, 44, '#ffffff', 'center');
    } else if (state.phase === 'go') {
      text(ctx, 'GO!', W / 2 + 238, 104, 44, '#3ddc68', 'center');
    } else {
      text(ctx, 'TUTORIAL: WASD drive · SHIFT drift · E item — press any key', W / 2, 232, 26, '#ffd94d', 'center');
    }
  }

  function drawResults(ctx, state) {
    if (state.phase !== 'results') return;
    var panel = NK.Hud.panel, text = NK.Hud.text;
    ctx.fillStyle = 'rgba(10,16,29,0.55)';
    ctx.fillRect(0, 0, W, H);
    panel(ctx, W / 2 - 360, 74, 720, 572, 0.92);
    var player = state.karts[0];
    var won = player.place === 1;
    text(ctx, won ? '🏆 YOU WIN THE SNOWFIELD ICE GP!' : 'FINISH — ' + NK.Timing.ordinal(player.place) + ' PLACE',
      W / 2, 128, 42, won ? '#ffd94d' : '#ffffff', 'center');
    text(ctx, '3 laps · your time ' + NK.Timing.formatTime(player.finishTime || state.raceTime) +
      ' · best lap ' + NK.Timing.formatTime(player.bestLap || 0), W / 2, 168, 21, '#cfe3ff', 'center', 'normal');
    state.ranked.forEach(function (kart, i) {
      var y = 248 + i * 62;
      if (kart.isPlayer) {
        ctx.fillStyle = 'rgba(255,217,77,0.92)';
        ctx.beginPath(); ctx.roundRect(W / 2 - 320, y - 20, 640, 40, 10); ctx.fill();
      }
      ctx.fillStyle = kart.color;
      ctx.beginPath(); ctx.roundRect(W / 2 - 300, y - 13, 26, 26, 6); ctx.fill();
      var ink = kart.isPlayer ? '#1d2742' : '#ffffff';
      text(ctx, (i + 1) + '.  ' + (kart.isPlayer ? 'YOU' : kart.name), W / 2 - 258, y, 26, ink);
      var detail = kart.finished
        ? NK.Timing.formatTime(kart.finishTime)
        : 'LAP ' + kart.lap + ' / ' + NK.Timing.TOTAL_LAPS;
      text(ctx, detail, W / 2 + 300, y, 24, ink, 'right');
      if (i === 0) text(ctx, '★', W / 2 + 210, y, 26, '#ffd94d', 'center');
    });
    text(ctx, 'Press R or click to race again', W / 2, 606, 24, '#ffd94d', 'center');
  }
  function drawScreens(ctx, state) {
    drawStartSequence(ctx, state);
    drawResults(ctx, state);
  }

  NK.Screens = { drawScreens: drawScreens };
})();
