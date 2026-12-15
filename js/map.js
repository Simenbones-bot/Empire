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

// ---------- Kartformer ----------
// Hver form gir en maske (høyere = mer land) for et punkt (nx, ny) i [-0.5, 0.5], der ny = -0.5 er toppen.
// starts = foretrukne startpunkter for spilleren og fiendene, i samme koordinater.
const blob = (nx, ny, cx, cy, rx, ry) => 1 - Math.hypot((nx - cx) / rx, (ny - cy) / ry);
export const SHAPES = {
  // Øyriket over sundet: fastland nederst, en stor øy øverst, et smalt sund imellom
  strait: {
    mask: (nx, ny) => Math.max(blob(nx, ny, 0, 0.24, 0.62, 0.3), blob(nx, ny, 0.02, -0.33, 0.5, 0.2)),
    water: (nx, ny) => ny > -0.2 && ny < -0.03,
    starts: [[-0.15, 0.4], [0.05, -0.36], [0.3, 0.08], [-0.3, 0.05]],
  },
  // Øygruppe: fire øyer med smale sund imellom
  islands: {
    mask: (nx, ny) => Math.max(blob(nx, ny, -0.24, 0.25, 0.3, 0.27), blob(nx, ny, 0.25, 0.25, 0.3, 0.27),
      blob(nx, ny, -0.24, -0.25, 0.3, 0.27), blob(nx, ny, 0.25, -0.25, 0.3, 0.27)),
    water: (nx, ny) => Math.abs(nx) < 0.06 || Math.abs(ny) < 0.05,
    starts: [[-0.25, 0.3], [0.26, -0.3], [0.26, 0.3], [-0.25, -0.3]],
  },
  // Landbro: to landmasser bundet sammen av et smalt eid i midten
  isthmus: {
    mask: (nx, ny) => Math.max(blob(nx, ny, 0, -0.27, 0.62, 0.25), blob(nx, ny, 0, 0.27, 0.62, 0.25),
      Math.abs(nx - 0.03) < 0.09 && Math.abs(ny) < 0.12 ? 0.6 : -1),
    water: (nx, ny) => Math.abs(ny) < 0.05 && Math.abs(nx - 0.03) > 0.09,
    starts: [[0, 0.4], [0, -0.4], [-0.3, -0.2], [0.3, 0.2]],
  },
  // Innhav: land i en ring rundt et hav, med snarveier over vannet
  ring: {
    mask: (nx, ny) => 1 - Math.abs(Math.hypot(nx / 0.5, ny / 0.5) - 0.66) / 0.24,
    water: (nx, ny) => Math.hypot(nx / 0.5, ny / 0.5) < 0.38,
    starts: [[0, 0.42], [0, -0.42], [-0.36, 0], [0.36, 0]],
  },
  // Fjellkjeden: et kontinent delt av fjell på tvers, med to pass
  ridge: {
    mask: (nx, ny) => blob(nx, ny, 0, 0, 0.62, 0.56),
    water: () => false,
    ridge: (nx, ny) => Math.abs(ny) < 0.07 && Math.abs(Math.abs(nx) - 0.22) > 0.07,
    starts: [[0, 0.4], [0, -0.4], [-0.3, -0.25], [0.3, 0.25]],
  },
};

// opts: { land, shape } (eller bare et tall for landandel, som før)
export function generateMap(cols, rows, seed, factionCount, opts = null) {
  if (typeof opts === 'number' || opts == null) opts = { land: opts };
  const landFraction = opts.land ?? CONFIG.landFraction;
  const shape = opts.shape ? SHAPES[opts.shape] : null;
  for (let attempt = 0; attempt < 60; attempt++) {
    const m = tryGenerate(cols, rows, seed + attempt * 7919, factionCount, landFraction, shape);
    if (m) return m;
  }
  throw new Error('Klarte ikke å lage kart');
}

function tryGenerate(cols, rows, seed, factionCount, landFraction, shape) {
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
      const noise = n1(col, row) * 0.7 + n2(col, row) * 0.3;
      let h = noise - falloff * 0.75;
      let elev = h;
      if (shape) {
        // Formen bestemmer hvor landet ligger; støyen gir kystene liv. Terrenget følger bare støyen.
        h = shape.mask(nx, ny) + (noise - 0.5) * 0.55;
        if (shape.water(nx, ny)) h = -9;
        if (col === 0 || row === 0 || col === cols - 1 || row === rows - 1) h -= 0.4;
        elev = noise + (shape.ridge && shape.ridge(nx, ny) ? 2 : 0);
      }
      const t = { id: tiles.length, col, row, q, r, h, elev, nx, ny, land: false, terrain: 'plains',
        owner: -1, troops: 0, capital: false, base: null, prov: -1, neighbors: [], landNeighbors: [], coastal: false };
      tiles.push(t);
      byKey.set(q + ',' + r, t);
    }
  }
  // Velg terskel slik at ønsket andel blir land
  const sorted = tiles.map(t => t.h).sort((a, b) => b - a);
  const thr = shape ? 0 : sorted[Math.floor(tiles.length * landFraction)];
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
    if (!t.land && t.h > -9 && t.neighbors.every(id => id >= 0 && tiles[id].land)) t.land = true;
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
  if (shape) {
    // Bitte små skjær uten plass til en provins blir hav
    for (const c of comps) if (c.length < 4) for (const id of c) tiles[id].land = false;
    for (const t of tiles) {
      t.landNeighbors = t.neighbors.filter(id => id >= 0 && tiles[id].land);
      t.coastal = t.land && t.neighbors.some(id => id < 0 || !tiles[id].land);
    }
  }
  const landCount = tiles.filter(t => t.land).length;
  const main = comps[0];
  if (!shape && (!main || main.length < landCount * 0.6 || main.length < factionCount * 8)) return null;
  if (shape && landCount < factionCount * 12) return null;

  // Terreng: de høyeste områdene blir fjell og høyland, skog i egne belter, resten slette.
  const n3 = valueNoise(rng, cols, rows, 2.4);
  const land = tiles.filter(t => t.land);
  const byH = land.map(t => t.elev).sort((a, b) => b - a);
  const mThr = byH[Math.floor(land.length * 0.1)], hThr = byH[Math.floor(land.length * 0.24)];
  for (const t of land) {
    const f = n3(t.col, t.row);
    t.terrain = t.elev > mThr ? 'mountain' : t.elev > hThr ? 'hills' : f > 0.58 ? 'forest' : 'plains';
    if (shape && shape.ridge) {
      // Fjellkjeden er alltid fjell; passene er åpne sletter
      if (shape.ridge(t.nx, t.ny)) t.terrain = 'mountain';
      else if (Math.abs(t.ny) < 0.07) t.terrain = 'plains';
    }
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
  if (shape) {
    // Formene har faste startområder: nærmeste landrute til hvert foretrukne punkt
    for (let f = 0; f < factionCount; f++) {
      const [sx, sy] = shape.starts[f];
      let best = -1, bd = Infinity;
      for (const t of land) {
        if (starts.some(id => hexDistance(tiles[id], t) < 5)) continue;
        const d = (t.nx - sx) ** 2 + (t.ny - sy) ** 2 + (t.coastal ? 0.002 : 0);
        if (d < bd) { bd = d; best = t.id; }
      }
      if (best < 0) return null;
      starts.push(best);
    }
  } else {
  starts.push(main[Math.floor(rng() * main.length)]);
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
    if (bestScore < 5) return null;
    starts.push(best);
    dists.push(bfs(best));
  }
  }
  for (const id of starts) if (tiles[id].terrain === 'mountain') tiles[id].terrain = 'hills';

  // Baser: hovedstedene først, så flere baser spredt utover med minst baseSpacing ruters avstand.
  // Høyland og fjell foretrekkes litt, så det blir borger på naturlige festningspunkter.
  const baseDist = new Array(tiles.length).fill(Infinity);
  const bases = [];
  const addBase = (id) => {
    bases.push(id);
    const d = bfs(id);
    for (const [k, v] of d) baseDist[k] = Math.min(baseDist[k], v);
  };
  starts.forEach(addBase);
  const cand = land.map(t => ({ id: t.id, score: rng() + (t.terrain === 'mountain' ? 0.35 : t.terrain === 'hills' ? 0.25 : 0) }))
    .sort((a, b) => b.score - a.score);
  for (const c of cand) if (baseDist[c.id] >= CONFIG.baseSpacing) addBase(c.id);

  // Provinser: hver landrute hører til nærmeste base (over land)
  const q = [];
  for (const t of tiles) t.prov = -1;
  for (const id of bases) { tiles[id].prov = id; q.push(id); }
  for (let i = 0; i < q.length; i++) {
    const cur = tiles[q[i]];
    for (const nb of cur.landNeighbors) if (tiles[nb].prov < 0) { tiles[nb].prov = cur.prov; q.push(nb); }
  }
  const provTiles = new Map(bases.map(id => [id, []]));
  for (const t of land) provTiles.get(t.prov).push(t.id);

  // Basetype og navn
  const names = makeNames(rng);
  for (const id of bases) {
    const t = tiles[id];
    const high = t.terrain === 'mountain' || t.terrain === 'hills';
    t.base = { type: high ? 'fort' : 'town', name: names(high) };
  }

  // Veier mellom naboprovinser (over land) og sjøruter (over inntil seaMaxWater vannruter)
  const edges = new Map();     // "a>b" -> { from, to, tiles, sea: [per steg] }
  const adj = new Map(bases.map(id => [id, []]));
  const link = (a, b, sea) => {
    if (edges.has(a + '>' + b)) return;
    const path = tilePath(tiles, a, b, sea);
    if (!path) return;
    edges.set(a + '>' + b, { from: a, to: b, tiles: path.tiles, sea: path.sea, seaLink: sea });
    edges.set(b + '>' + a, { from: b, to: a, tiles: [...path.tiles].reverse(), sea: [...path.sea].reverse(), seaLink: sea });
    adj.get(a).push({ to: b, sea }); adj.get(b).push({ to: a, sea });
  };
  for (const t of land) {
    for (const nb of t.landNeighbors) if (tiles[nb].prov !== t.prov) link(t.prov, tiles[nb].prov, false);
  }
  for (const t of land) {
    if (!t.coastal) continue;
    let frontier = t.neighbors.filter(id => id >= 0 && !tiles[id].land);
    const seen = new Set(frontier);
    for (let depth = 1; depth <= CONFIG.seaMaxWater && frontier.length; depth++) {
      const next = [];
      for (const w of frontier) {
        for (const nb of tiles[w].neighbors) {
          if (nb < 0 || seen.has(nb)) continue;
          seen.add(nb);
          const nt = tiles[nb];
          if (nt.land) {
            if (nt.prov !== t.prov && !adj.get(t.prov).some(e => e.to === nt.prov)) link(t.prov, nt.prov, true);
          } else next.push(nb);
        }
      }
      frontier = next;
    }
  }

  // Nøytrale garnisoner (kun i baser; resten av provinsen har ingen tropper)
  for (const id of bases) {
    const t = tiles[id];
    const [lo, hi] = t.base.type === 'fort' ? CONFIG.neutralFort : CONFIG.neutralTown;
    t.troops = lo + Math.floor(rng() * (hi - lo + 1));
  }
  // Ingen hovedstad i en blindvei: minst to naboer over land
  if (starts.some(id => adj.get(id).filter(e => !e.sea).length < 2)) return null;
  // Alle baser må kunne nås (over land eller sjø), ellers kan nivået ikke vinnes
  {
    const seen = new Set([bases[0]]), queue = [bases[0]];
    for (let i = 0; i < queue.length; i++) for (const e of adj.get(queue[i])) if (!seen.has(e.to)) { seen.add(e.to); queue.push(e.to); }
    if (seen.size < bases.length) return null;
  }

  // En god start: hver hovedstad skal ha minst to byer (ikke borger) blant nabobasene, så det
  // første angrepet er lett å vinne.
  for (const id of starts) {
    const nbs = adj.get(id).filter(e => !e.sea).map(e => tiles[e.to]).filter(t => !starts.includes(t.id));
    let towns = nbs.filter(t => t.base.type === 'town').length;
    for (const t of nbs.sort((a, b) => a.troops - b.troops)) {
      if (towns >= 2) break;
      if (t.base.type === 'fort') { t.base.type = 'town'; t.troops = CONFIG.neutralTown[0]; towns++; }
    }
  }
  starts.forEach((id, f) => {
    const t = tiles[id];
    t.base.type = 'town';
    t.capital = true; t.troops = CONFIG.startTroops;
    for (const pid of provTiles.get(id)) tiles[pid].owner = f;
  });

  return { cols, rows, tiles, starts, landCount, bases, provTiles, edges, adj };
}

// Korteste rutesti mellom to baser, gjennom de to provinsene (og vann for sjøruter).
function tilePath(tiles, a, b, sea) {
  const pa = tiles[a].prov, pb = tiles[b].prov;
  const ok = t => t.land ? (t.prov === pa || t.prov === pb) : sea;
  const dist = new Map([[a, 0]]), prev = new Map(), open = [a], done = new Set();
  while (open.length) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (dist.get(open[i]) < dist.get(open[bi])) bi = i;
    const cur = open.splice(bi, 1)[0];
    if (done.has(cur)) continue;
    done.add(cur);
    if (cur === b) break;
    for (const nb of tiles[cur].neighbors) {
      if (nb < 0 || done.has(nb) || !ok(tiles[nb])) continue;
      // Hold sjøreisen kort: vann koster mer enn land
      const w = tiles[nb].land ? 1 : 2.5;
      const nd = dist.get(cur) + w;
      if (!dist.has(nb) || nd < dist.get(nb)) { dist.set(nb, nd); prev.set(nb, cur); open.push(nb); }
    }
  }
  if (!prev.has(b)) return null;
  const path = [b];
  while (path[0] !== a) path.unshift(prev.get(path[0]));
  const seaSteps = path.slice(1).map((id, i) => !tiles[id].land || !tiles[path[i]].land);
  if (sea && seaSteps.filter(Boolean).length > CONFIG.seaMaxWater + 1) return null;
  if (!sea && seaSteps.some(Boolean)) return null;
  return { tiles: path, sea: seaSteps };
}

// Originale stedsnavn satt sammen av norske ledd
function makeNames(rng) {
  const pre = ['Stein', 'Ulv', 'Ravn', 'Eike', 'Fjell', 'Sol', 'Myr', 'Bjørke', 'Hav', 'Vind', 'Jern', 'Gull',
    'Kald', 'Grå', 'Lyng', 'Ørne', 'Bjørn', 'Elg', 'Rime', 'Torden', 'Sølv', 'Hvit', 'Svart', 'Furu'];
  const town = ['vik', 'heim', 'stad', 'dal', 'nes', 'vang', 'by', 'haug', 'li', 'sund', 'mo', 'åsen'];
  const fort = ['borg', 'skans', 'vakt', 'tind', 'berg', 'festning'];
  const used = new Set();
  return (isFort) => {
    for (let k = 0; k < 30; k++) {
      const p = pre[Math.floor(rng() * pre.length)];
      const list = isFort ? fort : town;
      const n = p + list[Math.floor(rng() * list.length)];
      if (!used.has(n)) { used.add(n); return n; }
    }
    return 'Utpost';
  };
}
