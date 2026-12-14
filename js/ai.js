// Enkel, men aggressiv AI som tenker i baser og provinser.
import { CONFIG } from './config.js';

export class AI {
  constructor(game, factionId) {
    this.game = game;
    this.id = factionId;
    this.timer = Math.random() * game.diff.think;
    this.round = 0;
  }

  update(dt) {
    const g = this.game, f = g.factions[this.id];
    if (!f.alive || g.over) return;
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = g.diff.think * (0.7 + Math.random() * 0.6);

    this.adjustBudget(f);
    this.attack(f);
    this.round++;
    if (this.round % CONFIG.aiReinforceEvery === 0) this.reinforce(f);
  }

  adjustBudget(f) {
    const g = this.game;
    // Ligger vi bak teknologisk og har spredning? Satse på forskning.
    const behind = g.maxTier() - f.tier;
    let m = f.baseMilitary ?? (f.baseMilitary = f.military);
    if (behind >= 1 && g.diffusion(f) > 0) m -= 0.2;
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

  attack(f) {
    const g = this.game;
    const own = g.bases.filter(t => t.owner === this.id && t.troops >= CONFIG.aiMinArmy);
    const enRoute = new Set(g.armies.filter(a => a.owner === this.id).map(a => g.dest(a)));
    for (const sg of g.sieges) if (sg.owner === this.id) enRoute.add(sg.tile);
    const options = [];
    for (const src of own) {
      const prev = g.search(src.id, this.id);
      for (const id of prev.keys()) {
        const t = g.tiles[id];
        if (t.owner === this.id || enRoute.has(id)) continue;
        let legs = 0, sea = false, c = id;
        while (c !== src.id) { const p = prev.get(c); if (p.sea) sea = true; legs++; c = p.id; }
        if (legs > CONFIG.aiMaxLegs) continue;
        const seaLast = prev.get(id).sea;
        const men = Math.floor(src.troops) - 1;
        const eff = sea ? Math.floor(men * CONFIG.seaSurvival[f.tier]) : men;
        const pv = g.previewBattle(eff, this.id, t, seaLast);
        if (!pv.win) continue;
        const margin = pv.att / Math.max(1, pv.def);
        if (margin < 1.3) continue;
        let value = g.provinceIncome(t) + (t.capital ? 4 : 0) + (t.owner === 0 ? 0.6 : 0);
        if (t.owner < 0) value += 0.5; // billig ekspansjon
        const cost = pv.def / g.power(this.id) + (sea ? 15 : 0);
        options.push({ src, t, sea, score: value / (cost + 3) * Math.min(margin, 2.5) / (1 + 0.3 * legs) });
      }
    }
    options.sort((a, b) => b.score - a.score);
    this.used = new Set();
    for (const o of options) {
      if (this.used.has(o.src.id)) continue;
      this.used.add(o.src.id);
      // Send bare det som trengs (med margin), resten blir igjen
      const need = o.t.troops * g.power(o.t.owner) * g.defenseFactor(o.t) / g.power(this.id) /
        (o.sea ? CONFIG.seaSurvival[f.tier] * CONFIG.seaLandingFactor : 1);
      const share = Math.min(1, (need * 1.5 + 4) / Math.max(1, o.src.troops));
      if (Math.floor(o.src.troops * share) < CONFIG.aiMinArmy && share < 1) continue;
      g.sendArmy(o.src.id, o.t.id, this.id, share);
      break;
    }
  }

  // Sett samlingspunkt ved fronten der fienden er sterkest, og flytt bakre garnisoner fram
  reinforce(f) {
    const g = this.game;
    const mine = g.bases.filter(t => t.owner === this.id);
    const threatOf = b => g.map.adj.get(b.id).reduce((s, e) => {
      const nb = g.tiles[e.to];
      return s + (nb.owner >= 0 && nb.owner !== this.id ? nb.troops * g.power(nb.owner) + 5 : nb.owner < 0 ? 1 : 0);
    }, 0);
    const front = mine.filter(b => g.isFrontier(b));
    if (!front.length) return;
    const hot = front.slice().sort((a, b) => threatOf(b) - threatOf(a))[0];
    const cap = g.capitalOf(f);
    if (hot && cap && hot !== cap) g.setRally(this.id, hot.id);
    else f.rally = -1;
    // Store bakre styrker flyttes, maks to per runde
    const movers = mine.filter(t => t.troops >= CONFIG.aiReinforceMin && !this.used?.has(t.id) &&
      !front.includes(t)).sort((a, b) => b.troops - a.troops).slice(0, 2);
    for (const t of movers) g.sendArmy(t.id, hot.id, this.id, t.capital ? 0.6 : 0.9);
  }
}
