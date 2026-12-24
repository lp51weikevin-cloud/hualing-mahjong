/* Web Audio API synthesizer for 花綾麻將亂鬥 (100% offline, zero external files) */
window.GameAudio = (function () {
  'use strict';
  let ctx = null;
  let muted = false;

  function ensure() {
    if (muted) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') {
      try { ctx.resume(); } catch (e) {}
    }
    return ctx;
  }

  function tone(freq, dur, type, vol, slideTo, delay) {
    const c = ensure(); if (!c) return;
    const t0 = c.currentTime + (delay || 0);
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol || 0.16, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(c.destination);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }

  function noiseBurst(dur, vol, filterFreq, q, delay) {
    const c = ensure(); if (!c) return;
    const t0 = c.currentTime + (delay || 0);
    const len = Math.max(1, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.35));
    const src = c.createBufferSource(); src.buffer = buf;
    const flt = c.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(filterFreq || 1800, t0);
    flt.Q.setValueAtTime(q || 1.8, t0);
    const g = c.createGain();
    g.gain.setValueAtTime(vol || 0.22, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(flt); flt.connect(g); g.connect(c.destination);
    src.start(t0); src.stop(t0 + dur + 0.02);
  }

  return {
    unlock: function () { ensure(); },
    toggleMute: function () { muted = !muted; if (!muted) this.select(); return muted; },
    setMuted: function (on) { muted = !!on; if (!muted) this.unlock(); },
    isMuted: function () { return muted; },

    select: function () {
      tone(680, 0.045, 'triangle', 0.09, 920);
    },
    draw: function () {
      noiseBurst(0.05, 0.14, 2600, 2.5);
      tone(520, 0.06, 'triangle', 0.11, 760);
    },
    discard: function () {
      noiseBurst(0.065, 0.28, 1900, 2.0);
      tone(340, 0.055, 'triangle', 0.16, 170);
      tone(1450, 0.035, 'sine', 0.07, 980);
    },
    shuffle: function () {
      for (let i = 0; i < 6; i++) {
        noiseBurst(0.04, 0.11, 1600 + i * 180, 2.2, i * 0.055);
        tone(380 + i * 40, 0.035, 'triangle', 0.06, 260, i * 0.055);
      }
    },
    meld: function () {
      noiseBurst(0.06, 0.22, 1700, 1.8);
      tone(523.25, 0.11, 'triangle', 0.14, null, 0);
      tone(659.25, 0.14, 'triangle', 0.15, null, 0.07);
      tone(783.99, 0.18, 'sine', 0.13, null, 0.14);
    },
    win: function () {
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      notes.forEach((n, i) => tone(n, 0.24, 'triangle', 0.14, null, i * 0.09));
    },
    peek: function () {
      tone(420, 0.07, 'sine', 0.09, 620, 0);
      tone(620, 0.09, 'sine', 0.09, 880, 0.07);
    },
    caught: function () {
      tone(580, 0.12, 'sawtooth', 0.12, 320, 0);
      tone(520, 0.16, 'sawtooth', 0.13, 240, 0.11);
    },
    throwTile: function () {
      noiseBurst(0.16, 0.14, 900, 1.2);
      tone(320, 0.18, 'sine', 0.11, 780);
    },
    bonk: function () {
      tone(280, 0.14, 'triangle', 0.24, 95);
      tone(660, 0.11, 'sine', 0.14, 290, 0.02);
      noiseBurst(0.08, 0.26, 1200, 1.2);
    },
    flip: function () {
      tone(150, 0.32, 'sawtooth', 0.2, 48);
      noiseBurst(0.28, 0.32, 650, 0.9);
      for (let i = 0; i < 9; i++) {
        noiseBurst(0.045, 0.14, 1500 + Math.random() * 1400, 2.5, 0.12 + i * 0.055);
      }
    },
    punch: function () {
      noiseBurst(0.08, 0.24, 950, 1.1);
      tone(220, 0.11, 'square', 0.14, 70);
      tone(480, 0.07, 'triangle', 0.12, 190, 0.02);
    },
    ko: function () {
      tone(740, 0.18, 'sine', 0.14, 260, 0);
      tone(520, 0.24, 'triangle', 0.15, 140, 0.14);
    }
  };
})();
