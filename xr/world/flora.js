// Trees, grass, reeds, rocks — instanced so the whole garden stays light on the headset.
import * as THREE from 'three';
import { heightAt, zoneWeights, pathMask, riverX, WATER_Y, PLAZA, KOPJE, HALF, smooth } from './terrain.js';

export const colliders = [];          // {x, z, r}
try { window.GZcolliders = colliders; } catch (e) {}
export const windUniform = { value: 0 };
export const playerUniform = { value: new THREE.Vector3(999, 0, 999) };

// quantized glTF attributes (int16, normalized) can't hold baked transforms — expand to float first
export function bakeGeometry(mesh) {
  const g = mesh.geometry.clone();
  for (const name of Object.keys(g.attributes)) {
    const a = g.attributes[name];
    if (a.array instanceof Float32Array && !a.normalized && !a.isInterleavedBufferAttribute) continue;
    const out = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent ? a.getComponent(i, k) : [a.getX(i), a.getY(i), a.getZ(i), a.getW(i)][k];
    g.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize));
  }
  g.applyMatrix4(mesh.matrixWorld);
  return g;
}

let seed = 1234567;
export const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
export const rr = (a, b) => a + (b - a) * rand();

function addWind(material, strength = 0.05, tipHeight = 6, instanced = true, push = 0) {
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = windUniform; sh.uniforms.uPl = playerUniform;
    // low plants lean away from the visitor's feet
    const pushCode = push > 0 && instanced ? `
        vec2 pd = vec2(instanceMatrix[3][0], instanceMatrix[3][2]) - uPl.xz; float pl = length(pd) + 0.0001;
        float pk = (1.0 - smoothstep(0.25, 1.2, pl)) * ${push.toFixed(3)} * hgt;
        vec3 ld = vec3(pd.x / pl, 0.0, pd.y / pl) * mat3(instanceMatrix[0].xyz, instanceMatrix[1].xyz, instanceMatrix[2].xyz);
        transformed.xz += ld.xz * pk * position.y; transformed.y -= pk * position.y * 0.35;` : '';
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWind; uniform vec3 uPl;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float hgt = clamp(position.y / ${tipHeight.toFixed(2)}, 0.0, 1.0);
        vec3 ip = ${instanced ? 'vec3(instanceMatrix[3][0], 0.0, instanceMatrix[3][2])' : 'vec3(0.0)'};
        float ph = ip.x * 0.21 + ip.z * 0.17;
        transformed.x += sin(uWind * 1.3 + ph + position.y * 0.4) * ${strength.toFixed(3)} * hgt * hgt;
        transformed.z += cos(uWind * 1.1 + ph * 1.3 + position.x * 0.3) * ${strength.toFixed(3)} * 0.7 * hgt * hgt;` + pushCode);
    if (prev) prev(sh);
  };
  material.customProgramCacheKey = () => 'wind' + strength + tipHeight + 'p' + push;
}

// Build one InstancedMesh per mesh inside a loaded glTF scene
const CHUNK = 44;
export const floraTiles = [];
// hide tiles beyond the given distance (only used on the low setting / in the headset)
export function cullFlora(pos, R) {
  const R2 = (R + CHUNK * 0.75) ** 2;
  for (const im of floraTiles) { const t = im.userData.tile; im.visible = (t.x - pos.x) ** 2 + (t.z - pos.z) ** 2 < R2; }
}
export function instance(gltfScene, mats, { shadow = true, wind = 0, tip = 6, receive = true, push = 0 } = {}) {
  const group = new THREE.Group();
  gltfScene.updateMatrixWorld(true);
  gltfScene.traverse((o) => {
    if (!o.isMesh) return;
    const geo = bakeGeometry(o);
    let mat = o.material;
    if (wind) {
      mat = mat.clone();
      const isLeaf = mat.alphaTest > 0 || /lea|frond|papyrus|grass/i.test(mat.name);
      addWind(mat, isLeaf ? wind : wind * 0.25, tip, true, push);
    }
    // split into 32 m tiles so the headset only draws what is in front of you and not hidden by the night fog
    const tiles = new Map(), tp = new THREE.Vector3();
    for (const m of mats) { tp.setFromMatrixPosition(m); const k = Math.floor(tp.x / CHUNK) + ',' + Math.floor(tp.z / CHUNK); if (!tiles.has(k)) tiles.set(k, []); tiles.get(k).push(m); }
    for (const [k, list] of tiles) {
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((m, i) => im.setMatrixAt(i, m));
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = shadow; im.receiveShadow = receive;
      im.computeBoundingSphere();
      const [cx, cz] = k.split(',').map(Number); im.userData.tile = { x: (cx + 0.5) * CHUNK, z: (cz + 0.5) * CHUNK };
      floraTiles.push(im); group.add(im);
    }
  });
  return group;
}

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), E = new THREE.Euler();
export function mtx(x, z, scale = 1, yaw = rand() * Math.PI * 2, yOff = 0, tilt = 0) {
  P.set(x, heightAt(x, z) + yOff, z); E.set(tilt * (rand() - 0.5), yaw, tilt * (rand() - 0.5)); Q.setFromEuler(E);
  S.setScalar(scale); return new THREE.Matrix4().compose(P, Q, S);
}

function clearOf(x, z, r = 3) {
  if (pathMask(x, z) > 0.05) return false;
  if (Math.hypot(x - PLAZA.x, z - PLAZA.z) < PLAZA.r + 3) return false;
  if (heightAt(x, z) < WATER_Y + 0.15) return false;
  for (const c of colliders) if (Math.hypot(c.x - x, c.z - z) < c.r + r) return false;
  return true;
}

export function buildFlora(assets, quality) {
  const root = new THREE.Group(); root.name = 'flora';
  const A = assets;

  // ---- acacias across the savannah
  const acacia = [[], [], []];
  const fixedAcacia = [[-66, 2], [-44, -36], [-84, -20], [-30, 34], [-90, 30], [-70, 40], [-20, -26], [-100, 0], [-58, -52], [-36, 52]];
  fixedAcacia.forEach(([x, z], i) => { acacia[i % 3].push(mtx(x, z, rr(0.9, 1.15))); colliders.push({ x, z, r: 0.8 }); });
  for (let i = 0; i < 26; i++) {
    const x = rr(-125, -25), z = rr(-115, 110);
    if (!clearOf(x, z, 6)) continue;
    acacia[i % 3].push(mtx(x, z, rr(0.75, 1.15))); colliders.push({ x, z, r: 0.7 });
  }
  ['acacia_1', 'acacia_2', 'acacia_3'].forEach((n, i) => root.add(instance(A[n], acacia[i], { wind: 0.12, tip: 7 })));

  // ---- the avenue: banyan / ficus giants alternating with royal palms
  const big = { banyan_a: [], banyan_b: [], ficus_a: [] }, palms = { palm_1: [], palm_2: [] };
  const roots = [];
  let k = 0;
  for (let z = 22; z > -98; z -= 13) {
    for (const side of [-1, 1]) {
      const x = side * rr(13, 17);
      const name = ['banyan_a', 'ficus_a', 'banyan_b'][(k++) % 3];
      big[name].push(mtx(x, z + rr(-2, 2), rr(0.9, 1.2)));
      colliders.push({ x, z, r: 1.4 });
      if (name.startsWith('banyan')) for (let b = 0; b < 3; b++) {
        // bundles of thin aerial roots hanging from the lower limbs
        const a = rand() * 6.28, d = rr(2.2, 5), bx = x + Math.cos(a) * d, bz = z + Math.sin(a) * d;
        if (pathMask(bx, bz) > 0.1) continue;
        for (let r = 0; r < 5; r++) {
          const rx = bx + rr(-0.35, 0.35), rz = bz + rr(-0.35, 0.35), top = rr(4.5, 7.5), th = rr(0.35, 0.9);
          roots.push(new THREE.Matrix4().compose(new THREE.Vector3(rx, heightAt(rx, rz) + top / 2, rz), new THREE.Quaternion().setFromEuler(new THREE.Euler(rr(-0.05, 0.05), 0, rr(-0.05, 0.05))), new THREE.Vector3(th, top, th)));
        }
      }
      const pz = z - 6.5;
      if (pz > -96) { palms[(k % 2) ? 'palm_1' : 'palm_2'].push(mtx(side * 6.2, pz, rr(0.9, 1.1), rand() * 6.28)); colliders.push({ x: side * 6.2, z: pz, r: 0.5 }); }
    }
  }
  // canopy grove off the avenue (forest feel) + the seed-circle banyan
  big.banyan_a.push(mtx(-14, -50, 1.35, 0.4)); colliders.push({ x: -14, z: -50, r: 1.8 });
  for (let i = 0; i < 40; i++) {
    const x = rr(-40, 40), z = rr(-125, -35);
    if (!clearOf(x, z, 7) || Math.abs(x) < 10) continue;
    const name = ['banyan_a', 'ficus_a', 'banyan_b'][i % 3];
    big[name].push(mtx(x, z, rr(0.8, 1.15))); colliders.push({ x, z, r: 1.3 });
  }
  // palms around the plaza and the gate
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 + 0.3; const x = PLAZA.x + Math.cos(a) * (PLAZA.r + 4), z = PLAZA.z + Math.sin(a) * (PLAZA.r + 4); if (pathMask(x, z) > 0.2) continue; palms[i % 2 ? 'palm_1' : 'palm_2'].push(mtx(x, z, rr(0.85, 1.05))); colliders.push({ x, z, r: 0.5 }); }
  if (roots.length) {
    const barkMat = new THREE.MeshStandardMaterial({ color: 0x9a8a74, roughness: 1 });
    A.banyan_a.traverse((o) => { if (o.isMesh && !(o.material.alphaTest > 0)) { barkMat.map = o.material.map; barkMat.normalMap = o.material.normalMap; } });
    const im = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.035, 0.06, 1, 5, 1, true), barkMat, roots.length);
    roots.forEach((m, i) => im.setMatrixAt(i, m)); im.castShadow = true; root.add(im);
  }

  // ---- a third row and a lower storey of short palms under the avenue canopy (closes the roof, like the real carriage road)
  for (let z = 16; z > -98; z -= 9) for (const side of [-1, 1]) {
    const x = side * rr(20, 27), zz = z + rr(-3, 3);
    if (!clearOf(x, zz, 2.5)) continue;
    const name = ['ficus_a', 'banyan_b', 'banyan_a'][Math.floor(rand() * 3)];
    big[name].push(mtx(x, zz, rr(0.8, 1.05))); colliders.push({ x, z: zz, r: 1.3 });
  }
  const understoreyPalm = [];
  for (let z = 20; z > -96; z -= 5) for (const side of [-1, 1]) {
    const x = side * rr(7.5, 11.5), zz = z + rr(-2, 2);
    if (!clearOf(x, zz, 0.8)) continue;
    understoreyPalm.push(mtx(x, zz, rr(0.22, 0.34)));
  }
  root.add(instance(A.palm_2, understoreyPalm, { wind: 0.2, tip: 4 }));

  for (const n in big) root.add(instance(A[n], big[n], { wind: 0.18, tip: 16 }));
  for (const n in palms) root.add(instance(A[n], palms[n], { wind: 0.25, tip: 15 }));
  // ---- tall eucalyptus-like trees: a dense wall around the garden and a high forest over the avenues
  const tall = { tall_a: [], tall_b: [], tall_c: [] }, tk = Object.keys(tall);
  const nTall = quality === 'low' ? 70 : 140;
  for (let i = 0, placed = 0; i < nTall * 6 && placed < nTall; i++) {
    const edge = rand() < 0.55;
    let x, z;
    if (edge) { const a = rand() * Math.PI * 2, r = rr(98, 122); x = Math.cos(a) * r; z = Math.sin(a) * r; x = Math.max(-124, Math.min(124, x)); z = Math.max(-124, Math.min(124, z)); }
    else { x = rr(-45, 45); z = rr(-128, -30); if (Math.abs(x) < 9) continue; }
    if (!clearOf(x, z, 2.5)) continue;
    if (x < -25 && !edge && rand() < 0.8) continue; // keep the savannah open
    tall[tk[Math.floor(rand() * 3)]].push(mtx(x, z, rr(0.85, 1.2))); colliders.push({ x, z, r: 0.7 }); placed++;
  }
  for (const n of tk) root.add(instance(A[n], tall[n], { wind: 0.22, tip: 24 }));

  // ---- bushes
  const bushes = { bush_a: [], bush_b: [] };
  for (let i = 0; i < 90; i++) {
    const x = rr(-125, 125), z = rr(-125, 120);
    if (!clearOf(x, z, 2)) continue;
    const dry = zoneWeights(x, z)[0];
    bushes[i % 2 ? 'bush_a' : 'bush_b'].push(mtx(x, z, rr(0.7, 1.3) * (dry > 0.5 ? 0.8 : 1)));
  }
  for (let z = 50; z > -100; z -= 2.2) for (const side of [-1, 1]) {
    if (z < 44 && z > 16) continue;
    const x = side * rr(5.2, 7.4), zz = z + rr(-0.8, 0.8);
    if (!clearOf(x, zz, 0.4)) continue;
    bushes[rand() < 0.5 ? 'bush_a' : 'bush_b'].push(mtx(x, zz, rr(0.9, 1.6)));
  }
  for (const n in bushes) root.add(instance(A[n], bushes[n], { wind: 0.06, tip: 1.5 }));

  // ---- flower beds: plaza ring, along the avenue, lake and lush lawns
  const flowers = { flower_white: [], flower_blue: [], flower_yellow: [] };
  const fk = Object.keys(flowers);
  const bed = (x, z, n, spread) => { for (let i = 0; i < n; i++) { const fx = x + rr(-spread, spread), fz = z + rr(-spread, spread); if (pathMask(fx, fz) > 0.3 || heightAt(fx, fz) < WATER_Y + 0.1) continue; flowers[fk[Math.floor(rand() * 3)]].push(mtx(fx, fz, rr(0.16, 0.28))); } };
  for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2; bed(PLAZA.x + Math.cos(a) * (PLAZA.r + 2.2), PLAZA.z + Math.sin(a) * (PLAZA.r + 2.2), 9, 1.2); }
  for (let z = 48; z > -98; z -= 6) for (const side of [-1, 1]) bed(side * 4.6, z, 5, 0.6);
  for (let i = 0; i < 40; i++) { const x = rr(-30, 50), z = rr(-20, 58); if (zoneWeights(x, z)[1] > 0.6) bed(x, z, 8, 2); }
  for (const n in flowers) root.add(instance(A[n], flowers[n], { shadow: false, wind: 0.05, tip: 1.6, push: 0.8 }));

  // ---- rocks: kopje + scattered
  const rocks = { rock1: [], rock2: [], rock3: [], stone: [] };
  const kop = [[0, 0, 0.75], [3.5, 1.5, 0.55], [-3, 2.5, 0.6], [1.5, -3.5, 0.5], [-2, -2.5, 0.45], [5.5, -2, 0.4], [-5.5, 0.5, 0.42], [2, 4.5, 0.38]];
  kop.forEach(([dx, dz, s], i) => {
    const x = KOPJE.x + dx, z = KOPJE.z + dz;
    rocks['rock' + (1 + i % 3)].push(mtx(x, z, s, rand() * 6.28, -0.6 * s));
    colliders.push({ x, z, r: 2.4 * s });
  });
  for (let i = 0; i < 70; i++) {
    const x = rr(-128, 128), z = rr(-128, 128);
    if (!clearOf(x, z, 1.5)) continue;
    const big2 = rand() < 0.2;
    const n = big2 ? 'rock' + (1 + (i % 3)) : 'stone';
    const s = big2 ? rr(0.12, 0.3) : rr(0.4, 1.1);
    rocks[n].push(mtx(x, z, s, rand() * 6.28, -0.2 * s, 0.3));
    if (big2) colliders.push({ x, z, r: 2.2 * s });
  }
  // river stones
  for (let z = -120; z < 120; z += 4) { if (rand() < 0.6) continue; const x = riverX(z) + (rand() < 0.5 ? -rr(13, 16) : rr(8, 10)); rocks.stone.push(mtx(x, z, rr(0.3, 0.8), rand() * 6.28, -0.15)); }
  for (const n in rocks) root.add(instance(A[n], rocks[n], { shadow: true }));

  // ---- papyrus & lotus along the Nile
  const pap = [], lot = [];
  for (let z = -128; z < 128; z += rr(3.5, 7)) {
    const cx = riverX(z);
    if (Math.abs(z + 12) < 4) continue; // bridge
    const x = cx - rr(6.5, 12.5);
    if (Math.abs(z + 40) < 9 && x > cx - 12) continue; // keep the flamingo shelf open
    pap.push(mtx(x, z, rr(0.8, 1.25), rand() * 6.28, -0.05));
    if (rand() < 0.6) { const x2 = cx + rr(6, 9); pap.push(mtx(x2, z + rr(-1, 1), rr(0.8, 1.2))); }
    if (rand() < 0.5) { const lx = cx - rr(4, 9); lot.push(new THREE.Matrix4().compose(new THREE.Vector3(lx, WATER_Y + 0.01, z + rr(-1, 1)), Q.setFromEuler(E.set(0, rand() * 6.28, 0)).clone(), new THREE.Vector3(1, 1, 1).multiplyScalar(rr(0.9, 1.4)))); }
  }
  root.add(instance(A.papyrus, pap, { wind: 0.08, tip: 2.5 }));
  root.add(instance(A.lotus, lot, { shadow: false }));

  // ---- grass (chunked instancing so the GPU can cull off-screen patches)
  const blade = A.grass.getObjectByProperty('isMesh', true);
  A.grass.updateMatrixWorld(true); const bladeGeo = bakeGeometry(blade);
  const bb = new THREE.Box3().setFromBufferAttribute(bladeGeo.attributes.position); const bh = bb.max.y - bb.min.y;
  const gm = new THREE.MeshStandardMaterial({ map: blade.material.map, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.95, color: 0xffffff });
  addWind(gm, 0.12, bh, true, 0.9);
  const total = quality === 'low' ? 26000 : 60000;
  const CH = 28, chunks = new Map();
  const col = new THREE.Color();
  let placed = 0;
  for (let i = 0; i < total * 2.2 && placed < total; i++) {
    const x = rr(-HALF + 14, HALF - 14), z = rr(-HALF + 14, HALF - 14);
    const h = heightAt(x, z);
    const [dry, lush, path, mud] = zoneWeights(x, z, h);
    if (path > 0.25 || h < WATER_Y + 0.02) continue;
    if (Math.hypot(x - PLAZA.x, z - PLAZA.z) < PLAZA.r + 1) continue;
    const sd = Math.abs(x - riverX(z));
    const reed = sd < 22 && h < WATER_Y + 0.5;
    let sc, tint;
    if (reed) { sc = rr(1.4, 2.2) / bh; tint = col.setRGB(rr(0.42, 0.55), rr(0.5, 0.62), 0.22).clone(); }
    else if (dry > 0.5) { if (rand() < 0.25) continue; sc = rr(0.55, 1.05) / bh; tint = col.setRGB(rr(0.78, 0.92), rr(0.6, 0.7), rr(0.26, 0.34)).clone(); }
    else { if (rand() < 0.35) continue; sc = rr(0.28, 0.55) / bh; tint = col.setRGB(rr(0.42, 0.6), rr(0.62, 0.78), rr(0.25, 0.35)).clone(); }
    const key = Math.floor(x / CH) + ',' + Math.floor(z / CH);
    if (!chunks.has(key)) chunks.set(key, { m: [], c: [] });
    const ch = chunks.get(key);
    P.set(x, h - 0.03, z); Q.setFromEuler(E.set(0, rand() * 6.28, 0)); S.set(sc * rr(0.8, 1.2), sc, sc * rr(0.8, 1.2));
    ch.m.push(new THREE.Matrix4().compose(P, Q, S)); ch.c.push(tint); placed++;
  }
  const grass = new THREE.Group(); grass.name = 'grass';
  for (const { m, c } of chunks.values()) {
    const im = new THREE.InstancedMesh(bladeGeo, gm, m.length);
    m.forEach((mm, i) => { im.setMatrixAt(i, mm); im.setColorAt(i, c[i]); });
    im.receiveShadow = true; im.castShadow = false;
    im.computeBoundingSphere(); im.userData.tile = { x: im.boundingSphere.center.x, z: im.boundingSphere.center.z }; floraTiles.push(im);
    grass.add(im);
  }
  root.add(grass);
  return root;
}
