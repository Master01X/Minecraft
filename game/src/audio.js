// The reach's sound and score. Everything is synthesized at runtime, so the game ships no audio
// files: one AudioContext feeds an air bed (wind over the void), a generative score, and the effects
// bus, all through a compressor so a signal bell landing on a dig cannot clip. The score is four
// slow chords over a bass with a sparse pentatonic motif; its pulse and shimmer tighten as the Gloam
// climbs. The loop calls setScene() and setTension() every frame, and a lookahead scheduler keeps
// musical time without blocking the render. Browsers only allow sound after a gesture, so nothing is
// created until unlock().

const BEAT = 0.9; // 66 BPM, slow enough to sit under the walking and the mining.
const BAR_BEATS = 4;
const LOOKAHEAD = 0.5; // seconds of music scheduled ahead of the audio clock.
const TICK_MS = 120;

/** Four bars in A minor: Am, Fmaj7, Cmaj7, G. The pad voices sit in the middle register. */
const CHORDS = [
  { bass: 55.0, notes: [220.0, 261.63, 329.63, 440.0] },
  { bass: 43.65, notes: [174.61, 220.0, 261.63, 329.63] },
  { bass: 65.41, notes: [196.0, 261.63, 329.63, 392.0] },
  { bass: 49.0, notes: [196.0, 246.94, 293.66, 392.0] },
];

/** A minor pentatonic: any motif note sits over any of the chords above. */
const MOTIF = [440.0, 523.25, 587.33, 659.25, 783.99, 880.0];
const MOTIF_STEPS = [0, 2, 4, 1, 3, 2, 5, 3];

const clamp01 = (value) => Math.max(0, Math.min(1, value));

export function createAudio() {
  let ctx = null;
  let master = null;
  let musicFade = null;
  let musicDry = null;
  let musicEcho = null;
  let sfxBus = null;
  let airGain = null;
  let white = null;
  let started = false;
  let scene = 'title';
  let tension = 0;
  const music = { next: 0, beat: 0, bar: 0, timer: 0 };

  function gain(value) {
    const node = ctx.createGain();
    node.gain.value = value;
    return node;
  }

  /** Wind: brown noise whose tail is crossfaded into its head, so the loop has no click. */
  function buildAir(seconds = 7) {
    const length = Math.floor(ctx.sampleRate * seconds);
    const fade = Math.floor(ctx.sampleRate * 0.5);
    const generated = new Float32Array(length + fade);
    let last = 0;
    for (let i = 0; i < generated.length; i += 1) {
      last = last * 0.985 + (Math.random() * 2 - 1) * 0.11;
      generated[i] = last;
    }
    let peak = 0;
    for (const sample of generated) peak = Math.max(peak, Math.abs(sample));
    const scale = peak > 0 ? 0.65 / peak : 0;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      // Sample `length` continues sample `length - 1`, so the wrap back to the head is seamless.
      const mixed = i < fade ? generated[i] * (i / fade) + generated[length + i] * (1 - i / fade) : generated[i];
      data[i] = mixed * scale;
    }
    return buffer;
  }

  /** White noise for impacts and sparks: unlike brown noise, a high-pass still has body. */
  function buildWhite(seconds = 1.5) {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * 0.7;
    return buffer;
  }

  function ensure() {
    if (ctx) return ctx;
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return null;
    try {
      ctx = new AudioContext({ latencyHint: 'interactive' });
    } catch {
      return null;
    }
    master = gain(0.9);
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -18;
    compressor.knee.value = 20;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.3;
    master.connect(compressor).connect(ctx.destination);

    musicFade = gain(1);
    musicFade.connect(master);
    musicDry = gain(0.9);
    musicDry.connect(musicFade);
    musicEcho = gain(1);
    const delay = ctx.createDelay(1.5);
    delay.delayTime.value = BEAT * 0.75;
    const feedback = gain(0.32);
    const wet = gain(0.28);
    musicEcho.connect(delay);
    delay.connect(wet).connect(musicFade);
    delay.connect(feedback).connect(delay);

    // Effects sit forward of the score; the compressor above absorbs the peaks when they overlap.
    sfxBus = gain(2);
    sfxBus.connect(master);
    airGain = gain(0.052);
    airGain.connect(master);

    white = buildWhite();
    return ctx;
  }

  /** One oscillator note through an envelope. `bus` lets the score reach the music mix. */
  function blip(frequency, options = {}) {
    const {
      at = ctx.currentTime,
      duration = 0.2,
      volume = 0.05,
      type = 'sine',
      to = 0,
      delay = 0,
      attack = 0.008,
      bus = sfxBus,
      echo = false,
    } = options;
    const start = at + delay;
    const oscillator = ctx.createOscillator();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    if (to) oscillator.frequency.exponentialRampToValueAtTime(to, start + duration);
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), start + attack);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(envelope);
    envelope.connect(bus);
    if (echo) envelope.connect(musicEcho);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.03);
  }

  /** A filtered noise hit with a short attack, so impacts sound struck rather than switched on. */
  function noiseHit(options = {}) {
    const {
      at = ctx.currentTime,
      duration = 0.15,
      volume = 0.08,
      type = 'lowpass',
      frequency = 900,
      q = 0.8,
      to = 0,
      bus = sfxBus,
    } = options;
    const source = ctx.createBufferSource();
    source.buffer = white;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(frequency, at);
    if (to) filter.frequency.exponentialRampToValueAtTime(to, at + duration);
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(0.0001, at);
    envelope.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), at + 0.006);
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    source.connect(filter).connect(envelope).connect(bus);
    const offset = Math.random() * Math.max(0, source.buffer.duration - duration - 0.1);
    source.start(at, offset, duration + 0.02);
    source.stop(at + duration + 0.05);
  }

  function startAir() {
    const source = ctx.createBufferSource();
    source.buffer = buildAir();
    source.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 430;
    band.Q.value = 0.55;
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 1100;
    source.connect(band).connect(low).connect(airGain);
    source.start();
    // A very slow gust so the wind never sits perfectly still.
    const gust = ctx.createOscillator();
    gust.frequency.value = 0.045;
    const depth = gain(0.012);
    gust.connect(depth).connect(airGain.gain);
    gust.start();
  }

  function pad(frequency, at, hold, level) {
    for (const detune of [-7, 6]) {
      const oscillator = ctx.createOscillator();
      oscillator.type = 'triangle';
      oscillator.frequency.value = frequency;
      oscillator.detune.value = detune;
      const tone = ctx.createBiquadFilter();
      tone.type = 'lowpass';
      tone.frequency.value = 820;
      tone.Q.value = 0.4;
      const envelope = ctx.createGain();
      envelope.gain.setValueAtTime(0.0001, at);
      envelope.gain.exponentialRampToValueAtTime(level, at + 1.3);
      envelope.gain.setValueAtTime(level, at + hold * 0.7);
      envelope.gain.exponentialRampToValueAtTime(0.0001, at + hold + 1.8);
      oscillator.connect(tone).connect(envelope).connect(musicDry);
      oscillator.start(at);
      oscillator.stop(at + hold + 2);
    }
  }

  function playBar(bar, at) {
    const chord = CHORDS[bar % CHORDS.length];
    const hold = BEAT * BAR_BEATS;
    chord.notes.forEach((frequency, index) => {
      const level = index === 0 ? 0.016 : index === 3 ? 0.008 : 0.012;
      pad(frequency, at, hold, level);
    });
    blip(chord.bass, { at, duration: hold * 0.92, volume: 0.045, type: 'sine', attack: 0.08, bus: musicDry });
    blip(chord.bass * 2, { at, duration: hold * 0.5, volume: 0.012, type: 'triangle', attack: 0.1, bus: musicDry });
  }

  function playBeat(beat, bar, at) {
    if (scene !== 'play' && scene !== 'paused') return;
    if (scene === 'play' && beat % 2 === 0) {
      blip(64, { at, duration: 0.16, volume: 0.018 + tension * 0.014, type: 'sine', to: 42, attack: 0.005, bus: musicDry });
    }
    // Sparse motif: a note on the second beat of every bar, another once the Gloam is close.
    if (beat % BAR_BEATS === 1) {
      const note = MOTIF[MOTIF_STEPS[bar % MOTIF_STEPS.length]];
      blip(note, { at, duration: 1.15, volume: 0.02 + tension * 0.006, type: 'triangle', attack: 0.012, bus: musicDry, echo: true });
    }
    if (beat % BAR_BEATS === 3 && tension > 0.25) {
      const note = MOTIF[MOTIF_STEPS[(bar + 3) % MOTIF_STEPS.length]];
      blip(note, { at, duration: 0.9, volume: 0.012 + tension * 0.008, type: 'sine', attack: 0.01, bus: musicDry, echo: true });
    }
    // A breath of high noise on the offbeats when the tide is near.
    if (tension > 0.55 && beat % 2 === 1) {
      noiseHit({ at, duration: 0.05, volume: 0.006 + tension * 0.006, type: 'highpass', frequency: 5000, q: 0.6, bus: musicDry });
    }
  }

  /** Schedule every beat that starts inside the lookahead window. */
  function schedule() {
    if (!ctx || ctx.state !== 'running' || document.hidden) return;
    if (scene === 'won' || scene === 'lost') return;
    if (music.next < ctx.currentTime - 0.05) {
      // The clock ran on while the score was silent (paused tab, end screen): start a fresh bar.
      music.next = ctx.currentTime + 0.12;
      music.beat = 0;
      music.bar = 0;
    }
    while (music.next < ctx.currentTime + LOOKAHEAD) {
      if (music.beat % BAR_BEATS === 0) playBar(music.bar, music.next);
      playBeat(music.beat, music.bar, music.next);
      music.next += BEAT;
      music.beat += 1;
      if (music.beat % BAR_BEATS === 0) music.bar += 1;
    }
  }

  function applyMix(smoothing = 0.3) {
    if (!ctx) return;
    const musicLevel = scene === 'won' || scene === 'lost' ? 0 : scene === 'paused' ? 0.2 : 1;
    const airLevel = scene === 'lost' ? 0.02 : scene === 'paused' ? 0.024 : scene === 'won' ? 0.028 : 0.052;
    musicFade.gain.setTargetAtTime(musicLevel, ctx.currentTime, smoothing);
    airGain.gain.setTargetAtTime(airLevel, ctx.currentTime, smoothing * 2);
  }

  // Audio may start suspended, and any later gesture is allowed to resume it.
  function nudge() {
    if (ctx && ctx.state === 'suspended') {
      const resumed = ctx.resume();
      if (resumed && typeof resumed.catch === 'function') resumed.catch(() => {});
    }
  }
  window.addEventListener('pointerdown', nudge);
  window.addEventListener('keydown', nudge);

  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) {
      musicFade.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
      airGain.gain.setTargetAtTime(0.012, ctx.currentTime, 0.2);
    } else {
      applyMix(0.3);
      if (ctx.state === 'suspended') nudge();
      music.next = ctx.currentTime + 0.2;
    }
  });

  return {
    /** Called from a real click or keypress, the gesture browsers require before audio may start. */
    unlock() {
      const audio = ensure();
      if (audio && audio.state === 'suspended') {
        const resumed = audio.resume();
        if (resumed && typeof resumed.catch === 'function') resumed.catch(() => {});
      }
    },

    /** Start the wind and the score. Safe to call on every run: the engine starts once. */
    start() {
      const audio = ensure();
      if (!audio || started) return;
      started = true;
      startAir();
      music.next = audio.currentTime + 0.35;
      music.timer = window.setInterval(schedule, TICK_MS);
      applyMix(0.5);
    },

    /** 'play', 'paused', 'won', 'lost'; the score ducks and fades with the run. */
    setScene(next) {
      if (!ctx || next === scene) return;
      scene = next;
      applyMix(next === 'paused' ? 0.25 : 0.6);
    },

    /** 0..1: how close the Gloam is and how many signals burn. Drives pulse, motif and shimmer. */
    setTension(value) {
      tension = clamp01(value);
    },

    dig(kind) {
      if (!ensure()) return;
      const ember = kind === 'ember';
      const pitch = (ember ? 150 : 112) * (0.94 + Math.random() * 0.12);
      noiseHit({
        duration: ember ? 0.17 : 0.14,
        volume: ember ? 0.15 : 0.13,
        type: 'bandpass',
        frequency: ember ? 1600 : 850,
        q: 0.9,
        to: ember ? 900 : 500,
      });
      blip(pitch, { duration: 0.12, volume: 0.09, type: 'triangle', to: pitch * 0.55 });
    },

    place() {
      if (!ensure()) return;
      noiseHit({ duration: 0.09, volume: 0.09, type: 'bandpass', frequency: 1100, q: 0.7 });
      const pitch = 170 * (0.95 + Math.random() * 0.1);
      blip(pitch, { duration: 0.1, volume: 0.07, type: 'triangle', to: 130 });
    },

    /** One soft boot on the basalt, varied so a long walk does not turn into a metronome. */
    step() {
      if (!ensure()) return;
      noiseHit({
        duration: 0.07,
        volume: 0.05 + Math.random() * 0.012,
        type: 'lowpass',
        frequency: 520 + Math.random() * 160,
      });
      blip(96 + Math.random() * 18, { duration: 0.06, volume: 0.03, type: 'sine', to: 62 });
    },

    cold() {
      if (!ensure()) return;
      noiseHit({ duration: 0.4, volume: 0.09, type: 'highpass', frequency: 1500, q: 0.6, to: 2600 });
      blip(1500 + Math.random() * 300, { duration: 0.34, volume: 0.035, type: 'triangle', to: 220 });
      blip(2200, { duration: 0.22, volume: 0.018, type: 'sine', to: 500, delay: 0.045 });
    },

    hearth() {
      if (!ensure()) return;
      [130.81, 196, 261.63].forEach((frequency, index) => {
        blip(frequency, { duration: 1.1, volume: [0.05, 0.032, 0.022][index], type: 'sine', attack: 0.02, delay: index * 0.015 });
      });
      noiseHit({ duration: 0.7, volume: 0.05, frequency: 600, to: 240 });
    },

    signal() {
      if (!ensure()) return;
      [392, 523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) => {
        blip(frequency, { duration: 1.6, volume: 0.05, delay: index * 0.1 });
      });
      blip(196, { duration: 1.8, volume: 0.04, type: 'sine' });
      noiseHit({ duration: 0.8, volume: 0.04, type: 'bandpass', frequency: 2400, q: 0.8, to: 1600 });
    },

    denied() {
      if (!ensure()) return;
      blip(100, { duration: 0.12, volume: 0.05, type: 'square', to: 78 });
      blip(96, { duration: 0.1, volume: 0.035, type: 'square', to: 72, delay: 0.1 });
    },

    hurt() {
      if (!ensure()) return;
      noiseHit({ duration: 0.9, volume: 0.12, frequency: 700, to: 120 });
      blip(88, { duration: 0.9, volume: 0.08, type: 'sawtooth', to: 36 });
      blip(55, { duration: 1.2, volume: 0.06, type: 'sine', to: 30 });
    },

    win() {
      if (!ensure()) return;
      [440, 523.25, 659.25, 880, 1046.5].forEach((frequency, index) => {
        blip(frequency, { duration: 2.4, volume: 0.05, delay: index * 0.14 });
      });
      blip(110, { duration: 2.6, volume: 0.05, type: 'sine' });
      noiseHit({ duration: 1.2, volume: 0.05, frequency: 1200, to: 260 });
    },

    warn() {
      if (!ensure()) return;
      blip(92, { duration: 0.16, volume: 0.045, type: 'sine', to: 70 });
      blip(88, { duration: 0.2, volume: 0.03, type: 'sine', to: 66, delay: 0.19 });
    },

    ui() {
      if (!ensure()) return;
      blip(660, { duration: 0.07, volume: 0.03, type: 'sine', to: 520 });
    },
  };
}
