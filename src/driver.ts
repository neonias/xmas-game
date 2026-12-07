import {
  AnimationClip,
  AnimationMixer,
  Bone,
  BoxGeometry,
  Group,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  Vector3,
} from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { box, fuelCanister, helmet } from './art';
import { rucksack, tapeRoll, wrench } from './repair-art';
import type { OnFoot, Repair } from './ride';

type Arm = {
  upper: Bone;
  lower: Bone;
  hand: Bone;
  fingers: Vector3;
  side: number;
};

const down = new Vector3(0, -1, 0);
const forward = new Vector3(0, 0, 1);

export class Driver extends Group {
  private readonly mixer;
  private readonly idle;
  private readonly walk;
  private readonly ride;
  private readonly head;
  private readonly spine;
  private readonly chest;
  private readonly hips;
  private readonly arms;
  private readonly legs;
  private readonly animationPose;
  private readonly face: Mesh[] = [];
  private readonly headgear = helmet();
  private readonly canister = fuelCanister();
  private readonly wrench = wrench();
  private readonly tape = tapeRoll();
  private readonly strip = box(this, 0xc3cbd1, 0, 0, 0, 1, 1, 1);
  private readonly cake = new Mesh(
    new BoxGeometry(0.11, 0.063, 0.08),
    new MeshStandardMaterial({ color: 0xbf7c3b }),
  );

  constructor({ scene, animations }: GLTF) {
    super();
    this.name = 'Driver';
    this.add(scene, this.canister, this.wrench, this.tape, this.cake);
    const bone = (name: string) => {
      const part = scene.getObjectByName(name);
      if (!(part instanceof Bone)) throw new Error(`The driver model is missing the "${name}" bone.`);
      return part;
    };
    this.head = bone('Head');
    this.hips = bone('Hips');
    this.spine = bone('Spine');
    this.chest = bone('Chest');
    this.arms = (['Right', 'Left'] as const).map((side, i) => ({
      upper: bone(`${side}UpperArm`),
      lower: bone(`${side}LowerArm`),
      hand: bone(`${side}Hand`),
      fingers: bone(`${side}Middle1`).position.clone().normalize(),
      side: i === 0 ? -1 : 1,
    }));
    this.legs = (['Right', 'Left'] as const).map((side) => ({
      upper: bone(`${side}UpperLeg`),
      lower: bone(`${side}LowerLeg`),
      foot: bone(`${side}Foot`),
    }));
    this.animationPose = [
      this.hips,
      this.spine,
      this.chest,
      this.head,
      ...this.arms.flatMap(({ upper, lower, hand }) => [upper, lower, hand]),
      ...this.legs.flatMap(({ upper, lower, foot }) => [upper, lower, foot]),
    ].map((bone) => ({ bone, position: bone.position.clone(), rotation: bone.quaternion.clone() }));
    const pack = rucksack();
    pack.position.set(0, -0.035, -0.139);
    this.chest.add(pack);
    this.headgear.position.set(0, 0.058, 0.01);
    this.headgear.scale.set(1.09, 1.08, 1.12);
    this.head.add(this.headgear);
    this.traverse((part) => {
      if (!(part instanceof Mesh)) return;
      part.castShadow = true;
      part.receiveShadow = true;
      if (!Array.isArray(part.material) && part.material.name === 'Face and hair (photo)')
        this.face.push(part);
    });
    this.setHelmet(false);
    this.mixer = new AnimationMixer(scene);
    const action = (name: string) => {
      const clip = AnimationClip.findByName(animations, name);
      if (!clip) throw new Error(`The driver model is missing the "${name}" animation.`);
      return this.mixer.clipAction(clip).play();
    };
    this.idle = action('Idle');
    this.walk = action('Walk');
    this.ride = action('Ride');
    this.walk.paused = true;
    this.pose(0, null, null, false);
  }

  setHelmet(wearingHelmet: boolean) {
    this.headgear.visible = wearingHelmet;
    for (const mesh of this.face) mesh.visible = !wearingHelmet;
  }

  private aimArm(arm: Arm, wrist: Vector3, pole: Vector3, palm?: Vector3) {
    const { upper, lower, hand } = arm;
    const frame = upper.parent!;
    const goal = frame.worldToLocal(wrist.clone()).sub(upper.position);
    const axis = goal.clone().normalize();
    const length1 = lower.position.length();
    const length2 = hand.position.length();
    const distance = MathUtils.clamp(goal.length(), 0.1, length1 + length2 - 0.004);
    const bend = frame.worldToLocal(pole.clone()).sub(upper.position);
    bend.addScaledVector(axis, -bend.dot(axis)).normalize();
    const along = (length1 ** 2 + distance ** 2 - length2 ** 2) / (2 * distance);
    const elbow = axis
      .clone()
      .multiplyScalar(along)
      .addScaledVector(bend, Math.sqrt(length1 ** 2 - along ** 2));
    upper.quaternion.setFromUnitVectors(lower.position.clone().normalize(), elbow.clone().normalize());
    const forearm = axis
      .multiplyScalar(distance)
      .sub(elbow)
      .applyQuaternion(upper.quaternion.clone().invert());
    lower.quaternion.setFromUnitVectors(hand.position.clone().normalize(), forearm.normalize());
    const parentRotation = lower.getWorldQuaternion(new Quaternion()).invert();
    if (palm) {
      hand.quaternion.setFromUnitVectors(arm.fingers, palm.clone().applyQuaternion(parentRotation));
    }
  }

  private grip(arm: Arm, center: Vector3, fingers = down) {
    const wrist = center.clone().addScaledVector(fingers, -0.08);
    const pole = new Vector3(arm.side * 0.53, 0.93, -0.14);
    const direction = this.localToWorld(center.clone().add(fingers))
      .sub(this.localToWorld(center.clone()))
      .normalize();
    this.aimArm(arm, this.localToWorld(wrist), this.localToWorld(pole), direction);
    return this.worldToLocal(arm.hand.localToWorld(arm.fingers.clone().multiplyScalar(0.08)));
  }

  followHandlebar(handlebar: Object3D) {
    for (const arm of this.arms) {
      const palm = arm.hand.getWorldQuaternion(new Quaternion());
      const target = handlebar.localToWorld(new Vector3(arm.side * 0.272, 0.005, -0.105));
      this.aimArm(arm, target, this.localToWorld(new Vector3(arm.side * 0.7, 0.85, -0.25)));
      arm.hand.quaternion.copy(arm.lower.getWorldQuaternion(new Quaternion()).invert().multiply(palm));
    }
  }

  pose(dt: number, foot: OnFoot | null, repair: Repair | null, carryingFuel: boolean) {
    const step = foot ? MathUtils.smoothstep(foot.transition, 0, 1) : 0;
    const rise = !foot ? 0 : foot.mode === 'dismounting' ? step : foot.mode === 'mounting' ? 1 - step : 1;
    const pace = (foot?.pace ?? 0) * rise;
    this.ride.setEffectiveWeight(1 - rise);
    this.walk.setEffectiveWeight(pace);
    this.idle.setEffectiveWeight(rise - pace);
    this.walk.time = (((foot?.stride ?? 0) / (2 * Math.PI)) % 1) * this.walk.getClip().duration;
    // Three skips unchanged animation tracks. Restore the last clip pose before adding procedural offsets.
    for (const { bone, position, rotation } of this.animationPose) {
      bone.position.copy(position);
      bone.quaternion.copy(rotation);
    }
    this.mixer.update(dt);
    for (const { bone, position, rotation } of this.animationPose) {
      position.copy(bone.position);
      rotation.copy(bone.quaternion);
    }
    this.cake.visible = false;
    this.canister.visible = carryingFuel && !repair && foot?.mode === 'walking';
    this.wrench.visible = this.tape.visible = this.strip.visible = false;

    const [right, left] = this.arms;
    if (this.canister.visible) {
      const grip = this.grip(right, new Vector3(-0.25, 0.79, 0.12));
      this.canister.position.copy(grip).add(new Vector3(-0.015, -0.212, 0.016));
    }
    if (!repair || repair.progress < 0.09) return;
    const p = repair.progress;
    const use = MathUtils.smoothstep(p, 0.22, 0.44);
    const release = MathUtils.smoothstep(p, 0.86, 1);
    const working = p > 0.17 && p < 0.94;
    const stored = new Vector3(0.27, 1.19, -0.26);
    if (repair.damage === 'wheel') {
      const crouch = MathUtils.smoothstep(p, 0.23, 0.43) * (1 - MathUtils.smoothstep(p, 0.82, 0.99));
      this.hips.position.y -= crouch * 0.48;
      this.spine.rotateX(crouch * 0.19);
      for (const { upper, lower, foot } of this.legs) {
        upper.rotateX(-crouch * 1.2);
        lower.rotateX(crouch * 2.25);
        foot.rotateX(-crouch * 1.05);
      }
      const turn =
        Math.sin((p - 0.47) * 45) *
        MathUtils.smoothstep(p, 0.43, 0.52) *
        (1 - MathUtils.smoothstep(p, 0.76, 0.84));
      const target = stored
        .lerp(new Vector3(0.055, 0.45 + turn * 0.055, 0.37), use)
        .lerp(new Vector3(0.27, 0.82, 0.02), release);
      const hand = this.grip(left, target, forward);
      this.wrench.visible = working;
      this.wrench.position.copy(hand);
      this.wrench.rotation.set(-1.07, 0, turn * 0.58);
      this.grip(right, new Vector3(-0.22, 0.81 - crouch * 0.2, crouch * 0.26));
      return;
    }

    const roll = stored.set(-0.25, 1.16, -0.25).lerp(new Vector3(-0.17, 1.19, 0.32), use);
    const pull = MathUtils.smoothstep(p, 0.39, 0.59);
    const press = MathUtils.smoothstep(p, 0.6, 0.81);
    const end = new Vector3(-0.12 + pull * 0.38, 1.17 + pull * 0.08, 0.27 + pull * 0.08);
    end.lerp(new Vector3(0.06 - press * 0.21, 1.29, 0.51), press);
    const rollHand = this.grip(right, roll.lerp(new Vector3(-0.26, 0.81, 0.02), release), forward);
    const tapeHand = this.grip(left, end.lerp(new Vector3(0.26, 0.81, 0.02), release), forward);
    this.tape.position.copy(rollHand);
    this.tape.visible = working;
    this.strip.visible = working && p >= 0.4 && p < 0.81;
    if (this.strip.visible) {
      const span = tapeHand.clone().sub(rollHand);
      this.strip.position.copy(rollHand).lerp(tapeHand, 0.5);
      this.strip.quaternion.setFromUnitVectors(down, span.clone().normalize());
      this.strip.scale.set(0.039, span.length(), 0.007);
    }
  }

  eatCake(time: number, homemade: boolean) {
    const bite = MathUtils.smoothstep(time, 0.1, 0.74);
    const reaction = MathUtils.smoothstep(time, 0.94, 1.48) * (1 - MathUtils.smoothstep(time, 2.57, 3.04));
    const [right, left] = this.arms;
    if (homemade) {
      const bow = reaction * (0.32 + Math.sin(time * 13) * 0.042);
      this.spine.rotateX(bow * 0.53);
      this.chest.rotateX(bow * 0.47);
      this.head.rotateX(bow * 0.23);
    }
    const mouth = this.worldToLocal(this.head.localToWorld(new Vector3(0.026, 0.013, 0.13)));
    const belly = new Vector3(
      0.018 + Math.sin(time * 10) * 0.048,
      1.113 + Math.cos(time * 10) * 0.032,
      0.132,
    );
    const wrist = new Vector3(0.26, 0.82, 0.035);
    const target = new Vector3(0.24, 1.13, 0.25)
      .lerp(mouth, bite)
      .lerp(wrist, MathUtils.smoothstep(time, 0.93, 1.3))
      .lerp(homemade ? mouth : belly, reaction);
    const fingers = new Vector3(-0.54, 0.34, 0.64).normalize();
    const grip = this.grip(left, target, fingers);
    this.grip(
      right,
      new Vector3(-0.25, 0.88, 0.03).lerp(new Vector3(-0.14, 0.92, 0.16), homemade ? reaction : 0),
    );
    this.cake.visible = time < 0.91;
    this.cake.position.copy(grip).add(new Vector3(-0.014, 0.04, 0.023));
    this.cake.material.color.setHex(homemade ? 0x86a24d : 0xbf7c3b);
  }
}
