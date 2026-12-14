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
    this.reinforce(f);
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
    const options = [];
    for (const src of own) {
      const targets = src.landNeighbors.map(id => [id, false]);
      if (f.tier >= CONFIG.seaTier) for (const id of src.seaLinks) targets.push([id, true]);
      for (const [id, sea] of targets) {
        const t = g.tiles[id];
        if (t.owner === this.id) continue;
        let men = Math.floor(src.troops) - 1;
        let eff = men;
        if (sea) eff = Math.floor(men * CONFIG.seaSurvival[f.tier]);
        const pv = g.previewBattle(eff, this.id, t, sea);
        if (!pv.win) continue;
        const margin = pv.att / Math.max(1, pv.def);
        if (margin < 1.25) continue;
        let value = TERRAIN[t.terrain].income + (t.capital ? 4 : 0) + (t.owner === 0 ? 0.6 : 0);
        if (t.owner < 0) value += 0.5; // billig ekspansjon
        const cost = pv.def / g.power(this.id) + (sea ? 15 : 0);
        options.push({ src, t, sea, score: value / (cost + 3) * Math.min(margin, 2.5) });
      }
    }
    options.sort((a, b) => b.score - a.score);
    const used = new Set();
    let n = 0;
    for (const o of options) {
      if (used.has(o.src.id)) continue;
      used.add(o.src.id);
      g.sendArmy(o.src.id, o.t.id, this.id, 1);
      if (++n >= 2) break;
    }
  }

  // Flytt tropper fra bakland mot fronten
  reinforce(f) {
    const g = this.game;
    const dist = new Map();
    const q = [];
    for (const t of g.tiles) {
      if (t.owner === this.id && g.isFrontier(t)) { dist.set(t.id, 0); q.push(t.id); }
    }
    for (let i = 0; i < q.length; i++) {
      for (const nb of g.tiles[q[i]].landNeighbors) {
        if (g.tiles[nb].owner === this.id && !dist.has(nb)) { dist.set(nb, dist.get(q[i]) + 1); q.push(nb); }
      }
    }
    for (const t of g.tiles) {
      if (t.owner !== this.id || (dist.get(t.id) ?? 0) === 0 || t.troops < 8) continue;
      const next = t.landNeighbors.find(nb => dist.get(nb) === dist.get(t.id) - 1);
      if (next !== undefined) g.sendArmy(t.id, next, this.id, 0.8);
    }
  }
}
