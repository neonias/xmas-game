import { Group, Mesh, MeshStandardMaterial, SphereGeometry } from 'three';

// Christmas bulbs share four materials so the baked scenery stays instanced and
// one material update makes every bulb of that colour twinkle together.
const bulbColors = [0xff4434, 0xffc548, 0x4be27a, 0x56a8ff];
export const bulbMaterials = bulbColors.map(
  (color) => new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 2.4, roughness: 0.35 }),
);
const bulbGeometry = new SphereGeometry(1, 8, 6);

export function bulb(parent: Group, index: number, x: number, y: number, z: number, size = 0.055) {
  const mesh = new Mesh(bulbGeometry, bulbMaterials[index % bulbMaterials.length]);
  mesh.position.set(x, y, z);
  mesh.scale.set(size, size * 1.25, size);
  mesh.castShadow = false;
  parent.add(mesh);
  return mesh;
}

export function twinkle(time: number) {
  for (const [i, material] of bulbMaterials.entries()) {
    const wave = 0.5 + 0.5 * Math.sin(time * 2.1 + i * 1.7);
    material.emissiveIntensity = 1.1 + 2.3 * wave * wave;
  }
}
