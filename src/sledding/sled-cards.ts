import {
  AmbientLight,
  Color,
  DirectionalLight,
  OrthographicCamera,
  Scene,
  SRGBColorSpace,
  WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';
import { icon } from '../versus/icon';
import { sledSpecials } from './specials';
import { sledStatNames, type SledDesign } from './sleds';

const portraits = new Map<string, string>();

/** A picture of the sled for the selection screen, rendered once and kept. */
export function sledPortrait(renderer: WebGLRenderer, design: SledDesign) {
  const cached = portraits.get(design.id);
  if (cached) return cached;
  const size = 200;
  const stage = new Scene();
  const span = Math.max(0.9, design.length * 0.62);
  const camera = new OrthographicCamera(-span, span, span, -span, 0.1, 30);
  camera.position.set(4.6, 3.1, 5.4);
  camera.lookAt(0, 0.28, 0);
  const key = new DirectionalLight(0xffedcd, 2.6);
  key.position.set(3, 6, 5);
  stage.add(key, new AmbientLight(0xf6f5eb, 1.5));
  const rig = design.build({ winter: true });
  rig.animate(0, 0, 0);
  stage.add(rig.root);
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
    const url = canvas.toDataURL();
    portraits.set(design.id, url);
    return url;
  } finally {
    renderer.setRenderTarget(previous);
    renderer.setClearColor(clearColor, clearAlpha);
    target.dispose();
  }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, parent?: HTMLElement, text?: string) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  parent?.append(node);
  return node;
}

/**
 * A sled's card in the lobby, like the vehicle cards: picture, name, tagline, the four stats as bars and
 * its trick. `note` replaces the tagline (e.g. for the computer's sled).
 */
export function sledCard(parent: HTMLElement, design: SledDesign, choosing: boolean, picture?: string, note?: string) {
  const card = el('div', `vs-card vs-sled-card ${choosing ? 'choosing' : ''}`, parent);
  if (picture) {
    const image = el('img', 'vs-portrait', card);
    image.src = picture;
    image.alt = '';
  }
  const body = el('div', '', card);
  el('strong', '', body, choosing ? `◀ ${design.name} ▶` : design.name);
  el('small', 'vs-sled-tagline', body, note ?? design.tagline);
  const stats = el('div', 'vs-sled-stats', body);
  for (const [key, label] of sledStatNames) {
    const row = el('div', 'vs-sled-stat', stats);
    el('span', '', row, label);
    const bar = el('span', 'vs-sled-bar', row);
    for (let i = 1; i <= 5; i++) el('i', i <= design.stats[key] ? 'on' : '', bar);
  }
  const special = el('small', 'vs-sled-special', body);
  special.append(icon(sledSpecials[design.id].icon));
  el('b', '', special, ` ${design.special.name}: `);
  special.append(document.createTextNode(design.special.description));
  return card;
}
