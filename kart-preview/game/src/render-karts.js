// render-karts.js — every kart body, wheels, wings, helmet and name plate.
// One clear job: draw karts and count their base parts. No game rules.
(function () {
  'use strict';
  var NK = (window.NeonKart = window.NeonKart || {});
  var W = 1280, H = 720;

  function drawKart(ctx, kart, time) {
    ctx.save();
    ctx.translate(kart.x, kart.y);
    // Contact shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath(); ctx.ellipse(5, 9, 34, 20, kart.angle, 0, Math.PI * 2); ctx.fill();
    ctx.rotate(kart.angle + (kart.spin > 0 ? kart.spinAngle : 0));
    ctx.scale(1.25, 1.25); // body 72x48 world units: >=58x36 px on the grid
    var parts = 0; // base parts only: 4 wheels, body, nose, front/rear wing, cockpit, helmet, visor, stripe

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
    [[18, -21], [18, 21], [-18, -22], [-18, 22]].forEach(function (w) { parts++;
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
    ctx.closePath(); ctx.fill(); ctx.stroke(); parts++; // body
    ctx.fillStyle = kart.dark;
    ctx.beginPath(); ctx.roundRect(28, -23, 10, 46, 4); ctx.fill(); parts++; // front wing
    ctx.fillStyle = '#f7f3e8';
    ctx.beginPath(); ctx.roundRect(6, -8, 22, 16, 7); ctx.fill(); parts++; // nose plate
    ctx.fillStyle = kart.dark;
    ctx.beginPath(); ctx.roundRect(-34, -24, 10, 48, 4); ctx.fill(); parts++; // rear wing
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-20, -3, 34, 6); parts++; // racing stripe
    // Driver helmet.
    ctx.fillStyle = '#f2f4f8';
    ctx.beginPath(); ctx.arc(-6, 0, 12, 0, Math.PI * 2); ctx.fill(); parts++; // helmet
    ctx.fillStyle = kart.color;
    ctx.beginPath(); ctx.arc(-6, 0, 12, Math.PI * 0.7, Math.PI * 1.5); ctx.fill();
    ctx.fillStyle = '#1d2742';
    ctx.beginPath(); ctx.roundRect(0, -8, 8, 16, 4); ctx.fill(); parts++; // visor
    ctx.fillStyle = kart.dark;
    ctx.beginPath(); ctx.roundRect(-18, -10, 14, 20, 5); ctx.fill(); parts++; // cockpit
    NK.stats = NK.stats || {};
    NK.stats.partsByKart = NK.stats.partsByKart || {};
    NK.stats.partsByKart[kart.id] = parts;
    if (kart.isPlayer) NK.stats.partsPerKart = parts;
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
    ctx.beginPath(); ctx.roundRect(kart.x - w / 2, kart.y - 88, w, 27, 8); ctx.fill();
    ctx.fillStyle = kart.isPlayer ? '#1d2742' : '#ffffff';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, kart.x, kart.y - 74);
  }
  function drawKarts(ctx, state) {
    state.karts.slice().sort(function (a, b) { return a.y - b.y; })
      .forEach(function (kart) { drawKart(ctx, kart, state.time); });
  }

  NK.RenderKarts = { drawKarts: drawKarts };
})();
