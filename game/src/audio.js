// The Lantern Vale — procedural WebAudio. No sound files: wind is filtered
// noise, birds are little sine chirps, and quest moments ring a soft chime.
// Everything stays silent until the player's first interaction, and the
// Sound button can mute it again.

export function createAudio() {
  let ctx = null;
  let master = null;
  let windGain = null;
  let enabled = true;
  let birdTimer = 0;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = enabled ? 0.9 : 0;
    master.connect(ctx.destination);

    // Wind: looping white noise through a slow-breathing lowpass filter.
    const len = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.72 + white * 0.28; // soften toward pink-ish
      data[i] = last * 1.6;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 0.6;
    windGain = ctx.createGain();
    windGain.gain.value = 0.05;
    source.connect(filter).connect(windGain).connect(master);
    source.start();

    // Slow gusts: an LFO on the filter cutoff.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 190;
    lfo.connect(lfoGain).connect(filter.frequency);
    lfo.start();
    return true;
  }

  function tone(freq, startIn, dur, gain, type = 'sine', slideTo = null) {
    if (!ctx) return;
    const t0 = ctx.currentTime + startIn;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  return {
    unlock() { ensure(); },
    get enabled() { return enabled; },
    toggle() {
      enabled = !enabled;
      if (enabled) ensure();
      if (master) master.gain.linearRampToValueAtTime(enabled ? 0.9 : 0, ctx.currentTime + 0.2);
      return enabled;
    },
    // Called each frame: wind swells with speed and height, birds by day.
    update(dt, speed, darkness) {
      if (!ctx || !enabled) return;
      const target = 0.035 + Math.min(0.11, Math.abs(speed) * 0.006);
      windGain.gain.linearRampToValueAtTime(target, ctx.currentTime + 0.25);
      birdTimer -= dt;
      if (birdTimer <= 0) {
        birdTimer = 2.5 + Math.random() * 6;
        if (darkness < 0.4 && Math.random() < 0.8) {
          const base = 2100 + Math.random() * 1400;
          const chirps = 2 + Math.floor(Math.random() * 3);
          for (let i = 0; i < chirps; i++) {
            tone(base * (1 + Math.random() * 0.16), i * 0.16, 0.13, 0.018, 'sine', base * 0.82);
          }
        } else if (darkness > 0.7 && Math.random() < 0.4) {
          // A distant owl after dark.
          tone(392, 0, 0.32, 0.02, 'sine', 349);
          tone(392, 0.45, 0.4, 0.016, 'sine', 330);
        }
      }
    },
    chime(big = false) {
      if (!ensure()) return;
      const notes = big ? [523.25, 659.25, 783.99, 1046.5] : [783.99, 1046.5];
      notes.forEach((f, i) => tone(f, i * 0.11, 1.1, 0.055, 'sine'));
      notes.forEach((f, i) => tone(f * 2, i * 0.11, 0.5, 0.012, 'sine'));
    },
    thud() {
      if (!ensure()) return;
      tone(96, 0, 0.22, 0.09, 'triangle', 58);
    },
    splash() {
      if (!ensure()) return;
      tone(520, 0, 0.3, 0.025, 'sine', 190);
    },
  };
}
