// Ember Tower radio: short tower transmissions triggered by real sortie
// events — ring calls, landing clearance, windshear and fuel warnings.
// The HUD shows them as subtitles; the audio engine blips the squelch.
import { formatWindReadout } from './weather.js';

export function createRadioState() {
  return { text: '', speaker: 'EMBER TOWER', timeLeft: 0 };
}

export function towerTransmission(radio, text, seconds = 4.2) {
  radio.text = text;
  radio.timeLeft = seconds;
  return radio;
}

export function updateRadioClock(radio, dt) {
  radio.timeLeft = Math.max(0, radio.timeLeft - dt);
  if (radio.timeLeft === 0) radio.text = '';
}

// The call the tower makes for each sortie event, wind included where a
// real controller would read it out.
export function towerCallForEvent(event, game, wind) {
  const windText = wind ? formatWindReadout(wind).replace('WIND ', 'wind ') : '';
  switch (event) {
    case 'takeoff':
      return `Skimmer, cleared for the ring course, ${windText}.`;
    case 'ring':
      return `Skimmer, ring ${game.ringsPassed} confirmed, ${game.rings.length - game.ringsPassed} to go.`;
    case 'home-gate':
      return `Skimmer, Home Gate in sight, ${windText}, runway clear.`;
    case 'canyon':
      return 'Skimmer, cargo run approved: low gates, platform drop, then home.';
    case 'cargo-drop':
      return 'Skimmer, pod away, platform crew standing by.';
    case 'approach':
      return `Skimmer, cleared to land runway 36, ${windText}.`;
    case 'windshear':
      return 'Skimmer, windshear caution on final, go around if unstable.';
    case 'fuel-low':
      return 'Skimmer, fuel state noted — shortest route home is yours.';
    case 'landed':
      return 'Skimmer, welcome home. Taxi to the harbour apron.';
    default:
      return '';
  }
}
