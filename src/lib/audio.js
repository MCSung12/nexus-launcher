// Moteur audio : jingle d'ouverture, sons d'interface et musique de fond générative (Web Audio, aucun fichier requis).

const midi = (n) => 440 * 2 ** ((n - 69) / 12);

// Progression rêveuse en la mineur : Am9 – Fmaj7 – Cmaj7 – G6
const PROGRESSION = [
  { bass: 45, pad: [60, 64, 67, 71], sparkle: [72, 76, 79, 81, 83] },
  { bass: 41, pad: [57, 60, 64, 67], sparkle: [69, 72, 76, 77, 79] },
  { bass: 48, pad: [59, 64, 67, 71], sparkle: [71, 72, 76, 79, 83] },
  { bass: 43, pad: [59, 62, 64, 67], sparkle: [71, 74, 76, 79, 81] },
];
const CHORD_LEN = 9.6; // secondes

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.musicEnabled = false;
    this.volume = 0.35;
    this.sfxEnabled = true;
    this.source = 'ambient';
    this.tracks = [];
    this.holds = new Set(); // raisons de mise en pause (fenêtre inactive, jeu lancé…)
    this.timer = null;
    this.nextChordAt = 0;
    this.chordIndex = 0;
    this.audioEl = null;
    this.trackIndex = -1;
    this.onTrack = null;
    // OST jouée au survol d'une boîte
    this.ostEnabled = true;
    this.ostVolume = 0.55;
    this.ostEl = null;
    this.ostId = null;
    this.ostWanted = null; // { id, url }
    this.ostPos = new Map();
    this.ostToken = 0;
  }

  ensure() {
    if (this.ctx) return this.ctx;
    const ctx = new AudioContext({ latencyHint: 'playback' });
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 3;
    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(comp).connect(ctx.destination);
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    comp.connect(this.analyser);
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0;
    this.musicBus.connect(this.master);
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 0.8;
    this.sfxBus.connect(this.master);
    // réverbération (réponse impulsionnelle synthétique)
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this._impulse(4.2, 2.6);
    this.reverbOut = ctx.createGain();
    this.reverbOut.gain.value = 0.9;
    this.reverb.connect(this.reverbOut).connect(this.master);
    // écho pour les notes scintillantes
    this.delay = ctx.createDelay(2);
    this.delay.delayTime.value = 0.6;
    const fb = ctx.createGain();
    fb.gain.value = 0.38;
    const dl = ctx.createBiquadFilter();
    dl.type = 'lowpass';
    dl.frequency.value = 2600;
    this.delay.connect(dl).connect(fb).connect(this.delay);
    this.delay.connect(this.reverb);
    this.delayOut = ctx.createGain();
    this.delayOut.gain.value = 0.5;
    this.delay.connect(this.delayOut).connect(this.musicBus);
    // LFO lent pour faire respirer le filtre des nappes
    this.lfo = ctx.createOscillator();
    this.lfo.frequency.value = 0.045;
    this.lfoGain = ctx.createGain();
    this.lfoGain.gain.value = 380;
    this.lfo.connect(this.lfoGain);
    this.lfo.start();
    this.noise = this._noiseBuffer(2);
    this.ostBus = ctx.createGain();
    this.ostBus.gain.value = 0;
    this.ostBus.connect(this.master);
    return ctx;
  }

  _impulse(seconds, decay) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** decay;
    }
    return buf;
  }

  _noiseBuffer(seconds) {
    const ctx = this.ctx;
    const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  async resume() {
    const ctx = this.ensure();
    if (ctx.state === 'suspended') { try { await ctx.resume(); } catch { /* geste requis */ } }
    return ctx.state;
  }

  state() { return this.ctx ? this.ctx.state : 'none'; }

  // niveau de sortie en dBFS (sert à l'égaliseur animé et aux tests)
  level() {
    if (!this.analyser) return -Infinity;
    const d = new Float32Array(this.analyser.fftSize);
    this.analyser.getFloatTimeDomainData(d);
    let s = 0;
    for (let i = 0; i < d.length; i++) s += d[i] * d[i];
    return 10 * Math.log10(s / d.length + 1e-12);
  }

  // ---------- sons d'interface ----------
  _blip(freq, { type = 'sine', dur = 0.06, gain = 0.05, at = 0, to = null, rev = 0.15 } = {}) {
    if (!this.sfxEnabled || !this.ctx || this.ctx.state !== 'running') return;
    const ctx = this.ctx;
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.sfxBus);
    if (rev) { const s = ctx.createGain(); s.gain.value = rev; g.connect(s).connect(this.reverb); }
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  hover() { this._blip(2200, { dur: 0.045, gain: 0.022, to: 1800, rev: 0.05 }); }
  tab() { this._blip(1318.5, { type: 'triangle', dur: 0.09, gain: 0.05 }); this._blip(1975.5, { type: 'triangle', dur: 0.14, gain: 0.04, at: 0.055 }); }
  open() { [880, 1108.7, 1318.5].forEach((f, i) => this._blip(f, { type: 'sine', dur: 0.5, gain: 0.035, at: i * 0.05, rev: 0.4 })); }
  close() { this._blip(990, { type: 'sine', dur: 0.18, gain: 0.03, to: 660, rev: 0.2 }); }

  launch() {
    if (!this.sfxEnabled || !this.ctx || this.ctx.state !== 'running') return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const n = ctx.createBufferSource();
    n.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(300, t);
    bp.frequency.exponentialRampToValueAtTime(5000, t + 0.6);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.12, t + 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);
    n.connect(bp).connect(g).connect(this.sfxBus);
    n.start(t);
    n.stop(t + 0.8);
    [69, 73, 76, 81].forEach((m, i) => this._blip(midi(m), { type: 'triangle', dur: 1.4, gain: 0.04, at: 0.35 + i * 0.06, rev: 0.5 }));
  }

  // ---------- jingle d'ouverture (≈ 3 s) ----------
  intro() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.05;
    const out = ctx.createGain();
    out.gain.value = 0.9;
    out.connect(this.master);
    const rs = ctx.createGain();
    rs.gain.value = 0.5;
    out.connect(rs).connect(this.reverb);
    // souffle montant
    const n = ctx.createBufferSource();
    n.buffer = this.noise;
    n.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 0.9;
    bp.frequency.setValueAtTime(160, t);
    bp.frequency.exponentialRampToValueAtTime(4200, t + 1.15);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0, t);
    ng.gain.linearRampToValueAtTime(0.16, t + 1.0);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 1.45);
    n.connect(bp).connect(ng).connect(out);
    n.start(t);
    n.stop(t + 1.6);
    // impact grave
    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(110, t + 1.15);
    sub.frequency.exponentialRampToValueAtTime(42, t + 1.9);
    sg.gain.setValueAtTime(0, t + 1.15);
    sg.gain.linearRampToValueAtTime(0.5, t + 1.17);
    sg.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
    sub.connect(sg).connect(out);
    sub.start(t + 1.15);
    sub.stop(t + 2.3);
    // accord cristallin (la majeur 9)
    const bell = [57, 64, 69, 73, 76, 80, 83];
    bell.forEach((m, i) => {
      const at = t + 1.15 + i * 0.045;
      for (const [mult, amp] of [[1, 1], [2.01, 0.35], [3.98, 0.12]]) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.value = midi(m) * mult;
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(0.045 * amp, at + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, at + 3.2 - i * 0.15);
        o.connect(g).connect(out);
        o.start(at);
        o.stop(at + 3.4);
      }
    });
  }

  // ---------- musique de fond ----------
  configure({ enabled, volume, source, tracks, sfx }) {
    if (sfx !== undefined) this.sfxEnabled = sfx;
    if (volume !== undefined) this.volume = volume;
    const srcChanged = (source !== undefined && source !== this.source) || (tracks && tracks !== this.tracks);
    if (source !== undefined) this.source = source;
    if (tracks) this.tracks = tracks;
    if (enabled !== undefined) this.musicEnabled = enabled;
    if (srcChanged) this._stopAll();
    this._apply();
  }

  hold(reason, on) {
    if (on) this.holds.add(reason); else this.holds.delete(reason);
    this._apply();
    this._applyOst();
  }

  playing() { return this.musicEnabled && this.holds.size === 0; }

  // ---------- OST au survol ----------
  configureOst({ enabled, volume }) {
    if (enabled !== undefined) this.ostEnabled = enabled;
    if (volume !== undefined) this.ostVolume = volume;
    this._applyOst();
  }

  // url = fichier de l'OST en cache ; null = arrêter (fondu)
  setOst(id, url) {
    this.ostWanted = id && url ? { id, url } : null;
    this._applyOst();
  }

  ostPlaying() { return !!(this.ostEl && !this.ostEl.paused && this.ostId && this.ostWanted && this.ostWanted.id === this.ostId); }

  _ostBlocked() {
    // pas d'OST pendant l'intro, quand la fenêtre est inactive ou pendant une partie
    for (const r of this.holds) if (r !== 'ost') return true;
    return false;
  }

  _applyOst() {
    if (!this.ctx) return;
    const want = this.ostEnabled && this.ostWanted && !this._ostBlocked() ? this.ostWanted : null;
    const ctx = this.ctx;
    const g = this.ostBus.gain;
    const now = ctx.currentTime;
    const token = ++this.ostToken;
    if (!want) {
      // fondu de sortie puis pause (on garde la position pour reprendre au même endroit)
      if (this.holds.has('ost')) { this.holds.delete('ost'); this._apply(); }
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      g.linearRampToValueAtTime(0, now + 0.9);
      setTimeout(() => {
        if (token !== this.ostToken || !this.ostEl) return;
        if (this.ostId) this.ostPos.set(this.ostId, this.ostEl.currentTime);
        this.ostEl.pause();
      }, 950);
      return;
    }
    if (!this.ostEl) {
      const a = new Audio();
      a.crossOrigin = 'anonymous';
      a.loop = true;
      a.preload = 'auto';
      ctx.createMediaElementSource(a).connect(this.ostBus);
      this.ostEl = a;
    }
    // la musique de fond s'efface pendant l'OST
    if (!this.holds.has('ost')) { this.holds.add('ost'); this._apply(); }
    const a = this.ostEl;
    const fadeIn = () => {
      const t = ctx.currentTime;
      g.cancelScheduledValues(t);
      g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(this.ostVolume, t + 1.2);
    };
    if (this.ostId === want.id && this.ostUrl === want.url) {
      if (a.paused) a.play().catch(() => {});
      fadeIn();
      return;
    }
    // changement de jeu : fondu court de l'ancienne OST puis bascule
    const wasPlaying = !a.paused && g.value > 0.01;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(0, now + (wasPlaying ? 0.25 : 0.01));
    setTimeout(() => {
      if (token !== this.ostToken) return;
      if (this.ostId) this.ostPos.set(this.ostId, a.currentTime);
      this.ostId = want.id;
      this.ostUrl = want.url;
      a.src = want.url;
      const pos = this.ostPos.get(want.id) || 0;
      const start = () => {
        if (token !== this.ostToken) return;
        if (pos && a.duration && pos < a.duration - 3) a.currentTime = pos;
        a.play().then(fadeIn).catch(() => {});
      };
      if (a.readyState >= 1) start(); else a.addEventListener('loadedmetadata', start, { once: true });
    }, wasPlaying ? 260 : 10);
  }

  _apply() {
    if (!this.ctx) return;
    const want = this.playing();
    const t = this.ctx.currentTime;
    const g = this.musicBus.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    const useFolder = this.source === 'folder' && this.tracks.length;
    if (want) {
      g.linearRampToValueAtTime(this.volume * (useFolder ? 0.9 : 0.75), t + 1.6);
      if (useFolder) this._playFolder(); else this._startAmbient();
    } else {
      g.linearRampToValueAtTime(0, t + 0.9);
      clearTimeout(this._pauseT);
      this._pauseT = setTimeout(() => {
        if (this.playing()) return;
        this._stopAmbient();
        if (this.audioEl) this.audioEl.pause();
      }, 1000);
    }
  }

  _stopAll() {
    this._stopAmbient();
    if (this.audioEl) { this.audioEl.pause(); this.audioEl.src = ''; }
  }

  _startAmbient() {
    if (this.timer) return;
    if (this.audioEl) this.audioEl.pause();
    this.nextChordAt = Math.max(this.ctx.currentTime + 0.1, this.nextChordAt);
    const tick = () => {
      const now = this.ctx.currentTime;
      while (this.nextChordAt < now + 1.5) {
        this._scheduleChord(PROGRESSION[this.chordIndex % PROGRESSION.length], this.nextChordAt);
        this.chordIndex++;
        this.nextChordAt += CHORD_LEN;
      }
    };
    tick();
    this.timer = setInterval(tick, 400);
  }

  _stopAmbient() {
    clearInterval(this.timer);
    this.timer = null;
  }

  _scheduleChord(chord, t0) {
    const ctx = this.ctx;
    const end = t0 + CHORD_LEN;
    // nappes : 2 oscillateurs désaccordés par note, filtre passe-bas qui respire
    chord.pad.forEach((m, i) => {
      for (const det of [-7, 7]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = midi(m);
        o.detune.value = det + (Math.random() * 4 - 2);
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = 900 + i * 60;
        f.Q.value = 0.6;
        this.lfoGain.connect(f.frequency);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t0);
        g.gain.linearRampToValueAtTime(0.018, t0 + 2.8);
        g.gain.setValueAtTime(0.018, end - 0.4);
        g.gain.linearRampToValueAtTime(0, end + 3.2);
        o.connect(f).connect(g);
        g.connect(this.musicBus);
        const s = ctx.createGain();
        s.gain.value = 0.55;
        g.connect(s).connect(this.reverb);
        o.start(t0);
        o.stop(end + 3.4);
        o.onended = () => { try { this.lfoGain.disconnect(f.frequency); } catch { /* déjà fait */ } };
      }
    });
    // basse douce
    const b = ctx.createOscillator();
    b.type = 'sine';
    b.frequency.value = midi(chord.bass);
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0, t0);
    bg.gain.linearRampToValueAtTime(0.09, t0 + 1.5);
    bg.gain.setValueAtTime(0.09, end - 0.5);
    bg.gain.linearRampToValueAtTime(0, end + 1.5);
    b.connect(bg).connect(this.musicBus);
    b.start(t0);
    b.stop(end + 1.6);
    // notes scintillantes clairsemées
    const step = CHORD_LEN / 16;
    for (let k = 1; k < 16; k++) {
      if (Math.random() > 0.32) continue;
      const at = t0 + k * step + (Math.random() * 0.04);
      const m = chord.sparkle[Math.floor(Math.random() * chord.sparkle.length)];
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = midi(m);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(0.03, at + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 1.6);
      o.connect(g);
      g.connect(this.musicBus);
      g.connect(this.delay);
      const s = ctx.createGain();
      s.gain.value = 0.6;
      g.connect(s).connect(this.reverb);
      o.start(at);
      o.stop(at + 1.7);
    }
  }

  _playFolder() {
    this._stopAmbient();
    if (!this.audioEl) {
      const a = new Audio();
      a.crossOrigin = 'anonymous';
      a.preload = 'auto';
      a.addEventListener('ended', () => this._next());
      a.addEventListener('error', () => setTimeout(() => this._next(), 500));
      this.ctx.createMediaElementSource(a).connect(this.musicBus);
      this.audioEl = a;
    }
    if (!this.audioEl.src || this.audioEl.src === location.href) this._next();
    else this.audioEl.play().catch(() => {});
  }

  _next() {
    if (!this.tracks.length) return;
    let i = Math.floor(Math.random() * this.tracks.length);
    if (this.tracks.length > 1 && i === this.trackIndex) i = (i + 1) % this.tracks.length;
    this.trackIndex = i;
    const tr = this.tracks[i];
    this.audioEl.src = tr.url;
    if (this.onTrack) this.onTrack(tr);
    if (this.playing()) this.audioEl.play().catch(() => {});
  }

  skip() { if (this.source === 'folder' && this.audioEl) this._next(); }
  currentTrack() { return this.source === 'folder' && this.trackIndex >= 0 ? this.tracks[this.trackIndex] : null; }
}

export const sound = new SoundEngine();
