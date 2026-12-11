import janko from '../assets/driver-2.glb?url';
import zdenka from '../assets/mother.glb?url';
import janka from '../assets/sister-rider.glb?url';
import mirka from '../assets/other-sister.glb?url';

export const drivers = {
  janko: { name: 'Janko', url: janko },
  zdenka: { name: 'Zdenka', url: zdenka },
  janka: { name: 'Janka', url: janka },
  mirka: { name: 'Mirka', url: mirka },
} as const;

export type DriverId = keyof typeof drivers;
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
