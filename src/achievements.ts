import { drivers, type DriverId } from './driver-options';

/** Past tense for the driver: "Porazil" for him, "Porazila" for her. */
type Verb = [male: string, female: string];

export type AchievementGroup = 'Príbeh' | 'Preteky' | 'Pri rampe' | 'Zoskok' | 'Rogalo';

type Achievement = {
  id: string;
  group: AchievementGroup;
  icon: string;
  /** The deed, with the verb first. */
  verb: Verb;
  rest: string;
  /** How to get it, shown while it is still locked. */
  hint: string;
};

const won: Verb = ['Vyhral', 'Vyhrala'];
const beat: Verb = ['Porazil', 'Porazila'];

/** Every achievement, in the order the screen lists them. */
export const achievements: Achievement[] = [
  { id: 'pizza', group: 'Príbeh', icon: '🍕', verb: ['Doniesol', 'Doniesla'], rest: 'pizzu od Huberta', hint: 'Dokonči 1. úroveň.' },
  { id: 'crocodile', group: 'Príbeh', icon: '🐊', verb: beat, rest: 'krokodíla', hint: 'Vyhraj súboj pri priekope.' },
  { id: 'crocodile-ult', group: 'Príbeh', icon: '⚡', verb: beat, rest: 'krokodíla ultinou', hint: 'Ukonči súboj s krokodílom ultinou.' },
  { id: 'crocodile-flawless', group: 'Príbeh', icon: '🛡️', verb: beat, rest: 'krokodíla bez jediného zranenia', hint: 'Krokodíl ťa ani raz nesmie zasiahnuť.' },
  { id: 'eggs', group: 'Príbeh', icon: '🥚', verb: ['Doviezol', 'Doviezla'], rest: 'vajíčka od starej mamy', hint: 'Dokonči 2. úroveň.' },
  { id: 'egg-race', group: 'Príbeh', icon: '👵', verb: ['Predbehol', 'Predbehla'], rest: 'starú mamu', hint: 'Vyhraj preteky so starou mamou cestou domov.' },
  { id: 'cake', group: 'Príbeh', icon: '🍰', verb: ['Vybral', 'Vybrala'], rest: 'si u suseda ten správny koláč', hint: 'U suseda si vyber dobrý koláč, nie ten jeho.' },
  { id: 'story', group: 'Príbeh', icon: '🎁', verb: ['Dokončil', 'Dokončila'], rest: 'celý príbeh', hint: 'Otvor darček na konci príbehu.' },
  { id: 'race-to-grandma', group: 'Preteky', icon: '🏁', verb: won, rest: 'preteky k starej mame', hint: 'Vyhraj preteky na trati Ku babke.' },
  { id: 'race-from-grandma', group: 'Preteky', icon: '🏁', verb: won, rest: 'preteky od starej mamy', hint: 'Vyhraj preteky na trati Od babky.' },
  { id: 'race-village-loop', group: 'Preteky', icon: '🏁', verb: won, rest: 'preteky okolo dediny', hint: 'Vyhraj preteky na trati Kolečko okolo dediny.' },
  { id: 'race-sled-hill', group: 'Preteky', icon: '🛷', verb: won, rest: 'sánkovačku z kopca', hint: 'Vyhraj Sánkovačku z kopca.' },
  { id: 'race-computer', group: 'Preteky', icon: '🤖', verb: beat, rest: 'počítač v pretekoch', hint: 'Vyhraj preteky proti počítaču.' },
  { id: 'arena-duel', group: 'Pri rampe', icon: '⚔️', verb: beat, rest: 'súpera v boji s mečom', hint: 'Vyhraj súboj mečmi pri rampe.' },
  { id: 'arena-snowball', group: 'Pri rampe', icon: '❄️', verb: won, rest: 'guľovačku', hint: 'Vyhraj guľovačku pri rampe.' },
  { id: 'arena-crank', group: 'Pri rampe', icon: '🚧', verb: ['Zdvihol', 'Zdvihla'], rest: 'rampu skôr ako súper', hint: 'Vyhraj točenie kľukou pri rampe.' },
  { id: 'arena-sumo', group: 'Pri rampe', icon: '🤼', verb: beat, rest: 'súpera v sumo', hint: 'Vyhraj sumo pri rampe.' },
  { id: 'skydive-sacrifice', group: 'Zoskok', icon: '🪂', verb: ['Obetoval', 'Obetovala'], rest: 'sa pri zoskoku za druhého', hint: 'Pri zoskoku sa odpoj, aby druhý pristál bezpečne.' },
  { id: 'skydive-hay', group: 'Zoskok', icon: '🌾', verb: ['Pristál', 'Pristála'], rest: 'v kope sena', hint: 'Pri zoskoku sa neodpojí nikto.' },
  { id: 'skydive-bullseye', group: 'Zoskok', icon: '🎯', verb: ['Pristál', 'Pristála'], rest: 'presne v strede terča', hint: 'Pristaň s padákom do stredu terča.' },
  { id: 'skydive-geese', group: 'Zoskok', icon: '🦆', verb: ['Uhol', 'Uhla'], rest: 'sa všetkým husiam', hint: 'Pri zoskoku sa nezraz so žiadnou husou.' },
  { id: 'glide-sacrifice', group: 'Rogalo', icon: '🪁', verb: ['Pustil', 'Pustila'], rest: 'sa pri lete na rogale, aby druhý doletel domov', hint: 'Pri lete na rogale sa pusti, aby druhý pristál bezpečne.' },
  { id: 'glide-hay', group: 'Rogalo', icon: '🌾', verb: ['Pristál', 'Pristála'], rest: 'v kope sena pri dome', hint: 'Pri lete na rogale sa nepustí nikto.' },
  { id: 'glide-bullseye', group: 'Rogalo', icon: '🏠', verb: ['Pristál', 'Pristála'], rest: 'presne pred domom', hint: 'Pristaň s rogalom do stredu terča pred domom.' },
  { id: 'glide-firebolt', group: 'Rogalo', icon: '🧹', verb: ['Chytil', 'Chytila'], rest: 'Ohnivú strelu skôr ako Harry', hint: 'V Harryho vetve chyť Ohnivú strelu skôr ako on.' },
  { id: 'glide-winner', group: 'Rogalo', icon: '🏆', verb: won, rest: 'súboj o body pri lete na rogale', hint: 'Získaj pri lete na rogale viac bodov ako druhý.' },
  { id: 'glide-cave', group: 'Rogalo', icon: '🦇', verb: ['Preletel', 'Preletela'], rest: 'jaskyňou bez jediného nárazu', hint: 'Prejdi na rogale jaskyňou bez nárazu.' },
];

export type AchievementId = (typeof achievements)[number]['id'];

const storageKey = 'xmas-scooter.achievements';
type Store = Partial<Record<DriverId, Record<string, number>>>;

function load(): Store {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) ?? '{}') as unknown;
    return value && typeof value === 'object' ? (value as Store) : {};
  } catch {
    return {};
  }
}

/** The deed for this driver: "Porazila krokodíla". */
export function achievementTitle(achievement: Achievement, driver: DriverId) {
  // Mima (only in the skydive) is not among the drivers: the feminine form fits her.
  return `${achievement.verb[drivers[driver]?.male ? 0 : 1]} ${achievement.rest}`;
}

/** When each achievement was earned by `driver` (ms since 1970), by id. */
export function earned(driver: DriverId): Record<string, number> {
  return load()[driver] ?? {};
}

/**
 * Marks an achievement as earned by `driver`. Returns its title the first time (for a toast), else null.
 * Storage may be unavailable: then nothing is kept, and nothing breaks.
 */
export function unlock(driver: DriverId, id: string): string | null {
  const achievement = achievements.find((entry) => entry.id === id);
  if (!achievement) return null;
  const store = load();
  const own = (store[driver] ??= {});
  if (own[id]) return null;
  own[id] = Date.now();
  try {
    localStorage.setItem(storageKey, JSON.stringify(store));
  } catch {
    return null;
  }
  return achievementTitle(achievement, driver);
}
