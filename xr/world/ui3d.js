// In-headset UI drawn on canvases (same look as the desktop overlay): info cards, wrist menu,
// map, journal, help. Also the shared map renderer used by the desktop map.
import * as THREE from 'three';
import { HALF, zoneWeights, heightAt, riverX, WATER_Y, PATHS, PLAZA } from './terrain.js';

export const C = { bg: '#1c3029', bg2: '#243a32', ink: '#ffffff', sand: 'rgba(255,255,255,0.78)', dim: 'rgba(255,255,255,0.55)', gold: '#b8ffcf', bronze: '#f2b705', olive: '#1f4a47', line: 'rgba(255,255,255,0.3)' };
export const FONT_S = 'Inter, Arial, sans-serif';
export const FONT_D = '"Barlow Condensed", "Arial Narrow", Arial, sans-serif';
export const FONT_B = 'Inter, Arial, sans-serif';

export function wrap(ctx, text, x, y, maxW, lh, maxLines = 99) {
  const words = String(text).split(' '); let line = '', n = 0;
  for (const w of words) {
    const t = line ? line + ' ' + w : w;
    if (ctx.measureText(t).width > maxW && line) { ctx.fillText(line, x, y); y += lh; line = w; if (++n >= maxLines - 1) { /* last line */ } }
    else line = t;
  }
  if (line) ctx.fillText(line, x, y);
  return y + lh;
}

export class Panel {
  constructor(wm, hm, px = 1024) {
    this.wm = wm; this.hm = hm;
    this.canvas = document.createElement('canvas');
    this.canvas.width = px; this.canvas.height = Math.round(px * hm / wm);
    this.ctx = this.canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(wm, hm), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthTest: true, fog: false, toneMapped: false }));
    this.mesh.renderOrder = 10; this.mesh.userData.panel = this;
    this.buttons = []; this.hover = null; this.visible = false; this.mesh.visible = false;
  }
  get W() { return this.canvas.width; } get H() { return this.canvas.height; }
  show(v = true) { this.visible = v; this.mesh.visible = v; }
  frame(radius = 56) {
    const g = this.ctx; g.clearRect(0, 0, this.W, this.H);
    g.fillStyle = 'rgba(34,54,46,0.9)'; roundRect(g, 0, 0, this.W, this.H, radius); g.fill(); const sh = g.createLinearGradient(0, 0, 0, this.H); sh.addColorStop(0, 'rgba(255,255,255,0.14)'); sh.addColorStop(1, 'rgba(255,255,255,0.02)'); g.fillStyle = sh; roundRect(g, 0, 0, this.W, this.H, radius); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.38)'; g.lineWidth = 2; roundRect(g, 1, 1, this.W - 2, this.H - 2, radius); g.stroke();
    this.buttons = [];
  }
  button(id, x, y, w, h, label, { active = false, small = false } = {}) {
    const g = this.ctx, hov = this.hover === id;
    g.fillStyle = active || hov ? '#ffffff' : 'rgba(255,255,255,0.14)';
    roundRect(g, x, y, w, h, h / 2); g.fill();
    g.strokeStyle = hov || active ? '#ffffff' : 'rgba(255,255,255,0.3)'; g.lineWidth = 2; roundRect(g, x, y, w, h, h / 2); g.stroke();
    g.fillStyle = active || hov ? '#0f241d' : C.ink; g.font = `600 ${small ? h * 0.34 : h * 0.38}px ${FONT_B}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(label, x + w / 2, y + h / 2 + 1); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    this.buttons.push({ id, x, y, w, h });
  }
  kicker(text, x, y, color = C.gold) { const g = this.ctx; g.fillStyle = color; g.font = `600 ${Math.round(this.W * 0.024)}px ${FONT_B}`; g.fillText(text, x, y); }
  title(text, x, y, size) { const g = this.ctx; g.fillStyle = C.ink; g.font = `700 ${size}px ${FONT_S}`; g.fillText(text, x, y); }
  body(text, x, y, w, size, color = C.ink, lh = 1.45) { const g = this.ctx; g.fillStyle = color; g.font = `400 ${size}px ${FONT_B}`; return wrap(g, text, x, y, w, size * lh); }
  commit() { this.tex.needsUpdate = true; }
  hit(uv) {
    const x = uv.x * this.W, y = (1 - uv.y) * this.H;
    for (const b of this.buttons) if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b.id;
    return null;
  }
}

export function roundRect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

// ---------------------------------------------------------------- map
let baseMap = null;
export function getBaseMap() {
  if (baseMap) return baseMap;
  const N = 280, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d');
  const img = g.createImageData(N, N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = -HALF + (i + 0.5) * (2 * HALF / N), z = -HALF + (j + 0.5) * (2 * HALF / N);
    const h = heightAt(x, z); const [dry, lush, path, mud] = zoneWeights(x, z, h);
    let r = 70 * dry + 62 * lush + 120 * path + 48 * mud, gg = 62 * dry + 74 * lush + 108 * path + 46 * mud, b = 38 * dry + 46 * lush + 88 * path + 40 * mud;
    const shade = 0.82 + h * 0.05; r *= shade; gg *= shade; b *= shade;
    const water = h < WATER_Y && Math.abs(x - riverX(z)) < 20;
    if (water) { r = 44; gg = 78; b = 86; }
    const k = (j * N + i) * 4; img.data[k] = r; img.data[k + 1] = gg; img.data[k + 2] = b; img.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  baseMap = c; return c;
}

export function drawMap(g, x0, y0, size, st) {
  const toPx = (x, z) => [x0 + (x + HALF) / (2 * HALF) * size, y0 + (z + HALF) / (2 * HALF) * size];
  g.save();
  roundRect(g, x0, y0, size, size, 18); g.clip();
  g.imageSmoothingEnabled = true; g.drawImage(getBaseMap(), x0, y0, size, size);
  // zone labels
  g.font = `600 ${size * 0.03}px ${FONT_D}`; g.fillStyle = 'rgba(236,228,208,0.75)'; g.textAlign = 'center';
  [['SAVANNAH', -62, -10], ['NILE BASIN', 70, -70], ['SHADED AVENUES', 0, -112], ['PLAZA', 0, 46], ['GATE 1891', 0, 72]].forEach(([t, x, z]) => { const [px, py] = toPx(x, z); g.fillText(t, px, py); });
  // info circles
  for (const p of st.points) { const [px, py] = toPx(p.x, p.z); g.beginPath(); g.arc(px, py, size * 0.009, 0, 7); g.strokeStyle = p.seen ? 'rgba(236,228,208,0.5)' : '#e8bb63'; g.lineWidth = 2; g.stroke(); }
  // lanterns
  for (const l of st.lanterns) {
    const [px, py] = toPx(l.x, l.z);
    g.beginPath(); g.arc(px, py, size * 0.018, 0, 7); g.fillStyle = l.lit ? '#ffc46b' : 'rgba(22,22,20,0.85)'; g.fill();
    g.strokeStyle = '#e8bb63'; g.lineWidth = 3; g.stroke();
    if (l.lit) { g.beginPath(); g.arc(px, py, size * 0.032, 0, 7); g.strokeStyle = 'rgba(255,196,107,0.4)'; g.lineWidth = 4; g.stroke(); }
  }
  // goal marker
  if (st.goal) { const [px, py] = toPx(st.goal.x, st.goal.z); g.strokeStyle = '#efe4c9'; g.setLineDash([6, 6]); g.lineWidth = 2; g.beginPath(); g.arc(px, py, size * 0.03, 0, 7); g.stroke(); g.setLineDash([]); }
  // player arrow
  const [px, py] = toPx(st.player.x, st.player.z);
  g.translate(px, py); g.rotate(-st.yaw + Math.PI);
  g.beginPath(); g.moveTo(0, -size * 0.03); g.lineTo(size * 0.018, size * 0.018); g.lineTo(0, size * 0.008); g.lineTo(-size * 0.018, size * 0.018); g.closePath();
  g.fillStyle = '#efe4c9'; g.fill(); g.strokeStyle = '#161614'; g.lineWidth = 2; g.stroke();
  g.restore();
  g.textAlign = 'left';
}
