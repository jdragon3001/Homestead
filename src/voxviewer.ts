// Dev-only voxel model viewer: grid of every model in voxels.json, game-like
// lighting, projected DOM labels, gentle per-model spin. Not shipped.
import * as THREE from 'three';
import { loadVoxels, buildGeo } from './render/voxel';
import { toonRamp } from './render/toon';

const params = new URLSearchParams(location.search);
const only = params.get('only'); // comma list to view a subset
const cols = Number(params.get('cols') ?? 6);
const spacing = Number(params.get('gap') ?? 6);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1a1e24);
const sun = new THREE.DirectionalLight(0xfff0dc, 2.4);
sun.position.set(6, 12, 8);
scene.add(sun);
scene.add(new THREE.HemisphereLight(0xbfd8ff, 0x4a4030, 1.1));
scene.add(new THREE.DirectionalLight(0x88aaff, 0.5).translateX(-8).translateZ(-6));

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;
document.body.appendChild(renderer.domElement);

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 500);
window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
});

const labelRoot = document.getElementById('lbl')!;
const spinners: { grp: THREE.Group; tag: HTMLDivElement; top: THREE.Vector3 }[] = [];

if (!params.get('rig')) void loadVoxels().then((models) => {
  let names = Object.keys(models).filter((n) => !n.startsWith('_')); // '_pal' = palette entry, not a model
  if (only) names = names.filter((n) => only.split(',').includes(n));
  const mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonRamp() });
  const rows = Math.ceil(names.length / cols);
  names.forEach((name, i) => {
    const geo = buildGeo(name);
    if (!geo) return;
    geo.computeBoundingBox();
    const bb = geo.boundingBox!;
    const cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
    const h = bb.max.y - bb.min.y;
    const grp = new THREE.Group();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(-cx, 0, -cz); // center over the cell, feet on y=0
    grp.add(mesh);
    const col = i % cols, row = Math.floor(i / cols);
    grp.position.set((col - (cols - 1) / 2) * spacing, 0, (row - (rows - 1) / 2) * spacing);
    scene.add(grp);
    const tag = document.createElement('div');
    tag.className = 'tag';
    tag.textContent = `${name}  ${h.toFixed(1)}m`;
    labelRoot.appendChild(tag);
    spinners.push({ grp, tag, top: new THREE.Vector3(0, h + 0.6, 0) });
  });
  // ground grid
  const grid = new THREE.GridHelper(rows * spacing + spacing, rows + 1, 0x445, 0x334);
  scene.add(grid);
  // frame the whole grid
  const span = Math.max(cols, rows) * spacing;
  camera.position.set(0, span * 0.55, span * 0.85);
  camera.lookAt(0, 1.5, 0);
  document.getElementById('hud')!.textContent = `${spinners.length} models — drag to orbit, scroll to zoom`;
});

// minimal orbit
let az = 0, el = 0.5, dist = 1, dragging = false, lx = 0, ly = 0;
renderer.domElement.addEventListener('pointerdown', (e) => { dragging = true; lx = e.clientX; ly = e.clientY; });
window.addEventListener('pointerup', () => { dragging = false; });
window.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  az -= (e.clientX - lx) * 0.005; el = Math.max(0.05, Math.min(1.4, el + (e.clientY - ly) * 0.005));
  lx = e.clientX; ly = e.clientY;
});
renderer.domElement.addEventListener('wheel', (e) => { dist = Math.max(0.3, Math.min(3, dist * (1 + Math.sign(e.deltaY) * 0.08))); });

const tmp = new THREE.Vector3();
let base: THREE.Vector3 | null = null;
function animate(t: number): void {
  requestAnimationFrame(animate);
  for (const s of spinners) s.grp.rotation.y = t * 0.0004;
  if (spinners.length && !base) base = camera.position.clone();
  if (base) {
    const r = base.length() * dist;
    camera.position.set(Math.sin(az) * Math.cos(el) * r, Math.sin(el) * r + 1, Math.cos(az) * Math.cos(el) * r);
    camera.lookAt(0, 1.5, 0);
  }
  // project labels
  for (const s of spinners) {
    tmp.copy(s.top).applyMatrix4(s.grp.matrixWorld).project(camera);
    const vis = tmp.z < 1;
    s.tag.style.display = vis ? 'block' : 'none';
    s.tag.style.left = `${(tmp.x * 0.5 + 0.5) * window.innerWidth}px`;
    s.tag.style.top = `${(-tmp.y * 0.5 + 0.5) * window.innerHeight}px`;
  }
  renderer.render(scene, camera);
}
if (!params.get('rig')) requestAnimationFrame(animate);

// ---- rig mode: ?rig=mech_workhorse&wpn=machinegun — animate legs/arms + mount a weapon
const rigName = params.get('rig');
if (rigName) {
  void loadVoxels().then(async () => {
    const { buildRig, buildMesh } = await import('./render/voxel');
    const rig = buildRig(rigName);
    if (!rig) return;
    const R = rig;
    scene.add(R.root);
    const wpn = params.get('wpn');
    if (wpn) {
      for (const armKey of ['lArm', 'rArm']) {
        const arm = R.parts[armKey];
        if (!arm) continue;
        const w = buildMesh('weapon_' + wpn, R.scale);
        if (w) { w.position.set(0, -2.6, 1.2); arm.add(w); }
      }
    }
    camera.position.set(6, 6, 24);
    camera.lookAt(0, 4, 0);
    const legKeys = Object.keys(R.parts).filter((k) => k.includes('Leg'));
    document.getElementById('hud')!.textContent = `rig ${rigName}` + (wpn ? ` + ${wpn}` : '');
    function animRig(t: number): void {
      requestAnimationFrame(animRig);
      const ph = t * 0.003;
      for (const k of legKeys) {
        const dir = k.startsWith('l') ? 1 : -1;
        const off = k.endsWith('2') ? Math.PI / 2 : 0;
        R.parts[k]!.rotation.x = Math.sin(ph + off) * dir * 0.5;
      }
      R.root.rotation.y = Math.sin(t * 0.0004) * 0.6;
      renderer.render(scene, camera);
    }
    requestAnimationFrame(animRig);
  });
}
