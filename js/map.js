// Generering av sekskantkart (pointy-top, odd-r offset, aksial internt).
import { CONFIG } from './config.js';

export function makeRng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

// Aksiale nabo-retninger i samme rekkefølge som sekskantens kanter (0 = øst, med klokka).
export const DIRS = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];

export function hexDistance(a, b) {
  const dq = a.q - b.q, dr = a.r - b.r;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}

function valueNoise(rng, cols, rows, scale) {
  const gw = Math.ceil(cols / scale) + 2, gh = Math.ceil(rows / scale) + 2;
  const g = Array.from({ length: gw * gh }, () => rng());
  const smooth = t => t * t * (3 - 2 * t);
  return (x, y) => {
    const fx = x / scale, fy = y / scale;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = smooth(fx - x0), ty = smooth(fy - y0);
    const v = (i, j) => g[(j) * gw + (i)];
    const a = v(x0, y0) * (1 - tx) + v(x0 + 1, y0) * tx;
    const b = v(x0, y0 + 1) * (1 - tx) + v(x0 + 1, y0 + 1) * tx;
    return a * (1 - ty) + b * ty;
  };
}

export function generateMap(cols, rows, seed, factionCount) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const m = tryGenerate(cols, rows, seed + attempt * 7919, factionCount);
    if (m) return m;
  }
  throw new Error('Klarte ikke å lage kart');
}

function tryGenerate(cols, rows, seed, factionCount) {
  const rng = makeRng(seed);
  const n1 = valueNoise(rng, cols, rows, 3.2);
  const n2 = valueNoise(rng, cols, rows, 1.6);
  const tiles = [];
  const byKey = new Map();
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const q = col - (row - (row & 1)) / 2;
      const r = row;
      const nx = (col + 0.5) / cols - 0.5, ny = (row + 0.5) / rows - 0.5;
      const falloff = Math.sqrt(nx * nx * 2.2 + ny * ny * 2.2);
      const h = n1(col, row) * 0.7 + n2(col, row) * 0.3 - falloff * 0.75;
      const t = { id: tiles.length, col, row, q, r, h, land: false, terrain: 'plains',
        owner: -1, troops: 0, capital: false, neighbors: [], landNeighbors: [], seaLinks: [], coastal: false };
      tiles.push(t);
      byKey.set(q + ',' + r, t);
    }
  }
  // Velg terskel slik at ønsket andel blir land
  const sorted = tiles.map(t => t.h).sort((a, b) => b - a);
  const thr = sorted[Math.floor(tiles.length * CONFIG.landFraction)];
  for (const t of tiles) t.land = t.h > thr;

  // Naboer (indeks = kant-retning)
  for (const t of tiles) {
    t.neighbors = DIRS.map(([dq, dr]) => {
      const nb = byKey.get((t.q + dq) + ',' + (t.r + dr));
      return nb ? nb.id : -1;
    });
  }
  // Fjern innsjøer på én rute (gjør dem til land) for et ryddigere kart
  for (const t of tiles) {
    if (!t.land && t.neighbors.every(id => id >= 0 && tiles[id].land)) t.land = true;
  }
  for (const t of tiles) {
    t.landNeighbors = t.neighbors.filter(id => id >= 0 && tiles[id].land);
    t.coastal = t.land && t.neighbors.some(id => id < 0 || !tiles[id].land);
  }

  // Største sammenhengende landmasse
  const comp = new Array(tiles.length).fill(-1);
  const comps = [];
  for (const t of tiles) {
    if (!t.land || comp[t.id] >= 0) continue;
    const list = [t.id]; comp[t.id] = comps.length;
    for (let i = 0; i < list.length; i++) {
      for (const nb of tiles[list[i]].landNeighbors) {
        if (comp[nb] < 0) { comp[nb] = comps.length; list.push(nb); }
      }
    }
    comps.push(list);
  }
  comps.sort((a, b) => b.length - a.length);
  const landCount = tiles.filter(t => t.land).length;
  const main = comps[0];
  if (!main || main.length < landCount * 0.6 || main.length < factionCount * 8) return null;

  // Sjøforbindelser: kystruter som når andre kystruter over maks N vannruter
  for (const t of tiles) {
    if (!t.coastal) continue;
    const seen = new Map();
    let frontier = t.neighbors.filter(id => id >= 0 && !tiles[id].land);
    frontier.forEach(id => seen.set(id, 1));
    const targets = new Set();
    for (let depth = 1; depth <= CONFIG.seaMaxWater && frontier.length; depth++) {
      const next = [];
      for (const w of frontier) {
        for (const nb of tiles[w].neighbors) {
          if (nb < 0) continue;
          const nt = tiles[nb];
          if (nt.land) {
            if (nb !== t.id && !t.landNeighbors.includes(nb)) targets.add(nb);
          } else if (!seen.has(nb)) { seen.set(nb, depth + 1); next.push(nb); }
        }
      }
      frontier = next;
    }
    t.seaLinks = [...targets];
  }

  // Terreng
  for (const t of tiles) {
    if (!t.land) continue;
    const x = rng();
    t.terrain = x < 0.1 ? 'city' : x < 0.26 ? 'hills' : x < 0.48 ? 'forest' : 'plains';
  }

  // Startposisjoner: lengst mulig fra hverandre på hovedkontinentet (BFS-avstand)
  const bfs = (start) => {
    const d = new Map([[start, 0]]); const q = [start];
    for (let i = 0; i < q.length; i++) {
      for (const nb of tiles[q[i]].landNeighbors) if (!d.has(nb)) { d.set(nb, d.get(q[i]) + 1); q.push(nb); }
    }
    return d;
  };
  const starts = [];
  // Spilleren starter et tilfeldig sted, de andre så langt unna som mulig
  starts.push(main[Math.floor(rng() * main.length)]);
  // Flytt spilleren mot en ytterkant: ta den som er lengst unna tilfeldig start
  const d0 = bfs(starts[0]);
  starts[0] = main.reduce((best, id) => (d0.get(id) > d0.get(best) ? id : best), main[0]);
  const dists = [bfs(starts[0])];
  while (starts.length < factionCount) {
    let best = -1, bestScore = -1;
    for (const id of main) {
      const minD = Math.min(...dists.map(d => d.get(id) ?? 0));
      const score = minD + rng() * 0.5;
      if (score > bestScore) { bestScore = score; best = id; }
    }
    if (bestScore < 3) return null;
    starts.push(best);
    dists.push(bfs(best));
  }

  // Nøytrale tropper
  for (const t of tiles) {
    if (!t.land) continue;
    const [lo, hi] = CONFIG.neutralTroops;
    t.troops = t.terrain === 'city' ? CONFIG.neutralCityTroops : lo + Math.floor(rng() * (hi - lo + 1));
  }
  starts.forEach((id, f) => {
    const t = tiles[id];
    t.owner = f; t.capital = true; t.terrain = 'city'; t.troops = CONFIG.startTroops;
  });

  return { cols, rows, tiles, starts, landCount };
}
