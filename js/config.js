// Spillkonstanter. Juster her for å balansere spillet.
// upkeep = hvor mye dyrere hver soldat er å lønne på dette nivået (bedre utstyr koster mer å holde)

export const TIERS = [
  { name: 'Pil og bue',   icon: '🏹', power: 1.0, upkeep: 1.0, cost: 0,    note: 'Enkle stammekrigere.' },
  { name: 'Bronse',       icon: '🛡️', power: 1.45, upkeep: 1.25, cost: 350, note: 'Skjold og spyd: +45 % styrke.' },
  { name: 'Jern og skip', icon: '⛵', power: 2.0, upkeep: 1.55, cost: 980,  note: 'Låser opp angrep over vann.' },
  { name: 'Krutt',        icon: '💥', power: 2.8, upkeep: 1.9, cost: 2200, note: 'Kanoner river murer: borger og fjell beskytter mindre.' },
  { name: 'Industri',     icon: '🏭', power: 3.9, upkeep: 2.3, cost: 4400, note: 'Tungt artilleri: murene betyr enda mindre.' },
  { name: 'Moderne',      icon: '✈️', power: 5.5, upkeep: 2.8, cost: 8000, note: 'Stridsvogner og fly knuser festninger.' },
];

// Terreng: rike sletter er lette å erobre, fjell gir lite, men er nesten umulige å ta.
// income = inntekt per rute, defense = forsvarsfaktor for en base her, speed = marsjfart.
export const TERRAIN = {
  plains:   { name: 'Slette', icon: '🌾', income: 1.0,  defense: 1.0, speed: 1.0,  color: '#cdbf8e' },
  forest:   { name: 'Skog',   icon: '🌲', income: 0.6,  defense: 1.3, speed: 0.75, color: '#9fae78' },
  hills:    { name: 'Høyland', icon: '⛰️', income: 0.4, defense: 1.6, speed: 0.65, color: '#b5a48a' },
  mountain: { name: 'Fjell',  icon: '🏔️', income: 0.15, defense: 2.1, speed: 0.45, color: '#a89a80' },
};

// Baser er de strategiske knutepunktene. Hver base styrer en provins rundt seg.
export const BASES = {
  town: { name: 'By',   icon: '🏘️', income: 2.0, defense: 1.15, supply: 22 },
  fort: { name: 'Borg', icon: '🏯', income: 0.6, defense: 1.6,  supply: 14 },
};

export const CONFIG = {
  targetTiles: 180,          // omtrent antall ruter på kartet
  baseSpacing: 3,            // minste avstand (i ruter) mellom to baser
  landFraction: 0.66,
  baseIncome: 3,             // grunninntekt for hvert rike
  troopsPerIncome: 0.4,      // soldater per inntektspoeng som er igjen i militærbudsjettet etter lønn
  // Økonomien: inntekten deles av glidebryteren. Militærbudsjettet betaler lønn til hele hæren først,
  // og bare det som blir igjen gir nye soldater. Forskningsbudsjettet går rett til forskning.
  upkeep: 0.06,              // lønn: hver soldat koster så mye per sekund (ganget med nivåets upkeep)
  desertRate: 0.035,         // når lønna ikke strekker til, forlater så stor del av de ubetalte soldatene hæren per sekund
  defenderBonus: 1.5,        // forsvareren er alltid sterkere (angriper taper mer)
  capitalBonus: 1.3,         // ekstra forsvar i hovedstaden
  capitalIncome: 2,          // ekstra inntekt fra hovedstaden
  capitalGuard: 10,          // så mange blir alltid igjen i hovedstaden når du sender tropper
  rallyEvery: 6,             // sekunder mellom hver gang nye styrker sendes til samlingspunktet
  rallyMin: 12,              // minst så mange nye soldater før de marsjerer
  rallyKeep: 10,             // så mange blir alltid igjen i hovedstaden ...
  rallyKeepShare: 0.15,      // ... eller denne andelen av hele hæren, om det er flere
  capitalCap: 150,           // maks soldater som venter i hovedstaden
  baseSupply: 30,            // forsyning: hvor mange soldater riket kan holde ...
  capitalSupply: 30,         // ... pluss hver base (se BASES) og ekstra for hovedstaden
  siegeTime: 7,              // hvor lenge en jevn beleiring varer (sekunder, omtrent)
  besiegedSupply: 0.4,       // andel av nye soldater som kommer inn i en beleiret hovedstad
  siegeMinRate: 1.5,         // minste kamptempo (styrke per sekund)
  seaTier: 2,                // teknologinivå som låser opp sjøangrep
  seaSurvival: [0, 0, 0.45, 0.5, 0.6, 0.7], // andel som overlever overfarten
  seaLandingFactor: 0.6,     // angrep rett fra skip er svakere
  seaMaxWater: 3,            // maks antall vannruter man kan krysse
  mergeGap: 0.6,             // hærer nærmere enn dette på samme strekning slås sammen
  aiMinArmy: 6,              // AI sender aldri hærer mindre enn dette
  aiReinforceMin: 20,        // AI flytter bare tropper bakfra når ruta har minst så mange
  aiReinforceEvery: 3,       // AI forsterker fronten bare hver 3. tenkerunde
  aiMaxLegs: 4,              // AI angriper ikke mål mer enn så mange baser unna
  landSpeed: 0.55,           // ruter per sekund på slette (skog, høyland og fjell er tregere)
  seaSpeed: 0.35,            // ruter per sekund til sjøs
  startTroops: 20,
  neutralTown: [5, 9],       // nøytrale byer: mange forsvarere, men lav forsvarsfaktor
  neutralFort: [3, 6],       // nøytrale borger: få forsvarere, men sterke murer
  surrenderShare: 0.65,      // eier du 65 % av landet, overgir fiendene seg
  siegeBreakTier: 2,         // fra nivået etter dette river kanoner murene ...
  siegeBreakPerTier: 0.22,   // ... og fjerner så stor andel av mur- og terrengbonusen per nivå
  surrenderKeep: 0.5,
  aiCollapseFree: true,      // fiende tar fiendes hovedstad: provinsene blir frie (ikke fiendens)        // andel av garnisonene som blir igjen når et rike underkaster seg
  aiMaxAttacks: 2,           // så mange angrep en AI kan starte per tenkerunde
  diffusionMaxGap: 2,        // ligger du mer enn 2 nivåer bak lederen, får du ingen spredning
  diffusionBase: 0.12,       // rabatt når ett annet rike kjenner neste nivå ...
  diffusionPerExtra: 0.06,   // ... og litt mer for hvert ekstra rike som kjenner det
  diffusionMax: 0.24,
};

// Handel og gull: byer som er koblet med vei handler og gir gull 🪙. Gull brukes på marked og leiesoldater.
export const TRADE = {
  value: 0.55,              // gull per sekund fra en handelsrute mellom to byer
  capitalMarket: 1,         // hovedstaden teller som et marked på nivå 1
  marketTrade: 0.5,         // hver markedsnivå i en ende gir +50 % på ruta
  marketIncome: 0.2,        // hvert markedsnivå gir +20 % inntekt i provinsen
  marketCost: [60, 150],    // pris for marked nivå 1 og 2
  tax: 0.4,                 // hovedstaden gir litt gull av seg selv (skatt)
  foreign: 1.6,             // handel med et annet rike gir mer (til begge)
  caravanSpeed: 0.7,        // ruter per sekund for karavanene (bare til tegning)
  plunderLoad: 6,           // en fiendtlig hær som går over ruta, stjeler så mange sekunders handel
  plunderShare: 0.25,       // tar du en by, plyndrer du så stor del av eierens gull
  mercMen: 10,              // leiesoldater kommer i flokker på 10 ...
  mercCost: 25,             // ... og koster så mye (mer for hvert teknologinivå)
  mercPerTier: 0.3,
  treatyMinTime: 90,        // en avtale varer minst så lenge før AI vurderer å bryte den
  treatyCooldown: 45,       // så lenge før du kan spørre samme rike igjen
  grudge: 150,              // bryter du en avtale (eller angriper), vil de ikke handle på en stund
  // AI godtar en avtale når deres styrke er under så mange ganger din, og bryter den over ...
  accept: { scholar: 2.4, guardian: 1.5, warlord: 0.9 },
  betray: { scholar: 3.2, guardian: 2.4, warlord: 1.5 },
};

export const DIFFICULTY = {
  // grace = sekunder før AI-ene angriper hovedsteder, playerGrace = før de angriper deg i det hele tatt,
  // margin = hvor stor overmakt de vil ha, playerBias = hvor gjerne de velger deg som mål
  easy:   { label: 'Lett',      aiIncome: 0.6,  think: 1.8, grace: 360, margin: 1.35, playerGrace: 180, playerBias: -2 },
  normal: { label: 'Normal',    aiIncome: 0.75, think: 1.2, grace: 210, margin: 1.2,  playerGrace: 120, playerBias: -1 },
  hard:   { label: 'Vanskelig', aiIncome: 1.1,  think: 0.8, grace: 120, margin: 0.95, playerGrace: 0,   playerBias: 1 },
};

export const FACTIONS = [
  { name: 'Ditt rike',   color: '#3b82f6', dark: '#1e40af' },
  { name: 'Ravnriket',   color: '#e0463a', dark: '#8f1d16', persona: 'warlord' },
  { name: 'Solkysten',   color: '#f0a020', dark: '#94600a', persona: 'scholar' },
  { name: 'Skogsfolket', color: '#2fa35a', dark: '#166534', persona: 'guardian' },
];

// AI-personligheter: hvert rike spiller på sin egen måte
export const PERSONAS = {
  warlord:  { label: 'Krigersk',  icon: '🗡️', military: 0.68, margin: 1.15, reach: 5, keep: 0.1 },
  scholar:  { label: 'Lærd',      icon: '📜', military: 0.42, margin: 1.45, reach: 3, keep: 0.15 },
  guardian: { label: 'Forsiktig', icon: '🐢', military: 0.55, margin: 1.6,  reach: 3, keep: 0.25 },
};

export const NEUTRAL = { name: 'Frie stammer', color: '#a8a29e', dark: '#57534e' };
