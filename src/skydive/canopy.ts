import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  LineBasicMaterial,
  LineSegments,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  Vector3,
} from 'three';
import { box } from '../art';

export type CanopyState = 'packed' | 'open' | 'tangled' | 'collapsing';

const CELLS = 9;
const SPAN = 7.2;
const CHORD = 2.6;
/** Height of the canopy over the shoulders. */
const RISE = 5.2;

/**
 * A ram-air canopy: a row of cells on a gentle arc, with lines down to the shoulders. Its origin is
 * between the shoulders; it opens with `inflate`, and can tangle or slowly collapse.
 */
export class Canopy extends Group {
  state: CanopyState = 'packed';
  /** 0 packed, 1 fully open. */
  inflate = 0;
  /** How far a collapse has gone, 0–1. */
  collapse = 0;
  private readonly wing = new Group();
  private readonly cells: Mesh[] = [];
  private readonly lines: LineSegments;
  private readonly positions: Float32Array;
  private time = Math.random() * 10;

  constructor(color: string) {
    super();
    const main = new MeshStandardMaterial({ color: new Color(color), roughness: 0.6, side: 2 });
    const light = new MeshStandardMaterial({ color: 0xf6f3ea, roughness: 0.6, side: 2 });
    const dark = new MeshStandardMaterial({ color: new Color(color).multiplyScalar(0.6), roughness: 0.6, side: 2 });
    this.wing.position.y = RISE;
    this.add(this.wing);
    for (let i = 0; i < CELLS; i++) {
      const cell = box(this.wing, i % 2 ? light : main, 0, 0, 0, SPAN / CELLS + 0.02, 0.55, CHORD);
      this.cells.push(cell);
      // The leading edge is open: a dark band at the front of each cell.
      const mouth = box(this.wing, dark, 0, 0, 0, SPAN / CELLS * 0.85, 0.36, 0.04);
      cell.userData.mouth = mouth;
    }
    this.positions = new Float32Array(CELLS * 2 * 2 * 3);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(this.positions, 3));
    this.lines = new LineSegments(geometry, new LineBasicMaterial({ color: 0x3a3a3a, transparent: true, opacity: 0.7 }));
    this.lines.frustumCulled = false;
    this.add(this.lines);
    this.visible = false;
    this.traverse((part) => {
      if (part instanceof Mesh) part.castShadow = true;
    });
  }

  update(dt: number) {
    this.time += dt;
    const t = this.time;
    this.visible = this.state !== 'packed' && this.inflate > 0.01;
    if (!this.visible) return;
    const open = MathUtils.smoothstep(this.inflate, 0, 1);
    const tangled = this.state === 'tangled';
    if (this.state === 'collapsing') this.collapse = Math.min(1, this.collapse + dt * 0.22);
    const sag = this.collapse;
    // Spread along the arc: a tangled canopy is bunched up and twisted.
    const spread = (tangled ? 0.35 : 1 - sag * 0.55) * (0.25 + open * 0.75);
    const arc = 0.85;
    this.wing.position.y = RISE * (0.35 + open * 0.65) * (tangled ? 0.75 : 1 - sag * 0.25);
    this.wing.rotation.y = tangled ? t * 2.5 : Math.sin(t * 7) * sag * 0.2;
    this.wing.rotation.z = tangled ? Math.sin(t * 5) * 0.4 : Math.sin(t * 9) * sag * 0.15;
    for (const [i, cell] of this.cells.entries()) {
      const u = (i / (CELLS - 1) - 0.5) * 2;
      const angle = u * arc * spread;
      const radius = SPAN / (2 * arc) / Math.max(0.3, spread);
      const flutter = tangled ? Math.sin(t * 13 + i * 1.7) * 0.35 : Math.sin(t * 11 + i) * 0.12 * sag;
      cell.position.set(Math.sin(angle) * radius * spread, (Math.cos(angle) - 1) * radius * spread * 0.9 + flutter, flutter * 0.5);
      cell.rotation.set(tangled ? Math.sin(t * 6 + i) * 0.8 : sag * Math.sin(t * 8 + i) * 0.3, 0, -angle);
      const puff = tangled ? 0.45 : 1 - sag * 0.5;
      cell.scale.set((SPAN / CELLS + 0.02) * (0.4 + open * 0.6), 0.55 * open * puff, CHORD * (0.5 + open * 0.5) * (tangled ? 0.6 : 1));
      const mouth = cell.userData.mouth as Mesh;
      mouth.position.copy(cell.position).add(new Vector3(0, 0, (CHORD * (0.5 + open * 0.5)) / 2 + 0.03));
      mouth.rotation.copy(cell.rotation);
      mouth.scale.set(cell.scale.x * 0.85, cell.scale.y * 0.65, 0.04);
    }
    // Lines from the front and back of each cell to the shoulder on its side.
    let n = 0;
    for (const cell of this.cells) {
      const shoulder = new Vector3(Math.sign(cell.position.x) * 0.22, 0.05, 0);
      for (const z of [0.45, -0.45]) {
        const top = new Vector3(cell.position.x, cell.position.y - cell.scale.y / 2, z * cell.scale.z)
          .applyEuler(this.wing.rotation)
          .add(this.wing.position);
        this.positions.set([top.x, top.y, top.z, shoulder.x, shoulder.y, shoulder.z], n);
        n += 6;
      }
    }
    this.lines.geometry.attributes.position.needsUpdate = true;
  }
}

/** The small pack with the spare canopy, carried in one hand. */
export function reservePack(color: string) {
  const pack = new Group();
  box(pack, new MeshStandardMaterial({ color: new Color(color), roughness: 0.7 }), 0, 0, 0, 0.32, 0.22, 0.14);
  box(pack, 0x222222, 0, 0.12, 0, 0.12, 0.03, 0.04);
  pack.traverse((part) => {
    if (part instanceof Mesh) part.castShadow = true;
  });
  return pack;
}
