// Spillogikk: økonomi, teknologi, baser, hærer og kamp.
//
// Kartet er delt i provinser. Hver provins har én base (by eller borg) i midten, og den som
// eier basen, eier hele provinsen. Soldater står bare i baser eller marsjerer langs veiene
// mellom dem, så spilleren styrer et titall knutepunkt i stedet for hver eneste rute.
import { TRADE, CONFIG, TIERS, TERRAIN, BASES, DIFFICULTY, FACTIONS, PERSONAS } from './config.js';
import { generateMap } from './map.js';

export class Game {
  // setup: kartstørrelse og frø, vanskelighetsgrad, og for nivåer også hvilke fiender (personas),
  // fiendenes start-teknologi (aiTier), landandel og egne AI-justeringer (ai).
  constructor(setup) {
    const { cols, rows, seed, difficulty = 'normal', personas = null, aiTier = 0, land = null, shape = null, ai = null, level = null,
      playerTier = 0, playerTroops = null, survive = 0, timeLimit = 0, surrender = null } = setup;
    const factionCount = personas ? personas.length + 1 : (setup.factionCount || 4);
    this.setup = { ...setup, cols, rows, seed, difficulty, factionCount, personas, aiTier, land, shape, ai, level };
    this.level = level;
    // Oppdrag: survive = hold ut så mange sekunder, timeLimit = vinn før tiden er ute
    this.survive = survive; this.timeLimit = timeLimit;
    this.surrender = surrender || CONFIG.surrenderShare;   // andel land som får fiendene til å overgi seg
    this.map = generateMap(cols, rows, seed, factionCount, { land, shape });
    this.tiles = this.map.tiles;
    this.bases = this.map.bases.map(id => this.tiles[id]);
    this.diff = { ...DIFFICULTY[difficulty], ...(ai || {}) };
    this.difficulty = difficulty;
    this.time = 0;
    this.armies = [];
    this.sieges = [];          // pågående kamper om en base: { tile, owner, men, sea }
    this.events = [];          // meldinger til UI
    this.fx = [];              // visuelle hendelser (feltslag) til tegningen
    this.over = null;          // { win: bool, reason }
    const lineup = personas ? [FACTIONS[0], ...personas.map(p => FACTIONS.find(f => f.persona === p))] : FACTIONS.slice(0, factionCount);
    this.factions = lineup.map((f, i) => ({
      ...f, id: i, ai: i !== 0, alive: true,
      military: i === 0 ? 0.5 : PERSONAS[f.persona].military + (Math.random() - 0.5) * 0.08, // andel til militær
      tier: i === 0 ? playerTier : aiTier, research: 0, income: 0, tiles: 0, bases: 0, troopTotal: 0,
      kills: 0, losses: 0, peakTiles: 1, rally: -1, rallyTimer: 0,
      gold: 0, goldRate: 0, treaty: false, treatyAt: 0, treatyCd: 0, grudge: 0,
    }));
    this.routes = []; this.tradeTimer = 0;
    for (const b of this.bases) b.market = 0;
    if (playerTroops) this.capitalOf(this.factions[0]).troops = playerTroops;
    this.recount();
  }

  get player() { return this.factions[0]; }

  // ---------- Lagring ----------
  // Kartet lages på nytt fra frøet; bare det som endrer seg underveis lagres.
  save() {
    const F = ['military', 'baseMilitary', 'tier', 'research', 'alive', 'kills', 'losses', 'peakTiles', 'rally', 'rallyTimer', 'fellAt',
      'gold', 'treaty', 'treatyAt', 'treatyCd', 'grudge'];
    return {
      v: 1, setup: this.setup, time: this.time,
      bases: this.bases.map(b => [b.owner, Math.round(b.troops * 10) / 10, b.capital ? 1 : 0, b.market || 0]),
      factions: this.factions.map(f => Object.fromEntries(F.map(k => [k, f[k]]))),
      armies: this.armies.map(a => ({ owner: a.owner, men: a.men, route: a.route, leg: a.leg, seg: a.seg, t: a.t, wasAtSea: !!a.wasAtSea })),
      sieges: this.sieges.map(sg => ({ ...sg })),
    };
  }

  static load(s) {
    if (!s || s.v !== 1) return null;
    const g = new Game(s.setup);
    g.time = s.time;
    g.bases.forEach((b, i) => {
      const [owner, troops, cap, market] = s.bases[i];
      for (const t of g.provinceTiles(b)) t.owner = owner;
      b.troops = troops; b.capital = !!cap; b.market = market || 0;
    });
    s.factions.forEach((d, i) => Object.assign(g.factions[i], d));
    g.armies = s.armies.map(d => {
      const a = { ...d, path: null, sea: null, landedFromSea: false };
      const e = g.edge(a.route[a.leg], a.route[a.leg + 1]);
      a.path = e.tiles; a.sea = e.sea;
      return a;
    });
    g.sieges = s.sieges;
    g.recount(); g.updateTrade(0);
    return g;
  }

  // tag og tile brukes av grensesnittet til lyd, banner og effekter
  emit(text, kind = 'info', faction = -1, tag = '', tile = -1) {
    this.events.push({ text, kind, faction, time: this.time, tag, tile });
  }

  // Basen som styrer ruta (alle landruter hører til en provins)
  baseOf(tile) { return tile && tile.land && tile.prov >= 0 ? this.tiles[tile.prov] : null; }
  provinceTiles(base) { return this.map.provTiles.get(base.id).map(id => this.tiles[id]); }

  // Hva provinsen gir i inntekt per sekund
  provinceIncome(base) {
    let inc = BASES[base.base.type].income + (base.capital ? CONFIG.capitalIncome : 0);
    for (const id of this.map.provTiles.get(base.id)) inc += TERRAIN[this.tiles[id].terrain].income;
    return inc * (1 + TRADE.marketIncome * (base.market || 0));
  }

  // ---------- Økonomi ----------
  recount() {
    for (const f of this.factions) { f.income = CONFIG.baseIncome; f.tiles = 0; f.bases = 0; f.troopTotal = 0; f.supply = CONFIG.baseSupply; }
    for (const b of this.bases) {
      if (b.owner < 0) continue;
      const f = this.factions[b.owner];
      f.bases++;
      f.tiles += this.map.provTiles.get(b.id).length;
      f.income += this.provinceIncome(b);
      f.supply += BASES[b.base.type].supply + (b.capital ? CONFIG.capitalSupply : 0);
      f.troopTotal += b.troops;
    }
    for (const a of this.armies) this.factions[a.owner].troopTotal += a.men;
    for (const sg of this.sieges) this.factions[sg.owner].troopTotal += sg.men;
    for (const f of this.factions) {
      if (f.ai) f.income *= this.diff.aiIncome;
      this.budget(f);
      f.peakTiles = Math.max(f.peakTiles, f.tiles);
    }
  }

  // Budsjettet: glidebryteren deler inntekten i et militærbudsjett og et forskningsbudsjett.
  // Militærbudsjettet lønner hæren først; resten blir nye soldater. Hæren du har råd til
  // er altså militærbudsjettet delt på lønna per soldat, og den krymper når teknologien gjør soldatene dyrere.
  budget(f) {
    f.upkeepPer = CONFIG.upkeep * (TIERS[f.tier].upkeep || 1);
    f.upkeep = f.troopTotal * f.upkeepPer;
    f.milBudget = f.income * f.military;
    f.techBudget = f.income * (1 - f.military);
    f.recruitBudget = f.milBudget - f.upkeep;            // negativt = lønna strekker ikke til
    f.affordable = Math.floor(f.milBudget / f.upkeepPer);
    f.armyMax = Math.min(Math.round(f.supply), f.affordable);
  }

  // Grenser til en base som ikke er vår?
  isFrontier(b) {
    return this.map.adj.get(b.id).some(e => this.tiles[e.to].owner !== b.owner);
  }

  capitalOf(f) { return this.bases.find(t => t.capital && t.owner === f.id); }

  // ---------- Handel og gull ----------
  // Byer (og hovedsteder) som er naboer langs en vei, handler med hverandre. Karavanene gir gull
  // til begge ender. Mellom to riker går handelen bare når de har en handelsavtale.
  marketLevel(b) { return (b.market || 0) + (b.capital ? TRADE.capitalMarket : 0); }
  isTown(b) { return b.base.type === 'town' || b.capital; }
  partners(a, b) {
    const x = Math.min(a, b), y = Math.max(a, b);
    return x === 0 && y > 0 && this.factions[y].treaty;
  }
  updateTrade(dt) {
    this.tradeTimer -= dt;
    if (this.tradeTimer <= 0) {
      this.tradeTimer = 0.5;
      const besieged = new Set(this.sieges.map(sg => sg.tile));
      const old = new Map(this.routes.map(r => [r.key, r]));
      this.routes = [];
      for (const a of this.bases) {
        if (a.owner < 0 || !this.isTown(a)) continue;
        for (const e of this.map.adj.get(a.id)) {
          const b = this.tiles[e.to];
          if (e.sea || b.id < a.id || b.owner < 0 || !this.isTown(b)) continue;
          const foreign = a.owner !== b.owner;
          if (foreign && !this.partners(a.owner, b.owner)) continue;
          const key = a.id + '-' + b.id;
          const value = TRADE.value * (1 + TRADE.marketTrade * (this.marketLevel(a) + this.marketLevel(b))) * (foreign ? TRADE.foreign : 1);
          // Ruta stenges når en av byene er beleiret, eller en fiendtlig hær er på veien
          let blocked = besieged.has(a.id) || besieged.has(b.id);
          for (const ar of this.armies) {
            if (ar.owner === a.owner || ar.owner === b.owner) continue;
            const u = ar.route[ar.leg], v = ar.route[ar.leg + 1];
            if ((u === a.id && v === b.id) || (u === b.id && v === a.id)) {
              blocked = true;
              // Hæren plyndrer en karavane (én gang per rute)
              ar.plundered = ar.plundered || [];
              if (!ar.plundered.includes(key)) {
                ar.plundered.push(key);
                const load = value * TRADE.plunderLoad;
                this.factions[ar.owner].gold += load;
                if (a.owner === 0 || b.owner === 0) this.emit(`🐫 ${this.factions[ar.owner].name} plyndret en karavane ved ${(a.owner === 0 ? a : b).base.name}.`, 'bad', ar.owner, 'plunder', a.owner === 0 ? a.id : b.id);
                else if (ar.owner === 0) this.emit(`🐫 Du plyndret en karavane: +${Math.round(load)} 🪙`, 'good', 0, 'plunder', a.id);
              }
            }
          }
          const prev = old.get(key);
          this.routes.push({ key, a: a.id, b: b.id, owners: [a.owner, b.owner], foreign, value, blocked, phase: prev ? prev.phase : Math.random() * 2,
            len: this.edge(a.id, b.id).tiles.length - 1 });
        }
      }
      for (const f of this.factions) f.goldRate = f.alive ? TRADE.tax : 0;
      for (const r of this.routes) {
        if (r.blocked) continue;
        const [x, y] = r.owners;
        this.factions[x].goldRate += r.value;
        if (y !== x) this.factions[y].goldRate += r.value;
      }
      for (const f of this.factions) if (f.ai) f.goldRate *= this.diff.aiIncome;
    }
    for (const f of this.factions) {
      if (!f.alive) continue;
      f.gold += f.goldRate * dt;
      f.treatyCd = Math.max(0, f.treatyCd - dt);
      f.grudge = Math.max(0, f.grudge - dt);
    }
    // Karavanene går fram og tilbake; når en kommer fram, vises gullet den hadde med
    for (const r of this.routes) {
      if (r.blocked) continue;
      const before = r.phase;
      r.phase = (r.phase + dt * TRADE.caravanSpeed / Math.max(1, r.len)) % 2;
      if ((before < 1 && r.phase >= 1) || r.phase < before) {
        const at = r.phase >= 1 ? r.b : r.a;
        if (r.owners.includes(0)) this.fx.push({ kind: 'coin', tile: at, amount: Math.round(r.value * r.len / TRADE.caravanSpeed), time: this.time });
      }
    }
  }

  marketCost(b) { return b.market >= TRADE.marketCost.length ? Infinity : TRADE.marketCost[b.market || 0]; }
  buildMarket(baseId, owner) {
    const b = this.tiles[baseId], f = this.factions[owner];
    if (b.owner !== owner) return { ok: false, reason: 'Ikke din by' };
    if (!this.isTown(b)) return { ok: false, reason: 'Marked kan bare bygges i byer' };
    const cost = this.marketCost(b);
    if (cost === Infinity) return { ok: false, reason: 'Markedet er alt fullt utbygd' };
    if (f.gold < cost) return { ok: false, reason: `Trenger ${cost} 🪙` };
    f.gold -= cost; b.market = (b.market || 0) + 1;
    this.tradeTimer = 0;
    return { ok: true, level: b.market };
  }
  mercCost(owner) { return Math.round(TRADE.mercCost * (1 + TRADE.mercPerTier * this.factions[owner].tier)); }
  hireMercs(baseId, owner) {
    const b = this.tiles[baseId], f = this.factions[owner];
    if (b.owner !== owner) return { ok: false, reason: 'Ikke din base' };
    const cost = this.mercCost(owner);
    if (f.gold < cost) return { ok: false, reason: `Trenger ${cost} 🪙` };
    f.gold -= cost; b.troops += TRADE.mercMen;
    b.flash = { color: '#f3c969', until: this.time + 0.5 };
    return { ok: true, men: TRADE.mercMen };
  }
  // Rå styrke: soldater × teknologi
  strength(f) { return f.troopTotal * TIERS[f.tier].power; }
  // Grenser riket til deg med byer langs en vei? (ellers blir det ingen handel)
  tradeBorder(fid) {
    for (const a of this.bases) {
      if (a.owner !== 0 || !this.isTown(a)) continue;
      for (const e of this.map.adj.get(a.id)) { const b = this.tiles[e.to]; if (!e.sea && b.owner === fid && this.isTown(b)) return true; }
    }
    return false;
  }
  // Spilleren foreslår en handelsavtale. Svaret avhenger av personligheten og styrkeforholdet.
  proposeTreaty(fid) {
    const f = this.factions[fid];
    if (!f || !f.ai || !f.alive) return { ok: false, reason: 'Ingen å handle med' };
    if (f.treaty) return { ok: false, reason: 'Dere har alt en avtale' };
    if (f.grudge > 0) return { ok: false, reason: `${f.name} stoler ikke på deg ennå (${Math.ceil(f.grudge)} s).` };
    if (f.treatyCd > 0) return { ok: false, reason: `${f.name} svarer ikke ennå. Prøv igjen om ${Math.ceil(f.treatyCd)} s.` };
    if (!this.tradeBorder(fid)) return { ok: false, reason: `Du trenger en by som grenser til en by hos ${f.name}.` };
    f.treatyCd = TRADE.treatyCooldown;
    const attacking = this.armies.some(a => a.owner === fid && this.tiles[this.dest(a)].owner === 0) || this.sieges.some(sg => sg.owner === fid && this.tiles[sg.tile].owner === 0);
    if (attacking) return { ok: false, reason: `${f.name} avslår: de er midt i et angrep på deg.` };
    const ratio = this.strength(f) / Math.max(1, this.strength(this.player));
    if (ratio > (TRADE.accept[f.persona] ?? 1.5)) return { ok: false, reason: `${f.name} avslår: de føler seg sterkere enn deg.` };
    f.treaty = true; f.treatyAt = this.time; this.tradeTimer = 0;
    this.emit(`🤝 Handelsavtale med ${f.name}! Byene ved grensen handler nå, og de angriper deg ikke.`, 'good', 0, 'treaty');
    return { ok: true };
  }
  breakTreaty(fid, byAi = false) {
    const f = this.factions[fid];
    if (!f.treaty) return;
    f.treaty = false; this.tradeTimer = 0;
    if (byAi) { f.treatyCd = TRADE.treatyCooldown * 2; this.emit(`💔 ${f.name} brøt handelsavtalen!`, 'bad', fid, 'betrayed'); }
    else { f.grudge = TRADE.grudge; this.emit(`💔 Du brøt handelsavtalen med ${f.name}.`, 'info', 0); }
  }

  // ---------- Teknologi ----------
  maxTier() { return Math.max(...this.factions.filter(f => f.alive).map(f => f.tier)); }

  // Pris for neste nivå, med teknologispredning
  techCost(f) {
    const next = f.tier + 1;
    if (next >= TIERS.length) return Infinity;
    return TIERS[next].cost * (1 - this.diffusion(f));
  }

  diffusion(f) {
    const next = f.tier + 1;
    if (next >= TIERS.length) return 0;
    const known = this.factions.filter(o => o !== f && o.alive && o.tier >= next).length;
    if (known === 0) return 0;
    if (this.maxTier() - f.tier > CONFIG.diffusionMaxGap) return 0; // for langt bak
    return Math.min(CONFIG.diffusionMax, CONFIG.diffusionBase + CONFIG.diffusionPerExtra * (known - 1));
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
      this.budget(f);
      const rp = f.techBudget * dt;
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
      // Nye styrker mønstres i hovedstaden for det som er igjen etter lønn ...
      // Forsyningen setter også et tak: flere baser = større hær
      const room = Math.max(0, f.supply - f.troopTotal);
      const troops = Math.min(room, Math.max(0, f.recruitBudget) * CONFIG.troopsPerIncome * dt);
      const cap = this.capitalOf(f);
      // ... og strekker ikke lønna til, forlater ubetalte soldater hæren (fra basene, størst først)
      if (f.recruitBudget < 0) this.desert(f, -f.recruitBudget / f.upkeepPer * CONFIG.desertRate * dt);
      // En beleiret hovedstad får bare inn en del av de nye soldatene
      const besieged = cap && this.sieges.some(sg => sg.tile === cap.id);
      if (cap) cap.troops = Math.min(CONFIG.capitalCap, cap.troops + troops * (besieged ? CONFIG.besiegedSupply : 1));
      // ... og marsjerer av seg selv til samlingspunktet, om det er satt
      f.rallyTimer -= dt;
      if (cap && f.rally >= 0 && f.rallyTimer <= 0) {
        f.rallyTimer = CONFIG.rallyEvery;
        const r = this.tiles[f.rally];
        if (r.owner !== f.id) {
          f.rally = -1;
          if (f.id === 0) this.emit(`⚑ Samlingspunktet ${r.base.name} er tapt. Velg et nytt.`, 'bad', 0);
        } else if (r !== cap && cap.troops >= CONFIG.rallyMin + this.capitalKeep(f)) {
          const men = Math.floor(cap.troops - this.capitalKeep(f));
          this.sendArmy(cap.id, r.id, f.id, men / cap.troops);
        }
      }
    }

    this.updateTrade(dt);
    this.moveArmies(dt);
    this.fieldBattles();
    this.updateSieges(dt);
    this.checkEnd();
  }

  desert(f, men) {
    if (men <= 0) return;
    const mine = this.bases.filter(b => b.owner === f.id && b.troops > 1).sort((a, b) => b.troops - a.troops);
    let left = men;
    for (const b of mine) {
      const take = Math.min(left, (b.troops - 1) * 0.5 + left / mine.length);
      b.troops -= Math.min(take, b.troops - 1); left -= take;
      if (left <= 0) break;
    }
    f.deserted = (f.deserted || 0) + men - Math.max(0, left);
    if (f.id === 0 && f.deserted >= 3 && this.time - (f.desertMsg || -99) > 30) {
      f.desertMsg = this.time;
      this.emit('💸 Militærbudsjettet strekker ikke til: ubetalte soldater forlater hæren.', 'bad', 0, 'desert');
      f.deserted = 0;
    }
  }

  // Hovedstaden holder alltid igjen en vakt: minst rallyKeep, eller en andel av hele hæren
  capitalKeep(f) {
    const share = f.ai && PERSONAS[f.persona] ? PERSONAS[f.persona].keep : CONFIG.rallyKeepShare;
    return Math.max(CONFIG.rallyKeep, Math.round(f.troopTotal * share));
  }

  setRally(owner, baseId) {
    const f = this.factions[owner];
    if (f.rally !== baseId) f.rallyTimer = 0;
    f.rally = baseId;
  }

  // ---------- Veier ----------
  edge(a, b) { return this.map.edges.get(a + '>' + b); }

  // Tid (sekunder) det tar å gå et steg fra en rute til neste
  stepTime(fromId, toId, sea) {
    if (sea) return 1 / CONFIG.seaSpeed;
    const t = this.tiles[toId];
    return 1 / (CONFIG.landSpeed * TERRAIN[t.terrain].speed);
  }

  legTime(e) {
    let s = 0;
    for (let i = 0; i < e.tiles.length - 1; i++) s += this.stepTime(e.tiles[i], e.tiles[i + 1], e.sea[i]);
    return s;
  }

  // Dijkstra over basene: mellomliggende baser må være egne; siste kan være hva som helst.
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
      if (done.has(cur)) continue;
      done.add(cur);
      if (cur === to) break;
      if (cur !== from && this.tiles[cur].owner !== owner) continue;
      for (const e of this.map.adj.get(cur)) {
        if (e.sea && !canSea) continue;
        if (done.has(e.to)) continue;
        const nd = dist.get(cur) + this.legTime(this.edge(cur, e.to)) + (e.sea ? 20 : 0);
        if (!dist.has(e.to) || nd < dist.get(e.to)) {
          dist.set(e.to, nd); prev.set(e.to, { id: cur, sea: e.sea }); open.push(e.to);
        }
      }
    }
    return prev;
  }

  reachable(from, owner) { return new Set(this.search(from, owner).keys()); }

  findRoute(from, to, owner) {
    if (from === to) return null;
    const prev = this.search(from, owner, to);
    if (!prev.has(to)) return null;
    const route = [to]; let sea = false;
    let c = to;
    while (c !== from) { const p = prev.get(c); if (p.sea) sea = true; route.unshift(p.id); c = p.id; }
    return { route, sea, lastSea: prev.get(to).sea };
  }

  // Send tropper fra en base til en annen. share = andel av troppene (1 = alle unntatt 1)
  sendArmy(fromId, toId, owner, share = 1) {
    const src = this.tiles[fromId];
    if (!src.base || src.owner !== owner) return { ok: false, reason: 'Ikke din base' };
    const dst = this.tiles[toId];
    if (!dst.base) return { ok: false, reason: 'Velg en base' };
    const r = this.findRoute(fromId, toId, owner);
    if (!r) {
      const needSea = this.factions[owner].tier < CONFIG.seaTier;
      return { ok: false, reason: needSea ? 'Ingen vei dit. Over vann krever ⛵ Jern og skip.' : 'Ingen vei dit' };
    }
    // Hovedstaden beholder alltid en liten vakt, så man ikke taper riket ved et uhell
    const avail = Math.floor(src.troops) - (src.capital ? CONFIG.capitalGuard : 1);
    const men = share >= 1 ? avail : Math.min(avail, Math.floor(src.troops * share));
    if (men < 1) return { ok: false, reason: 'For få soldater' };
    src.troops -= men;
    const a = { owner, men, route: r.route, leg: 0, path: null, sea: null, seg: 0, t: 0, landedFromSea: false };
    this.startLeg(a);
    this.armies.push(a);
    return { ok: true, sea: r.sea };
  }

  // Snu en hær på marsj: den går tilbake til den siste egne basen den passerte
  recallArmy(a, owner) {
    if (!this.armies.includes(a) || a.owner !== owner) return { ok: false, reason: 'Ikke din hær' };
    const from = a.route[a.leg], to = a.route[a.leg + 1];
    const back = this.tiles[from];
    if (back.owner !== owner) return { ok: false, reason: 'Basen bak hæren er ikke din lenger' };
    const e = this.edge(to, from);
    if (!e) return { ok: false, reason: 'Kan ikke snu her' };
    const n = a.path.length;
    a.route = [to, from]; a.leg = 0;
    a.seg = n - 2 - a.seg; a.t = 1 - a.t;
    a.path = e.tiles; a.sea = e.sea;
    return { ok: true, base: back };
  }

  startLeg(a) {
    const e = this.edge(a.route[a.leg], a.route[a.leg + 1]);
    a.path = e.tiles; a.sea = e.sea; a.seg = 0; a.t = 0;
  }

  dest(a) { return a.route[a.route.length - 1]; }

  moveArmies(dt) {
    const done = [];
    for (const a of this.armies) {
      const sea = a.sea[a.seg];
      a.t += dt / this.stepTime(a.path[a.seg], a.path[a.seg + 1], sea);
      if (a.t < 1) continue;
      a.t = 0;
      if (sea) a.wasAtSea = true;
      a.seg++;
      if (a.seg < a.path.length - 1) continue;
      // Ankom en base
      if (a.wasAtSea) {
        const surv = CONFIG.seaSurvival[this.factions[a.owner].tier] ?? 0.7;
        a.men = Math.max(0, Math.floor(a.men * surv));
        a.landedFromSea = true; a.wasAtSea = false;
      } else a.landedFromSea = false;
      a.leg++;
      const tile = this.tiles[a.route[a.leg]];
      const last = a.leg >= a.route.length - 1;
      if (a.men <= 0) { done.push(a); continue; }
      if (tile.owner === a.owner) {
        if (last) { tile.troops += a.men; done.push(a); }
        else this.startLeg(a);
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
      const key = a.owner + ':' + a.path[a.seg] + ':' + a.path[a.seg + 1] + ':' + this.dest(a);
      const b = groups.get(key);
      if (b && Math.abs(b.t - a.t) < CONFIG.mergeGap) {
        b.men += a.men;
        b.t = Math.min(b.t, a.t);
      } else {
        groups.set(key, a);
        keep.push(a);
      }
    }
    this.armies = keep;
  }

  // Fiendtlige hærer som møtes på samme vei, kjemper i et feltslag.
  // Ingen forsvarsbonus her, men den største hæren vinner klart (kvadratloven).
  fieldBattles() {
    const pos = a => (a.seg + a.t) / (a.path.length - 1);
    for (let i = 0; i < this.armies.length; i++) {
      const a = this.armies[i];
      if (a.men <= 0) continue;
      for (let j = i + 1; j < this.armies.length; j++) {
        const b = this.armies[j];
        if (b.men <= 0 || b.owner === a.owner) continue;
        const ea = a.route[a.leg], eb = a.route[a.leg + 1];
        if (b.route[b.leg] !== eb || b.route[b.leg + 1] !== ea) continue;
        if (pos(a) + pos(b) < 1) continue;
        const sa = a.men * this.power(a.owner), sb = b.men * this.power(b.owner);
        const [w, l, sw, sl] = sa >= sb ? [a, b, sa, sb] : [b, a, sb, sa];
        const left = Math.sqrt(Math.max(0, sw * sw - sl * sl)) / this.power(w.owner);
        const wLoss = w.men - left;
        this.factions[w.owner].losses += wLoss; this.factions[w.owner].kills += l.men;
        this.factions[l.owner].losses += l.men; this.factions[l.owner].kills += wLoss;
        w.men = Math.floor(left); l.men = 0;
        this.fx.push({ kind: 'field', tile: w.path[Math.min(w.seg + 1, w.path.length - 1)], from: w.path[w.seg], t: w.t, time: this.time });
        if (w.owner === 0) this.emit(`⚔️ Feltslag vunnet mot ${this.factions[l.owner].name}!`, 'good', l.owner, 'clash');
        else if (l.owner === 0) this.emit(`⚔️ Hæren din tapte et feltslag mot ${this.factions[w.owner].name}.`, 'bad', w.owner, 'clash');
      }
    }
    this.armies = this.armies.filter(a => a.men > 0);
  }

  // ---------- Kamp ----------
  // Forsvareren får alltid bonus, så angriperen taper flere soldater.
  // Terrenget under basen og basetypen ganges inn: en borg i fjellet holdes med få menn.
  // Fra Krutt og oppover river angriperens kanoner murene: mur- og terrengbonusen krymper.
  defenseFactor(tile, attacker = -1) {
    let walls = TERRAIN[tile.terrain].defense * BASES[tile.base.type].defense;
    if (tile.capital) walls *= CONFIG.capitalBonus;
    walls = 1 + (walls - 1) * this.wallShare(attacker);
    return CONFIG.defenderBonus * walls;
  }

  // Hvor stor del av murbonusen som står igjen mot denne angriperen (1 = hele)
  wallShare(attacker) {
    if (attacker < 0) return 1;
    const over = this.factions[attacker].tier - CONFIG.siegeBreakTier;
    return over > 0 ? Math.max(0.2, 1 - over * CONFIG.siegeBreakPerTier) : 1;
  }

  previewBattle(men, owner, tile, fromSea = false) {
    const pa = this.power(owner) * (fromSea ? CONFIG.seaLandingFactor : 1);
    const att = men * pa;
    const def = tile.troops * this.power(tile.owner) * this.defenseFactor(tile, owner);
    // Kampen tapper like mye styrke på begge sider: angriperen sitter igjen med (att - def) / pa
    return { att, def, win: att > def, left: Math.max(0, Math.floor((att - def) / pa)), need: Math.ceil(def / pa) + 1 };
  }

  // En hær som når en fiendtlig base starter (eller blir med i) en beleiring som varer en stund.
  joinSiege(a, tile) {
    const sg = this.sieges.find(x => x.tile === tile.id && x.owner === a.owner);
    if (sg) { sg.men += a.men; sg.sea = sg.sea && a.landedFromSea; return; }
    this.sieges.push({ tile: tile.id, owner: a.owner, men: a.men, sea: a.landedFromSea, start: this.time });
    if (tile.owner === 0 && a.owner !== 0) this.emit(`⚔️ ${this.factions[a.owner].name} angriper ${tile.base.name}!`, 'bad', a.owner, tile.capital ? 'capital-attacked' : 'attacked', tile.id);
    if (a.owner === 0) this.emit('', 'info', 0, 'clash', tile.id);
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
      const pd = this.power(tile.owner) * this.defenseFactor(tile, sg.owner);
      const att = sg.men * pa, def = tile.troops * pd;
      // Begge sider mister like mye styrke, så angriperen taper alltid minst like mange
      // som forsvarerens styrke. Farten følger den sterkeste siden: stor overmakt avgjør raskt.
      const rate = Math.max(CONFIG.siegeMinRate, Math.max(att, def) / CONFIG.siegeTime) * dt;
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
        if (sg.owner === 0) this.emit(`Angrepet på ${tile.base.name} ble slått tilbake.`, 'bad', 0);
        else if (tile.owner === 0) this.emit(`🛡️ ${tile.base.name} holdt stand mot ${attacker.name}.`, 'good', 0);
      }
    }
    this.sieges = this.sieges.filter(sg => sg.men > 0);
  }

  capture(tile, owner, men) {
    const attacker = this.factions[owner];
    const prevOwner = tile.owner;
    const defender = prevOwner >= 0 ? this.factions[prevOwner] : null;
    for (const t of this.provinceTiles(tile)) t.owner = owner;
    tile.troops = Math.max(1, men);
    tile.flash = { color: attacker.color, until: this.time + 0.6 };
    this.tradeTimer = 0;
    // Den som tar en by, plyndrer en del av eierens gull
    if (defender && this.isTown(tile) && defender.gold >= 4) {
      const loot = Math.floor(defender.gold * TRADE.plunderShare);
      defender.gold -= loot; attacker.gold += loot;
      if (owner === 0 && loot >= 5) this.emit(`💰 Du plyndret ${loot} 🪙 i ${tile.base.name}.`, 'good', 0, 'loot', tile.id);
    }
    if (tile.capital && defender) {
      // Hovedstaden er rikets hjerte: faller den, faller riket.
      tile.capital = false;
      if (owner === 0) this.emit(`🏰 Du erobret hovedstaden til ${defender.name}! Riket deres underkaster seg.`, 'good', 0, 'capital-won', tile.id);
      else if (prevOwner === 0) this.emit(`⚠️ ${attacker.name} har tatt hovedstaden din!`, 'bad', owner, 'capital-lost', tile.id);
      else this.emit(`🏰 ${attacker.name} erobret hovedstaden til ${defender.name} og tok over riket.`, 'info', owner);
      this.collapse(defender, owner);
      return;
    }
    if (prevOwner === 0) this.emit(`${attacker.name} tok ${tile.base.name}.`, 'bad', owner, 'lost', tile.id);
    else if (owner === 0) this.emit(`${tile.base.type === 'fort' ? '🏯' : '🏘️'} Du tok ${tile.base.name}.`, 'good', 0, 'won', tile.id);
    if (defender && defender.rally === tile.id) defender.rally = -1;
  }

  // Et rike som mister hovedstaden, underkaster seg erobreren: basene skifter side
  // (med halve garnisonen), og hærene ute i felt sprer seg. Slik får krigene en slutt.
  collapse(f, conqueror = -1) {
    f.alive = false; f.rally = -1;
    f.fellAt = this.time;
    // Bare spilleren får hele riket. Når en fiende tar en annen fiendes hovedstad, gjør provinsene
    // opprør og blir frie, så ingen AI vokser seg uslåelig på andres bekostning.
    let to = conqueror >= 0 && this.factions[conqueror].alive ? conqueror : -1;
    if (to > 0 && CONFIG.aiCollapseFree) to = -1;
    for (const b of this.bases) {
      if (b.owner !== f.id) continue;
      for (const t of this.provinceTiles(b)) t.owner = to;
      b.troops = Math.max(to >= 0 ? 1 : 3, Math.floor(b.troops * CONFIG.surrenderKeep));
    }
    this.armies = this.armies.filter(a => a.owner !== f.id);
    this.sieges = this.sieges.filter(sg => sg.owner !== f.id);
    if (f.id !== 0) {
      const who = to === 0 ? 'Hele riket deres er nå ditt!' : to > 0 ? `Landet deres går til ${this.factions[to].name}.` : '';
      this.emit(`☠️ ${f.name} har falt! ${who}`.trim(), to === 0 || to < 0 ? 'good' : 'info', f.id, 'fallen');
    }
  }


  // ---------- Slutt ----------
  checkEnd() {
    this.recount();
    for (const f of this.factions) {
      if (!f.alive) continue;
      const hasArmy = this.armies.some(a => a.owner === f.id) || this.sieges.some(x => x.owner === f.id);
      if (f.bases === 0 && !hasArmy) {
        f.alive = false;
        if (f.id !== 0) this.emit(`☠️ ${f.name} er utslettet!`, 'good', f.id, 'fallen');
      }
    }
    const p = this.player;
    if (!p.alive) { this.over = { win: false, reason: 'Hovedstaden din falt, og riket gikk i oppløsning.' }; return; }
    const aiAlive = this.factions.filter(f => f.ai && f.alive);
    if (aiAlive.length === 0) { this.over = { win: true, reason: 'Alle fiendens hovedsteder er dine!' }; return; }
    if (p.tiles >= this.map.landCount * this.surrender) {
      this.over = { win: true, reason: 'Du kontrollerer kontinentet. Fiendene overgir seg!' };
      return;
    }
    if (this.survive && this.time >= this.survive) {
      this.over = { win: true, survived: true, reason: `Du holdt ut i ${Math.round(this.survive / 60)} minutter! Fiendene gir opp.` };
      return;
    }
    if (this.timeLimit && this.time >= this.timeLimit) {
      this.over = { win: false, reason: 'Tiden er ute. Fiendene rakk å samle seg.' };
    }
  }
}
