// „Lopár Blesk“ – the cheap shiny red plastic snow bob every Slovak kid had: a moulded seat shell with a raised
// back rest and a rounded hood, two short black keels plus a steerable front ski, a black steering wheel on a
// short column, white „BLESK“ lightning stickers (a bit scuffed), side brake paddles, a yellow pull rope with a
// wooden toggle (the dog team's hitch), a reindeer bobblehead on the hood and a pine air freshener on the column.
// Light, bouncy and toy-like. Forward is +z, up +y, origin on the snow under the middle (see types.ts).
import {
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { SledDesign, SledRig, SledTheme } from './types';

type V2 = [number, number];

// ---------------------------------------------------------------- shared geometry (built once, lazily)

/** Extrusions come out faceted (unindexed); weld them so the moulded plastic shades smoothly. */
function smooth(geo: BufferGeometry) {
  geo.deleteAttribute('normal');
  geo.deleteAttribute('uv');
  const welded = mergeVertices(geo, 1e-4);
  welded.computeVertexNormals();
  return welded;
}

/** A side-profile shape (z → shape x, y → shape y) extruded across x, centred on x = 0, with rounded edges. */
function profileSlab(outline: V2[], thickness: number, bevel: number, curveSegments = 10) {
  const shape = new Shape();
  shape.moveTo(outline[0][0], outline[0][1]);
  shape.splineThru(outline.slice(1).map(([a, b]) => new Vector2(a, b)));
  shape.closePath();
  const geo = new ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.9,
    bevelSegments: 2,
    curveSegments,
  });
  geo.translate(0, 0, -thickness / 2);
  geo.rotateY(-Math.PI / 2); // shape x → world +z, extrusion → world x
  return smooth(geo);
}

/** A thick band following a smooth centre line in the (z, y) side view, extruded across x. */
function bandSlab(centre: V2[], half: number, width: number, bevel: number) {
  const curve = new CatmullRomCurve3(centre.map(([z, y]) => new Vector3(z, y, 0)));
  const pts = curve.getSpacedPoints(36);
  const top: Vector2[] = [];
  const bottom: Vector2[] = [];
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const tx = b.x - a.x, ty = b.y - a.y, len = Math.hypot(tx, ty) || 1;
    const nx = -ty / len, ny = tx / len;
    top.push(new Vector2(p.x + nx * half, p.y + ny * half));
    bottom.push(new Vector2(p.x - nx * half, p.y - ny * half));
  });
  const shape = new Shape([...top, ...bottom.reverse()]);
  const geo = new ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.8,
    bevelSegments: 2,
    curveSegments: 2,
  });
  geo.translate(0, 0, -width / 2);
  geo.rotateY(-Math.PI / 2);
  return smooth(geo);
}

/** The lightning bolt sticker outline (in the plane, ~1 unit tall). */
function boltShape() {
  const s = new Shape();
  const p: V2[] = [[0.18, 0.5], [-0.22, 0.02], [0.02, 0.02], [-0.16, -0.5], [0.26, 0.1], [0.02, 0.1], [0.18, 0.5]];
  s.moveTo(...p[0]);
  for (const q of p.slice(1)) s.lineTo(...q);
  return s;
}

let shared: ReturnType<typeof makeShared> | undefined;
function makeShared() {
  // Seat shell: from the top of the back rest, down into the seat pan, forward and up into the rounded hood,
  // then curling down into the nose.
  const shell = bandSlab(
    [
      [-0.455, 0.47], [-0.455, 0.36], [-0.43, 0.24], [-0.37, 0.145], [-0.27, 0.115], [0.0, 0.11], [0.2, 0.115],
      [0.3, 0.16], [0.38, 0.235], [0.46, 0.275], [0.53, 0.265], [0.575, 0.21], [0.585, 0.16],
    ],
    0.016,
    0.4,
    0.014,
  );
  // Moulded side walls: low along the seat, rising into the back rest at the rear and the hood at the front.
  const side = profileSlab(
    [
      [-0.43, 0.085], [-0.2, 0.08], [0.1, 0.08], [0.4, 0.085], [0.55, 0.11], [0.6, 0.17], [0.565, 0.255],
      [0.47, 0.3], [0.36, 0.27], [0.25, 0.225], [0.1, 0.215], [-0.15, 0.215], [-0.3, 0.24], [-0.4, 0.34],
      [-0.445, 0.48], [-0.475, 0.5], [-0.5, 0.44], [-0.495, 0.25], [-0.475, 0.13],
    ],
    0.026,
    0.012,
    4,
  );
  // Short black keels under the seat and the steerable front ski, each with an upturned tip.
  const keel = profileSlab(
    [[-0.43, 0.035], [-0.4, 0.0], [-0.1, 0.0], [0.08, 0.005], [0.17, 0.045], [0.2, 0.1], [0.12, 0.1], [-0.2, 0.1], [-0.42, 0.09]],
    0.022,
    0.009,
    3,
  );
  const ski = profileSlab(
    [[-0.13, 0.03], [-0.1, 0.0], [0.06, 0.0], [0.14, 0.03], [0.17, 0.085], [0.14, 0.09], [0.08, 0.05], [-0.13, 0.055]],
    0.075,
    0.012,
    3,
  );
  // Rim of the steering wheel (lying in the xz plane), hub and spoke.
  const rim = new TorusGeometry(0.105, 0.016, 8, 28).rotateX(Math.PI / 2);
  const cylinder = new CylinderGeometry(1, 1, 1, 10);
  const sphere = new SphereGeometry(1, 12, 8);
  const lowSphere = new SphereGeometry(1, 8, 6);
  const puff = new SphereGeometry(1, 6, 4);
  const eyelet = new TorusGeometry(0.018, 0.005, 6, 14);
  // The pull rope: out of the nose eyelet, sagging to the snow, ending at the toggle.
  const rope = new TubeGeometry(
    new CatmullRomCurve3(
      [[0, 0.165, 0.605], [0, 0.11, 0.655], [0.005, 0.04, 0.705], [0.025, 0.011, 0.77], [0.055, 0.011, 0.83], [0.07, 0.014, 0.865]].map(
        ([x, y, z]) => new Vector3(x, y, z),
      ),
    ),
    24,
    0.0065,
    6,
  );
  // Bolt sticker for the hood, extruded a hair so it sits proud.
  const bolt = new ExtrudeGeometry(boltShape(), { depth: 0.002, bevelEnabled: false });
  // Pine air freshener (flat, double sided).
  const tree = new Shape();
  tree.moveTo(0, 0);
  for (const [x, y] of [[0.012, -0.01], [0.006, -0.01], [0.018, -0.024], [0.009, -0.024], [0.024, -0.042], [0.004, -0.042], [0.004, -0.05], [-0.004, -0.05], [-0.004, -0.042], [-0.024, -0.042], [-0.009, -0.024], [-0.018, -0.024], [-0.006, -0.01], [-0.012, -0.01]] as V2[])
    tree.lineTo(x, y);
  tree.closePath();
  const freshener = new ExtrudeGeometry(tree, { depth: 0.0015, bevelEnabled: false }).scale(1.5, 1.5, 1);
  const decal = new PlaneGeometry(0.44, 0.11);
  return { shell, side, keel, ski, rim, cylinder, sphere, lowSphere, puff, eyelet, rope, bolt, freshener, decal };
}

// ---------------------------------------------------------------- materials (one set per theme)

function stickerTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d')!;
  // Lightning bolt
  g.fillStyle = '#ffffff';
  g.beginPath();
  for (const [x, y] of [[92, 6], [22, 70], [62, 70], [34, 124], [118, 52], [76, 52], [112, 6]]) g.lineTo(x, y);
  g.closePath();
  g.fill();
  // „BLESK“, fat italic with a speed stripe
  g.font = 'italic 900 92px "DejaVu Sans", Arial, sans-serif';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineWidth = 6;
  g.strokeStyle = '#ffffff';
  g.fillText('BLESK', 132, 62);
  g.fillRect(132, 110, 360, 7);
  g.fillRect(380, 98, 112, 5);
  // Scuffs: knock bits of the white off and scratch the surface.
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 70; i++) {
    const x = 20 + ((i * 197) % 480), y = 10 + ((i * 89) % 110);
    g.globalAlpha = 0.25 + ((i * 37) % 50) / 100;
    g.beginPath();
    g.ellipse(x, y, 2 + (i % 5), 1 + (i % 3), (i * 0.7) % 3, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 0.5;
  g.lineWidth = 1.5;
  for (let i = 0; i < 14; i++) {
    const x = 30 + ((i * 131) % 440), y = 20 + ((i * 53) % 90);
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 40 + (i % 4) * 15, y + (i % 2 ? 5 : -4));
    g.stroke();
  }
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

const materialSets = new Map<string, ReturnType<typeof makeMaterials>>();
function makeMaterials(cartoon: boolean) {
  const std = (color: number, roughness: number, extra: Partial<ConstructorParameters<typeof MeshStandardMaterial>[0]> = {}) =>
    new MeshStandardMaterial({ color, roughness, metalness: 0, ...extra });
  return {
    red: std(cartoon ? 0xff2630 : 0xc8101c, 0.32),
    black: std(cartoon ? 0x2b2f4a : 0x18181c, 0.55),
    grey: std(cartoon ? 0x9aa6d6 : 0x8a8d94, 0.4, { metalness: 0.5 }),
    white: std(0xffffff, 0.45),
    rope: std(cartoon ? 0xffd400 : 0xe9b90e, 0.85),
    wood: std(cartoon ? 0xd08a3a : 0x9c6a38, 0.75),
    brown: std(cartoon ? 0xb5703a : 0x7a4b2a, 0.7),
    noseRed: std(0xff1a1a, 0.3, { emissive: 0x550000 }),
    antler: std(cartoon ? 0xffe0a0 : 0xd9c29a, 0.7),
    pine: std(cartoon ? 0x22d36a : 0x1f8a46, 0.7, { side: DoubleSide }),
    snow: std(0xf6f9ff, 0.9),
    sticker: new MeshStandardMaterial({ map: stickerTexture(), transparent: true, roughness: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
  };
}

// ---------------------------------------------------------------- build

function build(theme: SledTheme = {}): SledRig {
  const geo = (shared ??= makeShared());
  const key = theme.cartoon ? 'cartoon' : 'normal';
  let m = materialSets.get(key);
  if (!m) materialSets.set(key, (m = makeMaterials(!!theme.cartoon)));

  const root = new Group();
  root.name = 'Lopár Blesk';
  const add = (parent: Group, g: BufferGeometry, mat: MeshStandardMaterial, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => {
    const mesh = new Mesh(g, mat);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const rod = (parent: Group, mat: MeshStandardMaterial, a: Vector3, b: Vector3, r: number) => {
    const mesh = add(parent, geo.cylinder, mat, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, r, a.distanceTo(b), r);
    mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), b.clone().sub(a).normalize());
    return mesh;
  };

  // Hull
  add(root, geo.shell, m.red, 0, 0.0, 0);
  for (const s of [-1, 1]) {
    add(root, geo.side, m.red, s * 0.213, 0, 0);
    add(root, geo.keel, m.black, s * 0.15, 0, -0.02);
    // „BLESK“ sticker on the outside of each side wall (reads front to back from either side).
    const d = add(root, geo.decal, m.sticker, s * 0.2405, 0.15, 0.06);
    d.rotation.y = s * Math.PI / 2;
    d.castShadow = false;
    // Brake paddle: pivot on the side wall, handle up by the rider's hips, a toothed paddle down to the snow.
    const pivot = new Vector3(s * 0.248, 0.17, -0.2);
    add(root, geo.cylinder, m.grey, pivot.x + s * 0.008, pivot.y, pivot.z, 0.016, 0.018, 0.016).rotation.z = Math.PI / 2;
    rod(root, m.black, pivot.clone().setX(s * 0.262), new Vector3(s * 0.268, 0.33, -0.26), 0.011);
    add(root, geo.lowSphere, m.black, s * 0.268, 0.335, -0.262, 0.019, 0.026, 0.019);
    rod(root, m.black, pivot.clone().setX(s * 0.262), new Vector3(s * 0.262, 0.035, -0.15), 0.009);
    add(root, geo.cylinder, m.black, s * 0.262, 0.03, -0.155, 0.014, 0.028, 0.03);
  }
  // White bolt on the hood.
  const hoodBolt = add(root, geo.bolt, m.white, 0.0, 0.297, 0.475, 0.085, 0.085, 1);
  hoodBolt.rotation.set(-Math.PI / 2 + 0.12, 0, -0.35);
  hoodBolt.castShadow = false;

  // Front ski on a short strut through the hood: turns with the wheel.
  const frontSki = new Group();
  frontSki.position.set(0, 0, 0.4);
  root.add(frontSki);
  add(frontSki, geo.ski, m.black);
  rod(frontSki, m.grey, new Vector3(0, 0.04, 0), new Vector3(0, 0.245, 0), 0.013);
  add(frontSki, geo.cylinder, m.black, 0, 0.065, 0, 0.026, 0.03, 0.026);

  // Steering column and wheel: the column leans back towards the rider; `wheel` turns about it.
  const column = new Group();
  column.position.set(0, 0.425, 0.255);
  column.rotation.x = -0.72;
  root.add(column);
  add(column, geo.cylinder, m.grey, 0, -0.115, 0, 0.014, 0.23, 0.014);
  add(column, geo.cylinder, m.black, 0, -0.225, 0, 0.03, 0.03, 0.03); // boot where it enters the hood
  const wheel = new Group();
  column.add(wheel);
  add(wheel, geo.rim, m.black);
  add(wheel, geo.cylinder, m.black, 0, 0.0, 0, 0.032, 0.03, 0.032);
  add(wheel, geo.cylinder, m.red, 0, 0.017, 0, 0.022, 0.006, 0.022); // red horn cap
  for (const a of [0, (2 * Math.PI) / 3, (4 * Math.PI) / 3]) {
    const spoke = add(wheel, geo.cylinder, m.black, Math.sin(a) * 0.065, -0.004, Math.cos(a) * 0.065, 0.009, 0.08, 0.009);
    spoke.rotation.set(Math.PI / 2, a, 0, 'YXZ');
  }

  // Air freshener „Vianočný les“ dangling from a string under the wheel.
  const freshener = new Group();
  freshener.position.set(0, 0.385, 0.29);
  root.add(freshener);
  rod(freshener, m.white, new Vector3(0, 0, 0), new Vector3(0, -0.035, 0), 0.0012);
  const tree = add(freshener, geo.freshener, m.pine, 0, -0.035, 0, 1.1, 1.1, 1);
  tree.rotation.y = 0.4;

  // Reindeer bobblehead on the hood: body fixed, the head bobs on a spring.
  const deer = new Group();
  deer.position.set(-0.11, 0.282, 0.44);
  deer.rotation.set(-0.25, 0.25, 0);
  root.add(deer);
  add(deer, geo.cylinder, m.black, 0, 0.004, 0, 0.022, 0.008, 0.022); // suction-cup base
  add(deer, geo.sphere, m.brown, 0, 0.03, 0, 0.022, 0.028, 0.026);
  add(deer, geo.lowSphere, m.white, 0, 0.032, 0.018, 0.013, 0.017, 0.01);
  const spring = rod(deer, m.grey, new Vector3(0, 0.05, 0), new Vector3(0, 0.068, 0), 0.004);
  spring.castShadow = false;
  const head = new Group();
  head.position.set(0, 0.066, 0);
  deer.add(head);
  add(head, geo.sphere, m.brown, 0, 0.026, 0, 0.026, 0.026, 0.026);
  add(head, geo.lowSphere, m.brown, 0, 0.018, 0.026, 0.016, 0.014, 0.02); // muzzle
  add(head, geo.lowSphere, m.noseRed, 0, 0.022, 0.046, 0.009, 0.009, 0.009); // Rudolf
  for (const s of [-1, 1]) {
    add(head, geo.lowSphere, m.white, s * 0.011, 0.036, 0.021, 0.007, 0.008, 0.005);
    add(head, geo.lowSphere, m.black, s * 0.011, 0.036, 0.025, 0.0035, 0.004, 0.002);
    const ear = add(head, geo.lowSphere, m.brown, s * 0.027, 0.036, -0.002, 0.013, 0.006, 0.007);
    ear.rotation.z = s * 0.5;
    const a = new Vector3(s * 0.012, 0.048, -0.006), b = new Vector3(s * 0.03, 0.078, -0.012);
    rod(head, m.antler, a, b, 0.0035);
    rod(head, m.antler, b, new Vector3(s * 0.033, 0.092, 0.0), 0.003);
    rod(head, m.antler, a.clone().lerp(b, 0.5), new Vector3(s * 0.016, 0.075, 0.006), 0.0028);
  }

  // Pull rope with a wooden toggle; the eyelet at the nose is the hitch.
  const hitch = new Vector3(0, 0.168, 0.598);
  const ring = add(root, geo.eyelet, m.grey, hitch.x, hitch.y, hitch.z);
  ring.rotation.x = Math.PI / 2 - 0.4;
  // Named so the dog team can put them away when it takes over the hitch (../dog-run.ts).
  add(root, geo.rope, m.rope).name = 'pull-rope';
  const toggle = add(root, geo.cylinder, m.wood, 0.074, 0.016, 0.878, 0.013, 0.085, 0.013);
  toggle.name = 'pull-toggle';
  toggle.rotation.set(0, 0.35, Math.PI / 2);

  // Winter: a dusting of snow in the seat, on the hood and the keels.
  if (theme.winter) {
    for (const [x, y, z, w, h, d] of [
      [-0.08, 0.125, -0.25, 0.11, 0.014, 0.09], [0.1, 0.123, -0.05, 0.07, 0.01, 0.06], [-0.12, 0.125, 0.12, 0.05, 0.009, 0.05],
      [0.13, 0.15, -0.36, 0.06, 0.02, 0.05], [0.07, 0.29, 0.45, 0.07, 0.012, 0.045], [-0.03, 0.286, 0.5, 0.05, 0.01, 0.035],
      [0.212, 0.228, -0.05, 0.018, 0.008, 0.12], [-0.212, 0.228, 0.08, 0.018, 0.008, 0.09], [0.0, 0.47, -0.455, 0.14, 0.014, 0.03],
    ] as [number, number, number, number, number, number][])
      add(root, geo.lowSphere, m.snow, x, y, z, w, h, d).castShadow = false;
  }

  // Special „Piruetka“: a ring of snow puffs thrown out while the bob spins (the game spins the whole sled).
  const spray = new Group();
  spray.visible = false;
  root.add(spray);
  const puffs: Mesh[] = [];
  for (let k = 0; k < 16; k++) {
    const p = add(spray, geo.puff, m.snow, 0, 0, 0, 1, 1, 1);
    p.castShadow = false;
    puffs.push(p);
  }

  const animate = (t: number, speed: number, special: number) => {
    const shake = Math.min(1, Math.abs(speed) / 12);
    const crazy = special > 0 ? 1 : 0;
    const amp = 0.08 + shake * 0.35 + crazy * 0.5;
    head.rotation.z = Math.sin(t * (9 + crazy * 8)) * amp;
    head.rotation.x = Math.sin(t * 7.3 + 1) * amp * 0.6 - shake * 0.15;
    freshener.rotation.x = -0.25 * shake + Math.sin(t * 4.1) * 0.12 * (0.3 + shake);
    freshener.rotation.z = Math.sin(t * 3.3) * 0.2 * (0.3 + shake) + crazy * Math.sin(t * 20) * 0.4;
    spray.visible = special > 0;
    if (special > 0) {
      spray.rotation.y = -t * 14;
      const grow = Math.sin(Math.min(1, special) * Math.PI); // swells and fades over the trick
      puffs.forEach((p, k) => {
        const a = (k / puffs.length) * Math.PI * 2;
        const r = 0.5 + 0.3 * grow + 0.05 * Math.sin(t * 30 + k);
        p.position.set(Math.sin(a) * r, 0.03 + 0.1 * grow * ((k % 3) / 2), Math.cos(a) * r);
        const s = (0.02 + 0.045 * grow) * (0.7 + 0.3 * ((k * 7) % 3));
        p.scale.set(s, s * 0.8, s);
      });
    }
  };
  animate(0, 0, 0);

  return {
    root,
    seat: new Vector3(0, 0.14, -0.22),
    grip: new Vector3(0, 0.425, 0.255),
    gripSpread: 0.2,
    hitch,
    steering: [
      { node: wheel, factor: 1.8 },
      { node: frontSki, factor: 0.45 },
    ],
    animate,
  };
}

export const design: SledDesign = {
  id: 'lopar',
  name: 'Lopár Blesk',
  tagline: 'Lacný plast z tržnice, rýchlosť z rozprávky. Brzdy symbolické.',
  stats: { speed: 4, acceleration: 5, steering: 5, weight: 1 },
  special: {
    name: 'Piruetka',
    description:
      'Lopár sa na mieste otočí o 360°, vyhne sa všetkému a ostatných zasype snehom. Trochu pri tom spomalíš – a sobík na kapote sa zblázni.',
  },
  length: 1.1,
  width: 0.55,
  build,
};
