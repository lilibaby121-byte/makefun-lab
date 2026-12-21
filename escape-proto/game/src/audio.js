// Audio: WebAudio-synthesized clicks, locks and alarm — no audio files.
let ac = null;
export function beep(freq = 660, dur = 0.08, type = 'sine', gain = 0.05) {
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(gain, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
    o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + dur);
  } catch { /* audio optional */ }
}
export const sndClick = () => beep(520, 0.05);
export const sndUnlock = () => { beep(740, 0.09); setTimeout(() => beep(1100, 0.12), 90); };
export const sndFail = () => beep(160, 0.2, 'square', 0.04);
