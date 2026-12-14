// Tegning av kartet på canvas.
import { TERRAIN, NEUTRAL } from './config.js';

const SQRT3 = Math.sqrt(3);

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.size = 20; this.ox = 0; this.oy = 0;
  }

  layout(game, w, h, top, bottom) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    const { cols, rows } = game.map;
    const pad = 6;
    const aw = w - pad * 2, ah = h - top - bottom - pad * 2;
    this.size = Math.min(aw / (SQRT3 * (cols + 0.5)), ah / (1.5 * (rows - 1) + 2));
    const mw = SQRT3 * this.size * (cols + 0.5);
    const mh = this.size * (1.5 * (rows - 1) + 2);
    this.ox = pad + (aw - mw) / 2 + SQRT3 * this.size / 2;
    this.oy = top + pad + (ah - mh) / 2 + this.size;
    for (const t of game.tiles) {
      t.x = this.ox + SQRT3 * this.size * (t.col + 0.5 * (t.row & 1));
      t.y = this.oy + 1.5 * this.size * t.row;
    }
  }

  tileAt(game, x, y) {
    let best = null, bd = Infinity;
    for (const t of game.tiles) {
      const d = (t.x - x) ** 2 + (t.y - y) ** 2;
      if (d < bd) { bd = d; best = t; }
    }
    return bd <= this.size * this.size * 1.1 ? best : null;
  }

  hexPath(ctx, x, y, s) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = Math.PI / 180 * (60 * i - 30);
      const px = x + s * Math.cos(a), py = y + s * Math.sin(a);
      i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    }
    ctx.closePath();
  }

  corner(x, y, s, i) {
    const a = Math.PI / 180 * (60 * i - 30);
    return [x + s * Math.cos(a), y + s * Math.sin(a)];
  }

  draw(game, ui) {
    const ctx = this.ctx, s = this.size;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    // Hav
    const W = this.canvas.width / this.dpr, H = this.canvas.height / this.dpr;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#16456b'); grad.addColorStop(1, '#0d2f4d');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);

    // Bølger på vannruter
    ctx.strokeStyle = 'rgba(255,255,255,0.06)'; ctx.lineWidth = 1;
    for (const t of game.tiles) {
      if (t.land) continue;
      ctx.beginPath();
      ctx.moveTo(t.x - s * 0.35, t.y); ctx.quadraticCurveTo(t.x - s * 0.17, t.y - s * 0.15, t.x, t.y);
      ctx.quadraticCurveTo(t.x + s * 0.17, t.y + s * 0.15, t.x + s * 0.35, t.y);
      ctx.stroke();
    }

    const sel = ui.selected;
    const reach = ui.reach; // Set med ruter som kan nås fra valgt rute

    // Land
    for (const t of game.tiles) {
      if (!t.land) continue;
      const f = t.owner >= 0 ? game.factions[t.owner] : null;
      this.hexPath(ctx, t.x, t.y, s * 0.97);
      ctx.fillStyle = f ? f.color : TERRAIN[t.terrain].color;
      ctx.fill();
      // Terrengskygge
      if (t.terrain === 'forest') { ctx.fillStyle = 'rgba(0,60,0,0.16)'; ctx.fill(); }
      if (t.terrain === 'hills') { ctx.fillStyle = 'rgba(60,30,0,0.14)'; ctx.fill(); }
      if (sel && reach && !reach.has(t.id) && t.id !== sel.id) { ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.fill(); }
      if (t.flash && t.flash.until > game.time) {
        ctx.fillStyle = 'rgba(255,255,255,' + (0.6 * (t.flash.until - game.time)) + ')'; ctx.fill();
      }
      ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 1; ctx.stroke();
    }

    // Grenser mellom ulike eiere
    ctx.lineCap = 'round';
    for (const t of game.tiles) {
      if (!t.land) continue;
      for (let i = 0; i < 6; i++) {
        const nb = t.neighbors[i];
        const nt = nb >= 0 ? game.tiles[nb] : null;
        const other = nt && nt.land ? nt.owner : -2;
        if (other === t.owner) continue;
        if (t.owner < 0 && other !== -2) continue; // nøytral-grense tegnes av eier
        const [x1, y1] = this.corner(t.x, t.y, s * 0.97, i);
        const [x2, y2] = this.corner(t.x, t.y, s * 0.97, (i + 1) % 6);
        ctx.strokeStyle = other === -2 ? 'rgba(240,230,200,0.55)' : (t.owner >= 0 ? game.factions[t.owner].dark : NEUTRAL.dark);
        ctx.lineWidth = other === -2 ? 1.5 : Math.max(2, s * 0.12);
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      }
    }

    // Ikoner og tall
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const t of game.tiles) {
      if (!t.land) continue;
      const iconY = t.y - s * 0.48;
      if (t.capital) this.star(ctx, t.x, iconY, s * 0.22, '#fff4b0');
      else if (t.terrain === 'city') { ctx.fillStyle = 'rgba(40,30,20,0.55)'; ctx.fillRect(t.x - s * 0.15, iconY - s * 0.1, s * 0.12, s * 0.2); ctx.fillRect(t.x + 0.02 * s, iconY - s * 0.16, s * 0.13, s * 0.26); }
      else if (t.terrain === 'hills') { ctx.fillStyle = 'rgba(60,40,20,0.45)'; ctx.beginPath(); ctx.moveTo(t.x - s * 0.22, iconY + s * 0.1); ctx.lineTo(t.x - s * 0.05, iconY - s * 0.12); ctx.lineTo(t.x + s * 0.06, iconY + s * 0.02); ctx.lineTo(t.x + s * 0.12, iconY - s * 0.06); ctx.lineTo(t.x + s * 0.24, iconY + s * 0.1); ctx.fill(); }
      else if (t.terrain === 'forest') { ctx.fillStyle = 'rgba(10,60,20,0.5)'; for (const dx of [-0.11, 0.11]) { ctx.beginPath(); ctx.moveTo(t.x + dx * s, iconY - s * 0.14); ctx.lineTo(t.x + dx * s - s * 0.09, iconY + s * 0.1); ctx.lineTo(t.x + dx * s + s * 0.09, iconY + s * 0.1); ctx.fill(); } }
      const n = Math.floor(t.troops);
      ctx.font = `700 ${Math.round(s * (n >= 100 ? 0.5 : 0.6))}px system-ui, sans-serif`;
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.strokeText(n, t.x, t.y + s * 0.12);
      ctx.fillStyle = t.owner >= 0 ? '#fff' : '#f3efe6';
      ctx.fillText(n, t.x, t.y + s * 0.12);
    }

    // Valgt rute
    if (sel) {
      this.hexPath(ctx, sel.x, sel.y, s * 0.9);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
      ctx.setLineDash([5, 4]); ctx.lineDashOffset = -game.time * 20; ctx.stroke(); ctx.setLineDash([]);
    }

    // Dra-pil
    if (ui.drag && ui.drag.from && ui.drag.x != null) {
      const a = ui.drag.from, tx = ui.drag.hover ? ui.drag.hover.x : ui.drag.x, ty = ui.drag.hover ? ui.drag.hover.y : ui.drag.y;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(tx, ty); ctx.stroke();
      const ang = Math.atan2(ty - a.y, tx - a.x);
      ctx.fillStyle = '#fff'; ctx.beginPath();
      ctx.moveTo(tx, ty); ctx.lineTo(tx - 12 * Math.cos(ang - 0.45), ty - 12 * Math.sin(ang - 0.45));
      ctx.lineTo(tx - 12 * Math.cos(ang + 0.45), ty - 12 * Math.sin(ang + 0.45)); ctx.fill();
      const pv = ui.drag.preview;
      if (pv) {
        ctx.font = '700 13px system-ui, sans-serif';
        const w = ctx.measureText(pv.text).width + 14, bx = tx - w / 2, by = ty - s * 1.25 - 11;
        ctx.fillStyle = pv.win ? '#16a34a' : '#dc2626';
        ctx.beginPath(); ctx.roundRect ? ctx.roundRect(bx, by, w, 22, 8) : ctx.rect(bx, by, w, 22); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.fillText(pv.text, tx, by + 11);
      }
    }

    // Ruter for egne hærer på vei
    ctx.setLineDash([4, 6]); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    for (const a of game.armies) {
      if (a.owner !== 0) continue;
      const p = game.tiles[a.path[a.seg]], q = game.tiles[a.path[a.seg + 1]];
      if (!q) continue;
      ctx.beginPath(); ctx.moveTo(p.x + (q.x - p.x) * a.t, p.y + (q.y - p.y) * a.t);
      for (let i = a.seg + 1; i < a.path.length; i++) ctx.lineTo(game.tiles[a.path[i]].x, game.tiles[a.path[i]].y);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Pågående kamper
    for (const sg of game.sieges) {
      const t = game.tiles[sg.tile], f = game.factions[sg.owner];
      const pulse = 0.5 + 0.5 * Math.sin(game.time * 8);
      this.hexPath(ctx, t.x, t.y, s * 0.9);
      ctx.strokeStyle = f.color; ctx.lineWidth = 2 + pulse * 2; ctx.stroke();
      // Kryssede sverd
      const sx = t.x + s * 0.42, sy = t.y - s * 0.42, r = s * 0.2;
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(sx - r, sy - r); ctx.lineTo(sx + r, sy + r); ctx.moveTo(sx + r, sy - r); ctx.lineTo(sx - r, sy + r); ctx.stroke();
      // Angriperens styrke
      const n = Math.ceil(sg.men), bx = t.x - s * 0.45, by = t.y + s * 0.5, br = Math.max(8, s * 0.3);
      ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fillStyle = f.color; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
      ctx.font = `700 ${Math.round(br * 1.0)}px system-ui, sans-serif`; ctx.fillStyle = '#fff';
      ctx.fillText(n, bx, by);
    }

    // Hærer
    for (const a of game.armies) {
      const p = game.tiles[a.path[a.seg]], q = game.tiles[a.path[a.seg + 1]];
      if (!q) continue;
      const x = p.x + (q.x - p.x) * a.t, y = p.y + (q.y - p.y) * a.t;
      const f = game.factions[a.owner];
      const r = Math.max(7, s * 0.36);
      if (a.sea[a.seg]) {
        // Båt
        ctx.fillStyle = f.dark; ctx.beginPath();
        ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); ctx.lineTo(x + r * 0.6, y + r * 0.6); ctx.lineTo(x - r * 0.6, y + r * 0.6); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(x, y - r * 1.1); ctx.lineTo(x, y - r * 0.05); ctx.lineTo(x + r * 0.7, y - r * 0.05); ctx.fill();
      } else {
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = f.color; ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
      }
      ctx.font = `700 ${Math.round(r * 1.05)}px system-ui, sans-serif`;
      ctx.fillStyle = '#fff'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.strokeText(a.men, x, y + (a.sea[a.seg] ? r * 0.25 : 0));
      ctx.fillText(a.men, x, y + (a.sea[a.seg] ? r * 0.25 : 0));
    }
  }

  star(ctx, x, y, r, color) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const rr = i % 2 ? r * 0.45 : r;
      const a = -Math.PI / 2 + i * Math.PI / 5;
      i ? ctx.lineTo(x + rr * Math.cos(a), y + rr * Math.sin(a)) : ctx.moveTo(x + rr * Math.cos(a), y + rr * Math.sin(a));
    }
    ctx.closePath(); ctx.fillStyle = color; ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 1; ctx.stroke();
  }
}
