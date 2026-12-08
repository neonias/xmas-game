import { MathUtils } from 'three';
import { legPlan, RAMP_HEIGHT, RAMP_LENGTH } from './route';

export const EGG_RACE_INTRO = 3.25;
export const GRANDMOTHER_FINISH_TIME = 31;

const returnTrip = legPlan['eggs-return'];
const launchTime = 1.65;

export class EggRace {
  elapsed = 0;

  get at() {
    const time = Math.min(this.elapsed, GRANDMOTHER_FINISH_TIME);
    const distance = time < launchTime ? time ** 2 / (2 * launchTime) : time - launchTime / 2;
    return MathUtils.lerp(returnTrip.start, returnTrip.finish, distance / (GRANDMOTHER_FINISH_TIME - launchTime / 2));
  }

  get finished() {
    return this.elapsed >= GRANDMOTHER_FINISH_TIME;
  }

  place(playerAt: number) {
    return this.finished || this.at < playerAt - 0.01 ? 2 : 1;
  }
}

export function racerLane(at: number) {
  let lane = 0.95;
  for (const hazard of returnTrip.hazards) {
    const turn = 1 - MathUtils.smoothstep(Math.abs(at - hazard.at), 6, 25);
    lane = MathUtils.lerp(lane, hazard.lane > 0 ? -1.32 : 1.32, turn);
  }
  for (const moat of returnTrip.route.moats) {
    lane *= MathUtils.smoothstep(Math.abs(at - moat.at), 13, 30);
  }
  return lane;
}

export function racerHeight(at: number) {
  for (const moat of returnTrip.route.moats) {
    const lip = moat.at + moat.gap / 2;
    const jump = lip - at;
    if (jump >= -RAMP_LENGTH && jump < 0) return RAMP_HEIGHT * (1 + jump / RAMP_LENGTH);
    const flight = moat.gap + 9;
    if (jump >= 0 && jump < flight) {
      const t = jump / flight;
      return (RAMP_HEIGHT + t * 5.3) * (1 - t);
    }
  }
  return 0;
}
