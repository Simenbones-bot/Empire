// Tegning av kartet på canvas.
//
// Ytelse: alt som ikke endrer seg (hav, kyst, terreng, skog, fjell, hus) tegnes én gang
// til et eget lerret ved layout. Riksfargene og grensene tegnes til et annet lerret som
// bare bygges på nytt når en rute bytter eier. Hver frame tegner da bare to bilder pluss
// det som beveger seg: hærer, kamper, flagg, bølger og partikler.

import { drawSettlement, roadStyle } from './era.js';

const SQRT3 = Math.sqrt(3);
const TAU = Math.PI * 2;
const MAX_PARTICLES = 260;

// ---------- Fargehjelpere ----------
const rgbCache = new Map();
function rgb(hex) {
  let c = rgbCache.get(hex);
  if (!c) {
    const n = parseInt(hex.slice(1), 16);
    c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    rgbCache.set(hex, c);
  }
  return c;
}
const rgba = (hex, a) => { const [r, g, b] = rgb(hex); return `rgba(${r},${g},${b},${a})`; };
function shade(hex, amt) { // amt -1..1, negativ = mørkere
  const [r, g, b] = rgb(hex);
  const f = v => Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt);
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}
function rngFor(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return c;
}

// Naturlige bakkefarger: ukjent land er natur, riker farger det over.
const GROUND = {
  plains: '#a9c46a',
  forest: '#7ea455',
  hills:  '#b9ad7f',
  mountain: '#a39a86',
};
const SAND = '#e6d39b';
const SKIN = '#f0c8a0';

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.size = 20; this.ox = 0; this.oy = 0; this.dpr = 1;
    this.particles = [];
    this.rings = [];
    this.floats = [];
    this.lastNow = performance.now();
    this.game = null;
  }

  layout(game, w, h, top, bottom) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.dpr = dpr; this.W = w; this.H = h;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    const { cols, rows } = game.map;
    const pad = 8;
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
    this.attach(game);
    this.buildBase(game);
    this.terrSig = null;
  }

  // Ny kamp: nullstill effekter og husk eiere/teknologi så vi kan oppdage endringer.
  attach(game) {
    if (this.game === game) return;
    this.game = game;
    this.particles.length = 0; this.rings.length = 0; this.floats.length = 0;
    this.prevOwner = game.tiles.map(t => t.owner);
    this.prevTier = game.factions.map(f => f.tier);
    this.lastGameTime = game.time;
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
    this.hexSub(ctx, x, y, s);
  }
  hexSub(ctx, x, y, s) {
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

  // Myk linje gjennom rutene på en vei
  roadLine(g, game, e) {
    const pts = e.tiles.map(id => game.tiles[id]);
    g.beginPath(); g.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i].x + pts[i + 1].x) / 2, my = (pts[i].y + pts[i + 1].y) / 2;
      g.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
    }
    g.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
  }

  // Veiene følger epoken til rikene de går mellom: grusvei, brostein, jernbane, asfalt
  drawRoads(g, game) {
    const s = this.size, drawn = new Set();
    const tierOf = id => { const o = game.tiles[id].owner; return o >= 0 ? game.factions[o].tier : 0; };
    for (const e of game.map.edges.values()) {
      const key = Math.min(e.from, e.to) + '-' + Math.max(e.from, e.to);
      if (e.seaLink || drawn.has(key)) continue;
      drawn.add(key);
      const style = roadStyle(Math.min(tierOf(e.from), tierOf(e.to)));
      const line = () => this.roadLine(g, game, e);
      if (style === 'dirt') {
        g.strokeStyle = 'rgba(90,62,30,0.35)'; g.lineWidth = s * 0.2; line(); g.stroke();
        g.strokeStyle = 'rgba(232,214,170,0.75)'; g.lineWidth = s * 0.1; line(); g.stroke();
      } else if (style === 'cobble') {
        g.strokeStyle = 'rgba(70,62,52,0.55)'; g.lineWidth = s * 0.24; line(); g.stroke();
        g.strokeStyle = '#b8b1a3'; g.lineWidth = s * 0.16; line(); g.stroke();
        g.strokeStyle = 'rgba(90,82,70,0.55)'; g.lineWidth = s * 0.16; g.setLineDash([s * 0.05, s * 0.07]); line(); g.stroke(); g.setLineDash([]);
      } else if (style === 'rail') {
        g.strokeStyle = 'rgba(80,70,60,0.45)'; g.lineWidth = s * 0.26; line(); g.stroke();
        g.strokeStyle = '#6b4a2b'; g.lineWidth = s * 0.24; g.setLineDash([s * 0.05, s * 0.09]); line(); g.stroke(); g.setLineDash([]);
        g.strokeStyle = '#4b5563'; g.lineWidth = s * 0.15; line(); g.stroke();
        g.strokeStyle = '#8a7a66'; g.lineWidth = s * 0.08; line(); g.stroke();
      } else {
        g.strokeStyle = 'rgba(20,20,20,0.35)'; g.lineWidth = s * 0.3; line(); g.stroke();
        g.strokeStyle = '#4a4d52'; g.lineWidth = s * 0.24; line(); g.stroke();
        g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = Math.max(1, s * 0.035); g.setLineDash([s * 0.12, s * 0.12]); line(); g.stroke(); g.setLineDash([]);
      }
    }
  }

  // ---------- Statisk lag: hav, kyst og terreng ----------
  buildBase(game) {
    const { W, H, dpr } = this, s = this.size;
    const c = this.base = makeCanvas(W * dpr, H * dpr);
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Dyphav
    const og = g.createRadialGradient(W / 2, H * 0.48, 0, W / 2, H * 0.48, Math.max(W, H) * 0.8);
    og.addColorStop(0, '#1d6189'); og.addColorStop(0.6, '#134466'); og.addColorStop(1, '#0a2540');
    g.fillStyle = og; g.fillRect(0, 0, W, H);
    // Svake strømmer i havet
    const rnd = rngFor(game.map.starts[0] + 17);
    g.lineCap = 'round';
    for (let i = 0; i < 70; i++) {
      const x = rnd() * W, y = rnd() * H, l = s * (0.4 + rnd() * 0.9);
      g.strokeStyle = `rgba(160,215,240,${0.03 + rnd() * 0.05})`; g.lineWidth = 1 + rnd();
      g.beginPath(); g.moveTo(x - l, y); g.quadraticCurveTo(x, y - l * 0.25, x + l, y); g.stroke();
    }

    const land = game.tiles.filter(t => t.land);
    const landPath = new Path2D();
    for (const t of land) this.hexSub(landPath, t.x, t.y, s * 1.01);

    // Grunt vann, skum og strand som myke lag rundt landet
    g.lineJoin = 'round';
    const layers = [
      [s * 2.2, 'rgba(70,170,200,0.10)'],
      [s * 1.4, 'rgba(80,185,210,0.16)'],
      [s * 0.85, 'rgba(100,200,215,0.24)'],
      [s * 0.48, 'rgba(150,225,230,0.38)'],
      [s * 0.34, 'rgba(255,255,255,0.55)'],
      [s * 0.22, SAND],
    ];
    for (const [w, col] of layers) { g.strokeStyle = col; g.lineWidth = w; g.stroke(landPath); }

    // Bakke
    for (const t of land) {
      const r = rngFor(t.id + 1);
      this.hexPath(g, t.x, t.y, s * 1.01);
      g.fillStyle = shade(GROUND[t.terrain], (r() - 0.5) * 0.1);
      g.fill();
    }
    // Tekstur: gresstuster og flekker
    for (const t of land) {
      const r = rngFor(t.id * 7 + 3);
      for (let i = 0; i < 9; i++) {
        const a = r() * TAU, d = Math.sqrt(r()) * s * 0.8;
        const x = t.x + Math.cos(a) * d, y = t.y + Math.sin(a) * d * 0.9;
        g.fillStyle = r() < 0.5 ? 'rgba(255,255,220,0.10)' : 'rgba(40,60,10,0.10)';
        g.beginPath(); g.ellipse(x, y, s * (0.06 + r() * 0.1), s * (0.04 + r() * 0.05), 0, 0, TAU); g.fill();
      }
    }
    // Strand rundt kysten (innsiden av landet)
    g.save(); g.clip(landPath);
    for (const t of land) {
      for (let i = 0; i < 6; i++) {
        const nb = t.neighbors[i];
        if (nb >= 0 && game.tiles[nb].land) continue;
        const [x1, y1] = this.corner(t.x, t.y, s * 1.01, i);
        const [x2, y2] = this.corner(t.x, t.y, s * 1.01, (i + 1) % 6);
        g.strokeStyle = SAND; g.lineWidth = s * 0.26;
        g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
        g.strokeStyle = 'rgba(230,211,155,0.45)'; g.lineWidth = s * 0.5;
        g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
      }
    }
    // Lys fra nordvest
    const sh = g.createLinearGradient(0, 0, W, H);
    sh.addColorStop(0, 'rgba(255,250,220,0.14)'); sh.addColorStop(0.5, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(20,10,0,0.14)');
    g.fillStyle = sh; g.fillRect(0, 0, W, H);
    g.restore();

    // Diskret rutenett
    g.strokeStyle = 'rgba(50,40,10,0.13)'; g.lineWidth = 1;
    for (const t of land) { this.hexPath(g, t.x, t.y, s); g.stroke(); }

    // Provinsgrenser: tynne stiplede linjer mellom provinser
    g.strokeStyle = 'rgba(60,40,15,0.45)'; g.lineWidth = Math.max(1, s * 0.07);
    g.setLineDash([s * 0.16, s * 0.14]);
    g.beginPath();
    for (const t of land) {
      for (let i = 0; i < 6; i++) {
        const nb = t.neighbors[i];
        if (nb < 0 || !game.tiles[nb].land || game.tiles[nb].prov === t.prov || nb < t.id) continue;
        const [x1, y1] = this.corner(t.x, t.y, s * 1.01, i);
        const [x2, y2] = this.corner(t.x, t.y, s * 1.01, (i + 1) % 6);
        g.moveTo(x1, y1); g.lineTo(x2, y2);
      }
    }
    g.stroke(); g.setLineDash([]);

    // Sjøruter som stiplede linjer over vannet (veiene på land tegnes etter epoke i buildTerritory)
    const drawn = new Set();
    for (const e of game.map.edges.values()) {
      const key = Math.min(e.from, e.to) + '-' + Math.max(e.from, e.to);
      if (!e.seaLink || drawn.has(key)) continue;
      drawn.add(key);
      g.strokeStyle = 'rgba(235,248,255,0.35)'; g.lineWidth = Math.max(1, s * 0.07);
      g.setLineDash([s * 0.12, s * 0.22]); this.roadLine(g, game, e); g.stroke(); g.setLineDash([]);
    }

    // Pynt: skog, fjell, hus og åkre. Sortert etter y så ting foran dekker ting bak.
    const props = [];
    for (const t of land) this.collectProps(t, props);
    props.sort((a, b) => a.y - b.y);
    for (const p of props) p.draw(g);

    // Kystlinje som vi lar skummet «puste» langs hver frame
    this.coastPath = new Path2D();
    for (const t of land) {
      for (let i = 0; i < 6; i++) {
        const nb = t.neighbors[i];
        if (nb >= 0 && game.tiles[nb].land) continue;
        const [x1, y1] = this.corner(t.x, t.y, s * 1.01, i);
        const [x2, y2] = this.corner(t.x, t.y, s * 1.01, (i + 1) % 6);
        this.coastPath.moveTo(x1, y1); this.coastPath.lineTo(x2, y2);
      }
    }
    // Glimt i vannet
    this.sparkles = [];
    const r2 = rngFor(game.map.starts[1] + 5);
    for (const t of game.tiles) {
      if (t.land) continue;
      for (let k = 0; k < 2; k++) {
        this.sparkles.push({ x: t.x + (r2() - 0.5) * s * 1.4, y: t.y + (r2() - 0.5) * s * 1.2, p: r2() * TAU, l: s * (0.12 + r2() * 0.16), v: 0.6 + r2() * 0.8 });
      }
    }
    for (let i = 0; i < 40; i++) this.sparkles.push({ x: r2() * W, y: r2() * H, p: r2() * TAU, l: s * (0.1 + r2() * 0.15), v: 0.5 + r2() * 0.6 });
    this.clouds = Array.from({ length: 4 }, (_, i) => ({ x: r2() * W, y: r2() * H, sc: 0.8 + r2() * 0.8, v: 4 + r2() * 5 + i }));
    if (!this.cloudSprite) this.cloudSprite = this.makeCloud();
  }

  collectProps(t, props) {
    const s = this.size, r = rngFor(t.id * 13 + 5);
    const spot = (minD, maxD) => {
      // Hold pynten unna midten av basene, der borg, flagg og troppetall står
      for (let k = 0; k < 8; k++) {
        const a = r() * TAU, d = minD + r() * (maxD - minD);
        const x = t.x + Math.cos(a) * d * s, y = t.y + Math.sin(a) * d * s * 0.85;
        if (t.base && Math.abs(x - t.x) < s * 0.55 && y > t.y - s * 0.9) continue;
        return [x, y];
      }
      if (t.base) return null;
      return [t.x + (r() - 0.5) * s * 0.9, t.y - s * (0.3 + r() * 0.3)];
    };
    const put = (pt, fn) => { if (pt) props.push({ y: pt[1], draw: g => fn(g, pt[0], pt[1]) }); };
    if (t.base) return; // basene tegnes levende etter eierens teknologinivå (se era.js)
    if (t.terrain === 'forest') {
      const n = 6 + Math.floor(r() * 3);
      for (let i = 0; i < n; i++) {
        const h = s * (0.32 + r() * 0.14), pine = r() < 0.55, tone = r();
        put(spot(0.15, 0.78), (g, x, y) => drawTree(g, x, y, h, pine, tone));
      }
    } else if (t.terrain === 'hills') {
      const n = 2 + Math.floor(r() * 2);
      for (let i = 0; i < n; i++) {
        const h = s * (0.32 + r() * 0.16), w = h * (1.3 + r() * 0.4);
        put(spot(0.1, 0.6), (g, x, y) => drawMountain(g, x, y, w, h, false));
      }
    } else if (t.terrain === 'mountain') {
      const n = 2 + Math.floor(r() * 2);
      for (let i = 0; i < n; i++) {
        const h = s * (0.6 + r() * 0.3), w = h * (1.0 + r() * 0.3);
        put(spot(0.05, 0.55), (g, x, y) => drawMountain(g, x, y, w, h, true));
      }
    } else {
      // Sletter: åkre som viser at her er det rikt
      const nf = 1 + Math.floor(r() * 2);
      for (let i = 0; i < nf; i++) {
        const pt = spot(0.15, 0.6), w = s * (0.35 + r() * 0.2), ang = (r() - 0.5) * 0.8, col = r() < 0.6 ? '#d8c46a' : '#9cbc5a';
        if (pt) props.push({ y: pt[1] - s, draw: g => drawField(g, pt[0], pt[1], w, ang, col) });
      }
      if (r() < 0.6) {
        const h = s * (0.22 + r() * 0.08), tone = r();
        put(spot(0.4, 0.8), (g, x, y) => drawTree(g, x, y, h, false, tone));
      }
    }
  }

  makeCloud() {
    const c = makeCanvas(256, 160), g = c.getContext('2d');
    const r = rngFor(99);
    for (let i = 0; i < 7; i++) {
      const x = 50 + r() * 156, y = 50 + r() * 60, rad = 30 + r() * 40;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, 'rgba(0,0,0,0.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 256, 160);
    }
    return c;
  }

  // ---------- Riker og grenser (bygges kun når eierskap endrer seg) ----------
  buildTerritory(game) {
    const { W, H, dpr } = this, s = this.size;
    if (!this.terr || this.terr.width !== Math.round(W * dpr) || this.terr.height !== Math.round(H * dpr)) this.terr = makeCanvas(W * dpr, H * dpr);
    const g = this.terr.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.terr.width, this.terr.height);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.lineCap = 'round'; g.lineJoin = 'round';
    this.drawRoads(g, game);
    for (const t of game.tiles) {
      if (!t.land || t.owner < 0) continue;
      const f = game.factions[t.owner];
      this.hexPath(g, t.x, t.y, s * 1.01);
      g.fillStyle = rgba(f.color, 0.34); g.fill();
      // Indre glød langs grensen
      g.save(); g.clip();
      for (let i = 0; i < 6; i++) {
        const nb = t.neighbors[i];
        const other = nb >= 0 && game.tiles[nb].land ? game.tiles[nb].owner : -2;
        if (other === t.owner) continue;
        const [x1, y1] = this.corner(t.x, t.y, s * 1.01, i);
        const [x2, y2] = this.corner(t.x, t.y, s * 1.01, (i + 1) % 6);
        g.strokeStyle = rgba(f.color, 0.35); g.lineWidth = s * 0.7;
        g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
        g.strokeStyle = rgba(f.color, 0.95); g.lineWidth = s * 0.26;
        g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
      }
      g.restore();
    }
    // Tynn mørk kant mellom riker
    for (const t of game.tiles) {
      if (!t.land || t.owner < 0) continue;
      const f = game.factions[t.owner];
      for (let i = 0; i < 6; i++) {
        const nb = t.neighbors[i];
        const other = nb >= 0 && game.tiles[nb].land ? game.tiles[nb].owner : -2;
        if (other === t.owner) continue;
        const [x1, y1] = this.corner(t.x, t.y, s * 1.01, i);
        const [x2, y2] = this.corner(t.x, t.y, s * 1.01, (i + 1) % 6);
        g.strokeStyle = rgba(f.dark, 0.9); g.lineWidth = Math.max(1.2, s * 0.05);
        g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
      }
    }
  }

  territorySig(game) {
    let h = 7;
    for (const t of game.tiles) h = (Math.imul(h, 31) + t.owner + 3) | 0;
    for (const f of game.factions) h = (Math.imul(h, 31) + f.tier) | 0;
    return h;
  }

  // ---------- Hendelser som gir effekter ----------
  detect(game) {
    for (const t of game.bases) {
      const prev = this.prevOwner[t.id];
      if (prev !== t.owner) {
        this.prevOwner[t.id] = t.owner;
        if (t.owner >= 0) this.captureFx(t, game.factions[t.owner]);
      }
    }
    // Feltslag på veiene
    for (const fx of game.fx) {
      if (fx.kind === 'coin') {
        // En karavane kom fram med gull
        const t = game.tiles[fx.tile];
        this.floats.push({ x: t.x + (Math.random() - 0.5) * this.size * 0.4, y: t.y - this.size * 0.55, text: `+${fx.amount} 🪙`, color: '#fde68a', age: 0, life: 1.3, small: true });
        continue;
      }
      const a = game.tiles[fx.from], b = game.tiles[fx.tile];
      const x = a.x + (b.x - a.x) * fx.t, y = a.y + (b.y - a.y) * fx.t;
      this.rings.push({ x, y, color: '#ffd36b', age: 0, life: 0.7, r0: this.size * 0.2, r1: this.size * 1.2 });
      for (let i = 0; i < 16; i++) {
        const an = Math.random() * TAU, v = this.size * (1.5 + Math.random() * 2.5);
        this.spawn({ kind: 'spark', x, y, vx: Math.cos(an) * v, vy: Math.sin(an) * v, g: this.size * 3, life: 0.4 + Math.random() * 0.3, size: Math.max(1, this.size * 0.06), color: Math.random() < 0.5 ? '#ffd36b' : '#fff3c4' });
      }
      for (let i = 0; i < 4; i++) this.spawn({ kind: 'smoke', x: x + (Math.random() - 0.5) * this.size * 0.6, y, vx: 0, vy: -this.size * 0.5, life: 1.3, size: this.size * 0.15, color: '#b8a98f' });
    }
    game.fx.length = 0;
    for (const f of game.factions) {
      if (f.tier !== this.prevTier[f.id]) {
        this.prevTier[f.id] = f.tier;
        const cap = game.capitalOf(f);
        if (cap) this.techFx(cap);
      }
    }
  }

  captureFx(t, f) {
    this.rings.push({ x: t.x, y: t.y, color: f.color, age: 0, life: 0.8, r0: this.size * 0.3, r1: this.size * 1.4 });
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * TAU, v = this.size * (1.5 + Math.random() * 2.5);
      this.spawn({ kind: 'confetti', x: t.x, y: t.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - this.size * 2, g: this.size * 6,
        life: 0.8 + Math.random() * 0.5, size: this.size * 0.09, color: Math.random() < 0.6 ? f.color : '#fff', rot: Math.random() * TAU });
    }
  }

  techFx(t) {
    this.rings.push({ x: t.x, y: t.y, color: '#ffe27a', age: 0, life: 1.3, r0: this.size * 0.2, r1: this.size * 2.6 });
    for (let i = 0; i < 18; i++) {
      const a = Math.random() * TAU, v = this.size * (0.8 + Math.random() * 1.6);
      this.spawn({ kind: 'star', x: t.x, y: t.y - this.size * 0.3, vx: Math.cos(a) * v, vy: Math.sin(a) * v - this.size, g: -this.size * 0.5,
        life: 1 + Math.random() * 0.6, size: this.size * (0.08 + Math.random() * 0.08), color: '#ffe27a' });
    }
  }

  // Tekst som stiger opp fra en base (f.eks. «+4.5 💰» når du tar den)
  floatText(t, text, color) {
    this.floats.push({ x: t.x, y: t.y - this.size * 0.9, text, color, age: 0, life: 1.8 });
  }

  spawn(p) {
    if (this.particles.length >= MAX_PARTICLES) return;
    p.age = 0; this.particles.push(p);
  }

  updateParticles(dt) {
    const ps = this.particles;
    let j = 0;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      p.age += dt;
      if (p.age >= p.life) continue;
      p.vy += (p.g || 0) * dt;
      if (p.drag) { p.vx *= 1 - p.drag * dt; p.vy *= 1 - p.drag * dt; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      ps[j++] = p;
    }
    ps.length = j;
    let k = 0;
    for (const r of this.rings) { r.age += dt; if (r.age < r.life) this.rings[k++] = r; }
    this.rings.length = k;
  }

  drawParticles(ctx) {
    for (const p of this.particles) {
      const u = p.age / p.life;
      if (p.kind === 'smoke') {
        ctx.globalAlpha = (1 - u) * 0.45;
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1 + u * 1.8), 0, TAU); ctx.fill();
      } else if (p.kind === 'spark') {
        ctx.globalAlpha = 1 - u;
        ctx.strokeStyle = p.color; ctx.lineWidth = p.size;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.04, p.y - p.vy * 0.04); ctx.stroke();
      } else if (p.kind === 'confetti') {
        ctx.globalAlpha = 1 - u * u;
        ctx.fillStyle = p.color;
        const w = p.size * 2, h = p.size * Math.abs(Math.cos(p.rot + p.age * 9)) * 1.2 + 0.5;
        ctx.fillRect(p.x - w / 2, p.y - h / 2, w, h);
      } else if (p.kind === 'star') {
        ctx.globalAlpha = 1 - u;
        ctx.fillStyle = p.color;
        sparkle(ctx, p.x, p.y, p.size * (1 + Math.sin(p.age * 12) * 0.3));
      } else { // dust, wake
        ctx.globalAlpha = (1 - u) * (p.kind === 'wake' ? 0.7 : 0.35);
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1 + u), 0, TAU); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  // ---------- Hver frame ----------
  draw(game, ui) {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.lastNow) / 1000); this.lastNow = now;
    const rt = now / 1000;                         // sanntid for omgivelser (vann, flagg)
    const live = game.time !== this.lastGameTime;  // går spillet (ikke pause)?
    const gdt = game.time - this.lastGameTime; this.lastGameTime = game.time;
    this.attach(game);
    this.detect(game);
    this.updateParticles(dt);

    const ctx = this.ctx, s = this.size, { W, H, dpr } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.base, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';

    // Glitrende vann og pustende skum
    ctx.strokeStyle = '#e6f7ff'; ctx.lineWidth = 1.2;
    for (const sp of this.sparkles) {
      const a = Math.sin(rt * sp.v + sp.p);
      if (a < 0.35) continue;
      ctx.globalAlpha = (a - 0.35) * 0.5;
      const dx = Math.sin(rt * 0.4 + sp.p) * s * 0.1;
      ctx.beginPath(); ctx.moveTo(sp.x - sp.l + dx, sp.y); ctx.quadraticCurveTo(sp.x + dx, sp.y - sp.l * 0.35, sp.x + sp.l + dx, sp.y); ctx.stroke();
    }
    ctx.globalAlpha = 0.18 + 0.12 * Math.sin(rt * 1.3);
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = s * (0.5 + 0.12 * Math.sin(rt * 1.3));
    ctx.stroke(this.coastPath);
    ctx.globalAlpha = 1;

    // Riker
    const sig = this.territorySig(game);
    if (sig !== this.terrSig) { this.terrSig = sig; this.buildTerritory(game); }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.terr, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Skyskygger som glir over kartet
    for (const c of this.clouds) {
      const cw = 256 * c.sc * s / 22, ch = 160 * c.sc * s / 22;
      const x = ((c.x + rt * c.v) % (W + cw * 2)) - cw;
      ctx.globalAlpha = 0.13;
      ctx.drawImage(this.cloudSprite, x, c.y - ch / 2, cw, ch);
    }
    ctx.globalAlpha = 1;

    const sel = ui.selected, reach = ui.reach;

    // Mørklegg ruter man ikke kan nå fra valgt rute, og pulser mulige mål
    if (sel && reach) {
      const dim = new Path2D(), mine = new Path2D();
      for (const t of game.tiles) {
        if (!t.land) continue;
        if (t.prov === sel.id) this.hexSub(mine, t.x, t.y, s * 1.01);
        else if (!reach.has(t.prov)) this.hexSub(dim, t.x, t.y, s * 1.01);
      }
      ctx.fillStyle = 'rgba(5,15,30,0.4)'; ctx.fill(dim);
      ctx.fillStyle = `rgba(255,255,255,${0.1 + 0.06 * Math.sin(rt * 5)})`; ctx.fill(mine);
      ctx.strokeStyle = `rgba(255,255,255,${0.45 + 0.25 * Math.sin(rt * 5)})`; ctx.lineWidth = 2.5;
      ctx.setLineDash([5, 5]); ctx.lineDashOffset = -rt * 12;
      for (const id of reach) {
        const t = game.tiles[id];
        ctx.beginPath(); ctx.arc(t.x, t.y, s * 0.85, 0, TAU); ctx.stroke();
      }
      ctx.setLineDash([]);
    } else if (ui.inspect) {
      const mine = new Path2D();
      for (const t of game.tiles) if (t.land && t.prov === ui.inspect.id) this.hexSub(mine, t.x, t.y, s * 1.01);
      ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fill(mine);
    }

    // Blink når en rute byttes eller et angrep slås tilbake
    for (const t of game.tiles) {
      if (!t.flash || t.flash.until <= game.time) continue;
      this.hexPath(ctx, t.x, t.y, s);
      ctx.fillStyle = rgba(t.flash.color, Math.min(0.7, (t.flash.until - game.time) * 1.2)); ctx.fill();
    }
    for (const r of this.rings) {
      const u = r.age / r.life, e = 1 - (1 - u) ** 3;
      ctx.globalAlpha = 1 - u;
      ctx.strokeStyle = r.color; ctx.lineWidth = s * 0.16 * (1 - u) + 1;
      ctx.beginPath(); ctx.arc(r.x, r.y, r.r0 + (r.r1 - r.r0) * e, 0, TAU); ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Handel: gullstiplede veier for dine handelsruter, og karavaner som går fram og tilbake
    if (game.routes && game.routes.length) {
      ctx.lineWidth = Math.max(1.5, s * 0.1);
      ctx.setLineDash([s * 0.08, s * 0.22]); ctx.lineDashOffset = -rt * s * 0.4;
      for (const r of game.routes) {
        if (!r.owners.includes(0)) continue;
        const path = game.edge(r.a, r.b).tiles;
        ctx.strokeStyle = r.blocked ? 'rgba(239,68,68,0.55)' : r.foreign ? 'rgba(253,230,138,0.95)' : 'rgba(250,204,21,0.75)';
        ctx.beginPath();
        path.forEach((id, i) => { const t = game.tiles[id]; i ? ctx.lineTo(t.x, t.y) : ctx.moveTo(t.x, t.y); });
        ctx.stroke();
      }
      ctx.setLineDash([]);
      for (const r of game.routes) {
        const path = game.edge(r.a, r.b).tiles;
        if (r.blocked) {
          if (!r.owners.includes(0)) continue;
          const m = game.tiles[path[Math.floor(path.length / 2)]];
          drawChip(ctx, m.x, m.y, '✕', '#b91c1c', Math.max(8, s * 0.3));
          continue;
        }
        // Posisjon langs veien: 0→1 fram, 1→2 tilbake
        const ph = r.phase < 1 ? r.phase : 2 - r.phase;
        const u = ph * (path.length - 1), i = Math.min(path.length - 2, Math.floor(u)), k = u - i;
        const p = game.tiles[path[i]], q = game.tiles[path[i + 1]];
        const x = p.x + (q.x - p.x) * k, y = p.y + (q.y - p.y) * k;
        const dir = (r.phase < 1 ? q.x - p.x : p.x - q.x) >= 0 ? 1 : -1;
        const f = game.factions[r.phase < 1 ? r.owners[0] : r.owners[1]];
        drawCaravan(ctx, x, y + s * 0.12, s * 0.55, f, dir, game.time * 6 + r.a);
      }
    }

    // Ruter for egne hærer på vei
    ctx.lineWidth = Math.max(1.5, s * 0.08); ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.setLineDash([s * 0.18, s * 0.22]); ctx.lineDashOffset = -rt * s * 0.8;
    for (const a of game.armies) {
      if (a.owner !== 0) continue;
      const p = game.tiles[a.path[a.seg]], q = game.tiles[a.path[a.seg + 1]];
      if (!q) continue;
      ctx.beginPath(); ctx.moveTo(p.x + (q.x - p.x) * a.t, p.y + (q.y - p.y) * a.t);
      for (let i = a.seg + 1; i < a.path.length; i++) ctx.lineTo(game.tiles[a.path[i]].x, game.tiles[a.path[i]].y);
      for (let l = a.leg + 1; l < a.route.length - 1; l++) {
        for (const id of game.edge(a.route[l], a.route[l + 1]).tiles) ctx.lineTo(game.tiles[id].x, game.tiles[id].y);
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
    for (const a of game.armies) {
      if (a.owner !== 0) continue;
      const d = game.tiles[game.dest(a)];
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(d.x, d.y, s * (0.45 + 0.08 * Math.sin(rt * 6)), 0, TAU); ctx.stroke();
    }

    // Baser: utseendet følger eierens teknologinivå (hytter → borg → fabrikker → tårn)
    const order = game.bases.slice().sort((a, b) => a.y - b.y);
    for (const t of order) {
      const f = t.owner >= 0 ? game.factions[t.owner] : NEUTRAL_F;
      const tier = t.owner >= 0 ? f.tier : 0;
      const kind = t.capital ? 'capital' : t.base.type;
      const out = drawSettlement(ctx, t.x, t.y, s, kind, tier, f, rt + t.id);
      if (out.castle) drawCastle(ctx, t.x, t.y - s * 0.12, s * (t.capital ? 0.82 : 0.66), f, rt + t.id, t.capital);
      else drawFlag(ctx, out.flag[0], out.flag[1], out.flag[2] / 0.75, f, rt + t.id, t.capital);
      if (live) for (const [sx, sy] of out.smoke) {
        if (Math.random() < gdt * 5) this.spawn({ kind: 'smoke', x: sx, y: sy, vx: s * (0.15 + Math.random() * 0.2), vy: -s * 0.5, life: 1.6, size: s * 0.07, color: '#6b6b6b' });
      }
    }
    // Samlingspunkt
    const rally = game.player.ai ? -1 : game.player.rally;
    if (rally >= 0) {
      const t = game.tiles[rally];
      ctx.strokeStyle = `rgba(243,201,105,${0.6 + 0.3 * Math.sin(rt * 4)})`; ctx.lineWidth = 2.5;
      ctx.setLineDash([3, 4]); ctx.lineDashOffset = rt * 8;
      ctx.beginPath(); ctx.arc(t.x, t.y, s * 0.95, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      ctx.font = `${Math.round(s * 0.55)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f3c969'; ctx.fillText('⚑', t.x - s * 0.72, t.y - s * 0.62);
    }

    // Fiendtlige hærer på vei mot dine baser: rød stiplet rute og et varsel på målet
    const threatened = new Map();
    ctx.lineWidth = Math.max(1.5, s * 0.07); ctx.strokeStyle = 'rgba(248,113,113,0.75)';
    ctx.setLineDash([s * 0.14, s * 0.2]); ctx.lineDashOffset = -rt * s * 0.8;
    for (const a of game.armies) {
      if (a.owner === 0) continue;
      const dest = game.tiles[game.dest(a)];
      if (dest.owner !== 0) continue;
      threatened.set(dest.id, (threatened.get(dest.id) || 0) + a.men);
      const p = game.tiles[a.path[a.seg]], q = game.tiles[a.path[a.seg + 1]];
      if (!q) continue;
      ctx.beginPath(); ctx.moveTo(p.x + (q.x - p.x) * a.t, p.y + (q.y - p.y) * a.t);
      for (let i = a.seg + 1; i < a.path.length; i++) ctx.lineTo(game.tiles[a.path[i]].x, game.tiles[a.path[i]].y);
      for (let l = a.leg + 1; l < a.route.length - 1; l++) {
        for (const id of game.edge(a.route[l], a.route[l + 1]).tiles) ctx.lineTo(game.tiles[id].x, game.tiles[id].y);
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
    for (const [id, men] of threatened) {
      const t = game.tiles[id], pulse = 0.5 + 0.5 * Math.sin(rt * 7);
      ctx.strokeStyle = `rgba(248,113,113,${0.5 + pulse * 0.5})`; ctx.lineWidth = 2 + pulse * 1.5;
      ctx.beginPath(); ctx.arc(t.x, t.y, s * (0.92 + pulse * 0.08), 0, TAU); ctx.stroke();
      drawChip(ctx, t.x + s * 0.72, t.y - s * 0.72, `⚠ ${Math.round(men)}`, '#dc2626', Math.max(9, s * 0.36));
    }

    // Troppetall
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const besieged = new Set(game.sieges.map(sg => sg.tile));
    for (const t of game.bases) {
      if (besieged.has(t.id)) continue;
      const n = Math.floor(t.troops);
      const f = t.owner >= 0 ? game.factions[t.owner] : null;
      const y = t.y + s * 0.42;
      drawBadge(ctx, t.x, y, n, Math.max(9, s * 0.42),
        f ? f.color : 'rgba(35,30,22,0.62)', f ? f.dark : 'rgba(255,255,255,0.25)', t.owner === 0 && sel === t);
    }

    // Kamper: røyk, gnister, angriperne og deres styrke
    for (const sg of game.sieges) {
      const t = game.tiles[sg.tile], f = game.factions[sg.owner];
      const pulse = 0.5 + 0.5 * Math.sin(rt * 8);
      this.hexPath(ctx, t.x, t.y, s * 0.94);
      ctx.strokeStyle = f.color; ctx.lineWidth = 2 + pulse * 2.5; ctx.stroke();
      ctx.fillStyle = `rgba(255,80,40,${0.08 + pulse * 0.08})`; ctx.fill();
      if (live) {
        const intensity = Math.min(3, 0.6 + sg.men / 15);
        if (Math.random() < gdt * 14 * intensity) {
          const cx = t.x + (Math.random() - 0.5) * s * 0.9, cy = t.y + (Math.random() - 0.5) * s * 0.6;
          for (let i = 0; i < 3; i++) {
            const a = Math.random() * TAU, v = s * (1 + Math.random() * 2);
            this.spawn({ kind: 'spark', x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: s * 3, life: 0.25 + Math.random() * 0.2, size: Math.max(1, s * 0.05), color: Math.random() < 0.5 ? '#ffd36b' : '#fff3c4' });
          }
          this.spawn({ kind: 'smoke', x: cx, y: cy, vx: (Math.random() - 0.5) * s * 0.3, vy: -s * 0.6, life: 1.1, size: s * 0.12, color: game.factions[sg.owner].tier >= 3 ? '#cfcfcf' : '#b8a98f' });
        }
      }
      const dOwner = t.owner >= 0 ? game.factions[t.owner] : null;
      drawVersus(ctx, t.x, t.y + s * 0.42, Math.ceil(sg.men), Math.floor(t.troops), Math.max(9, s * 0.4),
        f.color, dOwner ? dOwner.color : '#57534e');
    }

    // Marked: en gullmynt med nivået ved byen
    for (const t of game.bases) {
      if (!t.market) continue;
      const x = t.x - s * 0.62, y = t.y - s * 0.5, r = Math.max(6, s * 0.2);
      ctx.fillStyle = '#facc15'; ctx.strokeStyle = '#7c5a10'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#5b3d07'; ctx.font = `900 ${Math.round(r * 1.2)}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(t.market), x, y + r * 0.08);
    }

    // Hærer på marsj (sortert så de som står lenger ned tegnes sist)
    const list = [];
    for (let i = 0; i < game.armies.length; i++) {
      const a = game.armies[i];
      const p = game.tiles[a.path[a.seg]], q = game.tiles[a.path[a.seg + 1]];
      if (!q) continue;
      const x = p.x + (q.x - p.x) * a.t, y = p.y + (q.y - p.y) * a.t;
      // Hærer fra samme rike som står tett, tegnes som én figur med samlet tall
      const near = list.find(o => o.a.owner === a.owner && !o.sea === !a.sea[a.seg] && (o.x - x) ** 2 + (o.y - y) ** 2 < (s * 0.6) ** 2);
      if (near) { near.men += a.men; continue; }
      list.push({ a, i, p, q, x, y, men: a.men, sea: a.sea[a.seg] });
    }
    list.sort((u, v) => u.y - v.y);
    for (const { a, i, p, q, x, y, men } of list) {
      const f = game.factions[a.owner];
      const dir = q.x >= p.x ? 1 : -1;
      const h = s * 0.82;
      const sea = a.sea[a.seg];
      if (sea) {
        drawShip(ctx, x, y + s * 0.2, s * 0.9, f, f.tier, rt + i, dir);
        if (live && Math.random() < gdt * 10) this.spawn({ kind: 'wake', x: x - dir * s * 0.35, y: y + s * 0.2, vx: -dir * s * 0.2, vy: 0, life: 1, size: s * 0.05, color: '#ffffff' });
        if (live && f.tier >= 4 && Math.random() < gdt * 6) this.spawn({ kind: 'smoke', x: x - dir * s * 0.05, y: y - s * 0.45, vx: -dir * s * 0.3, vy: -s * 0.5, life: 1.2, size: s * 0.07, color: '#5b5b5b' });
      } else {
        const phase = game.time * 9 + i;
        const n = men < 40 ? 1 : 2;
        const ux = (q.x - p.x), uy = (q.y - p.y), ul = Math.hypot(ux, uy) || 1;
        const bx = -ux / ul * s * 0.3, by = -uy / ul * s * 0.3;
        // Fargede «spillbrikke»-sokler gjør det lett å se hvem hæren tilhører
        ctx.fillStyle = rgba(f.color, 0.9); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.ellipse(x + bx * (n - 1) / 2, y + s * 0.33 + by * (n - 1) / 2, s * 0.4 + Math.abs(bx) * (n - 1) / 2, s * 0.15 + Math.abs(by) * (n - 1) / 2, 0, 0, TAU); ctx.fill(); ctx.stroke();
        if (f.tier >= 5) drawTank(ctx, x, y + s * 0.3, s * 0.72, f, dir, game.time + i);
        else {
          for (let k = n - 1; k >= 0; k--) {
            const ox = bx * k + (k % 2 ? s * 0.12 : 0), oy = by * k + (k ? s * 0.08 : 0);
            drawSoldier(ctx, x + ox, y + s * 0.32 + oy, h, f, f.tier, phase + k * 1.7, dir, false);
          }
        }
        if (live && Math.random() < gdt * 6) this.spawn({ kind: 'dust', x: x + bx, y: y + s * 0.25, vx: bx * 0.5, vy: -s * 0.15, life: 0.7, size: s * 0.07, color: '#d8c8a0' });
      }
      drawBadge(ctx, x + (sea ? 0 : s * 0.42), y - s * (sea ? 0.78 : 0.62), men, Math.max(9, s * 0.36), f.color, '#fff', false);
    }

    this.drawParticles(ctx);

    // Merker på mulige mål: grønn ✓ = du vinner, rød ✗ N = du trenger N soldater
    if (sel && ui.targets && !(ui.drag && ui.drag.hover)) {
      const fs = Math.max(9, s * 0.38);
      for (const tg of ui.targets) {
        const t = tg.t;
        if (tg.move) drawChip(ctx, t.x, t.y - s * 0.95, `⇢ ${tg.men}`, '#2563eb', fs);
        else if (tg.partner) drawChip(ctx, t.x, t.y - s * 0.95, '🤝', '#a16207', fs);
        else drawChip(ctx, t.x, t.y - s * 0.95, tg.win ? '✓' : `✗ ${tg.need}`, tg.win ? '#16a34a' : '#b91c1c', fs);
      }
    }

    if (ui.army && game.armies.includes(ui.army)) {
      // Valgt hær på marsj: pulserende ring rundt den
      const a = ui.army, p = game.tiles[a.path[a.seg]], q = game.tiles[a.path[a.seg + 1]];
      if (q) {
        const x = p.x + (q.x - p.x) * a.t, y = p.y + (q.y - p.y) * a.t + s * 0.1;
        ctx.strokeStyle = '#fde68a'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(x, y, s * (0.62 + 0.06 * Math.sin(rt * 8)), 0, TAU); ctx.stroke();
      }
    }

    // Valgt rute
    if (sel) {
      const pulse = 0.5 + 0.5 * Math.sin(rt * 6);
      ctx.beginPath(); ctx.arc(sel.x, sel.y, s * 0.9, 0, TAU);
      ctx.strokeStyle = `rgba(255,255,255,${0.35 + pulse * 0.3})`; ctx.lineWidth = s * 0.28; ctx.stroke();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5; ctx.stroke();
    }

    // Veiledning: pulserende ring og en hånd som peker
    if (ui.guide) {
      const g = ui.guide, bounce = Math.abs(Math.sin(rt * 3.5)) * s * 0.35;
      for (let k = 0; k < 2; k++) {
        const u = ((rt * 0.8 + k * 0.5) % 1);
        ctx.globalAlpha = 1 - u;
        ctx.strokeStyle = '#f3c969'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(g.x, g.y, s * (0.6 + u * 0.9), 0, TAU); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.font = `${Math.round(s * 1.1)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 6;
      ctx.fillText('👇', g.x, g.y - s * 1.25 - bounce);
      ctx.shadowBlur = 0;
    }

    // Stigende tekster
    if (this.floats.length) {
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `900 ${Math.max(12, Math.round(s * 0.5))}px system-ui, sans-serif`;
      let k = 0;
      for (const f of this.floats) {
        f.age += dt;
        if (f.age >= f.life) continue;
        this.floats[k++] = f;
        const u = f.age / f.life, y = f.y - u * s * (f.small ? 0.8 : 1.4);
        ctx.font = `900 ${Math.max(f.small ? 9 : 12, Math.round(s * (f.small ? 0.34 : 0.5)))}px system-ui, sans-serif`;
        ctx.globalAlpha = u < 0.7 ? 1 : 1 - (u - 0.7) / 0.3;
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.strokeText(f.text, f.x, y);
        ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, y);
      }
      this.floats.length = k;
      ctx.globalAlpha = 1;
    }

    // Dra-pil
    if (ui.drag && ui.drag.from && ui.drag.x != null) this.drawDragArrow(ctx, ui.drag, rt);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  drawDragArrow(ctx, drag, rt) {
    const s = this.size, a = drag.from;
    const tx = drag.hover ? drag.hover.x : drag.x, ty = drag.hover ? drag.hover.y : drag.y;
    const dx = tx - a.x, dy = ty - a.y, len = Math.hypot(dx, dy);
    if (len < 4) return;
    const mx = (a.x + tx) / 2 - dy * 0.18, my = (a.y + ty) / 2 + dx * 0.18 - len * 0.12;
    const pv = drag.preview;
    const col = pv ? (pv.win ? '#4ade80' : '#f87171') : '#ffffff';
    if (drag.hover) {
      ctx.beginPath(); ctx.arc(drag.hover.x, drag.hover.y, s * 0.9, 0, TAU);
      ctx.fillStyle = rgba(col, 0.25); ctx.fill();
      ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.stroke();
    }
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = s * 0.3;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(mx, my, tx, ty); ctx.stroke();
    ctx.strokeStyle = col; ctx.lineWidth = s * 0.17;
    ctx.setLineDash([s * 0.3, s * 0.2]); ctx.lineDashOffset = -rt * s * 2;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(mx, my, tx, ty); ctx.stroke();
    ctx.setLineDash([]);
    const ang = Math.atan2(ty - my, tx - mx), hl = s * 0.55;
    ctx.fillStyle = col; ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(tx + Math.cos(ang) * hl * 0.3, ty + Math.sin(ang) * hl * 0.3);
    ctx.lineTo(tx - hl * Math.cos(ang - 0.5), ty - hl * Math.sin(ang - 0.5));
    ctx.lineTo(tx - hl * Math.cos(ang + 0.5), ty - hl * Math.sin(ang + 0.5));
    ctx.closePath(); ctx.fill(); ctx.stroke();
    if (pv) {
      const fs = 13;
      ctx.font = `800 ${fs}px system-ui, sans-serif`;
      const w = ctx.measureText(pv.text).width + 18, bx = tx - w / 2, by = ty - s * 1.35 - 12;
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; roundRect(ctx, bx, by + 2, w, 24, 12); ctx.fill();
      ctx.fillStyle = pv.win ? '#16a34a' : '#dc2626'; roundRect(ctx, bx, by, w, 24, 12); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(pv.text, tx, by + 12.5);
    }
  }
}

// ---------- Tegnefunksjoner ----------
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); return; }
  r = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

function drawBadge(ctx, x, y, n, fs, fill, edge, glow) {
  const text = String(n);
  const w = Math.max(fs * 1.5, fs * 0.62 * text.length + fs * 0.8), h = fs * 1.3;
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  roundRect(ctx, x - w / 2, y - h / 2 + fs * 0.12, w, h, h / 2); ctx.fill();
  ctx.fillStyle = fill;
  roundRect(ctx, x - w / 2, y - h / 2, w, h, h / 2); ctx.fill();
  ctx.strokeStyle = glow ? '#fff' : edge; ctx.lineWidth = glow ? 2 : 1.2; ctx.stroke();
  ctx.font = `800 ${Math.round(fs)}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff';
  ctx.fillText(text, x, y + fs * 0.06);
}

// Lite merke med tekst (mål-merker og varsler)
// Karavane: en liten vogn med en gullsekk, i rikets farge
function drawCaravan(ctx, x, y, w, f, dir, t) {
  const bob = Math.sin(t) * w * 0.04;
  ctx.save(); ctx.translate(x, y + bob); ctx.scale(dir, 1);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath(); ctx.ellipse(0, w * 0.3, w * 0.5, w * 0.12, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#3b2a17'; ctx.lineWidth = Math.max(1, w * 0.06);
  ctx.beginPath(); ctx.moveTo(w * 0.32, -w * 0.02); ctx.lineTo(w * 0.55, -w * 0.12); ctx.stroke();   // drag
  ctx.fillStyle = f.color;
  ctx.fillRect(-w * 0.36, -w * 0.12, w * 0.68, w * 0.24); ctx.strokeRect(-w * 0.36, -w * 0.12, w * 0.68, w * 0.24);
  ctx.fillStyle = '#facc15';
  ctx.beginPath(); ctx.arc(-w * 0.05, -w * 0.22, w * 0.16, 0, TAU); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#3b2a17';
  for (const wx of [-w * 0.22, w * 0.18]) { ctx.beginPath(); ctx.arc(wx, w * 0.16, w * 0.1, 0, TAU); ctx.fill(); }
  ctx.restore();
}

function drawChip(ctx, x, y, text, fill, fs) {
  ctx.font = `900 ${Math.round(fs)}px system-ui, -apple-system, sans-serif`;
  const w = Math.max(fs * 1.5, ctx.measureText(text).width + fs * 0.9), h = fs * 1.35;
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; roundRect(ctx, x - w / 2, y - h / 2 + fs * 0.12, w, h, h / 2); ctx.fill();
  ctx.fillStyle = fill; roundRect(ctx, x - w / 2, y - h / 2, w, h, h / 2); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff';
  ctx.fillText(text, x, y + fs * 0.06);
}

// Kampmerke: angriper ⚔ forsvarer, i hver sin farge
function drawVersus(ctx, x, y, a, d, fs, ca, cd) {
  const ta = String(a), td = String(d);
  const wa = fs * 0.62 * ta.length + fs * 0.7, wd = fs * 0.62 * td.length + fs * 0.7, mid = fs * 1.1;
  const w = wa + wd + mid, h = fs * 1.35, x0 = x - w / 2;
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; roundRect(ctx, x0, y - h / 2 + fs * 0.12, w, h, h / 2); ctx.fill();
  ctx.save(); roundRect(ctx, x0, y - h / 2, w, h, h / 2); ctx.clip();
  ctx.fillStyle = ca; ctx.fillRect(x0, y - h / 2, wa + mid / 2, h);
  ctx.fillStyle = cd; ctx.fillRect(x0 + wa + mid / 2, y - h / 2, wd + mid / 2, h);
  ctx.restore();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; roundRect(ctx, x0, y - h / 2, w, h, h / 2); ctx.stroke();
  ctx.fillStyle = '#1f1a14'; ctx.beginPath(); ctx.arc(x0 + wa + mid / 2, y, mid * 0.48, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.font = `800 ${Math.round(fs)}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff';
  ctx.fillText(ta, x0 + wa / 2 + fs * 0.1, y + fs * 0.06);
  ctx.fillText(td, x0 + wa + mid + wd / 2 - fs * 0.1, y + fs * 0.06);
  // Små kryssede sverd i midten
  const cx = x0 + wa + mid / 2, r = mid * 0.22;
  ctx.strokeStyle = '#f3c969'; ctx.lineWidth = Math.max(1.2, fs * 0.12); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cx - r, y - r); ctx.lineTo(cx + r, y + r); ctx.moveTo(cx + r, y - r); ctx.lineTo(cx - r, y + r); ctx.stroke();
}

function sparkle(ctx, x, y, r) {
  ctx.beginPath();
  ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y); ctx.quadraticCurveTo(x, y, x, y - r); ctx.fill();
}

function drawTree(g, x, y, h, pine, tone) {
  g.fillStyle = 'rgba(20,40,10,0.25)';
  g.beginPath(); g.ellipse(x + h * 0.12, y, h * 0.32, h * 0.11, 0, 0, TAU); g.fill();
  g.fillStyle = '#6b4a2b'; g.fillRect(x - h * 0.05, y - h * 0.25, h * 0.1, h * 0.25);
  const base = tone < 0.33 ? '#2f6b34' : tone < 0.66 ? '#3a7a3a' : '#4a8a3c';
  if (pine) {
    for (let k = 0; k < 3; k++) {
      const yy = y - h * (0.2 + k * 0.25), w = h * (0.36 - k * 0.08);
      g.fillStyle = shade(base, -0.12 + k * 0.08);
      g.beginPath(); g.moveTo(x, yy - h * 0.38); g.lineTo(x + w, yy); g.lineTo(x - w, yy); g.closePath(); g.fill();
    }
  } else {
    g.fillStyle = shade(base, -0.1);
    g.beginPath(); g.arc(x, y - h * 0.55, h * 0.34, 0, TAU); g.fill();
    g.fillStyle = shade(base, 0.12);
    g.beginPath(); g.arc(x - h * 0.08, y - h * 0.63, h * 0.22, 0, TAU); g.fill();
  }
}

function drawMountain(g, x, y, w, h, snow) {
  g.fillStyle = 'rgba(40,30,10,0.22)';
  g.beginPath(); g.ellipse(x + w * 0.1, y, w * 0.55, h * 0.16, 0, 0, TAU); g.fill();
  const px = x - w * 0.05, py = y - h;
  g.fillStyle = '#9c8f74';
  g.beginPath(); g.moveTo(x - w / 2, y); g.lineTo(px, py); g.lineTo(x + w / 2, y); g.closePath(); g.fill();
  g.fillStyle = '#7a6e58';
  g.beginPath(); g.moveTo(px, py); g.lineTo(x + w / 2, y); g.lineTo(x + w * 0.05, y); g.closePath(); g.fill();
  if (snow) {
    g.fillStyle = '#f5f3ea';
    g.beginPath(); g.moveTo(px, py); g.lineTo(px + w * 0.16, py + h * 0.32); g.lineTo(px + w * 0.04, py + h * 0.26);
    g.lineTo(px - w * 0.06, py + h * 0.34); g.lineTo(px - w * 0.15, py + h * 0.3); g.closePath(); g.fill();
  }
}

function drawHouse(g, x, y, w, roof) {
  const h = w * 0.7;
  g.fillStyle = 'rgba(40,30,10,0.25)'; g.fillRect(x - w / 2 + w * 0.15, y - h * 0.15, w, h * 0.3);
  g.fillStyle = '#efe3c8'; g.fillRect(x - w / 2, y - h, w, h);
  g.fillStyle = '#d4c4a2'; g.fillRect(x + w * 0.15, y - h, w * 0.35, h);
  g.fillStyle = roof;
  g.beginPath(); g.moveTo(x - w * 0.62, y - h); g.lineTo(x, y - h - w * 0.55); g.lineTo(x + w * 0.62, y - h); g.closePath(); g.fill();
  g.fillStyle = 'rgba(0,0,0,0.18)';
  g.beginPath(); g.moveTo(x, y - h - w * 0.55); g.lineTo(x + w * 0.62, y - h); g.lineTo(x + w * 0.1, y - h); g.closePath(); g.fill();
  g.fillStyle = '#5b4632'; g.fillRect(x - w * 0.1, y - h * 0.5, w * 0.2, h * 0.5);
}

function drawField(g, x, y, w, ang, col) {
  g.save(); g.translate(x, y); g.rotate(ang);
  g.fillStyle = col; g.globalAlpha = 0.55;
  g.fillRect(-w / 2, -w * 0.3, w, w * 0.6);
  g.globalAlpha = 0.35; g.strokeStyle = shade(col, -0.35); g.lineWidth = 1;
  for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(-w / 2, i * w * 0.11); g.lineTo(w / 2, i * w * 0.11); g.stroke(); }
  g.restore(); g.globalAlpha = 1;
}

const NEUTRAL_F = { color: '#a8a29e', dark: '#57534e', neutral: true };

// Enkel by: flaggstang med vaiende flagg i eierens farge
function drawFlag(ctx, x, y, s, f, t, star = false) {
  const top = y - s * 0.75, fw = s * 0.42, fh = s * 0.26;
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath(); ctx.ellipse(x + s * 0.04, y + s * 0.02, s * 0.12, s * 0.04, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#4a3826'; ctx.lineWidth = Math.max(1.2, s * 0.05);
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, top); ctx.stroke();
  ctx.fillStyle = f.color; ctx.strokeStyle = f.dark; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(x, top);
  for (let i = 1; i <= 6; i++) { const u = i / 6; ctx.lineTo(x + fw * u, top + Math.sin(t * 6 - u * 4) * fh * 0.18 * u); }
  for (let i = 6; i >= 0; i--) { const u = i / 6; ctx.lineTo(x + fw * u, top + fh + Math.sin(t * 6 - u * 4) * fh * 0.18 * u); }
  ctx.closePath(); ctx.fill(); ctx.stroke();
  if (star) {
    ctx.fillStyle = '#fff4b0';
    const sx = x + fw * 0.45, sy = top + fh / 2 + Math.sin(t * 6 - 1.8) * fh * 0.08;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) { const rr = i % 2 ? fh * 0.14 : fh * 0.32, a = -Math.PI / 2 + i * Math.PI / 5; ctx.lineTo(sx + rr * Math.cos(a), sy + rr * Math.sin(a)); }
    ctx.closePath(); ctx.fill();
  }
}

function drawCastle(ctx, x, y, s, f, t, star = true) {
  // s ≈ bredde. Origo midt nederst.
  const w = s, h = s * 0.55, tw = s * 0.26, th = s * 0.78;
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(x + s * 0.06, y + s * 0.04, w * 0.62, s * 0.12, 0, 0, TAU); ctx.fill();
  const stone = '#e4dccb', dark = '#a89c84';
  ctx.strokeStyle = dark; ctx.lineWidth = Math.max(1, s * 0.03);
  // Mur
  ctx.fillStyle = stone; ctx.fillRect(x - w / 2, y - h, w, h); ctx.strokeRect(x - w / 2, y - h, w, h);
  // Tårn
  for (const sx of [-1, 1]) {
    const tx = x + sx * (w / 2 - tw / 2);
    ctx.fillStyle = sx < 0 ? stone : '#d3c9b4'; ctx.fillRect(tx - tw / 2, y - th, tw, th); ctx.strokeRect(tx - tw / 2, y - th, tw, th);
    ctx.fillStyle = f.color;
    ctx.beginPath(); ctx.moveTo(tx - tw * 0.62, y - th); ctx.lineTo(tx, y - th - tw * 0.8); ctx.lineTo(tx + tw * 0.62, y - th); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = f.dark; ctx.stroke(); ctx.strokeStyle = dark;
  }
  // Tinder
  ctx.fillStyle = stone;
  const cw = w / 9;
  for (let i = 0; i < 4; i++) {
    const cx = x - w / 2 + tw + cw * 0.3 + i * cw * 1.25;
    if (cx + cw > x + w / 2 - tw) break;
    ctx.fillRect(cx, y - h - cw * 0.7, cw * 0.8, cw * 0.7);
  }
  // Port
  ctx.fillStyle = '#4a3826';
  ctx.beginPath(); ctx.moveTo(x - s * 0.09, y); ctx.lineTo(x - s * 0.09, y - h * 0.5); ctx.arc(x, y - h * 0.5, s * 0.09, Math.PI, 0); ctx.lineTo(x + s * 0.09, y); ctx.closePath(); ctx.fill();
  // Flaggstang og vaiende flagg
  const px = x, py = y - h - s * 0.05;
  ctx.strokeStyle = '#5b4632'; ctx.lineWidth = Math.max(1, s * 0.04);
  ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px, py - s * 0.62); ctx.stroke();
  const fw = s * 0.42, fh = s * 0.26, top = py - s * 0.62;
  ctx.fillStyle = f.color; ctx.strokeStyle = f.dark; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(px, top);
  for (let i = 1; i <= 6; i++) { const u = i / 6; ctx.lineTo(px + fw * u, top + Math.sin(t * 6 - u * 4) * fh * 0.18 * u); }
  for (let i = 6; i >= 0; i--) { const u = i / 6; ctx.lineTo(px + fw * u, top + fh + Math.sin(t * 6 - u * 4) * fh * 0.18 * u); }
  ctx.closePath(); ctx.fill(); ctx.stroke();
  // Stjerne på flagget (bare hovedstaden)
  if (!star) return;
  ctx.fillStyle = '#fff4b0';
  const sx = px + fw * 0.45, sy = top + fh / 2 + Math.sin(t * 6 - 1.8) * fh * 0.08;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const rr = i % 2 ? fh * 0.14 : fh * 0.32, a = -Math.PI / 2 + i * Math.PI / 5; ctx.lineTo(sx + rr * Math.cos(a), sy + rr * Math.sin(a)); }
  ctx.closePath(); ctx.fill();
}

// Soldat med utstyr etter teknologinivå. Origo ved føttene.
function drawSoldier(ctx, x, y, h, f, tier, phase, d, fighting) {
  const sw = fighting ? 0 : Math.sin(phase) * h * 0.13;
  const bob = fighting ? 0 : Math.abs(Math.cos(phase)) * h * 0.04;
  y -= bob;
  ctx.lineCap = 'round';
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath(); ctx.ellipse(x, y + bob, h * 0.26, h * 0.08, 0, 0, TAU); ctx.fill();
  // Bein
  ctx.strokeStyle = '#3d3024'; ctx.lineWidth = h * 0.11;
  ctx.beginPath(); ctx.moveTo(x - h * 0.04, y - h * 0.4); ctx.lineTo(x - h * 0.04 + sw, y);
  ctx.moveTo(x + h * 0.04, y - h * 0.4); ctx.lineTo(x + h * 0.04 - sw, y); ctx.stroke();
  // Kropp
  const body = tier === 4 ? shade(f.color, -0.25) : f.color;
  ctx.fillStyle = body; ctx.strokeStyle = f.dark; ctx.lineWidth = Math.max(0.8, h * 0.04);
  roundRect(ctx, x - h * 0.15, y - h * 0.8, h * 0.3, h * 0.44, h * 0.09); ctx.fill(); ctx.stroke();
  // Hode
  const hx = x + d * h * 0.02, hy = y - h * 0.92;
  ctx.fillStyle = SKIN; ctx.beginPath(); ctx.arc(hx, hy, h * 0.12, 0, TAU); ctx.fill();
  // Hodeplagg
  if (tier === 0) {
    ctx.strokeStyle = '#c0392b'; ctx.lineWidth = h * 0.04;
    ctx.beginPath(); ctx.moveTo(hx - h * 0.12, hy - h * 0.03); ctx.lineTo(hx + h * 0.12, hy - h * 0.03); ctx.stroke();
    ctx.strokeStyle = '#f5f1e8'; ctx.lineWidth = h * 0.03;
    ctx.beginPath(); ctx.moveTo(hx - d * h * 0.08, hy - h * 0.06); ctx.lineTo(hx - d * h * 0.16, hy - h * 0.26); ctx.stroke();
  } else if (tier === 1 || tier === 2) {
    ctx.fillStyle = tier === 1 ? '#c9963f' : '#9aa3ad';
    ctx.beginPath(); ctx.arc(hx, hy - h * 0.01, h * 0.13, Math.PI, 0); ctx.fill();
    if (tier === 1) { ctx.fillStyle = f.color; ctx.fillRect(hx - h * 0.02, hy - h * 0.24, h * 0.04, h * 0.1); }
  } else if (tier === 3) {
    ctx.fillStyle = '#1f1f1f';
    ctx.beginPath(); ctx.moveTo(hx - h * 0.18, hy - h * 0.06); ctx.lineTo(hx, hy - h * 0.22); ctx.lineTo(hx + h * 0.18, hy - h * 0.06); ctx.closePath(); ctx.fill();
  } else {
    ctx.fillStyle = '#5d6b4e';
    ctx.beginPath(); ctx.ellipse(hx, hy - h * 0.06, h * 0.18, h * 0.06, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(hx, hy - h * 0.06, h * 0.11, Math.PI, 0); ctx.fill();
  }
  // Våpen
  const wx = x + d * h * 0.2;
  if (tier === 0) {
    ctx.strokeStyle = '#7a4f24'; ctx.lineWidth = h * 0.06;
    ctx.beginPath(); ctx.arc(wx - d * h * 0.06, y - h * 0.6, h * 0.26, d > 0 ? -1.2 : Math.PI - 1.2, d > 0 ? 1.2 : Math.PI + 1.2); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = Math.max(0.6, h * 0.015);
    const ex = wx - d * h * 0.06 + d * Math.cos(1.2) * h * 0.26;
    ctx.beginPath(); ctx.moveTo(ex, y - h * 0.6 - Math.sin(1.2) * h * 0.26); ctx.lineTo(ex, y - h * 0.6 + Math.sin(1.2) * h * 0.26); ctx.stroke();
  } else if (tier === 1) {
    ctx.strokeStyle = '#7a4f24'; ctx.lineWidth = h * 0.05;
    ctx.beginPath(); ctx.moveTo(wx, y - h * 0.05); ctx.lineTo(wx, y - h * 1.2); ctx.stroke();
    ctx.fillStyle = '#d29b45';
    ctx.beginPath(); ctx.moveTo(wx, y - h * 1.36); ctx.lineTo(wx + h * 0.06, y - h * 1.18); ctx.lineTo(wx - h * 0.06, y - h * 1.18); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c9963f'; ctx.strokeStyle = '#8a5f20'; ctx.lineWidth = h * 0.04;
    ctx.beginPath(); ctx.arc(x + d * h * 0.1, y - h * 0.58, h * 0.18, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#8a5f20'; ctx.beginPath(); ctx.arc(x + d * h * 0.1, y - h * 0.58, h * 0.05, 0, TAU); ctx.fill();
  } else if (tier === 2) {
    ctx.strokeStyle = '#d7dde3'; ctx.lineWidth = h * 0.06;
    ctx.beginPath(); ctx.moveTo(wx + d * h * 0.02, y - h * 0.5); ctx.lineTo(wx + d * h * 0.25, y - h * 1.0); ctx.stroke();
    ctx.fillStyle = f.dark; ctx.strokeStyle = '#e5e7eb'; ctx.lineWidth = h * 0.035;
    const sx = x + d * h * 0.1, sy = y - h * 0.7;
    ctx.beginPath(); ctx.moveTo(sx - h * 0.15, sy); ctx.lineTo(sx + h * 0.15, sy); ctx.lineTo(sx + h * 0.13, sy + h * 0.2); ctx.lineTo(sx, sy + h * 0.36); ctx.lineTo(sx - h * 0.13, sy + h * 0.2); ctx.closePath(); ctx.fill(); ctx.stroke();
  } else if (tier === 3 || tier === 4) {
    ctx.strokeStyle = tier === 3 ? '#5a3a1e' : '#3b3326'; ctx.lineWidth = h * 0.07;
    ctx.beginPath(); ctx.moveTo(x - d * h * 0.12, y - h * 0.35); ctx.lineTo(x + d * h * 0.3, y - h * 1.05); ctx.stroke();
    ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = h * 0.035;
    ctx.beginPath(); ctx.moveTo(x + d * h * 0.3, y - h * 1.05); ctx.lineTo(x + d * h * 0.37, y - h * 1.22); ctx.stroke();
    if (tier === 3) { ctx.strokeStyle = '#f5f1e8'; ctx.lineWidth = h * 0.04; ctx.beginPath(); ctx.moveTo(x - h * 0.13, y - h * 0.78); ctx.lineTo(x + h * 0.13, y - h * 0.4); ctx.stroke(); }
  }
}

function drawTank(ctx, x, y, h, f, d, t) {
  const w = h * 1.25;
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(x, y, w * 0.6, h * 0.12, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#2f2f2f'; roundRect(ctx, x - w / 2, y - h * 0.3, w, h * 0.3, h * 0.15); ctx.fill();
  ctx.fillStyle = '#6b6b6b';
  for (let i = 0; i < 4; i++) {
    const wx = x - w * 0.36 + i * w * 0.24;
    ctx.beginPath(); ctx.arc(wx, y - h * 0.15, h * 0.08, 0, TAU); ctx.fill();
  }
  ctx.fillStyle = shade(f.color, -0.2); ctx.strokeStyle = f.dark; ctx.lineWidth = Math.max(0.8, h * 0.04);
  roundRect(ctx, x - w * 0.45, y - h * 0.55, w * 0.9, h * 0.28, h * 0.06); ctx.fill(); ctx.stroke();
  ctx.fillStyle = f.color;
  roundRect(ctx, x - w * 0.2, y - h * 0.78, w * 0.4, h * 0.25, h * 0.08); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = '#2f2f2f'; ctx.lineWidth = h * 0.08;
  ctx.beginPath(); ctx.moveTo(x + d * w * 0.15, y - h * 0.66); ctx.lineTo(x + d * w * 0.62, y - h * 0.68 + Math.sin(t * 3) * h * 0.02); ctx.stroke();
}

function drawShip(ctx, x, y, h, f, tier, t, d) {
  const bob = Math.sin(t * 2.4) * h * 0.05, roll = Math.sin(t * 1.9) * 0.06;
  ctx.save(); ctx.translate(x, y + bob); ctx.rotate(roll); ctx.scale(d, 1);
  const w = h * 1.1;
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath(); ctx.ellipse(-w * 0.1, h * 0.04, w * 0.65, h * 0.08, 0, 0, TAU); ctx.fill();
  if (tier >= 4) {
    ctx.fillStyle = '#5b6470';
    ctx.beginPath(); ctx.moveTo(-w / 2, -h * 0.22); ctx.lineTo(w / 2 + w * 0.08, -h * 0.22); ctx.lineTo(w * 0.4, 0); ctx.lineTo(-w * 0.42, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = f.color; ctx.fillRect(-w * 0.45, -h * 0.2, w * 0.9, h * 0.06);
    ctx.fillStyle = '#d6d3cb'; ctx.fillRect(-w * 0.2, -h * 0.42, w * 0.38, h * 0.2);
    ctx.fillStyle = '#2b2b2b'; ctx.fillRect(-w * 0.05, -h * 0.62, w * 0.1, h * 0.22);
    ctx.fillStyle = f.color; ctx.fillRect(-w * 0.05, -h * 0.6, w * 0.1, h * 0.05);
  } else {
    ctx.fillStyle = '#7a4f2a';
    ctx.beginPath(); ctx.moveTo(-w / 2, -h * 0.2); ctx.lineTo(w / 2 + w * 0.06, -h * 0.24); ctx.quadraticCurveTo(w * 0.4, 0, w * 0.25, 0); ctx.lineTo(-w * 0.35, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#5c3a1d'; ctx.fillRect(-w * 0.45, -h * 0.2, w * 0.95, h * 0.05);
    ctx.strokeStyle = '#4a3220'; ctx.lineWidth = Math.max(1, h * 0.04);
    ctx.beginPath(); ctx.moveTo(0, -h * 0.2); ctx.lineTo(0, -h * 0.95); ctx.stroke();
    const billow = Math.sin(t * 3) * h * 0.03;
    ctx.fillStyle = '#f4efe2'; ctx.strokeStyle = f.dark; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-w * 0.04, -h * 0.9); ctx.quadraticCurveTo(w * 0.32 + billow, -h * 0.6, -w * 0.04, -h * 0.28); ctx.quadraticCurveTo(-w * 0.34, -h * 0.58, -w * 0.04, -h * 0.9); ctx.fill(); ctx.stroke();
    ctx.fillStyle = f.color; ctx.fillRect(-w * 0.16, -h * 0.66, w * 0.26, h * 0.12);
    ctx.fillStyle = f.color;
    ctx.beginPath(); ctx.moveTo(0, -h * 0.95); ctx.lineTo(w * 0.2, -h * 0.9 + Math.sin(t * 7) * h * 0.02); ctx.lineTo(0, -h * 0.85); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}
