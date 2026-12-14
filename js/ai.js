// Enkel, men aggressiv AI.
import { TERRAIN, CONFIG } from './config.js';

export class AI {
  constructor(game, factionId) {
    this.game = game;
    this.id = factionId;
    this.timer = Math.random() * game.diff.think;
  }

  update(dt) {
    const g = this.game, f = g.factions[this.id];
    if (!f.alive || g.over) return;
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = g.diff.think * (0.7 + Math.random() * 0.6);

    this.adjustBudget(f);
    this.attack(f);
    this.round = (this.round || 0) + 1;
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
    for (const t of g.tiles) {
      if (t.owner !== this.id) continue;
      mine += t.troops;
      for (const nb of t.landNeighbors) {
        const o = g.tiles[nb].owner;
        if (o >= 0 && o !== this.id) threat += g.tiles[nb].troops * g.power(o);
      }
    }
    if (threat > mine * g.power(this.id) * 1.2) m += 0.2;
    f.military = Math.max(0.2, Math.min(0.85, m));
  }

  attack(f) {
    const g = this.game;
    const own = g.tiles.filter(t => t.owner === this.id && t.troops >= 6);
    const enRoute = new Set(g.armies.filter(a => a.owner === this.id).map(a => a.path[a.path.length - 1]));
    const options = [];
    for (const src of own) {
      const prev = g.search(src.id, this.id);
      for (const id of prev.keys()) {
        const t = g.tiles[id];
        if (t.owner === this.id || enRoute.has(id)) continue;
        // Rekonstruer ruten for lengde og om den går over vann
        let len = 0, sea = false, seaLast = false, c = id;
        while (c !== src.id) { const p = prev.get(c); if (p.sea) { sea = true; if (c === id) seaLast = true; } len++; c = p.id; }
        if (len > 8) continue;
        const men = Math.floor(src.troops) - 1;
        const eff = sea ? Math.floor(men * CONFIG.seaSurvival[f.tier]) : men;
        const pv = g.previewBattle(eff, this.id, t, seaLast);
        if (!pv.win) continue;
        const margin = pv.att / Math.max(1, pv.def);
        if (margin < 1.3) continue;
        let value = TERRAIN[t.terrain].income + (t.capital ? 4 : 0) + (t.owner === 0 ? 0.6 : 0);
        if (t.owner < 0) value += 0.5; // billig ekspansjon
        const cost = pv.def / g.power(this.id) + (sea ? 15 : 0);
        options.push({ src, t, score: value / (cost + 3) * Math.min(margin, 2.5) / (1 + 0.2 * len) });
      }
    }
    options.sort((a, b) => b.score - a.score);
    this.used = new Set();
    let n = 0;
    for (const o of options) {
      if (this.used.has(o.src.id)) continue;
      this.used.add(o.src.id);
      // Send bare det som trengs (med margin), resten blir igjen
      const need = o.t.troops * g.power(o.t.owner) * g.defenseFactor(o.t) / g.power(this.id);
      const share = Math.min(1, (need * 1.6 + 4) / Math.max(1, o.src.troops));
      if (Math.floor(o.src.troops * share) < CONFIG.aiMinArmy && share < 1) continue;
      g.sendArmy(o.src.id, o.t.id, this.id, share);
      if (++n >= 1) break;
    }
  }

  // Flytt tropper fra hovedstaden og baklandet ut til fronten mot fiender
  reinforce(f) {
    const g = this.game;
    const front = g.tiles.filter(t => t.owner === this.id &&
      t.landNeighbors.some(id => { const o = g.tiles[id].owner; return o >= 0 && o !== this.id; }));
    const anyFront = front.length ? front : g.tiles.filter(t => t.owner === this.id && g.isFrontier(t));
    if (!anyFront.length) return;
    // Bare de største bakre styrkene flyttes, maks to per runde
    const movers = g.tiles.filter(t => t.owner === this.id && t.troops >= CONFIG.aiReinforceMin &&
      !this.used?.has(t.id) && !anyFront.includes(t)).sort((a, b) => b.troops - a.troops).slice(0, 2);
    for (const t of movers) {
      // nærmeste frontrute (luftlinje er godt nok her)
      let best = null, bd = Infinity;
      for (const ft of anyFront) {
        const d = Math.abs(ft.q - t.q) + Math.abs(ft.r - t.r) + Math.abs(ft.q + ft.r - t.q - t.r);
        if (d < bd) { bd = d; best = ft; }
      }
      if (best) g.sendArmy(t.id, best.id, this.id, t.capital ? 0.6 : 0.9);
    }
  }
}
