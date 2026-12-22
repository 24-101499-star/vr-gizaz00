// Sound: start with the tour. Spatial animal calls, generated wind / water / night insects,
// UI feedback tones and an optional quiet Hijaz-mode music bed.
import * as THREE from 'three';
import { SPECIES, PERSONA } from './data.js';
import { riverX, WATER_Y } from './terrain.js';

export class Sound {
  constructor(camera) {
    this.listener = new THREE.AudioListener();
    camera.add(this.listener);
    this.ctx = this.listener.context;
    this.enabled = false; this.musicOn = true; this.musicAllowed = false; this.narrateOn = true; this.birdLevel = 1; this.chirpT = 2;
    this.listener.setMasterVolume(window.gzAudio?.enabled ? 1 : 0);
    this.buffers = {}; this.calls = []; this.loops = [];
    this.fx = this.ctx.createGain(); this.fx.gain.value = 0.5; this.fx.connect(this.listener.getInput());
    this.musicGain = window.gzAudio?.gain || this.ctx.createGain();
    this.musicGain.disconnect(); this.musicGain.gain.value = 0; this.musicGain.connect(this.listener.getInput());
    this.started = false;
  }

  noiseBuffer(seconds = 4, type = 'brown') {
    const n = this.ctx.sampleRate * seconds, b = this.ctx.createBuffer(1, n, this.ctx.sampleRate), d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; last = type === 'brown' ? (last + 0.02 * w) / 1.02 : w; d[i] = last * (type === 'brown' ? 3.5 : 0.4); }
    // fade the loop seam
    for (let i = 0; i < 2000; i++) { d[i] *= i / 2000; d[n - 1 - i] *= i / 2000; }
    return b;
  }

  cricketBuffer() {
    const sr = this.ctx.sampleRate, n = sr * 3, b = this.ctx.createBuffer(1, n, sr), d = b.getChannelData(0);
    for (let c = 0; c < 14; c++) {
      const t0 = Math.random() * 2.6, f = 4200 + Math.random() * 900;
      for (let k = 0; k < 4; k++) for (let i = 0; i < sr * 0.018; i++) {
        const idx = Math.floor((t0 + k * 0.045) * sr) + i; if (idx >= n) break;
        d[idx] += Math.sin(2 * Math.PI * f * i / sr) * Math.sin(Math.PI * i / (sr * 0.018)) * 0.12;
      }
    }
    return b;
  }

  async load(scene, animals, onProgress) {
    this.scene = scene;
    const loader = new THREE.AudioLoader();
    const ids = Object.keys(SPECIES);
    await Promise.all(ids.map(async (id) => {
      try { this.buffers[id] = await loader.loadAsync(SPECIES[id].sound); } catch (e) { console.warn('sound', id, e); }
      onProgress && onProgress();
    }));
    try { this.buffers.forest = await loader.loadAsync('xr/world/assets/audio/forest-ambience.mp3'); } catch (e) {}
    // Reuse the music already playing during the loading screen.
    const early=window.gzAudio;
    if(early?.track){
      this.pendingTrack=true;
      early.track.then(buffer=>{
        this.pendingTrack=false;
        if(buffer){this.musicBuf=buffer;}
        else if(this.enabled&&this.musicOn&&this.musicAllowed)this.startMusic();
      });
    }
    // one positional emitter per animal
    for (const a of animals.list) {
      if (!this.buffers[a.id]) continue;
      const pa = new THREE.PositionalAudio(this.listener);
      pa.setBuffer(this.buffers[a.id]); pa.setRefDistance(a.id === 'elephant' ? 4 : a.id === 'lion' ? 10 : 5); pa.setRolloffFactor(1.2); pa.setVolume(a.id === 'elephant' ? 0.45 : 1.0);   // the trumpet is harsh up close
      pa.position.y = a.dims.y * 0.8;
      a.holder.add(pa); a.voice = pa; a.nextCall = 6 + Math.random() * 20;
    }
    // ambient beds
    const wind = new THREE.Audio(this.listener); wind.setBuffer(this.noiseBuffer(6, 'brown')); wind.setLoop(true); wind.setVolume(0.12);
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420; wind.setFilter(lp); this.windFilter = lp;
    this.wind = wind; this.loops.push(wind);
    if (this.buffers.forest) { const f = new THREE.Audio(this.listener); f.setBuffer(this.buffers.forest); f.setLoop(true); f.setVolume(0); this.forest = f; this.loops.push(f); }
    const crick = new THREE.Audio(this.listener); crick.setBuffer(this.cricketBuffer()); crick.setLoop(true); crick.setVolume(0); this.crickets = crick; this.loops.push(crick);
    // water: a few emitters along the channel
    const waterBuf = this.noiseBuffer(5, 'white');
    for (let z = -100; z <= 100; z += 40) {
      const w = new THREE.PositionalAudio(this.listener); w.setBuffer(waterBuf); w.setLoop(true); w.setRefDistance(6); w.setRolloffFactor(2); w.setVolume(0.35);
      const bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.6; w.setFilter(bp);
      const holder = new THREE.Object3D(); holder.position.set(riverX(z) - 6, WATER_Y + 0.2, z); holder.add(w); scene.add(holder);
      this.loops.push(w); (this.waterEm ??= []).push(w);
    }
    this.loadNight(loader, scene);
  }

  // ---- the night: real field recordings (Pixabay Content License / CC0, from the open-source Moodist library)
  // loaded in the background so they never delay the start
  loadNight(loader, scene) {
    const NB = 'xr/world/assets/audio/';
    const swap = (au, buf) => { const was = au.isPlaying; if (was) au.stop(); au.setBuffer(buf); if (was) au.play(); };
    loader.loadAsync(NB + 'night-crickets.mp3').then((b) => { swap(this.crickets, b); this.realCrickets = true; }).catch(() => {});
    loader.loadAsync(NB + 'night-river.mp3').then((b) => { for (const w of this.waterEm || []) { w.setFilter(null); swap(w, b); w.setVolume(0.55); w.setRefDistance(8); w.setRolloffFactor(1.6); } }).catch(() => {});
    loader.loadAsync(NB + 'night-frogs.mp3').then((b) => {
      // frogs live by the water: the lake shore and three spots along the Nile bank
      const spots = [[30 - 9, 40 + 6], [30 + 8, 40 - 7], [riverX(-40) - 10, -40], [riverX(-12) - 12, -16], [riverX(20) - 10, 20]];
      this.frogs = spots.map(([x, z], i) => {
        const f = new THREE.PositionalAudio(this.listener); f.setBuffer(b); f.setLoop(true); f.setRefDistance(5); f.setRolloffFactor(1.5); f.setVolume(0);
        f.offset = (i * 7.3) % 25;   // each spot starts at a different point, so they never croak in unison
        const h = new THREE.Object3D(); h.position.set(x, 0.1, z); h.add(f); scene.add(h);
        this.loops.push(f); if (this.started) { try { f.play(); } catch (e) {} }
        return f;
      });
    }).catch(() => {});
    loader.loadAsync(NB + 'night-owl.mp3').then((b) => {
      const o = new THREE.PositionalAudio(this.listener); o.setBuffer(b); o.setRefDistance(9); o.setRolloffFactor(1.1);
      const h = new THREE.Object3D(); h.add(o); scene.add(h); this.owl = o; this.owlT = 12;
    }).catch(() => {});
    this.roarT = 50;
  }
  // one hoot sequence, from a tree somewhere around you
  hoot() {
    const o = this.owl; if (!o || !this.enabled) return;
    const L = new THREE.Vector3(); this.listener.getWorldPosition(L);
    const a = Math.random() * Math.PI * 2, d = 14 + Math.random() * 16;
    o.parent.position.set(L.x + Math.cos(a) * d, 9 + Math.random() * 4, L.z + Math.sin(a) * d); o.parent.updateMatrixWorld(true);
    const seg = Math.random() < 0.5 ? [2.7, 3.6] : [8.6, 4.2];
    if (o.isPlaying) o.stop(); o.offset = seg[0]; o.duration = seg[1]; o.setPlaybackRate(0.94 + Math.random() * 0.1); o.setVolume(0.9); o.play();
  }

  ensureStarted() {
    if (this.ctx.state !== 'running') this.ctx.resume().catch(()=>{});
    if (this.started) return; this.started = true;
    for (const l of this.loops) { try { l.play(); } catch (e) {} }
  }

  setEnabled(on, resumeAudio = true) {
    this.enabled = on;
    if (on) {
      if (resumeAudio) this.ensureStarted();
      if (this.musicAllowed && this.musicOn) this.startMusic();
    } else {
      if (window.speechSynthesis) window.speechSynthesis.cancel();
      clearTimeout(this.speechTimer);
      this.activeUtterance = null;
    }
    this.listener.setMasterVolume(on ? 1 : 0);
    if (!on) this.musicGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2);
  }

  setMusic(on) {
    this.musicOn = on;
    this.musicGain.gain.setTargetAtTime(on && this.enabled && this.musicAllowed ? 0.5 : 0, this.ctx.currentTime, 0.8);
    if (on && this.enabled && this.musicAllowed) this.startMusic();
  }

  setMusicAllowed(on) {
    this.musicAllowed = !!on;
    if (this.musicAllowed && this.enabled && this.musicOn) {
      this.ensureStarted();
      this.musicGain.gain.setTargetAtTime(0.5, this.ctx.currentTime, 0.7);
      this.startMusic();
    } else if (!this.musicAllowed) {
      this.musicGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2);
      clearTimeout(this.musicTimer);
      this.musicTimer = null;
      if (this.drone) {
        this.drone.forEach(({ o }) => { try { o.stop(); } catch (e) {} });
        this.drone = null;
      }
      window.gzAudio?.deactivateWorldAudio?.();
    }
  }

  // plucked strings (Karplus–Strong, an oud/qanun-like timbre) over a soft drone, in maqam Hijaz on D
  pluckBuffer(freq, secs = 2.4, bright = 0.5) {
    const sr = this.ctx.sampleRate, n = Math.floor(sr * secs), b = this.ctx.createBuffer(1, n, sr), d = b.getChannelData(0);
    const N = Math.max(2, Math.round(sr / freq)), ring = new Float32Array(N);
    for (let i = 0; i < N; i++) ring[i] = (Math.random() * 2 - 1) * (0.6 + bright * 0.4);
    let idx = 0;
    for (let i = 0; i < n; i++) { const a = ring[idx], nx = ring[(idx + 1) % N]; const v = 0.4985 * (a + nx); ring[idx] = v; d[i] = a; idx = (idx + 1) % N; }
    for (let i = 0; i < 300; i++) d[n - 1 - i] *= i / 300;
    return b;
  }
  startMusic() {
    if (!this.musicAllowed || !this.enabled || !this.musicOn) return;
    // garden-audio owns the recorded soundtrack and starts it only during immersive VR.
    if (window.gzAudio?.activateWorldAudio) { window.gzAudio.activateWorldAudio(); return; }
    if(this.pendingTrack||this.musicSrc)return;
    // a real recorded track, if one is placed at xr/world/assets/audio/music.mp3, replaces the synthesized oud
    if (this.musicBuf) {
      if (this.musicSrc) return;
      const src = this.ctx.createBufferSource(); src.buffer = this.musicBuf; src.loop = true; src.connect(this.musicGain); src.start();
      this.musicSrc = src; return;
    }
    if (this.musicTimer) return;
    const scale = [146.83, 155.56, 185.0, 196.0, 220.0, 233.08, 261.63, 293.66, 311.13, 369.99, 392.0];
    this.plucks = this.plucks || scale.map((f) => this.pluckBuffer(f, 2.6));
    // drone: two detuned sines on D and A, slow swell
    if (!this.drone) {
      this.drone = [73.42, 110, 146.83].map((f, i) => { const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.type = 'sine'; o.frequency.value = f * (1 + (i - 1) * 0.002); g.gain.value = [0.05, 0.03, 0.015][i]; o.connect(g); g.connect(this.musicGain); o.start(); return { o, g }; });
    }
    let pos = 4;
    const phrase = () => {
      const t0 = this.ctx.currentTime + 0.05; let t = t0;
      const len = 5 + Math.floor(Math.random() * 5);
      for (let k = 0; k < len; k++) {
        pos = Math.max(0, Math.min(scale.length - 1, pos + [-2, -1, -1, 1, 1, 2, 0][Math.floor(Math.random() * 7)]));
        const src = this.ctx.createBufferSource(), g = this.ctx.createGain(), pan = this.ctx.createStereoPanner();
        src.buffer = this.plucks[pos]; g.gain.value = 0.16 + Math.random() * 0.06; pan.pan.value = Math.random() * 0.6 - 0.3;
        src.connect(g); g.connect(pan); pan.connect(this.musicGain); src.start(t);
        if (Math.random() < 0.25) { const s2 = this.ctx.createBufferSource(); s2.buffer = this.plucks[pos]; const g2 = this.ctx.createGain(); g2.gain.value = 0.07; s2.connect(g2); g2.connect(this.musicGain); s2.start(t + 0.09); }
        t += [0.35, 0.5, 0.7, 0.7, 1.0][Math.floor(Math.random() * 5)];
      }
      if (Math.random() < 0.5) pos = 4;
      this.musicTimer = setTimeout(phrase, (t - t0 + 2.5 + Math.random() * 3) * 1000);
    };
    phrase();
  }

  // daytime birdsong: short frequency sweeps, scattered around the listener
  chirp() {
    if (!this.enabled) return;
    const t = this.ctx.currentTime, pan = this.ctx.createStereoPanner(); pan.pan.value = Math.random() * 1.6 - 0.8; pan.connect(this.listener.getInput());
    const base = 2200 + Math.random() * 2400, notes = 2 + Math.floor(Math.random() * 5);
    for (let i = 0; i < notes; i++) {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain(), st = t + i * (0.09 + Math.random() * 0.06);
      o.type = 'sine'; o.frequency.setValueAtTime(base * (1 + Math.random() * 0.2), st); o.frequency.exponentialRampToValueAtTime(base * (0.7 + Math.random() * 0.6), st + 0.07);
      g.gain.setValueAtTime(0, st); g.gain.linearRampToValueAtTime(0.018 * this.birdLevel, st + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, st + 0.08);
      o.connect(g); g.connect(pan); o.start(st); o.stop(st + 0.1);
    }
  }

  tone(f, t, dur, vol, type = 'sine', dest = this.fx) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }

  ui(kind) {
    if (!this.enabled) return;
    const t = this.ctx.currentTime;
    if (kind === 'hover') this.tone(880, t, 0.08, 0.04);
    else if (kind === 'click') { this.tone(660, t, 0.09, 0.08, 'triangle'); this.tone(990, t + 0.04, 0.1, 0.05); }
    else if (kind === 'scan') this.tone(520 + Math.random() * 40, t, 0.07, 0.03, 'square');
    else if (kind === 'shutter') { this.tone(1800, t, 0.05, 0.1, 'square'); this.tone(900, t + 0.06, 0.08, 0.08, 'square'); }
    else if (kind === 'success') [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone(f, t + i * 0.09, 0.5, 0.08, 'triangle'));
    else if (kind === 'pickup') { this.tone(420, t, 0.12, 0.08); this.tone(630, t + 0.07, 0.14, 0.06); }
    else if (kind === 'error') this.tone(180, t, 0.25, 0.08, 'sawtooth');
    else if (kind === 'lantern') { [293.66, 369.99, 440, 587.33].forEach((f, i) => this.tone(f, t + i * 0.15, 2.2, 0.06, 'sine')); this.tone(1174.66, t + 0.6, 2.5, 0.03); }
    else if (kind === 'seed') this.tone(440 * Math.pow(2, (arguments[1] || 0) / 4), t, 0.6, 0.08, 'sine');
  }

  // soft temple-bell chime when a path lantern kindles (Hijaz scale)
  chime(i = 0) {
    if (!this.enabled) return;
    const S = [293.66, 311.13, 369.99, 392, 440, 466.16, 523.25, 587.33], f = S[(i * 3) % S.length] * 2, t = this.ctx.currentTime;
    [1, 2.01, 3.02].forEach((h, k) => this.tone(f * h, t, 2.2 / (1 + k * 0.6), 0.022 / (1 + k * 2.5)));
  }

  // soft footstep on gravel / packed earth (quiet, so it never gets tiring)
  step() {
    if (!this.enabled) return;
    const t = this.ctx.currentTime, n = this.ctx.createBufferSource();
    n.buffer = this._stepBuf || (this._stepBuf = this.noiseBuffer(0.3, 'white'));
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900 + Math.random() * 700; f.Q.value = 0.8;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.05, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    n.connect(f); f.connect(g); g.connect(this.fx); n.start(t, Math.random() * 0.15, 0.13);
  }
  // Spoken guide used when a visitor pauses at a marked information point.
  // Web Speech is intentionally used here so no extra audio files delay the XR load.
  narrateText(title, body, mode = 'visitor') {
    const synth = window.speechSynthesis;
    if (!this.enabled || !this.narrateOn || !synth || typeof SpeechSynthesisUtterance === 'undefined') return false;
    const text = `${title}. ${body}`.replace(/\s+/g, ' ').trim();
    if (!text) return false;
    try {
      clearTimeout(this.speechTimer);
      synth.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'en-GB';
      utterance.rate = mode === 'kids' ? 0.96 : 0.98;
      utterance.pitch = mode === 'kids' ? 1.08 : 1;
      utterance.volume = 1;
      const voice = synth.getVoices().find((v) => /^en(-|_)(GB|US)/i.test(v.lang));
      if (voice) utterance.voice = voice;
      const music = this.musicGain;
      const restoreMusic = () => {
        if (music && this.musicOn && this.enabled) music.gain.setTargetAtTime(0.5, this.ctx.currentTime, 0.55);
        if (this.activeUtterance === utterance) this.activeUtterance = null;
      };
      if (music && this.musicOn) music.gain.setTargetAtTime(0.14, this.ctx.currentTime, 0.25);
      utterance.onend = restoreMusic;
      utterance.onerror = restoreMusic;
      this.activeUtterance = utterance;
      this.speechTimer = setTimeout(() => {
        try { synth.speak(utterance); } catch (e) { restoreMusic(); }
      }, 180);
      return true;
    } catch (e) {
      console.warn('Audio guide could not start:', e);
      return false;
    }
  }

  narrate(id, mode = 'visitor') {
    const sp = SPECIES[id], pe = PERSONA[id];
    if (!sp) return false;
    const body = mode === 'kids' && pe ? pe.story : (mode === 'research' ? sp.research : sp.visitor);
    return this.narrateText(sp.name, body, mode);
  }
  // soft footsteps on gravel: filtered noise grains (quieter at night)
  step(night = 0) {
    if (!this.enabled) return;
    const t = this.ctx.currentTime, n = this.ctx.createBufferSource(); n.buffer = this.stepBuf || (this.stepBuf = this.noiseBuffer(0.4, 'white'));
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900 + Math.random() * 700; f.Q.value = 0.8;
    const g = this.ctx.createGain(), v = 0.05 * (1 - 0.4 * night);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    n.connect(f); f.connect(g); g.connect(this.fx); n.start(t, Math.random() * 0.2, 0.16);
  }
  // play a species call without position (mixed-reality window)
  say(id) {
    if (!this.enabled || !this.buffers[id]) return;
    if (!this.flat) { this.flat = new THREE.Audio(this.listener); this.flat.setVolume(0.9); }
    if (this.flat.isPlaying) this.flat.stop();
    this.flat.setBuffer(this.buffers[id]); this.flat.play();
  }
  call(a) { if (a.voice && this.enabled) { if (a.voice.isPlaying) a.voice.stop(); a.voice.play(); } }

  // ---- story sounds -------------------------------------------------------------
  // a species' real call from a point in the world (story animals)
  callId(id, pos, vol = 1) {
    if (!this.enabled || !this.buffers[id]) return;
    this.storyVoices ??= {};
    let pa = this.storyVoices[id];
    if (!pa) { pa = new THREE.PositionalAudio(this.listener); pa.setRefDistance(id === 'elephant' ? 4 : 6); pa.setRolloffFactor(1.1); const o = new THREE.Object3D(); o.add(pa); this.storyVoices[id] = pa; pa.holder = o; this.scene?.add(o); }
    pa.holder.position.copy(pos); pa.holder.updateMatrixWorld(true);
    if (pa.isPlaying) pa.stop(); pa.setBuffer(this.buffers[id]); pa.setVolume(vol); pa.play();
  }
  // two soft thumps, pitched by fear
  heartbeat(k = 1) {
    if (!this.enabled) return; const t = this.ctx.currentTime;
    for (const [dt, a] of [[0, 1], [0.22, 0.7]]) {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(58, t + dt); o.frequency.exponentialRampToValueAtTime(34, t + dt + 0.18);
      g.gain.setValueAtTime(0.0001, t + dt); g.gain.exponentialRampToValueAtTime(0.32 * a * k, t + dt + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.24);
      o.connect(g); g.connect(this.fx); o.start(t + dt); o.stop(t + dt + 0.3);
    }
  }
  // water bursting up
  splash(k = 1) {
    if (!this.enabled) return; const t = this.ctx.currentTime, n = this.ctx.createBufferSource(); n.buffer = this._spl || (this._spl = this.noiseBuffer(3, 'white'));
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(3800, t); f.frequency.exponentialRampToValueAtTime(500, t + 2.2);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5 * k, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
    n.connect(f); f.connect(g); g.connect(this.fx); n.start(t, 0, 2.8);
  }
  // the lamps failing: a crackle and a falling hum
  powerCut() {
    if (!this.enabled) return; const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(100, t); o.frequency.exponentialRampToValueAtTime(28, t + 1.4);
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 600;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
    o.connect(f); f.connect(g); g.connect(this.fx); o.start(t); o.stop(t + 1.6);
    for (let i = 0; i < 5; i++) { const n = this.ctx.createBufferSource(); n.buffer = this._spl || (this._spl = this.noiseBuffer(3, 'white')); const gg = this.ctx.createGain(); const tt = t + i * 0.13 + Math.random() * 0.05; gg.gain.setValueAtTime(0.0001, tt); gg.gain.exponentialRampToValueAtTime(0.12, tt + 0.005); gg.gain.exponentialRampToValueAtTime(0.0001, tt + 0.05); n.connect(gg); gg.connect(this.fx); n.start(tt, Math.random(), 0.06); }
  }
  dawnBirds(k) { this.dawnK = k; }
  // something big moving under the water
  rumble() {
    if (!this.enabled) return; const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain(), f = this.ctx.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.setValueAtTime(38, t); o.frequency.linearRampToValueAtTime(52, t + 2.4);
    f.type = 'lowpass'; f.frequency.value = 140; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 1.2); g.gain.exponentialRampToValueAtTime(0.0001, t + 3);
    o.connect(f); f.connect(g); g.connect(this.fx); o.start(t); o.stop(t + 3.1);
  }
  // the iron bridge takes the hit: a deep thud, rivets rattling, cables groaning
  bridgeShake(k = 1) {
    if (!this.enabled) return; const t = this.ctx.currentTime, out = this.fx;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(30, t + 0.9);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.9 * k, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2); o.connect(g); g.connect(out); o.start(t); o.stop(t + 1.3);
    const nb = this._spl || (this._spl = this.noiseBuffer(3, 'white'));
    for (let i = 0; i < 26; i++) {   // rivets and loose planks
      const n = this.ctx.createBufferSource(); n.buffer = nb; const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900 + Math.random() * 2600; f.Q.value = 9;
      const gg = this.ctx.createGain(); const tt = t + 0.05 + Math.pow(i / 26, 1.4) * 2.2 + Math.random() * 0.04, a = 0.5 * k * (1 - i / 30);
      gg.gain.setValueAtTime(0.0001, tt); gg.gain.exponentialRampToValueAtTime(Math.max(0.001, a), tt + 0.004); gg.gain.exponentialRampToValueAtTime(0.0001, tt + 0.09);
      n.connect(f); f.connect(gg); gg.connect(out); n.start(tt, Math.random() * 2, 0.12);
    }
    for (const [f0, d] of [[180, 2.4], [240, 2.0]]) {   // cables groaning under load
      const c = this.ctx.createOscillator(), cg = this.ctx.createGain(), lf = this.ctx.createBiquadFilter(); c.type = 'sawtooth';
      c.frequency.setValueAtTime(f0, t + 0.1); c.frequency.linearRampToValueAtTime(f0 * 0.82, t + d); lf.type = 'bandpass'; lf.frequency.value = f0 * 2; lf.Q.value = 6;
      cg.gain.setValueAtTime(0.0001, t + 0.1); cg.gain.exponentialRampToValueAtTime(0.07 * k, t + 0.4); cg.gain.exponentialRampToValueAtTime(0.0001, t + d);
      c.connect(lf); lf.connect(cg); cg.connect(out); c.start(t + 0.1); c.stop(t + d + 0.1);
    }
  }
  // a lion far across the garden: you hear it, you never see it
  distantRoar() {
    if (!this.enabled || !this.buffers.lion) return;
    const L = new THREE.Vector3(); this.listener.getWorldPosition(L);
    const a = Math.random() * Math.PI * 2; this.callId('lion', L.add(new THREE.Vector3(Math.cos(a) * 55, 2, Math.sin(a) * 55)), 0.8);
  }

  update(dt, zone, night, animals) {
    if (!this.started) return;
    // mix the beds by zone and time
    const forest = zone === 'canopy' ? 0.55 : zone === 'plaza' ? 0.25 : 0.1;
    if (this.forest) this.forest.setVolume(THREE.MathUtils.lerp(this.forest.getVolume(), forest * (1 - night * 0.7), dt));
    this.crickets.setVolume(THREE.MathUtils.lerp(this.crickets.getVolume(), (this.realCrickets ? night * 0.62 : night * 0.5) + (zone === 'savannah' ? 0.08 : 0), dt));
    // frogs only sing after dark; owls and the distant lion now and then
    if (this.frogs) for (const f of this.frogs) f.setVolume(THREE.MathUtils.lerp(f.getVolume(), night * 0.95, dt * 0.5));
    if (night > 0.6) {
      this.owlT -= dt; if (this.owlT < 0) { this.owlT = 22 + Math.random() * 35; this.hoot(); }
      this.roarT -= dt; if (this.roarT < 0) { this.roarT = 80 + Math.random() * 70; this.distantRoar(); }
    }
    // breeze: slow gusts that rise and fall
    const tt = performance.now() / 1000, gust = 0.55 + 0.45 * Math.max(0, Math.sin(tt * 0.21) * Math.sin(tt * 0.067 + 1.3));
    this.gust = gust;
    const st = this.storm || 0;
    this.wind.setVolume(((zone === 'savannah' ? 0.2 : 0.11) * (0.6 + 0.8 * gust)) * (1 - st) + st * (0.45 + 0.35 * gust));
    this.windFilter.frequency.value = 380 + Math.sin(performance.now() / 3000) * 120 + st * (520 + 400 * gust);   // the khamaseen hisses with sand
    this.birdLevel = Math.max((1 - night) * (zone === 'canopy' ? 1.2 : zone === 'savannah' ? 0.5 : 0.9) * (1 - (this.storm || 0)), (this.dawnK || 0) * 1.4);
    this.chirpT -= dt; if (this.chirpT < 0) { this.chirpT = 0.8 + Math.random() * 3.5; if (this.birdLevel > 0.1) this.chirp(); }
    // random distant calls from nearby animals
    for (const a of animals.list) {
      if (!a.voice) continue;
      a.nextCall -= dt;
      if (a.near < 14 && !a.greeted) { a.greeted = true; a.nextCall = Math.min(a.nextCall, 1 + Math.random() * 2); }
      if (a.near > 30) a.greeted = false;
      if (a.nextCall < 0) { a.nextCall = 18 + Math.random() * 30; if (a.near < 50 && this.enabled) this.call(a); }
    }
  }
}
