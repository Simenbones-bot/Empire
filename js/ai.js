// Enkel, men aggressiv AI som tenker i baser og provinser.
import { CONFIG, PERSONAS, TRADE } from './config.js';

export class AI {
  constructor(game, factionId) {
    this.game = game;
    this.id = factionId;
    this.timer = Math.random() * game.diff.think;
    this.round = 0;
    this.p = PERSONAS[game.factions[factionId].persona] || PERSONAS.warlord;
  }

  update(dt) {
    const g = this.game, f = g.factions[this.id];
    if (!f.alive || g.over) return;
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = g.diff.think * (0.7 + Math.random() * 0.6);

    this.adjustBudget(f);
    this.economy(f);
    this.attack(f);
    this.round++;
    if (this.round % CONFIG.aiReinforceEvery === 0) this.reinforce(f);
  }

  adjustBudget(f) {
    const g = this.game;
    // Ligger vi bak teknologisk og har spredning? Satse på forskning.
    const behind = g.maxTier() - f.tier;
    let m = f.baseMilitary ?? (f.baseMilitary = f.military);
    if (behind >= 1 && g.diffusion(f) > 0) m -= f.persona === 'scholar' ? 0.15 : 0.08;
    // Truet av sterkere naboer? Mer militær.
    let threat = 0, mine = 0;
    for (const b of g.bases) {
      if (b.owner !== this.id) continue;
      mine += b.troops;
      for (const e of g.map.adj.get(b.id)) {
        const nb = g.tiles[e.to];
        if (nb.owner >= 0 && nb.owner !== this.id) threat += nb.troops * g.power(nb.owner);
      }
    }
    if (threat > mine * g.power(this.id) * 1.2) m += 0.2;
    f.military = Math.max(0.2, Math.min(0.85, m));
  }

  // Gull: leiesoldater til en base som holder på å falle, ellers marked i den rikeste byen.
  // Krigerske riker sparer heller til leiesoldater ved fronten. Avtaler brytes når de føler seg sterke nok.
  economy(f) {
    const g = this.game;
    if (f.treaty) {
      const ratio = g.strength(f) / Math.max(1, g.strength(g.player));
      const big = g.player.tiles > g.map.landCount * 0.5;
      if (g.time - f.treatyAt > TRADE.treatyMinTime && (ratio > (TRADE.betray[f.persona] ?? 2) || big)) g.breakTreaty(this.id, true);
    }
    const merc = g.mercCost(this.id);
    for (const sg of g.sieges) {
      const t = g.tiles[sg.tile];
      if (t.owner !== this.id || f.gold < merc) continue;
      const att = sg.men * g.power(sg.owner), def = t.troops * g.power(this.id) * g.defenseFactor(t, sg.owner);
      if (att > def * 0.8 && (t.capital || g.provinceIncome(t) > 3)) { g.hireMercs(t.id, this.id); return; }
    }
    const reserve = f.persona === 'warlord' ? merc * 2 : f.persona === 'guardian' ? merc : 0;
    let best = null;
    for (const b of g.bases) {
      if (b.owner !== this.id || !g.isTown(b)) continue;
      const cost = g.marketCost(b);
      if (cost === Infinity || f.gold < cost + reserve) continue;
      const score = g.provinceIncome(b) / cost - (g.isFrontier(b) ? 0.01 : 0);
      if (!best || score > best.score) best = { b, score };
    }
    if (best) { g.buildMarket(best.b.id, this.id); return; }
    // Leiesoldater til angrep bare på Vanskelig: ellers blir krigerske naboer for brå for nye spillere
    if (f.persona === 'warlord' && g.diff.aiIncome >= 1 && this.campaign && f.gold >= merc * 3) g.hireMercs(this.campaign.stage, this.id);
  }

  attack(f) {
    const g = this.game;
    const own = g.bases.filter(t => t.owner === this.id && t.troops >= CONFIG.aiMinArmy);
    const enRoute = new Set(g.armies.filter(a => a.owner === this.id).map(a => g.dest(a)));
    for (const sg of g.sieges) if (sg.owner === this.id) enRoute.add(sg.tile);
    const options = [];
    // Utover i spillet blir alle mer dristige, og lederen blir et felles mål
    const boldness = Math.max(0.82, 1 - g.time / 1500 * 0.18);
    const leader = g.factions.filter(x => x.alive).sort((a, b) => b.tiles - a.tiles)[0];
    for (const src of own) {
      const prev = g.search(src.id, this.id);
      for (const id of prev.keys()) {
        const t = g.tiles[id];
        if (t.owner === this.id || enRoute.has(id)) continue;
        if (t.capital && g.time < g.diff.grace) continue;
        if (t.owner === 0 && (g.time < g.diff.playerGrace || f.treaty)) continue;
        let legs = 0, sea = false, c = id;
        while (c !== src.id) { const p = prev.get(c); if (p.sea) sea = true; legs++; c = p.id; }
        if (legs > this.p.reach) continue;
        const seaLast = prev.get(id).sea;
        const men = Math.floor(this.spare(src));
        const eff = sea ? Math.floor(men * CONFIG.seaSurvival[f.tier]) : men;
        const pv = g.previewBattle(eff, this.id, t, seaLast);
        if (!pv.win) continue;
        const margin = pv.att / Math.max(1, pv.def);
        if (margin < this.p.margin * g.diff.margin * boldness) continue;
        let value = g.provinceIncome(t) + (t.capital ? 12 : 0) + (t.owner === 0 ? g.diff.playerBias : 0);
        if (t.owner < 0) value += 0.5; // billig ekspansjon
        if (leader && t.owner === leader.id && leader.id !== this.id && leader.ai) value += 1.5;
        const cost = pv.def / g.power(this.id) + (sea ? 15 : 0);
        options.push({ src, t, sea, score: value / (cost + 3) * Math.min(margin, 2.5) / (1 + 0.3 * legs) });
      }
    }
    options.sort((a, b) => b.score - a.score);
    this.used = new Set();
    let n = 0;
    for (const o of options) {
      if (this.used.has(o.src.id) || enRoute.has(o.t.id)) continue;
      // Oppsamlingsbasen sparer troppene til felttogets mål
      if (this.campaign && o.src.id === this.campaign.stage && o.t.id !== this.campaign.target) continue;
      this.used.add(o.src.id);
      // Send bare det som trengs (med margin), resten blir igjen
      const need = o.t.troops * g.power(o.t.owner) * g.defenseFactor(o.t, this.id) / g.power(this.id) /
        (o.sea ? CONFIG.seaSurvival[f.tier] * CONFIG.seaLandingFactor : 1);
      // Store slag: send minst det som trengs med margin, men gjerne mer når basen har mye
      const spare = this.spare(o.src);
      const share = Math.min(spare / o.src.troops, Math.max((need * 1.5 + 4) / Math.max(1, o.src.troops), o.src.troops > 40 ? 0.7 : 0));
      if (Math.floor(o.src.troops * share) < CONFIG.aiMinArmy && share < 1) continue;
      g.sendArmy(o.src.id, o.t.id, this.id, share);
      enRoute.add(o.t.id);
      if (++n >= CONFIG.aiMaxAttacks) break;
    }
  }

  // Hvor mange basen kan avse: hovedstaden holder igjen en vakt etter personligheten
  spare(b) {
    const g = this.game;
    return Math.max(0, b.capital ? b.troops - g.capitalKeep(g.factions[this.id]) : b.troops - 1);
  }

  // Felttog: velg ett mål (helst en fiendtlig hovedstad), samle hæren i en egen base ved siden av,
  // og slå til når styrken holder. Uten et slikt fokus sprer AI-en seg og ingenting avgjøres.
  reinforce(f) {
    const g = this.game;
    const mine = g.bases.filter(t => t.owner === this.id);
    const front = mine.filter(b => g.isFrontier(b));
    if (!front.length) return;
    let best = null;
    for (const st of front) {
      for (const e of g.map.adj.get(st.id)) {
        if (e.sea) continue;
        const t = g.tiles[e.to];
        if (t.owner === this.id || t.owner < 0) continue;
        if (t.capital && g.time < g.diff.grace) continue;
        if (t.owner === 0 && (g.time < g.diff.playerGrace || f.treaty)) continue;
        const def = t.troops * g.power(t.owner) * g.defenseFactor(t, this.id) / g.power(this.id);
        const value = (t.capital ? 6 : 1) * (g.provinceIncome(t) + 2);
        const score = value / (def + 10);
        if (!best || score > best.score) best = { st, t, score };
      }
    }
    // Ingen fiender ved grensen ennå: samle ved fronten mot nøytrale
    const stage = best ? best.st : front[0];
    this.campaign = best ? { stage: stage.id, target: best.t.id } : null;
    const cap = g.capitalOf(f);
    if (cap && stage !== cap) g.setRally(this.id, stage.id); else f.rally = -1;
    // Store bakre styrker flyttes fram, maks to per runde
    const movers = mine.filter(t => t.troops >= CONFIG.aiReinforceMin && !this.used?.has(t.id) &&
      t !== stage && !front.includes(t)).sort((a, b) => b.troops - a.troops).slice(0, 2);
    for (const t of movers) g.sendArmy(t.id, stage.id, this.id, t.capital ? this.spare(t) / t.troops : 0.9);
    // Slå til fra oppsamlingsbasen når den er sterk nok
    if (best) {
      const pv = g.previewBattle(Math.floor(stage.troops) - 1, this.id, best.t);
      if (pv.att > pv.def * this.p.margin * g.diff.margin) g.sendArmy(stage.id, best.t.id, this.id, 0.85);
    }
  }

}
