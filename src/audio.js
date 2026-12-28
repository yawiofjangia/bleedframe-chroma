import { COLOR_META, COLORS } from './constants.js';
import { CURATOR_IDS, curatorSrc, parseCuratorManifest } from './curator.js';
import { scoreState } from './score.js';

/**
 * WebAudio synth — starts on first user input. No external music assets.
 * Four generative layers (red pulse, blue arpeggio, green pluck, ivory shimmer)
 * drop as colors are stolen; finale is heartbeat/alarm; win restores ivory.
 */
export function createAudio() {
  /** @type {AudioContext|null} */
  let ctx = null;
  let muted = false;
  let started = false;
  /** @type {GainNode|null} */
  let masterGain = null;
  /** @type {DynamicsCompressorNode|null} */
  let compressor = null;
  /** @type {BiquadFilterNode|null} */
  let masterFilter = null;
  /** @type {OscillatorNode|null} */
  let detectOsc = null;
  /** @type {GainNode|null} */
  let detectGain = null;

  /** @type {Record<string, { gain: GainNode, oscs: OscillatorNode[], detuneTargets: OscillatorNode[] }>} */
  const layers = {};
  /** @type {GainNode|null} */
  let blueBus = null;
  /** @type {ReturnType<typeof scoreState>} */
  let lastScore = scoreState(0);
  let pending = { mask: 0, alarm: false, win: false };

  let probeDone = false;
  let probeInFlight = false;
  /** @type {Record<string, AudioBuffer>} */
  const voiceBuffers = {};

  let schedTimer = /** @type {ReturnType<typeof setInterval>|null} */ (null);
  let arpNext = 0;
  let arpStep = 0;
  let pluckNext = 0;
  let bellNext = 0;
  let hbNext = 0;

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      masterGain = ctx.createGain();
      masterGain.gain.value = muted ? 0 : 1;
      compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 12;
      compressor.ratio.value = 3.5;
      compressor.attack.value = 0.008;
      compressor.release.value = 0.18;
      masterFilter = ctx.createBiquadFilter();
      masterFilter.type = 'lowpass';
      masterFilter.frequency.value = 12000;
      masterGain.connect(compressor);
      compressor.connect(masterFilter);
      masterFilter.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function out() {
    return masterGain || masterFilter || ctx?.destination;
  }

  function rampGain(node, value, dur = 0.9) {
    if (!node || !ctx) return;
    const t = ctx.currentTime;
    node.gain.cancelScheduledValues(t);
    node.gain.setValueAtTime(Math.max(0.0001, node.gain.value || 0.0001), t);
    node.gain.exponentialRampToValueAtTime(Math.max(0.0001, value), t + dur);
  }

  function startLayers(c) {
    // red — low strings / pulse
    {
      const gain = c.createGain();
      gain.gain.value = 0;
      gain.connect(out());
      const o1 = c.createOscillator();
      o1.type = 'sine';
      o1.frequency.value = 55;
      const o2 = c.createOscillator();
      o2.type = 'triangle';
      o2.frequency.value = 110;
      const g2 = c.createGain();
      g2.gain.value = 0.4;
      const lfo = c.createOscillator();
      lfo.frequency.value = 1.12;
      const lfoG = c.createGain();
      lfoG.gain.value = 0.22;
      lfo.connect(lfoG);
      lfoG.connect(g2.gain);
      const g1 = c.createGain();
      g1.gain.value = 0.7;
      o1.connect(g1);
      g1.connect(gain);
      o2.connect(g2);
      g2.connect(gain);
      o1.start();
      o2.start();
      lfo.start();
      layers.red = { gain, oscs: [o1, o2, lfo], detuneTargets: [o1, o2] };
    }
    // blue — arpeggio bus (notes scheduled)
    {
      blueBus = c.createGain();
      blueBus.gain.value = 0;
      blueBus.connect(out());
      layers.blue = { gain: blueBus, oscs: [], detuneTargets: [] };
    }
    // green — pluck / woodwind-ish bed
    {
      const gain = c.createGain();
      gain.gain.value = 0;
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 780;
      bp.Q.value = 1.1;
      gain.connect(bp);
      bp.connect(out());
      const o1 = c.createOscillator();
      o1.type = 'triangle';
      o1.frequency.value = 196;
      const o2 = c.createOscillator();
      o2.type = 'sine';
      o2.frequency.value = 294;
      const g1 = c.createGain();
      g1.gain.value = 0.45;
      const g2 = c.createGain();
      g2.gain.value = 0.28;
      const vib = c.createOscillator();
      vib.frequency.value = 5.1;
      const vibG = c.createGain();
      vibG.gain.value = 3.5;
      vib.connect(vibG);
      vibG.connect(o2.frequency);
      o1.connect(g1);
      g1.connect(gain);
      o2.connect(g2);
      g2.connect(gain);
      o1.start();
      o2.start();
      vib.start();
      layers.green = { gain, oscs: [o1, o2, vib], detuneTargets: [o1, o2] };
    }
    // ivory — high bell / shimmer bed
    {
      const gain = c.createGain();
      gain.gain.value = 0;
      gain.connect(out());
      const o1 = c.createOscillator();
      o1.type = 'sine';
      o1.frequency.value = 880;
      const o2 = c.createOscillator();
      o2.type = 'sine';
      o2.frequency.value = 1320;
      const g1 = c.createGain();
      g1.gain.value = 0.22;
      const g2 = c.createGain();
      g2.gain.value = 0.1;
      const lfo = c.createOscillator();
      lfo.frequency.value = 0.13;
      const lfoG = c.createGain();
      lfoG.gain.value = 0.07;
      lfo.connect(lfoG);
      lfoG.connect(g2.gain);
      o1.connect(g1);
      g1.connect(gain);
      o2.connect(g2);
      g2.connect(gain);
      o1.start();
      o2.start();
      lfo.start();
      layers.ivory = { gain, oscs: [o1, o2, lfo], detuneTargets: [o1, o2] };
    }
  }

  function applyScore() {
    lastScore = scoreState(pending.mask, { alarm: pending.alarm, win: pending.win });
    if (!started || !ctx) return;
    const peak = { red: 0.038, blue: 0.034, green: 0.028, ivory: 0.022 };
    for (const color of COLORS) {
      const spec = lastScore.layers[color];
      const node = layers[color];
      if (!node) continue;
      const target = muted ? 0 : spec.gain * peak[color];
      rampGain(node.gain, Math.max(0.0001, target), spec.present ? 1.1 : 1.35);
      const cents = spec.detuneCents;
      for (const o of node.detuneTargets) {
        try {
          o.detune.cancelScheduledValues(ctx.currentTime);
          o.detune.linearRampToValueAtTime(cents, ctx.currentTime + 1.1);
        } catch {
          /* ignore */
        }
      }
    }
    if (masterFilter) {
      const dark = lastScore.nearSilence ? 1400 : lastScore.stolen >= 2 ? 5200 : 12000;
      masterFilter.frequency.linearRampToValueAtTime(dark, ctx.currentTime + 1.2);
    }
  }

  function tickSched() {
    if (!ctx || !started || muted) return;
    const now = ctx.currentTime;
    const s = lastScore;

    if (s.layers.blue.present && blueBus) {
      if (arpNext < now) arpNext = now;
      while (arpNext < now + 0.35) {
        const notes = [220, 277.18, 329.63, 293.66];
        const freq = notes[arpStep % notes.length] * (s.layers.blue.detuned ? 0.94 : 1);
        arpStep += 1;
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'triangle';
        o.frequency.value = freq;
        g.gain.setValueAtTime(0.0001, arpNext);
        g.gain.exponentialRampToValueAtTime(0.045, arpNext + 0.018);
        g.gain.exponentialRampToValueAtTime(0.0001, arpNext + 0.26);
        o.connect(g);
        g.connect(blueBus);
        o.start(arpNext);
        o.stop(arpNext + 0.3);
        arpNext += 0.3;
      }
    }

    if (s.layers.green.present) {
      if (pluckNext < now) pluckNext = now + 0.4;
      if (now >= pluckNext - 0.05) {
        beep(392, 0.14, 'triangle', 0.035, Math.max(0, pluckNext - now));
        beep(494, 0.18, 'sine', 0.02, Math.max(0, pluckNext - now) + 0.05);
        pluckNext += 1.55;
      }
    }

    if (s.layers.ivory.present) {
      if (bellNext < now) bellNext = now + 0.2;
      if (now >= bellNext - 0.05) {
        const when = Math.max(0, bellNext - now);
        beep(1760, 0.4, 'sine', 0.028, when);
        beep(1320, 0.55, 'sine', 0.016, when + 0.04);
        bellNext += 2.35;
      }
    }

    if (s.heartbeat && s.heartbeatHz > 0) {
      if (hbNext < now) hbNext = now;
      const period = 1 / s.heartbeatHz;
      if (now >= hbNext - 0.02) {
        const when = Math.max(0, hbNext - now);
        noiseBurst(0.07, s.alarm ? 0.1 : 0.07, when, 30, 220);
        beep(48, 0.11, 'sine', s.alarm ? 0.12 : 0.08, when);
        beep(72, 0.08, 'triangle', 0.04, when + 0.16);
        hbNext += period;
      }
    }
  }

  async function probeCuratorVoices() {
    if (probeDone || probeInFlight) return;
    probeInFlight = true;
    try {
      const manUrl = new URL('audio/curator-manifest.json', document.baseURI).href;
      const res = await fetch(manUrl);
      if (res.ok) {
        const json = await res.json();
        const avail = parseCuratorManifest(json);
        const c = ensure();
        for (const id of avail) {
          const url = new URL(curatorSrc(id), document.baseURI).href;
          const r = await fetch(url);
          if (!r.ok) continue;
          const arr = await r.arrayBuffer();
          if (c) {
            voiceBuffers[id] = await c.decodeAudioData(arr.slice(0));
          }
        }
      }
    } catch {
      /* missing optional VO must not throw or 404-spam: only listed files are fetched */
    }
    probeDone = true;
    probeInFlight = false;
  }

  function start() {
    if (started) return;
    const c = ensure();
    if (!c) return;
    started = true;

    startLayers(c);
    applyScore();

    detectGain = c.createGain();
    detectGain.gain.value = 0;
    detectGain.connect(out());
    detectOsc = c.createOscillator();
    detectOsc.type = 'sawtooth';
    detectOsc.frequency.value = 180;
    const detectLp = c.createBiquadFilter();
    detectLp.type = 'lowpass';
    detectLp.frequency.value = 900;
    detectOsc.connect(detectLp);
    detectLp.connect(detectGain);
    detectOsc.start();

    arpNext = c.currentTime + 0.15;
    pluckNext = c.currentTime + 0.8;
    bellNext = c.currentTime + 1.1;
    hbNext = c.currentTime + 0.4;
    if (!schedTimer) schedTimer = setInterval(tickSched, 220);

    probeCuratorVoices();
  }

  function beep(freq, dur, type = 'sine', vol = 0.12, when = 0) {
    if (muted) return;
    const c = ensure();
    if (!c || !started) return;
    const t0 = c.currentTime + when;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    g.connect(out());
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  /** Short noise burst for blade / foot / impact body. */
  function noiseBurst(dur, vol = 0.08, when = 0, hp = 400, lp = 4000) {
    if (muted) return;
    const c = ensure();
    if (!c || !started) return;
    const t0 = c.currentTime + when;
    const n = Math.max(1, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, n, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < n; i++) data[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = buf;
    const hpF = c.createBiquadFilter();
    hpF.type = 'highpass';
    hpF.frequency.value = hp;
    const lpF = c.createBiquadFilter();
    lpF.type = 'lowpass';
    lpF.frequency.value = lp;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(hpF);
    hpF.connect(lpF);
    lpF.connect(g);
    g.connect(out());
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  function sweep(freq0, freq1, dur, type = 'sine', vol = 0.1, when = 0) {
    if (muted) return;
    const c = ensure();
    if (!c || !started) return;
    const t0 = c.currentTime + when;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq0, t0);
    o.frequency.exponentialRampToValueAtTime(Math.max(40, freq1), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    g.connect(out());
    o.start(t0);
    o.stop(t0 + dur + 0.04);
  }

  function curatorChime() {
    beep(660, 0.12, 'sine', 0.055);
    beep(880, 0.2, 'triangle', 0.04, 0.07);
    beep(1180, 0.28, 'sine', 0.025, 0.14);
  }

  return {
    start,
    isMuted: () => muted,
    toggleMute() {
      muted = !muted;
      if (masterGain && ctx) {
        const t = ctx.currentTime;
        masterGain.gain.cancelScheduledValues(t);
        masterGain.gain.setValueAtTime(masterGain.gain.value, t);
        masterGain.gain.linearRampToValueAtTime(muted ? 0 : 1, t + 0.04);
      }
      if (detectGain && muted) detectGain.gain.value = 0;
      return muted;
    },
    setMuted(v) {
      muted = !!v;
      if (masterGain) masterGain.gain.value = muted ? 0 : 1;
    },
    setScore(mask, opts = {}) {
      pending = { mask: mask | 0, alarm: !!opts.alarm, win: !!opts.win };
      applyScore();
      return lastScore;
    },
    getScore() {
      return lastScore;
    },
    hasCuratorVoice() {
      return CURATOR_IDS.some((id) => !!voiceBuffers[id]);
    },
    hasCuratorFile(id) {
      return !!voiceBuffers[id];
    },
    curator(id) {
      if (muted || !started) {
        return;
      }
      const buf = voiceBuffers[id];
      const c = ensure();
      if (buf && c) {
        const src = c.createBufferSource();
        const g = c.createGain();
        g.gain.value = 0.85;
        src.buffer = buf;
        src.connect(g);
        g.connect(out());
        src.start();
        return;
      }
      curatorChime();
    },
    titleSting() {
      const notes = [220, 330, 440, 554];
      notes.forEach((n, i) => beep(n, 0.38, i % 2 ? 'triangle' : 'sine', 0.09, i * 0.07));
      noiseBurst(0.12, 0.04, 0.02, 1200, 7000);
    },
    forgetSweep() {
      sweep(1400, 70, 0.85, 'sawtooth', 0.07, 0);
      sweep(900, 90, 0.7, 'sine', 0.05, 0.04);
      noiseBurst(0.45, 0.06, 0.02, 200, 2400);
    },
    stealChime(color) {
      const pitch = COLOR_META[color]?.pitch ?? 300;
      noiseBurst(0.09, 0.14, 0, 800, 6000);
      sweep(pitch * 1.8, pitch * 0.7, 0.18, 'sawtooth', 0.09, 0);
      beep(pitch, 0.32, 'triangle', 0.18, 0.02);
      beep(pitch * 1.5, 0.42, 'sine', 0.11, 0.1);
      beep(pitch * 2, 0.5, 'sine', 0.07, 0.18);
      this.forgetSweep();
    },
    unlockAbility() {
      beep(520, 0.12, 'triangle', 0.1);
      beep(780, 0.22, 'sine', 0.08, 0.1);
      beep(1040, 0.28, 'sine', 0.05, 0.2);
    },
    footstep() {
      noiseBurst(0.04, 0.045, 0, 120, 900);
      beep(70 + Math.random() * 35, 0.05, 'triangle', 0.035);
    },
    caught() {
      noiseBurst(0.18, 0.16, 0, 80, 1200);
      beep(55, 0.28, 'square', 0.2);
      beep(38, 0.45, 'sawtooth', 0.12, 0.04);
      sweep(220, 60, 0.35, 'sawtooth', 0.08, 0.08);
    },
    win() {
      const notes = [261.63, 329.63, 392, 523.25];
      notes.forEach((n, i) => beep(n, 0.55, 'triangle', 0.11, i * 0.09));
      beep(659.25, 0.8, 'sine', 0.07, 0.36);
      noiseBurst(0.2, 0.06, 0.05, 2000, 8000);
    },
    alarmCue() {
      beep(880, 0.12, 'square', 0.07);
      beep(660, 0.18, 'sawtooth', 0.05, 0.1);
      sweep(420, 180, 0.28, 'sawtooth', 0.06, 0.04);
    },
    burn() {
      noiseBurst(0.22, 0.1, 0, 200, 2800);
      beep(180, 0.2, 'sawtooth', 0.09);
      beep(120, 0.35, 'triangle', 0.07, 0.1);
      sweep(300, 90, 0.3, 'sawtooth', 0.05, 0.05);
    },
    dash() {
      noiseBurst(0.14, 0.1, 0, 600, 5000);
      sweep(420, 140, 0.2, 'sine', 0.1, 0);
      beep(200, 0.16, 'triangle', 0.05, 0.04);
    },
    sprout() {
      noiseBurst(0.1, 0.05, 0, 1500, 7000);
      beep(400, 0.15, 'sine', 0.08);
      beep(520, 0.22, 'triangle', 0.06, 0.08);
      beep(660, 0.18, 'sine', 0.04, 0.16);
    },
    setDetection(level) {
      if (!detectGain || !detectOsc || muted || !started) return;
      detectGain.gain.value = level > 0.05 ? level * 0.075 : 0;
      detectOsc.frequency.value = 180 + level * 380;
    },
    ui() {
      beep(520, 0.06, 'sine', 0.05);
    },
  };
}
