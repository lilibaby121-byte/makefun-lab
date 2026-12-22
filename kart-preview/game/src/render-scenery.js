// render-scenery.js — snow pines, item boxes and live hazards.
// One clear job: draw trackside objects. No karts, no game rules.
(function () {
  'use strict';
  var NK = (window.NeonKart = window.NeonKart || {});
  var W = 1280, H = 720;

  function drawPines(ctx) {
    NK.Track.pines.forEach(function (t) {
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath(); ctx.ellipse(t.x + 10, t.y + 14, t.r, t.r * 0.55, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = t.hue > 0.5 ? '#1f4d4a' : '#265c55';
      ctx.beginPath(); ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = t.hue > 0.5 ? '#2e6b62' : '#357a6e';
      ctx.beginPath(); ctx.arc(t.x - t.r * 0.28, t.y - t.r * 0.3, t.r * 0.68, 0, Math.PI * 2); ctx.fill();
      // Snow clumps on the pine canopy.
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      for (var i = 0; i < 5; i++) {
        var a = t.hue * 9 + i * 1.37;
        ctx.beginPath();
        ctx.arc(t.x + Math.cos(a) * t.r * 0.55, t.y + Math.sin(a) * t.r * 0.55, 3, 0, Math.PI * 2);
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
  function drawScenery(ctx, state) {
    NK._hazardsRef = state.hazards;
    drawItemBoxes(ctx, state.time);
    drawHazards(ctx, state.time);
    drawPines(ctx);
  }

  NK.RenderScenery = { drawScenery: drawScenery };
})();
