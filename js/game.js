// Spillogikk: økonomi, teknologi, hærer og kamp.
import { CONFIG, TIERS, TERRAIN, DIFFICULTY, FACTIONS } from './config.js';
import { generateMap } from './map.js';

export class Game {
  constructor({ cols, rows, seed, difficulty = 'normal', factionCount = 4 }) {
    this.map = generateMap(cols, rows, seed, factionCount);
    this.tiles = this.map.tiles;
    this.diff = DIFFICULTY[difficulty];
    this.difficulty = difficulty;
    this.time = 0;
    this.armies = [];
    this.events = [];          // meldinger til UI
    this.over = null;          // { win: bool, reason }
    this.factions = FACTIONS.slice(0, factionCount).map((f, i) => ({
      ...f, id: i, ai: i !== 0, alive: true,
      military: i === 0 ? 0.5 : 0.45 + Math.random() * 0.2, // andel til militær
      tier: 0, research: 0, income: 0, tiles: 0, troopTotal: 0,
      kills: 0, losses: 0, peakTiles: 1,
    }));
    this.recount();
  }

  get player() { return this.factions[0]; }

  emit(text, kind = 'info', faction = -1) {
    this.events.push({ text, kind, faction, time: this.time });
  }

  // ---------- Økonomi ----------
  recount() {
    for (const f of this.factions) { f.income = CONFIG.baseIncome; f.tiles = 0; f.troopTotal = 0; }
    for (const t of this.tiles) {
      if (!t.land || t.owner < 0) continue;
      const f = this.factions[t.owner];
      f.tiles++;
      f.income += TERRAIN[t.terrain].income;
      f.troopTotal += t.troops;
    }
    for (const a of this.armies) this.factions[a.owner].troopTotal += a.men;
    for (const f of this.factions) {
      if (f.ai) f.income *= this.diff.aiIncome;
      f.peakTiles = Math.max(f.peakTiles, f.tiles);
    }
  }

  isFrontier(t) {
    return t.landNeighbors.some(id => this.tiles[id].owner !== t.owner) ||
      (t.coastal && t.seaLinks.some(id => this.tiles[id].owner !== t.owner));
  }

  tileCap(t) { return t.terrain === 'city' ? CONFIG.cityCap : CONFIG.tileCap; }

  // ---------- Teknologi ----------
  maxTier() { return Math.max(...this.factions.filter(f => f.alive).map(f => f.tier)); }

  // Pris for neste nivå, med teknologispredning
  techCost(f) {
    const next = f.tier + 1;
    if (next >= TIERS.length) return Infinity;
    const base = TIERS[next].cost;
    return base * (1 - this.diffusion(f));
  }

  diffusion(f) {
    const next = f.tier + 1;
    if (next >= TIERS.length) return 0;
    const known = this.factions.filter(o => o !== f && o.alive && o.tier >= next).length;
    if (known === 0) return 0;
    if (this.maxTier() - f.tier > CONFIG.diffusionMaxGap) return 0; // for langt bak
    return Math.min(0.6, 0.3 + 0.15 * (known - 1));
  }

  power(owner) { return owner < 0 ? 1 : TIERS[this.factions[owner].tier].power; }

  // ---------- Hovedløkke ----------
  step(dt) {
    if (this.over) return;
    this.time += dt;
    this.recount();

    for (const f of this.factions) {
      if (!f.alive) continue;
      // Teknologi
      const rp = f.income * (1 - f.military) * dt;
      if (f.tier < TIERS.length - 1) {
        f.research += rp;
        const cost = this.techCost(f);
        if (f.research >= cost) {
          f.research -= cost;
          const wasFirst = this.factions.every(o => o === f || o.tier < f.tier + 1);
          f.tier++;
          const T = TIERS[f.tier];
          if (f.id === 0) this.emit(`${T.icon} Dere har oppdaget ${T.name}! ${T.note}`, 'tech', 0);
          else if (wasFirst) this.emit(`${T.icon} ${f.name} oppdaget ${T.name} først. Nå blir det billigere for andre å ta igjen.`, 'tech', f.id);
          else this.emit(`${T.icon} ${f.name} har nådd ${T.name}.`, 'tech', f.id);
        }
      }
      // Militær produksjon fordelt på rutene, mest til fronten
      let troops = f.income * f.military * CONFIG.troopsPerIncome * dt;
      const own = this.tiles.filter(t => t.owner === f.id && t.troops < this.tileCap(t));
      let wsum = 0;
      const ws = own.map(t => { const w = this.isFrontier(t) ? 3 : 1; wsum += w; return w; });
      if (wsum > 0) own.forEach((t, i) => { t.troops = Math.min(this.tileCap(t), t.troops + troops * ws[i] / wsum); });
    }

    this.moveArmies(dt);
    this.checkEnd();
  }

  // ---------- Bevegelse ----------
  // Dijkstra: mellomliggende ruter må være egne; siste rute kan være hva som helst.
  search(from, owner, to = -1) {
    const canSea = this.factions[owner].tier >= CONFIG.seaTier;
    const dist = new Map([[from, 0]]);
    const prev = new Map();
    const open = [from];
    const done = new Set();
    while (open.length) {
      let bi = 0;
      for (let i = 1; i < open.length; i++) if (dist.get(open[i]) < dist.get(open[bi])) bi = i;
      const cur = open.splice(bi, 1)[0];
      done.add(cur);
      if (cur === to) break;
      if (cur !== from && this.tiles[cur].owner !== owner) continue;
      const t = this.tiles[cur];
      const relax = (nb, w, sea) => {
        if (done.has(nb)) return;
        const nd = dist.get(cur) + w;
        if (!dist.has(nb) || nd < dist.get(nb)) {
          if (!dist.has(nb)) open.push(nb);
          dist.set(nb, nd); prev.set(nb, { id: cur, sea });
        }
      };
      for (const id of t.landNeighbors) relax(id, 1, false);
      if (canSea) for (const id of t.seaLinks) relax(id, 6, true);
    }
    return prev;
  }

  reachable(from, owner) { return new Set(this.search(from, owner).keys()); }

  findPath(from, to, owner) {
    if (from === to) return null;
    const prev = this.search(from, owner, to);
    if (!prev.has(to)) return null;
    const path = [to]; const sea = [];
    let c = to;
    while (c !== from) { const p = prev.get(c); sea.unshift(p.sea); path.unshift(p.id); c = p.id; }
    return { path, sea };
  }

  // Send tropper. share = andel av troppene (1 = alle unntatt 1)
  sendArmy(fromId, toId, owner, share = 1) {
    const src = this.tiles[fromId];
    if (src.owner !== owner) return { ok: false, reason: 'Ikke din rute' };
    if (!this.tiles[toId].land) return { ok: false, reason: 'Det er hav der' };
    const route = this.findPath(fromId, toId, owner);
    if (!route) {
      const needSea = this.factions[owner].tier < CONFIG.seaTier;
      return { ok: false, reason: needSea ? 'Ingen vei dit. Over vann krever ⛵ Jern og skip.' : 'Ingen vei dit' };
    }
    const avail = Math.floor(src.troops) - 1;
    const men = share >= 1 ? avail : Math.floor(src.troops * share);
    if (men < 1) return { ok: false, reason: 'For få soldater' };
    src.troops -= men;
    this.armies.push({ owner, men, path: route.path, sea: route.sea, seg: 0, t: 0, landedFromSea: false,
      x: 0, y: 0 });
    return { ok: true, sea: route.sea.some(Boolean) };
  }

  moveArmies(dt) {
    const done = [];
    for (const a of this.armies) {
      const isSea = a.sea[a.seg];
      const speed = isSea ? CONFIG.seaSpeed / 2 : CONFIG.landSpeed; // sjøreiser er lengre
      a.t += speed * dt;
      if (a.t < 1) continue;
      // Ankom neste rute
      a.t = 0;
      if (isSea) {
        const surv = CONFIG.seaSurvival[this.factions[a.owner].tier] ?? 0.7;
        a.men = Math.max(0, Math.floor(a.men * surv));
        a.landedFromSea = true;
      } else a.landedFromSea = false;
      a.seg++;
      const tile = this.tiles[a.path[a.seg]];
      const last = a.seg >= a.path.length - 1;
      if (a.men <= 0) { done.push(a); continue; }
      if (tile.owner === a.owner) {
        if (last) { tile.troops += a.men; done.push(a); }
        continue;
      }
      this.battle(a, tile);
      done.push(a);
    }
    this.armies = this.armies.filter(a => !done.includes(a));
  }

  // ---------- Kamp ----------
  // Forsvareren får alltid bonus, så angriperen taper flere soldater.
  defenseFactor(tile) {
    let d = CONFIG.defenderBonus * TERRAIN[tile.terrain].defense;
    if (tile.capital) d *= CONFIG.capitalBonus;
    return d;
  }

  previewBattle(men, owner, tile, fromSea = false) {
    const att = men * this.power(owner) * (fromSea ? CONFIG.seaLandingFactor : 1);
    const def = tile.troops * this.power(tile.owner) * this.defenseFactor(tile);
    return { att, def, win: att > def };
  }

  battle(a, tile) {
    const pa = this.power(a.owner) * (a.landedFromSea ? CONFIG.seaLandingFactor : 1);
    const pd = this.power(tile.owner) * this.defenseFactor(tile);
    const att = a.men * pa, def = tile.troops * pd;
    const attacker = this.factions[a.owner];
    const defender = tile.owner >= 0 ? this.factions[tile.owner] : null;
    if (att > def) {
      const survivors = Math.max(1, (att - def) / pa);
      attacker.losses += a.men - survivors; attacker.kills += tile.troops;
      if (defender) { defender.losses += tile.troops; }
      const prevOwner = tile.owner;
      tile.owner = a.owner;
      tile.troops = survivors;
      if (tile.capital && prevOwner >= 0) {
        tile.capital = false;
        if (a.owner === 0) this.emit(`🏰 Du erobret hovedstaden til ${defender.name}!`, 'good', 0);
        else if (prevOwner === 0) this.emit(`⚠️ ${attacker.name} har tatt hovedstaden din!`, 'bad', a.owner);
        else this.emit(`🏰 ${attacker.name} erobret hovedstaden til ${defender.name}.`, 'info', a.owner);
        if (defender) this.relocateCapital(defender);
      }
      if (prevOwner === 0 && a.owner !== 0 && !tile.capital) {
        this.emit(`${attacker.name} tok en av rutene dine.`, 'bad', a.owner);
      }
      tile.flash = { color: attacker.color, until: this.time + 0.6 };
    } else {
      const left = (def - att) / pd;
      attacker.losses += a.men; attacker.kills += tile.troops - left;
      if (defender) defender.losses += tile.troops - left;
      tile.troops = Math.max(0, left);
      tile.flash = { color: '#ffffff', until: this.time + 0.4 };
      if (a.owner === 0) this.emit('Angrepet ble slått tilbake.', 'bad', 0);
    }
  }

  relocateCapital(f) {
    const cities = this.tiles.filter(t => t.owner === f.id);
    if (!cities.length) return;
    const best = cities.sort((x, y) => (y.terrain === 'city') - (x.terrain === 'city') || y.troops - x.troops)[0];
    best.capital = true;
  }

  // ---------- Slutt ----------
  checkEnd() {
    this.recount();
    for (const f of this.factions) {
      if (!f.alive) continue;
      const hasArmy = this.armies.some(a => a.owner === f.id);
      if (f.tiles === 0 && !hasArmy) {
        f.alive = false;
        if (f.id !== 0) this.emit(`☠️ ${f.name} er utslettet!`, 'good', f.id);
      }
    }
    const p = this.player;
    if (!p.alive) { this.over = { win: false, reason: 'Riket ditt har falt.' }; return; }
    const aiAlive = this.factions.filter(f => f.ai && f.alive);
    if (aiAlive.length === 0) { this.over = { win: true, reason: 'Alle fiender er utslettet!' }; return; }
    if (p.tiles >= this.map.landCount * CONFIG.surrenderShare) {
      this.over = { win: true, reason: 'Du kontrollerer kontinentet. Fiendene overgir seg!' };
    }
  }
}
