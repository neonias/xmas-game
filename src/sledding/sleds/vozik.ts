// „Nákupný vozík z Kauflandu“ – a chrome wire supermarket trolley „borrowed“ from the car park and ridden handle
// first: the red plastic handle (with its coin lock, a bicycle bell and a fluttering receipt) is the handlebar,
// the rider sits in the basket with the legs stretched towards it. The front casters swivel on two short blue
// kids' skis taped to the forks (they steer), the rear wheels are strapped onto a red plastic lopár. Groceries
// everywhere: a heap of gold-foil butter packs „v akcii“, a baguette sticking out at the back, a jar of pickles,
// eggs on the folded-down child seat, more butter on the bottom tray. Generic red/white supermarket styling,
// no real logo. Forward is +z, up +y, origin on the snow under the middle (see types.ts).
import {
  BoxGeometry,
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
  Quaternion,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { SledDesign, SledRig, SledTheme } from './types';

type V2 = [number, number];
type V3 = [number, number, number];
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

// ---------------------------------------------------------------- basket layout

/** Basket floor and top rim heights. */
const Y0 = 0.24, Y1 = 0.58;
/** The basket is a tapered box: wide at the handle end (front), narrow at the back, its sides flaring upwards. */
const zRear = (h: number) => -0.44 - 0.08 * h;
const zFront = (h: number) => 0.42 + 0.02 * h;
const halfRear = (h: number) => 0.19 + 0.03 * h;
const halfFront = (h: number) => 0.26 + 0.04 * h;
/** A point on the basket: `u` 0 (back) … 1 (front), `h` 0 (floor) … 1 (rim), `w` −1 (left) … 1 (right). */
function basketPoint(u: number, h: number, w: number) {
  const half = halfRear(h) + (halfFront(h) - halfRear(h)) * u;
  return v(w * half, Y0 + (Y1 - Y0) * h, zRear(h) + (zFront(h) - zRear(h)) * u);
}

/** Handle bar (red plastic) across the front, above the front rim. */
const HANDLE_Y = 0.67, HANDLE_Z = 0.48, HANDLE_HALF = 0.29;
/** Folded-down child seat: a wire flap lying across the front of the basket. */
const FLAP_Y = 0.555;

// ---------------------------------------------------------------- geometry helpers

const UP = v(0, 1, 0);

/** Collects many thin straight rods into one merged geometry (one draw call for the whole wire basket). */
class RodBatch {
  private parts: BufferGeometry[] = [];
  constructor(private segments = 5) {}
  add(a: Vector3, b: Vector3, r: number) {
    const len = a.distanceTo(b);
    if (len < 1e-5) return;
    const g = new CylinderGeometry(r, r, len, this.segments, 1, true);
    g.applyQuaternion(new Quaternion().setFromUnitVectors(UP, b.clone().sub(a).normalize()));
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    this.parts.push(g);
  }
  addPath(points: Vector3[], r: number) {
    for (let i = 1; i < points.length; i++) this.add(points[i - 1], points[i], r);
  }
  /** A ball at each joint so the thicker tubes don't show gaps at the bends. */
  addJoint(p: Vector3, r: number) {
    this.parts.push(new SphereGeometry(r, 6, 4).translate(p.x, p.y, p.z));
  }
  build() {
    const g = mergeGeometries(this.parts.map((p) => (p.index ? p.toNonIndexed() : p)));
    this.parts.forEach((p) => p.dispose());
    return g;
  }
}

/** Extrusions come out faceted (unindexed); weld them so the moulded plastic shades smoothly. */
function smooth(geo: BufferGeometry) {
  geo.deleteAttribute('normal');
  geo.deleteAttribute('uv');
  const welded = mergeVertices(geo, 1e-4);
  welded.computeVertexNormals();
  return welded;
}

/** A side-profile shape (z → shape x, y → shape y) extruded across x, centred on x = 0, with rounded edges. */
function profileSlab(outline: V2[], thickness: number, bevel: number, curveSegments = 6) {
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
  geo.rotateY(-Math.PI / 2);
  return smooth(geo);
}

// ---------------------------------------------------------------- shared geometry (built once, lazily)

let shared: ReturnType<typeof makeShared> | undefined;
function makeShared() {
  // --- The wire basket, the handle uprights and the child-seat flap: one merged chrome mesh.
  const wire = new RodBatch(5);
  const THIN = 0.0032, RIM = 0.0075, POST = 0.0055;
  const levels = [0, 0.22, 0.44, 0.66, 0.85];
  for (const w of [-1, 1]) {
    // Side walls: a vertical comb and a few horizontal wires.
    const n = 18;
    for (let i = 1; i < n; i++) wire.add(basketPoint(i / n, 0, w), basketPoint(i / n, 1, w), THIN);
    for (const h of levels) wire.add(basketPoint(0, h, w), basketPoint(1, h, w), THIN * 1.3);
    wire.add(basketPoint(0, 1, w), basketPoint(1, 1, w), RIM);
    // Corner posts.
    for (const u of [0, 1]) wire.add(basketPoint(u, 0, w), basketPoint(u, 1, w), POST);
  }
  for (const u of [0, 1]) {
    // End walls (the back one is the swinging gate trolleys nest through).
    const m = 10;
    for (let j = 1; j < m; j++) {
      const w = -1 + (2 * j) / m;
      wire.add(basketPoint(u, 0, w), basketPoint(u, 1, w), THIN);
    }
    for (const h of levels) wire.add(basketPoint(u, h, -1), basketPoint(u, h, 1), THIN * 1.3);
    wire.add(basketPoint(u, 1, -1), basketPoint(u, 1, 1), RIM);
  }
  // Floor grid.
  for (let j = 1; j < 10; j++) {
    const w = -1 + (2 * j) / 10;
    wire.add(basketPoint(0, 0, w), basketPoint(1, 0, w), THIN);
  }
  for (let k = 1; k < 7; k++) wire.add(basketPoint(k / 7, 0, -1), basketPoint(k / 7, 0, 1), THIN * 1.2);
  for (const w of [-1, 1]) for (const u of [0, 1]) for (const h of [0, 1]) wire.addJoint(basketPoint(u, h, w), h ? RIM : POST);
  // Handle uprights: from the front top corners up and a little forward to the handle bar.
  for (const s of [-1, 1]) {
    const a = basketPoint(1, 1, s), b = v(s * (HANDLE_HALF - 0.01), HANDLE_Y, HANDLE_Z);
    const mid = v(s * 0.3, 0.635, 0.47);
    wire.addPath([a, mid, b], 0.009);
    wire.addJoint(mid, 0.009);
    // A brace down to the front wall.
    wire.add(mid, basketPoint(1, 0.62, s * 0.92), 0.006);
  }
  // Folded-down child seat: a small wire flap hinged under the front rim, lying flat over the rider's feet.
  const flapFront = zFront(0.94) - 0.01, flapBack = flapFront - 0.2, flapHalf = 0.2;
  wire.addPath([v(-flapHalf, FLAP_Y, flapFront), v(-flapHalf, FLAP_Y, flapBack), v(flapHalf, FLAP_Y, flapBack), v(flapHalf, FLAP_Y, flapFront)], 0.006);
  for (let j = 1; j < 8; j++) {
    const x = -flapHalf + (2 * flapHalf * j) / 8;
    wire.add(v(x, FLAP_Y, flapFront), v(x, FLAP_Y, flapBack), THIN);
  }
  for (const f of [0.33, 0.66]) wire.add(v(-flapHalf, FLAP_Y, flapFront - 0.2 * f), v(flapHalf, FLAP_Y, flapFront - 0.2 * f), THIN);
  const basketWire = wire.build();

  // --- Chassis: the U-shaped base, posts up to the basket and the bottom tray (doesn't rattle with the basket).
  const frame = new RodBatch(6);
  const RAIL_Y = 0.115;
  const rearX = 0.19, frontX = 0.23, rearZ = -0.34, frontZ = 0.34;
  for (const s of [-1, 1]) {
    frame.add(v(s * rearX, RAIL_Y, rearZ - 0.03), v(s * frontX, RAIL_Y, frontZ + 0.03), 0.011);
    frame.addPath([v(s * rearX, RAIL_Y, rearZ), v(s * 0.18, Y0 - 0.005, zRear(0) + 0.03)], 0.009);
    frame.addPath([v(s * frontX, RAIL_Y, frontZ), v(s * 0.245, Y0 - 0.005, zFront(0) - 0.03)], 0.009);
  }
  frame.add(v(-frontX - 0.01, RAIL_Y, frontZ + 0.03), v(frontX + 0.01, RAIL_Y, frontZ + 0.03), 0.011);
  frame.add(v(-rearX - 0.01, RAIL_Y, rearZ - 0.03), v(rearX + 0.01, RAIL_Y, rearZ - 0.03), 0.011);
  for (const s of [-1, 1]) for (const z of [rearZ - 0.03, frontZ + 0.03]) frame.addJoint(v(s * (z < 0 ? rearX : frontX), RAIL_Y, z), 0.011);
  // Bottom tray: a wire rack just above the rails.
  const TRAY_Y = RAIL_Y + 0.016;
  const trayX = (z: number) => rearX + ((frontX - rearX) * (z - rearZ)) / (frontZ - rearZ) - 0.012;
  for (let j = 0; j <= 7; j++) {
    const f = -1 + (2 * j) / 7;
    frame.add(v(f * trayX(rearZ + 0.04), TRAY_Y, rearZ + 0.04), v(f * trayX(frontZ - 0.02), TRAY_Y, frontZ - 0.02), 0.003);
  }
  for (const z of [rearZ + 0.04, -0.12, 0.1, frontZ - 0.02]) frame.add(v(-trayX(z), TRAY_Y, z), v(trayX(z), TRAY_Y, z), 0.004);
  const chassis = frame.build();

  // Front ski: a short blue kids' ski with an upturned tip.
  const ski = profileSlab(
    [[-0.17, 0.004], [-0.15, 0.0], [0.1, 0.0], [0.155, 0.012], [0.19, 0.05], [0.18, 0.06], [0.145, 0.032], [0.1, 0.018], [-0.155, 0.018]],
    0.062,
    0.006,
    4,
  );
  // Rear: a red plastic lopár (sledging plate) with an upturned front lip.
  const lopar = profileSlab(
    [[-0.17, 0.004], [-0.15, 0.0], [0.08, 0.0], [0.14, 0.012], [0.175, 0.05], [0.165, 0.058], [0.13, 0.03], [0.08, 0.016], [-0.155, 0.016]],
    0.5,
    0.008,
    4,
  );
  // Tow rope: out of the knot on the front crossbar, sagging to the snow, ending at a carabiner.
  const rope = new TubeGeometry(
    new CatmullRomCurve3(
      ([[0, RAIL_Y, frontZ + 0.045], [0, 0.085, frontZ + 0.09], [0.01, 0.035, frontZ + 0.15], [0.03, 0.012, frontZ + 0.22], [0.05, 0.012, frontZ + 0.28]] as V3[]).map(
        ([x, y, z]) => v(x, y, z),
      ),
    ),
    20,
    0.0065,
    5,
  );
  const baguette = new SphereGeometry(1, 12, 6);
  return {
    basketWire,
    chassis,
    ski,
    lopar,
    rope,
    baguette,
    box: new BoxGeometry(1, 1, 1),
    cylinder: new CylinderGeometry(1, 1, 1, 12),
    lowCylinder: new CylinderGeometry(1, 1, 1, 8),
    sphere: new SphereGeometry(1, 10, 7),
    lowSphere: new SphereGeometry(1, 7, 5),
    dome: new SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2),
    torus: new TorusGeometry(1, 0.12, 5, 16),
    link: new TorusGeometry(0.008, 0.0022, 4, 8),
    plane: new PlaneGeometry(1, 1),
    strip: new PlaneGeometry(1, 1, 1, 1),
  };
}

// ---------------------------------------------------------------- canvas textures

function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
const FONT = '"DejaVu Sans", Arial, sans-serif';

/** Gold foil butter wrapper: crinkly gold, a blue band with „MASLO“ and a red „-50%“ dot. */
function butterTexture() {
  return canvas(256, 128, (g) => {
    const grad = g.createLinearGradient(0, 0, 256, 128);
    grad.addColorStop(0, '#f7d76a');
    grad.addColorStop(0.45, '#c8962a');
    grad.addColorStop(0.7, '#f3cf5c');
    grad.addColorStop(1, '#b07f1c');
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 128);
    // Crinkles
    g.globalAlpha = 0.25;
    for (let i = 0; i < 40; i++) {
      g.strokeStyle = i % 2 ? '#fff3c0' : '#7a5410';
      g.beginPath();
      const x = (i * 71) % 256, y = (i * 37) % 128;
      g.moveTo(x, y);
      g.lineTo(x + 18 - (i % 5) * 7, y + 10 + (i % 3) * 6);
      g.stroke();
    }
    g.globalAlpha = 1;
    g.fillStyle = '#1d3f9a';
    g.fillRect(0, 44, 256, 42);
    g.fillStyle = '#ffffff';
    g.font = `900 34px ${FONT}`;
    g.textBaseline = 'middle';
    g.fillText('MASLO', 18, 66);
    g.fillStyle = '#e3141c';
    g.beginPath();
    g.arc(214, 64, 34, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ffe600';
    g.font = `900 22px ${FONT}`;
    g.textAlign = 'center';
    g.fillText('-50%', 214, 65);
  });
}

/** „AKCIA -50%“ starburst sticker. */
function stickerTexture() {
  return canvas(256, 256, (g) => {
    g.fillStyle = '#ffe100';
    g.strokeStyle = '#e3141c';
    g.lineWidth = 8;
    g.beginPath();
    const spikes = 16;
    for (let i = 0; i < spikes * 2; i++) {
      const r = i % 2 ? 98 : 124, a = (i / (spikes * 2)) * Math.PI * 2;
      g.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r);
    }
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = '#e3141c';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `900 44px ${FONT}`;
    g.fillText('AKCIA', 128, 92);
    g.font = `900 72px ${FONT}`;
    g.fillText('-50%', 128, 158);
  });
}

/** The red plate on the front of the trolley: the made-up shop's colours and a plea to bring it back. */
function plateTexture() {
  return canvas(512, 160, (g) => {
    g.fillStyle = '#d7141c';
    g.fillRect(0, 0, 512, 160);
    g.fillStyle = '#ffffff';
    g.fillRect(0, 118, 512, 42);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `900 64px ${FONT}`;
    g.fillText('VOZÍK č. 47', 256, 60);
    g.fillStyle = '#d7141c';
    g.font = `bold 28px ${FONT}`;
    g.fillText('VRÁŤ MA DO OBCHODU!', 256, 140);
  });
}

/** A long till receipt. */
function receiptTexture() {
  return canvas(96, 512, (g) => {
    g.fillStyle = '#fbfaf4';
    g.fillRect(0, 0, 96, 512);
    g.fillStyle = '#3a3a3a';
    g.textAlign = 'center';
    g.font = `bold 13px ${FONT}`;
    g.fillText('POKLADNIČNÝ', 48, 22);
    g.fillText('DOKLAD', 48, 38);
    g.font = `10px ${FONT}`;
    g.textAlign = 'left';
    const lines = ['MASLO 250g', 'MASLO 250g', 'MASLO 250g', 'MASLO 250g', 'MASLO 250g', 'MASLO 250g', 'MASLO 250g', 'MASLO 250g', 'BAGETA', 'VAJCIA 10ks', 'UHORKY', 'LEP. PÁSKA', 'MASLO 250g', 'MASLO 250g'];
    lines.forEach((l, i) => {
      g.fillText(l, 6, 62 + i * 22);
      g.fillRect(70, 56 + i * 22, 20, 5);
    });
    g.font = `bold 12px ${FONT}`;
    g.fillText('SPOLU', 6, 390);
    g.fillRect(56, 382, 34, 8);
    g.textAlign = 'center';
    g.font = `bold 11px ${FONT}`;
    g.fillText('UŠETRILI STE', 48, 420);
    g.font = `bold 20px ${FONT}`;
    g.fillText('-50%', 48, 444);
    for (let x = 10; x < 86; x += 3) g.fillRect(x, 466, x % 2 ? 1 : 2, 30); // barcode
  });
}

// ---------------------------------------------------------------- materials (one set per theme)

const materialSets = new Map<string, ReturnType<typeof makeMaterials>>();
function makeMaterials(cartoon: boolean) {
  const std = (color: number, roughness: number, extra: Partial<ConstructorParameters<typeof MeshStandardMaterial>[0]> = {}) =>
    new MeshStandardMaterial({ color, roughness, metalness: 0, ...extra });
  const decal = (map: CanvasTexture, extra: Partial<ConstructorParameters<typeof MeshStandardMaterial>[0]> = {}) =>
    new MeshStandardMaterial({ map, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2, ...extra });
  return {
    chrome: std(cartoon ? 0xe8f0ff : 0xd2d7de, 0.24, { metalness: cartoon ? 0.35 : 0.6 }),
    red: std(cartoon ? 0xff2a36 : 0xc9121c, 0.38),
    yellow: std(cartoon ? 0xffe23a : 0xf2c40f, 0.5),
    black: std(cartoon ? 0x30344e : 0x1c1c20, 0.7),
    grey: std(cartoon ? 0xa8b0c8 : 0x8b8f96, 0.45, { metalness: 0.4 }),
    tape: std(cartoon ? 0xc0c6d4 : 0x9da2a8, 0.6),
    skiBlue: std(cartoon ? 0x2f8bff : 0x1f5fb8, 0.35),
    skiWhite: std(0xffffff, 0.4),
    wood: std(cartoon ? 0xd59a52 : 0x9c6a38, 0.75),
    butter: new MeshStandardMaterial({ map: butterTexture(), roughness: 0.3, metalness: cartoon ? 0.2 : 0.45, color: cartoon ? 0xffffff : 0xf0f0f0 }),
    bread: std(cartoon ? 0xf0a64a : 0xc98a3e, 0.8),
    crust: std(cartoon ? 0xffd890 : 0xe8c37e, 0.85),
    paper: std(0xf1ead8, 0.9, { side: DoubleSide }),
    carton: std(cartoon ? 0xc9c3b4 : 0xa8a293, 0.95),
    egg: std(cartoon ? 0xfff1dc : 0xf3e2c7, 0.6),
    eggBrown: std(cartoon ? 0xe7a86a : 0xc48a56, 0.6),
    glass: std(cartoon ? 0xc8ffd8 : 0xb8e0c4, 0.08, { transparent: true, opacity: 0.35, depthWrite: false }),
    pickle: std(cartoon ? 0x5bcf3a : 0x4c7d22, 0.6),
    brine: std(cartoon ? 0xd8f08a : 0xb6c46a, 0.3, { transparent: true, opacity: 0.45, depthWrite: false }),
    lid: std(cartoon ? 0xffcc33 : 0xd4a020, 0.35, { metalness: 0.5 }),
    snow: std(0xf6f9ff, 0.9),
    sticker: decal(stickerTexture(), { transparent: true, side: DoubleSide }),
    plate: decal(plateTexture(), { roughness: 0.4 }),
    receipt: new MeshStandardMaterial({ map: receiptTexture(), roughness: 0.9, side: DoubleSide }),
  };
}

// ---------------------------------------------------------------- build

function build(theme: SledTheme = {}): SledRig {
  const geo = (shared ??= makeShared());
  const key = theme.cartoon ? 'cartoon' : 'normal';
  let m = materialSets.get(key);
  if (!m) materialSets.set(key, (m = makeMaterials(!!theme.cartoon)));

  const root = new Group();
  root.name = 'Nákupný vozík';
  const add = (parent: Group, g: BufferGeometry, mat: MeshStandardMaterial, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => {
    const mesh = new Mesh(g, mat);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const rod = (parent: Group, g: BufferGeometry, mat: MeshStandardMaterial, a: Vector3, b: Vector3, r: number) => {
    const mesh = add(parent, g, mat, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, r, a.distanceTo(b), r);
    mesh.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
    return mesh;
  };
  const group = (parent: Group, x = 0, y = 0, z = 0) => {
    const g = new Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };

  // ---------------- undercarriage (fixed to the sled)
  add(root, geo.chassis, m.chrome);

  // Rear: the original wheels, strapped with yellow ratchet straps onto a red plastic lopár.
  add(root, geo.lopar, m.red, 0, 0, -0.32);
  for (const s of [-1, 1]) {
    add(root, geo.box, m.red, s * 0.255, 0.024, -0.33, 0.012, 0.018, 0.3); // the lopár's raised side rim
    const x = s * 0.19, z = -0.34;
    add(root, geo.box, m.grey, x, 0.108, z, 0.045, 0.008, 0.045); // swivel plate
    for (const f of [-1, 1]) add(root, geo.box, m.grey, x + f * 0.019, 0.083, z, 0.004, 0.05, 0.03); // fork
    const wheel = add(root, geo.cylinder, m.black, x, 0.058, z, 0.04, 0.026, 0.04);
    wheel.rotation.z = Math.PI / 2;
    const hub = add(root, geo.lowCylinder, m.red, x, 0.058, z, 0.018, 0.03, 0.018);
    hub.rotation.z = Math.PI / 2;
    // Strap: a flat yellow loop around the wheel and under the lopár, with a ratchet buckle on top.
    const strap = add(root, geo.torus, m.yellow, x, 0.05, z, 0.058, 0.062, 1);
    strap.rotation.y = Math.PI / 2;
    strap.scale.set(0.058, 0.062, 0.16); // flattened: a band, not a rope
    strap.castShadow = false;
    add(root, geo.box, m.grey, x, 0.112, z + 0.03, 0.022, 0.01, 0.03);
  }

  // Front: swivel casters, their wheels swapped for short skis held on with a wooden block and grey duct tape.
  const steerNodes: Group[] = [];
  for (const s of [-1, 1]) {
    const caster = group(root, s * 0.23, 0, 0.34);
    steerNodes.push(caster);
    add(caster, geo.box, m.grey, 0, 0.108, 0, 0.045, 0.008, 0.045);
    add(caster, geo.lowCylinder, m.grey, 0, 0.1, 0, 0.008, 0.02, 0.008);
    for (const f of [-1, 1]) {
      const blade = add(caster, geo.box, m.grey, f * 0.02, 0.07, 0.012, 0.004, 0.06, 0.028);
      blade.rotation.x = -0.25; // trailing fork
    }
    add(caster, geo.box, m.wood, 0, 0.033, 0.02, 0.05, 0.028, 0.07); // wedge where the wheel used to be
    for (const dz of [-0.005, 0.045]) add(caster, geo.box, m.tape, 0, 0.032, 0.02 + dz, 0.066, 0.036, 0.018); // duct tape
    add(caster, geo.ski, m.skiBlue, 0, 0, 0.03);
    add(caster, geo.box, m.skiWhite, 0, 0.0195, -0.06, 0.03, 0.002, 0.12).castShadow = false; // white stripe
  }

  // Tow rope and carabiner; the knot on the front crossbar is the hitch.
  const hitch = v(0, 0.115, 0.375);
  add(root, geo.lowSphere, m.yellow, hitch.x, hitch.y, hitch.z, 0.017, 0.017, 0.017); // knot
  add(root, geo.rope, m.yellow).name = 'pull-rope';
  const carabiner = add(root, geo.torus, m.grey, 0.055, 0.016, 0.635, 0.028, 0.016, 0.12);
  carabiner.name = 'pull-toggle';
  carabiner.rotation.set(Math.PI / 2, 0, 0.4);
  carabiner.scale.set(0.024, 0.014, 0.024);

  // Bottom tray groceries: more butter and a roll of duct tape (for further repairs).
  const jiggle: { node: Mesh | Group; base: Vector3; amp: number; phase: number; spin: number }[] = [];
  const BUTTER: V3 = [0.1, 0.034, 0.064];
  const butter = (parent: Group, x: number, y: number, z: number, ry: number, rz = 0, hop = 1) => {
    const b = add(parent, geo.box, m.butter, x, y + BUTTER[1] / 2, z, ...BUTTER);
    b.rotation.set(0, ry, rz);
    jiggle.push({ node: b, base: b.position.clone(), amp: hop, phase: x * 37 + z * 53 + y * 11, spin: ry });
    return b;
  };
  const TRAY_TOP = 0.135;
  butter(root, -0.08, TRAY_TOP, -0.2, 0.15, 0, 0.4);
  butter(root, 0.05, TRAY_TOP, -0.18, -0.3, 0, 0.4);
  butter(root, -0.02, TRAY_TOP + BUTTER[1], -0.19, 0.6, 0, 0.6);
  const tapeRoll = add(root, geo.torus, m.tape, 0.09, TRAY_TOP + 0.012, 0.12, 0.04, 0.04, 0.2);
  tapeRoll.rotation.x = Math.PI / 2;
  tapeRoll.scale.set(0.04, 0.04, 0.17);

  // ---------------- the basket (rattles as one piece)
  const basket = group(root);
  add(basket, geo.basketWire, m.chrome);

  // Handle: red plastic grip, coin lock in the middle, a bicycle bell, and the receipt clipped on the left.
  const bar = add(basket, geo.cylinder, m.red, 0, HANDLE_Y, HANDLE_Z, 0.018, HANDLE_HALF * 2 + 0.03, 0.018);
  bar.rotation.z = Math.PI / 2;
  for (const s of [-1, 1]) {
    const cap = add(basket, geo.lowCylinder, m.black, s * (HANDLE_HALF + 0.02), HANDLE_Y, HANDLE_Z, 0.021, 0.018, 0.021);
    cap.rotation.z = Math.PI / 2;
  }
  // Coin lock: a red box with a yellow coin slot, its chain and key dangling in front.
  add(basket, geo.box, m.red, 0, HANDLE_Y + 0.012, HANDLE_Z + 0.012, 0.075, 0.05, 0.05);
  add(basket, geo.box, m.yellow, 0, HANDLE_Y + 0.038, HANDLE_Z + 0.012, 0.055, 0.004, 0.03);
  add(basket, geo.box, m.black, 0, HANDLE_Y + 0.041, HANDLE_Z + 0.012, 0.03, 0.002, 0.004);
  // The hands hold the rigid handle: the race attaches each hand to the nearest steering node, so this empty
  // node (factor 0) keeps them here instead of on the swivelling front casters.
  const handleHold = group(basket, 0, HANDLE_Y, HANDLE_Z);
  handleHold.name = 'handle-hold';
  const chain = group(basket, 0, HANDLE_Y - 0.008, HANDLE_Z + 0.04);
  for (let k = 0; k < 5; k++) {
    const link = add(chain, geo.link, m.grey, 0, -0.012 * k, 0);
    link.rotation.y = k % 2 ? Math.PI / 2 : 0;
    link.castShadow = false;
  }
  const chip = add(chain, geo.lowCylinder, m.yellow, 0, -0.07, 0, 0.014, 0.004, 0.014); // shopping chip
  chip.rotation.x = Math.PI / 2;
  // Bicycle bell on the right: chrome dome and a little lever („cink“).
  const bell = group(basket, 0.2, HANDLE_Y + 0.018, HANDLE_Z);
  add(bell, geo.dome, m.chrome, 0, 0.004, 0, 0.022, 0.016, 0.022);
  add(bell, geo.box, m.grey, 0, -0.006, 0, 0.012, 0.012, 0.012);
  const lever = group(bell, 0.0, 0.006, -0.022);
  add(lever, geo.box, m.red, 0.012, 0, 0, 0.026, 0.004, 0.008);
  // Receipt: clipped to the handle, three hinged segments that stream back in the wind.
  const receiptRoot = group(basket, -0.2, HANDLE_Y - 0.012, HANDLE_Z + 0.01);
  add(receiptRoot, geo.box, m.black, 0, 0.005, 0, 0.016, 0.02, 0.012); // clip
  const receiptSegs: Group[] = [];
  const SEG = 0.06, RW = 0.04;
  {
    let parent = receiptRoot;
    for (let k = 0; k < 4; k++) {
      const seg = group(parent, 0, k === 0 ? 0 : -SEG, 0);
      const strip = add(seg, geo.strip, m.receipt, 0, -SEG / 2, 0, RW, SEG, 1);
      strip.rotation.y = Math.PI / 2;
      // Each segment shows its quarter of the receipt texture.
      const uv = (strip.geometry = strip.geometry.clone()).getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - (k + (1 - uv.getY(i))) / 4);
      strip.castShadow = false;
      receiptSegs.push(seg);
      parent = seg;
    }
  }

  // Front plate (outside, facing forward) and „AKCIA -50%“ stickers on both sides.
  const plate = add(basket, geo.plane, m.plate, 0, 0.44, zFront(0.6) + 0.006, 0.3, 0.094, 1);
  plate.castShadow = false;
  add(basket, geo.box, m.red, 0, 0.44, zFront(0.6) + 0.001, 0.31, 0.1, 0.006);
  for (const s of [-1, 1]) {
    const p = basketPoint(0.62, 0.55, s);
    const sticker = add(basket, geo.plane, m.sticker, p.x + s * 0.006, p.y, p.z, 0.13, 0.13, 1);
    sticker.rotation.y = s * Math.PI / 2 + s * 0.08;
    sticker.castShadow = false;
  }

  // Groceries in the basket, behind and beside the rider.
  const FLOOR = Y0 + 0.004;
  // Heap of butter in the back left corner.
  const pile: [number, number, number, number, number][] = [
    [-0.12, 0, -0.38, 0.1, 0], [-0.1, 0, -0.29, -0.2, 0], [-0.13, 1, -0.37, 0.5, 0.05], [-0.09, 1, -0.31, -0.6, -0.08],
    [-0.11, 2, -0.35, 0.2, 0.12], [-0.165, 0, -0.27, 1.4, 0],
  ];
  for (const [x, layer, z, ry, rz] of pile) butter(basket, x, FLOOR + layer * BUTTER[1], z, ry, rz, 1 + layer * 0.5);
  // Baguette poking out over the back rim in a paper sleeve.
  {
    const a = v(-0.04, FLOOR + 0.03, -0.33), b = v(-0.19, 0.84, -0.6);
    const loaf = group(basket, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    loaf.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
    const len = a.distanceTo(b);
    add(loaf, geo.baguette, m.bread, 0, 0, 0, 0.032, len / 2, 0.028);
    for (let k = -2; k <= 2; k++) {
      const slash = add(loaf, geo.lowSphere, m.crust, 0, k * 0.07 + 0.08, 0.024, 0.014, 0.03, 0.008);
      slash.rotation.z = 0.5;
      slash.castShadow = false;
    }
    const sleeve = add(loaf, geo.lowCylinder, m.paper, 0, -len * 0.22, 0, 0.037, len * 0.42, 0.034);
    sleeve.castShadow = true;
    jiggle.push({ node: loaf, base: loaf.position.clone(), amp: 0.4, phase: 2.1, spin: 0 });
  }
  // Jar of pickles in the back right corner.
  {
    const jar = group(basket, 0.12, FLOOR, -0.36);
    add(jar, geo.cylinder, m.glass, 0, 0.065, 0, 0.045, 0.13, 0.045);
    add(jar, geo.lowCylinder, m.brine, 0, 0.055, 0, 0.041, 0.105, 0.041);
    add(jar, geo.cylinder, m.lid, 0, 0.137, 0, 0.042, 0.016, 0.042);
    for (const [x, z, r] of [[0.018, 0.01, 0.15], [-0.017, 0.012, -0.1], [0.0, -0.02, 0.05], [-0.012, -0.012, 0.2]] as V3[]) {
      const p = add(jar, geo.lowSphere, m.pickle, x, 0.058, z, 0.014, 0.05, 0.014);
      p.rotation.z = r;
      p.castShadow = false;
    }
    const label = add(jar, geo.cylinder, m.paper, 0, 0.065, 0, 0.0465, 0.045, 0.0465);
    label.castShadow = false;
    jiggle.push({ node: jar, base: jar.position.clone(), amp: 0.5, phase: 4.2, spin: 0 });
  }
  // On the folded child seat: an open egg carton and two more butters.
  {
    const eggs = group(basket, 0.07, FLAP_Y + 0.006, 0.34);
    eggs.rotation.y = 0.2;
    add(eggs, geo.box, m.carton, 0, 0.016, 0, 0.15, 0.032, 0.1);
    const lid = add(eggs, geo.box, m.carton, 0, 0.032 + 0.03, -0.062, 0.15, 0.06, 0.006);
    lid.rotation.x = -0.35;
    for (let i = 0; i < 5; i++)
      for (let j = 0; j < 2; j++) {
        if (i === 3 && j === 1) continue; // one already used for the pancakes
        add(eggs, geo.lowSphere, (i + j) % 3 ? m.egg : m.eggBrown, -0.056 + i * 0.028, 0.038, -0.022 + j * 0.044, 0.013, 0.018, 0.013).castShadow = false;
      }
    jiggle.push({ node: eggs, base: eggs.position.clone(), amp: 0.6, phase: 1.3, spin: 0.2 });
  }
  butter(basket, -0.1, FLAP_Y + 0.006, 0.33, -0.25, 0, 1.2);
  butter(basket, -0.09, FLAP_Y + 0.006 + BUTTER[1], 0.35, 0.3, 0, 1.6);

  // Winter: snow drifted into the basket corners, on the flap, the handle and the skis.
  if (theme.winter) {
    const snow: [number, number, number, number, number, number][] = [
      // drifts in the basket corners and along the floor edges
      [0.15, FLOOR + 0.012, -0.25, 0.06, 0.03, 0.09], [-0.2, FLOOR + 0.012, 0.35, 0.075, 0.035, 0.065], [0.22, FLOOR + 0.012, 0.36, 0.07, 0.03, 0.065],
      [0.2, FLOOR + 0.01, 0.05, 0.04, 0.02, 0.14], [-0.2, FLOOR + 0.01, -0.05, 0.035, 0.018, 0.12],
      // on the butter heap, the jar lid, the flap and the eggs
      [-0.11, FLOOR + 0.105, -0.35, 0.05, 0.014, 0.04], [0.12, FLOOR + 0.148, -0.36, 0.035, 0.01, 0.035],
      [0.0, FLAP_Y + 0.01, 0.26, 0.08, 0.014, 0.035], [0.17, FLAP_Y + 0.01, 0.38, 0.05, 0.012, 0.05],
      // caps on the handle, the rims and the front plate
      [-0.13, HANDLE_Y + 0.016, HANDLE_Z, 0.06, 0.01, 0.018], [0.1, HANDLE_Y + 0.016, HANDLE_Z, 0.045, 0.009, 0.017],
      [0.0, Y1 + 0.007, zRear(1), 0.16, 0.01, 0.015], [0.0, Y1 + 0.007, zFront(1), 0.2, 0.01, 0.015], [0.0, 0.497, zFront(0.6) + 0.01, 0.14, 0.012, 0.014],
    ];
    for (const [x, y, z, w, h, d] of snow) add(basket, geo.lowSphere, m.snow, x, y, z, w, h, d).castShadow = false;
    for (const s of [-1, 1]) {
      add(steerNodes[(s + 1) / 2], geo.lowSphere, m.snow, 0, 0.024, -0.08, 0.026, 0.008, 0.06).castShadow = false;
      for (const [u, len] of [[0.25, 0.16], [0.75, 0.12]]) {
        const p = basketPoint(u, 1, s);
        add(basket, geo.lowSphere, m.snow, p.x, p.y + 0.007, p.z, 0.014, 0.009, len).castShadow = false;
      }
      add(root, geo.lowSphere, m.snow, s * 0.15, 0.135, -0.05 * s, 0.05, 0.012, 0.09).castShadow = false; // bottom tray
    }
  }

  // ---------------- animation
  const animate = (t: number, speed: number, special: number) => {
    const shake = Math.min(1, Math.abs(speed) / 14);
    // Special „Babka na metle“: a cheerful envelope that snaps on and eases out as `special` runs 1 → 0.
    const fun = special > 0 ? Math.min(1, (1 - special) * 10) * Math.min(1, special * 4) : 0;

    // The wire basket rattles on its chassis (bigger with speed, extra merry during the special).
    const rattle = shake * shake + fun * 0.6;
    basket.position.y = rattle * 0.004 * Math.sin(t * 47) + rattle * 0.002 * Math.sin(t * 83 + 1);
    basket.rotation.z = rattle * 0.006 * Math.sin(t * 39 + 0.5);
    basket.rotation.x = rattle * 0.004 * Math.sin(t * 31 + 2);

    // Groceries hop on the bumps; during the special they bounce high and twirl (butter flying „ako na trhu“).
    for (const j of jiggle) {
      const bump = Math.max(0, Math.sin(t * (13 + (j.phase % 5)) + j.phase)) ** 3;
      const hop = Math.abs(Math.sin(t * 8 + j.phase));
      j.node.position.y = j.base.y + j.amp * (bump * 0.012 * shake + hop * 0.06 * fun);
      j.node.rotation.y = j.spin + fun * Math.sin(t * 6 + j.phase) * 0.5;
      j.node.rotation.x = fun * Math.sin(t * 9 + j.phase) * 0.25 * j.amp;
    }

    // Receipt: hangs and sways when slow, streams back towards the rider and flaps at speed;
    // during the special it whips about and unrolls longer (a big „ding“ of savings).
    const stream = Math.min(1, shake * 1.4 + fun * 0.5);
    receiptSegs.forEach((seg, k) => {
      const flap = Math.sin(t * (11 + k * 3) - k * 1.2) * (0.15 + 0.35 * stream + 0.4 * fun);
      seg.rotation.x = (k === 0 ? 1.25 * stream : 0) + flap * (0.5 + k * 0.2) + Math.sin(t * 2 + k) * 0.08;
      seg.rotation.z = Math.sin(t * 3.1 + k) * 0.1 * (1 + fun * 3);
      seg.scale.y = 1 + fun * 0.5;
    });

    // Coin-lock chain swings; the bell lever flicks („cink-cink“) during the special.
    chain.rotation.x = -0.5 * shake + Math.sin(t * 5.3) * (0.1 + 0.2 * shake) + fun * Math.sin(t * 17) * 0.6;
    chain.rotation.z = Math.sin(t * 4.1) * (0.08 + 0.15 * shake) + fun * Math.sin(t * 13) * 0.5;
    lever.rotation.y = fun * (0.5 + 0.5 * Math.sin(t * 30));
    bell.rotation.y = fun * Math.sin(t * 40) * 0.08;
  };
  animate(0, 0, 0);

  return {
    root,
    seat: v(0, Y0 + 0.05, -0.16),
    grip: v(0, HANDLE_Y, HANDLE_Z),
    gripSpread: 0.3,
    hitch,
    steering: [...steerNodes.map((node) => ({ node, factor: 0.4 })), { node: handleHold, factor: 0 }],
    animate,
  };
}

export const design: Omit<SledDesign, 'id'> & { id: 'vozik' } = {
  id: 'vozik',
  name: 'Nákupný vozík z Kauflandu',
  tagline: 'Maslo bolo v akcii, tak som zobral aj vozík. Kolieska som vymenil za lyže, záloha ostala v zámku.',
  stats: { speed: 4, acceleration: 5, steering: 4, weight: 2 },
  special: {
    name: 'Babka na metle',
    description:
      'Priletí dôchodkyňa na metle, zosadne a s krikom „Ja som tu bola prvá!“ šprintuje za súperom pred tebou a niekoľko sekúnd ho zasypáva papučami.',
  },
  length: 1.0,
  width: 0.62,
  build,
};
