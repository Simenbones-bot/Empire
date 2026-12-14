// Spillkonstanter. Juster her for å balansere spillet.

export const TIERS = [
  { name: 'Pil og bue',   icon: '🏹', power: 1.0, cost: 0,    note: 'Enkle stammekrigere.' },
  { name: 'Bronse',       icon: '🛡️', power: 1.45, cost: 140, note: 'Skjold og spyd: +45 % styrke.' },
  { name: 'Jern og skip', icon: '⛵', power: 2.0, cost: 380,  note: 'Låser opp angrep over vann.' },
  { name: 'Krutt',        icon: '💥', power: 2.8, cost: 850,  note: 'Musketter og kanoner.' },
  { name: 'Industri',     icon: '🏭', power: 3.9, cost: 1700, note: 'Rifler, jernbane og dampskip.' },
  { name: 'Moderne',      icon: '✈️', power: 5.5, cost: 3200, note: 'Stridsvogner og fly.' },
];

export const TERRAIN = {
  plains: { name: 'Slette', income: 1.0, defense: 1.0, color: '#cdbf8e' },
  forest: { name: 'Skog',   income: 0.9, defense: 1.25, color: '#9fae78' },
  hills:  { name: 'Høyland', income: 0.6, defense: 1.45, color: '#b5a48a' },
  city:   { name: 'By',     income: 3.0, defense: 1.3, color: '#d8c7a0' },
};

export const CONFIG = {
  targetTiles: 120,          // omtrent antall ruter på kartet
  landFraction: 0.6,
  baseIncome: 3,             // grunninntekt for hvert rike
  troopsPerIncome: 0.35,     // soldater per inntektspoeng brukt på militæret
  defenderBonus: 1.5,        // forsvareren er alltid sterkere (angriper taper mer)
  capitalBonus: 1.3,         // ekstra forsvar i hovedstaden
  capitalCap: 150,           // maks soldater som venter i hovedstaden
  siegeTime: 4,              // sekunder en jevn kamp om en rute varer
  siegeMinRate: 1.5,         // minste kamptempo (styrke per sekund)
  seaTier: 2,                // teknologinivå som låser opp sjøangrep
  seaSurvival: [0, 0, 0.45, 0.5, 0.6, 0.7], // andel som overlever overfarten
  seaLandingFactor: 0.6,     // angrep rett fra skip er svakere
  seaMaxWater: 3,
  mergeGap: 0.6,             // hærer nærmere enn dette på samme strekning slås sammen
  aiMinArmy: 6,              // AI sender aldri hærer mindre enn dette
  aiReinforceMin: 20,        // AI flytter bare tropper bakfra når ruta har minst så mange
  aiReinforceEvery: 3,       // AI forsterker fronten bare hver 3. tenkerunde            // maks antall vannruter man kan krysse
  landSpeed: 0.5,            // ruter per sekund (ca. 2 s per rute)
  seaSpeed: 0.3,             // sjøreiser tar dobbelt så lang tid per strekning
  startTroops: 20,
  neutralTroops: [3, 8],
  neutralCityTroops: 14,
  surrenderShare: 0.75,      // eier du 75 % av landet, overgir fiendene seg
  diffusionMaxGap: 2,        // ligger du mer enn 2 nivåer bak lederen, får du ingen spredning
};

export const DIFFICULTY = {
  easy:   { label: 'Lett',      aiIncome: 0.8, think: 1.8 },
  normal: { label: 'Normal',    aiIncome: 1.0, think: 1.2 },
  hard:   { label: 'Vanskelig', aiIncome: 1.25, think: 0.8 },
};

export const FACTIONS = [
  { name: 'Ditt rike',   color: '#3b82f6', dark: '#1e40af' },
  { name: 'Ravnriket',   color: '#e0463a', dark: '#8f1d16' },
  { name: 'Solkysten',   color: '#f0a020', dark: '#94600a' },
  { name: 'Skogsfolket', color: '#2fa35a', dark: '#166534' },
];

export const NEUTRAL = { name: 'Frie stammer', color: '#a8a29e', dark: '#57534e' };
