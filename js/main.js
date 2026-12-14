// Oppstart, input og brukergrensesnitt.
import { TIERS, DIFFICULTY, CONFIG, TERRAIN, BASES } from './config.js';
import { Game } from './game.js';
import { AI } from './ai.js';
import { Renderer } from './render.js';

const $ = id => document.getElementById(id);
const canvas = $('map');
const renderer = new Renderer(canvas);

let game = null, ais = [], paused = false, speed = 1, share = 1;
let demo = null, demoAis = [];   // levende kart bak menyen
const demoUi = { selected: null, reach: null, drag: null, inspect: null };
let difficulty = localStorage.getItem('empire.diff') || 'normal';
const ui = { selected: null, reach: null, drag: null, inspect: null };
let hintStep = 0;

// ---------- Statistikk ----------
const stats = JSON.parse(localStorage.getItem('empire.stats') || '{"played":0,"wins":0,"best":null}');
function saveStats() { localStorage.setItem('empire.stats', JSON.stringify(stats)); }
function showStats() {
  const best = stats.best ? ` · Raskeste seier: ${fmtTime(stats.best)}` : '';
  $('stats').textContent = stats.played ? `Seire: ${stats.wins} av ${stats.played}${best}` : '';
}
const fmtTime = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// ---------- Start ----------
function gridSize() {
  const w = window.innerWidth, h = window.innerHeight - 230;
  const s = Math.sqrt((w * h) / (CONFIG.targetTiles * Math.sqrt(3) * 1.5));
  const cols = Math.max(8, Math.min(20, Math.floor(w / (Math.sqrt(3) * s))));
  const rows = Math.max(10, Math.min(20, Math.floor(h / (1.5 * s))));
  return { cols, rows };
}

// Et kart der fire AI-riker kjemper, som bakgrunn for menyen
function startDemo() {
  const { cols, rows } = gridSize();
  demo = new Game({ cols, rows, seed: (Math.random() * 1e9) | 0, difficulty: 'normal' });
  demo.factions[0].ai = true;
  demoAis = demo.factions.map(f => new AI(demo, f.id));
  document.body.classList.add('in-menu');
  layout();
}

function startGame() {
  demo = null; demoAis = [];
  document.body.classList.remove('in-menu');
  const { cols, rows } = gridSize();
  game = new Game({ cols, rows, seed: (Math.random() * 1e9) | 0, difficulty });
  ais = game.factions.filter(f => f.ai).map(f => new AI(game, f.id));
  ui.selected = null; ui.reach = null; ui.drag = null; ui.inspect = null;
  showInfo();
  $('slider').value = 50; game.player.military = 0.5; updateSliderLabels();
  paused = false; $('btn-pause').textContent = '⏸';
  $('menu').classList.add('hidden'); $('end').classList.add('hidden');
  $('toasts').innerHTML = '';
  stats.played++; saveStats();
  lastTier = 0;
  hintStep = localStorage.getItem('empire.tutorialDone') ? 99 : 0;
  showHint();
  buildRivals();
  setCompare(compareOpen);
  updateHud();
  layout();
}

function layout() {
  if (!game) {
    if (demo) renderer.layout(demo, window.innerWidth, window.innerHeight, 0, 0);
    return;
  }
  const top = $('tech').getBoundingClientRect().bottom + 4;
  const bottom = window.innerHeight - $('hud-bottom').getBoundingClientRect().top;
  renderer.layout(game, window.innerWidth, window.innerHeight, top, bottom);
  document.documentElement.style.setProperty('--hud-bottom', (bottom + 4) + 'px');
  document.documentElement.style.setProperty('--hud-top', top + 'px');
}
window.addEventListener('resize', layout);

// ---------- Hint for nye spillere ----------
const HINTS = [
  'Trykk på hovedstaden din ★, så på en grå nabobase for å erobre provinsen.',
  'Trykk på en egen base og velg ⚑ Samlingspunkt. Da marsjerer nye soldater dit av seg selv.',
  'Flytt glidebryteren for å velge militær eller teknologi.',
];
function showHint() {
  const h = $('hint');
  if (hintStep >= HINTS.length) { h.classList.add('hidden'); return; }
  h.textContent = HINTS[hintStep]; h.classList.remove('hidden');
}
function advanceHint(step) {
  if (hintStep === step) {
    hintStep++; showHint();
    if (hintStep >= HINTS.length) localStorage.setItem('empire.tutorialDone', '1');
  }
}

// ---------- Input ----------
function pos(e) { return { x: e.clientX, y: e.clientY }; }

function computeReach(base) {
  return game.reachable(base.id, 0);
}

// Hele provinsen er trykkflaten for basen sin, så man treffer lett med tommelen.
function baseAt(x, y) {
  return game.baseOf(renderer.tileAt(game, x, y));
}

function select(base) {
  ui.selected = base;
  ui.reach = base ? computeReach(base) : null;
  ui.inspect = base;
  showInfo();
}

function inspect(base) {
  ui.selected = null; ui.reach = null; ui.inspect = base;
  showInfo();
}

// Forhåndsvisning av kamp mens man drar: viser om man vinner, og hvor mange som trengs
function preview(from, to) {
  if (to.owner === 0) return null;
  const r = game.findRoute(from.id, to.id, 0);
  if (!r) return { text: 'Ingen vei', win: false };
  let men = share >= 1 ? Math.floor(from.troops) - 1 : Math.floor(from.troops * share);
  const surv = r.sea ? (CONFIG.seaSurvival[game.player.tier] ?? 0.7) : 1;
  const pv = game.previewBattle(Math.floor(men * surv), 0, to, r.lastSea);
  if (pv.win) return { text: `✓ Seier · ~${pv.left} igjen`, win: true };
  return { text: `✗ Trenger ${Math.ceil(pv.need / surv)}`, win: false };
}

function trySend(from, to) {
  const r = game.sendArmy(from.id, to.id, 0, share);
  if (!r.ok) toast(r.reason, 'bad');
  else {
    if (r.sea) toast('⛵ Hæren seiler. Mange vil gå tapt på overfarten.', 'info');
    advanceHint(0);
  }
  select(null);
}

// ---------- Infokort for valgt base ----------
function defenseText(b) { return '×' + game.defenseFactor(b).toFixed(1); }
function showInfo() {
  const b = ui.inspect, el = $('info');
  if (!game || !b) { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  const own = b.owner === 0;
  const f = b.owner >= 0 ? game.factions[b.owner] : null;
  const T = TERRAIN[b.terrain], B = BASES[b.base.type];
  const kind = b.capital ? 'Hovedstad' : B.name;
  $('info-title').innerHTML = `<span class="dot" style="background:${f ? f.color : '#a8a29e'}"></span>${b.capital ? '★ ' : ''}${b.base.name}`;
  $('info-sub').textContent = `${B.icon} ${kind} i ${T.name.toLowerCase()} · ${f ? (own ? 'Ditt rike' : f.name) : 'Frie stammer'}`;
  $('info-def').textContent = defenseText(b);
  $('info-inc').textContent = '+' + game.provinceIncome(b).toFixed(1);
  $('info-men').textContent = Math.floor(b.troops);
  const rally = $('btn-rally');
  rally.classList.toggle('hidden', !own || b.capital);
  const isRally = game.player.rally === b.id;
  rally.textContent = isRally ? '⚑ Samlingspunkt ✓' : '⚑ Samlingspunkt';
  rally.classList.toggle('on', isRally);
}
$('btn-rally').addEventListener('click', () => {
  const b = ui.inspect;
  if (!game || !b || b.owner !== 0) return;
  if (game.player.rally === b.id) { game.player.rally = -1; toast('Samlingspunkt fjernet. Nye soldater blir i hovedstaden.'); }
  else { game.setRally(0, b.id); toast(`⚑ Nye soldater marsjerer nå til ${b.base.name}.`, 'good'); advanceHint(1); }
  showInfo();
});

canvas.addEventListener('pointerdown', e => {
  if (!game || game.over) return;
  const p = pos(e);
  const b = baseAt(p.x, p.y);
  ui.drag = { from: b && b.owner === 0 ? b : null, down: b, x: null, y: null, moved: false, sx: p.x, sy: p.y };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', e => {
  if (!ui.drag) return;
  const p = pos(e);
  if (Math.hypot(p.x - ui.drag.sx, p.y - ui.drag.sy) > 12) ui.drag.moved = true;
  if (ui.drag.moved && ui.drag.from) {
    ui.drag.x = p.x; ui.drag.y = p.y;
    const b = baseAt(p.x, p.y);
    ui.drag.hover = b && b !== ui.drag.from ? b : null;
    ui.drag.preview = ui.drag.hover ? preview(ui.drag.from, ui.drag.hover) : null;
    if (ui.selected !== ui.drag.from) select(ui.drag.from);
  }
});
canvas.addEventListener('pointerup', e => {
  if (!ui.drag || !game) return;
  const d = ui.drag; ui.drag = null;
  const p = pos(e);
  const b = baseAt(p.x, p.y);
  if (d.moved && d.from) {
    if (b && b !== d.from) trySend(d.from, b);
    else select(d.from);
    return;
  }
  if (!b) { select(null); return; }
  if (ui.selected && b !== ui.selected) {
    if (b.owner === 0 && !ui.reach.has(b.id)) { select(b); return; }
    trySend(ui.selected, b); return;
  }
  if (b.owner === 0) select(ui.selected === b ? null : b);
  else inspect(ui.inspect === b ? null : b);
});
canvas.addEventListener('pointercancel', () => { ui.drag = null; });

$('slider').addEventListener('input', () => {
  if (game) game.player.military = 1 - $('slider').value / 100;
  updateSliderLabels();
  if (hintStep === 2) advanceHint(2);
});
function updateSliderLabels() {
  const tec = +$('slider').value;
  $('mil-pct').textContent = (100 - tec) + '%';
  $('tec-pct').textContent = tec + '%';
}
$('btn-share').addEventListener('click', () => {
  share = share === 1 ? 0.5 : 1;
  $('btn-share').textContent = share === 1 ? 'Send: alle' : 'Send: halvparten';
});
$('btn-speed').addEventListener('click', () => {
  speed = speed === 1 ? 2 : speed === 2 ? 3 : 1;
  $('btn-speed').textContent = `Fart: ${speed}×`;
});
$('btn-pause').addEventListener('click', () => {
  paused = !paused; $('btn-pause').textContent = paused ? '▶' : '⏸';
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game && !game.over) { paused = true; $('btn-pause').textContent = '▶'; }
});

// Meny
for (const b of $('diff').querySelectorAll('button')) {
  b.classList.toggle('on', b.dataset.d === difficulty);
  b.addEventListener('click', () => {
    difficulty = b.dataset.d; localStorage.setItem('empire.diff', difficulty);
    for (const o of $('diff').querySelectorAll('button')) o.classList.toggle('on', o === b);
  });
}
$('btn-start').addEventListener('click', startGame);
$('btn-again').addEventListener('click', startGame);
$('btn-menu').addEventListener('click', () => {
  $('end').classList.add('hidden'); $('menu').classList.remove('hidden'); showStats();
  game = null; startDemo();
});

// ---------- Meldinger ----------
let lastLossToast = 0, lastTier = 0;
function toast(text, kind = 'info') {
  const el = document.createElement('div');
  el.className = 'toast ' + kind; el.textContent = text;
  const box = $('toasts');
  box.appendChild(el);
  while (box.children.length > 2) box.firstChild.remove();
  setTimeout(() => el.remove(), 3500);
}
// Stort banner midt på skjermen for de viktigste øyeblikkene
let bannerTimer = 0;
function banner(icon, title, sub, kind = 'tech') {
  const el = $('banner');
  el.className = 'banner ' + kind;
  el.innerHTML = `<div class="b-icon">${icon}</div><div class="b-title">${title}</div><div class="b-sub">${sub}</div>`;
  void el.offsetWidth; el.classList.add('show');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

function drainEvents() {
  const p = game.player;
  if (p.tier !== lastTier) {
    if (p.tier > lastTier) {
      const T = TIERS[p.tier];
      banner(T.icon, 'Ny teknologi!', `${T.name}: ${T.note}`, 'tech');
      $('tech').classList.remove('levelup'); void $('tech').offsetWidth; $('tech').classList.add('levelup');
    }
    lastTier = p.tier;
  }
  for (const ev of game.events) {
    if (ev.text.startsWith('🏰 Du erobret hovedstaden')) banner('🏰', 'Hovedstad erobret!', ev.text.replace('🏰 ', ''), 'good');
    if (ev.text.startsWith('☠️')) banner('☠️', 'Et rike har falt', ev.text.replace('☠️ ', ''), 'good');
    if (ev.text.startsWith('⚠️')) banner('⚠️', 'Hovedstaden er tapt!', 'Hovedstaden flyttes til en annen by.', 'bad');
    if (ev.faction > 0 && ev.kind === 'bad' && ev.text.includes(' tok ')) {
      if (game.time - lastLossToast < 6) continue;
      lastLossToast = game.time;
    }
    toast(ev.text, ev.kind);
  }
  game.events.length = 0;
}

// ---------- HUD ----------
function buildRivals() {
  $('rivals').innerHTML = game.factions.map(f =>
    `<div class="rival" id="rv-${f.id}" title="${f.name}"><span class="dot" style="background:${f.color}"></span><span class="rv-t"></span></div>`).join('') +
    '<span class="rv-more">📊</span>';
  $('cmp-rows').innerHTML = game.factions.map(f => `
    <div class="cmp-row${f.id === 0 ? ' me' : ''}" id="cmp-${f.id}" style="--c:${f.color}">
      <div class="cmp-name"><span class="dot" style="background:${f.color}"></span><span class="cmp-n">${f.id === 0 ? 'Du' : f.name}</span><span class="cmp-tier"></span></div>
      <div class="cmp-cell" data-k="land"><b></b><i><s></s></i></div>
      <div class="cmp-cell" data-k="troops"><b></b><i><s></s></i></div>
      <div class="cmp-cell" data-k="power"><b></b><i><s></s></i></div>
      <div class="cmp-cell" data-k="income"><b></b></div>
    </div>`).join('');
}

// Live sammenligning av alle riker
let compareOpen = localStorage.getItem('empire.compare') === '1';
function setCompare(open) {
  compareOpen = open; localStorage.setItem('empire.compare', open ? '1' : '0');
  $('compare').classList.toggle('hidden', !open);
  $('rivals').classList.toggle('open', open);
  if (game) updateCompare();
}
$('rivals').addEventListener('click', () => setCompare(!compareOpen));

function updateCompare() {
  if (!compareOpen) return;
  const fs = game.factions;
  const vals = fs.map(f => ({
    land: f.tiles / game.map.landCount * 100,
    troops: f.troopTotal,
    power: f.troopTotal * TIERS[f.tier].power,
    income: f.income,
  }));
  const max = k => Math.max(1e-6, ...vals.map(v => v[k]));
  const mx = { land: max('land'), troops: max('troops'), power: max('power') };
  const leader = { land: 0, troops: 0, power: 0 };
  for (const k in leader) leader[k] = vals.findIndex(v => v[k] === mx[k]);
  // Sorter etter styrke, døde riker nederst
  const order = fs.map(f => f.id).sort((a, b) => (fs[b].alive - fs[a].alive) || vals[b].power - vals[a].power);
  order.forEach((id, i) => { $('cmp-' + id).style.order = i; });
  for (const f of fs) {
    const row = $('cmp-' + f.id), v = vals[f.id];
    row.classList.toggle('dead', !f.alive);
    row.querySelector('.cmp-tier').textContent = TIERS[f.tier].icon;
    row.querySelector('.cmp-tier').title = TIERS[f.tier].name;
    for (const cell of row.querySelectorAll('.cmp-cell')) {
      const k = cell.dataset.k;
      const txt = k === 'land' ? Math.round(v.land) + '%' : k === 'income' ? v.income.toFixed(1) : String(Math.round(v[k]));
      cell.querySelector('b').textContent = txt;
      const bar = cell.querySelector('s');
      if (bar) bar.style.width = (v[k] / mx[k] * 100) + '%';
      cell.classList.toggle('lead', leader[k] === f.id && f.alive && k !== 'income');
    }
  }
}
let hudTimer = 0;
function updateHud() {
  const p = game.player;
  $('stat-land').querySelector('b').textContent = Math.round(p.tiles / game.map.landCount * 100) + '%';
  $('stat-troops').querySelector('b').textContent = Math.floor(p.troopTotal);
  $('stat-income').querySelector('b').textContent = p.income.toFixed(1);
  const T = TIERS[p.tier];
  $('tech-icon').textContent = T.icon; $('tech-name').textContent = T.name;
  $('tech-pips').innerHTML = TIERS.map((x, i) => `<i class="${i <= p.tier ? 'on' : ''}" title="${x.name}"></i>`).join('');
  if (p.tier < TIERS.length - 1) {
    const cost = game.techCost(p);
    const next = TIERS[p.tier + 1];
    const rate = p.income * (1 - p.military);
    const eta = rate > 0 ? Math.ceil((cost - p.research) / rate) : '∞';
    $('tech-next').textContent = `→ ${next.icon} ${next.name} (${eta}s)`;
    $('tech-bar').style.width = Math.min(100, p.research / cost * 100) + '%';
    const d = game.diffusion(p);
    $('tech-diff').classList.toggle('hidden', d <= 0);
    $('tech-diff').textContent = `Spredning −${Math.round(d * 100)}%`;
  } else {
    $('tech-next').textContent = 'Høyeste nivå!'; $('tech-bar').style.width = '100%';
    $('tech-diff').classList.add('hidden');
  }
  updateCompare();
  for (const f of game.factions) {
    const el = $('rv-' + f.id);
    el.classList.toggle('dead', !f.alive);
    el.querySelector('.rv-t').textContent = `${f.id === 0 ? 'Du ' : ''}${TIERS[f.tier].icon} ${f.bases}`;
  }
}

function endGame() {
  const o = game.over, p = game.player;
  if (o.win) {
    stats.wins++;
    if (!stats.best || game.time < stats.best) stats.best = game.time;
  }
  saveStats();
  $('end-title').textContent = o.win ? '🏆 Seier!' : '💀 Nederlag';
  $('end-reason').textContent = o.reason;
  $('end-stats').innerHTML = `
    <div>Tid<b>${fmtTime(game.time)}</b></div>
    <div>Størst rike<b>${Math.round(p.peakTiles / game.map.landCount * 100)} % av landet</b></div>
    <div>Teknologi<b>${TIERS[p.tier].icon} ${TIERS[p.tier].name}</b></div>
    <div>Fiender drept<b>${Math.round(p.kills)}</b></div>
    <div>Egne tap<b>${Math.round(p.losses)}</b></div>
    <div>Vanskelighet<b>${DIFFICULTY[game.difficulty].label}</b></div>`;
  $('end').classList.remove('hidden');
}

// ---------- Løkke ----------
let last = performance.now(), acc = 0;
const STEP = 0.1;
function frame(now) {
  const dt = Math.min(0.25, (now - last) / 1000); last = now;
  if (game) {
    if (!paused && !game.over) {
      acc += dt * speed;
      while (acc >= STEP) {
        acc -= STEP;
        game.step(STEP);
        for (const ai of ais) ai.update(STEP);
        if (ui.selected && ui.selected.owner !== 0) inspect(ui.selected);
        if (game.over) { endGame(); break; }
      }
      drainEvents();
      // Samlingspunkt-hintet vises bare når man har en base å samle i, og forsvinner av seg selv etter en stund
      if (hintStep === 1) {
        $('hint').classList.toggle('hidden', game.player.bases < 2);
        if (game.time > 120) advanceHint(1);
      }
    }
    hudTimer -= dt;
    if (hudTimer <= 0) { hudTimer = 0.2; updateHud(); showInfo(); if (ui.selected) ui.reach = computeReach(ui.selected); }
    renderer.draw(game, ui);
  } else if (demo) {
    acc += dt * 2;
    while (acc >= STEP) {
      acc -= STEP;
      demo.step(STEP);
      for (const ai of demoAis) ai.update(STEP);
      demo.events.length = 0;
      if (demo.over || demo.time > 600) { startDemo(); break; }
    }
    renderer.draw(demo, demoUi);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
showStats();
startDemo();

// For feilsøking i konsollen
window.__empire = { get game() { return game; } };
