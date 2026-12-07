import { AnimationClip, AnimationMixer, Group, MathUtils, Mesh, Quaternion, Vector3 } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';

export class Neighbor extends Group {
  private readonly mixer;
  private readonly idle;
  private readonly walk;
  private readonly upper;
  private readonly lower;
  private readonly hand;
  private readonly upperOffset;
  private readonly lowerOffset;
  private readonly palmAxis;

  constructor({ scene, animations }: GLTF) {
    super();
    this.add(scene);
    scene.traverse((part) => {
      if (part instanceof Mesh) part.castShadow = true;
    });

    const namedBone = (name: string) => {
      const bone = scene.getObjectByName(name);
      if (!bone) throw new Error(`The neighbor model is missing the "${name}" bone.`);
      return bone;
    };
    this.upper = namedBone('LeftUpperArm');
    this.lower = namedBone('LeftLowerArm');
    this.hand = namedBone('LeftHand');
    this.upperOffset = this.lower.position.clone();
    this.lowerOffset = this.hand.position.clone();
    this.palmAxis = namedBone('LeftHandEnd').position.clone().normalize();

    const namedClip = (name: string) => {
      const clip = AnimationClip.findByName(animations, name);
      if (!clip) throw new Error(`The neighbor model is missing the "${name}" animation.`);
      return clip;
    };
    this.mixer = new AnimationMixer(scene);
    this.idle = this.mixer.clipAction(namedClip('Idle')).play();
    this.walk = this.mixer.clipAction(namedClip('Walk')).play();
    this.walk.paused = true;
  }

  pose(dt: number, stride: number, pace: number, switchPosition: Vector3, press: number) {
    this.walk.time = ((stride / (2 * Math.PI)) % 1) * this.walk.getClip().duration;
    this.walk.setEffectiveWeight(pace);
    this.idle.setEffectiveWeight(1 - pace);
    this.mixer.update(dt);
    if (press <= 0) return;

    // Solve the arm in shoulder space, with the wrist just short of the switch.
    const shoulder = this.upper.parent!;
    const goal = shoulder.worldToLocal(switchPosition.clone()).sub(this.upper.position);
    const direction = goal.clone().normalize();
    const length1 = this.upperOffset.length();
    const length2 = this.lowerOffset.length();
    const distance = MathUtils.clamp(goal.length() - 0.105, 0.14, length1 + length2 - 0.008);
    const bend = new Vector3(0.6, -0.85, -0.18);
    bend.addScaledVector(direction, -bend.dot(direction)).normalize();
    const along = (length1 ** 2 + distance ** 2 - length2 ** 2) / (2 * distance);
    const elbow = direction
      .clone()
      .multiplyScalar(along)
      .addScaledVector(bend, Math.sqrt(length1 ** 2 - along ** 2));
    const aimUpper = new Quaternion().setFromUnitVectors(
      this.upperOffset.clone().normalize(),
      elbow.clone().normalize(),
    );
    const forearm = direction
      .clone()
      .multiplyScalar(distance)
      .sub(elbow)
      .applyQuaternion(aimUpper.clone().invert());
    const aimLower = new Quaternion().setFromUnitVectors(
      this.lowerOffset.clone().normalize(),
      forearm.normalize(),
    );
    const handDirection = direction.applyQuaternion(aimUpper.clone().multiply(aimLower).invert());
    const aimHand = new Quaternion().setFromUnitVectors(this.palmAxis, handDirection);
    this.upper.quaternion.slerp(aimUpper, press);
    this.lower.quaternion.slerp(aimLower, press);
    this.hand.quaternion.slerp(aimHand, press);
  }
}
