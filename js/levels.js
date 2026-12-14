// Felttoget: en stige av nivåer som lærer spillet bort litt etter litt.
// Hvert nivå har faste fiender (personas), vanskelighetsgrad og et fast kartfrø, så samme nivå
// kan spilles igjen for flere stjerner. par = sekunder for tre stjerner.
// ai: justeringer av vanskelighetsgraden, aiTier: fiendenes start-teknologi,
// tiles: omtrent antall ruter, land: andel land (lavere = flere øyer og mer sjø).
export const LEVELS = [
  { name: 'Første skritt',   icon: '🌱', enemies: ['scholar'], diff: 'easy', tiles: 150, par: 150, seed: 26,
    ai: { aiIncome: 0.55, playerGrace: 240 },
    goal: 'Én fredelig nabo. Ta de grå basene, og ta så hovedstaden deres ★.' },
  { name: 'Skogens vokter',  icon: '🌲', enemies: ['guardian'], diff: 'easy', tiles: 150, par: 220, seed: 1169,
    goal: 'Skogsfolket forsvarer seg godt. Samle en stor hær før du angriper.' },
  { name: 'Ravnen våkner',   icon: '🗡️', enemies: ['warlord'], diff: 'normal', tiles: 150, par: 170, seed: 2208,
    goal: 'Ravnriket angriper tidlig. Hold hovedstaden og slå tilbake.' },
  { name: 'To naboer',       icon: '⚖️', enemies: ['scholar', 'guardian'], diff: 'easy', tiles: 170, par: 220, seed: 3182,
    goal: 'To riker. La dem gjerne slåss mens du vokser.' },
  { name: 'Kappløpet',       icon: '🔬', enemies: ['scholar', 'warlord'], diff: 'normal', tiles: 170, par: 210, seed: 4169, aiTier: 1,
    goal: 'Fiendene har allerede Bronse. Forsk for å ta dem igjen: det går fortere når andre har funnet det før deg.' },
  { name: 'Hele kontinentet', icon: '🗺️', enemies: ['warlord', 'scholar', 'guardian'], diff: 'easy', tiles: 180, par: 240, seed: 5013,
    goal: 'Tre fiender. Ta en hovedstad, så blir hele riket ditt.' },
  { name: 'Øyriket',         icon: '⛵', enemies: ['scholar', 'guardian'], diff: 'normal', tiles: 180, par: 360, seed: 6013, land: 0.5, ai: { aiIncome: 0.7 },
    goal: 'Mye hav. Over vann trengs ⛵ Jern og skip, og overfarten koster dyrt.' },
  { name: 'Grensekrig',      icon: '🛡️', enemies: ['warlord', 'guardian'], diff: 'normal', tiles: 170, par: 240, seed: 7117,
    goal: 'To sterke naboer. Borger i fjellet holdes med få soldater.' },
  { name: 'Tre konger',      icon: '👑', enemies: ['warlord', 'scholar', 'guardian'], diff: 'normal', tiles: 190, par: 480, seed: 8117,
    goal: 'Tre jevnbyrdige riker. Lederen blir alles mål.' },
  { name: 'Stormakt',        icon: '🏭', enemies: ['warlord', 'scholar', 'guardian'], diff: 'normal', tiles: 190, par: 540, seed: 9208, aiTier: 1,
    goal: 'Fiendene har et forsprang i teknologi. Finn balansen mellom hær og forskning.' },
  { name: 'Jernvinter',      icon: '❄️', enemies: ['warlord', 'scholar', 'guardian'], diff: 'hard', tiles: 190, par: 480, seed: 10208,
    goal: 'Vanskelig: fiendene er rikere og angriper tidlig.' },
  { name: 'Keiserens prøve', icon: '🏛️', enemies: ['warlord', 'scholar', 'guardian'], diff: 'hard', tiles: 200, par: 600, seed: 11026, aiTier: 1,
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
    land: L.land || null, ai: L.ai || null, level: i };
}
