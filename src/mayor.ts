import { DoubleSide, Group, MathUtils, Mesh, PlaneGeometry, Vector3 } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { canvasMaterial, oval } from './art';
import { Neighbor } from './neighbor';
import type { Route } from './route';

type Phase = 'hidden' | 'jumping' | 'waiting' | 'flying' | 'lying';
const JUMP_TIME = 0.6;
const FLIGHT_TIME = 1.3;

/** A leaflet in the mayor's hand: his face and slogan, readable from the road. */
function leaflet() {
  const material = canvasMaterial(120, 160, (ctx) => {
    ctx.fillStyle = '#0e2440';
    ctx.fillRect(0, 0, 120, 160);
    ctx.fillStyle = '#ffd54a';
    ctx.font = 'bold 22px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('VOĽTE', 60, 40);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 18px Arial, sans-serif';
    ctx.fillText('ANDREJA', 60, 80);
    ctx.fillText('VANDER-', 60, 104);
    ctx.fillText('FLITA', 60, 128);
  });
  material.side = DoubleSide;
  return new Mesh(new PlaneGeometry(0.15, 0.2), material);
}

/**
 * The mayor's ambush beside the egg route: a bush, and the candidate inside it who jumps into the
 * road with a leaflet. Riders who keep to the middle get a leaflet; riders who don't send him flying.
 */
export class MayorAmbush extends Group {
  private readonly person: Neighbor;
  private readonly sheet = leaflet();
  private phase: Phase = 'hidden';
  private time = 0;
  private facing = 0;
  private readonly flightStart = new Vector3();
  private readonly flightAway = new Vector3();

  constructor(
    private readonly route: Route,
    private readonly spot: { at: number; bushLane: number; roadLane: number },
    model: GLTF,
    winter: boolean,
  ) {
    super();
    const bush = new Group();
    bush.position.copy(route.coord(spot.at, spot.bushLane).position);
    bush.position.y -= 0.25;
    this.add(bush);
    const leaves = [0x4e7a3a, 0x5d8a42, 0x466f35];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const r = i % 3 === 0 ? 0.2 : 0.75;
      oval(bush, leaves[i % 3], Math.cos(a) * r, 0.75 + (i % 2) * 0.25, Math.sin(a) * r, 0.85, 0.75, 0.85);
    }
    if (winter) {
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        oval(bush, 0xf2f6fa, Math.cos(a) * 0.5, 1.45, Math.sin(a) * 0.5, 0.55, 0.16, 0.55);
      }
    }
    bush.traverse((part) => {
      if (part instanceof Mesh) {
        part.castShadow = true;
        part.receiveShadow = true;
      }
    });
    this.person = new Neighbor(model);
    this.person.name = 'mayor';
    this.person.visible = false;
    this.add(this.person);
  }

  /** The point his speech bubble hangs from. */
  get speaker() {
    return this.person;
  }

  get out() {
    return this.phase !== 'hidden';
  }

  /** Back in the bush for a new ride. */
  reset() {
    this.phase = 'hidden';
    this.time = 0;
    this.person.visible = false;
    this.sheet.removeFromParent();
  }

  /** He jumps out of the bush into the road, towards a rider coming from `sign`. */
  jumpOut(sign: number) {
    this.phase = 'jumping';
    this.time = 0;
    this.person.visible = true;
    this.facing = this.route.coord(this.spot.at).yaw + (sign > 0 ? Math.PI : 0);
    const hand = this.person.getObjectByName('LeftHand');
    if (hand) {
      hand.add(this.sheet);
      this.sheet.position.set(0, 0.1, 0.03);
    }
  }

  /** The scooter caught him: off he goes in an arc into the field. */
  knockOver() {
    this.phase = 'flying';
    this.time = 0;
    this.flightStart.copy(this.person.position);
    this.flightAway.copy(this.route.coord(this.spot.at).side).multiplyScalar(-Math.sign(this.spot.bushLane) * 9);
    this.sheet.removeFromParent();
  }

  /** The rider got past with a leaflet pressed on them. */
  handOver() {
    this.sheet.removeFromParent();
  }

  update(dt: number) {
    if (this.phase === 'hidden') return;
    this.time += dt;
    const person = this.person;
    if (this.phase === 'jumping' || this.phase === 'waiting') {
      const t = Math.min(1, this.time / JUMP_TIME);
      if (this.phase === 'jumping' && t >= 1) this.phase = 'waiting';
      const lane = MathUtils.lerp(this.spot.bushLane, this.spot.roadLane, MathUtils.smoothstep(t, 0, 1));
      person.position.copy(this.route.coord(this.spot.at, lane).position);
      // A hop out of the bush, then standing on the road.
      person.position.y += Math.sin(Math.PI * t) * 0.6;
      person.rotation.set(0, this.facing, 0);
      this.reach(dt, this.phase === 'jumping' ? 0.7 : 0, 0.25 + Math.sin(this.time * 9) * 0.18, 1.75, 0.55);
      return;
    }
    if (this.phase === 'flying') {
      const t = Math.min(1, this.time / FLIGHT_TIME);
      person.position.copy(this.flightStart).addScaledVector(this.flightAway, t);
      person.position.y += 4 * t * (1 - t) * 3 - 0.13 * t;
      person.rotation.set(-t * Math.PI * 2.5, this.facing + t * 3, 0, 'YXZ');
      this.reach(dt, 0, 0.5, 1.9, 0);
      if (t >= 1) {
        this.phase = 'lying';
        this.time = 0;
      }
      return;
    }
    // Flat on his back in the grass, one arm raised to the sky.
    person.rotation.set(-Math.PI / 2, this.facing + 3, 0, 'YXZ');
    this.reach(dt, 0, 0.25, 1.9, 0.5 + Math.sin(this.time * 5) * 0.25);
  }

  /** Points his left hand at a spot given in his own frame. */
  private reach(dt: number, pace: number, x: number, y: number, z: number) {
    this.person.updateMatrixWorld(true);
    const target = this.person.localToWorld(new Vector3(x, y, z));
    this.person.pose(dt, this.time * 7, pace, target, 1);
  }
}
