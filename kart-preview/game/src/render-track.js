// render-track.js — snowfield, ice road, kerbs, start gantry, boost pads.
// One clear job: draw the circuit surface. No karts, no game rules.
(function () {
  'use strict';
  var NK = (window.NeonKart = window.NeonKart || {});
  var W = 1280, H = 720;

  function cameraFor(state) {
    var p = state.karts[0];
    var look = 130;
    var cx = p.x + Math.cos(p.angle) * look;
    var cy = p.y + Math.sin(p.angle) * look;
    if (['grid','lights','go'].indexOf(state.phase) >= 0) {
      var g = NK.Track.pointAt(NK.Track.startFrac - 0.012, 0);
      cx = g.x + 40; cy = g.y - 10;
    }
    var zoom = state.phase === 'results' ? 0.34 : 0.78;
    if (['grid','lights','go'].indexOf(state.phase) >= 0) zoom = 0.85;
    if (state.shotZoom) zoom = state.shotZoom;
    return { x: cx, y: cy, zoom: zoom };
  }

  function ribbon(ctx, half, style) {
    var line = NK.Track.LINE;
    ctx.beginPath();
    for (var i = 0; i < line.length; i += 3) {
      var p = line[i];
      var x = p.x + p.nx * half, y = p.y + p.ny * half;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    for (var j = line.length - 1; j >= 0; j -= 3) {
      var q = line[j];
      ctx.lineTo(q.x - q.nx * half, q.y - q.ny * half);
    }
    ctx.closePath();
    ctx.fillStyle = style;
    ctx.fill('evenodd');
  }

  function drawSnowfield(ctx, cam) {
    ctx.fillStyle = '#e9f2f9';
    ctx.fillRect(cam.x - W / cam.zoom, cam.y - H / cam.zoom, 2 * W / cam.zoom, 2 * H / cam.zoom);
    // Wind-packed snow stripes across the snowfield.
    ctx.fillStyle = 'rgba(140,180,215,0.14)';
    for (var x = -400; x < 3200; x += 260) ctx.fillRect(x, -400, 130, 2600);
    // Frozen creek through the S-bend infield.
    ctx.strokeStyle = '#a8d4ec';
    ctx.lineWidth = 54;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(760, 1080);
    ctx.bezierCurveTo(1120, 900, 1240, 1180, 1680, 1020);
    ctx.bezierCurveTo(1980, 920, 2080, 1120, 2380, 980);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 8;
    ctx.stroke();
  }

  function drawShortcut(ctx) {
    var s = NK.Track.shortcut;
    ctx.strokeStyle = '#d7e6f2';
    ctx.lineWidth = s.half * 2;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(s.ax, s.ay); ctx.lineTo(s.bx, s.by); ctx.stroke();
    ctx.strokeStyle = 'rgba(90,130,165,0.55)';
    ctx.lineWidth = 6;
    ctx.setLineDash([26, 30]);
    ctx.beginPath(); ctx.moveTo(s.ax, s.ay); ctx.lineTo(s.bx, s.by); ctx.stroke();
    ctx.setLineDash([]);
  }

  function drawKerbs(ctx) {
    var line = NK.Track.LINE, half = NK.Track.roadHalf;
    for (var i = 0; i < line.length; i += 6) {
      var p = line[i], q = line[(i + 6) % line.length];
      ctx.strokeStyle = (Math.floor(i / 6) % 2 === 0) ? '#e8453c' : '#f7f3e8';
      ctx.lineWidth = 17;
      ctx.beginPath();
      ctx.moveTo(p.x + p.nx * (half + 7), p.y + p.ny * (half + 7));
      ctx.lineTo(q.x + q.nx * (half + 7), q.y + q.ny * (half + 7));
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(p.x - p.nx * (half + 7), p.y - p.ny * (half + 7));
      ctx.lineTo(q.x - q.nx * (half + 7), q.y - q.ny * (half + 7));
      ctx.stroke();
    }
  }

  function drawRoadMarkings(ctx) {
    var line = NK.Track.LINE;
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 6;
    ctx.setLineDash([34, 40]);
    ctx.beginPath();
    for (var i = 0; i < line.length; i += 4) {
      var p = line[i];
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function drawStartLineAndGantry(ctx) {
    var p = NK.Track.pointAt(NK.Track.startFrac, 0);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    var half = NK.Track.roadHalf, cell = 22;
    for (var r = 0; r < 3; r++) {
      for (var c = 0; c < Math.floor(half * 2 / cell); c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#151a24' : '#f7f3e8';
        ctx.fillRect(-cell * 1.5 + r * cell, -half + c * cell, cell, cell);
      }
    }
    // Gantry posts and a slim neon banner spanning just the road.
    ctx.fillStyle = '#2b3550';
    ctx.fillRect(-10, -half - 34, 20, 34);
    ctx.fillRect(-10, half, 20, 34);
    ctx.fillStyle = 'rgba(29,39,66,0.92)';
    ctx.fillRect(-24, -half - 6, 48, half * 2 + 12);
    ctx.fillStyle = '#ffd94d';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.save();
    ctx.rotate(Math.PI / 2);
    ctx.fillText('★ FINISH ★', 0, 0);
    ctx.restore();
    ctx.restore();
  }

  function drawBoostPads(ctx, time) {
    NK.Track.boostPads.forEach(function (pad) {
      ctx.save();
      ctx.translate(pad.x, pad.y);
      ctx.rotate(pad.angle);
      var pulse = 0.75 + 0.25 * Math.sin(time * 6);
      ctx.fillStyle = 'rgba(255,176,46,' + (0.3 * pulse).toFixed(3) + ')';
      ctx.fillRect(-46, -NK.Track.roadHalf + 16, 92, NK.Track.roadHalf * 2 - 32);
      ctx.fillStyle = '#fff3c4';
      for (var i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 30 - 14, -58);
        ctx.lineTo(i * 30 + 16, 0);
        ctx.lineTo(i * 30 - 14, 58);
        ctx.lineTo(i * 30 - 2, 0);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    });
  }
  function drawTrack(ctx, state) {
    drawSnowfield(ctx, cameraFor(state));
    drawShortcut(ctx);
    ribbon(ctx, NK.Track.roadHalf + 16, '#c3d5e4');   // snow shoulder
    drawKerbs(ctx);
    ribbon(ctx, NK.Track.roadHalf, '#8fc3de');          // ice road
    drawRoadMarkings(ctx);
    drawBoostPads(ctx, state.time);
    drawStartLineAndGantry(ctx);
  }

  NK.RenderTrack = { cameraFor: cameraFor, drawTrack: drawTrack, W: W, H: H };
})();
