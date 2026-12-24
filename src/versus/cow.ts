import { Group, Mesh } from 'three';
import { drum, oval, rod } from '../art';

/** A black-and-white cow that ambles across the road. Faces +Z; about 2.2 m long. */
export class Cow extends Group {
  private readonly head = new Group();
  private readonly tail = new Group();
  private readonly legs: { root: Group; phase: number }[] = [];

  constructor() {
    super();
    this.name = 'Krava';
    const white = 0xf3f0e8,
      black = 0x1d1c1e,
      pink = 0xe6a5a6,
      horn = 0xe9dfc4,
      hoof = 0x2b2622;
    const body = new Group();
    body.position.y = 1.0;
    this.add(body);
    oval(body, white, 0, 0, 0, 0.42, 0.42, 0.98);
    oval(body, white, 0, 0.05, 0.62, 0.38, 0.4, 0.42);
    oval(body, white, 0, 0.04, -0.7, 0.4, 0.4, 0.38);
    // Black patches on both flanks and the back.
    for (const [x, y, z, w, h, d] of [
      [0.34, 0.08, 0.25, 0.12, 0.3, 0.34],
      [-0.33, -0.02, -0.35, 0.13, 0.28, 0.4],
      [0.3, -0.05, -0.62, 0.14, 0.24, 0.22],
      [-0.31, 0.12, 0.55, 0.13, 0.22, 0.24],
      [0.05, 0.38, -0.1, 0.24, 0.1, 0.3],
    ]) {
      oval(body, black, x, y, z, w, h, d);
    }
    // Udder.
    oval(body, pink, 0, -0.42, -0.5, 0.16, 0.12, 0.18);
    for (const x of [-0.06, 0.06]) for (const z of [-0.56, -0.44]) drum(body, pink, x, -0.55, z, 0.022, 0.08);
    // Head on a short neck.
    this.head.position.set(0, 1.18, 1.0);
    this.add(this.head);
    oval(this.head, white, 0, 0, 0.12, 0.2, 0.24, 0.3);
    oval(this.head, black, 0, 0.12, 0.08, 0.17, 0.12, 0.2);
    oval(this.head, pink, 0, -0.1, 0.38, 0.17, 0.12, 0.12);
    for (const x of [-0.06, 0.06]) oval(this.head, 0x4a2f30, x, -0.08, 0.49, 0.02, 0.02, 0.01);
    for (const side of [-1, 1]) {
      oval(this.head, 0x0f0f10, side * 0.13, 0.08, 0.26, 0.035, 0.04, 0.03);
      const ear = oval(this.head, black, side * 0.26, 0.1, 0.02, 0.14, 0.05, 0.08);
      ear.rotation.z = side * -0.3;
      rod(this.head, horn, [side * 0.12, 0.2, 0.02], [side * 0.22, 0.3, 0.06], 0.03, true);
    }
    // Legs: thigh and shin in one, with a hoof.
    for (const [x, z, phase] of [
      [-0.24, 0.62, 0],
      [0.24, 0.62, Math.PI],
      [-0.24, -0.62, Math.PI],
      [0.24, -0.62, 0],
    ]) {
      const root = new Group();
      root.position.set(x, 0.92, z);
      rod(root, white, [0, 0, 0], [0, -0.5, 0], 0.09, true);
      rod(root, x < 0 && z > 0 ? black : white, [0, -0.5, 0], [0, -0.86, 0.02], 0.06);
      drum(root, hoof, 0, -0.89, 0.02, 0.065, 0.07);
      this.add(root);
      this.legs.push({ root, phase });
    }
    this.tail.position.set(0, 1.25, -1.05);
    rod(this.tail, white, [0, 0, 0], [0, -0.7, -0.08], 0.025);
    oval(this.tail, black, 0, -0.74, -0.08, 0.05, 0.1, 0.05);
    this.add(this.tail);
    this.traverse((node) => {
      if (node instanceof Mesh) node.castShadow = true;
    });
  }

  /** Walking (`pace` 1) or standing and chewing (`pace` 0); `nod` lowers the head further (pushing with it, radians). */
  animate(time: number, pace: number, nod = 0) {
    for (const { root, phase } of this.legs) root.rotation.x = Math.sin(time * 5 + phase) * 0.4 * pace;
    this.head.rotation.x = 0.15 + Math.sin(time * 5) * 0.06 * pace + Math.max(0, 1 - pace) * 0.35 + nod;
    this.head.rotation.y = (1 - pace) * Math.sin(time * 0.7) * 0.3;
    this.tail.rotation.z = Math.sin(time * 2.3) * 0.35;
  }
}
