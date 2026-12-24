import { Vector3, type Object3D } from 'three';
import { drivers } from '../driver-options';
import type { ScreenEffect } from './entities';
import { icon } from './icon';
import type { Racer } from './racer';

export const playerColors = ['#ef5b4c', '#4c9bef'] as const;

export function formatTime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds - minutes * 60;
  return `${minutes}:${rest.toFixed(1).padStart(4, '0')}`;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, parent?: HTMLElement, text?: string) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  parent?.append(node);
  return node;
}

/** 0–1: a sled's trick charging (full when ready), or what is left of it while it runs. */
function trickCharge(racer: Racer) {
  const slot = racer.loadout.ability;
  if (!slot) return 0;
  if (racer.loadout.running) return racer.loadout.running.remaining;
  return 1 - slot.wait / slot.ability.cooldown;
}

class PlayerHud {
  readonly root: HTMLElement;
  /** Speech bubbles in this half, one per speaker. */
  readonly bubbles = new Map<Object3D, HTMLElement>();
  private readonly place: HTMLElement;
  private readonly time: HTMLElement;
  private readonly speed: HTMLElement;
  private readonly nitro: HTMLElement;
  /** On a sled the nitro gauge shows the sled's trick charging. */
  private readonly trick: boolean;
  private readonly slots: HTMLElement;
  private readonly slotName: HTMLElement;
  private readonly message: HTMLElement;
  private readonly effects = new Map<ScreenEffect, { node: HTMLElement; time: number; length: number }>();
  private denied = 0;
  private slotKey = '';
  private readonly eggs: HTMLElement | null;

  constructor(parent: HTMLElement, racer: Racer, eggs: boolean) {
    this.root = el('div', `vs-half vs-player-${racer.index}`, parent);
    this.root.style.setProperty('--player', playerColors[racer.index]);
    for (const effect of ['dust', 'rainbow', 'flash', 'hit', 'feathers', 'letters', 'snow', 'bubbles'] as const) {
      this.effects.set(effect, { node: el('div', `vs-effect vs-${effect}`, this.root), time: 0, length: 1 });
    }
    const top = el('div', 'vs-top', this.root);
    this.place = el('strong', 'vs-place', top, '1.');
    el('span', 'vs-name', top, `${racer.name} · ${drivers[racer.driverId].name} · ${racer.vehicleName}`);
    this.eggs = eggs ? el('span', 'vs-eggs', top, '🥚 0') : null;
    this.time = el('span', 'vs-time', top, '0:00.0');
    this.message = el('div', 'vs-message', this.root);
    this.message.hidden = true;
    const bottom = el('div', 'vs-bottom', this.root);
    const weapons = el('div', 'vs-weapons', bottom);
    this.slots = el('div', 'vs-slots', weapons);
    this.slotName = el('div', 'vs-slot-name', weapons);
    const gauges = el('div', 'vs-gauges', bottom);
    this.speed = el('div', 'vs-speed', gauges);
    const nitro = el('div', 'vs-nitro', gauges);
    this.trick = !!racer.sled;
    el('span', '', nitro, racer.sled ? racer.sled.special.name : 'Nitro');
    this.nitro = el('i', '', el('div', 'vs-nitro-bar', nitro));
    const keys = racer.sled
      ? racer.device === 'keyboard'
        ? '↑ odraz nohami · ↓ brzda · ←→ zatáčanie · ↓+←/→ šmyk · Shift trik · W zbraň · E použiť · Esc pauza'
        : 'Páčka hore odraz, dole brzda · LT + páčka do boku šmyk · RT alebo B trik · Y zbraň · X použiť · Menu pauza'
      : racer.device === 'keyboard'
        ? '↑↓←→ jazda · Medzerník nitro · W zbraň · E použiť · Esc pauza'
        : 'Páčka jazda · RT nitro · Y zbraň · X použiť · Menu pauza';
    el('div', 'vs-keys', this.root, keys);
  }

  effect(effect: ScreenEffect, seconds: number) {
    const state = this.effects.get(effect)!;
    state.time = state.length = seconds;
  }

  deny() {
    this.denied = 0.35;
  }

  update(dt: number, racer: Racer, raceTime: number, message: string | null) {
    this.place.textContent = `${racer.place}.`;
    if (this.eggs) this.eggs.textContent = `🥚 ${racer.eggs}  −${racer.eggs} s`;
    this.time.textContent = formatTime(racer.finishTime ?? raceTime);
    this.speed.innerHTML = `<b>${Math.round(racer.kart.speed * 3.6)}</b> km/h`;
    this.nitro.style.width = `${Math.round((this.trick ? trickCharge(racer) : racer.kart.nitroCharge) * 100)}%`;
    this.root.classList.toggle('vs-boosting', racer.kart.boosting);
    this.message.hidden = !message;
    if (message) this.message.textContent = message;
    for (const state of this.effects.values()) {
      state.time = Math.max(0, state.time - dt);
      state.node.style.opacity = String(Math.min(1, state.time / Math.min(0.5, state.length)));
    }
    this.denied = Math.max(0, this.denied - dt);
    const view = racer.loadout.view();
    const key = view.map((slot) => `${slot.icon}${slot.kind}`).join();
    if (key !== this.slotKey) {
      this.slotKey = key;
      this.slots.replaceChildren(
        ...view.map((slot) => {
          const node = el('div', `vs-slot vs-slot-${slot.kind}`);
          el('span', 'vs-slot-icon', node).append(icon(slot.icon));
          el('i', 'vs-slot-charge', node);
          el('b', 'vs-slot-count', node);
          return node;
        }),
      );
    }
    for (const [i, slot] of view.entries()) {
      const node = this.slots.children[i] as HTMLElement;
      node.classList.toggle('active', slot.active);
      node.classList.toggle('ready', slot.ready >= 1 && slot.running === undefined);
      node.classList.toggle('running', slot.running !== undefined);
      node.classList.toggle('denied', slot.active && this.denied > 0);
      node.style.setProperty('--ready', String(slot.running !== undefined ? slot.running : slot.ready));
      (node.children[2] as HTMLElement).textContent = slot.charges && slot.charges > 1 ? String(slot.charges) : '';
      if (slot.active) this.slotName.textContent = slot.name;
    }
  }
}

/**
 * The heads-up display of every player at the screen (both halves, or the whole screen against the
 * computer), a progress bar with all racers and the countdown.
 */
export class VersusHud {
  readonly root: HTMLElement;
  private readonly players = new Map<Racer, PlayerHud>();
  private readonly dots = new Map<Racer, HTMLElement>();
  private readonly countdown: HTMLElement;
  private readonly speech = new Map<Object3D, { text: string; time: number; height: number; color: string }>();

  constructor(
    parent: HTMLElement,
    private readonly viewers: readonly Racer[],
    private readonly racers: readonly Racer[],
    eggs = false,
  ) {
    this.root = el('div', `vs-hud ${viewers.length === 1 ? 'vs-solo' : ''}`, parent);
    for (const racer of viewers) this.players.set(racer, new PlayerHud(this.root, racer, eggs));
    if (viewers.length > 1) el('div', 'vs-divider', this.root);
    const progress = el('div', 'vs-progress', this.root);
    el('span', 'vs-progress-flag', progress, '🏁');
    for (const racer of racers) {
      const dot = el('i', 'vs-dot', progress);
      dot.style.background = playerColors[racer.index];
      this.dots.set(racer, dot);
    }
    this.countdown = el('div', 'vs-countdown', this.root);
    this.countdown.hidden = true;
  }

  effect(racer: Racer, effect: ScreenEffect, seconds: number) {
    this.players.get(racer)?.effect(effect, seconds);
  }

  deny(racer: Racer) {
    this.players.get(racer)?.deny();
  }

  /** A speech bubble over `racer`'s head in every view. */
  say(racer: Racer, text: string, seconds: number) {
    this.speech.set(racer.rig.group, { text, time: seconds, height: 2.05, color: playerColors[racer.index] });
  }

  /** A speech bubble over a villager or anything else in the scene. */
  sayAt(anchor: Object3D, text: string, seconds: number, height: number) {
    this.speech.set(anchor, { text, time: seconds, height, color: '#8a6a3a' });
  }

  private placeBubbles(dt: number) {
    for (const [speaker, line] of this.speech) {
      line.time -= dt;
      if (line.time <= 0) this.speech.delete(speaker);
    }
    for (const [viewer, half] of this.players) {
      for (const [speaker, bubble] of half.bubbles) {
        if (!this.speech.has(speaker)) {
          bubble.remove();
          half.bubbles.delete(speaker);
        }
      }
      for (const [speaker, line] of this.speech) {
        let bubble = half.bubbles.get(speaker);
        if (!bubble) {
          bubble = el('div', 'vs-bubble', half.root);
          bubble.style.setProperty('--speaker', line.color);
          half.bubbles.set(speaker, bubble);
        }
        bubble.textContent = line.text;
        speaker.updateMatrixWorld(true);
        const head = speaker.localToWorld(new Vector3(0, line.height, 0)).project(viewer.camera);
        const visible = head.z < 1 && Math.abs(head.x) < 1.2 && Math.abs(head.y) < 1.2;
        bubble.hidden = !visible;
        if (!visible) continue;
        // Keep the whole bubble inside this half of the screen.
        const width = half.root.clientWidth,
          margin = bubble.offsetWidth / 2 + 8;
        const x = Math.min(width - margin, Math.max(margin, ((head.x + 1) / 2) * width));
        const y = Math.min(80, Math.max(14, ((1 - head.y) / 2) * 100));
        bubble.style.left = `${x}px`;
        bubble.style.top = `${y}%`;
      }
    }
  }

  setCountdown(text: string | null) {
    this.countdown.hidden = !text;
    if (text && this.countdown.textContent !== text) {
      this.countdown.textContent = text;
      this.countdown.classList.remove('pop');
      void this.countdown.offsetWidth;
      this.countdown.classList.add('pop');
    }
  }

  update(dt: number, raceTime: number, message: (racer: Racer) => string | null) {
    this.placeBubbles(dt);
    for (const [racer, hud] of this.players) hud.update(dt, racer, raceTime, message(racer));
    for (const racer of this.racers) this.dots.get(racer)!.style.left = `${racer.kart.fraction * 100}%`;
  }

  dispose() {
    this.root.remove();
  }
}
