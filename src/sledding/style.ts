// Style points of the sled run: tricks in the air, drifts, near misses, landing on a rival… Whoever earns
// them shows a label, and the points charge the sled's special (B) faster. Anything in src/sledding may award
// points with `awardStyle`; the race subscribes once with `onStyle` (and clears it with the returned function).

export type StyleAward = { racer: number; points: number; label: string };

const listeners = new Set<(award: StyleAward) => void>();

/** Gives `racer` (0 or 1 in the race's order) `points` (about 5 for a small thing, 25 for a big trick). */
export function awardStyle(racer: number, points: number, label: string) {
  for (const listener of listeners) listener({ racer, points, label });
}

export function onStyle(listener: (award: StyleAward) => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
