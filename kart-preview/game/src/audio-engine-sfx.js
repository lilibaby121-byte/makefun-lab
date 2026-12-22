// audio-engine-sfx.js — synthesized engine hum and race effects, no audio files.
// One clear job: make speed, pickups, hits and the start lights audible.
(function () {
  'use strict';
  var NK = (window.NeonKart = window.NeonKart || {});
  var ctx = null, engineOsc = null, engineGain = null, master = null;

  function ensureAudio() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    var filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    engineOsc.connect(filter);
    filter.connect(engineGain);
    engineGain.connect(master);
    engineOsc.start();
    return true;
  }

  function blip(freq, dur, type, vol, slideTo) {
    if (!ctx) return;
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
    g.gain.setValueAtTime(vol || 0.16, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    o.connect(g); g.connect(master);
    o.start(); o.stop(ctx.currentTime + dur + 0.02);
  }

  function noiseBurst(dur, vol) {
    if (!ctx) return;
    var len = Math.floor(ctx.sampleRate * dur);
    var buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    var data = buffer.getChannelData(0);
    for (var i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = ctx.createBufferSource();
    src.buffer = buffer;
    var g = ctx.createGain();
    g.gain.value = vol || 0.2;
    src.connect(g); g.connect(master);
    src.start();
  }

  var Sfx = {
    ensure: ensureAudio,
    countBeep: function (final) { blip(final ? 880 : 440, final ? 0.45 : 0.18, 'square', 0.2); },
    pickup: function () { blip(660, 0.12, 'square', 0.14, 990); },
    itemReady: function () { blip(990, 0.1, 'triangle', 0.16, 1320); },
    boost: function () { noiseBurst(0.35, 0.16); blip(300, 0.35, 'sawtooth', 0.1, 900); },
    hit: function () { noiseBurst(0.3, 0.28); blip(220, 0.3, 'square', 0.16, 70); },
    shieldPop: function () { blip(1200, 0.18, 'sine', 0.18, 500); },
    lap: function () { blip(784, 0.14, 'triangle', 0.16); setTimeout(function () { blip(1046, 0.2, 'triangle', 0.16); }, 130); },
    finish: function () {
      [523, 659, 784, 1046].forEach(function (f, i) {
        setTimeout(function () { blip(f, 0.28, 'triangle', 0.18); }, i * 160);
      });
    },
    engine: function (speedRatio, racing) {
      if (!ctx || !engineOsc) return;
      var target = racing ? 0.035 + Math.abs(speedRatio) * 0.05 : 0;
      engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
      engineOsc.frequency.setTargetAtTime(70 + Math.abs(speedRatio) * 210, ctx.currentTime, 0.06);
    }
  };

  NK.Sfx = Sfx;
})();
