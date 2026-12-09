import { Group, MathUtils, Mesh, MeshStandardMaterial, TorusGeometry, Vector3 } from 'three';
import { box, canvasMaterial, drum, grandmotherHead, grandmotherSweater, makeExhaustFlame, oval, rod } from './art';

const metal = new MeshStandardMaterial({ color: 0xbec5c8, metalness: 0.72, roughness: 0.31 });
const black = 0x23252a;
const wine = 0x501b20;
const rubber = 0x20201f;

function flamePaint() {
  const paint = canvasMaterial(512, 256, (ctx) => {
    ctx.fillStyle = '#501b20';
    ctx.fillRect(0, 0, 512, 256);
    for (const [x, sign] of [[0, 1], [512, 1], [256, -1]]) {
      ctx.save();
      ctx.translate(x, 128);
      ctx.scale(sign, 1);
      const gradient = ctx.createLinearGradient(-70, 0, 83, 0);
      gradient.addColorStop(0, '#fff0a0');
      gradient.addColorStop(0.52, '#ffab3d');
      gradient.addColorStop(1, '#e74221');
      ctx.fillStyle = gradient;
      ctx.strokeStyle = '#ffc074';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-78, 42);
      ctx.bezierCurveTo(-88, 14, -61, -32, -13, -35);
      ctx.bezierCurveTo(32, -37, 45, -43, 82, -64);
      ctx.bezierCurveTo(67, -29, 42, -31, 31, -14);
      ctx.bezierCurveTo(46, -9, 68, -19, 84, -25);
      ctx.bezierCurveTo(69, 0, 41, 5, 23, 12);
      ctx.bezierCurveTo(48, 23, 72, 10, 87, 3);
      ctx.bezierCurveTo(69, 40, 37, 45, 6, 48);
      ctx.bezierCurveTo(-19, 77, -57, 55, -78, 42);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  });
  paint.metalness = 0.18;
  paint.roughness = 0.32;
  return paint;
}

export class GrandmotherRacer extends Group {
  private readonly wheels: Group[] = [];
  private readonly rider = new Group();
  private readonly flames = [makeExhaustFlame(), makeExhaustFlame()];
  readonly head = grandmotherHead(this.rider);
  private readonly laughMouth = oval(this.head, 0x532c29, 0, -0.07, 0.11, 0.033, 0.014, 0.008);

  constructor() {
    super();
    this.visible = false;
    const bike = new Group();
    this.add(bike, this.rider);
    for (const [z, radius, width] of [[0.96, 0.335, 0.115], [-0.82, 0.34, 0.175]]) {
      const axle = new Group();
      axle.position.set(0, radius, z);
      const tire = new Mesh(new TorusGeometry(radius - width / 2, width / 2, 14, 44),
        new MeshStandardMaterial({ color: rubber, roughness: 0.96 }));
      tire.rotation.y = Math.PI / 2;
      tire.scale.z = 1.18;
      axle.add(tire);
      const rim = new Mesh(new TorusGeometry(radius - width * 0.9, 0.017, 8, 36), metal);
      rim.rotation.y = Math.PI / 2;
      axle.add(rim);
      const hub = drum(axle, metal, 0, 0, 0, 0.067, width * 1.07);
      hub.rotation.z = Math.PI / 2;
      for (let i = 0; i < 10; i++) {
        const angle = (i / 10) * Math.PI * 2;
        rod(axle, metal, [0, 0, 0], [0, Math.cos(angle) * (radius - width), Math.sin(angle) * (radius - width)], 0.01);
      }
      this.wheels.push(axle);
      bike.add(axle);
    }

    oval(bike, wine, 0, 0.59, -0.84, 0.19, 0.09, 0.39);
    oval(bike, wine, 0, 0.63, 0.96, 0.104, 0.055, 0.25);
    oval(bike, flamePaint(), 0, 0.90, 0.16, 0.22, 0.18, 0.42);
    drum(bike, metal, 0, 1.071, 0.17, 0.045, 0.022);
    oval(bike, 0x161617, 0, 0.702, -0.43, 0.207, 0.095, 0.37);
    oval(bike, 0x302424, 0, 0.727, -0.72, 0.155, 0.069, 0.17);
    box(bike, 0x9b2220, 0, 0.53, -1.16, 0.19, 0.08, 0.09);

    for (const side of [-1, 1]) {
      const x = side * 0.11;
      rod(bike, black, [x, 0.735, -0.69], [x, 0.35, -0.45], 0.046);
      rod(bike, black, [x, 0.35, -0.45], [x, 0.39, 0.45], 0.039);
      rod(bike, metal, [x, 0.34, 0.94], [x, 1.012, 0.39], 0.035);
      rod(bike, metal, [x, 0.34, 0.94], [x, 0.64, 0.70], 0.047);
      rod(bike, metal, [side * 0.08, 1.01, 0.38], [side * 0.20, 1.23, 0.27], 0.022);
      rod(bike, metal, [side * 0.20, 1.23, 0.27], [side * 0.36, 1.21, 0.20], 0.021);
      rod(bike, rubber, [side * 0.30, 1.218, 0.216], [side * 0.40, 1.204, 0.187], 0.029);
      rod(bike, metal, [side * 0.325, 1.20, 0.21], [side * 0.405, 1.34, 0.22], 0.012);
      oval(bike, metal, side * 0.42, 1.355, 0.22, 0.075, 0.028, 0.031);
      rod(bike, metal, [side * 0.13, 0.52, 0.26], [side * 0.235, 0.32, 0.02], 0.03);
      rod(bike, metal, [side * 0.235, 0.32, 0.02], [side * 0.242, 0.32, -1.06], 0.039);
      box(bike, black, side * 0.24, 0.36, 0.30, 0.18, 0.04, 0.19);
    }
    for (const bank of [-1, 1]) {
      const cylinder = new Group();
      cylinder.position.set(0, 0.55, -0.10 + bank * 0.075);
      cylinder.rotation.x = bank * 0.44;
      for (let y = -2; y <= 2; y++) box(cylinder, y % 2 ? black : metal, 0, y * 0.039, 0, 0.29, 0.028, 0.176);
      bike.add(cylinder);
    }
    const lamp = drum(bike, metal, 0, 0.99, 0.54, 0.104, 0.125);
    lamp.rotation.x = Math.PI / 2;
    oval(bike, new MeshStandardMaterial({ color: 0xffe6ad, emissive: 0xc98d36, emissiveIntensity: 0.62 }),
      0, 0.99, 0.607, 0.084, 0.084, 0.015);

    this.head.position.set(0, 1.335, -0.252);
    this.head.scale.setScalar(1.05);
    oval(this.rider, grandmotherSweater(), 0, 1.032, -0.30, 0.184, 0.245, 0.131);
    oval(this.rider, 0x514b44, 0, 0.765, -0.37, 0.172, 0.093, 0.13);
    for (const side of [-1, 1]) {
      const x = side * 0.16;
      rod(this.rider, 0xaaa79c, [x, 1.205, -0.26], [side * 0.276, 1.065, -0.055], 0.058, true);
      rod(this.rider, 0xaaa79c, [side * 0.276, 1.065, -0.055], [side * 0.342, 1.20, 0.20], 0.046, true);
      oval(this.rider, 0xc69b81, side * 0.347, 1.213, 0.201, 0.048, 0.035, 0.048);
      rod(this.rider, 0x545450, [side * 0.115, 0.79, -0.34], [side * 0.227, 0.65, 0.03], 0.071, true);
      rod(this.rider, 0x545450, [side * 0.227, 0.65, 0.03], [side * 0.246, 0.405, 0.25], 0.053, true);
      oval(this.rider, 0x282925, side * 0.247, 0.393, 0.31, 0.058, 0.035, 0.104);
    }
    const scarf = oval(this.rider, 0x9a3433, 0, 1.213, -0.264, 0.077, 0.037, 0.078);
    scarf.rotation.z = 0.16;
    this.traverse((part) => {
      if (part instanceof Mesh) part.castShadow = true;
    });
    for (const [index, flame] of this.flames.entries()) {
      flame.position.set(index === 0 ? -0.242 : 0.242, 0.32, -1.06);
      bike.add(flame);
    }
  }

  setNitro(power: number, time: number) {
    for (const [index, flame] of this.flames.entries()) {
      flame.visible = power > 0.04;
      if (!flame.visible) continue;
      const flicker = time * 48 + index * 2;
      const width = (1.35 + power * 1.15) * (1 + Math.sin(flicker) * 0.17);
      flame.scale.set(width, width, (1.4 + power * 2.3) * (1 + Math.cos(flicker * 1.12) * 0.2)).multiplyScalar(2);
    }
  }

  pose(distance: number, lean: number, laughTime = 0, facing?: Vector3) {
    for (const wheel of this.wheels) wheel.rotation.x = distance / 0.335;
    const laugh = MathUtils.smoothstep(laughTime, 0, 0.18) * (1 - MathUtils.smoothstep(laughTime, 1.7, 2.45));
    const chuckle = laugh * Math.sin(laughTime * 22);
    this.rider.rotation.z = lean;
    this.rider.position.y = Math.abs(chuckle) * 0.037;
    this.head.rotation.x = -chuckle * 0.20 - laugh * 0.09;
    this.head.rotation.y = facing ? MathUtils.clamp(Math.atan2(facing.x, facing.z), -1.12, 1.12) : 0;
    this.laughMouth.visible = laugh > 0;
    this.laughMouth.scale.y = 0.009 + Math.abs(chuckle) * 0.016;
  }
}
