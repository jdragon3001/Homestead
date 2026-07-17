// Greenreach Valley set dressing (§2.1/§2.2, Overview §2 palette): textured buildings,
// tree lines, rocks, fences, power poles, anchor posts.
import * as THREE from 'three';
import { DATA } from '../core/data';
import { roads, registerPropCollider, killPropCollider, resetPropColliders } from '../sim/world';
import { toon, toonRamp } from './toon';
import { terrainHeight } from './terrain';
import { mergeGeos } from './enemyView';
import { bakeGeo, type BakedModel } from './models';
import { buildGeo, buildMesh, loadVoxels } from './voxel';
import { burstModelVoxels } from './voxelDebris';
import { plankTexture, corrugatedTexture, shingleTexture, dirtTexture, concreteTexture } from './textures';

const W = DATA.world;

function texToon(color: number, tex: THREE.CanvasTexture, repeat?: [number, number]): THREE.MeshToonMaterial {
  const m = new THREE.MeshToonMaterial({ color, gradientMap: toonRamp(), map: tex.clone() });
  m.map!.needsUpdate = true;
  if (repeat) m.map!.repeat.set(repeat[0], repeat[1]);
  return m;
}

function box(geoOrMat: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), geoOrMat);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
}

let prSeed = 424242;
const prnd = () => { prSeed = (prSeed * 1664525 + 1013904223) >>> 0; return prSeed / 0xffffffff; };

interface Placement { m: THREE.Matrix4; c: THREE.Color }

/** Replace a single placeholder prop with a baked model once it streams in.
 *  `shatterAs` registers the prop as shootable — it bursts into that voxel model's cells. */
function swapProp(parent: THREE.Object3D, old: THREE.Object3D, bake: Promise<import('./models').BakedModel>, yaw = 0, floorY = 0, shatterAs?: string): void {
  bake
    .then(({ geo, map }) => {
      const mesh = new THREE.Mesh(geo, new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: toonRamp(), vertexColors: true, map }));
      mesh.castShadow = mesh.receiveShadow = true;
      // baked props are floored at y=0; placeholders were center-positioned
      mesh.position.set(old.position.x, floorY, old.position.z);
      mesh.rotation.y = yaw;
      parent.remove(old);
      parent.add(mesh);
      if (shatterAs) propDestr.push({ obj: mesh, x: mesh.position.x, z: mesh.position.z, model: shatterAs, yaw, scale: 1, dead: false });
    })
    .catch((err: unknown) => console.warn('prop model swap failed, placeholder stays', err));
}

/** Shootable one-off props (hay, scarecrow, anchor posts…) — hidden + voxel-burst on hit. */
const propDestr: { obj: THREE.Object3D; x: number; z: number; model: string; yaw: number; scale: number; dead: boolean }[] = [];


/** Replace procedural scatter with baked CC0 model variants once they stream in.
 *  Placements (matrix + light-cast color) are reused; variant = index round-robin. */
function swapInScatter(
  g: THREE.Group,
  olds: THREE.Object3D[],
  placements: Placement[],
  bakes: Promise<import('./models').BakedModel>[],
  opts: { castShadow?: boolean; lightCast?: number; destructible?: string; voxModels?: string[] } = {},
): void {
  Promise.all(bakes)
    .then((models) => {
      const per = models.map(() => [] as Placement[]);
      placements.forEach((p, i) => per[i % models.length]!.push(p));
      const white = new THREE.Color(0xffffff);
      const cast = new THREE.Color();
      models.forEach(({ geo, map }, vi) => {
        const list = per[vi]!;
        if (list.length === 0) return;
        const smat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: toonRamp(), vertexColors: true, map });
        const mesh = new THREE.InstancedMesh(geo, smat, list.length);
        mesh.castShadow = opts.castShadow ?? true;
        mesh.receiveShadow = true;
        list.forEach((p, i) => {
          mesh.setMatrixAt(i, p.m);
          cast.copy(white).lerp(p.c, opts.lightCast ?? 0.3);
          mesh.setColorAt(i, cast);
          if (opts.destructible) {
            const x = p.m.elements[12]!, z = p.m.elements[14]!;
            // trunks/rocks block movement in the sim; a shattered one stops blocking
            const colR = opts.destructible === 'tree' ? 0.8 : opts.destructible === 'rock' ? 1.6 : 0;
            const col = colR > 0 ? registerPropCollider(x, z, colR) : undefined;
            destructibles.push({ mesh, idx: i, x, z, kind: opts.destructible, model: opts.voxModels?.[vi], dead: false, col });
          }
        });
        g.add(mesh);
      });
      for (const o of olds) {
        g.remove(o);
        if (o instanceof THREE.InstancedMesh) o.geometry.dispose();
      }
    })
    .catch((err: unknown) => console.warn('scatter model swap failed, procedural stays', err));
}

// wrap our authored voxel geometry as a BakedModel so it drops into the scatter/prop swap paths
function voxBaked(name: string): Promise<BakedModel> {
  const geo = buildGeo(name);
  if (!geo) return Promise.reject(new Error(`voxel model ${name} missing`));
  return Promise.resolve({ geo, map: null } as BakedModel);
}

/** A voxel building model centred on (cx,cz) and floored on terrain; null if voxels not loaded yet. */
function voxBuilding(name: string, cx: number, cz: number, extraScale: number): THREE.Mesh | null {
  const m = buildMesh(name, extraScale);
  if (!m) return null;
  const b = new THREE.Box3().setFromObject(m);
  m.position.set(cx - (b.min.x + b.max.x) / 2, terrainHeight(cx, cz) - b.min.y, cz - (b.min.z + b.max.z) / 2);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

function farmCompound(g: THREE.Group, fx: number, fz: number, interactive: boolean): void {
  const plank = plankTexture();
  const corr = corrugatedTexture();
  // farmhouse: voxel model when loaded, else procedural cream box + shingle cone
  const houseVox = voxBuilding('farmhouse', fx + 10, fz + 25, 1.5);
  const house: THREE.Mesh = houseVox ?? box(texToon(0xe8dcc0, plank, [3, 1]), 10, 5, 8, fx + 10, 2.5, fz + 25);
  const roof: THREE.Object3D = houseVox
    ? new THREE.Group() // roof is part of the voxel model
    : (() => {
        const r = new THREE.Mesh(new THREE.ConeGeometry(8, 4, 4), texToon(0xa8543a, shingleTexture(), [4, 2]));
        r.rotation.y = Math.PI / 4; r.position.set(fx + 10, 6.8, fz + 25); r.castShadow = true; return r;
      })();
  const porch = houseVox ? new THREE.Group() : box(toon(0xcbb894), 6, 0.4, 3, fx + 10, 0.25, fz + 19.6);
  if (!houseVox) {
    const winMat = new THREE.MeshBasicMaterial({ color: 0xffdf9a });
    winMat.name = 'window';
    for (const [wx, wz] of [[fx + 7, fz + 21.05], [fx + 13, fz + 21.05]] as const) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.8), winMat);
      win.position.set(wx, 2.8, wz);
      win.rotation.y = Math.PI;
      g.add(win);
    }
  }
  // barn: voxel model when loaded (barn_open = player, doors cut so the armory shows through),
  // else the procedural red box + gambrel roof + door frame.
  const barnVox = voxBuilding(interactive ? 'barn_open' : 'barn', fx - 40, fz, 3.6);
  const barn: THREE.Mesh = barnVox ?? box(texToon(0xb03a30, plank, [5, 2]), 16, 10, 14, fx - 40, 5, fz);
  if (interactive) barn.name = 'playerBarnShell'; // renderer hides this during the loadout-bay showroom
  const barnRoof: THREE.Object3D = barnVox ? new THREE.Group() : (() => {
    const r = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 16.5, 8, 1, false, 0, Math.PI), texToon(0x8a2a24, corr, [6, 2]));
    r.rotation.z = Math.PI / 2; r.position.set(fx - 40, 10, fz); r.castShadow = true; return r;
  })();
  const doorFrame: THREE.Object3D = barnVox ? new THREE.Group() : box(toon(0xe8dcc0), 8.4, 8.4, 0.4, fx - 40, 4.2, fz + 7.1);
  const doorDark: THREE.Object3D = barnVox ? new THREE.Group() : (() => {
    const dd = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 7.8), new THREE.MeshBasicMaterial({ color: 0x1c1410 }));
    dd.position.set(fx - 40, 3.9, fz + 7.32); return dd;
  })();
  doorDark.visible = !interactive; // player barn stands open — armory inside
  const trimX: THREE.Object3D = barnVox ? new THREE.Group() : box(toon(0xe8dcc0), 0.5, 10, 0.5, fx - 48.2, 5, fz + 7.2);
  const trimX2: THREE.Object3D = barnVox ? new THREE.Group() : box(toon(0xe8dcc0), 0.5, 10, 0.5, fx - 31.8, 5, fz + 7.2);
  // silo: corrugated cylinder + cap
  const silo = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.5, 14, 12), texToon(0xc9cfd4, corr, [4, 3]));
  silo.position.set(fx - 15, 7, fz - 20);
  silo.castShadow = true;
  const cap = new THREE.Mesh(new THREE.SphereGeometry(3.5, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), toon(0x9aa3ab));
  cap.position.set(fx - 15, 14, fz - 20);
  // bunker hatch: squat concrete block + hazard stripes
  const hatch = box(texToon(0x8d9296, concreteTexture()), 4, 1.6, 4, fx + 25, 0.8, fz + 10);
  hatch.name = interactive ? 'bunkerHatch' : '';
  const stripe = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.5), new THREE.MeshBasicMaterial({ color: 0xd8b04a }));
  stripe.rotation.x = -Math.PI / 2;
  stripe.position.set(fx + 25, 1.62, fz + 12.1);
  // paddock fence: posts + two rails
  const fence = new THREE.Group();
  const fw = 40, fh = 30;
  const railMat = texToon(0x9a7b4f, plank, [8, 0.5]);
  for (const [w, d, ox, oz] of [[fw, 0.3, 0, -fh / 2], [fw, 0.3, 0, fh / 2], [0.3, fh, -fw / 2, 0], [0.3, fh, fw / 2, 0]] as const) {
    for (const ry of [0.55, 1.15]) {
      // split long rails into 5m breakable pieces (§13 fences break)
      const horizontal = w > d;
      const segLen = 5;
      const count = Math.max(1, Math.round((horizontal ? w : d) / segLen));
      for (let si = 0; si < count; si++) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(horizontal ? segLen - 0.2 : 0.22, 0.22, horizontal ? 0.22 : segLen - 0.2), railMat);
        const off = (si + 0.5) * segLen - (horizontal ? w : d) / 2;
        rail.position.set(fx + 55 + ox + (horizontal ? off : 0), ry, fz - 25 + oz + (horizontal ? 0 : off));
        fence.add(rail);
        fencePieces.push({ mesh: rail, x: rail.position.x, z: rail.position.z, broken: false });
      }
    }
  }
  const postGeo = new THREE.BoxGeometry(0.34, 1.6, 0.34);
  for (let px = -fw / 2; px <= fw / 2; px += 5) {
    for (const pz of [-fh / 2, fh / 2]) fence.add(post(postGeo, railMat, fx + 55 + px, fz - 25 + pz));
  }
  for (let pz = -fh / 2 + 5; pz <= fh / 2 - 5; pz += 5) {
    for (const px of [-fw / 2, fw / 2]) fence.add(post(postGeo, railMat, fx + 55 + px, fz - 25 + pz));
  }
  // hay bales (authored voxel model streams in over the cylinder placeholders)
  const hay = toon(0xd8b04a);
  for (let i = 0; i < 3; i++) {
    const bale = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 1.6, 10), hay);
    bale.rotation.z = Math.PI / 2;
    bale.position.set(fx - 28 + i * 3.1, 1.1, fz - 10 - (i % 2) * 2.5);
    bale.castShadow = true;
    g.add(bale);
    swapProp(g, bale, voxBaked('hay'), i * 1.1 + fx * 0.01, 0, 'hay');
  }
  for (const o of [house, roof, barn, barnRoof, silo]) o.userData['camCollider'] = true;
  // §13: boarded-up damage dressing (hidden until buildingScars ≥ 5)
  const boardMat = texToon(0x8a6a42, plank, [2, 0.4]);
  const mkBoards = (bx: number, by: number, bz: number, wSpan: number): THREE.Group => {
    const grp = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(wSpan * 0.42, 0.5, 0.18), boardMat);
      b.position.set(bx + (i - 1) * wSpan * 0.22, by + (i % 2) * 1.4, bz);
      b.rotation.z = (i - 1) * 0.35;
      grp.add(b);
    }
    grp.visible = false;
    return grp;
  };
  if (interactive) {
    // ARMORY INTERIOR — visible through the open door; racks fill from renderer's ArmoryWall
    const bx = fx - 40, bz = fz; // barn center; walls x±8, z±7
    const room = new THREE.Group();
    room.name = 'armoryRoom';
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(15.6, 13.6), texToon(0x9a7b52, plank, [6, 5]));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(bx, 0.06, bz);
    const innerMat = texToon(0x7a5644, plank, [5, 2]);
    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(15.6, 9.6), innerMat);
    backWall.position.set(bx, 4.8, bz - 6.85);
    const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(13.6, 9.6), innerMat);
    leftWall.rotation.y = Math.PI / 2;
    leftWall.position.set(bx - 7.85, 4.8, bz);
    const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(13.6, 9.6), innerMat);
    rightWall.rotation.y = -Math.PI / 2;
    rightWall.position.set(bx + 7.85, 4.8, bz);
    // pegboard: the weapon wall (renderer hangs models on it)
    const pegboard = new THREE.Mesh(new THREE.PlaneGeometry(13, 6), toon(0x4e4238));
    pegboard.position.set(bx, 3.8, bz - 6.7);
    for (let rr = 0; rr < 3; rr++) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(13, 0.12, 0.1), toon(0x2e2620));
      rail.position.set(bx, 2.1 + rr * 1.7, bz - 6.62);
      room.add(rail);
    }
    // workbench along the right wall
    const benchTop = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.18, 6), texToon(0xb08a5a, plank, [1, 3]));
    benchTop.position.set(bx + 6.9, 1.15, bz + 1.5);
    for (const [lx, lz] of [[-0.6, -2.6], [0.6, -2.6], [-0.6, 2.6], [0.6, 2.6]] as const) {
      room.add(box(toon(0x5a4632), 0.16, 1.1, 0.16, bx + 6.9 + lx, 0.55, bz + 1.5 + lz));
    }
    const vise = box(toon(0x555a60), 0.4, 0.35, 0.5, bx + 6.9, 1.4, bz - 0.6);
    const toolbox = box(toon(0xb03a30), 0.7, 0.35, 0.4, bx + 6.9, 1.42, bz + 2.4);
    // crates + barrel along the left wall
    for (let ci = 0; ci < 3; ci++) {
      const crate = box(texToon(0xa8875a, plank, [1, 1]), 1.3, 1.1, 1.3, bx - 6.6 + (ci % 2) * 0.3, 0.55 + (ci > 1 ? 1.15 : 0), bz + 2 + (ci % 2) * 1.8);
      crate.rotation.y = ci * 0.3;
      room.add(crate);
    }
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.4, 10), toon(0x4e6a52));
    barrel.position.set(bx - 6.5, 0.7, bz - 2.2);
    // hanging work light
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.6, 4), toon(0x222222));
    cord.position.set(bx, 8.2, bz - 2);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe2a0 }));
    bulb.name = 'window'; // joins the night-glow toggle
    bulb.position.set(bx, 7.35, bz - 2);
    // --- service bay: the pad the mech stands on, an overhead gantry, floor hazard chevrons ---
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(3.7, 4.1, 0.3, 18), toon(0x2c2f33));
    pad.position.set(bx, 0.15, bz);
    const padRim = new THREE.Mesh(new THREE.TorusGeometry(3.8, 0.13, 6, 26), new THREE.MeshBasicMaterial({ color: 0xd8b04a }));
    padRim.rotation.x = Math.PI / 2; padRim.position.set(bx, 0.3, bz);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(15.8, 13.8), toon(0x33281e)); // caps the bay so daylight doesn't streak in
    ceil.rotation.x = Math.PI / 2; ceil.position.set(bx, 9.5, bz);
    const gantry = box(toon(0x3a3d42), 13.6, 0.5, 0.6, bx, 8.7, bz - 1);
    const gcolL = box(toon(0x3a3d42), 0.4, 8.7, 0.4, bx - 6.7, 4.35, bz - 1);
    const gcolR = box(toon(0x3a3d42), 0.4, 8.7, 0.4, bx + 6.7, 4.35, bz - 1);
    const bay = new THREE.Group();
    for (const gx of [-3.6, 3.6]) {         // gantry lamp housings + glowing lens
      bay.add(box(toon(0x24262a), 0.8, 0.34, 0.8, bx + gx, 8.42, bz - 1));
      const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), new THREE.MeshBasicMaterial({ color: 0xffe6ac }));
      lens.name = 'window'; lens.rotation.x = -Math.PI / 2; lens.position.set(bx + gx, 8.24, bz - 1);
      bay.add(lens);
    }
    const chevMat = new THREE.MeshBasicMaterial({ color: 0xcf9a34 });
    for (let ci = 0; ci < 3; ci++) {        // hazard chevrons on the floor leading to the pad
      const ch = new THREE.Mesh(new THREE.PlaneGeometry(5.4 - ci * 0.5, 0.5), chevMat);
      ch.rotation.x = -Math.PI / 2; ch.position.set(bx, 0.08, bz + 4.6 + ci * 0.85);
      bay.add(ch);
    }
    // fat power cables snaking from the wall to the pad
    for (const cx of [-1.4, 1.4]) {
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 6, 6), toon(0x1e1e22));
      cable.rotation.z = Math.PI / 2 + 0.12; cable.position.set(bx + cx, 0.28, bz - 3.6);
      bay.add(cable);
    }
    room.add(floor, backWall, leftWall, rightWall, ceil, pegboard, benchTop, vise, toolbox, barrel, cord, bulb, pad, padRim, gantry, gcolL, gcolR, bay);
    g.add(room);
  }
  if (interactive) { // §13 scars track the PLAYER homestead only
    const houseBoards = mkBoards(fx + 10, 3.4, fz + 21.2, 8);
    const barnBoards = mkBoards(fx - 40, 4.2, fz + 7.15, 10);
    g.add(houseBoards, barnBoards);
    scarables.push({ mesh: house, boards: houseBoards }, { mesh: barn, boards: barnBoards });
  }
  // GFX-3 dressing: the details that make it a home, not a box kit
  const trim = toon(0xf0e6ce);
  // farmhouse: chimney, porch roof on posts, front door, window frames, gable trim
  // (skipped when the voxel farmhouse is in — the model already carries these details)
  const chimney: THREE.Object3D = houseVox ? new THREE.Group() : box(texToon(0x9a6a52, plankTexture(), [1, 2]), 1.3, 4.4, 1.3, fx + 13.2, 7.4, fz + 26.6);
  const frontDoor: THREE.Object3D = houseVox ? new THREE.Group() : box(toon(0x7a4a30), 1.5, 2.6, 0.15, fx + 10, 1.3, fz + 21.08);
  if (!houseVox) {
    const porchRoof = new THREE.Mesh(new THREE.BoxGeometry(7, 0.3, 3.6), texToon(0xa8543a, shingleTexture(), [3, 1]));
    porchRoof.position.set(fx + 10, 4.6, fz + 19.8);
    porchRoof.rotation.x = 0.18;
    porchRoof.castShadow = true;
    g.add(porchRoof);
    for (const px of [-2.9, 2.9]) g.add(box(trim, 0.28, 4.1, 0.28, fx + 10 + px, 2.1, fz + 18.6));
    for (const [wx] of [[-3], [3]] as const) {
      g.add(box(trim, 2.0, 0.18, 0.2, fx + 10 + wx, 3.85, fz + 21.1)); // header
      g.add(box(trim, 2.0, 0.18, 0.2, fx + 10 + wx, 1.75, fz + 21.1)); // sill
      g.add(box(toon(0x476a4a), 0.4, 1.9, 0.14, fx + 10 + wx - 1.15, 2.8, fz + 21.08)); // shutters
      g.add(box(toon(0x476a4a), 0.4, 1.9, 0.14, fx + 10 + wx + 1.15, 2.8, fz + 21.08));
    }
  }
  // barn: X cross-brace, hayloft door, ridge cap, lantern — skipped for the voxel barn (model bakes these in)
  let loft: THREE.Object3D = new THREE.Group();
  let ridge: THREE.Object3D = new THREE.Group();
  let lantern: THREE.Object3D = new THREE.Group();
  if (!barnVox) {
    const braceMat = toon(0xe8dcc0);
    for (const rot of [0.62, -0.62]) {
      const brace = box(braceMat, 0.4, 9.5, 0.24, fx - 40, 4.4, fz + 7.18);
      brace.rotation.z = rot;
      g.add(brace);
    }
    loft = box(toon(0x5a3a28), 2.4, 2.2, 0.2, fx - 40, 8.6, fz + 7.15);
    g.add(box(trim, 3.0, 0.3, 0.3, fx - 40, 9.9, fz + 7.15));
    ridge = box(toon(0x6a201c), 0.8, 0.5, 17, fx - 40, 14.05, fz);
    const lant = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd890 }));
    lant.name = 'window'; // rides the night-glow toggle
    lant.position.set(fx - 44.6, 6.9, fz + 7.3);
    lantern = lant;
  }
  // silo: hoop bands + ladder + fill chute
  const bandMat = toon(0x7d858e);
  for (let b = 0; b < 4; b++) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(3.56, 0.09, 6, 20), bandMat);
    band.rotation.x = Math.PI / 2;
    band.position.set(fx - 15, 2.5 + b * 3.4, fz - 20);
    g.add(band);
  }
  const ladder = new THREE.Group();
  for (let r = 0; r < 9; r++) {
    const rung = box(bandMat, 0.7, 0.08, 0.08, 0, 1.2 + r * 1.5, 0);
    ladder.add(rung);
  }
  for (const lx of [-0.35, 0.35]) ladder.add(box(bandMat, 0.09, 14, 0.09, lx, 7, 0));
  ladder.position.set(fx - 15 + 3.62, 0, fz - 20);
  const chute = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.34, 4.5, 7), bandMat);
  chute.position.set(fx - 17.6, 12.4, fz - 21.8);
  chute.rotation.z = 0.7;
  // windmill: lattice tower + fan (farm silhouette essential)
  const mill = new THREE.Group();
  const mLegMat = toon(0x8b7355);
  for (const [mx, mz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    const leg = box(mLegMat, 0.22, 11, 0.22, mx * 1.1, 5.5, mz * 1.1);
    leg.rotation.z = -mx * 0.09;
    leg.rotation.x = mz * 0.09;
    mill.add(leg);
  }
  mill.add(box(mLegMat, 2.6, 0.2, 0.2, 0, 3.6, 0), box(mLegMat, 0.2, 0.2, 2.6, 0, 3.6, 0));
  mill.add(box(mLegMat, 1.9, 0.2, 0.2, 0, 7.2, 0), box(mLegMat, 0.2, 0.2, 1.9, 0, 7.2, 0));
  const fan = new THREE.Group();
  fan.name = 'millFan';
  const bladeMat = toon(0xc9cfd4);
  for (let bl = 0; bl < 8; bl++) {
    const bld = new THREE.Mesh(new THREE.BoxGeometry(0.5, 2.6, 0.06), bladeMat);
    bld.position.y = 1.5;
    const hold = new THREE.Group();
    hold.add(bld);
    hold.rotation.z = (bl / 8) * Math.PI * 2;
    fan.add(hold);
  }
  const hub = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.5), toon(0x6a7078));
  fan.add(hub);
  fan.position.set(0, 11.4, 0.9);
  const vane = box(bladeMat, 0.08, 0.9, 1.6, 0, 11.2, -1.6);
  mill.add(fan, vane);
  mill.position.set(fx + 32, terrainHeight(fx + 32, fz - 18), fz - 18);
  g.add(mill);
  windmills.push({ group: mill, x: mill.position.x, z: mill.position.z, dead: false });
  // stacked hay by the barn + feed troughs in the paddock
  const hayTex = toon(0xdfb84f);
  const bale2 = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 1.6, 10), hayTex);
  bale2.rotation.z = Math.PI / 2;
  bale2.position.set(fx - 26.5, 3.1, fz - 11.2);
  bale2.castShadow = true;
  swapProp(g, bale2, voxBaked('hay'), 0.7 + fz * 0.01, 2.2, 'hay'); // stacked on the pile
  const trough = box(toon(0x7a5a3a), 4, 0.6, 1.2, fx + 55, 0.35, fz - 25);
  g.add(house, roof, porch, barn, barnRoof, doorFrame, doorDark, trimX, trimX2, silo, cap, hatch, stripe, fence,
    chimney, frontDoor, loft, ridge, lantern, ladder, chute, bale2, trough);

  // anchor points (§2.2): scarecrow + 3 heavy posts per farm — brace spots for G4
  const anchorMat = toon(0x6b5233);
  const anchors: [number, number][] = [[fx - 5, fz - 35], [fx + 40, fz + 5], [fx - 55, fz + 30]];
  for (const [ax, az] of anchors) {
    const a = new THREE.Group();
    a.name = 'anchor';
    const ph = new THREE.Mesh(new THREE.BoxGeometry(1.0, 4.4, 1.0), anchorMat); // placeholder until the model lands
    ph.position.y = 2.2;
    a.add(ph);
    void loadVoxels().then(() => {
      const m = buildMesh('anchor'); // authored winch post — reads as a brace point, not a bare cross
      if (!m) return;
      a.remove(ph);
      a.add(m);
    });
    a.position.set(ax, terrainHeight(ax, az), az);
    g.add(a);
    propDestr.push({ obj: a, x: ax, z: az, model: 'anchor', yaw: 0, scale: 1, dead: false });
  }
  // scarecrow near the fields — authored voxel model, shootable
  const sc = new THREE.Group();
  sc.name = 'anchor';
  const scx = fx - 62, scz = fz - 42;
  const scPost = new THREE.Mesh(new THREE.BoxGeometry(0.4, 3.4, 0.4), anchorMat);
  scPost.position.y = 1.7;
  sc.add(scPost);
  void loadVoxels().then(() => {
    const m = buildMesh('scarecrow');
    if (!m) return;
    sc.remove(scPost);
    sc.add(m);
  });
  sc.position.set(scx, terrainHeight(scx, scz), scz);
  g.add(sc);
  propDestr.push({ obj: sc, x: scx, z: scz, model: 'scarecrow', yaw: 0, scale: 1, dead: false });
}

function post(geo: THREE.BoxGeometry, mat: THREE.Material, x: number, z: number): THREE.Mesh {
  const p = new THREE.Mesh(geo, mat);
  p.position.set(x, 0.8, z);
  return p;
}

function scatterProps(g: THREE.Group): void {
  resetPropColliders(); // world rebuild re-registers; stale colliders would double-block
  const R = W.domeRadiusM;
  const farms = Object.values(W.farms);
  const clearOf = (x: number, z: number, r: number) =>
    farms.every((f) => Math.hypot(x - f.x, z - f.z) > r) && Math.hypot(x - W.depot.x, z - W.depot.z) > r;
  const roadClear = (x: number, z: number) => {
    for (const s of roads()) {
      const dx = s.bx - s.ax, dz = s.bz - s.az;
      const t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz)));
      if (Math.hypot(x - (s.ax + dx * t), z - (s.az + dz * t)) < 16) return false;
    }
    return true;
  };

  // instanced pines: trunk + 3-tier canopy w/ per-instance hue variation
  const COUNT = 300;
  const trunkGeo = new THREE.CylinderGeometry(0.42, 0.8, 4.6, 7);
  trunkGeo.translate(0, 2.2, 0);
  const canGeo1 = new THREE.ConeGeometry(3.9, 5.4, 8);
  canGeo1.translate(0, 6.4, 0);
  const canGeo2 = new THREE.ConeGeometry(2.9, 4.6, 8);
  canGeo2.translate(0, 9.6, 0);
  const canGeo3 = new THREE.ConeGeometry(1.7, 3.4, 7);
  canGeo3.translate(0, 12.6, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, toon(0x7a5a3a), COUNT);
  const can1 = new THREE.InstancedMesh(canGeo1, toon(0xffffff), COUNT);
  const can2 = new THREE.InstancedMesh(canGeo2, toon(0xffffff), COUNT);
  const can3 = new THREE.InstancedMesh(canGeo3, toon(0xffffff), COUNT);
  trunks.castShadow = can1.castShadow = can2.castShadow = true; // top tier shadow skipped (invisible, saves fill)
  const m4 = new THREE.Matrix4();
  const col = new THREE.Color();
  const treeGreens = [0x4f8a46, 0x5d9c50, 0x467e52, 0x6aa04e, 0x3f7a48];
  const treePlacements: Placement[] = [];
  let placed = 0, guard = 0;
  while (placed < COUNT && guard++ < 8000) {
    const a = prnd() * Math.PI * 2;
    // cluster along the tree line (§2.1 landmarks) + scattered
    const rr = placed < 110 ? R - 120 - prnd() * 60 : 120 + prnd() * (R - 200);
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    if (!clearOf(x, z, 130) || !roadClear(x, z)) continue;
    const s = 0.8 + prnd() * 0.45; // tight range: no mech-dwarfing 20m outliers
    m4.makeRotationY(prnd() * Math.PI * 2);
    m4.scale(new THREE.Vector3(s, s * (0.9 + prnd() * 0.2), s));
    m4.setPosition(x, terrainHeight(x, z), z);
    trunks.setMatrixAt(placed, m4);
    can1.setMatrixAt(placed, m4);
    can2.setMatrixAt(placed, m4);
    can3.setMatrixAt(placed, m4);
    col.setHex(treeGreens[Math.floor(prnd() * treeGreens.length)]!);
    can1.setColorAt(placed, col);
    can2.setColorAt(placed, col.clone().multiplyScalar(1.12));
    can3.setColorAt(placed, col.clone().multiplyScalar(1.22));
    treePlacements.push({ m: m4.clone(), c: col.clone() });
    placed++;
  }
  trunks.count = can1.count = can2.count = can3.count = placed;
  g.add(trunks, can1, can2, can3);
  // full-canopy tree mix (Quaternius, CC0): stylized pine + broadleaf + birch —
  // brightened on bake so the valley reads lush, not muddy
  swapInScatter(g, [trunks, can1, can2, can3], treePlacements, [
    voxBaked('pine'), voxBaked('tree'), voxBaked('tree'), voxBaked('pine'), voxBaked('tree'),
  ], { lightCast: 0.12, destructible: 'tree', voxModels: ['pine', 'tree', 'tree', 'pine', 'tree'] });

  // grass tufts: 3 thin crossed cones merged, ~4500 instances, hue matches terrain patches
  const blade = () => {
    const c = new THREE.ConeGeometry(0.09, 0.5, 4);
    c.translate(0, 0.25, 0);
    return c;
  };
  const b1 = blade();
  const b2 = blade(); b2.rotateZ(0.35); b2.translate(0.22, 0, 0.08);
  const b3 = blade(); b3.rotateZ(-0.3); b3.translate(-0.2, 0, -0.1);
  const tuftGeo = mergeGeos([b1, b2, b3]);
  const TUFTS = 6000;
  const tufts = new THREE.InstancedMesh(tuftGeo, toon(0xffffff), TUFTS);
  tufts.receiveShadow = true;
  const gGrass = new THREE.Color(0x67a355), gDry = new THREE.Color(0x93a656);
  const tuftPlacements: Placement[] = [];
  let tp = 0; guard = 0;
  while (tp < TUFTS && guard++ < 20000) {
    const a = prnd() * Math.PI * 2;
    const rr = Math.sqrt(prnd()) * (R - 30);
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    if (!roadClear(x, z)) continue;
    const s = 0.6 + prnd() * 0.9;
    m4.makeRotationY(prnd() * Math.PI * 2);
    m4.scale(new THREE.Vector3(s, s * (0.8 + prnd() * 0.6), s));
    m4.setPosition(x, terrainHeight(x, z) - 0.05, z);
    tufts.setMatrixAt(tp, m4);
    const n = 0.5 + 0.5 * Math.sin(x * 0.043 + z * 0.037) * Math.sin(x * 0.019 - z * 0.027);
    col.copy(gGrass).lerp(gDry, n * 0.6).multiplyScalar(0.72 + prnd() * 0.2);
    tufts.setColorAt(tp, col);
    tuftPlacements.push({ m: m4.clone(), c: col.clone() });
    tp++;
  }
  tufts.count = tp;
  g.add(tufts);
  // real grass clumps (terrain-hue cast keeps the patchwork variation)
  swapInScatter(g, [tufts], tuftPlacements,
    [bakeGeo('grass', { height: 0.55, node: 'Grass_Small', colorScale: 1.15 })],
    { lightCast: 0.5, castShadow: false });

  // wildflowers: stem + colored head, sparse pops of color
  const stem = new THREE.CylinderGeometry(0.035, 0.035, 0.55, 4);
  stem.translate(0, 0.28, 0);
  const head = new THREE.IcosahedronGeometry(0.16, 0);
  head.translate(0, 0.62, 0);
  const flowerGeo = mergeGeos([stem, head]);
  const FLOWERS = 700;
  const flowers = new THREE.InstancedMesh(flowerGeo, toon(0xffffff), FLOWERS);
  const petals = [0xf2e6b8, 0xe8b8d8, 0xd8e8f8, 0xf0d060, 0xc8a8e8];
  const flowerPlacements: Placement[] = [];
  let fp = 0; guard = 0;
  while (fp < FLOWERS && guard++ < 6000) {
    const a = prnd() * Math.PI * 2;
    const rr = Math.sqrt(prnd()) * (R - 40);
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    if (!roadClear(x, z)) continue;
    const s = 0.8 + prnd() * 0.8;
    m4.makeRotationY(prnd() * Math.PI * 2);
    m4.scale(new THREE.Vector3(s, s, s));
    m4.setPosition(x, terrainHeight(x, z), z);
    flowers.setMatrixAt(fp, m4);
    col.setHex(petals[Math.floor(prnd() * petals.length)]!);
    flowers.setColorAt(fp, col);
    flowerPlacements.push({ m: m4.clone(), c: col.clone() });
    fp++;
  }
  flowers.count = fp;
  g.add(flowers);
  swapInScatter(g, [flowers], flowerPlacements,
    [voxBaked('flowers')],
    { lightCast: 0.1, castShadow: false });

  // bushes: two fused spheres, hedge-green
  const bs1 = new THREE.SphereGeometry(0.9, 7, 5); bs1.scale(1, 0.72, 1); bs1.translate(0, 0.5, 0);
  const bs2 = new THREE.SphereGeometry(0.65, 7, 5); bs2.scale(1, 0.7, 1); bs2.translate(0.6, 0.38, 0.2);
  const bushGeo = mergeGeos([bs1, bs2]);
  const BUSHES = 140;
  const bushes = new THREE.InstancedMesh(bushGeo, toon(0xffffff), BUSHES);
  bushes.castShadow = true;
  const bushPlacements: Placement[] = [];
  let bp = 0; guard = 0;
  while (bp < BUSHES && guard++ < 4000) {
    const a = prnd() * Math.PI * 2;
    const rr = 90 + prnd() * (R - 130);
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    if (!clearOf(x, z, 100) || !roadClear(x, z)) continue;
    const s = 0.8 + prnd() * 1.4;
    m4.makeRotationY(prnd() * Math.PI * 2);
    m4.scale(new THREE.Vector3(s, s, s));
    m4.setPosition(x, terrainHeight(x, z), z);
    bushes.setMatrixAt(bp, m4);
    col.setHex(0x4e8a4a).offsetHSL((prnd() - 0.5) * 0.04, 0, (prnd() - 0.5) * 0.1);
    bushes.setColorAt(bp, col);
    bushPlacements.push({ m: m4.clone(), c: col.clone() });
    bp++;
  }
  bushes.count = bp;
  g.add(bushes);
  swapInScatter(g, [bushes], bushPlacements, [
    voxBaked('bush'), voxBaked('bush_wide'), voxBaked('bush_flowers'), voxBaked('bush'),
  ], { lightCast: 0.12, destructible: 'bush', voxModels: ['bush', 'bush_wide', 'bush_flowers', 'bush'] });

  // rocks
  const ROCKS = 70;
  const rockGeo = new THREE.DodecahedronGeometry(1.4, 0);
  const rocks = new THREE.InstancedMesh(rockGeo, toon(0xffffff), ROCKS);
  rocks.castShadow = true;
  const rockPlacements: Placement[] = [];
  let rp = 0; guard = 0;
  while (rp < ROCKS && guard++ < 2000) {
    const a = prnd() * Math.PI * 2;
    const rr = 100 + prnd() * (W.domeRadiusM - 140);
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    if (!clearOf(x, z, 110) || !roadClear(x, z)) continue;
    const s = 0.5 + prnd() * 1.8;
    // yaw-only: the voxel rock is flat-bottomed, so X/Z tilt would pitch it into the ground sideways
    m4.makeRotationY(prnd() * Math.PI * 2);
    m4.scale(new THREE.Vector3(s, s * (0.7 + prnd() * 0.4), s));
    // rest the flat bottom on the LOWEST ground point under the footprint (plus a hair of
    // embed proportional to size) so slopes never swallow half the rock
    const fr = 0.9 * s;
    const gy = Math.min(
      terrainHeight(x + fr, z), terrainHeight(x - fr, z),
      terrainHeight(x, z + fr), terrainHeight(x, z - fr), terrainHeight(x, z),
    );
    m4.setPosition(x, gy - 0.04 * s, z);
    rocks.setMatrixAt(rp, m4);
    col.setHex(0x8a8577).offsetHSL((prnd() - 0.5) * 0.03, 0, (prnd() - 0.5) * 0.16);
    rocks.setColorAt(rp, col);
    rockPlacements.push({ m: m4.clone(), c: col.clone() });
    rp++;
  }
  rocks.count = rp;
  g.add(rocks);
  swapInScatter(g, [rocks], rockPlacements, [voxBaked('rock')], { lightCast: 0.45, destructible: 'rock', voxModels: ['rock'] });

  // power poles along roads
  const poleMat = toon(0x6b5233);
  for (const s of roads()) {
    const len = Math.hypot(s.bx - s.ax, s.bz - s.az);
    const n = Math.floor(len / 55);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      const x = s.ax + (s.bx - s.ax) * t + 9, z = s.az + (s.bz - s.az) * t + 3;
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.4, 9, 0.4), poleMat);
      pole.position.set(x, terrainHeight(x, z) + 4.5, z);
      const cross = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.25, 0.25), poleMat);
      cross.position.set(x, terrainHeight(x, z) + 8.2, z);
      pole.castShadow = true;
      g.add(pole, cross);
    }
  }
}

// --- §13 destructibles registry (render-only cosmetic state, rebuilt with the scene)
export interface FencePiece { mesh: THREE.Mesh; x: number; z: number; broken: boolean }
export const fencePieces: FencePiece[] = [];
export const windmills: { group: THREE.Group; x: number; z: number; dead: boolean }[] = [];

/** Player fire / blasts topple fence rails + windmills under the crosshair (render-only,
 *  same cosmetic model as trees/rocks). Returns hit positions for debris bursts. */
export function breakPropsInRadius(x: number, z: number, r: number): { x: number; z: number; kind: string }[] {
  const hit: { x: number; z: number; kind: string }[] = [];
  const r2 = r * r;
  for (const fp of fencePieces) {
    if (fp.broken) continue;
    if ((fp.x - x) * (fp.x - x) + (fp.z - z) * (fp.z - z) > r2) continue;
    fp.broken = true;
    // rail shatters into its authored voxels instead of the old rotate-in-place hack
    fp.mesh.visible = false;
    burstModelVoxels('fence', { x: fp.x, y: terrainHeight(fp.x, fp.z), z: fp.z }, { max: 60, power: 0.8 });
    hit.push({ x: fp.x, z: fp.z, kind: 'fence' });
  }
  const wr = r + 2; // the tower is tall — a near miss at its base still fells it
  for (const w of windmills) {
    if (w.dead) continue;
    if ((w.x - x) * (w.x - x) + (w.z - z) * (w.z - z) > wr * wr) continue;
    w.dead = true;
    w.group.rotation.z = 1.45; // topple over
    w.group.position.y -= 1.6;
    hit.push({ x: w.x, z: w.z, kind: 'windmill' });
  }
  return hit;
}
export const scarables: { mesh: THREE.Mesh; boards: THREE.Group }[] = [];
// §13 destructible buildings: when a structure collapses we hide every world-prop
// mesh inside its footprint (robust vs. naming — catches braces, bands, trim, etc.),
// leaving the physics debris chunks as the rubble. Done once per collapse.
let worldRoot: THREE.Group | null = null;
const collapsedStructures = new Set<number>();

// Destructible scatter (trees, rocks): an explosion hides the instance + spawns debris.
interface Destr { mesh: THREE.InstancedMesh; idx: number; x: number; z: number; kind: string; model?: string | undefined; dead: boolean; col?: number | undefined }
const destructibles: Destr[] = [];
const ZERO_MAT = new THREE.Matrix4().makeScale(0, 0, 0);
const _dm = new THREE.Matrix4();
const _dp = new THREE.Vector3();
const _dq = new THREE.Quaternion();
const _ds = new THREE.Vector3();
const _de = new THREE.Euler();

function killScatter(d: Destr): void {
  d.dead = true;
  if (d.col !== undefined) killPropCollider(d.col); // rubble doesn't block
  if (d.model) {
    d.mesh.getMatrixAt(d.idx, _dm);
    _dm.decompose(_dp, _dq, _ds);
    burstModelVoxels(d.model, { x: _dp.x, y: _dp.y, z: _dp.z }, {
      yaw: _de.setFromQuaternion(_dq, 'YXZ').y,
      scale: (_ds.x + _ds.y) / 2,
      max: d.kind === 'tree' ? 240 : 150,
    });
  }
  d.mesh.setMatrixAt(d.idx, ZERO_MAT);
  d.mesh.instanceMatrix.needsUpdate = true;
}

function killProp(p: (typeof propDestr)[number]): void {
  p.dead = true;
  p.obj.visible = false;
  burstModelVoxels(p.model, { x: p.x, y: terrainHeight(p.x, p.z), z: p.z }, { yaw: p.yaw, scale: p.scale, max: 120, power: 0.9 });
}

/** Squared distance from point (px,pz) to segment (x0,z0)-(x1,z1). */
function segDist2(px: number, pz: number, x0: number, z0: number, x1: number, z1: number): number {
  const dx = x1 - x0, dz = z1 - z0;
  const l2 = dx * dx + dz * dz;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - x0) * dx + (pz - z0) * dz) / l2));
  const cx = x0 + dx * t, cz = z0 + dz * t;
  return (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
}

/** Blast-destroy scatter instances (trees/rocks) in a radius; each shatters into its
 *  actual authored voxels (Teardown-style). Returns positions+kinds for extra FX. */
export function destroyScatterInRadius(x: number, z: number, r: number): { x: number; z: number; kind: string }[] {
  const hit: { x: number; z: number; kind: string }[] = [];
  const r2 = r * r;
  for (const d of destructibles) {
    if (d.dead || (d.x - x) * (d.x - x) + (d.z - z) * (d.z - z) > r2) continue;
    killScatter(d);
    hit.push({ x: d.x, z: d.z, kind: d.kind });
  }
  for (const p of propDestr) {
    if (p.dead || (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z) > r2) continue;
    killProp(p);
    hit.push({ x: p.x, z: p.z, kind: p.model });
  }
  return hit;
}

/** Approximate prop sizes for aim blocking: [radius m, height m]. */
const PROP_SIZE: Record<string, [number, number]> = {
  tree: [1.5, 9], pine: [1.5, 10], bush: [1.3, 1.8], rock: [1.8, 2.4],
  hay: [1.6, 2.2], anchor: [0.9, 4.6], scarecrow: [0.8, 3.6],
};

/** Nearest 3D ray-param t where the crosshair ray hits a live prop/tree/rock
 *  (cheap vertical-cylinder test). Props aren't sim colliders, so without this
 *  the reticle lands on the terrain BEHIND them and rounds fly past. */
export function aimBlockT(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxT: number): number {
  const hyp = Math.hypot(dx, dz);
  if (hyp < 1e-6) return maxT; // looking straight up/down
  const rx = dx / hyp, rz = dz / hyp;
  let best = maxT;
  const test = (x: number, z: number, r: number, h: number): void => {
    const relx = x - ox, relz = z - oz;
    const along = relx * rx + relz * rz;         // horizontal meters to the prop axis
    if (along < 6 || along > best * hyp) return; // behind us / beyond current best
    if (Math.abs(relx * rz - relz * rx) > r) return; // ⟂ miss
    const t3 = along / hyp;
    const y = oy + dy * t3, gy = terrainHeight(x, z);
    if (y < gy - 0.5 || y > gy + h) return;      // ray passes over/under it
    best = t3;
  };
  for (const d of destructibles) {
    if (d.dead) continue;
    const s = PROP_SIZE[d.model ?? d.kind] ?? PROP_SIZE[d.kind] ?? [1.4, 3];
    test(d.x, d.z, s[0], s[1]);
  }
  for (const p of propDestr) {
    if (p.dead) continue;
    const s = PROP_SIZE[p.model] ?? [1, 4];
    test(p.x, p.z, s[0], s[1]);
  }
  return best;
}

/** Shot sweep: destroy scatter + props along the whole bullet path (single pass —
 *  point-to-segment distance, no step sampling). Props aren't sim colliders, so
 *  this is what makes "I shot the rock/scarecrow" actually kill it. */
export function destroyScatterAlong(x0: number, z0: number, x1: number, z1: number, r: number): void {
  const r2 = r * r;
  for (const d of destructibles) {
    if (!d.dead && segDist2(d.x, d.z, x0, z0, x1, z1) <= r2) killScatter(d);
  }
  for (const p of propDestr) {
    if (!p.dead && segDist2(p.x, p.z, x0, z0, x1, z1) <= r2) killProp(p);
  }
}

/** Cosmetic world damage: vermin smash fence pieces they touch; buildings darken + get
 *  boarded up as state.buildingScars accrues (§13 damage-decal tier). */
/** Hide the pretty intact structure meshes in a footprint (called when its cube shell takes over). */
const _hsbBox = new THREE.Box3();
export function hideStructureBodies(cx: number, cz: number, w: number, d: number): void {
  if (!worldRoot) return;
  const hx = w / 2, hz = d / 2;
  for (const o of worldRoot.children) {
    if (!o.visible || o.name === 'armoryRoom' || (o as THREE.InstancedMesh).isInstancedMesh) continue; // keep the bay + tree/rock fields
    _hsbBox.setFromObject(o);
    if (!isFinite(_hsbBox.min.x) || _hsbBox.min.y > 20) continue; // skip the sky dome / rift (tall origin)
    if (_hsbBox.max.x - _hsbBox.min.x > 30 || _hsbBox.max.z - _hsbBox.min.z > 30) continue; // roads/fields, not a building
    const ox = (_hsbBox.min.x + _hsbBox.max.x) / 2, oz = (_hsbBox.min.z + _hsbBox.max.z) / 2;
    // hide if the mesh's world bbox is centered in the footprint, or the footprint centre lands inside it
    const inFootprint = Math.abs(ox - cx) <= hx + 2 && Math.abs(oz - cz) <= hz + 2;
    const containsCentre = cx >= _hsbBox.min.x - 1 && cx <= _hsbBox.max.x + 1 && cz >= _hsbBox.min.z - 1 && cz <= _hsbBox.max.z + 1;
    if (inFootprint || containsCentre) o.visible = false;
  }
}

export function syncWorldDamage(state: { enemies: { pos: { x: number; z: number }; dead: boolean; flying: boolean; burrow: string }[]; buildingScars: number; structures?: { id: number; kind: string; x: number; z: number; w: number; d: number; destroyed: boolean }[] }): void {
  // collapsed buildings vanish; the physics debris burst (renderer) is their rubble.
  // hide every world-prop mesh inside the footprint (+margin) once, when it collapses.
  if (state.structures && worldRoot) {
    for (const s of state.structures) {
      if (!s.destroyed || collapsedStructures.has(s.id)) continue;
      collapsedStructures.add(s.id);
      const hx = s.w / 2 + 3, hz = s.d / 2 + 3;
      for (const o of worldRoot.children) {
        const p = o.position;
        if (p.y < 20 && Math.abs(p.x - s.x) <= hx && Math.abs(p.z - s.z) <= hz) o.visible = false;
      }
    }
  }
  for (const fp of fencePieces) {
    if (fp.broken) continue;
    for (const e of state.enemies) {
      if (e.dead || e.flying || e.burrow === 'under' || e.burrow === 'tremor') continue;
      const dx = e.pos.x - fp.x, dz = e.pos.z - fp.z;
      if (dx * dx + dz * dz < 1.8 * 1.8) {
        fp.broken = true;
        // tip the piece over deterministically by position hash
        const h = Math.sin(fp.x * 12.9898 + fp.z * 78.233) * 43758.5453;
        const r = h - Math.floor(h);
        fp.mesh.rotation.x += 0.9 + r * 0.8;
        fp.mesh.rotation.z += (r - 0.5) * 0.7;
        fp.mesh.position.y = 0.12;
        break;
      }
    }
  }
  const scars = state.buildingScars;
  for (const sc of scarables) {
    const mat = sc.mesh.material as THREE.MeshToonMaterial;
    const base = (mat.userData['base'] as THREE.Color | undefined) ?? (mat.userData['base'] = mat.color.clone()) as THREE.Color;
    const k = Math.min(1, scars / 25);
    mat.color.copy(base).multiplyScalar(1 - k * 0.4);
    sc.boards.visible = scars >= 5;
    if (scars >= 15) sc.boards.scale.setScalar(1.35); // more boards era
  }
}

export function buildWorld(): THREE.Group {
  fencePieces.length = 0;
  windmills.length = 0;
  scarables.length = 0;
  collapsedStructures.clear();
  destructibles.length = 0;
  propDestr.length = 0;
  const g = new THREE.Group();
  worldRoot = g;

  // dirt roads (textured strips draped just above the flattened terrain)
  for (const s of roads()) {
    const len = Math.hypot(s.bx - s.ax, s.bz - s.az);
    const mat = new THREE.MeshToonMaterial({ color: 0xa98b62, gradientMap: toonRamp(), map: dirtTexture().clone() });
    mat.map!.needsUpdate = true;
    mat.map!.repeat.set(1, Math.max(2, len / 26));
    const road = new THREE.Mesh(new THREE.PlaneGeometry(W.roadHalfWidthM * 2, len), mat);
    road.rotation.x = -Math.PI / 2;
    road.position.set((s.ax + s.bx) / 2, 0.06, (s.az + s.bz) / 2);
    road.rotation.z = Math.atan2(s.bx - s.ax, s.bz - s.az);
    road.receiveShadow = true;
    g.add(road);
  }

  // farms: player (south) interactive; other three set dressing (§16.1)
  farmCompound(g, W.farms.player.x, W.farms.player.z, true);
  farmCompound(g, W.farms.north.x, W.farms.north.z, false);
  farmCompound(g, W.farms.east.x, W.farms.east.z, false);
  farmCompound(g, W.farms.west.x, W.farms.west.z, false);

  // town depot: landing pad + water tower + notice board
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(18, 18, 0.4, 24), texToon(0x7d8288, concreteTexture(), [6, 6]));
  pad.position.set(W.depot.x, 0.2, W.depot.z);
  pad.receiveShadow = true;
  const padRing = new THREE.Mesh(new THREE.TorusGeometry(15, 0.35, 6, 32), new THREE.MeshBasicMaterial({ color: 0xd8b04a }));
  padRing.rotation.x = -Math.PI / 2;
  padRing.position.set(W.depot.x, 0.45, W.depot.z);
  const towerLegs = box(toon(0x8b6f47), 1, 14, 1, W.depot.x + 30, 7, W.depot.z + 8);
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 7, 12), texToon(0x9fc4d0, corrugatedTexture(), [5, 2]));
  tank.position.set(W.depot.x + 30, 17, W.depot.z + 8);
  tank.castShadow = true;
  const board = box(plankMat(0xb8956a), 5, 3, 0.4, W.depot.x - 22, 2.2, W.depot.z + 4);
  tank.userData['camCollider'] = true;
  g.add(pad, padRing, towerLegs, tank, board);

  // breach nodes: jagged crystal clusters at the perimeter + red warning light anchor
  for (const node of W.breachNodes) {
    const cluster = new THREE.Group();
    cluster.name = `breach-${node.id}`;
    for (let i = 0; i < 4; i++) {
      const rock = new THREE.Mesh(new THREE.ConeGeometry(2 + i, 7 + i * 2, 5), toon(0x4c5a66));
      rock.position.set(node.x + Math.sin(i * 2.1) * 6, (7 + i * 2) / 2 - 1, node.z + Math.cos(i * 2.4) * 6);
      rock.rotation.z = Math.sin(i) * 0.25;
      rock.castShadow = true;
      cluster.add(rock);
    }
    const glow = new THREE.Mesh(new THREE.SphereGeometry(1.4, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff3020 }));
    glow.name = 'glow';
    glow.visible = false;
    glow.position.set(node.x, 9, node.z);
    cluster.add(glow);
    g.add(cluster);
    // rift: energy ring torn into the sky above the breach (reference: dome-tear shot).
    // HDR-pushed colors (>1) so the bloom pass ignites it against the night sky.
    const rift = new THREE.Group();
    rift.name = `rift-${node.id}`;
    const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.7, 2.6, 3.4), fog: false });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(11, 0.7, 8, 48), ringMat);
    const ring2 = new THREE.Mesh(
      new THREE.TorusGeometry(12.6, 0.22, 6, 48),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 2.6, 3.0), transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
    );
    // the void: near-black portal interior with a faint deep-blue cast
    const disk = new THREE.Mesh(
      new THREE.CircleGeometry(10.7, 32),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.015, 0.05, 0.12), side: THREE.DoubleSide, fog: false }),
    );
    const innerGlow = new THREE.Mesh(
      new THREE.TorusGeometry(9.6, 0.9, 8, 48),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 0.9, 1.4), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
    );
    // radial energy streaks around the rim
    const streaks = new THREE.Group();
    streaks.name = 'riftStreaks';
    const streakMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 2.2, 2.6), transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    for (let s = 0; s < 18; s++) {
      const a = (s / 18) * Math.PI * 2;
      const len = 2.6 + ((s * 37) % 7);
      const streak = new THREE.Mesh(new THREE.PlaneGeometry(0.3, len), streakMat);
      streak.position.set(Math.cos(a) * (11.4 + len / 2), Math.sin(a) * (11.4 + len / 2), 0);
      streak.rotation.z = a - Math.PI / 2;
      streaks.add(streak);
    }
    rift.add(ring, ring2, disk, innerGlow, streaks);
    rift.position.set(node.x, 42, node.z);
    rift.lookAt(0, 8, 0); // faces the valley from the dome wall
    rift.scale.setScalar(1.5);
    rift.visible = false;
    g.add(rift);
  }

  scatterProps(g);
  return g;
}

function plankMat(color: number): THREE.MeshToonMaterial {
  return texToon(color, plankTexture(), [2, 1]);
}

export function buildDome(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(W.domeRadiusM, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    uniforms: { uTime: { value: 0 }, uNight: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vPos;
      varying vec3 vNormal;
      void main() {
        vPos = position;
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uNight;
      varying vec3 vPos;
      varying vec3 vNormal;
      // hex grid distance
      float hex(vec2 p) {
        p.x *= 0.57735 * 2.0;
        p.y += mod(floor(p.x), 2.0) * 0.5;
        p = abs(mod(p, 1.0) - 0.5);
        return abs(max(p.x * 1.5 + p.y, p.y * 2.0) - 1.0);
      }
      void main() {
        float h = hex(vec2(vPos.x + vPos.y * 0.3, vPos.z + vPos.y * 0.3) * 0.06);
        float line = smoothstep(0.08, 0.02, h);
        float pulse = 0.5 + 0.5 * sin(uTime * 0.8 + vPos.y * 0.02);
        // thick milky curtain: near-opaque at the base, thinning overhead so the sky stays readable
        float yn = clamp(vPos.y / 590.0, 0.0, 1.0);
        float wall = 1.0 - smoothstep(0.03, 0.55, yn);
        // slow energy ripples climbing the wall
        float ripple = 0.5 + 0.5 * sin(vPos.y * 0.045 - uTime * 1.1 + atan(vPos.z, vPos.x) * 5.0);
        vec3 dayCol = vec3(0.72, 0.86, 1.0);
        vec3 nightCol = vec3(0.35, 0.9, 0.65);
        vec3 col = mix(dayCol, nightCol, uNight);
        float alpha = 0.05
          + wall * (0.34 + 0.08 * ripple)
          + line * (0.04 + 0.05 * pulse) * (0.4 + 0.6 * wall)
          + uNight * 0.06;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const dome = new THREE.Mesh(geo, mat);
  dome.name = 'dome';
  return dome;
}
