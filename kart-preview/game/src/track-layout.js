// track-layout.js — the Neon Orchard circuit: centreline, grid, item rows, shortcut.
// One clear job: describe where the road is. Physics and rendering both read this.
(function () {
  'use strict';
  var NK = (window.NeonKart = window.NeonKart || {});

  // Control points of the closed loop, clockwise from the start straight (bottom).
  // A long start straight, a sweeping right, an orchard hairpin, an S-bend over
  // the creek, then a fast left back onto the straight. World units are pixels.
  var CONTROL = [
    [420, 1420], [980, 1460], [1560, 1440], [2050, 1330], [2320, 1080],
    [2280, 760], [1960, 560], [1620, 640], [1420, 430], [1080, 300],
    [700, 360], [470, 620], [560, 920], [380, 1160]
  ];
  var ROAD_HALF = 118;          // half the asphalt width
  var SAMPLES = 720;            // centreline samples around the whole lap

  function catmull(p0, p1, p2, p3, t) {
    var t2 = t * t, t3 = t2 * t;
    return [
      0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t +
        (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
        (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
      0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t +
        (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
        (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
    ];
  }

  // Build the sampled centreline once: position, heading and left normal per sample.
  function buildCentreline() {
    var pts = [], n = CONTROL.length, per = Math.floor(SAMPLES / n);
    for (var i = 0; i < n; i++) {
      var p0 = CONTROL[(i + n - 1) % n], p1 = CONTROL[i];
      var p2 = CONTROL[(i + 1) % n], p3 = CONTROL[(i + 2) % n];
      for (var j = 0; j < per; j++) pts.push(catmull(p0, p1, p2, p3, j / per));
    }
    var line = [];
    for (var k = 0; k < pts.length; k++) {
      var a = pts[k], b = pts[(k + 1) % pts.length];
      var dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
      line.push({
        x: a[0], y: a[1], hx: dx / len, hy: dy / len,
        nx: -dy / len, ny: dx / len, seg: len
      });
    }
    // Cumulative distance so progress can be measured in pixels, not samples.
    var dist = 0;
    for (var m = 0; m < line.length; m++) { line[m].dist = dist; dist += line[m].seg; }
    return { points: line, lapLength: dist };
  }

  var built = buildCentreline();
  var LINE = built.points;

  function sampleAt(index) {
    var n = LINE.length;
    return LINE[((index % n) + n) % n];
  }

  // Point on the road at a fractional lap position, offset sideways by `side`.
  function pointAt(frac, side) {
    var idx = Math.floor(frac * LINE.length);
    var p = sampleAt(idx);
    return { x: p.x + p.nx * (side || 0), y: p.y + p.ny * (side || 0),
             angle: Math.atan2(p.hy, p.hx), index: ((idx % LINE.length) + LINE.length) % LINE.length };
  }

  // Nearest centreline sample near a hint index (karts move a few samples a tick,
  // so a local window search is exact and cheap). Returns index + signed offset.
  function nearest(x, y, hint) {
    var best = hint, bestD = Infinity, n = LINE.length;
    for (var off = -28; off <= 28; off++) {
      var i = (((hint + off) % n) + n) % n, p = LINE[i];
      var d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
      if (d < bestD) { bestD = d; best = i; }
    }
    var q = LINE[best];
    var side = (x - q.x) * q.nx + (y - q.y) * q.ny;
    return { index: best, side: side, dist: Math.sqrt(bestD), point: q };
  }

  // The dirt shortcut: a chord that cuts the orchard hairpin. It counts as road
  // (a little slower than asphalt) for anyone brave enough to find the gap.
  var SHORTCUT = { ax: 1760, ay: 600, bx: 1330, by: 470, half: 62 };
  function shortcutDistance(x, y) {
    var vx = SHORTCUT.bx - SHORTCUT.ax, vy = SHORTCUT.by - SHORTCUT.ay;
    var t = ((x - SHORTCUT.ax) * vx + (y - SHORTCUT.ay) * vy) / (vx * vx + vy * vy);
    t = Math.max(0, Math.min(1, t));
    var px = SHORTCUT.ax + vx * t, py = SHORTCUT.ay + vy * t;
    return Math.hypot(x - px, y - py);
  }

  // Surface under a kart: 'road', 'dirt' (shortcut), 'boost' pad, or 'grass'.
  var BOOST_PADS = [0.3, 0.48, 0.68, 0.86].map(function (f) {
    var p = pointAt(f, 0); return { x: p.x, y: p.y, angle: p.angle, r: 52 };
  });
  function surfaceAt(x, y, near) {
    for (var i = 0; i < BOOST_PADS.length; i++) {
      var b = BOOST_PADS[i];
      if (Math.hypot(x - b.x, y - b.y) < b.r) return 'boost';
    }
    if (Math.abs(near.side) <= ROAD_HALF) return 'road';
    if (shortcutDistance(x, y) <= SHORTCUT.half) return 'dirt';
    return 'grass';
  }

  // Item rows: five boxes across the road at four places around the lap.
  var ITEM_ROWS = [0.16, 0.42, 0.66, 0.9].map(function (f) {
    var boxes = [];
    [-76, -38, 0, 38, 76].forEach(function (side) {
      var p = pointAt(f, side);
      boxes.push({ x: p.x, y: p.y, taken: 0 });
    });
    return boxes;
  });

  // The start/finish line sits on the long bottom straight, not at sample 0.
  var START_INDEX = (function () {
    var best = 0, bestD = Infinity;
    for (var i = 0; i < LINE.length; i++) {
      var d = Math.hypot(LINE[i].x - 1080, LINE[i].y - 1458);
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  })();
  var START_FRAC = START_INDEX / LINE.length;

  // Starting grid: eight slots, two abreast, just behind the start line.
  function gridSlot(slot) {
    var row = Math.floor(slot / 2), col = slot % 2;
    var back = 64 + row * 82;
    var frac = START_FRAC - back / built.lapLength;
    return pointAt(frac, col === 0 ? -48 : 48);
  }

  // Orchard trees and signs, placed once with a fixed seed so every run matches.
  function seededScatter(count, seed) {
    var s = seed >>> 0, out = [];
    function rnd() { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }
    var guard = 0;
    while (out.length < count && guard++ < count * 40) {
      var x = 120 + rnd() * 2440, y = 120 + rnd() * 1560;
      var near = nearest(x, y, Math.floor(rnd() * LINE.length));
      // Full search for scenery placement only (done once at load).
      var minD = Infinity;
      for (var i = 0; i < LINE.length; i += 6) {
        var p = LINE[i], d = Math.hypot(p.x - x, p.y - y);
        if (d < minD) minD = d;
      }
      if (minD > ROAD_HALF + 70 && shortcutDistance(x, y) > 110) {
        out.push({ x: x, y: y, r: 26 + rnd() * 30, hue: rnd(), near: near.index });
      }
    }
    return out;
  }

  NK.Track = {
    LINE: LINE,
    lapLength: built.lapLength,
    roadHalf: ROAD_HALF,
    sampleAt: sampleAt,
    pointAt: pointAt,
    nearest: nearest,
    surfaceAt: surfaceAt,
    boostPads: BOOST_PADS,
    itemRows: ITEM_ROWS,
    gridSlot: gridSlot,
    shortcut: SHORTCUT,
    trees: seededScatter(150, 20261222),
    startFrac: START_FRAC
  };
})();
