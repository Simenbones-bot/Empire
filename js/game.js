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
    this.sieges = [];          // pågående kamper om en rute: { tile, owner, men, sea }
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
    for (const sg of this.sieges) this.factions[sg.owner].troopTotal += sg.men;
    for (const f of this.factions) {
      if (f.ai) f.income *= this.diff.aiIncome;
      f.peakTiles = Math.max(f.peakTiles, f.tiles);
    }
  }

  isFrontier(t) {
    return t.landNeighbors.some(id => this.tiles[id].owner !== t.owner) ||
      (t.coastal && t.seaLinks.some(id => this.tiles[id].owner !== t.owner));
  }

  capitalOf(f) { return this.tiles.find(t => t.capital && t.owner === f.id); }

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
      // Nye styrker mønstres i hovedstaden og må marsjere ut til fronten
      const troops = f.income * f.military * CONFIG.troopsPerIncome * dt;
      const cap = this.capitalOf(f);
      if (cap) cap.troops = Math.min(CONFIG.capitalCap, cap.troops + troops);
    }

    this.moveArmies(dt);
    this.updateSieges(dt);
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
      this.joinSiege(a, tile);
      done.push(a);
    }
    this.armies = this.armies.filter(a => !done.includes(a));
    this.mergeArmies();
  }

  // Hærer fra samme rike som går samme strekning mot samme mål slås sammen til én,
  // så kartet ikke fylles av små kolonner. Den som ligger bakerst bestemmer farten.
  mergeArmies() {
    const groups = new Map();
    const keep = [];
    for (const a of this.armies) {
      const key = a.owner + ':' + a.path[a.seg] + ':' + a.path[a.seg + 1] + ':' + a.path[a.path.length - 1];
      const b = groups.get(key);
      if (b && Math.abs(b.t - a.t) < CONFIG.mergeGap && a.sea[a.seg] === b.sea[b.seg]) {
        b.men += a.men;
        b.t = Math.min(b.t, a.t);
        b.landedFromSea = b.landedFromSea && a.landedFromSea;
      } else {
        groups.set(key, a);
        keep.push(a);
      }
    }
    this.armies = keep;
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

  // En hær som når en fiendtlig rute starter (eller blir med i) en kamp som varer en stund.
  joinSiege(a, tile) {
    const sg = this.sieges.find(x => x.tile === tile.id && x.owner === a.owner);
    if (sg) { sg.men += a.men; sg.sea = sg.sea && a.landedFromSea; return; }
    this.sieges.push({ tile: tile.id, owner: a.owner, men: a.men, sea: a.landedFromSea, start: this.time });
    if (tile.owner === 0 && a.owner !== 0) this.emit(`⚔️ ${this.factions[a.owner].name} angriper deg!`, 'bad', a.owner);
  }

  // Kampen tappes jevnt: hver side mister styrke i takt med motstanderen,
  // så sluttresultatet blir det samme som i forhåndsvisningen, men det tar tid.
  // Forsterkninger kan sendes inn til begge sider mens kampen pågår.
  updateSieges(dt) {
    for (const sg of this.sieges) {
      if (sg.men <= 0) continue;
      const tile = this.tiles[sg.tile];
      if (tile.owner === sg.owner) { tile.troops += sg.men; sg.men = 0; continue; }
      const pa = this.power(sg.owner) * (sg.sea ? CONFIG.seaLandingFactor : 1);
      const pd = this.power(tile.owner) * this.defenseFactor(tile);
      const att = sg.men * pa, def = tile.troops * pd;
      const rate = Math.max(CONFIG.siegeMinRate, Math.min(att, def) / CONFIG.siegeTime) * dt;
      const aLoss = Math.min(sg.men, rate / pa), dLoss = Math.min(tile.troops, rate / pd);
      sg.men -= aLoss; tile.troops -= dLoss;
      const attacker = this.factions[sg.owner];
      attacker.losses += aLoss; attacker.kills += dLoss;
      if (tile.owner >= 0) { this.factions[tile.owner].losses += dLoss; this.factions[tile.owner].kills += aLoss; }
      if (tile.troops <= 0.001 && sg.men >= 0.5) {
        this.capture(tile, sg.owner, sg.men);
        sg.men = 0;
      } else if (sg.men < 0.5) {
        sg.men = 0;
        tile.troops = Math.max(tile.troops, 0);
        tile.flash = { color: '#ffffff', until: this.time + 0.4 };
        if (sg.owner === 0) this.emit('Angrepet ble slått tilbake.', 'bad', 0);
        else if (tile.owner === 0) this.emit(`🛡️ Du holdt stand mot ${attacker.name}.`, 'good', 0);
      }
    }
    this.sieges = this.sieges.filter(sg => sg.men > 0);
  }

  capture(tile, owner, men) {
    const attacker = this.factions[owner];
    const prevOwner = tile.owner;
    const defender = prevOwner >= 0 ? this.factions[prevOwner] : null;
    tile.owner = owner;
    tile.troops = Math.max(1, men);
    if (tile.capital && defender) {
      tile.capital = false;
      if (owner === 0) this.emit(`🏰 Du erobret hovedstaden til ${defender.name}!`, 'good', 0);
      else if (prevOwner === 0) this.emit(`⚠️ ${attacker.name} har tatt hovedstaden din!`, 'bad', owner);
      else this.emit(`🏰 ${attacker.name} erobret hovedstaden til ${defender.name}.`, 'info', owner);
      this.relocateCapital(defender);
    } else if (prevOwner === 0) {
      this.emit(`${attacker.name} tok en av rutene dine.`, 'bad', owner);
    }
    tile.flash = { color: attacker.color, until: this.time + 0.6 };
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
      const hasArmy = this.armies.some(a => a.owner === f.id) || this.sieges.some(x => x.owner === f.id);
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
