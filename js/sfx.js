// Små lydeffekter laget med WebAudio (ingen lydfiler å laste ned) og vibrasjon på mobil.
let ctx = null;
let muted = localStorage.getItem('empire.mute') === '1';

function ac() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ctx = new C();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

// Én tone: frekvens, start (s fra nå), varighet, bølgeform, volum, glid til frekvens
function tone(f, at, dur, type = 'triangle', vol = 0.12, to = null) {
  const a = ac(); if (!a) return;
  const t0 = a.currentTime + at;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t0);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(a.destination);
  o.start(t0); o.stop(t0 + dur + 0.02);
}

// Kort støyskudd (trommer, sverdslag)
function noise(at, dur, vol = 0.15, freq = 1200) {
  const a = ac(); if (!a) return;
  const t0 = a.currentTime + at;
  const len = Math.max(1, Math.floor(a.sampleRate * dur));
  const buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  src.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8;
  g.gain.value = vol;
  src.connect(f).connect(g).connect(a.destination);
  src.start(t0);
}

function buzz(pattern) { if (!muted && navigator.vibrate) try { navigator.vibrate(pattern); } catch (e) { /* ikke støttet */ } }

const SOUNDS = {
  tap:     () => tone(660, 0, 0.06, 'sine', 0.05),
  send:    () => { noise(0, 0.08, 0.18, 180); noise(0.12, 0.08, 0.14, 180); tone(330, 0.02, 0.12, 'square', 0.03); },
  capture: () => { tone(523, 0, 0.12); tone(659, 0.09, 0.12); tone(784, 0.18, 0.22); buzz(25); },
  lost:    () => { tone(392, 0, 0.18, 'sawtooth', 0.06); tone(311, 0.15, 0.3, 'sawtooth', 0.06); buzz([60, 40, 60]); },
  clash:   () => { noise(0, 0.12, 0.2, 2600); noise(0.05, 0.1, 0.12, 3800); },
  tech:    () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.08, 0.3, 'triangle', 0.08)); buzz(30); },
  big:     () => { [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.1, 0.45, 'triangle', 0.1)); buzz([40, 30, 80]); },
  defeat:  () => { [392, 349, 311, 262].forEach((f, i) => tone(f, i * 0.22, 0.5, 'sawtooth', 0.06)); buzz([120, 60, 200]); },
  rally:   () => { tone(440, 0, 0.1, 'square', 0.04); tone(660, 0.1, 0.16, 'square', 0.04); },
};

export function play(name) {
  if (muted) return;
  try { SOUNDS[name]?.(); } catch (e) { /* lyd er pynt */ }
}

export function isMuted() { return muted; }
export function setMuted(m) { muted = m; localStorage.setItem('empire.mute', m ? '1' : '0'); }
// Nettlesere krever et trykk før lyd kan spilles
export function unlock() { if (!muted) ac(); }
