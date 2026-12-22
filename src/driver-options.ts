import janko from '../assets/driver-2-alternative-3.glb?url';
import zdenka from '../assets/mother-alternative.glb?url';
import janka from '../assets/sister-rider.glb?url';
import mirka from '../assets/other-sister-alternative.glb?url';
import jankoCartoon from '../assets/driver-2-alternative-cartoon.glb?url';
import zdenkaCartoon from '../assets/mother-alternative-cartoon.glb?url';
import jankaCartoon from '../assets/sister-rider-cartoon.glb?url';
import mirkaCartoon from '../assets/other-sister-alternative-cartoon.glb?url';
import patrik from '../assets/patrik.glb?url';
import patrikCartoon from '../assets/patrik-cartoon.glb?url';
import luky from '../assets/luky-alternative-3.glb?url';
import lukyCartoon from '../assets/luky-alternative-3-cartoon.glb?url';
import mato from '../assets/mato.glb?url';
import matoCartoon from '../assets/mato-cartoon.glb?url';

export type DriverId = 'janko' | 'zdenka' | 'janka' | 'mirka' | 'patrik' | 'luky' | 'mato';
/** `cartoon` is the model used in the cartoon theme, where one has been made. `male` picks the masculine form in texts. */
export const drivers: Record<DriverId, { name: string; url: string; cartoon?: string; male?: boolean }> = {
  janko: { name: 'Janko', url: janko, cartoon: jankoCartoon, male: true },
  zdenka: { name: 'Zdenka', url: zdenka, cartoon: zdenkaCartoon },
  janka: { name: 'Janka', url: janka, cartoon: jankaCartoon },
  mirka: { name: 'Mirka', url: mirka, cartoon: mirkaCartoon },
  patrik: { name: 'Paťo', url: patrik, cartoon: patrikCartoon, male: true },
  luky: { name: 'Luky', url: luky, cartoon: lukyCartoon, male: true },
  mato: { name: 'Mato', url: mato, cartoon: matoCartoon, male: true },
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
