import { FlowerSeed } from '../weapons/flower';
import type { AbilityDef } from './ability';

const DURATION = 0.7;
const RELEASE = 0.3;
const AHEAD_LINES = ['Rozkvitni, krásavica!', 'Kvetinka, chyť si ho!', 'Malý darček zo záhradky!'];
const BEHIND_LINES = ['Pozor, tu kvitne!', 'Nechám vám tu kvietok!'];

/**
 * Luky throws a magic seed: guided to a spot ahead of the rival in front, or, when he leads, back onto
 * the road behind him. A flower grows there over half the road and holds whoever runs into it.
 */
export const flowerSeed: AbilityDef = {
  id: 'flower-seed',
  name: 'Semienko',
  icon: 'ab-seed',
  description:
    'Hodí semienko pred súpera (keď vedie, tak dozadu). Vyrastie kvet cez pol cesty a kto doň vbehne, toho chápadlami na chvíľu podrží.',
  cooldown: 13,
  start(owner, world) {
    let time = 0;
    let thrown = false;
    owner.throwAnimation();
    const ahead = () =>
      world.racers
        .filter((racer) => racer !== owner && !racer.kart.finished && racer.kart.progress > owner.kart.progress)
        .sort((a, b) => a.kart.progress - b.kart.progress)[0] ?? null;
    const lines = ahead() ? AHEAD_LINES : BEHIND_LINES;
    world.say(owner, lines[Math.floor(Math.random() * lines.length)], 2.2);
    return {
      get remaining() {
        return 1 - Math.min(1, time / DURATION);
      },
      update(dt) {
        time += dt;
        if (!thrown && time >= RELEASE) {
          thrown = true;
          world.spawn(new FlowerSeed({ owner, world, target: ahead() }));
          world.sound('throw', owner);
        }
        return time < DURATION;
      },
      cancel() {
        time = DURATION;
      },
    };
  },
};
