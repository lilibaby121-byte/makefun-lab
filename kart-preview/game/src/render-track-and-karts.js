// render-track-and-karts.js — draws the orchard circuit and every kart in it.
// One clear job: world -> pixels. No game rules live here.
(function () {
  'use strict';
  var NK = (window.NeonKart = window.NeonKart || {});
  var W = 1280, H = 720;

  function cameraFor(state) {
    var p = state.karts[0];
    var look = 130;
    var cx = p.x + Math.cos(p.angle) * look;
    var cy = p.y + Math.sin(p.angle) * look;
    if (state.phase === 'grid' || state.phase === 'countdown') {
      var g = NK.Track.pointAt(NK.Track.startFrac - 0.012, 0);
      cx = g.x + 40; cy = g.y - 10;
    }
    var zoom = state.phase === 'results' ? 0.34 : 0.78;
    if (state.phase === 'grid' || state.phase === 'countdown') zoom = 0.66;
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

  function drawGrass(ctx, cam) {
    ctx.fillStyle = '#69a84f';
    ctx.fillRect(cam.x - W / cam.zoom, cam.y - H / cam.zoom, 2 * W / cam.zoom, 2 * H / cam.zoom);
    // Mown stripes across the orchard.
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    for (var x = -400; x < 3200; x += 260) ctx.fillRect(x, -400, 130, 2600);
    // Creek through the S-bend infield.
    ctx.strokeStyle = '#4fa8c9';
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
    ctx.strokeStyle = '#c9a166';
    ctx.lineWidth = s.half * 2;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(s.ax, s.ay); ctx.lineTo(s.bx, s.by); ctx.stroke();
    ctx.strokeStyle = 'rgba(120,84,40,0.5)';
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

  function drawTrees(ctx) {
    NK.Track.trees.forEach(function (t) {
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath(); ctx.ellipse(t.x + 10, t.y + 14, t.r, t.r * 0.55, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = t.hue > 0.5 ? '#3e7d3a' : '#4c8f42';
      ctx.beginPath(); ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = t.hue > 0.5 ? '#57a04b' : '#66b356';
      ctx.beginPath(); ctx.arc(t.x - t.r * 0.28, t.y - t.r * 0.3, t.r * 0.68, 0, Math.PI * 2); ctx.fill();
      // Orchard fruit dots.
      ctx.fillStyle = '#ffb02e';
      for (var i = 0; i < 5; i++) {
        var a = t.hue * 9 + i * 1.37;
        ctx.beginPath();
        ctx.arc(t.x + Math.cos(a) * t.r * 0.55, t.y + Math.sin(a) * t.r * 0.55, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  function drawItemBoxes(ctx, time) {
    NK.Track.itemRows.forEach(function (row) {
      row.forEach(function (box, i) {
        if (box.taken > 0) return;
        var bob = Math.sin(time * 3.4 + i * 1.3 + box.x * 0.01) * 5;
        ctx.save();
        ctx.translate(box.x, box.y + bob);
        ctx.rotate(Math.sin(time * 2 + i) * 0.16);
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.fillRect(-24, 16, 48, 10);
        var grad = ctx.createLinearGradient(-26, -26, 26, 26);
        grad.addColorStop(0, '#7de3ff');
        grad.addColorStop(0.55, '#3a9bdc');
        grad.addColorStop(1, '#ff7ad9');
        ctx.fillStyle = grad;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.roundRect(-26, -26, 52, 52, 10);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 36px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('?', 0, 2);
        ctx.restore();
      });
    });
  }

  function drawHazards(ctx, time) {
    ctx.font = '34px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // Bananas drawn as a peel, readable before you hit it.
    NK._hazardsRef.bananas.forEach(function (b) {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.strokeStyle = '#ffe14d';
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      for (var i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(0, 8);
        ctx.quadraticCurveTo(i * 18, -4, i * 24, -20);
        ctx.stroke();
      }
      ctx.fillStyle = '#fff7ae';
      ctx.beginPath(); ctx.arc(0, 8, 8, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    });
    NK._hazardsRef.rockets.forEach(function (r) {
      ctx.save();
      ctx.translate(r.x, r.y);
      ctx.rotate(r.angle);
      var flame = 16 + Math.sin(time * 40) * 7;
      ctx.fillStyle = '#ff8a3c';
      ctx.beginPath();
      ctx.moveTo(-18, -8); ctx.lineTo(-18 - flame, 0); ctx.lineTo(-18, 8);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#f2f4f8';
      ctx.beginPath(); ctx.roundRect(-20, -11, 42, 22, 10); ctx.fill();
      ctx.fillStyle = '#e8453c';
      ctx.beginPath(); ctx.moveTo(22, -11); ctx.lineTo(38, 0); ctx.lineTo(22, 11); ctx.closePath(); ctx.fill();
      ctx.fillRect(-20, -20, 12, 9);
      ctx.fillRect(-20, 11, 12, 9);
      ctx.restore();
    });
  }

  function drawKart(ctx, kart, time) {
    ctx.save();
    ctx.translate(kart.x, kart.y);
    // Contact shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath(); ctx.ellipse(5, 9, 34, 20, kart.angle, 0, Math.PI * 2); ctx.fill();
    ctx.rotate(kart.angle + (kart.spin > 0 ? kart.spinAngle : 0));

    // Boost flames read instantly from behind the kart.
    if (kart.boost > 0 || kart.star > 0) {
      var flame = 30 + Math.sin(time * 42 + kart.id) * 12;
      ctx.fillStyle = kart.star > 0 ? '#ffd94d' : '#57c8ff';
      ctx.beginPath();
      ctx.moveTo(-26, -12); ctx.lineTo(-26 - flame, 0); ctx.lineTo(-26, 12);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(-26, -6); ctx.lineTo(-26 - flame * 0.55, 0); ctx.lineTo(-26, 6);
      ctx.closePath(); ctx.fill();
    }
    // Drift smoke.
    if (kart.drift) {
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      [-14, 14].forEach(function (side) {
        ctx.beginPath(); ctx.arc(-26, side, 10 + kart.driftCharge * 9, 0, Math.PI * 2); ctx.fill();
      });
      if (kart.driftCharge >= 0.45) {
        ctx.fillStyle = kart.driftCharge >= 1 ? '#ff7ad9' : '#57c8ff';
        ctx.beginPath(); ctx.arc(-30, 0, 8, 0, Math.PI * 2); ctx.fill();
      }
    }
    // Wheels.
    ctx.fillStyle = '#151a24';
    [[18, -21], [18, 21], [-18, -22], [-18, 22]].forEach(function (w) {
      ctx.beginPath(); ctx.roundRect(w[0] - 10, w[1] - 7, 20, 14, 5); ctx.fill();
    });
    // Body: nose, cockpit, rear wing — distinct colour per racer.
    ctx.fillStyle = kart.color;
    ctx.strokeStyle = kart.dark;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(34, 0);
    ctx.quadraticCurveTo(30, -17, 8, -19);
    ctx.lineTo(-24, -19);
    ctx.quadraticCurveTo(-32, 0, -24, 19);
    ctx.lineTo(8, 19);
    ctx.quadraticCurveTo(30, 17, 34, 0);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f7f3e8';
    ctx.beginPath(); ctx.roundRect(6, -8, 22, 16, 7); ctx.fill();
    ctx.fillStyle = kart.dark;
    ctx.beginPath(); ctx.roundRect(-34, -24, 10, 48, 4); ctx.fill();
    // Driver helmet.
    ctx.fillStyle = '#f2f4f8';
    ctx.beginPath(); ctx.arc(-6, 0, 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = kart.color;
    ctx.beginPath(); ctx.arc(-6, 0, 12, Math.PI * 0.7, Math.PI * 1.5); ctx.fill();
    ctx.fillStyle = '#1d2742';
    ctx.beginPath(); ctx.roundRect(0, -8, 8, 16, 4); ctx.fill();
    ctx.restore();

    // Shield bubble and star sparkle sit above the kart, unrotated.
    if (kart.shield > 0) {
      ctx.strokeStyle = 'rgba(79,195,247,0.9)';
      ctx.fillStyle = 'rgba(79,195,247,0.16)';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(kart.x, kart.y, 46, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    if (kart.star > 0) {
      ctx.fillStyle = '#ffd94d';
      ctx.font = 'bold 30px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('★', kart.x, kart.y - 48 + Math.sin(time * 8) * 4);
    }
    // Name plate: the player is tagged YOU, rivals carry their names.
    ctx.font = 'bold 19px system-ui, sans-serif';
    ctx.textAlign = 'center';
    var label = kart.isPlayer ? '▼ YOU' : kart.name;
    var w = ctx.measureText(label).width + 18;
    ctx.fillStyle = kart.isPlayer ? 'rgba(255,217,77,0.95)' : 'rgba(16,24,38,0.72)';
    ctx.beginPath(); ctx.roundRect(kart.x - w / 2, kart.y - 72, w, 27, 8); ctx.fill();
    ctx.fillStyle = kart.isPlayer ? '#1d2742' : '#ffffff';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, kart.x, kart.y - 58);
  }

  function drawWorld(ctx, state) {
    var cam = cameraFor(state);
    NK._hazardsRef = state.hazards;
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);
    drawGrass(ctx, cam);
    drawShortcut(ctx);
    ribbon(ctx, NK.Track.roadHalf + 16, '#8a8f98');   // shoulder
    drawKerbs(ctx);
    ribbon(ctx, NK.Track.roadHalf, '#3c4353');          // asphalt
    drawRoadMarkings(ctx);
    drawBoostPads(ctx, state.time);
    drawStartLineAndGantry(ctx);
    drawItemBoxes(ctx, state.time);
    drawHazards(ctx, state.time);
    // Karts sorted by y so overlaps read correctly.
    state.karts.slice().sort(function (a, b) { return a.y - b.y; })
      .forEach(function (kart) { drawKart(ctx, kart, state.time); });
    drawTrees(ctx);
    ctx.restore();
    return cam;
  }

  NK.Render = { drawWorld: drawWorld, W: W, H: H };
})();
