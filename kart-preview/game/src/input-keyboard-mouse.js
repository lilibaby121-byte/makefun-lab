// input-keyboard-mouse.js — keyboard driving, mouse item/restart, touch halves.
// One clear job: turn devices into {throttle, steer, drift, useItem} for the player.
(function () {
  'use strict';
  var NK = (window.NeonKart = window.NeonKart || {});
  var keys = {};
  var queuedUse = false, queuedRestart = false, anyPress = false;
  var frame = 0, keyFrame = -1, latencyFrames = 0;

  function bind(canvas) {
    window.addEventListener('keydown', function (e) {
      var k = e.key.toLowerCase();
      keys[k] = true;
      anyPress = true;
      if (keyFrame < 0) keyFrame = frame;
      if (k === 'e' || k === 'enter') queuedUse = true;
      if (k === 'r') queuedRestart = true;
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].indexOf(k) >= 0) e.preventDefault();
    });
    window.addEventListener('keyup', function (e) { keys[e.key.toLowerCase()] = false; });
    canvas.addEventListener('mousedown', function () {
      anyPress = true;
      queuedUse = true; // click fires the held item, or starts/restarts screens
    });
    canvas.addEventListener('touchstart', function (e) {
      anyPress = true;
      queuedUse = true;
      e.preventDefault();
    }, { passive: false });
  }

  function readPlayerInputs() {
    frame++;
    if (keyFrame >= 0) { latencyFrames = frame - keyFrame; keyFrame = -1; }
    var throttle = 0, steer = 0;
    if (keys['arrowup'] || keys['w']) throttle += 1;
    if (keys['arrowdown'] || keys['s']) throttle -= 1;
    if (keys['arrowleft'] || keys['a']) steer -= 1;
    if (keys['arrowright'] || keys['d']) steer += 1;
    var drift = !!(keys['shift'] || keys[' ']);
    var use = queuedUse; queuedUse = false;
    var restart = queuedRestart; queuedRestart = false;
    var pressed = anyPress; anyPress = false;
    return { throttle: throttle, steer: steer, drift: drift, useItem: use, restart: restart, pressed: pressed };
  }

  NK.Input = { bind: bind, read: readPlayerInputs,
    latencyFrames: function () { return latencyFrames; } };
})();
