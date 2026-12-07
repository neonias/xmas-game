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

function prepareGrowth(mesh: Mesh) {
  const name = Array.isArray(mesh.material) ? '' : mesh.material.name;
  const joggers = name === 'Grey joggers';
  const jumper = name === 'Red penguin Christmas jumper (atlas)' || name === 'Long ombre hair';
  if (!joggers && !jumper) return false;
  const geometry = mesh.geometry;
  if (!geometry.morphAttributes.position?.length) {
    const positions = geometry.getAttribute('position');
    const delta = new Float32Array(positions.count * 3);
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i);
      const y = positions.getY(i);
      const z = positions.getZ(i);
      if (joggers) {
        const hips = MathUtils.smoothstep(y, 0.72, 0.86) * (1 - MathUtils.smoothstep(y, 0.95, 1.035));
        delta[i * 3] = x * hips * 0.26;
        delta[i * 3 + 2] = -0.084 * hips * (1 - MathUtils.smoothstep(z, -0.1, 0.015));
      } else {
        const chest = MathUtils.smoothstep(y, 1.06, 1.15) * (1 - MathUtils.smoothstep(y, 1.23, 1.36));
        const front =
          MathUtils.smoothstep(z, 0.015, 0.105) * (1 - MathUtils.smoothstep(Math.abs(x), 0.11, 0.195));
        delta[i * 3] = x * chest * front * 0.22;
        delta[i * 3 + 2] = chest * front * 0.09;
      }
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
