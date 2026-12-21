// Synthesised WebAudio soundscape: engine hum that tracks throttle, wind
// rush at speed, ring chimes, stall warnings and landing fanfare. No files.
export function createAudioEngine() {
  let ctx = null, engineOsc = null, engineGain = null, windGain = null, master = null;
  let windFilter = null, rumbleOsc = null, rumbleGain = null;

  function ensureContext() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return false;
    ctx = new AudioCtor();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);

    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 72;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter).connect(engineGain).connect(master);
    engineOsc.start();

    const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const wind = ctx.createBufferSource();
    wind.buffer = noiseBuffer;
    wind.loop = true;
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 900;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    wind.connect(windFilter).connect(windGain).connect(master);
    wind.start();

    // Burner rumble: low sine under everything while Shift is held.
    rumbleOsc = ctx.createOscillator();
    rumbleOsc.type = 'sine';
    rumbleOsc.frequency.value = 38;
    rumbleGain = ctx.createGain();
    rumbleGain.gain.value = 0;
    rumbleOsc.connect(rumbleGain).connect(master);
    rumbleOsc.start();
    return true;
  }

  function tone(freq, start, duration, type = 'sine', volume = 0.22) {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(volume, ctx.currentTime + start);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + start + duration);
    osc.connect(gain).connect(master);
    osc.start(ctx.currentTime + start);
    osc.stop(ctx.currentTime + start + duration + 0.05);
  }

  return {
    unlock: ensureContext,
    updateEngineSound(throttle, speed, flying, boosting = false) {
      if (!ctx) return;
      const t = ctx.currentTime;
      // Engine pitch and wind rush climb with airspeed; the burner
      // adds a low-frequency rumble on top.
      engineOsc.frequency.setTargetAtTime(
        58 + throttle * 96 + speed * 0.55 + (boosting ? 38 : 0), t, 0.08);
      engineGain.gain.setTargetAtTime(flying ? 0.05 + throttle * 0.1 : 0, t, 0.1);
      windGain.gain.setTargetAtTime(
        flying ? Math.min(0.22, speed / 650 + (boosting ? 0.06 : 0)) : 0, t, 0.15);
      windFilter.frequency.setTargetAtTime(
        600 + speed * 9 + (boosting ? 500 : 0), t, 0.15);
      rumbleGain.gain.setTargetAtTime(flying && boosting ? 0.16 : 0, t, 0.12);
      rumbleOsc.frequency.setTargetAtTime(38 + speed * 0.08, t, 0.15);
    },
    playRingChime(clean) {
      if (!ensureContext()) return;
      tone(clean ? 880 : 660, 0, 0.35, 'sine', 0.25);
      tone(clean ? 1320 : 990, 0.09, 0.45, 'sine', 0.22);
      if (clean) tone(1760, 0.18, 0.5, 'triangle', 0.16);
    },
    playStallWarning() { if (ctx) tone(196, 0, 0.16, 'square', 0.07); },
    playGroundProximityWarning() { if (ctx) { tone(392, 0, 0.12, 'square', 0.08); tone(392, 0.18, 0.12, 'square', 0.08); } },
    playTouchdownThump(gentle) {
      if (!ensureContext()) return;
      tone(gentle ? 82 : 58, 0, 0.4, 'sine', 0.4);
      tone(1200, 0.05, 0.08, 'triangle', 0.08); // tyre chirp
    },
    playCrashNoise() {
      if (!ensureContext()) return;
      tone(46, 0, 0.9, 'sawtooth', 0.4);
      tone(31, 0.05, 1.1, 'square', 0.3);
    },
    playMissionFanfare() {
      if (!ensureContext()) return;
      [523, 659, 784, 1046].forEach((freq, i) => tone(freq, i * 0.14, 0.55, 'triangle', 0.24));
    },
    playBoostIgnition() {
      if (!ensureContext()) return;
      tone(180, 0, 0.5, 'sawtooth', 0.16);
      tone(720, 0.06, 0.42, 'triangle', 0.12);
    },
    playRingClipScrape() { if (ctx) tone(2400, 0, 0.14, 'square', 0.06); },
    playButtonClick() { if (ensureContext()) tone(740, 0, 0.08, 'triangle', 0.12); },
    playRadioSquelch() { // tower transmission opens with a squelch blip
      if (!ctx) return;
      tone(1560, 0, 0.07, 'square', 0.05);
      tone(1180, 0.09, 0.09, 'square', 0.04);
    },
  };
}
