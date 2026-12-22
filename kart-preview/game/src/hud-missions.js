// hud-missions.js — M1-M5 mission checklist, the eighth HUD region.
// One clear job: five race goals with live done/open state on screen.
(function () {
  'use strict';
  var NK = (window.NeonKart = window.NeonKart || {});
  var region = { name: 'missions', x: 18, y: 326, w: 196, h: 228 };
  function missions(state) {
    var p = state.karts[0];
    return [
      { id: 'M1', label: 'PODIUM TOP 3', done: p.finished && p.place <= 3 },
      { id: 'M2', label: 'DRIFT TURBO', done: p.driftCharge >= 0.45 || p.boost > 0 },
      { id: 'M3', label: 'USE AN ITEM', done: !!p.item || state.hazards.rockets.length > 0 },
      { id: 'M4', label: 'ICE SHORTCUT', done: p.surface === 'icecut' },
      { id: 'M5', label: 'FINISH 3 LAPS', done: !!p.finished }
    ];
  }
  function drawMissions(ctx, state) {
    NK.Hud.panel(ctx, region.x, region.y, region.w, region.h, 0.72);
    NK.Hud.text(ctx, 'MISSIONS', region.x + 18, region.y + 24, 17, '#8fb7e8');
    missions(state).forEach(function (m, i) {
      var y = region.y + 58 + i * 34;
      NK.Hud.text(ctx, (m.done ? '✓ ' : '○ ') + m.id + ' ' + m.label,
        region.x + 16, y, 16, m.done ? '#7dff9a' : '#ffffff');
    });
  }
  NK.Missions = { region: region, missions: missions, drawMissions: drawMissions };
})();
