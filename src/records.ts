import { RIDE_LIMITS } from './ride';

export type RecordLeg = 'delivery' | 'eggs';

type PersonalBest = { best: number; last: number; clean: boolean };
type Records = { delivery: PersonalBest | null; eggs: PersonalBest | null; outwardOnly: PersonalBest | null };
const key = 'xmas-scooter.personal-bests';

function readRecord(value: unknown, limit: number): PersonalBest | null {
  if (typeof value !== 'object' || value === null) return null;
  const { best, last, clean } = value as Partial<PersonalBest>;
  if (
    typeof best !== 'number' ||
    !(best > 0) ||
    typeof last !== 'number' ||
    !(last >= best && last <= limit) ||
    typeof clean !== 'boolean'
  )
    return null;
  return { best, last, clean };
}

function readRecords() {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const save = JSON.parse(raw);
    if (save?.version !== 1 && save?.version !== 2) return null;
    // The old egg record covered only the outward ride. Preserve it separately
    // and begin a new record for the full delivery.
    const outwardOnly = readRecord(save.version === 1 ? save.eggs : save.outwardOnly, RIDE_LIMITS.eggs);
    return {
      delivery: readRecord(save.delivery, RIDE_LIMITS.delivery),
      eggs: save.version === 2 ? readRecord(save.eggs, RIDE_LIMITS.eggs + RIDE_LIMITS['eggs-return']) : null,
      outwardOnly,
    };
  } catch {
    return null;
  }
}

export function loadRecords(): Records {
  return readRecords() ?? { delivery: null, eggs: null, outwardOnly: null };
}

export function recordFinish(previous: Records, leg: RecordLeg, elapsed: number, clean: boolean) {
  const saved = readRecords() ?? previous;
  const last = Math.round(elapsed * 10) / 10;
  const best = Math.min(saved[leg]?.best ?? Infinity, last);
  const improved = !saved[leg] || best < saved[leg].best;
  const records = { ...saved, [leg]: { best, last, clean } };
  try {
    localStorage.setItem(key, JSON.stringify({ version: 2, ...records }));
  } catch {
    // The result is still available for the rest of the session.
  }
  return { records, improved };
}
