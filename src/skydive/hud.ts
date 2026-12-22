import { ALTITUDE_SCALE } from './scenery';
import { JUMPERS, type Speaker } from './lines';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, parent?: HTMLElement, text?: string) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  parent?.append(node);
  return node;
}

export const jumperColors = ['#ef5b4c', '#4c9bef'] as const;

const speakerNames: Record<Exclude<Speaker, 0 | 1>, string> = {
  instructor: 'Inštruktor',
  grandma: 'Babka',
  altimeter: 'Výškomer',
  harry: 'Harry',
  devil: 'Čertík',
};

export function speakerName(speaker: Speaker) {
  return typeof speaker === 'number' ? JUMPERS[speaker].name : speakerNames[speaker];
}

/** A round button icon that fills while it is held, like on an Xbox. */
export class HoldRing {
  readonly node: HTMLElement;
  private readonly arc: SVGCircleElement;
  private readonly label: HTMLElement;
  private readonly caption: HTMLElement;

  constructor(parent: HTMLElement) {
    this.node = el('div', 'sd-hold', parent);
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 64 64');
    const back = document.createElementNS(ns, 'circle');
    back.setAttribute('cx', '32');
    back.setAttribute('cy', '32');
    back.setAttribute('r', '27');
    back.setAttribute('class', 'sd-hold-back');
    this.arc = document.createElementNS(ns, 'circle');
    this.arc.setAttribute('cx', '32');
    this.arc.setAttribute('cy', '32');
    this.arc.setAttribute('r', '27');
    this.arc.setAttribute('class', 'sd-hold-arc');
    this.arc.setAttribute('pathLength', '100');
    svg.append(back, this.arc);
    this.node.append(svg);
    this.label = el('span', 'sd-hold-key', this.node);
    this.caption = el('span', 'sd-hold-caption', this.node);
    this.node.hidden = true;
  }

  show(key: string, caption: string, progress: number) {
    this.node.hidden = false;
    this.label.textContent = key;
    this.caption.textContent = caption;
    this.arc.style.strokeDasharray = `${Math.max(0, Math.min(1, progress)) * 100} 100`;
    this.node.classList.toggle('full', progress >= 1);
  }

  hide() {
    this.node.hidden = true;
  }
}

/** One player's half: altimeter, the arrow to the target, a prompt and the hold ring. */
class Half {
  readonly node: HTMLElement;
  private readonly altitude: HTMLElement;
  private readonly compass: HTMLElement;
  private readonly arrow: HTMLElement;
  private readonly distance: HTMLElement;
  private readonly prompt: HTMLElement;
  readonly ring: HoldRing;
  readonly cloud: HTMLElement;
  private readonly name: HTMLElement;
  private readonly viewHint: HTMLElement;
  private readonly score: HTMLElement;
  private readonly pops: HTMLElement;

  constructor(parent: HTMLElement, index: 0 | 1, private readonly scale: number) {
    this.node = el('div', `sd-half sd-half-${index}`, parent);
    this.node.style.setProperty('--player', jumperColors[index]);
    this.cloud = el('div', 'sd-cloud', this.node);
    this.name = el('div', 'sd-name', this.node, JUMPERS[index].name);
    const gauge = el('div', 'sd-gauge', this.node);
    this.altitude = el('strong', 'sd-altitude', gauge);
    el('small', '', gauge, 'výška');
    this.compass = el('div', 'sd-compass', this.node);
    this.arrow = el('div', 'sd-arrow', this.compass);
    // An arrow with a shaft, so it is clear which way it points.
    this.arrow.innerHTML =
      '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 3 L34 19 L25 19 L25 37 L15 37 L15 19 L6 19 Z"/></svg>';
    this.distance = el('small', 'sd-distance', this.compass);
    this.prompt = el('div', 'sd-prompt', this.node);
    this.viewHint = el('div', 'sd-view-hint', this.node);
    this.ring = new HoldRing(this.node);
    this.score = el('div', 'sd-score', this.node);
    this.score.hidden = true;
    this.pops = el('div', 'sd-pops', this.node);
    void this.name;
  }

  /** The points and the rockets left, under the name; empty hides it. */
  setScore(text: string) {
    if (this.score.textContent !== text) this.score.textContent = text;
    this.score.hidden = !text;
  }

  /** A short "+3" or "−1" that floats up and fades. */
  pop(text: string, good: boolean) {
    const node = el('div', `sd-pop ${good ? 'good' : 'bad'}`, this.pops, text);
    node.style.left = `${45 + Math.random() * 10}%`;
    setTimeout(() => node.remove(), 1400);
  }

  setViewHint(text: string) {
    if (this.viewHint.textContent !== text) this.viewHint.textContent = text;
    this.viewHint.hidden = !text;
  }

  update(height: number, danger: boolean, bearing: number | null, label: string, prompt: string) {
    const metres = Math.max(0, Math.round((height * this.scale) / 10) * 10);
    this.altitude.textContent = `${metres.toLocaleString('sk-SK')} m`;
    this.node.classList.toggle('danger', danger);
    this.compass.hidden = bearing === null;
    if (bearing !== null) {
      this.arrow.style.transform = `rotate(${bearing}rad)`;
      this.distance.textContent = label;
    }
    this.prompt.textContent = prompt;
    this.prompt.hidden = !prompt;
  }
}

type Bubble = { node: HTMLElement; seen: boolean };
type Box = { left: number; top: number; right: number; bottom: number };

export class SkydiveHud {
  readonly root: HTMLElement;
  readonly halves: [Half, Half];
  private readonly banner: HTMLElement;
  private readonly centerPrompt: HTMLElement;
  readonly centerRing: HoldRing;
  private readonly fade: HTMLElement;
  private readonly timer: HTMLElement;
  private readonly bubbles = new Map<string, Bubble>();
  private readonly bubbleLayer: HTMLElement;

  /** `scale`: metres on the altimeter for one world unit of height. */
  constructor(parent: HTMLElement, scale = ALTITUDE_SCALE) {
    this.root = el('div', 'sd-hud', parent);
    this.halves = [new Half(this.root, 0, scale), new Half(this.root, 1, scale)];
    this.bubbleLayer = el('div', 'sd-bubbles', this.root);
    this.banner = el('div', 'sd-banner', this.root);
    this.timer = el('div', 'sd-timer', this.root);
    this.centerPrompt = el('div', 'sd-center-prompt', this.root);
    this.centerRing = new HoldRing(this.root);
    this.centerRing.node.classList.add('sd-center-ring');
    this.fade = el('div', 'sd-fade', this.root);
    this.setSplit(0);
    this.setBanner('');
    this.setTimer(null);
    this.setCenterPrompt('');
  }

  /** 0: one view over the screen (the plane); 1: two halves. */
  setSplit(split: number) {
    this.root.style.setProperty('--split', String(split));
    this.root.classList.toggle('split', split >= 1);
  }

  setBanner(text: string, danger = false) {
    this.banner.textContent = text;
    this.banner.hidden = !text;
    this.banner.classList.toggle('danger', danger);
  }

  setTimer(seconds: number | null) {
    this.timer.hidden = seconds === null;
    if (seconds !== null) this.timer.textContent = String(Math.ceil(seconds));
  }

  setCenterPrompt(text: string) {
    this.centerPrompt.textContent = text;
    this.centerPrompt.hidden = !text;
  }

  /** `color` of the fade over everything, and how strong. */
  setFade(color: string, amount: number) {
    this.fade.style.background = color;
    this.fade.style.opacity = String(amount);
  }

  /** Start of a frame's bubbles: those not placed again by `endBubbles` are removed. */
  beginBubbles() {
    for (const bubble of this.bubbles.values()) bubble.seen = false;
    this.placed = [];
  }

  /** Bubbles placed this frame, so the next one can move up out of their way. */
  private placed: Box[] = [];

  /** A speech bubble at a point on the screen (pixels), pointing down at the speaker. */
  bubble(key: string, speaker: Speaker, text: string, x: number, y: number, clampLeft: number, clampRight: number) {
    let bubble = this.bubbles.get(key);
    if (!bubble) {
      const node = el('div', 'sd-bubble', this.bubbleLayer);
      el('strong', '', node, speakerName(speaker));
      el('span', '', node, text);
      if (typeof speaker === 'number') node.style.setProperty('--player', jumperColors[speaker]);
      else node.classList.add(`sd-bubble-${speaker}`);
      bubble = { node, seen: true };
      this.bubbles.set(key, bubble);
    }
    bubble.seen = true;
    const width = bubble.node.offsetWidth || 220;
    const height = bubble.node.offsetHeight || 60;
    const left = Math.max(clampLeft + 8, Math.min(clampRight - width - 8, x - width / 2));
    let bottom = Math.max(8 + height, y);
    // Out of the way of bubbles already placed: above them.
    for (let tries = 0; tries < 4; tries++) {
      const hit = this.placed.find((box) => left < box.right && left + width > box.left && bottom > box.top && bottom - height < box.bottom);
      if (!hit) break;
      bottom = hit.top - 16;
    }
    this.placed.push({ left, right: left + width, top: bottom - height, bottom });
    bubble.node.style.transform = `translate(${left}px, ${bottom}px) translateY(-100%)`;
  }

  endBubbles() {
    for (const [key, bubble] of this.bubbles) {
      if (bubble.seen) continue;
      bubble.node.remove();
      this.bubbles.delete(key);
    }
  }

  dispose() {
    this.root.remove();
  }
}
