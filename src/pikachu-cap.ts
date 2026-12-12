import { Group, Mesh, PlaneGeometry, SphereGeometry } from 'three';
import photoUrl from '../assets/pikachu-cap.png?url';
import { canvasMaterial, oval, paint } from './art';

export function pikachuCap() {
  const cap = new Group();
  cap.name = 'Pikachu cap';
  const yellow = 0xe9ca4d;
  const width = 0.122;
  const height = 0.116;
  const depth = 0.137;
  const crownY = 0.135;
  const crownZ = 0.011;
  const crown = new Mesh(new SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), paint(yellow));
  crown.scale.set(width, height, depth);
  crown.position.set(0, crownY, crownZ);
  cap.add(crown);
  oval(cap, yellow, 0, crownY, crownZ, width, 0.016, depth);
  oval(cap, 0xf2da6d, 0, 0.12, 0.116, 0.118, 0.012, 0.104).rotation.x = 0.12;
  oval(cap, 0xf1d063, 0, crownY + height, crownZ, 0.015, 0.006, 0.015);

  for (const side of [-1, 1]) {
    const ear = new Group();
    ear.position.set(side * 0.085, 0.189, -0.016);
    ear.rotation.z = -side * 0.92;
    oval(ear, yellow, 0, 0.062, 0, 0.028, 0.084, 0.024);
    oval(ear, 0x221f20, 0, 0.127, 0, 0.021, 0.034, 0.019);
    cap.add(ear);
  }

  const photo = new Image();
  const material = canvasMaterial(256, 144, (ctx) => {
    photo.onload = () => {
      ctx.drawImage(photo, 145, 130, 212, 118, 0, 0, 256, 144);
      ctx.globalCompositeOperation = 'destination-in';
      for (const [x, y] of [[256, 0], [0, 144]]) {
        const edge = ctx.createLinearGradient(0, 0, x, y);
        edge.addColorStop(0, 'transparent');
        edge.addColorStop(0.08, 'white');
        edge.addColorStop(0.92, 'white');
        edge.addColorStop(1, 'transparent');
        ctx.fillStyle = edge;
        ctx.fillRect(0, 0, 256, 144);
      }
      material.map!.needsUpdate = true;
    };
  });
  material.transparent = true;
  material.depthWrite = false;
  photo.src = photoUrl;

  // Lay the photo's face across the curved front without wrapping it around the brim.
  const geometry = new PlaneGeometry(1, 1, 16, 10);
  const positions = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < positions.count; i++) {
    const angle = (uv.getX(i) - 0.5) * 1.77;
    const y = 0.155 + uv.getY(i) * 0.62;
    const ring = Math.sqrt(1 - y * y);
    positions.setXYZ(i,
      (width + 0.0015) * ring * Math.sin(angle),
      crownY + (height + 0.0015) * y,
      crownZ + (depth + 0.0015) * ring * Math.cos(angle),
    );
  }
  geometry.computeVertexNormals();
  const face = new Mesh(geometry, material);
  face.renderOrder = 1;
  cap.add(face);
  return cap;
}
