/* Every sound is made here with Web Audio; there are no audio files.
   Browsers only allow sound after a click, so nothing plays until start(). */
const Sound = (() => {
  const set = { on: false, vol: .6, music: true }, KEY = 'market-city-sound';
  try { Object.assign(set, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) { }
  let ctx, master, wet, bed, noise, windF, windG, humG, theme = 'wizard', storm = false, hidden = false, timer;
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(set)); } catch (e) { } }, R = (a, b) => a + Math.random() * (b - a);

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)(); const sr = ctx.sampleRate;
    const limit = ctx.createDynamicsCompressor(); master = ctx.createGain(); master.gain.value = 0; master.connect(limit).connect(ctx.destination);
    noise = ctx.createBuffer(1, sr * 4, sr); { const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const hall = ctx.createBuffer(2, sr * 2.8, sr); for (let c = 0; c < 2; c++) { const d = hall.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3; }
    const rev = ctx.createConvolver(); rev.buffer = hall; wet = ctx.createGain(); wet.gain.value = .55; wet.connect(rev).connect(master);
    bed = ctx.createGain(); bed.connect(master);
    const wind = hiss(); windF = ctx.createBiquadFilter(); windF.type = 'bandpass'; windF.Q.value = 1.3; windG = ctx.createGain(); wind.connect(windF).connect(windG).connect(bed);
    const lfo = ctx.createOscillator(), depth = ctx.createGain(); lfo.frequency.value = .09; depth.gain.value = 130; lfo.connect(depth).connect(windF.frequency); lfo.start();
    const hum = hiss(), hf = ctx.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 130; humG = ctx.createGain(); hum.connect(hf).connect(humG).connect(bed);
    mood();
  }
  function hiss(len) { const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; s.start(0, Math.random() * 3); if (len) s.stop(ctx.currentTime + len); return s; }
  function mood() { // background: wind by night, traffic hum in the modern city
    if (!ctx) return; const t = ctx.currentTime, w = theme === 'wizard';
    windF.frequency.setTargetAtTime(storm ? 520 : 330, t, 1.5); windG.gain.setTargetAtTime(storm ? .3 : w ? .085 : .05, t, 1.5); humG.gain.setTargetAtTime(w ? (storm ? .22 : 0) : theme === 'spy' ? .2 : .3, t, 1.5); bed.gain.setTargetAtTime(hidden ? 0 : 1, t, .4);
  }
  const ready = () => ctx && set.on && ctx.state === 'running';
  function out(g, pan = 0, room = .5) { const p = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain(); if (p.pan) p.pan.value = pan; g.connect(p); p.connect(master); const s = ctx.createGain(); s.gain.value = room; p.connect(s).connect(wet); }
  function env(at, a, peak, d) { const g = ctx.createGain(); g.gain.setValueAtTime(.0001, at); g.gain.exponentialRampToValueAtTime(peak, at + a); g.gain.exponentialRampToValueAtTime(.0001, at + a + d); return g; }
  function bell(f, at, vol = .12, len = 1.8, pan = 0) { [[1, 1], [2.01, .45], [3.02, .2], [4.7, .1]].forEach(([k, v]) => { const o = ctx.createOscillator(), g = env(at, .006, vol * v, len / k ** .6); o.frequency.value = f * k; o.connect(g); out(g, pan, .7); o.start(at); o.stop(at + len + .1); }); }
  function rush(at, len, f0, f1, vol, type = 'lowpass', pan = 0) { const s = hiss(len + (at - ctx.currentTime) + .2), f = ctx.createBiquadFilter(), g = env(at, len * .3, vol, len * .7); f.type = type; f.frequency.setValueAtTime(f0, at); f.frequency.exponentialRampToValueAtTime(f1, at + len); s.connect(f).connect(g); out(g, pan, .4); }

  const fx = {
    owl() { const t = ctx.currentTime, f = R(300, 380), pan = R(-.8, .8); [[0, .24], [.42, .15], [.62, .5]].forEach(([d, len]) => { const o = ctx.createOscillator(), g = env(t + d, .06, .15, len); o.frequency.setValueAtTime(f * .92, t + d); o.frequency.linearRampToValueAtTime(f, t + d + .08); o.frequency.linearRampToValueAtTime(f * .86, t + d + len + .06); o.connect(g); out(g, pan, .9); o.start(t + d); o.stop(t + d + len + .3); }); },
    dragon() { const t = ctx.currentTime, shape = ctx.createWaveShaper(), curve = new Float32Array(256); for (let i = 0; i < 256; i++) curve[i] = Math.tanh((i / 128 - 1) * 5); shape.curve = curve; const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(220, t); f.frequency.linearRampToValueAtTime(1100, t + .6); f.frequency.exponentialRampToValueAtTime(140, t + 2.6); const g = env(t, .3, .34, 2.4);
      for (const k of [1, 1.51, 2.02]) { const o = ctx.createOscillator(), w = ctx.createOscillator(), d = ctx.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(62 * k, t); o.frequency.linearRampToValueAtTime(98 * k, t + .55); o.frequency.exponentialRampToValueAtTime(38 * k, t + 2.6); w.frequency.value = 23 + k * 6; d.gain.value = 16 * k; w.connect(d).connect(o.frequency); const v = ctx.createGain(); v.gain.value = .3; o.connect(v).connect(shape); for (const x of [o, w]) { x.start(t); x.stop(t + 2.9); } } shape.connect(f).connect(g); out(g, 0, .8); rush(t + .1, 2.2, 900, 160, .22); },
    ping() { const t = ctx.currentTime, pan = R(-.6, .6); bell(1318, t, .05, 2.6, pan); bell(1318, t + .55, .02, 2, -pan); }, // sonar
    fire() { rush(ctx.currentTime, 1.5, 700, 2400, .5); },
    thunder() { const t = ctx.currentTime + R(.5, 1.4), pan = R(-.5, .5); rush(t, 3.4, 260, 45, .55, 'lowpass', pan); rush(t + .5, 2.6, 150, 40, .4, 'lowpass', -pan); },
    door() { const t = ctx.currentTime; if (theme === 'wizard') { rush(t, .8, 500, 2600, .12, 'bandpass'); [523, 659, 784, 988, 1319, 1568].forEach((f, i) => bell(f, t + i * .055, .075, 1, i / 4 - .6)); } else if (theme === 'spy') { [1175, 1175, 1568].forEach((f, i) => bell(f, t + i * .11, .06, .35)); rush(t + .36, .7, 1800, 300, .16, 'bandpass'); } else { bell(880, t, .07, 1.1); bell(660, t + .16, .07, 1.4); } },
    warn() { const t = ctx.currentTime; [659, 523, 440].forEach((f, i) => bell(f, t + i * .24, .17, 2.2)); }, // risk alert, falling
    watch() { const t = ctx.currentTime; bell(587, t, .13, 1.8); bell(587, t + .3, .1, 1.8); },
    good() { const t = ctx.currentTime; [523, 659, 784].forEach((f, i) => bell(f, t + i * .17, .14, 2)); },
    up() { const t = ctx.currentTime; bell(784, t, .15, 1.2); bell(988, t + .13, .15, 1.4); },
    down() { const t = ctx.currentTime; bell(494, t, .11, 1.2); bell(392, t + .15, .11, 1.6); }
  };
  const play = n => { if (ready()) fx[n](); };

  /* occasional life: owls, and a slow music box in a minor-major scale */
  let nextOwl = 7, nextNote = 2, at = 9;
  const BOX = [392, 440, 494, 587, 659, 740, 784, 880, 988, 1175], CITY = [262, 294, 330, 392, 440, 523], NIGHT = [147, 175, 196, 208, 220, 262, 294, 349, 392, 415, 440];
  function life() {
    if (!ready() || hidden) return;
    if (theme === 'wizard' && (nextOwl -= .25) < 0) { fx.owl(); nextOwl = R(14, 34); }
    if (theme === 'spy' && (nextOwl -= .25) < 0) { fx.ping(); nextOwl = R(12, 26); }
    if (set.music && !storm && (nextNote -= .25) < 0) { const S = theme === 'wizard' ? BOX : theme === 'spy' ? NIGHT : CITY; at = Math.max(0, Math.min(S.length - 1, at + Math.round(R(-2.6, 2.6)))); bell(S[at], ctx.currentTime, .035, 2.6, R(-.4, .4)); if (Math.random() < .3) bell(S[Math.max(0, at - 2)] / 2, ctx.currentTime + .02, .03, 3); nextNote = [.5, .5, 1, 1, 1.5, 2.5, 4][Math.random() * 7 | 0]; }
  }
  function start() { if (!set.on) return; if (!ctx) { try { build(); } catch (e) { ctx = null; return; } } ctx.resume(); level(); clearInterval(timer); timer = setInterval(life, 250); }
  function level() { if (ctx) master.gain.setTargetAtTime(set.on ? set.vol ** 1.5 * 1.6 : 0, ctx.currentTime, .15); }
  const wake = () => { if (set.on) start(); }; for (const e of ['pointerup', 'keydown']) addEventListener(e, wake, { capture: true, once: true });
  document.addEventListener('visibilitychange', () => { hidden = document.hidden; mood(); }); // alerts still ring in a hidden tab
  return { set, play, start, change(k, v) { set[k] = v; save(); if (set.on) start(); level(); }, scene(t, s) { theme = t; storm = s; mood(); }, get context() { return ctx; } };
})();
