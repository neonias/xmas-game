// „Sánkostroj 3000“: a classic Slovak beech sled (curled Davos runners) that a village inventor "improved" in his
// garage – chrome tips, a spoiler sawn off an ironing board, a fire extinguisher booster held on by duct tape,
// a bicycle bell and headlamp on the steering bar, a speedometer on a stick and the racing number 3000.
import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three';
import type { SledDesign, SledRig, SledTheme } from './types';

// ---------------------------------------------------------------- shared geometry
const unitBox = new BoxGeometry();
const unitSphere = new SphereGeometry(1, 12, 8);
const unitCylinder = new CylinderGeometry(1, 1, 1, 10);
const unitCone = new ConeGeometry(1, 1, 14, 1, true);
const unitTorus = new TorusGeometry(1, 0.18, 5, 16);
const smoothCylinder = new CylinderGeometry(1, 1, 1, 18);

// Runner profile in (z, y): the rear lifts a touch, the front sweeps up and curls back towards the seat.
const RUNNER: [number, number][] = [
  [-0.7, 0.075],
  [-0.64, 0.03],
  [-0.5, 0.018],
  [-0.1, 0.016],
  [0.3, 0.018],
  [0.48, 0.04],
  [0.6, 0.1],
  [0.68, 0.2],
  [0.68, 0.3],
  [0.6, 0.36],
  [0.5, 0.34],
];
const RUNNER_X = 0.215;
const SEAT_Y = 0.255; // top of the slats
const SEAT_FRONT = 0.42;
const SEAT_BACK = -0.6;

let runnerGeometry: BufferGeometry | null = null;
let steelGeometry: BufferGeometry | null = null;
let curlGeometry: BufferGeometry | null = null;
let ironingGeometry: BufferGeometry | null = null;
let finGeometry: BufferGeometry | null = null;
const tinselGeometries = new Map<number, BufferGeometry>();

/** The bent beech runner: a band following RUNNER, extruded across x (35 mm thick). */
function runner() {
  if (runnerGeometry) return runnerGeometry;
  const curve = new CatmullRomCurve3(RUNNER.map(([z, y]) => new Vector3(z, y, 0)), false, 'centripetal');
  const pts = curve.getSpacedPoints(34);
  const outer: Vector2[] = [];
  const inner: Vector2[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const tx = b.x - a.x, ty = b.y - a.y;
    const l = Math.hypot(tx, ty) || 1;
    // Left normal of the curve's direction points "up/inside" of the curl.
    const nx = -ty / l, ny = tx / l;
    // The band is thinner where it curls (bent wood) and thicker under the seat.
    const h = i > pts.length * 0.72 ? 0.034 : 0.048;
    outer.push(new Vector2(pts[i].x, pts[i].y));
    inner.push(new Vector2(pts[i].x + nx * h, pts[i].y + ny * h));
  }
  const shape = new Shape([...outer, ...inner.reverse()]);
  runnerGeometry = new ExtrudeGeometry(shape, {
    depth: 0.034,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 1,
    curveSegments: 4,
  });
  runnerGeometry.translate(0, 0, -0.017);
  return runnerGeometry;
}

/** The polished steel strip under the runner, which runs on past the wood into a little curl. */
function steel() {
  if (steelGeometry) return steelGeometry;
  const pts = RUNNER.map(([z, y]) => new Vector3(0, y - 0.006, z));
  // Into the curl: a small inward spiral past the end of the wood.
  const end = RUNNER[RUNNER.length - 1];
  pts.push(new Vector3(0, end[1] - 0.04, end[0] - 0.02), new Vector3(0, end[1] - 0.07, end[0] + 0.03));
  const curve = new CatmullRomCurve3(pts, false, 'centripetal');
  steelGeometry = new TubeGeometry(curve, 56, 0.0075, 5, false);
  return steelGeometry;
}

/** The chrome tip cap: a bulb sat on the top of the curl. */
function curlCap() {
  if (curlGeometry) return curlGeometry;
  curlGeometry = new SphereGeometry(0.03, 12, 8);
  return curlGeometry;
}

/** A sawn-off ironing board: pointed nose on the left, a straight saw cut on the right. Lies in x/z. */
function ironingBoard() {
  if (ironingGeometry) return ironingGeometry;
  const s = new Shape();
  const half = 0.085;
  s.moveTo(0.27, -half);
  s.lineTo(-0.12, -half);
  s.bezierCurveTo(-0.24, -half, -0.31, -0.03, -0.33, 0);
  s.bezierCurveTo(-0.31, 0.03, -0.24, half, -0.12, half);
  s.lineTo(0.27, half);
  s.lineTo(0.27, -half);
  ironingGeometry = new ExtrudeGeometry(s, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.006,
    bevelSegments: 2,
    curveSegments: 10,
  });
  // Shape x → world x, shape y → world z; extrusion goes up.
  ironingGeometry.rotateX(Math.PI / 2);
  ironingGeometry.translate(0, 0.018, 0);
  // UVs in metres → scale to the cover texture.
  const uv = ironingGeometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) + 0.33) / 0.6, (uv.getY(i) + half) / (2 * half));
  return ironingGeometry;
}

/** A tin fin for the booster, in the y/z plane, root along z. */
function fin() {
  if (finGeometry) return finGeometry;
  const s = new Shape();
  s.moveTo(0, 0);
  s.lineTo(0.11, 0);
  s.lineTo(0.15, 0.075);
  s.lineTo(0.09, 0.075);
  s.lineTo(0, 0);
  finGeometry = new ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: false });
  finGeometry.translate(0, 0, -0.003);
  finGeometry.rotateY(-Math.PI / 2); // shape x → world z (towards the back once mirrored below)
  return finGeometry;
}

/** A tinsel garland draped in scallops along one side (x fixed), hanging from the seat rail. */
function tinsel(x: number) {
  const key = Math.sign(x);
  const existing = tinselGeometries.get(key);
  if (existing) return existing;
  const pts: Vector3[] = [];
  const hooks = [0.38, 0.12, -0.14, -0.4, -0.58];
  for (let i = 0; i < hooks.length; i++) {
    pts.push(new Vector3(x, SEAT_Y - 0.012, hooks[i]));
    if (i < hooks.length - 1) pts.push(new Vector3(x * 1.04, SEAT_Y - 0.045, (hooks[i] + hooks[i + 1]) / 2));
  }
  const g = new TubeGeometry(new CatmullRomCurve3(pts), 44, 0.014, 5, false);
  tinselGeometries.set(key, g);
  return g;
}

// ---------------------------------------------------------------- materials (cached per theme)
type Palette = ReturnType<typeof makePalette>;
const palettes = new Map<string, Palette>();

function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** The side board livery: red with cream stripes, a cream roundel with „3000“ and the name. `frontLeft`: the front
 *  of the sled is at the canvas' left edge (right side of the sled) – layout mirrors, the lettering does not. */
function liveryTexture(red: string, cream: string, frontLeft: boolean) {
  return canvasTexture(512, 96, (c) => {
    const X = (x: number) => (frontLeft ? x : 512 - x);
    c.fillStyle = red;
    c.fillRect(0, 0, 512, 96);
    // Cream speed stripe, slanted at the front, and a thin pin-stripe under it.
    c.fillStyle = cream;
    c.beginPath();
    c.moveTo(X(14), 62);
    c.lineTo(X(512), 62);
    c.lineTo(X(512), 74);
    c.lineTo(X(2), 74);
    c.closePath();
    c.fill();
    c.fillRect(0, 80, 512, 4);
    // Speed lines trailing behind the roundel.
    for (let k = 0; k < 3; k++) {
      const x0 = X(250 + k * 22), x1 = X(250 + k * 22 + 80 - k * 18);
      c.fillRect(Math.min(x0, x1), 16 + k * 14, Math.abs(x1 - x0), 6);
    }
    // Roundel with the number.
    c.beginPath();
    c.ellipse(X(150), 38, 92, 32, 0, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#1c1c1c';
    c.lineWidth = 4;
    c.stroke();
    c.fillStyle = '#1c1c1c';
    c.font = 'italic bold 52px "DejaVu Sans", Arial, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('3000', X(150), 41);
    // Hand-painted name at the back end.
    c.fillStyle = cream;
    c.font = 'bold italic 20px "DejaVu Sans", Arial, sans-serif';
    c.fillText('SÁNKOSTROJ', X(430), 36);
  });
}

/** Ironing-board cover: cream with small blue flowers and a scorched iron mark. */
function coverTexture() {
  return canvasTexture(256, 96, (c) => {
    c.fillStyle = '#e9e4d4';
    c.fillRect(0, 0, 256, 96);
    for (let i = 0; i < 46; i++) {
      const x = (i * 53) % 256, y = (i * 29 + (i % 3) * 11) % 96;
      c.fillStyle = i % 4 === 0 ? '#c8484a' : '#5578b8';
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * Math.PI * 2;
        c.beginPath();
        c.arc(x + Math.cos(a) * 3, y + Math.sin(a) * 3, 2.2, 0, Math.PI * 2);
        c.fill();
      }
      c.fillStyle = '#f3d36b';
      c.beginPath();
      c.arc(x, y, 1.6, 0, Math.PI * 2);
      c.fill();
    }
    // A brown scorch mark in the shape of an iron (somebody forgot it on).
    c.fillStyle = 'rgba(120,70,20,0.45)';
    c.beginPath();
    c.moveTo(150, 30);
    c.lineTo(200, 30);
    c.quadraticCurveTo(222, 48, 200, 66);
    c.lineTo(150, 66);
    c.closePath();
    c.fill();
  });
}

/** The speedometer face: cream dial, km/h ticks to 3000 with a red zone. */
function dialTexture() {
  return canvasTexture(128, 128, (c) => {
    c.fillStyle = '#f4ecd6';
    c.beginPath();
    c.arc(64, 64, 62, 0, Math.PI * 2);
    c.fill();
    c.lineWidth = 7;
    c.strokeStyle = '#d43a2a';
    c.beginPath();
    c.arc(64, 64, 50, -0.25 * Math.PI, 0.25 * Math.PI);
    c.stroke();
    c.strokeStyle = '#222';
    c.lineWidth = 3;
    for (let k = 0; k <= 10; k++) {
      const a = Math.PI * (0.75 + k * 0.15);
      c.beginPath();
      c.moveTo(64 + Math.cos(a) * 44, 64 + Math.sin(a) * 44);
      c.lineTo(64 + Math.cos(a) * 56, 64 + Math.sin(a) * 56);
      c.stroke();
    }
    c.fillStyle = '#222';
    c.font = 'bold 15px "DejaVu Sans", Arial, sans-serif';
    c.textAlign = 'center';
    c.fillText('km/h', 64, 92);
    c.font = 'bold 12px "DejaVu Sans", Arial, sans-serif';
    c.fillText('3000', 98, 108);
    c.fillText('0', 26, 108);
  });
}

function makePalette(theme: SledTheme) {
  const toon = !!theme.cartoon;
  const std = (color: number, roughness = 0.6, metalness = 0, emissive = 0) =>
    new MeshStandardMaterial({ color, roughness, metalness, emissive });
  const red = toon ? '#ff3b30' : '#b8261f';
  const cream = toon ? '#fff4c2' : '#eadfbf';
  return {
    beech: std(toon ? 0xf0a34e : 0xc4874a, 0.38),
    beechDark: std(toon ? 0xd57f2c : 0x9c6233, 0.42),
    slat: [std(toon ? 0xf6b45e : 0xcf9558, 0.34), std(toon ? 0xeea252 : 0xbd8148, 0.36)],
    red: std(toon ? 0xff3b30 : 0xb8261f, 0.35, 0.1),
    cream: std(toon ? 0xfff4c2 : 0xeadfbf, 0.5),
    chrome: std(0xf2f5f7, 0.2, 0.45, 0x30353a),
    steel: std(0xc3c9cd, 0.3, 0.5),
    black: std(0x1b1b1d, 0.55),
    rubber: std(toon ? 0x2b2b2b : 0x1e1e1e, 0.9),
    tape: std(0x9aa0a4, 0.55, 0.3),
    extinguisher: std(toon ? 0xff2a1f : 0xc0221a, 0.3, 0.2),
    tin: std(toon ? 0x7fd0ff : 0x8a9aa6, 0.35, 0.6),
    brass: std(0xd4a640, 0.3, 0.7),
    rope: std(0xcbb68a, 0.95),
    snow: std(0xf6f9ff, 0.85),
    gold: std(toon ? 0xffd23a : 0xe2b33c, 0.25, 0.8, toon ? 0x553f00 : 0x332200),
    tinselRed: std(toon ? 0xff4a6a : 0xc8203a, 0.25, 0.7, 0x330008),
    leftLivery: new MeshStandardMaterial({ map: liveryTexture(red, cream, false), roughness: 0.35 }),
    rightLivery: new MeshStandardMaterial({ map: liveryTexture(red, cream, true), roughness: 0.35 }),
    cover: new MeshStandardMaterial({ map: coverTexture(), roughness: 0.9 }),
    dial: new MeshBasicMaterial({ map: dialTexture() }),
    glass: new MeshBasicMaterial({ color: 0xfff3c4, toneMapped: false }),
  };
}
function palette(theme: SledTheme) {
  const key = `${theme.winter ? 'w' : ''}${theme.cartoon ? 'c' : ''}`;
  let p = palettes.get(key);
  if (!p) palettes.set(key, (p = makePalette(theme)));
  return p;
}

// ---------------------------------------------------------------- small builders
function put(parent: Object3D, geometry: BufferGeometry, material: Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) {
  const m = new Mesh(geometry, material);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  parent.add(m);
  return m;
}
const block = (p: Object3D, m: Material, x: number, y: number, z: number, w: number, h: number, d: number) =>
  put(p, unitBox, m, x, y, z, w, h, d);
const ball = (p: Object3D, m: Material, x: number, y: number, z: number, rx: number, ry = rx, rz = rx) =>
  put(p, unitSphere, m, x, y, z, rx, ry, rz);
const up = new Vector3(0, 1, 0);
function stick(p: Object3D, m: Material, a: Vector3, b: Vector3, r: number, geometry: BufferGeometry = unitCylinder) {
  const d = b.clone().sub(a);
  const mesh = put(p, geometry, m, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, r, d.length(), r);
  mesh.quaternion.setFromUnitVectors(up, d.normalize());
  return mesh;
}
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

// ---------------------------------------------------------------- the sled
function build(theme: SledTheme = {}): SledRig {
  const P = palette(theme);
  const root = new Group();
  root.name = 'Sánkostroj 3000';

  // Runners, their steel strips and chrome-capped curls.
  for (const side of [-1, 1]) {
    const wood = put(root, runner(), P.beech, side * RUNNER_X, 0.006, 0);
    wood.rotation.y = -Math.PI / 2;
    put(root, steel(), P.steel, side * RUNNER_X, 0.006, 0);
    // Chrome cap riding the top of the curl, with a red pin-stripe ring.
    const cap = put(root, curlCap(), P.chrome, side * RUNNER_X, 0.355, 0.66, 0.85, 0.85, 1.25);
    cap.rotation.x = -0.5;
    const ring = put(root, unitTorus, P.red, side * RUNNER_X, 0.355, 0.66, 0.026, 0.026, 0.026);
    ring.rotation.y = Math.PI / 2;
    // Legs (struts) from the runner up to the seat rail, splayed a little outwards at the bottom.
    for (const z of [-0.42, 0.2]) {
      stick(root, P.beechDark, v(side * RUNNER_X, 0.05, z - 0.03), v(side * (RUNNER_X - 0.01), SEAT_Y - 0.03, z + 0.03), 0.017);
      // Iron corner bracket.
      block(root, P.black, side * (RUNNER_X + 0.019), 0.06, z - 0.03, 0.004, 0.05, 0.05);
    }
  }
  // Seat frame: two side rails and cross bars underneath.
  for (const side of [-1, 1]) {
    block(root, P.beechDark, side * (RUNNER_X - 0.005), SEAT_Y - 0.038, (SEAT_FRONT + SEAT_BACK) / 2, 0.036, 0.046, SEAT_FRONT - SEAT_BACK);
  }
  for (const z of [-0.42, 0.2]) block(root, P.beechDark, 0, SEAT_Y - 0.05, z, RUNNER_X * 2, 0.03, 0.04);
  // Front cross bar between the curls (holds headlamp post and the towing ring).
  stick(root, P.beechDark, v(-RUNNER_X, 0.24, 0.66), v(RUNNER_X, 0.24, 0.66), 0.018);
  // Low steel cross ties between the runners.
  stick(root, P.steel, v(-RUNNER_X, 0.075, -0.55), v(RUNNER_X, 0.075, -0.55), 0.009);
  stick(root, P.steel, v(-RUNNER_X, 0.075, 0.05), v(RUNNER_X, 0.075, 0.05), 0.009);

  // Slats: five varnished beech boards along the sled, ends rounded with a slight overhang.
  const slats = 5;
  const slatW = 0.068;
  for (let i = 0; i < slats; i++) {
    const x = (i - (slats - 1) / 2) * (slatW + 0.014);
    block(root, P.slat[i % 2], x, SEAT_Y - 0.009, (SEAT_FRONT + SEAT_BACK) / 2, slatW, 0.018, SEAT_FRONT - SEAT_BACK + 0.04);
  }
  // Screw heads on the slats.
  for (let i = 0; i < slats; i++) {
    const x = (i - (slats - 1) / 2) * (slatW + 0.014);
    for (const z of [-0.42, 0.2]) put(root, unitCylinder, P.steel, x, SEAT_Y + 0.001, z, 0.006, 0.003, 0.006);
  }

  // Side boards with the livery and the number 3000.
  const boardLen = 0.86;
  for (const side of [-1, 1]) {
    block(root, P.red, side * (RUNNER_X + 0.026), SEAT_Y - 0.065, -0.1, 0.012, 0.1, boardLen);
    const face = new Mesh(unitBox, side > 0 ? P.rightLivery : P.leftLivery);
    // A thin box laid on the board's outer face carries the livery.
    face.scale.set(0.002, 0.1, boardLen);
    face.position.set(side * (RUNNER_X + 0.033), SEAT_Y - 0.065, -0.1);
    root.add(face);
    // Chrome trim on the board top edge.
    put(root, smoothCylinder, P.chrome, side * (RUNNER_X + 0.026), SEAT_Y - 0.014, -0.1, 0.007, boardLen, 0.007).rotation.x = Math.PI / 2;
    // Garland.
    put(root, tinsel(side * (RUNNER_X + 0.04)), side > 0 ? P.gold : P.tinselRed, 0, 0, 0);
  }

  // ---- the rear spoiler: a sawn-off ironing board on crossed chrome legs.
  const spoiler = new Group();
  spoiler.position.set(0, 0.5, -0.6);
  spoiler.rotation.x = 0.16; // nose down at the back = downforce, obviously
  put(spoiler, ironingBoard(), P.cover, 0, 0, 0);
  block(spoiler, P.red, 0.27, 0.018, 0, 0.012, 0.03, 0.17); // painted saw cut
  root.add(spoiler);
  for (const side of [-1, 1]) {
    // Ironing-board legs: an X on each side.
    stick(root, P.chrome, v(side * 0.17, SEAT_Y, -0.48), v(side * 0.15, 0.5, -0.64), 0.008);
    stick(root, P.chrome, v(side * 0.17, SEAT_Y, -0.66), v(side * 0.15, 0.5, -0.52), 0.008);
    ball(root, P.black, side * 0.16, 0.38, -0.57, 0.012);
    put(root, unitCylinder, P.rubber, side * 0.17, SEAT_Y + 0.008, -0.48, 0.014, 0.016, 0.014);
    put(root, unitCylinder, P.rubber, side * 0.17, SEAT_Y + 0.008, -0.66, 0.014, 0.016, 0.014);
  }

  // ---- the booster: a fire extinguisher with tin fins, duct-taped under the back of the seat.
  const booster = new Group();
  booster.position.set(0, 0.125, -0.42);
  root.add(booster);
  const tubeLen = 0.46;
  const body = put(booster, smoothCylinder, P.extinguisher, 0, 0, 0, 0.062, tubeLen, 0.062);
  body.rotation.x = Math.PI / 2;
  ball(booster, P.extinguisher, 0, 0, tubeLen / 2, 0.062, 0.062, 0.05); // domed front
  ball(booster, P.black, 0, 0, tubeLen / 2 + 0.045, 0.016); // valve
  stick(booster, P.black, v(0, 0.01, tubeLen / 2 + 0.05), v(0, 0.06, tubeLen / 2 + 0.03), 0.006);
  // Pressure gauge on top of the dome, needle in the red.
  const gauge = put(booster, unitCylinder, P.chrome, 0, 0.055, tubeLen / 2 - 0.02, 0.02, 0.01, 0.02);
  gauge.rotation.x = -0.4;
  // White label band.
  const label = put(booster, smoothCylinder, P.cream, 0, 0, 0.05, 0.0635, 0.1, 0.0635);
  label.rotation.x = Math.PI / 2;
  // Duct tape: three crude bands and straps up to the seat.
  for (const z of [-0.12, 0.13]) {
    const band = put(booster, smoothCylinder, P.tape, 0, 0, z, 0.066, 0.04, 0.066);
    band.rotation.x = Math.PI / 2;
    band.rotation.z = (z * 7) % 0.2;
    for (const side of [-1, 1]) block(booster, P.tape, side * 0.07, 0.065, z, 0.012, 0.13, 0.04).rotation.z = side * 0.35;
  }
  // Nozzle at the back.
  const nozzle = put(booster, unitCone, P.black, 0, 0, -tubeLen / 2 - 0.04, 0.05, 0.09, 0.05);
  nozzle.rotation.x = Math.PI / 2;
  put(booster, unitTorus, P.steel, 0, 0, -tubeLen / 2 - 0.083, 0.048, 0.048, 0.048);
  // Four tin fins.
  for (let k = 0; k < 4; k++) {
    const holder = new Group();
    holder.rotation.z = Math.PI / 4 + (k * Math.PI) / 2;
    holder.position.z = -tubeLen / 2 + 0.11;
    booster.add(holder);
    put(holder, fin(), P.tin, 0, 0.058, 0, 1, 1, -1);
  }
  // Glow + flame (hidden until the special runs).
  const flame = new Group();
  flame.position.z = -tubeLen / 2 - 0.085;
  booster.add(flame);
  const flameMats: MeshBasicMaterial[] = [];
  const flameCones: Mesh[] = [];
  for (const [r, len, tint, op] of [
    [0.05, 0.5, 0xff4412, 0.55],
    [0.034, 0.36, 0xffa21c, 0.8],
    [0.018, 0.2, 0xcff4ff, 0.95],
  ] as const) {
    const m = new MeshBasicMaterial({ color: tint, opacity: op, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false, side: DoubleSide });
    flameMats.push(m);
    const cone = put(flame, coneGeom, m, 0, 0, -len / 2, r, len, r);
    cone.rotation.x = -Math.PI / 2;
    flameCones.push(cone);
  }
  flame.visible = false;
  // Black smoke puffs (overheating).
  const smokeMat = new MeshBasicMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0.9, depthWrite: false });
  const puffs: Mesh[] = [];
  for (let k = 0; k < 5; k++) {
    const p = ball(booster, smokeMat, 0, 0, 0, 0.05);
    p.visible = false;
    puffs.push(p);
  }

  // ---- front: speedometer on a stick (facing the rider).
  const speedo = new Group();
  speedo.position.set(0.12, SEAT_Y + 0.17, SEAT_FRONT - 0.05);
  speedo.rotation.x = -0.45;
  root.add(speedo);
  stick(root, P.steel, v(0.12, SEAT_Y, SEAT_FRONT - 0.03), v(0.12, SEAT_Y + 0.16, SEAT_FRONT - 0.05), 0.006);
  const housing = put(speedo, smoothCylinder, P.chrome, 0, 0, 0, 0.05, 0.03, 0.05);
  housing.rotation.x = Math.PI / 2;
  const face = put(speedo, smoothCylinder, P.dial, 0, 0, -0.0155, 0.044, 0.002, 0.044);
  face.rotation.x = -Math.PI / 2;
  face.rotation.y = Math.PI;
  const needle = new Group();
  needle.position.z = -0.019;
  speedo.add(needle);
  block(needle, P.red, 0, 0.017, 0, 0.004, 0.036, 0.002);
  ball(speedo, P.black, 0, 0, -0.02, 0.006, 0.006, 0.003);

  // ---- steering bar: a wooden handlebar on a pivot post, with bell, headlamp and rope.
  const steer = new Group();
  steer.position.set(0, 0.36, 0.53);
  root.add(steer);
  // Pivot post down to the front cross bar.
  stick(root, P.steel, v(0, 0.24, 0.62), v(0, 0.36, 0.53), 0.011);
  put(steer, unitCylinder, P.black, 0, 0, 0, 0.018, 0.03, 0.018);
  const barHalf = 0.22;
  const bar = put(steer, smoothCylinder, P.beechDark, 0, 0.02, 0, 0.015, barHalf * 2, 0.015);
  bar.rotation.z = Math.PI / 2;
  for (const side of [-1, 1]) {
    const grip = put(steer, unitCylinder, P.red, side * (barHalf - 0.045), 0.02, 0, 0.02, 0.09, 0.02);
    grip.rotation.z = Math.PI / 2;
    ball(steer, P.chrome, side * barHalf, 0.02, 0, 0.018, 0.018, 0.018);
    // Steering rope from the bar ends down to the curl (old-school backup steering).
    stick(steer, P.rope, v(side * (barHalf - 0.01), 0.02, 0), v(side * (RUNNER_X - 0.01), -0.02, 0.1), 0.005);
  }
  // Bicycle bell on the left.
  const bell = new Group();
  bell.position.set(-0.11, 0.04, 0);
  steer.add(bell);
  ball(bell, P.chrome, 0, 0.022, 0, 0.026, 0.017, 0.026);
  put(bell, unitCylinder, P.black, 0, 0.002, 0, 0.008, 0.02, 0.008);
  block(bell, P.chrome, 0.022, 0.012, 0.012, 0.016, 0.005, 0.008);
  // Round bicycle headlamp in front, on a bracket.
  const lamp = new Group();
  lamp.position.set(0, 0.005, 0.06);
  steer.add(lamp);
  block(steer, P.black, 0, 0.012, 0.03, 0.012, 0.008, 0.05);
  const lampBody = put(lamp, smoothCylinder, P.chrome, 0, 0, 0, 0.042, 0.06, 0.042);
  lampBody.rotation.x = Math.PI / 2;
  ball(lamp, P.chrome, 0, 0, -0.03, 0.042, 0.042, 0.03);
  const lens = put(lamp, smoothCylinder, P.glass, 0, 0, 0.031, 0.035, 0.004, 0.035);
  lens.rotation.x = Math.PI / 2;
  const glintMat = new MeshBasicMaterial({ color: 0xfff6d0, transparent: true, opacity: 0.35, depthWrite: false, blending: AdditiveBlending, toneMapped: false });
  put(lamp, unitSphere, glintMat, 0, 0, 0.045, 0.05, 0.05, 0.02);
  put(lamp, unitTorus, P.red, 0, 0, 0.031, 0.04, 0.04, 0.04);

  // ---- towing ring for the dogs at the front cross bar.
  const towRing = put(root, unitTorus, P.steel, 0, 0.24, 0.71, 0.035, 0.035, 0.035);
  towRing.rotation.x = Math.PI / 2;
  block(root, P.black, 0, 0.24, 0.68, 0.03, 0.03, 0.04);

  // ---- winter: snow on the slats, spoiler and runner curls.
  if (theme.winter) {
    for (const [x, y, z, rx, ry, rz] of [
      [-0.1, SEAT_Y + 0.006, -0.5, 0.09, 0.018, 0.08],
      [0.08, SEAT_Y + 0.006, -0.36, 0.07, 0.015, 0.1],
      [0.12, SEAT_Y + 0.005, 0.32, 0.06, 0.013, 0.06],
      [-0.06, 0.53, -0.6, 0.16, 0.016, 0.06],
      [0.08, 0.53, -0.61, 0.1, 0.014, 0.05],
      [-RUNNER_X, 0.355, 0.6, 0.025, 0.012, 0.05],
      [RUNNER_X, 0.355, 0.6, 0.025, 0.012, 0.05],
      [0, 0.155, -0.28, 0.05, 0.01, 0.16],
    ] as const)
      ball(root, P.snow, x, y, z, rx, ry, rz);
  }

  root.traverse((o) => {
    if ((o as Mesh).isMesh && !((o as Mesh).material as Material).transparent) o.castShadow = true;
  });

  const animate = (t: number, speed: number, special: number) => {
    // Speedometer: "3000" at 30 m/s; it wobbles like a cheap one.
    const s = Math.min(1, Math.max(0, speed / 30 + special * 0.3));
    needle.rotation.z = Math.PI * 0.75 - s * Math.PI * 1.5 + Math.sin(t * 23) * 0.03 * Math.min(1, speed / 5);
    // Headlamp glint shimmers with speed.
    glintMat.opacity = 0.25 + 0.15 * Math.sin(t * 3.1) + Math.min(0.3, speed * 0.02);
    // Booster.
    flame.visible = special > 0;
    if (special > 0) {
      const flicker = 0.75 + 0.25 * Math.sin(t * 57) * Math.sin(t * 31 + 1);
      const k = Math.min(1, special * 3);
      flame.scale.set(0.8 + 0.3 * flicker, 0.8 + 0.3 * flicker, (0.6 + 0.9 * k) * flicker);
      flameMats[0].opacity = 0.5 * k;
      flameMats[1].opacity = 0.8 * k;
      body.position.x = Math.sin(t * 90) * 0.0025; // it rattles
    } else body.position.x = 0;
    // Smoke: puffs drift back and grow; thicker at the end of the burn (overheating).
    const smoky = special > 0 ? 0.4 + 0.6 * (1 - special) : 0;
    for (let k = 0; k < puffs.length; k++) {
      const p = puffs[k];
      const phase = (t * 1.6 + k / puffs.length) % 1;
      p.visible = smoky > 0 && (k / puffs.length < smoky);
      if (!p.visible) continue;
      p.position.set(Math.sin(k * 2.3 + t) * 0.05 * phase, 0.05 + phase * 0.25, -tubeLen / 2 - 0.15 - phase * (0.6 + speed * 0.04));
      p.scale.setScalar(0.04 + phase * 0.12);
    }
    smokeMat.opacity = 0.9 * Math.min(1, smoky * 1.3);
  };

  return {
    root,
    seat: new Vector3(0, SEAT_Y + 0.02, -0.18),
    grip: new Vector3(0, 0.38, 0.53),
    gripSpread: 0.36,
    hitch: new Vector3(0, 0.24, 0.74),
    steering: [{ node: steer, factor: 0.45 }],
    animate,
  };
}
const coneGeom = new ConeGeometry(1, 1, 12, 1, true);

export const design: SledDesign = {
  id: 'sankostroj',
  name: 'Sánkostroj 3000',
  tagline: 'Zostrojené v garáži. Testované na susedovi. Sused sa už cíti dobre.',
  stats: { speed: 5, acceleration: 3, steering: 2, weight: 3 },
  special: {
    name: 'Raketový pohon',
    description: 'Hasiaci prístroj vzadu na 2 sekundy zahučí a vystrelí ťa dopredu. Keď sa prehreje, z trysky ide čierny dym.',
  },
  length: 1.42,
  width: 0.5,
  build,
};
