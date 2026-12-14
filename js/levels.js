// Felttoget: en stige av nivåer som lærer spillet bort litt etter litt.
// Hvert nivå har faste fiender (personas), vanskelighetsgrad og et fast kartfrø, så samme nivå
// kan spilles igjen for flere stjerner. par = sekunder for tre stjerner.
// ai: justeringer av vanskelighetsgraden, aiTier: fiendenes start-teknologi,
// tiles: omtrent antall ruter, land: andel land (lavere = flere øyer og mer sjø).
// shape: kartform (se SHAPES i map.js), survive: hold ut så mange sekunder (stjerner etter hvor mye land
// du har igjen), timeLimit: vinn før tiden er ute, playerTier: din start-teknologi.
export const LEVELS = [
  { id: 'forste', name: 'Første skritt', icon: '🌱', enemies: ['scholar'], diff: 'easy', tiles: 150, par: 150, seed: 26,
    ai: { aiIncome: 0.55, playerGrace: 240 },
    goal: 'Én fredelig nabo. Ta de grå basene, og ta så hovedstaden deres ★.' },
  { id: 'skogen', name: 'Skogens vokter', icon: '🌲', enemies: ['guardian'], diff: 'easy', tiles: 150, par: 220, seed: 1169,
    goal: 'Skogsfolket forsvarer seg godt. Samle en stor hær før du angriper.' },
  { id: 'passet', name: 'Fjellpasset', icon: '🏔️', enemies: ['warlord'], diff: 'easy', tiles: 170, par: 200, seed: 2052, shape: 'ridge',
    goal: 'En fjellkjede deler landet. Bare to pass fører over. Hold passene og slå tilbake.' },
  { id: 'naboer', name: 'To naboer', icon: '⚖️', enemies: ['scholar', 'guardian'], diff: 'easy', tiles: 170, par: 220, seed: 3182,
    goal: 'To riker. La dem gjerne slåss mens du vokser.' },
  { id: 'eidet', name: 'Landbroen', icon: '🌉', enemies: ['scholar', 'guardian'], diff: 'easy', tiles: 180, par: 240, seed: 5065, shape: 'isthmus',
    goal: 'To fiender deler nordlandet. Et smalt eid er eneste vei over land. Den som holder eidet, styrer krigen.' },
  { id: 'ravnen', name: 'Ravnen våkner', icon: '🗡️', enemies: ['warlord'], diff: 'normal', tiles: 150, par: 170, seed: 2208, ai: { aiIncome: 0.65, playerGrace: 180, margin: 1.3 },
    goal: 'Ravnriket angriper tidlig. Hold hovedstaden og slå tilbake.' },
  { id: 'sundet', name: 'Over sundet', icon: '⛵', enemies: ['guardian'], diff: 'normal', tiles: 180, par: 540, seed: 6052, shape: 'strait', aiTier: 1,
    goal: 'Fienden sitter trygt på øya over sundet. Bygg opp fastlandet, forsk fram ⛵ Jern og skip og angrip med en stor hær: over halvparten går tapt på overfarten.' },
  { id: 'kapplop', name: 'Kappløpet', icon: '🔬', enemies: ['scholar', 'warlord'], diff: 'normal', tiles: 170, par: 210, seed: 4169, aiTier: 1,
    goal: 'Fiendene har allerede Bronse. Forsk for å ta dem igjen: det går fortere når andre har funnet det før deg.' },
  { id: 'holdut', name: 'Hold ut!', icon: '⏳', enemies: ['warlord', 'scholar'], diff: 'hard', tiles: 170, par: 300, seed: 8052, shape: 'ridge',
    survive: 300, aiTier: 1, ai: { playerBias: 3, playerGrace: 30, grace: 60, aiIncome: 1.25 },
    goal: 'To riker har slått seg sammen mot deg. Hold ut i 5 minutter. Jo mer land du har igjen, jo flere stjerner.' },
  { id: 'oyene', name: 'Øygruppen', icon: '🏝️', enemies: ['warlord', 'scholar'], diff: 'normal', tiles: 170, par: 330, seed: 9013, shape: 'islands',
    playerTier: 2, aiTier: 2, ai: { aiIncome: 0.7 },
    goal: 'Fire øyer: din, to fienders og en fri øy. Alle har skip fra start. Ta din egen øy, og kryss så sundene med store hærer.' },
  { id: 'innhavet', name: 'Innhavet', icon: '🌊', enemies: ['warlord', 'scholar', 'guardian'], diff: 'normal', tiles: 190, par: 480, seed: 10091, shape: 'ring',
    goal: 'Landet ligger i en ring rundt et hav. Med skip kan du ta snarveien over, men det koster.' },
  { id: 'lynkrig', name: 'Lynkrig', icon: '⚡', enemies: ['warlord', 'scholar', 'guardian'], diff: 'normal', tiles: 180, par: 200, seed: 11052,
    playerTier: 2, timeLimit: 420,
    goal: 'Du har ⛵ Jern og skip fra start, men bare 7 minutter. Ta alle hovedstedene før fiendene tar deg igjen.' },
  { id: 'stormakt', name: 'Stormakt', icon: '🏭', enemies: ['warlord', 'scholar', 'guardian'], diff: 'normal', tiles: 190, par: 540, seed: 9208, aiTier: 1,
    goal: 'Fiendene har et forsprang i teknologi. Finn balansen mellom hær og forskning.' },
  { id: 'invasjon', name: 'Invasjonen', icon: '🏰', enemies: ['warlord', 'guardian'], diff: 'normal', tiles: 190, par: 600, seed: 13013, shape: 'strait', aiTier: 1, ai: { aiIncome: 1 },
    goal: 'En øymakt og en nabo på fastlandet. Slå naboen først, og kryss så sundet før øymakten kommer til deg.' },
  { id: 'keiser', name: 'Keiserens prøve', icon: '🏛️', enemies: ['warlord', 'scholar', 'guardian'], diff: 'hard', tiles: 200, par: 600, seed: 11026, aiTier: 1,
    goal: 'Den siste prøven. Vinn her, og du er en ekte keiser.' },
];

// Nivåkartene har fast størrelse (et stående mobilformat), så samme frø gir samme kart på alle skjermer.
export function levelDims(tiles, w = 390, h = 470) {
  const s = Math.sqrt((w * h) / (tiles * Math.sqrt(3) * 1.5));
  return { cols: Math.floor(w / (Math.sqrt(3) * s)), rows: Math.floor(h / (1.5 * s)) };
}

export function levelSetup(i) {
  const L = LEVELS[i];
  return { ...levelDims(L.tiles), seed: L.seed * 7919, difficulty: L.diff, personas: L.enemies, aiTier: L.aiTier || 0,
    land: L.land || null, shape: L.shape || null, ai: L.ai || null, level: i,
    playerTier: L.playerTier || 0, survive: L.survive || 0, timeLimit: L.timeLimit || 0,
    // På øykart må du faktisk over havet: å eie fastlandet er ikke nok
    surrender: L.shape === 'strait' || L.shape === 'islands' ? 0.85 : null };
}

// ---------- Dagens slag ----------
// Et nytt kart hver dag, likt for alle: frø, kartform og dagens vri kommer fra datoen.
export const TWISTS = [
  { id: 'vanlig', icon: '⚔️', name: 'Vanlig dag', text: 'Tre fiender. Vinn så fort du kan.' },
  { id: 'bronse', icon: '🛡️', name: 'Bronsealder', text: 'Alle starter med bronsevåpen.', playerTier: 1, aiTier: 1 },
  { id: 'kasse', icon: '💰', name: 'Krigskasse', text: 'Du starter med en ekstra stor hær i hovedstaden.', playerTroops: 30 },
  { id: 'lynkrig', icon: '⚡', name: 'Lynkrig', text: 'Svakere fiender, men du må vinne innen 12 minutter.', timeLimit: 720, ai: { aiIncome: 0.6 } },
  { id: 'sterke', icon: '🔥', name: 'Sterke fiender', text: 'Fiendene har mer inntekt enn vanlig.', ai: { aiIncome: 0.95 } },
];
const DAILY_SHAPES = [null, null, 'ring', 'isthmus', 'ridge'];
const SHAPE_NAMES = { ring: 'Innhav', isthmus: 'Landbro', ridge: 'Fjellkjede' };
// Lokal dato som «2026-12-14»
export function dateKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function dailyInfo(key) {
  let h = 2166136261;
  for (const c of key) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  h >>>= 0;
  const shape = DAILY_SHAPES[h % DAILY_SHAPES.length];
  const twist = TWISTS[(h >>> 8) % TWISTS.length];
  return { key, seed: h % 1e8, shape, shapeName: shape ? SHAPE_NAMES[shape] : 'Kontinent', twist };
}
export function dailySetup(key) {
  const d = dailyInfo(key), t = d.twist;
  return { ...levelDims(180), seed: d.seed, difficulty: 'normal', shape: d.shape, daily: key,
    playerTier: t.playerTier || 0, aiTier: t.aiTier || 0, playerTroops: t.playerTroops || null,
    timeLimit: t.timeLimit || 0, ai: t.ai || null };
}
