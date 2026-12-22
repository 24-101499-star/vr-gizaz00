// In-headset interface: wrist menu (left hand), map / field guide / help boards, info cards, toasts, subtitles.
import * as THREE from 'three';
import { Panel, C, FONT_D, FONT_B, drawMap, wrap, roundRect } from './ui3d.js';
import { SPECIES, ROUTES } from './data.js';

export class XRUI {
  constructor(game) {
    this.g = game;
    this.wrist = new Panel(0.26, 0.34, 640);
    this.board = new Panel(1.3, 0.9, 1400);
    this.card = new Panel(0.72, 0.36, 900);
    this.toastP = new Panel(0.62, 0.2, 800);
    this.subP = new Panel(1.1, 0.12, 1200);
    this.panels = [this.wrist, this.board, this.card, this.toastP, this.subP];
    this.boardMode = null; this.guideIdx = 0;
    this.toastT = 0; this.subT = 0; this.cardData = null;
  }

  attach(scene, camera, leftGrip) {
    this.scene = scene; this.camera = camera;
    for (const p of [this.board, this.card]) scene.add(p.mesh);
    camera.add(this.toastP.mesh); this.toastP.mesh.position.set(0, -0.26, -1.1);
    camera.add(this.subP.mesh); this.subP.mesh.position.set(0, -0.42, -1.4);
    this.leftGrip = leftGrip;
  }
  bindWrist(grip) {
    if (this.wrist.mesh.parent === grip) return;
    grip.add(this.wrist.mesh);
    this.wrist.mesh.position.set(0.02, 0.07, 0.11); this.wrist.mesh.rotation.set(-1.1, 0, 0);
  }

  placeInFront(mesh, dist = 1.5, dy = -0.05) {
    const head = new THREE.Vector3(), dir = new THREE.Vector3();
    this.camera.getWorldPosition(head); this.camera.getWorldDirection(dir); dir.y = 0; dir.normalize();
    mesh.position.copy(head).addScaledVector(dir, dist); mesh.position.y += dy;
    mesh.lookAt(head.x, mesh.position.y, head.z);
  }

  // ---------------------------------------------------------------- wrist menu
  toggleWrist(v = !this.wrist.visible) { this.wrist.show(v); if (v) this.drawWrist(); this.g.sound.ui('click'); }
  drawWrist() {
    const p = this.wrist, g = p.ctx, W = p.W; p.frame(26);
    const q = this.g.quests, obj = q.objective();
    p.kicker('Giza Zoo · after hours', 40, 60);
    g.fillStyle = C.ink; g.font = `600 44px ${FONT_D}`; wrap(g, obj.text, 40, 112, W - 80, 46, 3);
    g.fillStyle = C.sand; g.font = `500 26px ${FONT_D}`;
    g.fillText(`${q.state.rec.length} / 10 SPECIES   ·   ${q.state.lit.length} / 3 CHAPTERS`, 40, 250);
    const bw = (W - 100) / 2, bh = 78; let y = 290;
    const s = this.g.sound;
    const items = [['map', 'Map'], ['guide', 'Field guide'], ['sound', s.enabled ? 'Sound on' : 'Sound off'], ['mode', this.g.mode === 'research' ? 'Research' : 'Visitor'],
      ['home', 'Home'], ['help', 'Help'], ['travel', 'Travel to…'], ['exit', 'Exit VR']];   // lantern stays on X / A
    items.forEach(([id, label], i) => { const x = 40 + (i % 2) * (bw + 20); p.button(id, x, y + Math.floor(i / 2) * (bh + 16), bw, bh, label, { active: id === 'exit' }); });
    p.commit();
  }

  // ---------------------------------------------------------------- boards
  openBoard(mode) {
    if (this.boardMode === mode && this.board.visible) { this.closeBoard(); return; }
    this.boardMode = mode; this.board.show(true); this.placeInFront(this.board.mesh, 1.55, -0.1); this.drawBoard(); this.g.sound.ui('click');
  }
  closeBoard() { this.board.show(false); this.boardMode = null; }
  drawBoard() {
    const p = this.board, g = p.ctx, W = p.W, H = p.H; p.frame(30);
    const close = () => p.button('close', W - 220, 34, 180, 64, 'Close');
    if (this.boardMode === 'map') {
      p.kicker('Garden map', 50, 80); p.title('Giza Zoo grounds', 50, 140, 64);
      const q = this.g.quests, obj = q.objective();
      const size = H - 210; drawMap(g, W - size - 50, 170, size, { points: q.rings.map((r) => ({ x: r.p.x, z: r.p.z, seen: q.state.seen.includes(r.p.id) })), lanterns: q.g.lanterns, player: this.g.player.pos, yaw: this.yawWorld(), goal: obj.goal });
      p.body('Current task', 50, 220, 420, 26, C.gold); p.body(obj.text, 50, 262, 400, 30, C.ink);
      let y = 420; ['wetlands', 'savannah', 'canopy'].forEach((r) => { const lit = q.state.lit.includes(r); g.fillStyle = lit ? '#ffc46b' : C.dim; g.font = `600 30px ${FONT_D}`; g.fillText((lit ? '● ' : '○ ') + ROUTES[r].name, 50, y); y += 50; });
      close();
    } else if (this.boardMode === 'guide') {
      const ids = Object.keys(SPECIES); const id = ids[this.guideIdx]; const s = SPECIES[id];
      const rec = this.g.quests.state.rec.includes(id);
      p.kicker(`Field guide · GZ-${String(this.guideIdx + 1).padStart(2, '0')} · IUCN ${s.status}`, 50, 80);
      p.title(s.name, 50, 160, 86);
      g.fillStyle = C.sand; g.font = `italic 400 30px ${FONT_B}`; g.fillText(s.latin + (rec ? '   ·   Recorded' : '   ·   Not yet recorded'), 50, 210);
      let y = p.body(this.g.mode === 'research' ? s.research : s.visitor, 50, 280, W - 100, 34, C.ink);
      const cols = [['LENGTH', s.stats[0]], ['HEIGHT', s.stats[1]], ['WEIGHT', s.stats[2]]];
      cols.forEach(([k, v], i) => { g.fillStyle = C.dim; g.font = `600 22px ${FONT_D}`; g.fillText(k, 50 + i * 300, y + 20); g.fillStyle = C.ink; g.font = `600 40px ${FONT_D}`; g.fillText(v, 50 + i * 300, y + 66); });
      y += 120; p.body('DIET  ' + s.diet, 50, y, W - 100, 26, C.sand); p.body('IN THE GARDEN  ' + s.where, 50, y + 50, W - 100, 26, C.sand);
      p.button('prev', 50, H - 110, 200, 70, '‹ Previous'); p.button('next', 270, H - 110, 200, 70, 'Next ›'); close();
    } else if (this.boardMode === 'travel') {
      p.kicker('Travel to', 50, 80); p.title('Teleport points', 50, 150, 72);
      const pl = this.g.places, cols = 3, bw = (W - 100 - 40) / cols, bh = 76;
      pl.forEach(([n], i) => p.button('go' + i, 50 + (i % cols) * (bw + 20), 200 + Math.floor(i / cols) * (bh + 18), bw, bh, n));
      close();
    } else if (this.boardMode === 'help') {
      p.kicker('How to play', 50, 80); p.title('Controls', 50, 150, 72);
      const rows = [
        ['Left stick', 'Walk (click to hurry)'],
        ['Right stick', 'Snap turn left / right · 30°'],
        ['Right stick ↑', 'Hold + aim right controller; release to teleport'],
        ['Trigger (hold)', 'Record the animal you point at'],
        ['Trigger', 'Pick up · use · light a lantern · press buttons'],
        ['Left / right grip', 'Wrist menu / grab and release objects'],
        ['B / Y · A / X', 'Map / field guide · lantern on / off'],
      ];
      let y = 220; rows.forEach(([k, v]) => { g.fillStyle = C.gold; g.font = `600 31px ${FONT_D}`; g.fillText(k, 50, y); g.fillStyle = C.ink; g.font = `400 27px ${FONT_B}`; g.fillText(v, 420, y); y += 56; });
      p.body('Point at an animal to hear it and read its card. Stand inside a glowing info circle and pause for a moment to hear its audio guide. Lanterns with a pulsing brass ring are ready to light.', 50, y + 18, W - 100, 26, C.sand);
      p.button('snd', 50, this.board.H - 120, 420, 84, this.g.sound.enabled ? 'Sound on  ·  tap to mute' : 'Turn on the garden’s sound', { active: !this.g.sound.enabled });
      close();
    }
    p.commit();
  }
  yawWorld() { const d = new THREE.Vector3(); this.camera.getWorldDirection(d); return Math.atan2(-d.x, -d.z); }

  // ---------------------------------------------------------------- cards
  info(pt) {
    this.cardData = pt;
    if (!pt) { this.card.show(false); return; }
    const p = this.card, W = p.W; p.frame(24);
    p.kicker(pt.route ? ROUTES[pt.route].short + ' · info circle' : 'Giza Zoo · info circle', 40, 66);
    p.title(pt.title, 40, 140, 70);
    p.body(this.g.mode === 'research' ? pt.research : pt.visitor, 40, 200, W - 80, 30, C.ink);
    p.commit(); p.show(true); this.placeInFront(p.mesh, 1.3, -0.15);
  }
  toast(k, t, body) {
    const p = this.toastP, W = p.W; p.frame(20);
    p.kicker(k, 34, 54); p.title(t, 34, 116, 58); p.body(body, 34, 160, W - 68, 22, C.sand, 1.35);
    p.commit(); p.show(true); this.toastT = 4.5;
  }
  sub(text, secs = 3) {
    const p = this.subP, g = p.ctx, W = p.W, H = p.H; g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(10,10,8,0.6)'; roundRect(g, 0, 0, W, H, 20); g.fill();
    g.fillStyle = C.ink; g.font = `500 52px ${FONT_D}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, W / 2, H / 2, W - 60); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    p.commit(); p.show(true); this.subT = secs;
  }

  update(dt) {
    if (this.toastT > 0) { this.toastT -= dt; if (this.toastT <= 0) this.toastP.show(false); }
    // never let a toast sit on top of an animal's card: lift it above the line of sight while the card is open
    { const c = this.g.card?.alpha > 0.3, tp = this.toastP.mesh.position, sp = this.subP.mesh.position;
      tp.x += ((c ? -0.4 : 0) - tp.x) * Math.min(1, dt * 6); sp.x += ((c ? -0.32 : 0) - sp.x) * Math.min(1, dt * 6); }
    if (this.subT > 0) { this.subT -= dt; if (this.subT <= 0) this.subP.show(false); }
    if (this.board.visible && this.boardMode === 'map') { this._m = (this._m || 0) + dt; if (this._m > 0.25) { this._m = 0; this.drawBoard(); } }
    if (this.wrist.visible) { this._w = (this._w || 0) + dt; if (this._w > 1) { this._w = 0; this.drawWrist(); } }
    if (this.card.visible) { const h = new THREE.Vector3(); this.camera.getWorldPosition(h); if (h.distanceTo(this.card.mesh.position) > 2.6) this.placeInFront(this.card.mesh, 1.3, -0.15); }
  }

  hitTest(ray) {
    const meshes = this.panels.filter((p) => p.visible && p.buttons.length).map((p) => p.mesh);
    const hit = ray.intersectObjects(meshes, false)[0];
    if (!hit) { this.setHover(null); return null; }
    const p = hit.object.userData.panel; const id = p.hit(hit.uv);
    this.setHover(p, id); return { panel: p, id, point: hit.point, distance: hit.distance };
  }
  setHover(p, id = null) {
    for (const q of this.panels) { const want = q === p ? id : null; if (q.hover !== want) { q.hover = want; if (q === this.wrist) this.drawWrist(); else if (q === this.board) this.drawBoard(); if (want) this.g.sound.ui('hover'); } }
  }
  press(hit) {
    if (!hit || !hit.id) return false;
    const id = hit.id; this.g.sound.ui('click');
    if (hit.panel === this.board) {
      if (id === 'close') this.closeBoard();
      if (id === 'snd') { this.g.setSound(!this.g.sound.enabled); this.drawBoard(); }
      if (id === 'prev') { this.guideIdx = (this.guideIdx + 9) % 10; this.drawBoard(); }
      if (id === 'next') { this.guideIdx = (this.guideIdx + 1) % 10; this.drawBoard(); }
      if (id.startsWith('go')) { this.g.travel(+id.slice(2)); this.closeBoard(); }
      return true;
    }
    if (hit.panel === this.wrist) {
      const g = this.g;
      if (id === 'map' || id === 'guide' || id === 'help' || id === 'travel') this.openBoard(id);
      if (id === 'sound') g.setSound(!g.sound.enabled);
      if (id === 'mode') g.setMode(g.mode === 'research' ? 'visitor' : 'research');
      if (id === 'lamp') g.toggleLantern();
      if (id === 'home') g.goHome();
      if (id === 'exit') g.exitXR();
      this.drawWrist();
      return true;
    }
    return false;
  }
}
