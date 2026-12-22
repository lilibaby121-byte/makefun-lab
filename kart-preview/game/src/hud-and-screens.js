// hud-and-screens.js — lap counter, position tower, item slot, minimap, results.
// One clear job: everything the driver reads that is not the track itself.
(function () {
  'use strict';
  var NK = (window.NeonKart = window.NeonKart || {});
  var W = 1280, H = 720;

  function panel(ctx, x, y, w, h, alpha) {
    ctx.fillStyle = 'rgba(13,20,34,' + (alpha || 0.78) + ')';
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 14); ctx.fill(); ctx.stroke();
  }

  function text(ctx, str, x, y, size, color, align, weight) {
    ctx.font = (weight || 'bold') + ' ' + size + 'px system-ui, sans-serif';
    ctx.fillStyle = color || '#ffffff';
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(str, x, y);
  }

  function drawTitleBar(ctx, state) {
    panel(ctx, 18, 16, 430, 64, 0.82);
    text(ctx, 'NEON ORCHARD GP', 38, 40, 30, '#ffd94d');
    text(ctx, '8 karts · 3 laps · items · drift turbo', 38, 66, 17, '#cfe3ff', 'left', 'normal');
    panel(ctx, W - 330, 16, 312, 64, 0.82);
    var player = state.karts[0];
    text(ctx, 'LAP ' + player.lap + ' / ' + NK.Timing.TOTAL_LAPS, W - 306, 40, 32, '#ffffff');
    text(ctx, 'TIME ' + NK.Timing.formatTime(state.raceTime) +
      '   BEST ' + NK.Timing.formatTime(player.bestLap || 0), W - 306, 66, 17, '#cfe3ff', 'left', 'normal');
  }

  function drawPositionTower(ctx, state) {
    panel(ctx, 18, 96, 196, 8 * 34 + 44, 0.72);
    text(ctx, 'POSITIONS', 36, 118, 17, '#8fb7e8');
    state.ranked.forEach(function (kart, i) {
      var y = 150 + i * 34;
      if (kart.isPlayer) {
        ctx.fillStyle = 'rgba(255,217,77,0.92)';
        ctx.beginPath(); ctx.roundRect(28, y - 15, 176, 30, 8); ctx.fill();
      }
      ctx.fillStyle = kart.color;
      ctx.beginPath(); ctx.roundRect(36, y - 9, 18, 18, 4); ctx.fill();
      var ink = kart.isPlayer ? '#1d2742' : '#ffffff';
      text(ctx, (i + 1) + '  ' + (kart.isPlayer ? 'YOU' : kart.name), 62, y, 19, ink);
      if (kart.finished) text(ctx, '✓', 196, y, 18, ink, 'right');
    });
  }

  function drawItemSlot(ctx, state) {
    var player = state.karts[0];
    panel(ctx, W - 218, H - 218, 200, 200, 0.8);
    text(ctx, 'ITEM  [E / click]', W - 118, H - 192, 16, '#8fb7e8', 'center');
    if (player.itemRoll > 0) {
      var keys = Object.keys(NK.Items.ITEMS);
      var spin = NK.Items.ITEMS[keys[Math.floor(state.time * 14) % keys.length]];
      text(ctx, spin.icon, W - 118, H - 128, 84, spin.color, 'center');
      text(ctx, 'ROLLING…', W - 118, H - 66, 20, '#ffffff', 'center');
    } else if (player.item) {
      var item = NK.Items.ITEMS[player.item];
      text(ctx, item.icon, W - 118, H - 128, 92, item.color, 'center');
      text(ctx, item.label, W - 118, H - 66, 26, '#ffffff', 'center');
    } else {
      text(ctx, '?', W - 118, H - 128, 84, 'rgba(255,255,255,0.35)', 'center');
      text(ctx, 'HIT A ? BOX', W - 118, H - 66, 19, '#cfe3ff', 'center');
    }
    if (player.shield > 0) text(ctx, 'SHIELD ' + player.shield.toFixed(0) + 's', W - 118, H - 38, 17, '#4fc3f7', 'center');
    if (player.star > 0) text(ctx, '★ STAR ' + player.star.toFixed(0) + 's', W - 118, H - 38, 17, '#ffd94d', 'center');
  }

  function drawSpeedAndDrift(ctx, state) {
    var player = state.karts[0];
    panel(ctx, 18, H - 150, 300, 132, 0.8);
    var kmh = Math.round(Math.abs(player.speed || 0) * 0.36);
    text(ctx, kmh + '', 42, H - 104, 58, player.boost > 0 ? '#57c8ff' : '#ffffff');
    text(ctx, 'km/h', 168, H - 92, 22, '#cfe3ff', 'left', 'normal');
    text(ctx, NK.Timing.ordinal(player.place) + ' of 8', 42, H - 58, 24, '#ffd94d');
    // Drift charge bar: blue at mini-turbo, pink at full charge.
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath(); ctx.roundRect(150, H - 70, 148, 16, 8); ctx.fill();
    if (player.driftCharge > 0) {
      ctx.fillStyle = player.driftCharge >= 1 ? '#ff7ad9' : (player.driftCharge >= 0.45 ? '#57c8ff' : '#ffd94d');
      ctx.beginPath(); ctx.roundRect(150, H - 70, 148 * player.driftCharge, 16, 8); ctx.fill();
    }
    text(ctx, 'DRIFT TURBO', 150, H - 34, 13, '#8fb7e8');
    if (player.surface === 'grass') text(ctx, 'GRASS — SLOW!', 42, H - 34, 17, '#9be15d');
    if (player.surface === 'dirt') text(ctx, 'SHORTCUT!', 42, H - 34, 17, '#e8c07a');
    if (player.boost > 0) text(ctx, 'BOOST!', 298, H - 34, 19, '#57c8ff', 'right');
  }

  function drawMinimap(ctx, state) {
    var x0 = W - 252, y0 = 96, w = 234, h = 168;
    panel(ctx, x0, y0, w, h, 0.72);
    function mapX(x) { return x0 + 14 + (x / 2700) * (w - 28); }
    function mapY(y) { return y0 + 14 + (y / 1850) * (h - 28); }
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 7;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    NK.Track.LINE.forEach(function (p, i) {
      if (i % 8) return;
      if (i === 0) ctx.moveTo(mapX(p.x), mapY(p.y)); else ctx.lineTo(mapX(p.x), mapY(p.y));
    });
    ctx.closePath(); ctx.stroke();
    var start = NK.Track.pointAt(NK.Track.startFrac, 0);
    ctx.fillStyle = '#ffd94d';
    ctx.fillRect(mapX(start.x) - 4, mapY(start.y) - 4, 8, 8);
    state.karts.forEach(function (kart) {
      ctx.fillStyle = kart.color;
      ctx.strokeStyle = kart.isPlayer ? '#ffffff' : 'rgba(0,0,0,0.4)';
      ctx.lineWidth = kart.isPlayer ? 3 : 1;
      ctx.beginPath();
      ctx.arc(mapX(kart.x), mapY(kart.y), kart.isPlayer ? 8 : 6, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    });
    text(ctx, 'TRACK', x0 + 16, y0 + h - 16, 13, '#8fb7e8');
  }

  function drawControlsStrip(ctx) {
    panel(ctx, 336, H - 58, 608, 42, 0.66);
    text(ctx, 'WASD / arrows drive · SHIFT drift · E or click item · R restart',
      W / 2, H - 37, 18, '#e8f1ff', 'center', 'normal');
  }

  function drawBanner(ctx, state) {
    if (!state.banner || state.time - state.bannerTime > 2.2) return;
    var a = Math.min(1, 2.2 - (state.time - state.bannerTime));
    ctx.globalAlpha = a;
    text(ctx, state.banner, W / 2, 150, 64, '#ffd94d', 'center');
    ctx.globalAlpha = 1;
  }

  function drawCountdown(ctx, state) {
    if (state.phase !== 'countdown' && state.phase !== 'grid') return;
    var n = Math.ceil(state.countdown);
    panel(ctx, W / 2 - 330, 92, 660, 104, 0.78);
    text(ctx, 'ON THE GRID — 8 KARTS', W / 2 - 40, 124, 30, '#ffffff', 'center');
    text(ctx, 'Cross the FINISH first after 3 laps. Grab ? boxes for comebacks.',
      W / 2 - 40, 160, 19, '#cfe3ff', 'center', 'normal');
    // Start lights, inside the panel so the grid stays visible.
    for (var i = 0; i < 3; i++) {
      var lit = state.phase === 'countdown' && n <= 3 - i;
      ctx.fillStyle = lit ? '#e8453c' : 'rgba(255,255,255,0.2)';
      ctx.beginPath(); ctx.arc(W / 2 + 196 + i * 44, 144, 17, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.stroke();
    }
    if (state.phase === 'countdown') {
      text(ctx, n > 0 ? String(n) : 'GO!', W / 2 + 238, 104, 44, n > 0 ? '#ffffff' : '#7ee787', 'center');
    } else {
      text(ctx, 'Press any key / click to start', W / 2, 232, 30, '#ffd94d', 'center');
    }
  }

  function drawResults(ctx, state) {
    if (state.phase !== 'results') return;
    ctx.fillStyle = 'rgba(10,16,29,0.55)';
    ctx.fillRect(0, 0, W, H);
    panel(ctx, W / 2 - 360, 74, 720, 572, 0.92);
    var player = state.karts[0];
    var won = player.place === 1;
    text(ctx, won ? '🏆 YOU WIN THE ORCHARD GP!' : 'FINISH — ' + NK.Timing.ordinal(player.place) + ' PLACE',
      W / 2, 128, 42, won ? '#ffd94d' : '#ffffff', 'center');
    text(ctx, '3 laps · your time ' + NK.Timing.formatTime(player.finishTime || state.raceTime) +
      ' · best lap ' + NK.Timing.formatTime(player.bestLap || 0), W / 2, 168, 21, '#cfe3ff', 'center', 'normal');
    state.ranked.forEach(function (kart, i) {
      var y = 222 + i * 44;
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

  function drawHud(ctx, state) {
    drawTitleBar(ctx, state);
    drawPositionTower(ctx, state);
    drawMinimap(ctx, state);
    drawItemSlot(ctx, state);
    drawSpeedAndDrift(ctx, state);
    drawControlsStrip(ctx);
    drawBanner(ctx, state);
    drawCountdown(ctx, state);
    drawResults(ctx, state);
  }

  NK.Hud = { drawHud: drawHud };
})();
