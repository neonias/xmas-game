import { MathUtils, PerspectiveCamera, Vector3, type Scene, type WebGLRenderer } from 'three';
import { homePlacement } from '../houses/standalone-village';
import type { Jumper } from '../skydive/jumper';
import { VILLAGE } from './course';
import type { HangGlider } from './glider';

/**
 * The photo after the landing: our home from the street, as on the Street View picture the village was
 * built from (annotator: home-front.png), with Paťo and Mima caught on the fence.
 */
const SHOT = { x: -56.82, z: 3.01, bearing: 207.8, height: 2.5, wide: 100 };
/** Our street fence in the home's own space: along x, at this z (src/home.ts). */
const FENCE = 5.45;
const ASPECT = 3 / 2;

/** A point in the home's own space (x along the fence, z towards the street, y up) in the flight's world. */
export function atHome(x: number, y: number, z: number, out = new Vector3()) {
  const home = homePlacement();
  const c = Math.cos(home.yaw),
    s = Math.sin(home.yaw);
  return VILLAGE.toWorld(home.position.x + x * c + z * s, home.position.z - x * s + z * c, y, out);
}

/** The heading (as `Jumper.heading`) of the home's own +z, towards the street. */
function homeHeading() {
  return homePlacement().yaw + VILLAGE.yaw;
}

/** The photographer's camera; `aspect` is the canvas's, the picture is cut to 3:2 from its middle. */
export function photoCamera(aspect: number) {
  const camera = new PerspectiveCamera(60, aspect, 0.1, 9000);
  VILLAGE.toWorld(SHOT.x, SHOT.z, SHOT.height, camera.position);
  // Wide across the cut-out picture, as the street photos are.
  const across = Math.tan(MathUtils.degToRad(SHOT.wide / 2));
  camera.fov = MathUtils.radToDeg(2 * Math.atan(across / Math.min(aspect, ASPECT)));
  camera.updateProjectionMatrix();
  const bearing = MathUtils.degToRad(SHOT.bearing);
  const yaw = Math.atan2(Math.sin(bearing), -Math.cos(bearing)) + VILLAGE.yaw;
  camera.lookAt(camera.position.clone().add(new Vector3(Math.sin(yaw), -0.06, Math.cos(yaw))));
  return camera;
}

/**
 * Puts the two on the fence for the picture: Paťo head first over it, legs kicking, Mima astride the gate,
 * the glider crashed on top. Returns how to put everything back.
 */
export function stageFence(jumpers: readonly Jumper[], glider: HangGlider, scene: Scene) {
  const saved = jumpers.map((j) => ({ position: j.position.clone(), heading: j.heading, pose: j.pose, dizzy: j.dizzy, grip: j.grip }));
  const parent = glider.parent;
  const was = { position: glider.position.clone(), rotation: glider.rotation.clone(), speed: glider.speed };
  const facing = homeHeading();
  const [pato, mima] = jumpers;
  pato.pose = 'hay';
  atHome(-0.9, 1.5, FENCE + 0.35, pato.position);
  pato.heading = facing + Math.PI + 0.25;
  mima.pose = 'ride';
  atHome(-4.25, 1.72, FENCE, mima.position);
  mima.heading = facing + Math.PI / 2 + 0.15;
  for (const jumper of jumpers) {
    jumper.dizzy = 0;
    jumper.grip = null;
    jumper.update(0.02);
    jumper.update(0.02);
  }
  // The glider crashed in the yard, one wing up over the fence, its ribbons hanging.
  scene.add(glider);
  atHome(1.2, 1.7, FENCE - 1.8, glider.position);
  glider.rotation.set(0.35, facing + Math.PI - 0.4, 0.55, 'YXZ');
  glider.speed = 0;
  for (let i = 0; i < 3; i++) glider.update(0.3);
  glider.updateMatrixWorld(true);
  return () => {
    for (const [i, jumper] of jumpers.entries()) {
      const s = saved[i];
      jumper.position.copy(s.position);
      jumper.heading = s.heading;
      jumper.pose = s.pose;
      jumper.dizzy = s.dizzy;
      jumper.grip = s.grip;
      jumper.update(0.02);
    }
    if (parent) parent.add(glider);
    else glider.removeFromParent();
    glider.position.copy(was.position);
    glider.rotation.copy(was.rotation);
    glider.speed = was.speed;
  };
}

/** Draws the scene once from `camera` and returns the middle of the frame, 3:2, as a JPEG data URL. */
export function snapshot(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera) {
  const canvas = renderer.domElement;
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, canvas.clientWidth, canvas.clientHeight);
  renderer.render(scene, camera);
  const w = canvas.width,
    h = canvas.height;
  const cw = Math.min(w, h * ASPECT),
    ch = cw / ASPECT;
  const out = document.createElement('canvas');
  out.width = Math.round(Math.min(cw, 1500));
  out.height = Math.round(out.width / ASPECT);
  const ctx = out.getContext('2d')!;
  // Read straight after drawing, before the frame is shown and its buffer cleared.
  ctx.drawImage(canvas, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, out.width, out.height);
  // A little warmth and darker corners, like a pocket camera's.
  ctx.fillStyle = 'rgba(255, 196, 120, 0.06)';
  ctx.fillRect(0, 0, out.width, out.height);
  const vignette = ctx.createRadialGradient(out.width / 2, out.height / 2, out.height * 0.45, out.width / 2, out.height / 2, out.width * 0.62);
  vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vignette.addColorStop(1, 'rgba(0, 0, 0, 0.32)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, out.width, out.height);
  // The date in the corner, in orange digits.
  const size = Math.round(out.height * 0.045);
  ctx.font = `bold ${size}px "Courier New", monospace`;
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255, 150, 40, 0.92)';
  ctx.shadowColor = 'rgba(120, 40, 0, 0.6)';
  ctx.shadowBlur = size * 0.3;
  ctx.fillText("24 12 '26", out.width - size, out.height - size * 0.9);
  return out.toDataURL('image/jpeg', 0.9);
}

/** The click of a shutter, made up on the spot (there is no recording of one). */
export function shutterSound() {
  try {
    const audio = new AudioContext();
    const length = Math.round(audio.sampleRate * 0.16);
    const buffer = audio.createBuffer(1, length, audio.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      const t = i / audio.sampleRate;
      // Two clicks: the shutter opening and closing.
      const click = Math.exp(-t * 260) + (t > 0.085 ? Math.exp(-(t - 0.085) * 300) * 0.8 : 0);
      data[i] = (Math.random() * 2 - 1) * click * 0.5;
    }
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.connect(audio.destination);
    source.start();
    source.onended = () => void audio.close();
  } catch {
    // Without sound the picture still comes.
  }
}

/** A white flash over everything, fading. */
export function flash(root: HTMLElement) {
  const node = document.createElement('div');
  node.style.cssText = 'position:fixed;inset:0;background:#fff;opacity:1;pointer-events:none;z-index:1000;transition:opacity 0.9s ease-out';
  root.append(node);
  requestAnimationFrame(() => requestAnimationFrame(() => (node.style.opacity = '0')));
  setTimeout(() => node.remove(), 1200);
}

/** The picture as a print: white border, a little crooked, the caption under it. */
export function photoHtml(src: string, caption: string) {
  return (
    `<figure style="margin:0.4em auto 0.2em;max-width:min(720px,100%);background:#fbfaf6;padding:12px 12px 10px;` +
    `box-shadow:0 10px 28px rgba(0,0,0,0.35);transform:rotate(-1.6deg)">` +
    `<img src="${src}" alt="Paťo a Mima na plote pred domom" style="display:block;width:100%;height:auto">` +
    `<figcaption style="margin-top:8px;color:#333;font:italic 1.05em 'Segoe Print','Comic Sans MS',cursive;text-align:center">${caption}</figcaption>` +
    `</figure>`
  );
}
