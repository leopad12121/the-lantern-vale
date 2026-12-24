// Procedural sound, no audio files: wind over the meadow, birds in the
// pinewood, a chime when a lantern catches, oars and cart wheels.

export function createAudio() {
  let ctx = null;
  let master = null;
  let windGain = null;
  let muted = false;
  let nextBird = 0;
  let nextNote = 0;
  let stepSide = 1;

  function start() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    ctx = new AudioCtor();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    // Wind: filtered noise, breathing slowly.
    const noise = ctx.createBufferSource();
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.96 + white * 0.04;
      data[i] = last * 3.2;
    }
    noise.buffer = buffer;
    noise.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 480;
    filter.Q.value = 0.55;
    windGain = ctx.createGain();
    windGain.gain.value = 0.1;
    noise.connect(filter).connect(windGain).connect(master);
    noise.start();
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 190;
    lfo.connect(lfoGain).connect(filter.frequency);
    lfo.start();
  }

  function tone(freq, dur, type, gain, slideTo = null, delay = 0) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    env.gain.setValueAtTime(0, t0);
    env.gain.linearRampToValueAtTime(gain, t0 + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(env).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function noiseBurst(dur, freq, gain) {
    if (!ctx || muted) return;
    const source = ctx.createBufferSource();
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = freq;
    const env = ctx.createGain();
    env.gain.value = gain;
    source.connect(filter).connect(env).connect(master);
    source.start();
  }

  return {
    start,
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    chime() {
      tone(1318, 1.1, 'sine', 0.16);
      tone(1975, 0.9, 'sine', 0.09, null, 0.07);
      tone(2637, 0.7, 'sine', 0.05, null, 0.14);
    },
    mote() {
      tone(1568, 0.5, 'sine', 0.1, 2093);
    },
    fanfare() {
      [523, 659, 784, 1046].forEach((freq, i) => tone(freq, 1.3, 'triangle', 0.13, null, i * 0.16));
    },
    footstep(running) {
      stepSide = -stepSide;
      noiseBurst(0.09, running ? 700 : 520, running ? 0.1 : 0.06);
    },
    splash() {
      noiseBurst(0.32, 900, 0.12);
    },
    creak() {
      tone(140 + Math.random() * 60, 0.22, 'sawtooth', 0.018, 110);
    },
    // Ambient life, driven from the game loop.
    update(time, daylight, speed, mode) {
      if (!ctx || muted) return;
      if (windGain) windGain.gain.value = 0.07 + Math.min(speed / 22, 1) * 0.13;
      if (daylight > 0.45 && time > nextBird) {
        nextBird = time + 2.5 + Math.random() * 6;
        const base = 2400 + Math.random() * 1400;
        tone(base, 0.16, 'sine', 0.035, base * 1.35);
        tone(base * 1.12, 0.13, 'sine', 0.028, base * 0.9, 0.19);
      }
      if (time > nextNote) {
        nextNote = time + 3.4 + Math.random() * 4.5;
        const scale = [392, 440, 523, 587, 659, 784];
        const note = scale[Math.floor(Math.random() * scale.length)];
        tone(note, 1.8, 'triangle', 0.045);
        if (Math.random() < 0.4) tone(note * 1.5, 1.5, 'sine', 0.025, null, 0.42);
      }
      if (mode === 'cart' && speed > 6 && Math.random() < 0.012) this.creak();
    },
  };
}
