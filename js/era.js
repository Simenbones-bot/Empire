// Bygninger som følger rikets teknologinivå.
//
// Hver base tegnes etter eierens nivå: hytter og palisade i steinalderen, langhus og
// tømmerfort i bronsealderen, steinborg i jernalderen, stjernefort med kanoner i kruttiden,
// teglstein og fabrikker i industrien, og glasstårn og bunkere i moderne tid.
// Nøytrale baser (frie stammer) ser alltid primitive ut.

const TAU = Math.PI * 2;

// ---------- Små byggeklosser (origo midt nederst) ----------
function shadow(g, x, y, w) {
  g.fillStyle = 'rgba(30,20,5,0.28)';
  g.beginPath(); g.ellipse(x + w * 0.12, y, w * 0.6, w * 0.16, 0, 0, TAU); g.fill();
}

function hut(g, x, y, w) {
  shadow(g, x, y, w);
  const h = w * 0.45;
  g.fillStyle = '#9a7650'; g.fillRect(x - w * 0.4, y - h, w * 0.8, h);
  g.fillStyle = '#7d5c3a'; g.fillRect(x + w * 0.1, y - h, w * 0.3, h);
  g.fillStyle = '#d6b46a';
  g.beginPath(); g.moveTo(x - w * 0.55, y - h); g.lineTo(x, y - h - w * 0.62); g.lineTo(x + w * 0.55, y - h); g.closePath(); g.fill();
  g.fillStyle = 'rgba(90,60,20,0.35)';
  g.beginPath(); g.moveTo(x, y - h - w * 0.62); g.lineTo(x + w * 0.55, y - h); g.lineTo(x + w * 0.08, y - h); g.closePath(); g.fill();
  g.fillStyle = '#3a2a1a'; g.fillRect(x - w * 0.08, y - h * 0.65, w * 0.16, h * 0.65);
}

function longhouse(g, x, y, w) {
  shadow(g, x, y, w);
  const h = w * 0.3;
  g.fillStyle = '#8b6a45'; g.fillRect(x - w / 2, y - h, w, h);
  g.strokeStyle = 'rgba(60,40,20,0.5)'; g.lineWidth = Math.max(0.6, w * 0.02);
  for (let i = 1; i < 5; i++) { g.beginPath(); g.moveTo(x - w / 2 + w * i / 5, y - h); g.lineTo(x - w / 2 + w * i / 5, y); g.stroke(); }
  g.fillStyle = '#6b4a2b';
  g.beginPath(); g.moveTo(x - w * 0.56, y - h); g.lineTo(x - w * 0.4, y - h - w * 0.32); g.lineTo(x + w * 0.4, y - h - w * 0.32); g.lineTo(x + w * 0.56, y - h); g.closePath(); g.fill();
  g.fillStyle = 'rgba(0,0,0,0.18)';
  g.beginPath(); g.moveTo(x, y - h - w * 0.32); g.lineTo(x + w * 0.4, y - h - w * 0.32); g.lineTo(x + w * 0.56, y - h); g.lineTo(x, y - h); g.closePath(); g.fill();
  g.fillStyle = '#3a2a1a'; g.fillRect(x - w * 0.06, y - h * 0.75, w * 0.12, h * 0.75);
}

export function house(g, x, y, w, roof) {
  const h = w * 0.7;
  shadow(g, x, y, w);
  g.fillStyle = '#efe3c8'; g.fillRect(x - w / 2, y - h, w, h);
  g.fillStyle = '#d4c4a2'; g.fillRect(x + w * 0.15, y - h, w * 0.35, h);
  g.fillStyle = roof;
  g.beginPath(); g.moveTo(x - w * 0.62, y - h); g.lineTo(x, y - h - w * 0.55); g.lineTo(x + w * 0.62, y - h); g.closePath(); g.fill();
  g.fillStyle = 'rgba(0,0,0,0.18)';
  g.beginPath(); g.moveTo(x, y - h - w * 0.55); g.lineTo(x + w * 0.62, y - h); g.lineTo(x + w * 0.1, y - h); g.closePath(); g.fill();
  g.fillStyle = '#5b4632'; g.fillRect(x - w * 0.1, y - h * 0.5, w * 0.2, h * 0.5);
}

function windows(g, x0, y0, w, h, cols, rows, lit) {
  const cw = w / cols, rh = h / rows;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    g.fillStyle = (i * 7 + j * 3) % 5 === 0 ? lit : 'rgba(30,40,60,0.75)';
    g.fillRect(x0 + i * cw + cw * 0.25, y0 + j * rh + rh * 0.25, cw * 0.5, rh * 0.45);
  }
}

function brick(g, x, y, w, h) {
  shadow(g, x, y, w);
  g.fillStyle = '#a8553a'; g.fillRect(x - w / 2, y - h, w, h);
  g.fillStyle = '#8a4430'; g.fillRect(x + w * 0.2, y - h, w * 0.3, h);
  g.fillStyle = '#5b3a2e'; g.fillRect(x - w * 0.55, y - h - w * 0.06, w * 1.1, w * 0.08);
  windows(g, x - w / 2, y - h, w * 0.7, h * 0.9, 3, Math.max(1, Math.round(h / w * 2)), '#fde68a');
}

// Fabrikk med sagtakk og pipe. Returnerer pipetoppen (for røyk).
function factory(g, x, y, w) {
  shadow(g, x, y, w);
  const h = w * 0.38;
  g.fillStyle = '#9a4b36'; g.fillRect(x - w / 2, y - h, w, h);
  g.fillStyle = '#6b6b70';
  const n = 3, tw = w / n;
  for (let i = 0; i < n; i++) {
    g.beginPath(); g.moveTo(x - w / 2 + i * tw, y - h); g.lineTo(x - w / 2 + (i + 1) * tw, y - h - w * 0.2); g.lineTo(x - w / 2 + (i + 1) * tw, y - h); g.closePath(); g.fill();
  }
  const cx = x + w * 0.32, ch = w * 0.95;
  g.fillStyle = '#7a3a2a'; g.fillRect(cx - w * 0.07, y - ch, w * 0.14, ch);
  g.fillStyle = '#3d3d40'; g.fillRect(cx - w * 0.09, y - ch, w * 0.18, w * 0.06);
  windows(g, x - w / 2, y - h * 0.8, w * 0.6, h * 0.6, 3, 1, '#fcd34d');
  return [cx, y - ch];
}

function tower(g, x, y, w, h) {
  shadow(g, x, y, w * 1.3);
  const grd = g.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
  grd.addColorStop(0, '#cfe3f0'); grd.addColorStop(0.55, '#8fb3cc'); grd.addColorStop(1, '#5f7f99');
  g.fillStyle = grd; g.fillRect(x - w / 2, y - h, w, h);
  g.fillStyle = '#e8f1f7'; g.fillRect(x - w * 0.55, y - h - w * 0.06, w * 1.1, w * 0.08);
  windows(g, x - w / 2, y - h, w, h, 3, Math.max(3, Math.round(h / (w * 0.35))), '#fff7c2');
}

function concrete(g, x, y, w, h) {
  shadow(g, x, y, w);
  g.fillStyle = '#b9bcbf'; g.fillRect(x - w / 2, y - h, w, h);
  g.fillStyle = '#9a9ea2'; g.fillRect(x + w * 0.2, y - h, w * 0.3, h);
  windows(g, x - w / 2, y - h, w * 0.7, h, 3, 2, '#e0f2fe');
}

// Palisade: spisse påler i en ellipse. part = 'back' eller 'front' (for riktig tegnerekkefølge)
function palisade(g, cx, cy, rx, ry, part, wood = '#8b6a45') {
  const n = 26;
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU, sx = cx + Math.cos(a) * rx, sy = cy + Math.sin(a) * ry;
    if ((part === 'back') !== (Math.sin(a) < 0)) continue;
    if (Math.abs(Math.cos(a)) < 0.25 && Math.sin(a) > 0) continue; // port foran
    const h = rx * 0.24, w = rx * 0.09;
    g.fillStyle = i % 2 ? wood : '#755636';
    g.beginPath(); g.moveTo(sx - w, sy); g.lineTo(sx - w, sy - h); g.lineTo(sx, sy - h - w * 1.4); g.lineTo(sx + w, sy - h); g.lineTo(sx + w, sy); g.closePath(); g.fill();
  }
}

function woodTower(g, x, y, w, h) {
  shadow(g, x, y, w);
  g.strokeStyle = '#5b4026'; g.lineWidth = Math.max(1, w * 0.12);
  g.beginPath(); g.moveTo(x - w * 0.4, y); g.lineTo(x - w * 0.25, y - h); g.moveTo(x + w * 0.4, y); g.lineTo(x + w * 0.25, y - h);
  g.moveTo(x - w * 0.36, y - h * 0.3); g.lineTo(x + w * 0.32, y - h * 0.6); g.stroke();
  g.fillStyle = '#8b6a45'; g.fillRect(x - w * 0.45, y - h - w * 0.4, w * 0.9, w * 0.4);
  g.fillStyle = '#6b4a2b';
  g.beginPath(); g.moveTo(x - w * 0.6, y - h - w * 0.4); g.lineTo(x, y - h - w * 0.95); g.lineTo(x + w * 0.6, y - h - w * 0.4); g.closePath(); g.fill();
}

function cannon(g, x, y, w, dir) {
  g.fillStyle = '#2b2b2b';
  g.save(); g.translate(x, y); g.rotate(dir * -0.35);
  g.fillRect(0, -w * 0.12, dir * w, w * 0.24);
  g.restore();
  g.fillStyle = '#6b4a2b'; g.beginPath(); g.arc(x, y + w * 0.05, w * 0.18, 0, TAU); g.fill();
}

// Stjernefort: lave, vinklede murer fra kruttiden
function starFort(g, cx, cy, r, stone) {
  shadow(g, cx, cy + r * 0.3, r * 1.4);
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * TAU / 10, rr = i % 2 ? r * 0.62 : r;
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.55]);
  }
  const wallH = r * 0.22;
  g.fillStyle = shadeHex(stone, -0.25);
  g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y + wallH) : g.moveTo(x, y + wallH)); g.closePath(); g.fill();
  g.fillStyle = stone;
  g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fill();
  g.strokeStyle = shadeHex(stone, -0.35); g.lineWidth = Math.max(1, r * 0.04); g.stroke();
  g.fillStyle = '#8fa563';
  g.beginPath(); pts.forEach(([x, y], i) => { const ix = cx + (x - cx) * 0.78, iy = cy + (y - cy) * 0.78; i ? g.lineTo(ix, iy) : g.moveTo(ix, iy); }); g.closePath(); g.fill();
  return pts;
}

function bunker(g, x, y, w) {
  shadow(g, x, y, w);
  g.fillStyle = '#8d9196';
  g.beginPath(); g.moveTo(x - w / 2, y); g.lineTo(x - w * 0.38, y - w * 0.32); g.lineTo(x + w * 0.38, y - w * 0.32); g.lineTo(x + w / 2, y); g.closePath(); g.fill();
  g.fillStyle = '#6e7277'; g.fillRect(x - w * 0.5, y - w * 0.04, w, w * 0.06);
  g.fillStyle = '#1f2326'; g.fillRect(x - w * 0.25, y - w * 0.2, w * 0.5, w * 0.06);
}

function radar(g, x, y, w, t) {
  g.strokeStyle = '#6b7280'; g.lineWidth = Math.max(1, w * 0.08);
  g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - w * 0.7); g.stroke();
  const a = Math.sin(t * 1.5) * 0.9;
  g.save(); g.translate(x, y - w * 0.75); g.scale(Math.cos(a), 1);
  g.fillStyle = '#e5e7eb'; g.strokeStyle = '#9ca3af'; g.lineWidth = 1;
  g.beginPath(); g.ellipse(0, 0, w * 0.45, w * 0.3, 0, 0, TAU); g.fill(); g.stroke();
  g.restore();
}

function ground(g, x, y, rx, ry, col) {
  g.fillStyle = col;
  g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, TAU); g.fill();
}

function shadeHex(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const f = v => Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt);
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

const ROOFS = ['#b5523b', '#9c4a2f', '#7a5a45', '#c26a43'];
const GROUND_BY_TIER = ['rgba(120,95,60,0.35)', 'rgba(120,95,60,0.38)', 'rgba(130,110,80,0.4)', 'rgba(140,120,90,0.42)', 'rgba(95,90,85,0.45)', 'rgba(110,115,120,0.5)'];

// ---------- Baser ----------
// Tegner en base og returnerer hvor flagget skal stå: { x, y, h } (h = stanghøyde)
// samt eventuelle pipetopper som skal ryke.
export function drawSettlement(g, x, y, s, kind, tier, f, t) {
  const big = kind === 'capital' ? 1.22 : 1;
  const k = s * big;
  const out = { flag: [x, y - k * 0.3, k * 0.75], smoke: [] };
  ground(g, x, y - k * 0.1, k * 0.78, k * 0.5, GROUND_BY_TIER[tier]);

  if (kind === 'town') {
    if (tier <= 0) {
      palisade(g, x, y - k * 0.12, k * 0.66, k * 0.4, 'back');
      hut(g, x - k * 0.32, y - k * 0.22, k * 0.36); hut(g, x + k * 0.3, y - k * 0.28, k * 0.34); hut(g, x + k * 0.02, y - k * 0.02, k * 0.32);
      palisade(g, x, y - k * 0.12, k * 0.66, k * 0.4, 'front');
      out.flag = [x - k * 0.05, y - k * 0.42, k * 0.6];
    } else if (tier === 1) {
      palisade(g, x, y - k * 0.12, k * 0.7, k * 0.42, 'back', '#9a7a50');
      longhouse(g, x - k * 0.18, y - k * 0.3, k * 0.6); longhouse(g, x + k * 0.22, y - k * 0.02, k * 0.52); hut(g, x - k * 0.42, y + k * 0.02, k * 0.3);
      palisade(g, x, y - k * 0.12, k * 0.7, k * 0.42, 'front', '#9a7a50');
      out.flag = [x + k * 0.42, y - k * 0.3, k * 0.7];
    } else if (tier === 2) {
      const spots = [[-0.42, -0.32], [0.38, -0.36], [-0.1, -0.5], [-0.5, 0.05], [0.48, 0.02], [0.12, -0.12]];
      spots.forEach(([dx, dy], i) => house(g, x + dx * k, y + dy * k, k * (0.24 + (i % 3) * 0.02), ROOFS[i % 4]));
      out.flag = [x - k * 0.02, y - k * 0.12, k * 0.75];
    } else if (tier === 3) {
      // Rådhus med klokketårn og tette hus rundt
      house(g, x - k * 0.45, y - k * 0.3, k * 0.25, ROOFS[0]); house(g, x + k * 0.45, y - k * 0.32, k * 0.25, ROOFS[2]);
      const tw = k * 0.24, th = k * 0.8;
      shadow(g, x, y - k * 0.2, k * 0.4);
      g.fillStyle = '#e9dcc0'; g.fillRect(x - k * 0.22, y - k * 0.2 - k * 0.38, k * 0.44, k * 0.38);
      g.fillStyle = '#d8c8a6'; g.fillRect(x - tw / 2, y - k * 0.2 - th, tw, th);
      g.fillStyle = '#4b5563';
      g.beginPath(); g.moveTo(x - tw * 0.6, y - k * 0.2 - th); g.lineTo(x, y - k * 0.2 - th - tw); g.lineTo(x + tw * 0.6, y - k * 0.2 - th); g.closePath(); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y - k * 0.2 - th * 0.78, tw * 0.28, 0, TAU); g.fill();
      g.strokeStyle = '#111'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y - k * 0.2 - th * 0.78); g.lineTo(x, y - k * 0.2 - th * 0.86); g.stroke();
      house(g, x - k * 0.5, y + k * 0.05, k * 0.24, ROOFS[3]); house(g, x + k * 0.5, y + k * 0.03, k * 0.24, ROOFS[1]);
      out.flag = [x + k * 0.18, y - k * 0.58, k * 0.5];
    } else if (tier === 4) {
      brick(g, x - k * 0.42, y - k * 0.32, k * 0.32, k * 0.42);
      out.smoke.push(factory(g, x + k * 0.22, y - k * 0.34, k * 0.56));
      brick(g, x - k * 0.15, y + k * 0.02, k * 0.36, k * 0.3); brick(g, x + k * 0.48, y + k * 0.02, k * 0.28, k * 0.34);
      out.flag = [x - k * 0.42, y - k * 0.78, k * 0.45];
    } else {
      tower(g, x - k * 0.3, y - k * 0.3, k * 0.26, k * 0.95); tower(g, x + k * 0.12, y - k * 0.38, k * 0.24, k * 1.25);
      concrete(g, x + k * 0.46, y - k * 0.1, k * 0.3, k * 0.34); concrete(g, x - k * 0.5, y + k * 0.04, k * 0.28, k * 0.26);
      concrete(g, x - k * 0.05, y + k * 0.06, k * 0.3, k * 0.22);
      out.flag = [x + k * 0.12, y - k * 1.63, k * 0.3];
    }
    return out;
  }

  // Borg eller hovedstad
  if (tier <= 0) {
    palisade(g, x, y - k * 0.12, k * 0.62, k * 0.38, 'back');
    woodTower(g, x + k * 0.05, y - k * 0.2, k * 0.34, k * 0.55);
    hut(g, x - k * 0.32, y - k * 0.06, k * 0.3);
    palisade(g, x, y - k * 0.12, k * 0.62, k * 0.38, 'front');
    out.flag = [x + k * 0.05, y - k * 1.05, k * 0.4];
  } else if (tier === 1) {
    palisade(g, x, y - k * 0.12, k * 0.66, k * 0.4, 'back', '#9a7a50');
    longhouse(g, x, y - k * 0.28, k * 0.6);
    woodTower(g, x - k * 0.42, y - k * 0.02, k * 0.3, k * 0.6); woodTower(g, x + k * 0.42, y - k * 0.02, k * 0.3, k * 0.6);
    palisade(g, x, y - k * 0.12, k * 0.66, k * 0.4, 'front', '#9a7a50');
    out.flag = [x, y - k * 0.75, k * 0.5];
  } else if (tier === 2) {
    out.castle = true; // tegnes av drawCastle i render.js (med eget vaiende flagg)
  } else if (tier === 3) {
    const pts = starFort(g, x, y - k * 0.2, k * 0.72, '#b8a888');
    house(g, x - k * 0.15, y - k * 0.12, k * 0.3, '#6b7280'); house(g, x + k * 0.2, y - k * 0.2, k * 0.26, '#7a5a45');
    for (const i of [2, 4, 6, 8]) cannon(g, pts[i][0], pts[i][1] - k * 0.04, k * 0.16, pts[i][0] > x ? 1 : -1);
    out.flag = [x - k * 0.15, y - k * 0.42, k * 0.55];
  } else if (tier === 4) {
    const pts = starFort(g, x, y - k * 0.2, k * 0.74, '#9a5a45');
    brick(g, x - k * 0.15, y - k * 0.12, k * 0.34, k * 0.36);
    out.smoke.push(factory(g, x + k * 0.22, y - k * 0.08, k * 0.36));
    for (const i of [2, 8]) cannon(g, pts[i][0], pts[i][1] - k * 0.04, k * 0.2, pts[i][0] > x ? 1 : -1);
    out.flag = [x - k * 0.15, y - k * 0.5, k * 0.5];
  } else {
    // Bunkere, piggtråd og radar
    g.strokeStyle = 'rgba(70,70,70,0.7)'; g.lineWidth = 1; g.setLineDash([2, 2]);
    g.beginPath(); g.ellipse(x, y - k * 0.15, k * 0.7, k * 0.42, 0, 0, TAU); g.stroke(); g.setLineDash([]);
    concrete(g, x - k * 0.05, y - k * 0.28, k * 0.5, k * 0.36);
    bunker(g, x - k * 0.45, y + k * 0.02, k * 0.38); bunker(g, x + k * 0.42, y + k * 0.0, k * 0.38);
    radar(g, x + k * 0.38, y - k * 0.38, k * 0.42, t);
    out.flag = [x - k * 0.2, y - k * 0.64, k * 0.45];
  }
  return out;
}

// Veistil per epoke: 0–1 grusvei, 2–3 brostein, 4 jernbane, 5 asfalt
export function roadStyle(tier) {
  return tier >= 5 ? 'asphalt' : tier >= 4 ? 'rail' : tier >= 2 ? 'cobble' : 'dirt';
}
