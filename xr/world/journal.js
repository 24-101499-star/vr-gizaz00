// The Keeper's Journal: an old leather notebook Am Saber hands you at the gate.
// A real 3D object: the cover opens on its spine, pages bend as they turn, ink soaks into the paper
// when a new page unlocks. Optional: J (or Y on the left Quest controller) opens and closes it, any time.
// Pages: Z / X on a keyboard; in VR point the right laser at the left or right page and pull the trigger.
// Photos: Library of Congress, Matson Collection (public domain); Hatem Moushir, CC BY-SA 3.0 (cropped);
// Giza Zoological Gardens entrance, 1912 (public domain). Fonts: Caveat, IM Fell English, Special Elite (OFL).
import * as THREE from 'three';

const PW = 0.15, PH = 0.2;              // one page, metres
const CW = 640, CH = 854;               // page canvas (3:4)
const INK = '#2a1d12', INK2 = '#4a3422', FADE = 'rgba(74,52,34,0.55)';
const rnd = (s) => { let x = Math.sin(s * 127.1) * 43758.5453; return x - Math.floor(x); };

// ------------------------------------------------------------------ chapter content
const CHAPTERS = [
  {
    n: 1, title: "Eiffel's Bridge", photo: 'hippos-1930s.jpg',
    caption: 'Hippopotami at the Zoological Gardens, Giza, 1934-39',
    credit: 'Matson Collection, Library of Congress · public domain',
    fact: "Eiffel's company built the iron suspension bridge about ten years before the Eiffel Tower, slung between two artificial hills. It may have been the first raised walkway at any zoo in the world.",
    memory: "My father carried me across this bridge when I was six. I held the rail so hard my hand hurt. Forty years on I still touch the same rivet every night, third post on the left. Bahr was born the year I started. He yawns at me every evening, and I tip my cap back.",
    sketch: 'bridge',
  },
  {
    n: 2, title: 'The Coral Grotto', photo: 'royal-grotto.jpg',
    caption: 'The Royal Grotto, Giza Zoo, photographed in 2000',
    credit: 'Hatem Moushir · CC BY-SA 3.0 · cropped',
    fact: "The largest of the garden's grottoes dates from 1867. Its walls are desert rock, fossilised wood and coral carried from the Red Sea, built as a maze of caves for visitors to explore.",
    memory: "When I was a boy I thought the grotto was the sea itself, turned to stone. Every mother who hides in here teaches me the same lesson: give her the dark, step back, and she gives you the night.",
    sketch: 'paw',
  },
  {
    n: 3, title: 'Dawn under the Banyans', photo: 'gate-1912.jpg',
    caption: 'The old entrance, Zoological Gardens, 1912',
    credit: 'Wikimedia Commons · public domain',
    fact: "The Giza Zoological Garden opened on 1 March 1891, on about fifty feddans of Khedive Ismail's harem gardens. Many of its trees are older than the zoo itself.",
    memory: "I have watched more than fourteen thousand sunrises from this gate. Not one of them began with the clock. They begin with the birds in the banyans. Whoever reads this: open the gate gently. They are listening.",
    sketch: 'key',
  },
];

// ------------------------------------------------------------------ paper and drawing helpers
function paper(g, seed, tone = 0) {
  const grd = g.createLinearGradient(0, 0, CW, CH);
  grd.addColorStop(0, `rgb(${236 - tone},${224 - tone},${196 - tone})`); grd.addColorStop(1, `rgb(${226 - tone},${210 - tone},${178 - tone})`);
  g.fillStyle = grd; g.fillRect(0, 0, CW, CH);
  // fibres and grain
  for (let i = 0; i < 2600; i++) { const x = rnd(seed + i) * CW, y = rnd(seed + i * 1.7) * CH; g.fillStyle = `rgba(120,90,50,${0.03 + rnd(i * 3.1 + seed) * 0.05})`; g.fillRect(x, y, 1 + rnd(i) * 2, 1); }
  // foxing: small rusty spots
  for (let i = 0; i < 22; i++) { const x = rnd(seed * 3 + i) * CW, y = rnd(seed * 5 + i * 2.3) * CH, r = 2 + rnd(i * 7 + seed) * 9; const rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, 'rgba(150,95,40,0.22)'); rg.addColorStop(1, 'rgba(150,95,40,0)'); g.fillStyle = rg; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  // a soft water stain on some pages
  if (rnd(seed * 9) > 0.45) { const x = rnd(seed * 11) * CW, y = rnd(seed * 13) * CH, r = 90 + rnd(seed) * 120; g.strokeStyle = 'rgba(140,100,55,0.12)'; g.lineWidth = 3; g.beginPath(); g.ellipse(x, y, r, r * 0.8, rnd(seed) * 3, 0, 7); g.stroke(); g.fillStyle = 'rgba(160,120,70,0.05)'; g.fill(); }
  // darker, worn edges
  const v = g.createRadialGradient(CW / 2, CH / 2, CH * 0.35, CW / 2, CH / 2, CH * 0.75); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(90,60,25,0.35)'); g.fillStyle = v; g.fillRect(0, 0, CW, CH);
  // faint ruled lines like a ledger
  g.strokeStyle = 'rgba(80,100,130,0.07)'; g.lineWidth = 1; for (let y = 96; y < CH - 40; y += 34) { g.beginPath(); g.moveTo(34, y); g.lineTo(CW - 30, y); g.stroke(); }
}
// handwriting: wraps, wobbles a little, ink density varies
function hand(g, text, x, y, w, size = 30, color = INK, seed = 1, lh = 1.18) {
  g.font = `600 ${size}px Caveat, 'Segoe Print', cursive`; g.textBaseline = 'alphabetic';
  const words = text.split(' '); let line = '', ly = y, li = 0;
  const flush = () => { g.save(); g.translate(x, ly + (rnd(seed + li) - 0.5) * 2.5); g.rotate((rnd(seed * 2 + li) - 0.5) * 0.012); g.globalAlpha = 0.86 + rnd(seed * 3 + li) * 0.14; g.fillStyle = color; g.fillText(line.trim(), 0, 0); g.restore(); ly += size * lh; li++; line = ''; };
  for (const wd of words) { const t = line + wd + ' '; if (g.measureText(t).width > w && line) flush(); line += wd + ' '; }
  if (line.trim()) flush();
  return ly;
}
function typed(g, text, x, y, w, size = 15, color = INK2) {
  g.font = `${size}px 'Special Elite', 'Courier New', monospace`; g.fillStyle = color; const words = text.split(' '); let line = '', ly = y;
  for (const wd of words) { const t = line + wd + ' '; if (g.measureText(t).width > w && line) { g.fillText(line.trim(), x, ly); ly += size * 1.35; line = ''; } line += wd + ' '; }
  if (line.trim()) g.fillText(line.trim(), x, ly); return ly + size * 1.35;
}
function printed(g, text, x, y, size = 22, italic = false, color = INK, align = 'left') {
  g.font = `${italic ? 'italic ' : ''}${size}px 'IM Fell English', Georgia, serif`; g.fillStyle = color; g.textAlign = align; g.fillText(text, x, y); g.textAlign = 'left';
}
// ink stroke with a slight tremor (pen on paper)
function ink(g, pts, w = 2.2, color = INK, seed = 1) {
  g.strokeStyle = color; g.lineCap = 'round'; g.lineJoin = 'round';
  for (let i = 1; i < pts.length; i++) { g.lineWidth = w * (0.75 + rnd(seed + i) * 0.5); g.beginPath(); g.moveTo(pts[i - 1][0] + (rnd(seed + i * 3) - 0.5) * 0.8, pts[i - 1][1] + (rnd(seed + i * 5) - 0.5) * 0.8); g.lineTo(pts[i][0], pts[i][1]); g.stroke(); }
}
const curve = (f, n = 40) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
// a print taped onto the page: white border, slight tilt, photo corners, a strip of old tape
function pastePhoto(g, img, x, y, w, rot, seed, sepia = false) {
  const h = img ? w * img.height / img.width : w * 0.7;
  g.save(); g.translate(x + w / 2, y + h / 2); g.rotate(rot);
  g.shadowColor = 'rgba(40,25,10,0.35)'; g.shadowBlur = 10; g.shadowOffsetY = 4;
  g.fillStyle = '#f4efe2'; g.fillRect(-w / 2 - 12, -h / 2 - 12, w + 24, h + 24); g.shadowColor = 'transparent';
  if (img) { if (sepia) g.filter = 'sepia(0.6) brightness(1.35) contrast(1.1)'; g.drawImage(img, -w / 2, -h / 2, w, h); g.filter = 'none'; }
  else { g.fillStyle = '#bdb3a0'; g.fillRect(-w / 2, -h / 2, w, h); }
  // aged gloss
  const gl = g.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2); gl.addColorStop(0, 'rgba(255,240,210,0.12)'); gl.addColorStop(1, 'rgba(120,80,30,0.14)'); g.fillStyle = gl; g.fillRect(-w / 2, -h / 2, w, h);
  g.fillStyle = '#1e1812'; for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { g.beginPath(); g.moveTo(sx * (w / 2 + 12), sy * (h / 2 + 12)); g.lineTo(sx * (w / 2 + 12 - 34), sy * (h / 2 + 12)); g.lineTo(sx * (w / 2 + 12), sy * (h / 2 + 12 - 34)); g.fill(); }
  g.rotate(-0.25 + rnd(seed) * 0.1); g.fillStyle = 'rgba(232,214,168,0.62)'; g.fillRect(-46, -h / 2 - 26, 92, 28);
  g.restore();
  return h;
}

// ------------------------------------------------------------------ sketches (drawn in ink, like a keeper's notebook)
function sketch(g, kind, x, y, s, seed) {
  g.save(); g.translate(x, y);
  if (kind === 'bridge') {
    const L = 230 * s, H = 70 * s, dy = 90 * s;
    ink(g, [[0, dy], [L, dy]], 2.4, INK, seed);
    for (const px of [18 * s, L - 18 * s]) { ink(g, [[px - 10 * s, dy + 20 * s], [px - 7 * s, dy - H], [px + 7 * s, dy - H], [px + 10 * s, dy + 20 * s]], 2.2, INK, seed + px); ink(g, curve((t) => [px - 7 * s + 14 * s * t, dy - H + 12 * s - Math.sin(t * Math.PI) * 14 * s], 12), 1.6, INK, seed + 9); }
    const cab = curve((t) => [18 * s + t * (L - 36 * s), dy - H + 4 * s + Math.pow(2 * t - 1, 2) * -1 * (H - 18 * s) + (H - 18 * s)], 30);
    ink(g, cab, 1.8, INK, seed + 3);
    for (let i = 1; i < 14; i++) { const t = i / 14, cx = 18 * s + t * (L - 36 * s), cy = dy - H + 4 * s + (1 - Math.pow(2 * t - 1, 2)) * (H - 18 * s) * 0 + Math.pow(2 * t - 1, 2) * 0; const yy = cab[Math.round(t * 30)][1]; ink(g, [[cx, yy], [cx, dy]], 1.0, INK2, seed + i); void cy; }
    ink(g, curve((t) => [-6 * s + t * (L + 12 * s), dy + 34 * s + Math.sin(t * 18) * 2 * s], 40), 1, FADE, seed + 40);
    g.font = `600 ${22 * s}px Caveat, cursive`; g.fillStyle = INK2; g.fillText('iron & rivets, 1875-79', 30 * s, dy + 62 * s);
    g.fillText('third post: my rivet', L - 150 * s, dy - H - 10 * s);
    ink(g, [[L - 60 * s, dy - H - 4 * s], [L - 20 * s, dy - H + 22 * s]], 1.2, INK2, seed + 77);
  } else if (kind === 'paw') {
    const pad = (cx, cy, rx, ry, r) => { g.save(); g.translate(cx, cy); g.rotate(r); g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, 7); g.fillStyle = 'rgba(42,29,18,0.85)'; g.fill(); g.restore(); };
    pad(80 * s, 110 * s, 36 * s, 28 * s, 0);
    for (const [dx, dy, r] of [[-38, -32, -0.35], [-12, -52, -0.1], [16, -52, 0.1], [42, -30, 0.35]]) { pad(80 * s + dx * s, 110 * s + dy * s, 11 * s, 15 * s, r); ink(g, [[80 * s + dx * s * 1.15, 110 * s + (dy - 17) * s], [80 * s + dx * s * 1.25, 110 * s + (dy - 27) * s]], 2.4, INK, seed + dx); }
    g.font = `600 ${21 * s}px Caveat, cursive`; g.fillStyle = INK2;
    g.fillText('cheetah print: the claws show', 150 * s, 70 * s); g.fillText('(they never fully hide them)', 150 * s, 94 * s);
    // two eyes shining in the dark
    g.fillStyle = 'rgba(30,22,14,0.75)'; g.beginPath(); g.ellipse(225 * s, 150 * s, 70 * s, 30 * s, 0, 0, 7); g.fill();
    for (const ex of [205, 245]) { const rg = g.createRadialGradient(ex * s, 150 * s, 0, ex * s, 150 * s, 12 * s); rg.addColorStop(0, 'rgba(225,245,170,1)'); rg.addColorStop(1, 'rgba(225,245,170,0)'); g.fillStyle = rg; g.beginPath(); g.arc(ex * s, 150 * s, 12 * s, 0, 7); g.fill(); }
    g.fillStyle = INK2; g.fillText('eye-shine in the torch', 160 * s, 198 * s);
  } else if (kind === 'key') {
    ink(g, curve((t) => [60 * s + Math.cos(t * Math.PI * 2) * 30 * s, 70 * s + Math.sin(t * Math.PI * 2) * 30 * s], 36), 2.6, INK, seed);
    ink(g, curve((t) => [60 * s + Math.cos(t * Math.PI * 2) * 15 * s, 70 * s + Math.sin(t * Math.PI * 2) * 15 * s], 24), 1.6, INK, seed + 2);
    ink(g, [[90 * s, 68 * s], [230 * s, 68 * s]], 2.6, INK, seed + 4); ink(g, [[90 * s, 76 * s], [230 * s, 76 * s]], 2.0, INK, seed + 5);
    ink(g, [[200 * s, 76 * s], [200 * s, 102 * s], [214 * s, 102 * s], [214 * s, 90 * s], [224 * s, 90 * s], [224 * s, 104 * s], [232 * s, 104 * s], [232 * s, 76 * s]], 2.0, INK, seed + 6);
    g.font = `600 ${22 * s}px Caveat, cursive`; g.fillStyle = INK2; g.fillText('the gate key, brass, worn smooth', 40 * s, 140 * s);
    // a banyan leaf
    g.save(); g.translate(300 * s, 70 * s); g.rotate(0.5);
    ink(g, curve((t) => [Math.sin(t * Math.PI) * 26 * s, -50 * s + t * 100 * s], 24), 1.8, INK, seed + 8); ink(g, curve((t) => [-Math.sin(t * Math.PI) * 26 * s, -50 * s + t * 100 * s], 24), 1.8, INK, seed + 9);
    ink(g, [[0, -50 * s], [0, 64 * s]], 1.2, INK2, seed + 10); for (let i = 1; i < 6; i++) { const yy = -50 * s + i * 17 * s; ink(g, [[0, yy], [18 * s, yy - 10 * s]], 0.9, INK2, seed + i); ink(g, [[0, yy], [-18 * s, yy - 10 * s]], 0.9, INK2, seed + i + 20); }
    g.restore();
  }
  g.restore();
}

// ------------------------------------------------------------------ the journal
export class Journal {
  constructor(G, scene) {
    this.G = G; this.scene = scene; this.have = false; this.isOpen = false; this.openK = 0; this.spread = 0;
    this.unlocked = [false, false, false]; this.hidden = false; this.seen = new Set([0]); this.reveal = {}; this.flip = null; this.imgs = {};
    try { const s = JSON.parse(localStorage.getItem('gz-journal') || 'null'); if (s) { this.unlocked = s.u || this.unlocked; this.hidden = !!s.h; this.have = !!s.have; } } catch (e) {}
  }
  save() { try { localStorage.setItem('gz-journal', JSON.stringify({ u: this.unlocked, h: this.hidden, have: this.have })); } catch (e) {} }

  async load() {
    const base = 'xr/world/assets/';
    const fonts = [['Caveat', 'caveat-latin-600-normal.woff2', { weight: '600' }], ['IM Fell English', 'im-fell-english-latin-400-normal.woff2', {}], ['IM Fell English', 'im-fell-english-latin-400-italic.woff2', { style: 'italic' }], ['Special Elite', 'special-elite-latin-400-normal.woff2', {}]];
    await Promise.all(fonts.map(async ([fam, file, d]) => { try { const f = new FontFace(fam, `url(${base}fonts/${file})`, d); await f.load(); document.fonts.add(f); } catch (e) {} }));
    await Promise.all(CHAPTERS.map((c) => new Promise((res) => { const im = new Image(); im.onload = () => { this.imgs[c.photo] = im; res(); }; im.onerror = res; im.src = base + 'journal/' + c.photo; })));
    const al = new THREE.AudioLoader(); this.turnBufs = [];
    for (let i = 1; i <= 3; i++) al.load(`${base}audio/page-turn-${i}.mp3`, (b) => this.turnBufs.push(b), undefined, () => {});
  }

  // ---------------------------------------------------------------- page drawing (canvases are cached, 4 textures reused)
  pageCount() { return 14; }   // 7 spreads: intro, ch1, ch2, ch3, hidden, conservation timeline, credits
  drawPage(i) {
    this.cache ??= {}; const key = i + ':' + this.stateKey(i); if (this.cache[i]?.key === key) return this.cache[i].c;
    const c = this.cache[i]?.c || document.createElement('canvas'); c.width = CW; c.height = CH; const g = c.getContext('2d');
    const sp = Math.floor(i / 2), left = i % 2 === 0;
    paper(g, i * 13.7 + 3, sp === 6 ? 6 : 0);
    // gutter shadow toward the spine
    const gx = left ? CW : 0, gs = g.createLinearGradient(gx, 0, left ? CW - 70 : 70, 0); gs.addColorStop(0, 'rgba(60,40,15,0.32)'); gs.addColorStop(1, 'rgba(60,40,15,0)'); g.fillStyle = gs; g.fillRect(left ? CW - 70 : 0, 0, 70, CH);
    if (sp === 0) {
      if (left) {
        printed(g, 'GIZA ZOOLOGICAL GARDEN', CW / 2, 150, 30, false, INK2, 'center');
        this.emblem(g, CW / 2, 300, 92, 'rgba(70,40,20,0.75)');
        printed(g, 'Night Keeper\u2019s Journal', CW / 2, 460, 34, true, INK, 'center');
        hand(g, 'Property of Saber Abdel-Hady, night keeper.', 70, 560, 520, 32, INK, 4);
        hand(g, 'If found, please return to the gatehouse.', 70, 610, 520, 28, INK2, 5);
      } else {
        hand(g, 'To whoever walks with me tonight,', 56, 140, 540, 34, INK, 7);
        hand(g, 'I leave a page for every part of the night. Read them when you like. The animals come first, the journal can wait.', 56, 200, 530, 31, INK, 8);
        hand(g, '\u2014 S.', 430, 450, 200, 36, INK, 9);
        g.globalAlpha = 0.5; this.emblem(g, 470, 640, 54, 'rgba(120,30,30,0.6)', true); g.globalAlpha = 1;
      }
    } else if (sp >= 1 && sp <= 3) {
      const ch = CHAPTERS[sp - 1], open = this.unlocked[sp - 1];
      if (!open) { hand(g, 'Chapter ' + ['one', 'two', 'three'][sp - 1] + '\u2026', left ? 70 : 60, 150, 500, 34, FADE, sp * 9); if (!left) hand(g, 'This page is still blank. It fills in on its own when the night gets there.', 60, 230, 500, 28, FADE, sp * 11); }
      else if (left) {
        printed(g, ['I', 'II', 'III'][sp - 1] + '.  ' + ch.title, 56, 96, 34, false, INK);
        const h = pastePhoto(g, this.imgs[ch.photo], 74, 140, 470, -0.035 + sp * 0.012, sp * 5);
        typed(g, ch.caption, 70, 140 + h + 58, 500, 15);
        typed(g, ch.credit, 70, 140 + h + 80, 500, 12, 'rgba(74,52,34,0.75)');
        g.fillStyle = 'rgba(74,52,34,0.18)'; g.fillRect(56, 140 + h + 112, 528, 1.5);
        printed(g, 'From the records', 56, 140 + h + 150, 20, true, INK2);
        g.font = "19px 'IM Fell English', Georgia, serif"; g.fillStyle = INK; this.wrapPrinted(g, ch.fact, 56, 140 + h + 180, 528, 19);
      } else {
        const y = hand(g, ch.memory, 52, 110, 540, 31, INK, sp * 17);
        hand(g, '\u2014 S.', 470, y + 4, 120, 34, INK, sp * 19);
        sketch(g, ch.sketch, 60, Math.max(y + 40, 560), 1.25, sp * 23);
      }
    } else if (sp === 4) {
      this.saberPhoto = this.saberPhoto || this.G.story?.saberPhoto;
      if (!this.hidden) {
        if (left) { hand(g, '', 0, 0, 10); g.globalAlpha = 0.55; hand(g, 'Not yet.', 230, 420, 300, 40, FADE, 31); g.globalAlpha = 1; }
        else this.waxSeal(g, CW / 2, CH / 2, false);
      } else if (left) {
        printed(g, 'The keeper, on opening day', CW / 2, 92, 30, true, '#3a2a1a', 'center');
        printed(g, '1 March 1891', CW / 2, 128, 24, false, '#3a2a1a', 'center');
        if (this.saberPhoto) pastePhoto(g, this.saberPhoto, 110, 160, 420, 0.02, 41, true);
        this.waxSeal(g, 540, 760, true);
      } else {
        hand(g, 'You found the last page.', 52, 140, 540, 38, INK, 43);
        hand(g, 'The best part of my job? Every day I make a new friend. Today it was you.', 52, 210, 540, 32, INK, 44);
        hand(g, 'Am Saber', 365, 420, 210, 38, INK, 45);
        g.globalAlpha = 0.35; this.emblem(g, CW / 2, 640, 70, 'rgba(70,40,20,0.8)'); g.globalAlpha = 1;
      }
    } else if (sp === 5) {
      if (left) {   // the garden through time
        printed(g, 'The garden through time', 56, 96, 32, false, INK);
        const ev = [['1867', 'The great grotto is built of desert rock, fossilised wood and Red Sea coral.'], ['1875-79', 'Eiffel\u2019s company hangs the iron suspension bridge between two hills.'], ['1891', 'On 1 March the Zoological Garden opens to the public.'], ['2023', 'In July the zoo closes for a full renovation.'], ['2027', 'Reopening planned. The animals are waiting.']];
        g.strokeStyle = 'rgba(74,52,34,0.55)'; g.lineWidth = 2; g.beginPath(); g.moveTo(96, 150); g.lineTo(96, 150 + (ev.length - 1) * 128); g.stroke();
        ev.forEach(([yr, t], k) => { const y = 150 + k * 128; g.fillStyle = k === ev.length - 1 ? '#a3762e' : INK; g.beginPath(); g.arc(96, y, 9, 0, 7); g.fill();
          printed(g, yr, 122, y + 8, 26, false, INK); g.font = "18px 'IM Fell English', Georgia, serif"; g.fillStyle = INK2; this.wrapPrinted(g, t, 122, y + 38, 450, 18); });
      } else {   // the residents on the IUCN Red List
        printed(g, 'On the Red List', 56, 96, 32, false, INK); typed(g, 'IUCN status of the ten residents', 56, 126, 500, 14);
        const groups = [['Endangered', '#8e2b22', ['Reticulated giraffe', 'African elephant']], ['Vulnerable', '#b8612a', ['Lion', 'Cheetah', 'Hippopotamus']], ['Near Threatened', '#b59a3a', ['Plains zebra', 'White rhinoceros']], ['Least Concern', '#5d7a45', ['Ostrich', 'Nile crocodile', 'Greater flamingo']]];
        let y = 176; for (const [st, col, list] of groups) { g.fillStyle = col; g.fillRect(56, y - 18, 14, 14); printed(g, st, 82, y - 5, 22, false, INK); y += 26; for (const n of list) { hand(g, n, 92, y + 6, 460, 28, INK2, y); y += 32; } y += 22; }
        hand(g, 'Every one of them is worth the night shift. \u2014 S.', 56, Math.min(y + 30, 800), 540, 27, INK, 77);
      }
    } else {
      if (left) {
        printed(g, 'Credits', 56, 100, 32, false, INK);
        let y = 150;
        for (const t of ['Photographs', 'Hippopotami, Zoological Gardens, 1934-39. G. Eric and Edith Matson Photograph Collection, Library of Congress. Public domain.', 'The Royal Grotto, Giza Zoo, 2000. Photo: Hatem Moushir, CC BY-SA 3.0 (cropped), via Wikimedia Commons.', 'Old entrance, Zoological Gardens, 1912. Public domain, via Wikimedia Commons.', 'The 1891 portrait is an illustration made for this story.', 'Fonts: Caveat, IM Fell English, Special Elite (SIL Open Font License).', 'Sounds: Moodist library (CC0 / Pixabay Content License).'])
          y = typed(g, t, 56, y, 520, t === 'Photographs' ? 17 : 14) + 10;
      } else { g.globalAlpha = 0.4; this.emblem(g, CW / 2, CH / 2, 120, 'rgba(70,40,20,0.7)'); g.globalAlpha = 1; }
    }
    this.cache[i] = { c, key }; return c;
  }
  stateKey(i) { const sp = Math.floor(i / 2); return sp >= 1 && sp <= 3 ? +this.unlocked[sp - 1] : sp === 4 ? +this.hidden : 0; }
  wrapPrinted(g, text, x, y, w, size) { const words = text.split(' '); let line = '', ly = y; for (const wd of words) { const t = line + wd + ' '; if (g.measureText(t).width > w && line) { g.fillText(line.trim(), x, ly); ly += size * 1.4; line = ''; } line += wd + ' '; } g.fillText(line.trim(), x, ly); }
  emblem(g, x, y, r, color, stamp = false) {
    g.save(); g.translate(x, y); g.strokeStyle = color; g.fillStyle = color; g.lineWidth = r * 0.04;
    g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); g.beginPath(); g.arc(0, 0, r * 0.86, 0, 7); g.stroke();
    // date palm and a small elephant, the garden's oldest residents
    g.lineWidth = r * 0.05; g.beginPath(); g.moveTo(-r * 0.25, r * 0.55); g.quadraticCurveTo(-r * 0.2, 0, -r * 0.3, -r * 0.35); g.stroke();
    for (let k = 0; k < 6; k++) { const a = -Math.PI / 2 + (k - 2.5) * 0.45; g.beginPath(); g.moveTo(-r * 0.3, -r * 0.35); g.quadraticCurveTo(-r * 0.3 + Math.cos(a) * r * 0.25, -r * 0.35 + Math.sin(a) * r * 0.35 - r * 0.05, -r * 0.3 + Math.cos(a) * r * 0.42, -r * 0.35 + Math.sin(a) * r * 0.2 + r * 0.12); g.stroke(); }
    g.beginPath(); g.ellipse(r * 0.22, r * 0.22, r * 0.3, r * 0.2, 0, 0, 7); g.fill();
    g.beginPath(); g.arc(r * 0.5, r * 0.08, r * 0.13, 0, 7); g.fill();
    g.lineWidth = r * 0.06; g.beginPath(); g.moveTo(r * 0.6, r * 0.12); g.quadraticCurveTo(r * 0.7, r * 0.3, r * 0.62, r * 0.45); g.stroke();
    for (const lx of [0.02, 0.14, 0.3, 0.4]) g.fillRect(r * lx, r * 0.3, r * 0.08, r * 0.22);
    g.font = `${r * 0.17}px 'IM Fell English', Georgia, serif`; g.textAlign = 'center';
    const txt = stamp ? 'NIGHT KEEPER  \u00b7  GIZA  \u00b7' : 'GIZA ZOOLOGICAL GARDEN  \u00b7  1891  \u00b7';
    for (let k = 0; k < txt.length; k++) { const a = -Math.PI / 2 + (k - txt.length / 2) * (Math.PI * 1.9 / txt.length); g.save(); g.rotate(a + Math.PI / 2); g.fillText(txt[k], 0, -r * 0.68); g.restore(); }
    g.restore();
  }
  waxSeal(g, x, y, broken) {
    g.save(); g.translate(x, y);
    // the ribbon that held the last pages shut
    g.fillStyle = 'rgba(120,20,25,0.85)'; g.fillRect(-CW, -10, CW * 2, 20);
    const rg = g.createRadialGradient(-14, -14, 4, 0, 0, 64); rg.addColorStop(0, '#c2353a'); rg.addColorStop(1, '#5e0d12'); g.fillStyle = rg;
    g.beginPath(); for (let k = 0; k <= 24; k++) { const a = k / 24 * Math.PI * 2, rr = 58 + Math.sin(k * 2.7) * 6; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } g.fill();
    g.strokeStyle = 'rgba(40,0,0,0.5)'; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 38, 0, 7); g.stroke();
    g.font = "bold 40px 'IM Fell English', Georgia, serif"; g.fillStyle = 'rgba(40,0,0,0.6)'; g.textAlign = 'center'; g.fillText('S', 0, 14);
    if (broken) { g.strokeStyle = 'rgba(30,0,0,0.85)'; g.lineWidth = 4; g.beginPath(); g.moveTo(-50, -30); g.lineTo(-8, 4); g.lineTo(10, -6); g.lineTo(52, 34); g.stroke(); }
    else { g.font = "600 26px Caveat, cursive"; g.fillStyle = FADE; g.fillText('to be opened at dawn', 0, 120); }
    g.restore();
  }

  // ---------------------------------------------------------------- 3D book
  build() {
    const root = new THREE.Group(); root.name = 'journal'; root.visible = false; this.root = root;
    // leather cover texture
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 683; const g = cv.getContext('2d');
    g.fillStyle = '#4a2a16'; g.fillRect(0, 0, 512, 683);
    for (let i = 0; i < 9000; i++) { const x = rnd(i * 1.3) * 512, y = rnd(i * 2.9) * 683, l = rnd(i * 4.1); g.fillStyle = l > 0.5 ? `rgba(255,220,180,${0.02 + l * 0.03})` : `rgba(0,0,0,${0.05 + l * 0.08})`; g.fillRect(x, y, 2, 2); }
    const wear = g.createRadialGradient(256, 340, 120, 256, 340, 420); wear.addColorStop(0, 'rgba(0,0,0,0)'); wear.addColorStop(1, 'rgba(20,8,2,0.55)'); g.fillStyle = wear; g.fillRect(0, 0, 512, 683);
    for (let i = 0; i < 40; i++) { g.strokeStyle = `rgba(210,170,120,${0.05 + rnd(i) * 0.08})`; g.lineWidth = 1; g.beginPath(); const x = rnd(i * 7) * 512, y = rnd(i * 9) * 683; g.moveTo(x, y); g.lineTo(x + (rnd(i) - 0.5) * 60, y + (rnd(i * 3) - 0.5) * 30); g.stroke(); }
    const gold = (c) => { const gg = c.createLinearGradient(0, 0, 512, 683); gg.addColorStop(0, '#e8c77a'); gg.addColorStop(0.5, '#a9803a'); gg.addColorStop(1, '#d9b465'); return gg; };
    g.strokeStyle = gold(g); g.lineWidth = 4; g.strokeRect(28, 28, 456, 627); g.lineWidth = 1.5; g.strokeRect(40, 40, 432, 603);
    g.save(); g.globalAlpha = 0.95; this.emblem(g, 256, 330, 100, gold(g)); g.restore();
    g.fillStyle = gold(g); g.textAlign = 'center'; g.font = "34px 'IM Fell English', Georgia, serif"; g.fillText('THE KEEPER\u2019S', 256, 140); g.fillText('JOURNAL', 256, 182);
    g.font = "22px 'IM Fell English', Georgia, serif"; g.fillText('S.  \u00b7  NIGHT WATCH', 256, 560);
    const ct = new THREE.CanvasTexture(cv); ct.colorSpace = THREE.SRGBColorSpace; ct.anisotropy = 4;
    const leather = new THREE.MeshStandardMaterial({ map: ct, roughness: 0.68, metalness: 0.05, emissive: 0x2a160a, emissiveMap: ct, emissiveIntensity: 0.55 });
    const leatherPlain = new THREE.MeshStandardMaterial({ color: 0x3d2212, roughness: 0.75, emissive: 0x1a0c04, emissiveIntensity: 0.6 });
    const edges = new THREE.MeshStandardMaterial({ color: 0xd8c7a0, roughness: 0.95, emissive: 0x3a3020, emissiveIntensity: 0.6 });
    const T = 0.0035, BLOCK = 0.016;
    // back board + page block (right side)
    const back = new THREE.Mesh(new THREE.BoxGeometry(PW + 0.006, PH + 0.008, T), leatherPlain); back.position.set(PW / 2, 0, -BLOCK - T / 2); root.add(back);
    const block = new THREE.Mesh(new THREE.BoxGeometry(PW - 0.002, PH - 0.004, BLOCK), edges); block.position.set(PW / 2, 0, -BLOCK / 2); root.add(block);
    const spine = new THREE.Mesh(new THREE.CylinderGeometry(BLOCK / 2 + T, BLOCK / 2 + T, PH + 0.008, 12, 1, true, Math.PI, Math.PI), leatherPlain); spine.position.set(0, 0, -BLOCK / 2); root.add(spine);
    // cover: pivots on the spine; its inner face carries the left page
    const pivot = new THREE.Group(); root.add(pivot); this.coverPivot = pivot;
    const coverMats = [leatherPlain, leatherPlain, leatherPlain, leatherPlain, leather, leatherPlain];
    const cover = new THREE.Mesh(new THREE.BoxGeometry(PW + 0.006, PH + 0.008, T), coverMats); cover.position.set(PW / 2, 0, T / 2 + 0.0005); pivot.add(cover);
    // static pages
    this.mkPageMat = (flipBack = false) => {
      const tex = new THREE.CanvasTexture(document.createElement('canvas')); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      if (flipBack) { tex.repeat.x = -1; tex.offset.x = 1; }   // the back of a turning page reads the right way round
      const m = new THREE.MeshLambertMaterial({ map: tex, side: flipBack ? THREE.BackSide : THREE.FrontSide });
      m.userData.u = { uReveal: { value: 1 }, uSelf: { value: 0.62 } };
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, m.userData.u);
        sh.fragmentShader = 'uniform float uReveal; uniform float uSelf;\n' + sh.fragmentShader
          .replace('#include <map_fragment>', `
            vec4 texelColor = texture2D( map, vMapUv );
            // ink soaks in from the top of the page, with a ragged, wet edge
            float nz = sin(vMapUv.x * 47.0 + vMapUv.y * 13.0) * 0.5 + sin(vMapUv.x * 113.0 - vMapUv.y * 71.0) * 0.25 + 0.5;
            float front = (1.0 - vMapUv.y) + nz * 0.07;
            float shown = 1.0 - smoothstep(uReveal - 0.05, uReveal + 0.02, front);
            vec3 blank = vec3(0.90, 0.85, 0.74);
            float wet = smoothstep(0.0, 0.05, uReveal - front) * (1.0 - smoothstep(0.05, 0.16, uReveal - front));
            texelColor.rgb = mix(blank, texelColor.rgb * (1.0 - wet * 0.25), shown);
            diffuseColor *= texelColor;`)
          .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = diffuseColor.rgb * uSelf;');
      };
      return m;
    };
    this.leftMat = this.mkPageMat(); this.rightMat = this.mkPageMat();
    const pg = new THREE.PlaneGeometry(PW - 0.004, PH - 0.006);
    this.leftPage = new THREE.Mesh(pg, this.leftMat); this.leftPage.position.set(PW / 2, 0, T + 0.0012); this.leftPage.rotation.y = 0; pivot.add(this.leftPage);
    this.leftPage.rotation.y = Math.PI;   // faces the reader once the cover is open
    this.leftPage.position.set(PW / 2, 0, -0.0007);
    this.rightPage = new THREE.Mesh(pg, this.rightMat); this.rightPage.position.set(PW / 2, 0, 0.0007); root.add(this.rightPage);
    // the page that turns: a strip of segments bent around the spine
    const fg = new THREE.PlaneGeometry(PW - 0.004, PH - 0.006, 20, 1); fg.translate((PW - 0.004) / 2, 0, 0); this.flipGeo = fg; this.flipBase = fg.attributes.position.array.slice();
    this.flipFrontMat = this.mkPageMat(); this.flipBackMat = this.mkPageMat(true);
    this.flipFront = new THREE.Mesh(fg, this.flipFrontMat); this.flipBack = new THREE.Mesh(fg, this.flipBackMat);
    this.flipFront.visible = this.flipBack.visible = false; this.flipFront.frustumCulled = this.flipBack.frustumCulled = false;
    root.add(this.flipFront, this.flipBack);
    // little hint plate under the book (screens only)
    this.scene.add(root);
    this.setSpread(0);
    // the closed journal Saber holds out at the gate (a smaller twin)
    const gift = root.clone(true); gift.visible = false; gift.scale.setScalar(0.9); this.gift = gift;
    return gift;
  }
  setTex(mat, i) { const c = this.drawPage(i); mat.map.image = c; mat.map.needsUpdate = true; }
  setSpread(s) {
    this.spread = THREE.MathUtils.clamp(s, 0, this.maxSpread());
    this.setTex(this.leftMat, this.spread * 2); this.setTex(this.rightMat, this.spread * 2 + 1);
    // a page unlocked while the book was closed writes itself the first time you see it
    if (this.reveal[this.spread] === 'pending') { this.reveal[this.spread] = 0; }
    const r = this.reveal[this.spread]; const v = typeof r === 'number' ? r : 1.3;
    this.leftMat.userData.u.uReveal.value = v; this.rightMat.userData.u.uReveal.value = typeof r === 'number' ? r - 0.6 : 1.3;
  }
  maxSpread() { return 6; }

  // ---------------------------------------------------------------- actions
  give(silent = false) {
    if (this.have) return; this.have = true; this.save();
    if (!silent) this.G.sound.ui?.('pickup');
    const xr = this.G.player.xr;
    this.G.ui.toast('The Keeper\u2019s Journal', 'Am Saber\u2019s notebook is yours', xr ? 'Press Y on the left controller to open it, any time.' : 'Press J to open it any time. Z and X turn the pages.');
  }
  toggle(force) {
    if (!this.have) return;
    const want = force ?? !this.isOpen; if (want === this.isOpen) return;
    this.isOpen = want; this.root.visible = true; this.turnSound(0.6);
    if (want) { const next = this.firstNewSpread(); if (next != null) this.setSpread(next); this.glint = 0; }
    const hint = document.getElementById('jhint'); if (hint) hint.hidden = !want || this.G.player.xr;
    document.body.classList.toggle('journal-open', want && !this.G.player.xr);
  }
  firstNewSpread() { for (let s = 1; s <= 4; s++) if (this.reveal[s] === 'pending' || (typeof this.reveal[s] === 'number' && this.reveal[s] < 1.2)) return s; return null; }
  turn(dir) {
    if (!this.isOpen || this.flip || this.openK < 0.95) return;
    const to = this.spread + dir; if (to < 0 || to > this.maxSpread()) { this.G.player.controllers?.forEach((c) => this.G.player.haptic(c, 0.1, 20)); return; }
    // forward: the right page lifts and lands on the left; backward: the reverse
    const fwd = dir > 0;
    this.setTex(this.flipFrontMat, fwd ? this.spread * 2 + 1 : to * 2 + 1);
    this.setTex(this.flipBackMat, fwd ? to * 2 : this.spread * 2);
    for (const m of [this.flipFrontMat, this.flipBackMat]) m.userData.u.uReveal.value = 1.3;
    if (fwd) this.setTex(this.rightMat, to * 2 + 1); else this.setTex(this.leftMat, to * 2);
    this.flip = { t: 0, fwd, to }; this.flipFront.visible = this.flipBack.visible = true; this.turnSound(1);
    const c = this.G.player.controllers?.[1]; if (c) this.G.player.haptic(c, 0.15, 25);
  }
  unlock(n) {   // n: 1..3 chapters, 4: the hidden page
    if (n <= 3) { if (this.unlocked[n - 1]) return; this.unlocked[n - 1] = true; } else { if (this.hidden) return; this.hidden = true; }
    this.save(); this.cache && delete this.cache[n * 2]; this.cache && delete this.cache[n * 2 + 1];
    this.reveal[n] = 'pending'; this.glint = 3;
    if (this.isOpen) this.setSpread(n);
    const xr = this.G.player.xr, msg = n === 4 ? 'The sealed page has opened.' : 'A new page has written itself.';
    setTimeout(() => this.G.ui.toast('The Keeper\u2019s Journal', msg, xr ? 'Y on the left controller to read it.' : 'Press J to read it.'), 1200);
    this.G.sound.ui?.('hover');
  }
  turnSound(v = 1) { const s = this.G.sound; if (!s?.enabled || !this.turnBufs?.length) return; const src = s.ctx.createBufferSource(); src.buffer = this.turnBufs[Math.floor(Math.random() * this.turnBufs.length)]; src.playbackRate.value = 0.92 + Math.random() * 0.16; const gn = s.ctx.createGain(); gn.gain.value = 0.9 * v; src.connect(gn); gn.connect(s.fx); src.start(); }

  // laser on the open book (VR): which half was hit
  hitTest(ray) {
    if (!this.isOpen || this.openK < 0.9) return null;
    const r = this.root; r.updateMatrixWorld(true);
    const n = new THREE.Vector3(0, 0, 1).transformDirection(r.matrixWorld), o = new THREE.Vector3().setFromMatrixPosition(r.matrixWorld);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n, o); const hit = new THREE.Vector3();
    if (!ray.ray.intersectPlane(plane, hit)) return null;
    const local = r.worldToLocal(hit.clone()); if (Math.abs(local.y) > PH / 2 || Math.abs(local.x) > PW) return null;
    return { side: local.x < 0 ? 'left' : 'right', point: hit, distance: hit.distanceTo(ray.ray.origin) };
  }

  update(dt, camera) {
    if (!this.root) return;
    const P = this.G.player, k = this.openK;
    this.openK = THREE.MathUtils.clamp(k + (this.isOpen ? dt : -dt) * 2.2, 0, 1);
    const e = this.openK * this.openK * (3 - 2 * this.openK);
    if (this.openK <= 0 && !this.isOpen) { this.root.visible = false; return; }
    // where the book is held
    const hand = P.xr ? (P.hands?.left || P.controllers?.[0]) : null;
    if (hand?.userData?.grip) {
      const gp = hand.userData.grip; gp.updateMatrixWorld(true);
      const pos = new THREE.Vector3(0.0, 0.07, -0.1).applyMatrix4(gp.matrixWorld);
      const cam = camera.getWorldPosition(new THREE.Vector3());
      this.root.position.copy(pos);
      this.root.lookAt(cam); this.root.rotateX(-0.25);
      this.root.position.add(new THREE.Vector3(-PW * 0.0, 0, 0));
      this.root.scale.setScalar(1.1);
    } else {
      camera.updateMatrixWorld(true);
      const rise = 1 - e;   // lifts into view from below
      const local = new THREE.Vector3(0, -0.045 - rise * 0.25, -0.33);
      this.root.position.copy(local.applyMatrix4(camera.matrixWorld));
      this.root.quaternion.copy(camera.getWorldQuaternion(new THREE.Quaternion())); this.root.rotateX(-0.3 - rise * 0.6);
      this.root.scale.setScalar(1);
    }
    // the cover swings open on its spine
    this.coverPivot.rotation.y = -Math.PI * e * 0.985;
    this.rightPage.visible = this.leftPage.visible = this.openK > 0.05;
    // ink soaking in on a newly unlocked spread
    const r = this.reveal[this.spread];
    if (typeof r === 'number' && r < 1.6 && this.openK > 0.9) {
      const nr = r + dt * 0.32; this.reveal[this.spread] = nr;
      this.leftMat.userData.u.uReveal.value = nr; this.rightMat.userData.u.uReveal.value = nr - 0.6;
      if (r < 0.02) this.turnSound(0.3);
    }
    // the turning page: lifts, bends in the middle, lands flat
    if (this.flip) {
      const F = this.flip; F.t += dt / 0.75; const t = Math.min(1, F.t), s = t * t * (3 - 2 * t);
      const ang = (F.fwd ? s : 1 - s) * Math.PI;   // 0: lying on the right, PI: lying on the left
      const bend = Math.sin(s * Math.PI) * 0.55, pos = this.flipGeo.attributes.position, b = this.flipBase;
      for (let i = 0; i < pos.count; i++) {
        const x0 = b[i * 3], y0 = b[i * 3 + 1], u = x0 / PW;
        const a = ang + bend * u * u * (F.fwd ? -1 : 1);   // the free edge lags behind the spine
        pos.setXYZ(i, Math.cos(a) * x0, y0, Math.sin(a) * x0 * 0.98 + 0.0015);
      }
      pos.needsUpdate = true; this.flipGeo.computeVertexNormals();
      if (t >= 1) {
        this.flip = null; this.flipFront.visible = this.flipBack.visible = false; this.setSpread(F.to);
        if (this.reveal[F.to] === 'pending') this.reveal[F.to] = 0;
      }
    }
    // a faint golden glint on the cover when a page is waiting
    this.glint = Math.max(0, (this.glint || 0) - dt);
  }
}
