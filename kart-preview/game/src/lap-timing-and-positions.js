// lap-timing-and-positions.js — progress, laps, places, finish order, clocks.
// One clear job: say who is winning, on which lap, and when the race is done.
(function () {
  'use strict';
  var NK = (window.NeonKart = window.NeonKart || {});
  var TOTAL_LAPS = 3;

  // Unwrap centreline position into total race distance. The grid sits just
  // behind the line, so a kart starts slightly negative and crosses zero at GO.
  function updateProgress(state, kart) {
    var near = NK.Track.nearest(kart.x, kart.y, kart.nearIndex);
    kart.nearIndex = near.index;
    kart.side = near.side;
    kart.surface = NK.Track.surfaceAt(kart.x, kart.y, near);
    var frac = ((near.index / NK.Track.LINE.length) - NK.Track.startFrac + 1) % 1;
    // Choose the lap count that keeps progress continuous with last tick.
    var lapsDone = Math.floor(kart.progress);
    var candidate = lapsDone + frac;
    if (candidate - kart.progress > 0.5) candidate -= 1;
    if (kart.progress - candidate > 0.5) candidate += 1;
    var prevLap = Math.floor(Math.max(0, kart.progress)) + 1;
    kart.progress = candidate;
    kart.raceDist = candidate * NK.Track.lapLength;
    kart.lap = Math.min(TOTAL_LAPS, Math.floor(Math.max(0, candidate)) + 1);

    if ((state.phase === 'racing' || state.phase === 'go') && !kart.finished) {
      var nowLap = Math.floor(Math.max(0, candidate)) + 1;
      if (nowLap > prevLap && candidate > 0.02) {
        var lapTime = state.raceTime - kart.lapStart;
        if (lapTime > 5 && (kart.bestLap === 0 || lapTime < kart.bestLap)) {
          kart.bestLap = lapTime;
        }
        kart.lapStart = state.raceTime;
        if (kart.isPlayer) state.banner = 'LAP ' + Math.min(TOTAL_LAPS, nowLap) + ' / ' + TOTAL_LAPS;
        state.bannerTime = state.time;
      }
      if (candidate >= TOTAL_LAPS) {
        kart.finished = true;
        kart.finishTime = state.raceTime;
        state.finishOrder.push(kart);
        if (kart.isPlayer) {
          state.banner = 'FINISH P' + state.finishOrder.length + '!';
          state.bannerTime = state.time;
        }
      }
    }
  }

  // Places: finished karts by finish order, the rest by race distance.
  function updatePlaces(state) {
    var ranked = state.karts.slice().sort(function (a, b) {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.raceDist - a.raceDist;
    });
    ranked.forEach(function (kart, i) { kart.place = i + 1; });
    state.ranked = ranked;
    return ranked;
  }

  function formatTime(seconds) {
    if (!seconds && seconds !== 0) return '--:--.-';
    var m = Math.floor(seconds / 60);
    var s = seconds - m * 60;
    return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
  }

  function ordinal(n) {
    return n + (['th', 'st', 'nd', 'rd'][((n % 100) > 10 && (n % 100) < 14) ? 0 : Math.min(n % 10, 4)] || 'th');
  }

  NK.Timing = {
    TOTAL_LAPS: TOTAL_LAPS,
    updateProgress: updateProgress,
    updatePlaces: updatePlaces,
    formatTime: formatTime,
    ordinal: ordinal
  };
})();
