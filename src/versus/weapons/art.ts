import {
  CircleGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  SphereGeometry,
  TorusGeometry,
} from 'three';
import { box, drum, oval } from '../../art';
import type { SlickKind } from '../profiles';

const snow = new MeshStandardMaterial({ color: 0xf4f8ff, roughness: 0.75, emissive: 0x30384a, emissiveIntensity: 0.25 });

export function snowballMesh(radius = 0.17) {
  const group = new Group();
  const ball = new Mesh(new SphereGeometry(radius, 14, 10), snow);
  ball.castShadow = true;
  group.add(ball);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    oval(group, snow, Math.cos(a) * radius * 0.7, Math.sin(a * 2) * radius * 0.4, Math.sin(a) * radius * 0.7,
      radius * 0.45, radius * 0.4, radius * 0.45);
  }
  return group;
}

/** The big homing snowball from a weapon box, with a blue glow. */
export function homingMesh() {
  const group = snowballMesh(0.3);
  const glow = new Mesh(
    new SphereGeometry(0.42, 16, 12),
    new MeshBasicMaterial({ color: 0x7fd4ff, transparent: true, opacity: 0.28, toneMapped: false, depthWrite: false }),
  );
  group.add(glow);
  return group;
}

export function plateMesh() {
  const group = new Group();
  const plate = drum(group, new MeshStandardMaterial({ color: 0xf8f6ef, roughness: 0.35 }), 0, 0, 0, 0.17, 0.022);
  plate.castShadow = true;
  const rim = new Mesh(new TorusGeometry(0.155, 0.012, 6, 24), new MeshStandardMaterial({ color: 0x2f5fb3 }));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.012;
  group.add(rim);
  return group;
}

export function shardsMesh() {
  const group = new Group();
  const white = new MeshStandardMaterial({ color: 0xf8f6ef, roughness: 0.35 });
  const blue = new MeshStandardMaterial({ color: 0x2f5fb3 });
  for (let i = 0; i < 14; i++) {
    const shard = box(group, i % 4 ? white : blue,
      (Math.random() - 0.5) * 1.6, 0.01, (Math.random() - 0.5) * 1.4,
      0.06 + Math.random() * 0.1, 0.012, 0.05 + Math.random() * 0.08);
    shard.rotation.y = Math.random() * Math.PI;
  }
  return group;
}

const rainbowColors = [0xe8413b, 0xf39a2b, 0xf5d93a, 0x52c45a, 0x3f8fe0, 0x8a55d0];

/** The trap each vehicle leaves behind: an oil slick, a heap of dust or a rainbow puddle. */
export function slickMesh(kind: SlickKind) {
  const group = new Group();
  if (kind === 'oil') {
    const oil = new Mesh(
      new CircleGeometry(1, 28),
      new MeshStandardMaterial({ color: 0x0d0f12, roughness: 0.08, metalness: 0.65 }),
    );
    oil.rotation.x = -Math.PI / 2;
    oil.scale.set(1.15, 0.85, 1);
    oil.receiveShadow = true;
    group.add(oil);
    for (let i = 0; i < 3; i++) {
      const sheen = new Mesh(
        new TorusGeometry(0.35 + i * 0.18, 0.035, 4, 30),
        new MeshBasicMaterial({ color: rainbowColors[i * 2], transparent: true, opacity: 0.35, toneMapped: false }),
      );
      sheen.rotation.x = -Math.PI / 2;
      sheen.position.set(0.15, 0.006, -0.05);
      group.add(sheen);
    }
    for (const [x, z, r] of [[0.95, 0.4, 0.22], [-0.9, -0.45, 0.18], [0.3, -0.85, 0.15]]) {
      const drop = new Mesh(oil.geometry, oil.material);
      drop.rotation.x = -Math.PI / 2;
      drop.position.set(x, 0.002, z);
      drop.scale.setScalar(r);
      group.add(drop);
    }
  } else if (kind === 'dust') {
    const greys = [0x8e877b, 0xa79f90, 0x6f695f, 0xb8b1a2];
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 0.8;
      const size = 0.18 + Math.random() * 0.25;
      const puff = oval(group, greys[i % greys.length], Math.cos(a) * r, size * 0.45, Math.sin(a) * r, size, size * 0.75, size);
      puff.castShadow = true;
    }
    oval(group, 0x8e877b, 0, 0.05, 0, 1.05, 0.08, 0.9);
  } else {
    for (const [i, color] of rainbowColors.entries()) {
      const band = new Mesh(
        new TorusGeometry(1 - i * 0.14, 0.075, 4, 36),
        new MeshBasicMaterial({ color, transparent: true, opacity: 0.85, toneMapped: false }),
      );
      band.rotation.x = -Math.PI / 2;
      band.position.y = 0.004 + i * 0.002;
      group.add(band);
    }
    const puddle = new Mesh(
      new CircleGeometry(0.3, 20),
      new MeshStandardMaterial({ color: 0xd9f3ff, roughness: 0.05, metalness: 0.4, emissive: 0x6688aa, emissiveIntensity: 0.3 }),
    );
    puddle.rotation.x = -Math.PI / 2;
    puddle.position.y = 0.02;
    group.add(puddle);
    const sparkle = new MeshBasicMaterial({ color: 0xfff6b0, toneMapped: false });
    for (let i = 0; i < 8; i++) {
      const star = new Mesh(new OctahedronGeometry(0.05), sparkle);
      const a = (i / 8) * Math.PI * 2;
      star.position.set(Math.cos(a) * 0.8, 0.25 + (i % 3) * 0.12, Math.sin(a) * 0.8);
      star.name = 'sparkle';
      group.add(star);
    }
  }
  return group;
}

/** A gift box with a question mark: drive through it for a stronger weapon. */
export function weaponBoxMesh() {
  const group = new Group();
  const inner = new Group();
  group.add(inner);
  const wrap = new MeshStandardMaterial({ color: 0xc8343a, roughness: 0.5, emissive: 0x4a0b10, emissiveIntensity: 0.35 });
  const ribbon = new MeshStandardMaterial({ color: 0xf5c969, roughness: 0.35, emissive: 0x6b4a10, emissiveIntensity: 0.4 });
  box(inner, wrap, 0, 0, 0, 0.62, 0.62, 0.62).castShadow = true;
  box(inner, ribbon, 0, 0, 0, 0.64, 0.64, 0.13);
  box(inner, ribbon, 0, 0, 0, 0.13, 0.64, 0.64);
  for (const side of [-1, 1]) {
    const bow = oval(inner, ribbon, side * 0.09, 0.36, 0, 0.11, 0.06, 0.05);
    bow.rotation.z = side * 0.5;
  }
  const halo = new Mesh(
    new TorusGeometry(0.55, 0.03, 6, 32),
    new MeshBasicMaterial({ color: 0xfff0a0, transparent: true, opacity: 0.6, toneMapped: false, side: DoubleSide }),
  );
  halo.rotation.x = Math.PI / 2;
  halo.position.y = -0.5;
  group.add(halo);
  return { group, inner };
}

/** One of Janka's portals: a ring of rainbow light standing across the road. */
export function portalMesh() {
  const group = new Group();
  for (const [i, color] of rainbowColors.entries()) {
    const band = new Mesh(
      new TorusGeometry(1.35 - i * 0.07, 0.045, 6, 40),
      new MeshBasicMaterial({ color, transparent: true, opacity: 0.9, toneMapped: false }),
    );
    group.add(band);
  }
  const core = new Mesh(
    new CircleGeometry(0.95, 32),
    new MeshBasicMaterial({ color: 0xe9d8ff, transparent: true, opacity: 0.45, toneMapped: false, side: DoubleSide, depthWrite: false }),
  );
  core.name = 'core';
  group.add(core);
  group.position.y = 1.35;
  const holder = new Group();
  holder.add(group);
  return { holder, ring: group };
}

/** Patrik's wooden mallet with a brass band, thrown end over end. */
export function gavelMesh() {
  const group = new Group();
  const tumble = new Group();
  group.add(tumble);
  group.rotation.order = 'YXZ';
  const wood = new MeshStandardMaterial({ color: 0x6b2f17, roughness: 0.38, metalness: 0.05 });
  const brass = new MeshStandardMaterial({ color: 0xd8b25a, roughness: 0.25, metalness: 0.8 });
  // Handle along y, head across it along x; scaled up so it reads at speed.
  drum(tumble, wood, 0, -0.16, 0, 0.032, 0.42).castShadow = true;
  drum(tumble, wood, 0, -0.38, 0, 0.042, 0.05);
  const head = drum(tumble, wood, 0, 0.06, 0, 0.085, 0.34);
  head.rotation.z = Math.PI / 2;
  head.castShadow = true;
  for (const side of [-1, 1]) {
    const ring = drum(tumble, wood, side * 0.16, 0.06, 0, 0.098, 0.03);
    ring.rotation.z = Math.PI / 2;
  }
  const band = drum(tumble, brass, 0, 0.06, 0, 0.089, 0.12);
  band.rotation.z = Math.PI / 2;
  tumble.scale.setScalar(1.3);
  return group;
}
