import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  TorusGeometry,
} from 'three';
import { box, drum, oval, rod } from './art';

export function rucksack() {
  const pack = new Group();
  const canvas = 0x705238;
  const leather = 0x483426;
  oval(pack, canvas, 0, 0, -0.07, 0.171, 0.188, 0.11);
  oval(pack, 0x856641, 0, 0.088, -0.12, 0.154, 0.106, 0.075);
  oval(pack, leather, 0, -0.076, -0.147, 0.126, 0.087, 0.052);
  rod(pack, 0xd9a76b, [-0.085, -0.052, -0.184], [0.085, -0.052, -0.184], 0.0045);
  box(pack, 0xe7bd7a, 0.056, -0.066, -0.189, 0.016, 0.029, 0.011);
  for (const x of [-0.116, 0.116]) {
    const points = [
      [x, 0.133, -0.083],
      [x, 0.198, 0.015],
      [x, 0.177, 0.123],
      [x, 0.033, 0.189],
      [x * 0.86, -0.158, 0.144],
      [x, -0.151, -0.055],
    ] as [number, number, number][];
    for (let i = 1; i < points.length; i++) rod(pack, leather, points[i - 1], points[i], 0.018);
    box(pack, 0xb9a382, x * 0.91, -0.04, 0.176, 0.044, 0.03, 0.018);
  }
  return pack;
}

export function wrench() {
  const tool = new Group();
  const steel = new MeshStandardMaterial({ color: 0xb6cfdb, metalness: 0.63, roughness: 0.3 });
  box(tool, steel, 0, -0.089, 0, 0.024, 0.173, 0.015);
  const end = new Mesh(new TorusGeometry(0.026, 0.007, 6, 14), steel);
  end.position.y = -0.188;
  tool.add(end);
  box(tool, steel, 0, 0.024, 0, 0.059, 0.026, 0.02);
  for (const side of [-1, 1]) box(tool, steel, side * 0.025, 0.047, 0, 0.016, 0.033, 0.02);
  return tool;
}

export function tapeRoll() {
  const roll = new Group();
  const tape = new MeshStandardMaterial({ color: 0xa2adb0, roughness: 0.67 });
  const rim = new Mesh(new TorusGeometry(0.043, 0.014, 10, 28), tape);
  rim.scale.z = 1.36;
  roll.add(rim);
  for (const z of [-0.012, 0.012]) {
    const lining = new Mesh(
      new TorusGeometry(0.034, 0.004, 6, 24),
      new MeshStandardMaterial({ color: 0xc3a372 }),
    );
    lining.position.z = z;
    roll.add(lining);
  }
  return roll;
}

const glassProfile = [
  [1.021, 0.123, 0.724, 0.045],
  [1.113, 0.168, 0.653, 0.062],
  [1.208, 0.169, 0.61, 0.062],
  [1.348, 0.159, 0.556, 0.056],
  [1.466, 0.146, 0.509, 0.043],
  [1.53, 0.122, 0.486, 0.034],
];

function glassPoint(x: number, y: number, face: number): [number, number, number] {
  const index = glassProfile.findIndex(([height]) => height >= y);
  const low = glassProfile[Math.max(0, index - 1)];
  const high = glassProfile[index];
  const t = (y - low[0]) / (high[0] - low[0]);
  const width = MathUtils.lerp(low[1], high[1], t);
  const curve = MathUtils.lerp(low[3], high[3], t);
  return [x, y, MathUtils.lerp(low[2], high[2], t) - curve * (x / width) ** 2 + face * 0.007];
}

export function windscreenDamage() {
  const cracks = new Group();
  const patch = new Group();
  const rays = [
    [
      [-0.058, 1.14],
      [-0.018, 1.235],
      [0.011, 1.274],
      [0.087, 1.322],
      [0.139, 1.375],
    ],
    [
      [-0.129, 1.29],
      [-0.067, 1.304],
      [0.011, 1.274],
      [0.064, 1.226],
      [0.146, 1.195],
    ],
    [
      [0.008, 1.476],
      [-0.033, 1.386],
      [0.011, 1.274],
      [0.004, 1.193],
      [0.057, 1.094],
    ],
    [
      [-0.143, 1.384],
      [-0.092, 1.35],
      [-0.067, 1.304],
    ],
    [
      [0.087, 1.322],
      [0.105, 1.395],
      [0.091, 1.45],
    ],
    [
      [-0.018, 1.235],
      [-0.098, 1.203],
      [-0.146, 1.218],
    ],
    [
      [0.064, 1.226],
      [0.083, 1.167],
      [0.117, 1.129],
    ],
  ];
  const fabric = new MeshStandardMaterial({ color: 0xadb5bc, roughness: 0.88, side: DoubleSide });
  for (const face of [-1, 1]) {
    for (const ray of rays) {
      for (let i = 1; i < ray.length; i++) {
        const [ax, ay] = ray[i - 1];
        const [bx, by] = ray[i];
        rod(cracks, 0xe6f3f5, glassPoint(ax, ay, face), glassPoint(bx, by, face), 0.0025);
      }
    }
    const vertices: number[] = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const x = MathUtils.lerp(-0.141, 0.12, t);
      const y = MathUtils.lerp(1.245, 1.304, t);
      vertices.push(...glassPoint(x, y - 0.023, face * 1.8), ...glassPoint(x, y + 0.023, face * 1.8));
    }
    const indices = [];
    for (let i = 0; i < 16; i += 2) indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    patch.add(new Mesh(geometry, fabric));
  }
  const puncture = drum(cracks, 0xc7e4ea, ...glassPoint(0.011, 1.274, 1), 0.013, 0.015);
  puncture.rotation.x = Math.PI / 2;
  return { cracks, patch };
}
