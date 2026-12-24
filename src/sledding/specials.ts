import type { AbilityDef, AbilityRun } from '../versus/abilities/ability';
import { rivalsOf, type RaceWorld } from '../versus/entities';
import type { Racer } from '../versus/racer';
import { BATH_TIME, COW_PUSH_TIME, GRANNY_TIME, MOO_TIME, ROCKET_TIME, SledPhysics, SPIN_TIME } from './sled-physics';
import { CowCharge, GrannyRaid, SoapTrail } from './special-actors';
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

const pick = <T>(items: readonly T[]) => items[Math.floor(Math.random() * items.length)];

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

/**
 * Turbo Vaňa: the shower at the back blows a cloud of soap bubbles. Whoever is close behind sees nothing for
 * 3 s, and the road behind the tub turns into a soapy slide for a few seconds.
 */
const bath: AbilityDef = {
  id: 'sled-bath',
  name: sleds.vana.special.name,
  icon: 'sp-bubbles',
  description: sleds.vana.special.description,
  cooldown: 9,
  canUse(owner) {
    return !!sledOf(owner);
  },
  start(owner, world) {
    const sled = sledOf(owner)!;
    sled.bath = BATH_TIME;
    world.sound('splat', owner);
    world.say(owner, pick(['Kúpací čas!', 'Bublinky pre všetkých!', 'Kto sa nekúpe, ten sa šmýka!']), 1.6);
    for (const rival of rivalsOf(world, owner)) {
      const behind = (sled.at - rival.kart.at) * sled.sign;
      if (behind > -1 && behind < 16 && Math.abs(rival.kart.lane - sled.lane) < 3.5 && rival.kart.immune <= 0) {
        world.screen(rival, 'bubbles', 3);
        world.say(rival, pick(['Bubliny! Nič nevidím!', 'Mydlo v očiach!', 'Fuj, levanduľa!']), 1.6);
      }
    }
    world.spawn(new SoapTrail(owner, world));
    return timed(BATH_TIME, () => (sled.bath = 0));
  },
};

/**
 * Kravský Expres: the trough moos, the bell rings, and Straka from the cooperative gallops in from behind and
 * pushes the sled with her head for 3 s (a little weaker than the rocket, but longer), knocking aside anyone
 * she runs into. Behind the dogs she pushes too: the team has to run to keep ahead of her.
 */
const moo: AbilityDef = {
  id: 'sled-moo',
  name: sleds.kravsky.special.name,
  icon: 'sp-cow',
  description: sleds.kravsky.special.description,
  cooldown: 10,
  canUse(owner) {
    return !!sledOf(owner);
  },
  start(owner, world) {
    const sled = sledOf(owner)!;
    sled.moo = MOO_TIME;
    world.say(owner, 'MÚÚÚÚÚ!', 1.4);
    world.sound('moo', owner);
    const cow = new CowCharge(owner, sled, world);
    world.spawn(cow);
    return {
      get remaining() {
        return cow.done ? 0 : sled.cowPush > 0 ? sled.cowPush / COW_PUSH_TIME : 1;
      },
      update() {
        return !cow.done;
      },
      cancel() {
        cow.stop();
        sled.moo = 0;
      },
    };
  },
};

/**
 * Nákupný vozík: a pensioner flies in on her broom, lands by the road next to the nearest rival ahead (else the
 * one behind), gets off and sprints after them for a few seconds, pelting them with slippers, then flies off.
 */
const granny: AbilityDef = {
  id: 'sled-granny',
  name: sleds.vozik.special.name,
  icon: 'sp-broom',
  description: sleds.vozik.special.description,
  cooldown: 11,
  canUse(owner, world) {
    return !!sledOf(owner) && !!grannyTarget(owner, world);
  },
  start(owner, world) {
    const sled = sledOf(owner)!;
    const target = grannyTarget(owner, world)!;
    sled.granny = GRANNY_TIME;
    world.sound('whistle', owner);
    world.say(owner, pick(['Babi, tam je!', 'Babka, pomóc!', 'Pani suseda, tamten!']), 1.5);
    const raid = new GrannyRaid(owner, target, world);
    world.spawn(raid);
    let time = 0;
    return {
      get remaining() {
        return raid.over ? 0 : Math.max(0.05, 1 - time / 6.7);
      },
      update(dt) {
        time += dt;
        return !raid.over;
      },
      cancel() {
        raid.stop();
        sled.granny = 0;
      },
    };
  },
};

/** The rival grandma goes after: the nearest one ahead, else the nearest one behind. */
function grannyTarget(owner: Racer, world: RaceWorld) {
  const mine = owner.kart.progress;
  const rivals = rivalsOf(world, owner).filter((rival) => !rival.kart.finished);
  const ahead = rivals.filter((rival) => rival.kart.progress >= mine).sort((a, b) => a.kart.progress - b.kart.progress);
  const behind = rivals.filter((rival) => rival.kart.progress < mine).sort((a, b) => b.kart.progress - a.kart.progress);
  return ahead[0] ?? behind[0] ?? null;
}

export const sledSpecials: Record<SledId, AbilityDef> = { sankostroj: rocket, lopar: spin, vana: bath, kravsky: moo, vozik: granny };
