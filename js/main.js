// Oppstart, input og brukergrensesnitt.
import { TIERS, DIFFICULTY, CONFIG, TERRAIN, BASES, PERSONAS, TRADE } from './config.js';
import { Game } from './game.js';
import { AI } from './ai.js';
import { Renderer } from './render.js';
import { play, isMuted, setMuted, unlock } from './sfx.js';
import { LEVELS, levelSetup, dailySetup, dailyInfo, dateKey } from './levels.js';

const $ = id => document.getElementById(id);
const canvas = $('map');
const renderer = new Renderer(canvas);

let game = null, ais = [], paused = false, speed = 1, share = 1;
let demo = null, demoAis = [];   // levende kart bak menyen
const demoUi = { selected: null, reach: null, drag: null, inspect: null };
let difficulty = localStorage.getItem('empire.diff') || 'normal';
const ui = { selected: null, reach: null, drag: null, inspect: null, army: null };
let hintStep = 0;
let menuTab = localStorage.getItem('empire.tab') || 'levels';

// ---------- Statistikk ----------
const stats = Object.assign({ played: 0, wins: 0, best: null, points: 0, streak: 0, bestStreak: 0, stars: {}, levels: {} },
  JSON.parse(localStorage.getItem('empire.stats') || '{}'));
// Dagens slag: stjerner per dato og hvor mange dager på rad du har vunnet
stats.daily = Object.assign({ stars: {}, last: null, streak: 0, best: 0 }, stats.daily || {});
function saveStats() { localStorage.setItem('empire.stats', JSON.stringify(stats)); }

// Rang: hver seier gir stjerner (raskere = flere), ganget med vanskelighetsgraden
const RANKS = [
  { name: 'Høvding', icon: '🪓', at: 0 },
  { name: 'Jarl',    icon: '🛡️', at: 4 },
  { name: 'Konge',   icon: '👑', at: 12 },
  { name: 'Keiser',  icon: '🏛️', at: 30 },
  { name: 'Legende', icon: '🌟', at: 60 },
];
const DIFF_MULT = { easy: 1, normal: 2, hard: 3 };
const STAR_TIMES = [14 * 60, 8 * 60];   // under 14 min = ★★, under 8 min = ★★★
function rankOf(points) { let r = RANKS[0]; for (const x of RANKS) if (points >= x.at) r = x; return r; }
function nextRank(points) { return RANKS.find(x => x.at > points); }
function starsFor(time) { return 1 + STAR_TIMES.filter(s => time <= s).length; }
// Nivåer: tre stjerner under par-tiden, to under 1,6 × par
// Hold ut-nivåer: stjerner etter hvor mye land du har igjen (eller tre om du vant ved erobring)
function levelStars(i, g) {
  const L = LEVELS[i];
  if (L.survive && g.over.survived) { const share = g.player.tiles / g.map.landCount; return share >= 0.3 ? 3 : share >= 0.18 ? 2 : 1; }
  return g.time <= L.par ? 3 : g.time <= L.par * 1.6 ? 2 : 1;
}
// Fremgang lagres per nivå-id (eldre lagring brukte nummeret i den gamle rekkefølgen)
const OLD_ORDER = ['forste', 'skogen', 'ravnen', 'naboer', 'kapplop', null, null, null, null, 'stormakt', null, 'keiser'];
for (const k of Object.keys(stats.levels)) {
  if (/^\d+$/.test(k)) { const id = OLD_ORDER[+k]; if (id) stats.levels[id] = Math.max(stats.levels[id] || 0, stats.levels[k]); delete stats.levels[k]; }
}
const starsOf = i => stats.levels[LEVELS[i].id] || 0;
const unlockedLevel = () => { const i = LEVELS.findIndex((_, k) => !starsOf(k)); return i < 0 ? LEVELS.length - 1 : i; };
let selectedLevel = unlockedLevel();
const starStr = n => `<span class="st-on">${'★'.repeat(n)}</span><span class="st-off">${'★'.repeat(3 - n)}</span>`;

function showStats() {
  const r = rankOf(stats.points), n = nextRank(stats.points);
  $('rank').innerHTML = `<span class="rank-icon">${r.icon}</span><span><b>${r.name}</b><small>${n ? `${n.at - stats.points} poeng til ${n.name}` : 'Høyeste rang!'}</small></span>`;
  const total = Object.values(stats.levels).reduce((a, b) => a + b, 0);
  const streak = stats.streak > 1 ? ` · 🔥 ${stats.streak} seire på rad` : '';
  $('stats').textContent = stats.played ? `★ ${total} av ${LEVELS.length * 3} i felttoget · Seire: ${stats.wins} av ${stats.played}${streak}` : '';
  for (const b of $('diff').querySelectorAll('button')) {
    const st = stats.stars[b.dataset.d] || 0;
    b.innerHTML = `${DIFFICULTY[b.dataset.d].label}<small>${starStr(st)}</small>`;
  }
  // Nivåkartet: åpne nivåer kan velges, låste vises med hengelås
  const open = unlockedLevel();
  $('levels').innerHTML = LEVELS.map((L, i) => {
    const st = starsOf(i), locked = i > open;
    return `<button class="lv${locked ? ' locked' : ''}${i === selectedLevel ? ' on' : ''}${st ? ' done' : ''}" data-i="${i}" ${locked ? 'disabled' : ''}>
      <span class="lv-n">${locked ? '🔒' : i + 1}</span><span class="lv-i">${locked ? '' : L.icon}</span><small>${locked ? '' : starStr(st)}</small></button>`;
  }).join('');
  for (const el of $('levels').querySelectorAll('.lv:not(.locked)')) el.addEventListener('click', () => { selectedLevel = +el.dataset.i; play('tap'); showStats(); });
  setTab(menuTab);
}
function setTab(tab) {
  menuTab = tab; localStorage.setItem('empire.tab', tab);
  for (const t of ['levels', 'daily', 'free']) {
    $('tab-' + t).classList.toggle('on', tab === t);
    $('pane-' + t).classList.toggle('hidden', tab !== t);
  }
  const L = LEVELS[selectedLevel];
  const today = dailyInfo(dateKey()), dStars = stats.daily.stars[today.key] || 0;
  $('tab-daily').classList.toggle('new', !dStars);
  if (tab === 'levels') {
    $('btn-level').innerHTML = `▶ Nivå ${selectedLevel + 1}<small>${L.icon} ${L.name}</small>`;
    $('level-goal').innerHTML = `<b>${L.name}</b> · ${DIFFICULTY[L.diff].label}<br>${L.goal}`;
  } else if (tab === 'daily') {
    $('btn-level').innerHTML = `▶ Dagens slag<small>${today.twist.icon} ${today.twist.name} · ${today.shapeName}</small>`;
    const streak = dailyStreak();
    $('daily-card').innerHTML = `<div class="daily-date">📅 ${fmtDate(today.key)}</div>
      <div class="daily-twist"><span>${today.twist.icon}</span><div><b>${today.twist.name}</b><small>${today.twist.text} Kart: ${today.shapeName}.</small></div></div>
      <div class="daily-row"><span>I dag ${starStr(dStars)}</span><span>${streak ? `🔥 ${streak} ${streak === 1 ? 'dag' : 'dager'} på rad` : 'Vinn i dag for å starte en rekke 🔥'}</span></div>
      <small class="daily-foot">Nytt kart hver dag, likt for alle. Best rekke: ${stats.daily.best} ${stats.daily.best === 1 ? 'dag' : 'dager'}.</small>`;
  } else $('btn-level').innerHTML = `▶ Fri kamp<small>${DIFFICULTY[difficulty].label} · tilfeldig kart</small>`;
}
const MONTHS = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];
function fmtDate(key) { const [y, m, d] = key.split('-').map(Number); return `${d}. ${MONTHS[m - 1]}`; }
function prevDay(key) { const [y, m, d] = key.split('-').map(Number); return dateKey(new Date(y, m - 1, d - 1)); }
// Rekken teller så lenge du vant i går eller i dag
function dailyStreak() {
  const today = dateKey(), last = stats.daily.last;
  return last === today || last === prevDay(today) ? stats.daily.streak : 0;
}
$('tab-levels').addEventListener('click', () => setTab('levels'));
$('tab-daily').addEventListener('click', () => setTab('daily'));
$('tab-free').addEventListener('click', () => setTab('free'));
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

// saved = et lagret parti, level = nivånummer (null = fri kamp)
function startGame(saved = null, level = null, daily = null) {
  demo = null; demoAis = [];
  document.body.classList.remove('in-menu');
  if (saved) {
    game = saved;
    if (game.level == null) difficulty = game.difficulty;
  } else if (level != null) {
    game = new Game(levelSetup(level));
    stats.played++; saveStats();
  } else if (daily) {
    game = new Game(dailySetup(daily));
    stats.played++; saveStats();
  } else {
    const { cols, rows } = gridSize();
    // Fri kamp: oftest et kontinent, men av og til innhav, landbro eller fjellkjede for variasjon
    const shape = [null, null, null, 'ring', 'isthmus', 'ridge'][Math.floor(Math.random() * 6)];
    game = new Game({ cols, rows, seed: (Math.random() * 1e9) | 0, difficulty, shape });
    stats.played++; saveStats();
  }
  ais = game.factions.filter(f => f.ai).map(f => new AI(game, f.id));
  ui.selected = null; ui.reach = null; ui.drag = null; ui.inspect = null; ui.army = null;
  showInfo();
  $('slider').value = Math.round((1 - game.player.military) * 100); updateSliderLabels();
  paused = false; $('pause').classList.add('hidden'); $('brief').classList.add('hidden'); document.body.classList.remove('paused');
  $('menu').classList.add('hidden'); $('end').classList.add('hidden');
  $('toasts').innerHTML = '';
  unlock();
  lastTier = game.player.tier;
  hintStep = localStorage.getItem('empire.tutorialDone') || saved ? 99 : 0;
  if (game.level === 0 && !saved && game.time === 0) hintStep = 0;   // første nivå viser alltid veiledningen
  showHint();
  // Nytt nivå: vis oppdraget på et eget kort før klokka starter
  if ((game.level != null || game.setup.daily) && !saved) showBrief();
  buildRivals();
  setCompare(compareOpen);
  updateHud();
  layout();
  saveGame();
}

// ---------- Lagring: partiet lagres jevnlig, så du kan lukke appen og fortsette senere ----------
const SAVE_KEY = 'empire.save';
function saveGame() {
  if (!game) return;
  if (game.over) { localStorage.removeItem(SAVE_KEY); return; }
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(game.save())); } catch (e) { /* full lagring: hopp over */ }
}
function loadSaved() {
  try { return JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (e) { return null; }
}
function showContinue() {
  const s = loadSaved();
  const btn = $('btn-continue');
  if (!s || s.v !== 1) { btn.classList.add('hidden'); return; }
  const mine = s.bases.filter(b => b[0] === 0).length;
  const what = s.setup.level != null ? `Nivå ${s.setup.level + 1}` : DIFFICULTY[s.setup.difficulty].label;
  btn.innerHTML = `Fortsett <small>${what} · ${fmtTime(s.time)} · ${mine} baser</small>`;
  btn.classList.remove('hidden');
}
setInterval(() => { if (game && !paused) saveGame(); }, 5000);
window.addEventListener('pagehide', () => saveGame());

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
  'Trykk på hovedstaden din ★ for å velge den.',
  'Trykk på den nye basen og velg ⚑ Samle her. Da går nye soldater dit av seg selv.',
  'Dra glidebryteren: mot ⚔️ gir flere soldater, mot 🔬 sterkere soldater.',
];
const SHAPE_NAMES = { strait: '⛵ Øy over sundet', islands: '🏝️ Øygruppe', isthmus: '🌉 Landbro', ring: '🌊 Innhav', ridge: '🏔️ Fjellkjede' };
const PERSONA_TXT = { warlord: '🗡️ krigersk', scholar: '📜 lærd', guardian: '🐢 forsiktig' };
function showBrief() {
  paused = true;
  if (game.setup.daily) {
    const d = dailyInfo(game.setup.daily), t = d.twist;
    $('brief-level').textContent = `Dagens slag · ${fmtDate(d.key)}`;
    $('brief-icon').textContent = t.icon;
    $('brief-name').textContent = t.name;
    $('brief-goal').textContent = `${t.text} Ta fiendenes hovedsteder ★.`;
    const tags = [SHAPE_NAMES[d.shape] || '🗺️ Kontinent', `${game.factions.length - 1} fiender`,
      t.timeLimit ? `⚡ Tidsfrist ${fmtTime(t.timeLimit)}` : `★★★ under ${fmtTime(STAR_TIMES[1])}`];
    const streak = dailyStreak();
    if (streak && stats.daily.last !== d.key) tags.push(`🔥 Vinn for ${streak + 1} dager på rad`);
    $('brief-tags').innerHTML = tags.map(x => `<span>${x}</span>`).join('');
    $('brief').classList.remove('hidden');
    return;
  }
  const L = LEVELS[game.level];
  $('brief-level').textContent = `Nivå ${game.level + 1} av ${LEVELS.length} · ${DIFFICULTY[L.diff].label}`;
  $('brief-icon').textContent = L.icon;
  $('brief-name').textContent = L.name;
  $('brief-goal').textContent = L.goal;
  const tags = [SHAPE_NAMES[L.shape] || '🗺️ Kontinent',
    `${L.enemies.length} ${L.enemies.length === 1 ? 'fiende' : 'fiender'}: ${L.enemies.map(p => PERSONA_TXT[p]).join(', ')}`];
  if (L.survive) tags.push(`⏳ Hold ut ${fmtTime(L.survive)}`);
  else if (L.timeLimit) tags.push(`⚡ Tidsfrist ${fmtTime(L.timeLimit)}`);
  else tags.push(`★★★ under ${fmtTime(L.par)}`);
  if (L.playerTier) tags.push(`Du starter med ${TIERS[L.playerTier].icon} ${TIERS[L.playerTier].name}`);
  if (L.aiTier && L.aiTier > (L.playerTier || 0)) tags.push(`Fiendene starter med ${TIERS[L.aiTier].icon} ${TIERS[L.aiTier].name}`);
  $('brief-tags').innerHTML = tags.map(t => `<span>${t}</span>`).join('');
  $('brief').classList.remove('hidden');
}
$('btn-brief').addEventListener('click', () => { $('brief').classList.add('hidden'); paused = false; unlock(); play('tap'); });

function showHint() {
  const h = $('hint');
  if (!game || game.over) { h.classList.add('hidden'); return; }
  if (ui.moveMode) {
    const t = 'Trykk på basen soldatene skal til (blått merke). Trykk et annet sted for å avbryte.';
    if (h.textContent !== t) h.textContent = t;
    h.classList.remove('hidden'); return;
  }
  if (hintStep >= HINTS.length) {
    h.classList.add('hidden'); return;
  }
  if (hintStep === 1 && game && game.player.bases < 2) { h.classList.add('hidden'); return; }
  let text = HINTS[hintStep];
  if (hintStep === 0 && game && ui.selected) text = 'Trykk på et mål med grønn ✓. Grønn betyr at du vinner, rød viser hvor mange du trenger.';
  if (h.textContent !== text) h.textContent = text;
  h.classList.remove('hidden');
}
// Veiledningen legger seg på motsatt side av det den peker på, så den aldri dekker målet
function placeHint() {
  if (!game) return;
  const cap = game.capitalOf(game.player);
  const focus = ui.guide || ui.selected || cap;
  $('hint').classList.toggle('top', !!focus && focus.y > window.innerHeight * 0.5);
}
function advanceHint(step) {
  if (hintStep === step) {
    hintStep++; showHint();
    if (hintStep >= HINTS.length) localStorage.setItem('empire.tutorialDone', '1');
  }
}

// Pekende hånd for nye spillere: viser nøyaktig hvor man skal trykke
function updateGuide() {
  ui.guide = null;
  if (!game || game.over || hintStep > 1) return;
  const cap = game.capitalOf(game.player);
  if (!cap) return;
  if (hintStep === 0) {
    if (ui.selected !== cap) { ui.guide = cap; return; }
    // Det letteste målet ved siden av hovedstaden
    let best = null, bestNeed = Infinity;
    for (const e of game.map.adj.get(cap.id)) {
      const t = game.tiles[e.to];
      if (t.owner === 0 || e.sea) continue;
      const need = game.previewBattle(0, 0, t).need;
      if (need < bestNeed) { bestNeed = need; best = t; }
    }
    ui.guide = best;
  } else if (hintStep === 1 && game.player.bases >= 2) {
    if (ui.inspect && ui.inspect.owner === 0 && !ui.inspect.capital) return; // knappen er synlig nå
    ui.guide = game.bases.find(b => b.owner === 0 && !b.capital) || null;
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

// Egen hær på marsj nær et trykk (hærene er små, så de får forrang foran provinsen under)
function armyAt(x, y) {
  let best = null, bd = (renderer.size * 0.75) ** 2;
  for (const a of game.armies) {
    if (a.owner !== 0) continue;
    const p = game.tiles[a.path[a.seg]], q = game.tiles[a.path[a.seg + 1]];
    if (!q) continue;
    const ax = p.x + (q.x - p.x) * a.t, ay = p.y + (q.y - p.y) * a.t + renderer.size * 0.1;
    const d = (ax - x) ** 2 + (ay - y) ** 2;
    if (d < bd) { bd = d; best = a; }
  }
  return best;
}
function showArmy(a) {
  ui.selected = null; ui.reach = null; ui.inspect = null; ui.targets = null; ui.army = a;
  showInfo();
}
$('btn-recall').addEventListener('click', () => {
  const a = ui.army; if (!game || !a) return;
  const r = game.recallArmy(a, 0);
  if (r.ok) { play('tap'); toast(`↩ Hæren snur og går tilbake til ${r.base.base.name}.`, 'good'); }
  else toast(r.reason, 'bad');
  ui.army = null; showInfo();
});

function select(base) {
  ui.army = null;
  if (ui.moveMode && base !== ui.selected) { ui.moveMode = false; $('btn-move').classList.remove('on'); $('btn-move').textContent = '⇄ Flytt'; }
  ui.selected = base;
  ui.reach = base ? computeReach(base) : null;
  ui.inspect = base;
  computeTargets();
  showInfo();
}

function inspect(base) {
  ui.army = null; ui.selected = null; ui.reach = null; ui.inspect = base; ui.targets = null;
  showInfo();
}

// Merker på alle mål man kan nå fra valgt base: ✓ = vinner, ✗ N = trenger N soldater
function computeTargets() {
  ui.targets = null;
  if (!ui.selected || !ui.reach) return;
  const out = [];
  if (ui.moveMode) {
    // Flytt: egne baser man kan nå får et blått merke med hvor mange som kommer
    const men = sendable(ui.selected);
    for (const id of ui.reach) {
      const t = game.tiles[id];
      if (t.owner === 0 && t !== ui.selected) out.push({ t, move: true, men });
    }
    ui.targets = out; return;
  }
  for (const id of ui.reach) {
    const t = game.tiles[id];
    if (t.owner === 0 || t === ui.selected) continue;
    if (t.owner > 0 && game.factions[t.owner].treaty) { out.push({ t, partner: true }); continue; }
    const pv = preview(ui.selected, t);
    if (pv) out.push({ t, win: pv.win, need: pv.need, left: pv.left });
  }
  ui.targets = out;
}

// Hvor mange som sendes fra en egen base med valgt mengde (hovedstaden holder alltid en vakt)
function sendable(b) {
  const avail = Math.floor(b.troops) - (b.capital ? CONFIG.capitalGuard : 1);
  return Math.max(0, share >= 1 ? avail : Math.min(avail, Math.floor(b.troops * share)));
}
function setMoveMode(on) {
  ui.moveMode = on && !!ui.selected;
  $('btn-move').classList.toggle('on', ui.moveMode);
  $('btn-move').textContent = ui.moveMode ? '✕ Avbryt' : '⇄ Flytt';
  computeTargets(); showHint();
}
$('btn-move').addEventListener('click', () => {
  if (!game || !ui.selected) return;
  if (!ui.moveMode && sendable(ui.selected) < 1) { toast('For få soldater å flytte.', 'bad'); return; }
  if (!ui.moveMode && ![...ui.reach].some(id => game.tiles[id].owner === 0 && game.tiles[id] !== ui.selected)) {
    toast('Ingen andre egne baser å flytte til.', 'bad'); return;
  }
  setMoveMode(!ui.moveMode); play('tap');
});

// Forhåndsvisning av kamp mens man drar: viser om man vinner, og hvor mange som trengs
function preview(from, to) {
  if (to.owner === 0) return null;
  const r = game.findRoute(from.id, to.id, 0);
  if (!r) return { text: 'Ingen vei', win: false };
  let men = Math.min(Math.floor(from.troops) - (from.capital ? CONFIG.capitalGuard : 1), share >= 1 ? Infinity : Math.floor(from.troops * share));
  const surv = r.sea ? (CONFIG.seaSurvival[game.player.tier] ?? 0.7) : 1;
  const pv = game.previewBattle(Math.floor(men * surv), 0, to, r.lastSea);
  const need = Math.ceil(pv.need / surv);
  if (pv.win) return { text: `✓ Seier · ~${pv.left} igjen`, win: true, left: pv.left, need };
  return { text: `✗ Trenger ${need}`, win: false, need };
}

// Baser hos en handelspartner angripes ikke ved et uhell: avtalen må brytes først
function partnerBlock(to) {
  const f = to.owner > 0 ? game.factions[to.owner] : null;
  if (!f || !f.treaty) return false;
  toast(`🤝 Du har handelsavtale med ${f.name}. Trykk på basen og velg «Bryt avtale» først.`, 'info');
  return true;
}
function trySend(from, to) {
  if (partnerBlock(to)) { select(null); return; }
  const r = game.sendArmy(from.id, to.id, 0, share);
  if (!r.ok) toast(r.reason, 'bad');
  else {
    play('send');
    if (r.sea) toast('⛵ Hæren seiler. Mange vil gå tapt på overfarten.', 'info');
    advanceHint(0);
  }
  select(null);
}

// ---------- Infokort for valgt base ----------
function defenseText(b) { return '×' + game.defenseFactor(b).toFixed(1); }
function showInfo() {
  const b = ui.inspect, el = $('info');
  if (ui.army && (!game || !game.armies.includes(ui.army))) ui.army = null;
  $('btn-recall').classList.toggle('hidden', !ui.army);
  if (game && ui.army) {
    // Hær på marsj: hvor den skal, og en knapp for å snu
    const a = ui.army, d = game.tiles[game.dest(a)], back = game.tiles[a.route[a.leg]];
    el.classList.remove('hidden');
    $('info-title').innerHTML = `<span class="dot" style="background:${game.player.color}"></span>⚔️ Hær på marsj`;
    $('info-sub').textContent = `${a.men} menn · ${d.owner === 0 ? 'flytter til' : 'angriper'} ${d.base.name}`;
    $('info-stats').classList.add('hidden'); $('info-actions').classList.add('hidden'); $('btn-all').classList.add('hidden');
    $('info-econ').classList.add('hidden'); $('btn-treaty').classList.add('hidden');
    $('btn-recall').disabled = back.owner !== 0;
    return;
  }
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
  // Egen base: knapper for å sende, samle og hente. Fiendtlig base: tall og samlet angrep.
  $('info-stats').classList.toggle('hidden', own);
  $('info-actions').classList.toggle('hidden', !own);
  $('info-econ').classList.toggle('hidden', !own);
  // Fremmed rike: handelsavtale (eller bryt den)
  const tr = $('btn-treaty');
  const canTreaty = f && f.ai && f.alive;
  tr.classList.toggle('hidden', !canTreaty);
  if (canTreaty) {
    if (f.treaty) {
      tr.textContent = treatyConfirm === f.id ? '💔 Sikker?' : '💔 Bryt avtale';
      tr.classList.add('on'); tr.classList.toggle('confirm', treatyConfirm === f.id);
      $('info-sub').textContent = `${B.icon} ${kind} · 🤝 Handelspartner: ${f.name}`;
    } else {
      tr.textContent = '🤝 Handel'; tr.classList.remove('on', 'confirm');
    }
  }
  const p = game.player;
  const helpers = nearbyHelpers(b), men = helpers.reduce((s, h) => s + h.men, 0);
  const all = $('btn-all');
  all.classList.toggle('hidden', own || !helpers.length);
  if (!own && helpers.length) {
    const pv = game.previewBattle(men, 0, b);
    all.textContent = pv.win ? `⚔️ Alle naboer: ${men} ✓` : `⚔️ Alle naboer: ${men}/${pv.need}`;
    all.classList.toggle('win', pv.win); all.classList.toggle('lose', !pv.win);
  }
  if (own) {
    $('info-sub').textContent = `${B.icon} ${kind} i ${T.name.toLowerCase()} · 🛡️ ${defenseText(b)} · 💰 +${game.provinceIncome(b).toFixed(1)}`;
    const hent = $('btn-hent');
    hent.textContent = helpers.length ? `🛡️ Hent ${men}` : '🛡️ Hent';
    hent.disabled = !helpers.length;
    const rally = $('btn-rally');
    rally.classList.toggle('hidden', b.capital);
    const isRally = game.player.rally === b.id;
    rally.textContent = isRally ? '⚑ Samles ✓' : '⚑ Samle';
    rally.classList.toggle('on', isRally);
    $('btn-share').textContent = share === 1 ? '👥 Alle' : '👥 ½';
    $('btn-move').disabled = !ui.selected || ui.selected !== b;
    // Gull: marked i byer, leiesoldater overalt
    const mk = $('btn-market');
    mk.classList.toggle('hidden', !game.isTown(b));
    if (game.isTown(b)) {
      const cost = game.marketCost(b);
      mk.innerHTML = cost === Infinity ? '⚖️ Marked<small>fullt ★★</small>' : `⚖️ ${b.market ? 'Marked 2' : 'Marked'}<small>${cost} 🪙</small>`;
      mk.classList.toggle('max', cost === Infinity); mk.classList.toggle('poor', cost !== Infinity && p.gold < cost);
    }
    const mc = game.mercCost(0), merc = $('btn-merc');
    merc.innerHTML = `⚔️ +${TRADE.mercMen}<small>${mc} 🪙</small>`;
    merc.classList.toggle('poor', p.gold < mc);
  }
}
let treatyConfirm = -1;
$('btn-treaty').addEventListener('click', () => {
  const b = ui.inspect; if (!game || !b || b.owner <= 0) return;
  const f = game.factions[b.owner];
  if (f.treaty) {
    // To trykk for å bryte, så det ikke skjer ved et uhell
    if (treatyConfirm !== f.id) { treatyConfirm = f.id; play('tap'); showInfo(); setTimeout(() => { treatyConfirm = -1; if (game) showInfo(); }, 3000); return; }
    treatyConfirm = -1; game.breakTreaty(f.id); play('lost'); toast(`💔 Du brøt avtalen med ${f.name}. Nå kan du angripe dem.`, 'info');
  } else {
    const r = game.proposeTreaty(f.id);
    if (!r.ok) { toast(r.reason, 'bad'); play('tap'); }
  }
  showInfo();
});
$('btn-market').addEventListener('click', () => {
  const b = ui.inspect; if (!game || !b) return;
  const r = game.buildMarket(b.id, 0);
  if (!r.ok) { toast(r.reason, 'bad'); return; }
  play('tech'); renderer.floatText(b, `⚖️ Marked ${r.level}!`, '#fde68a');
  showInfo();
});
$('btn-merc').addEventListener('click', () => {
  const b = ui.inspect; if (!game || !b) return;
  const r = game.hireMercs(b.id, 0);
  if (!r.ok) { toast(r.reason, 'bad'); return; }
  play('rally'); renderer.floatText(b, `+${r.men} ⚔️`, '#fde68a');
  showInfo();
});
// Dine baser som har vei rett til målet (én etappe), og hvor mange hver kan sende
function nearbyHelpers(target) {
  const canSea = game.player.tier >= CONFIG.seaTier;
  const out = [];
  for (const e of game.map.adj.get(target.id)) {
    const src = game.tiles[e.to];
    if (src.owner !== 0 || (e.sea && !canSea)) continue;
    let men = Math.floor(src.troops) - (src.capital ? CONFIG.capitalGuard : 1);
    if (e.sea) men = Math.floor(men * (CONFIG.seaSurvival[game.player.tier] ?? 0.7) * CONFIG.seaLandingFactor);
    if (men >= 1) out.push({ src, men });
  }
  return out;
}
$('btn-all').addEventListener('click', () => {
  const b = ui.inspect;
  if (!game || !b || partnerBlock(b)) return;
  let n = 0;
  for (const h of nearbyHelpers(b)) if (game.sendArmy(h.src.id, b.id, 0, 1).ok) n++;
  if (n) { play('send'); toast(`⚔️ ${n} ${n === 1 ? 'hær marsjerer' : 'hærer marsjerer'} mot ${b.base.name}.`, 'info'); advanceHint(0); }
  showInfo();
});
// Hent: alle nabobasene sender soldatene sine hit (forsvar eller oppsamling før et angrep)
$('btn-hent').addEventListener('click', () => {
  const b = ui.inspect;
  if (!game || !b || b.owner !== 0) return;
  let n = 0;
  for (const h of nearbyHelpers(b)) if (game.sendArmy(h.src.id, b.id, 0, 1).ok) n++;
  if (n) { play('rally'); toast(`🛡️ Soldater fra ${n} ${n === 1 ? 'base' : 'baser'} er på vei til ${b.base.name}.`, 'good'); }
  showInfo();
});
$('btn-rally').addEventListener('click', () => {
  const b = ui.inspect;
  if (!game || !b || b.owner !== 0) return;
  if (game.player.rally === b.id) { game.player.rally = -1; toast('Samlingspunkt fjernet. Nye soldater blir i hovedstaden.'); }
  else { game.setRally(0, b.id); play('rally'); toast(`⚑ Nye soldater marsjerer nå til ${b.base.name}.`, 'good'); advanceHint(1); }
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
  if (Math.hypot(p.x - ui.drag.sx, p.y - ui.drag.sy) > 22) ui.drag.moved = true;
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
  // Flyttemodus: neste trykk på en egen base flytter soldatene dit; alt annet avbryter
  if (ui.moveMode) {
    const from = ui.selected;
    if (b && b.owner === 0 && b !== from && ui.reach && ui.reach.has(b.id)) {
      const r = game.sendArmy(from.id, b.id, 0, share);
      if (r.ok) { play('rally'); toast(`⇄ Soldatene marsjerer til ${b.base.name}.`, 'good'); }
      else toast(r.reason, 'bad');
      ui.moveMode = false; select(null); setMoveMode(false); return;
    }
    // Alt annet avbryter bare – et bomtrykk i flyttemodus skal aldri sende et angrep
    setMoveMode(false);
    if (b && b.owner === 0 && b !== from) toast('Ingen vei dit herfra.', 'bad');
    select(from); return;
  }
  // Trykk på en egen hær på marsj: vis den, med «Snu»
  const army = armyAt(p.x, p.y);
  // (men et trykk midt på en base velger basen, også når en hær står like ved)
  if (army && !(b && Math.hypot(p.x - b.x, p.y - b.y) < renderer.size * 0.6)) { showArmy(army); play('tap'); return; }
  if (!b) { select(null); return; }
  // Trykk på en egen base velger den alltid (sender aldri soldater mellom egne baser ved et uhell).
  // Å flytte soldater hjemme gjøres ved å dra, med «Hent» eller med samlingspunktet.
  if (ui.selected && b !== ui.selected && b.owner !== 0) { trySend(ui.selected, b); return; }
  if (ui.selected && b !== ui.selected) { select(b); return; }
  if (b.owner === 0) select(ui.selected === b ? null : b);
  else inspect(ui.inspect === b ? null : b);
});
canvas.addEventListener('pointercancel', () => { ui.drag = null; });

$('slider').addEventListener('input', () => {
  if (game) { game.player.military = 1 - $('slider').value / 100; game.budget(game.player); updateHud(); }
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
  $('btn-share').textContent = share === 1 ? '👥 Alle' : '👥 ½';
  computeTargets();
});
$('btn-speed').addEventListener('click', () => {
  speed = speed === 1 ? 2 : speed === 2 ? 3 : 1;
  $('btn-speed').textContent = `${speed}×`;
  $('btn-speed').classList.toggle('on', speed > 1);
});
// Pause med meny: fortsett, lyd, start på nytt eller gå til menyen (partiet lagres)
function setPaused(p) {
  if (!game || game.over) return;
  paused = p || !$('brief').classList.contains('hidden');   // oppdragskortet holder spillet i ro
  $('pause').classList.toggle('hidden', !p);
  document.body.classList.toggle('paused', p);
  if (p) {
    saveGame();
    const L = game.level != null ? LEVELS[game.level] : null;
    const D = game.setup.daily ? dailyInfo(game.setup.daily) : null;
    $('pause-goal').innerHTML = L ? `<b>${L.icon} Nivå ${game.level + 1}: ${L.name}</b><br>${L.goal}` :
      D ? `<b>📅 Dagens slag · ${D.twist.icon} ${D.twist.name}</b><br>${D.twist.text}` :
      `Fri kamp · ${DIFFICULTY[game.difficulty].label} · ${fmtTime(game.time)}`;
  }
}
$('btn-pause').addEventListener('click', () => setPaused(!paused));
$('btn-resume').addEventListener('click', () => setPaused(false));
function muteLabel() { $('btn-mute').textContent = isMuted() ? '🔇 Lyd av' : '🔊 Lyd på'; }
muteLabel();
$('btn-mute').addEventListener('click', () => {
  setMuted(!isMuted()); muteLabel();
  if (!isMuted()) { unlock(); play('tap'); }
});
$('btn-restart').addEventListener('click', () => {
  $('pause').classList.add('hidden');
  startGame(null, game.level, game.setup.daily || null);
});
$('btn-quit').addEventListener('click', () => {
  saveGame();
  $('pause').classList.add('hidden');
  toMenu();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game && !game.over) { setPaused(true); saveGame(); }
});

// Meny
for (const b of $('diff').querySelectorAll('button')) {
  b.classList.toggle('on', b.dataset.d === difficulty);
  b.addEventListener('click', () => {
    difficulty = b.dataset.d; localStorage.setItem('empire.diff', difficulty);
    for (const o of $('diff').querySelectorAll('button')) o.classList.toggle('on', o === b);
    setTab('free');
  });
}
$('btn-level').addEventListener('click', () => startGame(null, menuTab === 'levels' ? selectedLevel : null, menuTab === 'daily' ? dateKey() : null));
$('btn-again').addEventListener('click', () => startGame(null, game ? game.level : null, game ? game.setup.daily || null : null));
$('btn-next').addEventListener('click', () => { selectedLevel = Math.min(LEVELS.length - 1, game.level + 1); startGame(null, selectedLevel); });
$('btn-continue').addEventListener('click', () => {
  const g = Game.load(loadSaved());
  if (g) startGame(g); else { localStorage.removeItem(SAVE_KEY); showContinue(); }
});
function toMenu() {
  $('end').classList.add('hidden'); $('menu').classList.remove('hidden');
  game = null; paused = false; document.body.classList.remove('paused');
  selectedLevel = unlockedLevel();
  showStats(); showContinue(); startDemo();
}
$('btn-menu').addEventListener('click', toMenu);

// ---------- Meldinger ----------
let lastLossToast = 0, lastTier = 0;
function toast(text, kind = 'info') {
  const el = document.createElement('div');
  el.className = 'toast ' + kind; el.textContent = text;
  const box = $('toasts');
  box.appendChild(el);
  while (box.children.length > 1) box.firstChild.remove();
  setTimeout(() => el.remove(), 2800);
}
// Stort banner midt på skjermen for de viktigste øyeblikkene
let bannerTimer = 0;
function banner(icon, title, sub, kind = 'tech') {
  const el = $('banner');
  el.className = 'banner ' + kind;
  el.innerHTML = `<span class="b-icon">${icon}</span><span class="b-title">${title}</span>${sub ? `<div class="b-sub">${sub}</div>` : ''}`;
  void el.offsetWidth; el.classList.add('show');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => el.classList.remove('show'), 1800);
}

// Bare det som angår deg vises, som en liten linje øverst. Ingenting dekker midten av kartet.
const lastShown = {};
function throttled(key, secs) {
  if (game.time - (lastShown[key] ?? -1e9) < secs) return true;
  lastShown[key] = game.time; return false;
}
function drainEvents() {
  const p = game.player;
  if (p.tier !== lastTier) {
    if (p.tier > lastTier) {
      const T = TIERS[p.tier];
      const prevT = TIERS[lastTier];
      toast(`${T.icon} ${T.name}! ${T.note} Soldatene blir sterkere, men lønna per soldat øker med ${Math.round((T.upkeep / prevT.upkeep - 1) * 100)} %.`, 'tech');
      $('tech').classList.remove('levelup'); void $('tech').offsetWidth; $('tech').classList.add('levelup');
      play('tech');
    }
    lastTier = p.tier;
  }
  for (const ev of game.events) {
    const t = ev.tile >= 0 ? game.tiles[ev.tile] : null;
    let show = false;
    switch (ev.tag) {
      case 'capital-won':
        banner('🏰', 'Hovedstad erobret!', '', 'good'); play('big'); shake(10);
        break;
      case 'capital-lost':
        play('defeat'); shake(14);
        break;
      case 'fallen':
        show = !ev.text.includes('falt') || ev.text.includes('Landet deres går');
        break;
      case 'won':
        play('capture');
        if (t) renderer.floatText(t, `+${game.provinceIncome(t).toFixed(1)} 💰`, '#fde68a');
        break;
      case 'lost':
        play('lost'); shake(5);
        if (t) renderer.floatText(t, `−${game.provinceIncome(t).toFixed(1)} 💰`, '#fca5a5');
        show = !throttled('lost', 8);
        break;
      case 'capital-attacked':
        play('lost'); shake(6);
        if (!throttled('cap', 25)) toast('🛡️ Hovedstaden din angripes! Trykk på den og velg «Hent».', 'bad');
        break;
      case 'attacked':
        break;   // rød rute og ⚠ på kartet viser dette
      case 'treaty':
        play('tech'); show = true;
        break;
      case 'betrayed':
        play('lost'); shake(6); show = true;
        break;
      case 'plunder':
        if (ev.faction === 0) { if (t) renderer.floatText(t, '🐫 +🪙', '#fde68a'); }
        else show = !throttled('plunder', 20);
        break;
      case 'loot':
        if (t) renderer.floatText(t, ev.text.match(/\d+ 🪙/)?.[0] ? `+${ev.text.match(/(\d+) 🪙/)[1]} 🪙` : '🪙', '#fde68a');
        break;
      case 'clash':
        play('clash');
        break;
      default:
        // Egne beskjeder (tapt samlingspunkt, angrep slått tilbake), ikke andres teknologi eller små seire
        show = ev.faction === 0 && ev.kind === 'bad' && !throttled('bad', 5);
    }
    if (show && ev.text) toast(ev.text, ev.kind);
  }
  game.events.length = 0;
}

// Rist skjermen litt ved store hendelser
let shakeAmt = 0;
function shake(n) { shakeAmt = Math.max(shakeAmt, n); }
function updateShake(dt) {
  if (shakeAmt <= 0.2) { if (shakeAmt) { canvas.style.transform = ''; shakeAmt = 0; } return; }
  shakeAmt *= Math.pow(0.02, dt);
  canvas.style.transform = `translate(${(Math.random() - 0.5) * shakeAmt}px, ${(Math.random() - 0.5) * shakeAmt}px)`;
}

// ---------- HUD ----------
// Styrkelinja: alltid synlig. Hvert rike får en bit av linja etter styrke (soldater × teknologi),
// så du ser med et blikk hvem som er sterkest, og hvor sterke motstanderne er mot deg.
function buildRivals() {
  $('rivals').innerHTML = '<span class="pw-label">💪</span><div class="pw-bar">' + game.factions.map(f =>
    `<div class="pw-seg${f.id === 0 ? ' me' : ''}" id="rv-${f.id}" style="--c:${f.color}" title="${f.name}"><span class="rv-t"></span></div>`).join('') +
    '</div><span class="rv-more">📊</span>';
  $('cmp-rows').innerHTML = game.factions.map(f => `
    <div class="cmp-row${f.id === 0 ? ' me' : ''}" id="cmp-${f.id}" style="--c:${f.color}">
      <div class="cmp-name"><span class="dot" style="background:${f.color}"></span><span class="cmp-n">${f.id === 0 ? 'Du' : f.name}</span>${f.persona ? `<span class="cmp-p" title="${PERSONAS[f.persona].label}">${PERSONAS[f.persona].icon}</span>` : ''}<span class="cmp-tier"></span></div>
      <div class="cmp-cell" data-k="land"><b></b><i><s></s></i></div>
      <div class="cmp-cell" data-k="troops"><b></b><i><s></s></i></div>
      <div class="cmp-cell" data-k="power"><b></b><i><s></s></i></div>
      <div class="cmp-cell" data-k="income"><b></b></div>
    </div>`).join('');
}

function fmtPow(v) { return v >= 9950 ? Math.round(v / 1000) + 'k' : v >= 1000 ? (v / 1000).toFixed(1).replace('.', ',') + 'k' : String(Math.round(v)); }
// Trykk på et tall i topplinja forklarer det
$('stat-land').addEventListener('click', () => { if (!game) return;
  toast(`🗺️ Du eier ${Math.round(game.player.tiles / game.map.landCount * 100)} % av landet. Ved ${Math.round(game.surrender * 100)} % overgir fiendene seg. Mer land gir mer inntekt.`, 'info'); });
$('stat-troops').addEventListener('click', () => { if (!game) return; const p = game.player;
  const lim = p.affordable < p.supply ? `Militærbudsjettet (⚔️ på glidebryteren) har råd til å lønne ${p.affordable}.` : `Basene dine har plass til ${Math.round(p.supply)}. Flere baser gir plass til flere.`;
  toast(`⚔️ ${Math.floor(p.troopTotal)} soldater, maks ${p.armyMax}. ${lim} Hver soldat koster ${p.upkeepPer.toFixed(2).replace('.', ',')} i lønn per sekund, mer jo bedre teknologi.`, 'info'); });
$('stat-gold').addEventListener('click', () => { if (!game) return; const p = game.player;
  toast(`🪙 Gull fra handel: +${p.goldRate.toFixed(1)} per sekund. Trykk på en by for ⚖️ marked eller ⚔️ leiesoldater.`, 'info'); });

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
  $('stat-troops').querySelector('b').textContent = `${Math.floor(p.troopTotal)}`;
  const gEl = $('stat-gold').querySelector('b'), gTxt = String(Math.floor(p.gold));
  if (gEl.textContent !== gTxt) {
    if (+gTxt > +gEl.textContent) { $('stat-gold').classList.remove('pop'); void $('stat-gold').offsetWidth; $('stat-gold').classList.add('pop'); }
    gEl.textContent = gTxt;
  }
  $('gold-rate').textContent = `gull +${p.goldRate.toFixed(1)}/s`;
  // Første handelsrute: forklar én gang hva karavanene er
  if (p.goldRate > TRADE.tax + 0.01 && !localStorage.getItem('empire.tradeTip')) {
    localStorage.setItem('empire.tradeTip', '1');
    toast('🐫 Din første handelsrute! Byer med vei mellom seg sender karavaner og gir gull 🪙. Trykk på en by for ⚖️ marked eller ⚔️ leiesoldater.', 'good');
  }
  // Økonomien under glidebryteren: inntekt etter lønn til hæren
  // Budsjettet: ⚔️-delen betaler lønn først, resten blir nye soldater. 🔬-delen går til forskning.
  const rb = p.recruitBudget;
  $('econ-line').innerHTML = `⚔️ ${p.milBudget.toFixed(1)} <span class="upk">− lønn ${p.upkeep.toFixed(1)}</span> = ` +
    (rb >= 0 ? `<b>+${rb.toFixed(1)}</b> til nye soldater` : `<span class="neg">${rb.toFixed(1)} ⚠️ soldater slutter</span>`) +
    ` · 🔬 <b>${p.techBudget.toFixed(1)}</b>/s`;
  $('econ-line').classList.toggle('deficit', rb < 0);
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
  // Teknologikappløpet: hvor står du mot den beste fienden?
  const rivals = game.factions.filter(f => f.ai && f.alive);
  const top = rivals.reduce((b, f) => (!b || f.tier > b.tier || (f.tier === b.tier && f.research > b.research) ? f : b), null);
  const race = $('tech-race');
  if (top) {
    const gap = top.tier - p.tier;
    if (gap > CONFIG.diffusionMaxGap) { race.className = 'tech-race far'; race.textContent = `⛔ ${gap} nivåer bak ${top.name}. For langt bak til å få spredning.`; }
    else if (gap > 0) { race.className = 'tech-race behind'; race.textContent = `⚠️ ${gap} nivå${gap > 1 ? 'er' : ''} bak ${top.name} (${TIERS[top.tier].icon}). Deres soldater er ${Math.round((TIERS[top.tier].power / TIERS[p.tier].power - 1) * 100)} % sterkere.`; }
    else if (gap < 0) { race.className = 'tech-race ahead'; race.textContent = `👑 Du leder teknologien: ${-gap} nivå${gap < -1 ? 'er' : ''} foran ${top.name}.`; }
    else { race.className = 'tech-race even'; race.textContent = `⚖️ Likt med ${top.name}. Først til neste nivå får overtaket.`; }
  } else race.className = 'tech-race hidden';
  // Oppdrag med klokke: hold ut eller vinn før tiden er ute
  const ms = $('mission');
  if (game.survive || game.timeLimit) {
    const left = Math.max(0, (game.survive || game.timeLimit) - game.time);
    ms.className = 'mission' + (game.timeLimit && left < 60 ? ' urgent' : '') + (game.survive ? ' survive' : '');
    ms.textContent = game.survive ? `⏳ Hold ut: ${fmtTime(left)} igjen` : `⚡ ${fmtTime(left)} igjen til å ta alle hovedstedene`;
  } else ms.className = 'mission hidden';
  if (document.body.dataset.era !== String(p.tier)) document.body.dataset.era = p.tier;
  updateCompare();
  const myPow = Math.max(1, game.strength(p));
  const total = game.factions.reduce((sum, f) => sum + (f.alive ? game.strength(f) : 0), 0) || 1;
  for (const f of game.factions) {
    const el = $('rv-' + f.id);
    el.classList.toggle('hidden', !f.alive);
    if (!f.alive) continue;
    const pow = game.strength(f), share = pow / total;
    el.style.flexGrow = Math.max(0.001, share).toFixed(3);
    // Inne i biten: teknologi og styrke. Motstandere viser også styrken mot din (×1,4 = 40 % sterkere enn deg).
    const ratio = pow / myPow;
    const rel = f.id === 0 ? '' : `<span class="pw-r">${ratio >= 10 ? Math.round(ratio) : ratio.toFixed(1).replace('.', ',')}×</span>`;
    const wide = share > 0.16;
    const html = `${f.id === 0 ? 'Du ' : ''}${TIERS[f.tier].icon}${wide ? ' ' + fmtPow(pow) : ''}${f.treaty ? ' 🤝' : ''} ${f.id === 0 ? '' : rel}`;
    const t = el.querySelector('.rv-t');
    if (t.innerHTML !== html) t.innerHTML = html;
    el.classList.toggle('danger', f.id !== 0 && !f.treaty && ratio >= 1.5);
    el.title = `${f.name}: styrke ${Math.round(pow)}${f.id ? ` (${ratio.toFixed(1)} × din)` : ''}`;
  }
  // Topplinja: små forklaringer under tallene
  const landPct = p.tiles / game.map.landCount * 100;
  $('stat-land').classList.toggle('near', landPct >= game.surrender * 100 - 10);
  // Maks hær = det militærbudsjettet klarer å lønne (eller forsyningen fra basene, om den er lavere)
  $('troops-cap').textContent = `hær · maks ${p.armyMax}`;
  $('stat-troops').classList.toggle('full', p.troopTotal >= p.armyMax - 1);
  $('stat-troops').classList.toggle('over', p.troopTotal > p.armyMax + 2);
}

function endGame() {
  localStorage.removeItem(SAVE_KEY);
  const o = game.over, p = game.player, lv = game.level;
  const L = lv != null ? LEVELS[lv] : null;
  const daily = game.setup.daily || null;
  const before = rankOf(stats.points);
  let stars = 0, gained = 0, unlocked = false, dailyNew = false;
  if (o.win) {
    stats.wins++; stats.streak++; stats.bestStreak = Math.max(stats.bestStreak, stats.streak);
    if (!stats.best || game.time < stats.best) stats.best = game.time;
    if (L) {
      // Nivå: poeng bare for nye stjerner, så det lønner seg å spille om for tre
      stars = levelStars(lv, game);
      const prev = starsOf(lv);
      unlocked = !prev && lv + 1 < LEVELS.length;
      gained = Math.max(0, stars - prev) * DIFF_MULT[L.diff];
      stats.levels[L.id] = Math.max(prev, stars);
    } else if (daily) {
      // Dagens slag: poeng for nye stjerner i dag, og rekken vokser med første seier hver dag
      stars = starsFor(game.time);
      const prev = stats.daily.stars[daily] || 0;
      gained = Math.max(0, stars - prev) * 2;
      stats.daily.stars[daily] = Math.max(prev, stars);
      if (stats.daily.last !== daily) {
        stats.daily.streak = stats.daily.last === prevDay(daily) ? stats.daily.streak + 1 : 1;
        stats.daily.last = daily;
        stats.daily.best = Math.max(stats.daily.best, stats.daily.streak);
        dailyNew = true;
      }
      // Gamle datoer trengs ikke: behold bare de siste 60
      const keys = Object.keys(stats.daily.stars).sort();
      for (const k of keys.slice(0, Math.max(0, keys.length - 60))) delete stats.daily.stars[k];
    } else {
      stars = starsFor(game.time);
      gained = stars * DIFF_MULT[game.difficulty];
      stats.stars[game.difficulty] = Math.max(stats.stars[game.difficulty] || 0, stars);
    }
    stats.points += gained;
    play('big');
  } else {
    stats.streak = 0;
    play('defeat');
  }
  saveStats();
  const after = rankOf(stats.points), next = nextRank(stats.points);
  $('end-level').innerHTML = L ? `${L.icon} Nivå ${lv + 1} · ${L.name}` : daily ? `📅 Dagens slag · ${fmtDate(daily)}` : `Fri kamp · ${DIFFICULTY[game.difficulty].label}`;
  $('end-title').textContent = o.win ? '🏆 Seier!' : '💀 Nederlag';
  $('end-stars').innerHTML = o.win ? [0, 1, 2].map(i => `<span class="${i < stars ? 'on' : ''}" style="animation-delay:${0.3 + i * 0.25}s">★</span>`).join('') : '';
  $('end-reason').textContent = o.reason;
  const promo = after !== before ? `<div class="promo">${after.icon} Ny rang: <b>${after.name}</b>!</div>` : '';
  const limits = L ? [L.par * 1.6, L.par] : STAR_TIMES;
  let tip = '';
  if (o.win && stars < 3) tip = L && L.survive && o.survived ? `Ha mer land igjen når tiden er ute (${stars === 1 ? '18' : '30'} %) for ${stars + 1} stjerner.` :
    `Vinn på under ${fmtTime(limits[stars - 1])} for ${stars + 1} stjerner.`;
  else if (!o.win) tip = lossTip();
  if (unlocked) tip = `🔓 Nivå ${lv + 2} er låst opp: ${LEVELS[lv + 1].icon} ${LEVELS[lv + 1].name}`;
  if (dailyNew) tip = `🔥 ${stats.daily.streak} ${stats.daily.streak === 1 ? 'dag' : 'dager'} på rad! Kom tilbake i morgen for et nytt kart.` + (stars < 3 ? ` ${tip}` : '');
  $('end-rank').innerHTML = `${promo}<div>${gained ? `+${gained} poeng · ` : ''}${after.icon} ${after.name}${next ? ` · ${next.at - stats.points} til ${next.name}` : ''}</div><small>${tip}</small>`;
  $('end-stats').innerHTML = `
    <div>Tid<b>${fmtTime(game.time)}</b></div>
    <div>Størst rike<b>${Math.round(p.peakTiles / game.map.landCount * 100)} %</b></div>
    <div>Teknologi<b>${TIERS[p.tier].icon} ${TIERS[p.tier].name}</b></div>
    <div>Drept / tapt<b>${Math.round(p.kills)} / ${Math.round(p.losses)}</b></div>`;
  const hasNext = L && o.win && lv + 1 < LEVELS.length;
  $('btn-next').classList.toggle('hidden', !hasNext);
  $('btn-again').textContent = o.win ? (L ? 'Spill nivået igjen' : 'Spill igjen') : 'Prøv igjen';
  $('btn-again').classList.toggle('alt', !!hasNext);
  $('end').classList.remove('hidden');
  $('hint').classList.add('hidden'); $('toasts').innerHTML = '';
}

// Et kort råd etter tap, ut fra hvordan partiet gikk
function lossTip() {
  const p = game.player;
  const top = game.factions.filter(f => f.ai && f.alive).sort((a, b) => b.tier - a.tier)[0];
  if (top && top.tier - p.tier >= 2) return '💡 Fienden lå langt foran i teknologi. Prøv mer 🔬 tidlig.';
  if (p.peakTiles / game.map.landCount < 0.2) return '💡 Ta de grå basene tidlig: flere provinser gir mer inntekt og større hær.';
  if (p.military > 0.7) return '💡 Mye militær gir mange, men svake soldater. Litt mer 🔬 gjør hver soldat sterkere.';
  return '💡 Bruk «Hent» på en truet base for å samle forsvarere fra naboene.';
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
        if (game.time > 120) advanceHint(1);
      }
    }
    hudTimer -= dt;
    if (hudTimer <= 0) { hudTimer = 0.2; updateHud(); showInfo(); updateGuide(); showHint(); placeHint(); if (ui.selected) { ui.reach = computeReach(ui.selected); computeTargets(); } }
    updateShake(dt);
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
showContinue();
startDemo();

// For feilsøking i konsollen
window.__empire = { get game() { return game; }, get ui() { return ui; } };
