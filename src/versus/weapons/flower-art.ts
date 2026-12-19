import {
  CatmullRomCurve3,
  CircleGeometry,
  ConeGeometry,
  Curve,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from 'three';
import { drum, oval } from '../../art';

const sphere = new SphereGeometry(1, 14, 10);
const stemGreen = new MeshStandardMaterial({ color: 0x3d8b37, roughness: 0.7 });
const leafGreen = new MeshStandardMaterial({ color: 0x52a84a, roughness: 0.65 });
const darkLeaf = new MeshStandardMaterial({ color: 0x2f7330, roughness: 0.7 });
const petalPink = new MeshStandardMaterial({ color: 0xe23f8c, roughness: 0.5 });
const petalLight = new MeshStandardMaterial({ color: 0xff9cc8, roughness: 0.5 });
const centreYellow = new MeshStandardMaterial({ color: 0xffc433, roughness: 0.55 });
const mouthRed = new MeshStandardMaterial({ color: 0x7a1030, roughness: 0.6 });
const toothWhite = new MeshStandardMaterial({ color: 0xfbf7ee, roughness: 0.35 });
const eyeBlack = new MeshStandardMaterial({ color: 0x1b1414, roughness: 0.3 });
const dirt = new MeshStandardMaterial({ color: 0x6b4a2b, roughness: 0.95 });
const seedBrown = new MeshStandardMaterial({ color: 0x9a6a2c, roughness: 0.45, emissive: 0x2a1a05, emissiveIntensity: 0.4 });
export const vineMaterial = new MeshStandardMaterial({ color: 0x3f9a3a, roughness: 0.6 });
export const vineTipMaterial = new MeshStandardMaterial({ color: 0xe23f8c, roughness: 0.5 });

function blob(parent: Group, material: MeshStandardMaterial, x: number, y: number, z: number, w: number, h: number, d: number) {
  const mesh = new Mesh(sphere, material);
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, d);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

/** Luky's magic seed: a shiny brown seed with a green shoot and a soft green glow, big enough to see in flight. */
export function seedMesh() {
  const group = new Group();
  const spin = new Group();
  group.add(spin);
  blob(spin, seedBrown, 0, 0, 0, 0.13, 0.19, 0.13);
  blob(spin, new MeshStandardMaterial({ color: 0xc08a45, roughness: 0.4 }), 0.05, 0.04, 0.06, 0.04, 0.08, 0.03);
  blob(spin, leafGreen, 0.05, 0.22, 0, 0.07, 0.03, 0.04).rotation.z = 0.5;
  blob(spin, leafGreen, -0.05, 0.22, 0, 0.07, 0.03, 0.04).rotation.z = -0.5;
  drum(spin, stemGreen, 0, 0.17, 0, 0.012, 0.08);
  const glow = new Mesh(
    new SphereGeometry(0.34, 16, 12),
    new MeshBasicMaterial({ color: 0xb8ff8a, transparent: true, opacity: 0.3, toneMapped: false, depthWrite: false }),
  );
  group.add(glow);
  return { group, spin };
}

export type FlowerModel = ReturnType<typeof flowerModel>;

/**
 * The flower in all its stages, in the road's frame: +z along the race, x across the road. `halfZone` is
 * half the width of the road half it blocks; the leaves and the warning patch cover it.
 */
export function flowerModel(halfZone: number) {
  const root = new Group();

  // A pink warning patch over the half of the road the flower takes.
  const patch = new Mesh(
    new CircleGeometry(1, 40),
    new MeshBasicMaterial({ color: 0xff4f9e, transparent: true, opacity: 0.35, toneMapped: false, depthWrite: false }),
  );
  patch.rotation.x = -Math.PI / 2;
  patch.position.y = 0.03;
  patch.scale.set(halfZone, 1.9, 1);
  patch.renderOrder = 1;
  root.add(patch);

  // Freshly dug earth.
  const mound = new Group();
  blob(mound, dirt, 0, 0, 0, 0.62, 0.2, 0.55);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    blob(mound, dirt, Math.cos(a) * 0.55, 0.02, Math.sin(a) * 0.5, 0.16, 0.08, 0.14);
  }
  root.add(mound);

  // Flying clods when it sprouts.
  const clods: { mesh: Mesh; velocity: Vector3 }[] = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + Math.random() * 0.4;
    const mesh = blob(root, dirt, 0, 0.1, 0, 0.07 + Math.random() * 0.05, 0.06, 0.07);
    mesh.visible = false;
    const out = 2 + Math.random() * 2.2;
    clods.push({ mesh, velocity: new Vector3(Math.cos(a) * out, 3.5 + Math.random() * 2.5, Math.sin(a) * out) });
  }

  // The sprout with its closed bud: the warning.
  const sprout = new Group();
  drum(sprout, stemGreen, 0, 0.45, 0, 0.06, 0.9).castShadow = true;
  for (const side of [-1, 1]) {
    const leaf = blob(sprout, leafGreen, side * 0.22, 0.35, 0, 0.24, 0.04, 0.1);
    leaf.rotation.z = side * 0.5;
  }
  const bud = new Group();
  bud.position.y = 0.95;
  blob(bud, petalPink, 0, 0.12, 0, 0.17, 0.26, 0.17);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const sepal = blob(bud, leafGreen, Math.cos(a) * 0.1, 0.02, Math.sin(a) * 0.1, 0.06, 0.16, 0.04);
    sepal.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
  }
  sprout.add(bud);
  root.add(sprout);

  // The grown flower.
  const plant = new Group();
  root.add(plant);
  const leaves: Mesh[] = [];
  const leafSpread = Math.max(1.2, halfZone * 0.62);
  for (const [i, angle] of [0.2, 1.1, 2.0, 2.95, 3.6, 4.4, 5.2, 5.9].entries()) {
    const length = (i % 2 ? 0.85 : 1.05) * leafSpread;
    const holder = new Group();
    holder.rotation.y = angle;
    const leaf = blob(holder, i % 2 ? darkLeaf : leafGreen, length * 0.55, 0.06, 0, length * 0.55, 0.05, 0.36);
    leaf.rotation.z = 0.12;
    blob(holder, darkLeaf, length * 0.55, 0.1, 0, length * 0.5, 0.012, 0.03);
    plant.add(holder);
    leaves.push(leaf);
  }
  const stemCurve = new CatmullRomCurve3([
    new Vector3(0, 0, 0),
    new Vector3(0.05, 0.8, 0.12),
    new Vector3(-0.04, 1.6, -0.05),
    new Vector3(0, 2.15, -0.32),
  ]);
  const stem = new Mesh(new TubeGeometry(stemCurve, 24, 0.13, 8), stemGreen);
  stem.castShadow = true;
  plant.add(stem);
  for (const [y, side] of [
    [0.9, 1],
    [1.35, -1],
  ] as const) {
    const leaf = blob(plant, leafGreen, side * 0.38, y, 0.05, 0.36, 0.05, 0.17);
    leaf.rotation.z = side * 0.45;
  }

  // The head looks down the road at whoever is coming (from -z) and a little up.
  const head = new Group();
  head.position.copy(stemCurve.getPoint(1));
  head.rotation.order = 'YXZ';
  head.rotation.x = -1.05;
  plant.add(head);
  const petals: Group[] = [];
  const innerPetals: Group[] = [];
  for (let i = 0; i < 9; i++) {
    const pivot = new Group();
    pivot.rotation.y = (i / 9) * Math.PI * 2;
    const tilt = new Group();
    pivot.add(tilt);
    blob(tilt, petalPink, 0.85, 0, 0, 0.62, 0.07, 0.34);
    blob(tilt, petalLight, 0.65, 0.04, 0, 0.32, 0.03, 0.16);
    head.add(pivot);
    petals.push(tilt);
  }
  for (let i = 0; i < 7; i++) {
    const pivot = new Group();
    pivot.rotation.y = (i / 7 + 0.07) * Math.PI * 2;
    const tilt = new Group();
    pivot.add(tilt);
    blob(tilt, petalLight, 0.55, 0.06, 0, 0.36, 0.05, 0.2);
    head.add(pivot);
    innerPetals.push(tilt);
  }
  // A sunny centre with a toothy but friendly mouth and two eyes.
  const centre = drum(head, centreYellow, 0, 0.08, 0, 0.5, 0.16);
  centre.castShadow = true;
  const mouth = new Group();
  mouth.position.set(0, 0.17, 0.08);
  head.add(mouth);
  const lip = drum(mouth, mouthRed, 0, 0, 0, 0.27, 0.04);
  const teeth = new Group();
  mouth.add(teeth);
  const tooth = new ConeGeometry(0.045, 0.12, 6);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const mesh = new Mesh(tooth, toothWhite);
    mesh.position.set(Math.cos(a) * 0.23, 0.04, Math.sin(a) * 0.23);
    // Points inwards and up, like a little trap.
    mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(-Math.cos(a) * 0.7, 0.7, -Math.sin(a) * 0.7).normalize());
    teeth.add(mesh);
  }
  for (const side of [-1, 1]) {
    blob(head, toothWhite, side * 0.2, 0.2, -0.36, 0.1, 0.06, 0.09);
    blob(head, eyeBlack, side * 0.2, 0.25, -0.37, 0.055, 0.03, 0.05);
  }

  const vineBases: Vector3[] = [-0.85, -0.3, 0.3, 0.85].map(
    (x) => new Vector3(x * Math.min(halfZone * 0.75, 1.9), 0.1, -0.25 + Math.abs(x) * 0.2),
  );

  return { root, patch, mound, clods, sprout, bud, plant, head, petals, innerPetals, mouth, lip, teeth, leaves, vineBases };
}

/** The first `shown` part of a curve, for a vine that reaches out bit by bit. */
class PartCurve extends Curve<Vector3> {
  constructor(
    private readonly full: Curve<Vector3>,
    private readonly shown: number,
  ) {
    super();
  }

  override getPoint(t: number, target = new Vector3()) {
    return this.full.getPoint(t * this.shown, target);
  }
}

/** A tapering vine along `points`, grown out to `reach` (0–1) of its length. */
export function vineGeometry(points: Vector3[], reach: number, radius: number) {
  const segments = 26,
    radial = 6;
  const curve = new PartCurve(new CatmullRomCurve3(points, false, 'centripetal'), Math.max(0.02, Math.min(1, reach)));
  const geometry = new TubeGeometry(curve, segments, radius, radial);
  const positions = geometry.attributes.position;
  const centre = new Vector3(),
    vertex = new Vector3();
  for (let j = 0; j <= segments; j++) {
    curve.getPointAt(j / segments, centre);
    const taper = 1 - 0.7 * (j / segments);
    for (let k = 0; k <= radial; k++) {
      const index = j * (radial + 1) + k;
      vertex.fromBufferAttribute(positions, index).sub(centre).multiplyScalar(taper).add(centre);
      positions.setXYZ(index, vertex.x, vertex.y, vertex.z);
    }
  }
  positions.needsUpdate = true;
  geometry.computeVertexNormals();
  return { geometry, tip: curve.getPointAt(1) };
}
