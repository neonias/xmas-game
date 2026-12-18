import {
  AnimationClip,
  AnimationMixer,
  Bone,
  Float32BufferAttribute,
  Group,
  MathUtils,
  Mesh,
  Vector3,
} from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { aimArm } from './arm-pose';

const forward = new Vector3(0, 0, 1);

// The egg handoff makes the sister's bust and bottom grow. Rounded bulges move every part of the body
// together (skin, clothes and hair), so nothing separates, and they work for each sister model. They fade
// with distance, so hanging arms and hands barely move.
const BUST = 0.27;
const BOTTOM = 0.25;
const bulges = [-1, 1].flatMap((side) => [
  // Centre of the bulge, the point it swells away from, its reach and peak.
  { center: new Vector3(side * 0.085, 1.2, 0.08), origin: new Vector3(side * 0.06, 1.19, -0.05), reach: 0.1, peak: BUST },
  { center: new Vector3(side * 0.085, 0.9, -0.08), origin: new Vector3(side * 0.05, 0.92, 0.03), reach: 0.12, peak: BOTTOM },
]);
function prepareGrowth(mesh: Mesh) {
  const geometry = mesh.geometry;
  if (!geometry.morphAttributes.position?.length) {
    const positions = geometry.getAttribute('position');
    const delta = new Float32Array(positions.count * 3);
    const p = new Vector3(),
      push = new Vector3(),
      direction = new Vector3();
    for (let i = 0; i < positions.count; i++) {
      p.fromBufferAttribute(positions, i);
      push.set(0, 0, 0);
      for (const { center, origin, reach, peak } of bulges) {
        const weight = Math.exp(-p.distanceToSquared(center) / (reach * reach));
        if (weight < 1e-3) continue;
        push.addScaledVector(direction.subVectors(p, origin).normalize(), peak * weight);
      }
      delta.set([push.x, push.y, push.z], i * 3);
    }
    const growth = new Float32BufferAttribute(delta, 3);
    growth.name = 'Egg handoff';
    geometry.morphAttributes.position = [growth];
    geometry.morphTargetsRelative = true;
  }
  mesh.updateMorphTargets();
  return true;
}

export class Sister extends Group {
  readonly homePosition = new Vector3();
  private readonly mixer;
  private readonly idle;
  private readonly walk;
  private readonly arms;
  private readonly head;
  private readonly chest;
  private readonly animatedPose;
  private readonly clothes: Mesh[] = [];

  constructor({ scene, animations }: GLTF) {
    super();
    const model = clone(scene);
    this.add(model);
    const bone = (name: string) => {
      const part = model.getObjectByName(name);
      if (!(part instanceof Bone)) throw new Error(`The sister model is missing the "${name}" bone.`);
      return part;
    };
    this.head = bone('Head');
    this.chest = bone('Chest');
    this.arms = (['Right', 'Left'] as const).map((side, i) => ({
      upper: bone(`${side}UpperArm`),
      lower: bone(`${side}LowerArm`),
      hand: bone(`${side}Hand`),
      fingers: bone(`${side}Middle1`).position.clone().normalize(),
      side: i === 0 ? -1 : 1,
    }));
    this.animatedPose = [
      this.head,
      this.chest,
      ...this.arms.flatMap(({ upper, lower, hand }) => [upper, lower, hand]),
    ].map((bone) => ({ bone, rotation: bone.quaternion.clone() }));
    model.traverse((part) => {
      if (!(part instanceof Mesh)) return;
      part.castShadow = true;
      if (prepareGrowth(part)) this.clothes.push(part);
    });
    this.mixer = new AnimationMixer(model);
    const action = (name: string) => {
      const clip = AnimationClip.findByName(animations, name);
      if (!clip) throw new Error(`The sister model is missing the "${name}" animation.`);
      return this.mixer.clipAction(clip).play();
    };
    this.idle = action('Idle');
    this.walk = action('Walk');
    this.walk.paused = true;
    this.pose(0);
  }

  pose(
    dt: number,
    stride = 0,
    pace = 0,
    growth = 0,
    handoff?: {
      basket: Vector3;
      reach: number;
      lift: number;
      bite: number;
      chew: number;
    },
  ) {
    this.walk.time = ((stride / (2 * Math.PI)) % 1) * this.walk.getClip().duration;
    this.walk.setEffectiveWeight(pace);
    this.idle.setEffectiveWeight(1 - pace);
    for (const { bone, rotation } of this.animatedPose) bone.quaternion.copy(rotation);
    this.mixer.update(dt);
    for (const { bone, rotation } of this.animatedPose) rotation.copy(bone.quaternion);
    for (const fabric of this.clothes) fabric.morphTargetInfluences![0] = growth;
    if (!handoff || handoff.reach <= 0) return;

    const { basket, reach, lift, bite, chew } = handoff;
    this.chest.rotateX(0.13 * reach * (1 - lift));
    this.head.rotateX(0.1 * bite + 0.045 * chew);
    const mouth = this.worldToLocal(this.head.localToWorld(new Vector3(0.018, 0.004, 0.11)));
    for (const arm of this.arms) {
      const isEating = arm.side > 0;
      const center = basket.clone().add(new Vector3(arm.side * 0.117, 0.047, 0.008));
      if (isEating) center.lerp(mouth, bite);
      const fingers = forward
        .clone()
        .lerp(new Vector3(-0.65, 0.5, 0.4).normalize(), isEating ? bite : 0)
        .normalize();
      const direction = this.localToWorld(center.clone().add(fingers))
        .sub(this.localToWorld(center.clone()))
        .normalize();
      aimArm(
        arm,
        this.localToWorld(center.clone().addScaledVector(fingers, -0.077)),
        this.localToWorld(new Vector3(arm.side * 0.47, 0.95, -0.13)),
        direction,
        reach,
      );
    }
  }

  eggGrip(target: Vector3) {
    const arm = this.arms[1];
    target.copy(arm.fingers).multiplyScalar(0.085);
    return this.worldToLocal(arm.hand.localToWorld(target)).add(new Vector3(-0.012, 0.023, 0.016));
  }
}
