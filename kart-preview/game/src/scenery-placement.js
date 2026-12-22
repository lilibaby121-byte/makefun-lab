// scenery-placement.js — fixed-seed snow pine placement off the road.
// One clear job: deterministic scenery positions, same every run.
(function () {
  'use strict';
  var NK = window.NeonKart;
  // Snow pines and signs, placed once with a fixed seed so every run matches.
  function seededScatter(count, seed) {
    var s = seed >>> 0, out = [];
    function rnd() { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }
    var guard = 0;
    while (out.length < count && guard++ < count * 40) {
      var x = 120 + rnd() * 2440, y = 120 + rnd() * 1560;
      var near = NK.Track.nearest(x, y, Math.floor(rnd() * NK.Track.LINE.length));
      // Full search for scenery placement only (done once at load).
      var minD = Infinity;
      for (var i = 0; i < NK.Track.LINE.length; i += 6) {
        var p = NK.Track.LINE[i], d = Math.hypot(p.x - x, p.y - y);
        if (d < minD) minD = d;
      }
      if (minD > NK.Track.roadHalf + 70 && NK.Track.shortcutDistance(x, y) > 110) {
        out.push({ x: x, y: y, r: 26 + rnd() * 30, hue: rnd(), near: near.index });
      }
    }
    return out;
  }

  NK.Track.pines = seededScatter(150, 20261222);
})();
