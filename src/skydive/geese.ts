import { ConeGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { box, drum, oval, rod } from '../art';

/** One goose, about twice the real size so it can be seen in time. Faces +z. */
function goose() {
  const g = new Group();
  oval(g, 0x8a7a66, 0, 0, 0, 0.22, 0.18, 0.45);
  oval(g, 0xe9e4da, 0, -0.06, -0.05, 0.17, 0.12, 0.3);
  rod(g, 0x1e1e1e, [0, 0.05, 0.35], [0, 0.12, 0.75], 0.06);
  oval(g, 0x1e1e1e, 0, 0.14, 0.8, 0.08, 0.08, 0.11);
  oval(g, 0xf4f1ea, 0, 0.11, 0.8, 0.083, 0.04, 0.06);
  oval(g, 0xd98d2a, 0, 0.13, 0.92, 0.03, 0.025, 0.07);
  oval(g, 0x3a3530, 0, 0.02, -0.48, 0.12, 0.05, 0.12);
  const wings: Group[] = [];
  for (const side of [-1, 1]) {
    const wing = new Group();
    wing.position.set(side * 0.18, 0.06, 0.05);
    box(wing, 0x6f6252, side * 0.45, 0, 0, 0.9, 0.04, 0.36);
    box(wing, 0x3d342b, side * 0.95, 0, -0.05, 0.25, 0.03, 0.28);
    g.add(wing);
    wings.push(wing);
  }
  g.userData.wings = wings;
  g.scale.setScalar(2);
  g.traverse((part) => {
    if (part instanceof Mesh) part.castShadow = true;
  });
  return g;
}

const hatCone = new ConeGeometry(0.1, 0.3, 10);
const hatRed = new MeshStandardMaterial({ color: 0xc8202a, roughness: 0.8 });

/** A Santa hat for the leader, sitting on the head of a goose (before its scale), its tip flopping back. */
function santaHat() {
  const hat = new Group();
  hat.position.set(0, 0.2, 0.79);
  hat.rotation.x = -0.35;
  drum(hat, 0xf6f4ef, 0, 0, 0, 0.1, 0.05);
  const cone = new Mesh(hatCone, hatRed);
  cone.position.set(0, 0.11, -0.08);
  cone.rotation.x = -0.75;
  hat.add(cone);
  oval(hat, 0xf6f4ef, 0, 0.22, -0.19, 0.045, 0.045, 0.045);
  return hat;
}

/** Seven geese in a V. The flock flies along its own +z. */
export class GooseFlock extends Group {
  readonly geese: Group[] = [];
  readonly velocity = new Vector3();
  /** Set once this flock has hit a jumper, so it hits only once. */
  hit = false;
  private time = Math.random() * 5;

  constructor() {
    super();
    for (let i = 0; i < 7; i++) {
      const bird = goose();
      const row = Math.ceil(i / 2);
      const side = i === 0 ? 0 : i % 2 ? -1 : 1;
      bird.position.set(side * row * 3.2, Math.sin(i) * 0.4, -row * 3);
      // The leader dresses for Christmas.
      if (i === 0) bird.add(santaHat());
      this.add(bird);
      this.geese.push(bird);
    }
  }

  update(dt: number) {
    this.time += dt;
    this.position.addScaledVector(this.velocity, dt);
    for (const [i, bird] of this.geese.entries()) {
      const flap = Math.sin(this.time * 7 + i * 0.7) * 0.6;
      const [left, right] = bird.userData.wings as Group[];
      left.rotation.z = -flap;
      right.rotation.z = flap;
    }
  }

  /** The nearest goose to a point, as a distance. */
  nearest(point: Vector3) {
    let best = Infinity;
    const at = new Vector3();
    for (const bird of this.geese) {
      bird.getWorldPosition(at);
      best = Math.min(best, at.distanceTo(point));
    }
    return best;
  }
}
