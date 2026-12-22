import {
  AmbientLight,
  AnimationClip,
  AnimationMixer,
  Bone,
  BoxGeometry,
  Color,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  MathUtils,
  Matrix4,
  Mesh,
  TorusGeometry,
  MeshStandardMaterial,
  Object3D,
  OrthographicCamera,
  Quaternion,
  Scene,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { box, drum, fuelCanister, helmet, oval } from './art';
import { hayBale } from './versus/village-folk';
import { aimArm, type ArmBones } from './arm-pose';
import { cakeMaggot } from './cake-art';
import type { DriverId } from './driver-options';
import { pikachuCap } from './pikachu-cap';
import { rucksack, tapeRoll, wrench } from './repair-art';
import type { OnFoot, Repair } from './ride';

type Arm = ArmBones & { side: number };

const down = new Vector3(0, -1, 0);
const forward = new Vector3(0, 0, 1);
const up = new Vector3(0, 1, 0);
const standing: OnFoot = {
  mode: 'walking', at: 0, lane: 0, facing: 0, pace: 0, stride: 0, transition: 1,
  fromAt: 0, fromLane: 0, fromFacing: 0,
};

/** A cartoon sword for the moat fight; the hand holds it at the origin, the blade points along +y. */
function sword() {
  const tool = new Group();
  const outline = new Shape();
  outline.moveTo(-0.03, 0);
  outline.lineTo(-0.027, 0.47);
  outline.lineTo(0, 0.56);
  outline.lineTo(0.027, 0.47);
  outline.lineTo(0.03, 0);
  outline.closePath();
  const steel = new MeshStandardMaterial({ color: 0xdfe6ea, metalness: 0.55, roughness: 0.28 });
  const bladeGeometry = new ExtrudeGeometry(outline, {
    depth: 0.006, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1,
  });
  bladeGeometry.translate(0, 0.07, -0.003);
  tool.add(new Mesh(bladeGeometry, steel));
  // The fuller down the middle of both faces.
  for (const side of [-1, 1]) box(tool, 0xa9b4ba, 0, 0.3, side * 0.0075, 0.009, 0.4, 0.002);
  const gold = new MeshStandardMaterial({ color: 0xd8a93b, metalness: 0.6, roughness: 0.35 });
  box(tool, gold, 0, 0.06, 0, 0.16, 0.022, 0.032);
  for (const side of [-1, 1]) oval(tool, gold, side * 0.083, 0.06, 0, 0.016, 0.016, 0.016);
  drum(tool, 0x5a3520, 0, 0, 0, 0.017, 0.1);
  for (const y of [-0.03, 0, 0.03]) drum(tool, 0x3e2414, 0, y, 0, 0.0185, 0.008);
  oval(tool, gold, 0, -0.062, 0, 0.024, 0.024, 0.024);
  return tool;
}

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
  private readonly portraitModel;
  private portraitUrl?: string;
  private readonly face: Mesh[] = [];
  private readonly headgear;
  private readonly pack: Group;
  private readonly canister = fuelCanister();
  /** A small bale carried instead of the canister, for the unicorn. */
  private readonly hay = (() => {
    const bale = hayBale();
    bale.scale.setScalar(0.3);
    return bale;
  })();
  /** What the driver carries back from the fuel stop: hay for the unicorn, else the canister. */
  carryHay = false;
  private readonly wrench = wrench();
  private readonly tape = tapeRoll();
  private readonly machete = sword();
  private readonly strip = box(this, 0xc3cbd1, 0, 0, 0, 1, 1, 1);
  private readonly cake = new Mesh(
    new BoxGeometry(0.11, 0.063, 0.08),
    new MeshStandardMaterial({ color: 0xbf7c3b }),
  );
  private readonly spoiledCrumbs = new Group();
  private readonly cup = new Group();
  private readonly donut = new Group();
  private readonly donutFrosting = new Mesh(
    new TorusGeometry(0.045, 0.02, 8, 18),
    new MeshStandardMaterial({ color: 0xf58fc0, roughness: 0.4 }),
  );
  private readonly cupDrink = drum(this.cup, new MeshStandardMaterial({ color: 0x4b2618 }), 0, 0.085, 0, 0.036, 0.004);

  constructor(asset: GLTF, id: DriverId) {
    super();
    this.name = 'Driver';
    const { animations } = asset;
    const scene = clone(asset.scene);
    this.portraitModel = clone(asset.scene);
    this.add(scene, this.canister, this.hay, this.wrench, this.tape, this.cake, this.machete);
    this.cake.add(this.spoiledCrumbs);
    this.add(this.cup, this.donut);
    const dough = new Mesh(new TorusGeometry(0.045, 0.02, 8, 18), new MeshStandardMaterial({ color: 0xd6964a }));
    this.donut.add(dough, this.donutFrosting);
    this.donutFrosting.position.y = 0.008;
    this.donutFrosting.scale.set(1.02, 1.02, 0.6);
    this.donut.rotation.x = 1.2;
    drum(this.cup, 0xb92b2f, 0, 0.045, 0, 0.042, 0.09);
    const handle = drum(this.cup, 0xb92b2f, 0.048, 0.05, 0, 0.012, 0.05);
    handle.rotation.z = 0.2;
    oval(this.spoiledCrumbs, 0x668271, -0.024, 0.031, 0.013, 0.025, 0.004, 0.021);
    oval(this.spoiledCrumbs, 0x304335, 0.023, 0.031, -0.012, 0.02, 0.004, 0.018);
    const maggot = cakeMaggot();
    maggot.scale.setScalar(0.33);
    maggot.position.set(-0.002, 0.035, 0.006);
    maggot.rotation.y = -0.5;
    this.spoiledCrumbs.add(maggot);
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
    this.pack = pack;
    this.headgear = id === 'janka' ? pikachuCap() : helmet();
    if (id !== 'janka') {
      this.headgear.position.set(0, 0.058, 0.01);
      this.headgear.scale.set(1.09, 1.08, 1.12);
    }
    this.head.add(this.headgear);
    this.traverse((part) => {
      if (!(part instanceof Mesh)) return;
      part.castShadow = part.parent !== this.headgear ||
        !(part.material instanceof MeshStandardMaterial && part.material.transparent);
      part.receiveShadow = true;
      if (id !== 'janka' && !Array.isArray(part.material) && part.material.name === 'Face and hair (photo)')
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

  /** Standing still: the base for poses built in code, such as the skydive's. */
  standPose(dt: number) {
    this.pose(dt, standing, null, false);
  }

  /** The bones, for poses built in code (the skydive). Start each frame from `standPose`. */
  get skeleton() {
    return { hips: this.hips, spine: this.spine, chest: this.chest, head: this.head, arms: this.arms, legs: this.legs };
  }

  /** Shows or hides the rucksack on the back (a costume with a cape hides it). */
  setRucksack(visible: boolean) {
    this.pack.visible = visible;
  }

  portrait(renderer: WebGLRenderer) {
    if (this.portraitUrl) return this.portraitUrl;
    const size = 200;
    const stage = new Scene();
    const camera = new OrthographicCamera(-0.33, 0.33, 0.33, -0.33, 0.05, 6);
    stage.add(this.portraitModel);
    const head = this.portraitModel.getObjectByName('Head')!.getWorldPosition(new Vector3());
    const focus = head.add(new Vector3(0, -0.095, 0));
    camera.position.copy(focus).add(new Vector3(0.6, 0.15, 2.5));
    camera.lookAt(focus);
    const key = new DirectionalLight(0xffedcd, 2.5);
    key.position.set(-2, 4, 4);
    stage.add(key, new AmbientLight(0xf6f5eb, 1.65));

    const target = new WebGLRenderTarget(size, size);
    target.texture.colorSpace = SRGBColorSpace;
    const previous = renderer.getRenderTarget();
    const clearColor = renderer.getClearColor(new Color());
    const clearAlpha = renderer.getClearAlpha();
    try {
      renderer.setRenderTarget(target);
      renderer.setClearColor(0, 0);
      renderer.render(stage, camera);
      const pixels = new Uint8Array(size * size * 4);
      renderer.readRenderTargetPixels(target, 0, 0, size, size, pixels);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext('2d')!;
      const image = ctx.createImageData(size, size);
      for (let y = 0; y < size; y++) {
        const row = (size - y - 1) * size * 4;
        image.data.set(pixels.subarray(row, row + size * 4), y * size * 4);
      }
      ctx.putImageData(image, 0, 0);
      this.portraitUrl = canvas.toDataURL();
      return this.portraitUrl;
    } finally {
      renderer.setRenderTarget(previous);
      renderer.setClearColor(clearColor, clearAlpha);
      this.portraitModel.removeFromParent();
      target.dispose();
    }
  }

  private grip(arm: Arm, center: Vector3, fingers = down) {
    const wrist = center.clone().addScaledVector(fingers, -0.08);
    const pole = new Vector3(arm.side * 0.53, 0.93, -0.14);
    const direction = this.localToWorld(center.clone().add(fingers))
      .sub(this.localToWorld(center.clone()))
      .normalize();
    aimArm(arm, this.localToWorld(wrist), this.localToWorld(pole), direction);
    return this.worldToLocal(arm.hand.localToWorld(arm.fingers.clone().multiplyScalar(0.08)));
  }

  /** Puts one hand at `target`, in the driver's own space. Returns where the fingers end up. Used by the race abilities. */
  reach(side: 'left' | 'right', target: Vector3, fingers = down) {
    return this.grip(this.arms[side === 'right' ? 0 : 1], target, fingers);
  }

  /** The lower ankle's height now, in the parent's space: to keep the feet out of the ground. */
  ankleHeight() {
    this.updateMatrixWorld(true);
    let lowest = Infinity;
    for (const { foot } of this.legs) {
      const point = foot.getWorldPosition(new Vector3());
      this.parent?.worldToLocal(point);
      lowest = Math.min(lowest, point.y);
    }
    return lowest;
  }

  /** Where a hand is now, in the driver's own space. */
  handPosition(side: 'left' | 'right') {
    const arm = this.arms[side === 'right' ? 0 : 1];
    return this.worldToLocal(arm.hand.localToWorld(arm.fingers.clone().multiplyScalar(0.06)));
  }

  private muscles?: Mesh[];
  /** Bulging arms for Mirka's race ability: 0 is normal, 1 is fully pumped. */
  bulk(amount: number) {
    if (!this.muscles) {
      const skin = new MeshStandardMaterial({ color: 0xe9b391, roughness: 0.62 });
      this.muscles = this.arms.flatMap(({ upper, lower, hand }) =>
        [
          [upper, lower.position, 0.5, 0.085],
          [lower, hand.position, 0.42, 0.06],
        ].map(([bone, end, at, radius]) => {
          const tip = end as Vector3;
          const mesh = new Mesh(new SphereGeometry(1, 14, 10), skin);
          mesh.position.copy(tip).multiplyScalar(at as number);
          mesh.quaternion.setFromUnitVectors(up, tip.clone().normalize());
          mesh.userData.size = new Vector3(radius as number, tip.length() * 0.42, radius as number);
          mesh.castShadow = true;
          (bone as Bone).add(mesh);
          return mesh;
        }),
      );
    }
    for (const mesh of this.muscles) {
      mesh.visible = amount > 0.01;
      const size = mesh.userData.size as Vector3;
      mesh.scale.set(size.x * amount, size.y * (0.6 + amount * 0.4), size.z * amount);
    }
  }

  /** Spreads the legs around a wide saddle and lets them hang down, for vehicles other than the scooter. */
  straddle(spread: number, dangle: number) {
    if (!spread && !dangle) return;
    this.updateMatrixWorld(true);
    const facing = this.getWorldQuaternion(new Quaternion());
    const forwardAxis = new Vector3(0, 0, 1).applyQuaternion(facing);
    const sideAxis = new Vector3(1, 0, 0).applyQuaternion(facing);
    for (const [i, { upper }] of this.legs.entries()) {
      const side = i === 0 ? -1 : 1;
      const parent = upper.parent!.getWorldQuaternion(new Quaternion()).invert();
      const turn = new Quaternion()
        .setFromAxisAngle(sideAxis.clone().applyQuaternion(parent), dangle)
        .premultiply(new Quaternion().setFromAxisAngle(forwardAxis.clone().applyQuaternion(parent), side * spread));
      upper.quaternion.premultiply(turn);
    }
  }

  followHandlebar(handlebar: Object3D, spread = 0.272) {
    for (const arm of this.arms) {
      const palm = arm.hand.getWorldQuaternion(new Quaternion());
      const target = handlebar.localToWorld(new Vector3(arm.side * spread, 0.005, -0.105));
      aimArm(arm, target, this.localToWorld(new Vector3(arm.side * 0.7, 0.85, -0.25)));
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
    this.walk.time = MathUtils.euclideanModulo((foot?.stride ?? 0) / (2 * Math.PI), 1) * this.walk.getClip().duration;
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
    this.cake.visible = this.machete.visible = this.cup.visible = this.donut.visible = false;
    const carrying = carryingFuel && !repair && foot?.mode === 'walking';
    this.canister.visible = carrying && !this.carryHay;
    this.hay.visible = carrying && this.carryHay;
    this.wrench.visible = this.tape.visible = this.strip.visible = false;

    const [right, left] = this.arms;
    if (carrying) {
      const grip = this.grip(right, new Vector3(-0.25, 0.79, 0.12));
      this.canister.position.copy(grip).add(new Vector3(-0.015, -0.212, 0.016));
      this.hay.position.copy(grip).add(new Vector3(-0.02, -0.12, 0.02));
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

  /** `guard` (0–1) raises the blade across the body to block. */
  fightPose(dt: number, draw: number, swing: number, jump: number, hit: number, downed: boolean, pace: number, stride: number, guard = 0) {
    this.pose(dt, { ...standing, pace: pace * (1 - Math.min(1, jump * 2)), stride }, null, false);
    const reach = MathUtils.smoothstep(draw, 0, 0.31);
    const pull = MathUtils.smoothstep(draw, 0.38, 0.95);
    const windup = 1 - MathUtils.smoothstep(swing, 0.16, 0.47);
    const strike = MathUtils.smoothstep(swing, 0.32, 0.58) * (1 - MathUtils.smoothstep(swing, 0.59, 1));
    const wind = windup * MathUtils.smoothstep(swing, 0, 0.2);
    this.spine.rotateX(0.14 + strike * 0.21 - hit * 0.45);
    this.chest.rotateY(wind * -0.39 + strike * 0.55);
    for (const [index, { upper, lower }] of this.legs.entries()) {
      upper.rotateX(-jump * (index ? 0.51 : 0.8) - strike * 0.13);
      lower.rotateX(jump * 1.15 + Number(downed) * 0.1);
    }
    const target = new Vector3(-0.22, 0.98, 0.24)
      .lerp(new Vector3(-0.23, 1.26, -0.21), reach * (1 - pull));
    target.add(new Vector3(-wind * 0.06, wind * 0.35 - strike * 0.11, strike * 0.31 - wind * 0.16));
    target.lerp(new Vector3(-0.08, 1.3, 0.36), guard);
    const point = new Vector3(-0.08, 0.96 - strike * 1.65, 0.31 + strike - wind * 0.62)
      .normalize().lerp(new Vector3(0.95, 0.3, 0.12), guard).normalize();
    const grip = this.grip(this.arms[0], target, point);
    this.grip(this.arms[1], new Vector3(0.21, 1.05 + jump * 0.15, 0.27));
    this.machete.visible = draw > 0.42;
    this.machete.position.copy(grip);
    // Blade along the swing, flat side to the driver's side so the camera sees its face, not its edge.
    const side = new Vector3(1, 0, 0).addScaledVector(point, -point.x).normalize();
    this.machete.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(point.clone().cross(side), point, side));
  }

  /** Eats a slice of bábovka, drinks hot chocolate or eats a donut, by theme. */
  eatCake(time: number, homemade: boolean, treat: 'cake' | 'drink' | 'donut' = 'cake') {
    const drink = treat === 'drink';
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
    this.cake.visible = treat === 'cake' && time < 0.91;
    this.donut.visible = treat === 'donut' && time < 0.91;
    this.donut.position.copy(grip).add(new Vector3(-0.014, 0.02, 0.023));
    (this.donutFrosting.material as MeshStandardMaterial).color.setHex(homemade ? 0x7d9a4a : 0xf58fc0);
    this.cake.position.copy(grip).add(new Vector3(-0.014, 0.04, 0.023));
    this.cake.material.color.setHex(homemade ? 0x6c6541 : 0xbf7c3b);
    this.spoiledCrumbs.visible = homemade;
    this.cup.visible = drink && time < 0.91;
    this.cup.position.copy(grip).add(new Vector3(-0.014, -0.01, 0.023));
    (this.cupDrink.material as MeshStandardMaterial).color.setHex(homemade ? 0x4a4a2a : 0x4b2618);
  }
}
