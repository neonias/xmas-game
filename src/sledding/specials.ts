import type { AbilityDef, AbilityRun } from '../versus/abilities/ability';
import { rivalsOf } from '../versus/entities';
import type { Racer } from '../versus/racer';
import { ROAR_TIME, ROCKET_TIME, SledPhysics, SPIN_TIME } from './sled-physics';
import { sleds, type SledId } from './sleds';

/** The sled under a racer in the sled race. */
export function sledOf(racer: Racer) {
  return racer.kart instanceof SledPhysics ? racer.kart : null;
}

/** A run that only waits for its effect (kept on the sled physics) to end. */
function timed(seconds: number, cancel: () => void, onEnd?: () => void): AbilityRun {
  let time = 0;
  let over = false;
  return {
    get remaining() {
      return Math.max(0, 1 - time / seconds);
    },
    update(dt) {
      time += dt;
      if (time < seconds) return true;
      if (!over) {
        over = true;
        onEnd?.();
      }
      return false;
    },
    cancel() {
      if (!over) {
        over = true;
        cancel();
      }
      time = seconds;
    },
  };
}

const overheated = ['To nebol dym. To bola… tradícia.', 'Kto tu cíti pálenie?', 'Prehriate! 🔥'];

/** Sánkostroj 3000: the fire extinguisher roars for 2 s and fires the sled forward. */
const rocket: AbilityDef = {
  id: 'sled-rocket',
  name: sleds.sankostroj.special.name,
  icon: 'sp-rocket',
  description: sleds.sankostroj.special.description,
  cooldown: 10,
  canUse(owner) {
    return !!sledOf(owner) && owner.kart.held === 0;
  },
  start(owner, world) {
    const sled = sledOf(owner)!;
    sled.startRocket();
    world.sound('boost', owner);
    return timed(
      ROCKET_TIME,
      () => (sled.rocket = 0),
      () => {
        if (Math.random() < 0.5) world.say(owner, overheated[Math.floor(Math.random() * overheated.length)], 2);
      },
    );
  },
};

/** Lopár Blesk: a 360° spin on the spot; nothing touches it meanwhile, and it showers the ones behind with snow. */
const spin: AbilityDef = {
  id: 'sled-spin',
  name: sleds.lopar.special.name,
  icon: 'sp-spin',
  description: sleds.lopar.special.description,
  cooldown: 7,
  canUse(owner) {
    return !!sledOf(owner) && !owner.kart.airborne && owner.kart.held === 0;
  },
  start(owner, world) {
    const sled = sledOf(owner)!;
    sled.startSpin();
    world.sound('whistle', owner);
    for (const rival of rivalsOf(world, owner)) {
      const behind = (sled.at - rival.kart.at) * sled.sign;
      if (behind > 0 && behind < 14 && Math.abs(rival.kart.lane - sled.lane) < 3.2) {
        world.screen(rival, 'snow', 1.6);
        if (!rival.isBot) world.say(rival, 'Fuj, sneh!', 1.2);
      }
    }
    return timed(SPIN_TIME, () => (sled.spin = 0));
  },
};

/** Pancierové rohačky: grandad roars „Uhnite!“ and everyone just ahead jumps aside, slowed for 3 s. */
const roar: AbilityDef = {
  id: 'sled-roar',
  name: sleds.rohacky.special.name,
  icon: 'sp-roar',
  description: sleds.rohacky.special.description,
  cooldown: 11,
  canUse(owner) {
    return !!sledOf(owner);
  },
  start(owner, world) {
    const sled = sledOf(owner)!;
    sled.roar = ROAR_TIME;
    world.say(owner, 'UHNITEEE!', 1.8);
    world.sound('muscle', owner);
    for (const rival of rivalsOf(world, owner)) {
      const other = sledOf(rival);
      if (!other || other.finished) continue;
      const ahead = (other.at - sled.at) * sled.sign;
      if (ahead < -1 || ahead > 18 || Math.abs(other.lane - sled.lane) > 3.5) continue;
      // Away from the roarer's line, towards the wider side if they are level.
      const across = (other.lane - sled.lane) * sled.sign;
      const away = Math.sign(across) || (other.lane * sled.sign > 0 ? 1 : -1);
      if (other.scare(3, away * 3.2)) {
        world.say(rival, 'Jój, dedo!', 1.4);
        world.screen(rival, 'flash', 0.25);
      }
    }
    return timed(ROAR_TIME, () => (sled.roar = 0));
  },
};

export const sledSpecials: Record<SledId, AbilityDef> = { sankostroj: rocket, lopar: spin, rohacky: roar };
