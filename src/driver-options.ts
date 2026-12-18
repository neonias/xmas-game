import janko from '../assets/driver-2.glb?url';
import zdenka from '../assets/mother.glb?url';
import janka from '../assets/sister-rider.glb?url';
import mirka from '../assets/other-sister.glb?url';
import jankoCartoon from '../assets/driver-2-cartoon.glb?url';
import zdenkaCartoon from '../assets/mother-cartoon.glb?url';
import jankaCartoon from '../assets/sister-rider-cartoon.glb?url';
import mirkaCartoon from '../assets/other-sister-cartoon.glb?url';

export type DriverId = 'janko' | 'zdenka' | 'janka' | 'mirka';
/** `cartoon` is the model used in the cartoon theme, where one has been made. */
export const drivers: Record<DriverId, { name: string; url: string; cartoon?: string }> = {
  janko: { name: 'Janko', url: janko, cartoon: jankoCartoon },
  zdenka: { name: 'Zdenka', url: zdenka, cartoon: zdenkaCartoon },
  janka: { name: 'Janka', url: janka, cartoon: jankaCartoon },
  mirka: { name: 'Mirka', url: mirka, cartoon: mirkaCartoon },
};
export const driverIds = Object.keys(drivers) as DriverId[];
const preference = 'xmas-scooter.driver';

export function loadDriverPreference(): DriverId {
  try {
    const saved = localStorage.getItem(preference) as DriverId | null;
    if (saved && Object.hasOwn(drivers, saved)) return saved;
  } catch {
    // The driver can still be changed for this session.
  }
  return 'janko';
}

export function saveDriverPreference(driver: DriverId) {
  try {
    localStorage.setItem(preference, driver);
  } catch {
    // The driver remains selected for this session.
  }
}
