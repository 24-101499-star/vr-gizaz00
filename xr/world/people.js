// Visitors: a rigged character (Mixamo skeleton) driven by measured walk / idle clips.
// Walking speed is measured from the planted foot so the feet never slide.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { PATHS, heightAt } from './terrain.js';
import { colliders, rr } from './flora.js';

const LINES = [
  'The flamingos are by the bridge. Go quietly.',
  'My grandfather brought me here when I was small. The banyans were this big even then.',
  'Did you see the giraffe eating from the acacia? Its tongue is almost black.',
  'They say the crocodile only moves when nobody is watching.',
  'The lanterns used to be lit every evening. It’s good to see them again.',
  'There’s a lake past the plaza. Throw a little food in and the fish come up.',
];

// keep only rotations so another rig's clip plays cleanly on this body
function rotationOnly(clip) {
  const c = clip.clone();
  c.tracks = c.tracks.filter((t) => t.name.endsWith('.quaternion'));
  return c;
}

function measureStride(root, mixer, action) {
  const bones = {}; root.traverse((o) => { if (o.isBone && /(Left|Right)(Foot|ToeBase)$/.test(o.name)) bones[o.name] = o; });
  const feet = Object.values(bones); if (!feet.length) return 1.3;
  const dur = action.getClip().duration, N = 60, v = new THREE.Vector3(), data = feet.map(() => []);
  mixer.stopAllAction(); action.reset().play();
  for (let i = 0; i <= N; i++) { action.time = dur * i / N; mixer.update(0); root.updateMatrixWorld(true); feet.forEach((f, j) => { f.getWorldPosition(v); root.worldToLocal(v); data[j].push(v.clone()); }); }
  let s = 0, n = 0;
  data.forEach((d) => { const minY = Math.min(...d.map((p) => p.y)); for (let i = 0; i < N; i++) if (d[i].y < minY + 0.03 / root.scale.x) { s += Math.abs(d[i + 1].z - d[i].z) / (dur / N); n++; } });
  return n ? (s / n) * root.scale.x : 1.3;
}

export class People {
  constructor(scene) { this.scene = scene; this.list = []; }

  build(visitorGl, animGl) {
    const walk = rotationOnly(animGl.animations.find((a) => a.name === 'Walk'));
    const idle = rotationOnly(animGl.animations.find((a) => a.name === 'Idle'));
    const palette = [0x8a3b2a, 0x2f4b6e, 0xc7b48a, 0x4d6a3a, 0x6b4a7a, 0xd9d3c4, 0x3a3a3a, 0xa86b3c];
    // measure once
    const probe = SkeletonUtils.clone(visitorGl.scene);
    const pm = new THREE.AnimationMixer(probe); const pi = pm.clipAction(idle); pi.play(); pm.update(0.01); probe.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(probe, true); const h = box.max.y - box.min.y;
    this.scale = 1.68 / h; this.footY = box.min.y * this.scale; probe.scale.setScalar(this.scale); probe.updateMatrixWorld(true);
    this.speed = measureStride(probe, pm, pm.clipAction(walk));
    const N = 10;
    for (let i = 0; i < N; i++) {
      const m = SkeletonUtils.clone(visitorGl.scene); m.scale.setScalar(this.scale * rr(0.94, 1.06));
      const tint = new THREE.Color(palette[i % palette.length]);
      m.traverse((o) => {
        if (!o.isMesh) return; o.castShadow = true; o.frustumCulled = false;
        o.material = o.material.clone();
        if (/cloth|shirt|top|body|outfit|jacket/i.test(o.material.name + o.name) && i % 2) o.material.color.lerp(tint, 0.55);
      });
      const mixer = new THREE.AnimationMixer(m);
      const aw = mixer.clipAction(walk), ai = mixer.clipAction(idle);
      const p = { m, mixer, aw, ai, path: PATHS[i % PATHS.length], seg: 0, dir: 1, t: rr(0, 1), side: rr(0.6, 1.1) * (i % 2 ? 1 : -1), state: 'walk', timer: rr(10, 40), line: LINES[i % LINES.length], radius: 0.4, label: 'Visitor', id: 'visitor' };
      p.seg = Math.floor(rr(0, p.path.length - 1));
      aw.play(); aw.time = rr(0, walk.duration);
      m.userData = { kind: 'person', person: p, label: 'Visitor' };
      this.scene.add(m); this.list.push(p);
      this.place(p, 0);
    }
  }

  place(p, dt) {
    const a = p.path[p.seg], b = p.path[p.seg + 1];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    p.t += (this.speed * p.m.scale.x / this.scale) * dt / L * p.dir;
    if (p.t > 1 || p.t < 0) {
      p.seg += p.dir; p.t = p.dir > 0 ? 0 : 1;
      if (p.seg < 0 || p.seg >= p.path.length - 1) { p.dir *= -1; p.seg = Math.max(0, Math.min(p.path.length - 2, p.seg)); p.t = p.dir > 0 ? 0 : 1; }
      return;
    }
    const A = p.path[p.seg], B = p.path[p.seg + 1];
    const dx = (B[0] - A[0]) * p.dir, dz = (B[1] - A[1]) * p.dir, len = Math.hypot(dx, dz);
    const nx = -dz / len, nz = dx / len;
    const x = A[0] + (B[0] - A[0]) * p.t + nx * p.side, z = A[1] + (B[1] - A[1]) * p.t + nz * p.side;
    p.m.position.set(x, heightAt(x, z) - this.footY * p.m.scale.x / this.scale, z);
    const want = Math.atan2(dx, dz);
    let d = want - p.m.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
    p.m.rotation.y += d * Math.min(1, dt * 5);
  }

  setState(p, s) {
    if (p.state === s) return; p.state = s;
    const [from, to] = s === 'walk' ? [p.ai, p.aw] : [p.aw, p.ai];
    to.reset().play(); from.crossFadeTo(to, 0.35, false);
  }

  talk(p, player) { p.talking = 6; this.setState(p, 'idle'); return p.line; }

  update(dt, player) {
    for (const p of this.list) {
      const pos = p.m.position, dist = Math.hypot(pos.x - player.x, pos.z - player.z);
      p.near = dist;
      if (dist > 70) { p.skip = (p.skip || 0) + dt; if (p.skip < 0.2) continue; dt = p.skip; }
      p.skip = 0;
      p.mixer.update(dt);
      const blocked = dist < 1.6;
      if (p.talking > 0 || blocked) {
        p.talking = Math.max(0, (p.talking || 0) - dt);
        this.setState(p, 'idle');
        const want = Math.atan2(player.x - pos.x, player.z - pos.z); let d = want - p.m.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
        p.m.rotation.y += d * Math.min(1, dt * 3);
        continue;
      }
      p.timer -= dt;
      if (p.state === 'walk') { this.place(p, dt); if (p.timer < 0) { this.setState(p, 'idle'); p.timer = rr(4, 9); } }
      else if (p.timer < 0) { this.setState(p, 'walk'); p.timer = rr(20, 50); }
    }
  }
}
