import './style.css';
import mayorPosterUrl from '../assets/mayor.png?url';
import { drawCartoonPoster } from './cartoon-art';
import { ScooterAudio } from './audio';
import { CakeGame } from './cake-game';
import { renderCakes, type Cake } from './cake-art';
import { ExhaustPreview } from './exhaust-preview';
import { readGamepad } from './gamepad';
import { drivers, loadDriverPreference, saveDriverPreference, type DriverId } from './driver-options';
import { unlock } from './achievements';
import { GameOptions } from './game-options';
import { VersusMode, type VersusKind, type VersusVariant } from './versus/versus';
import { SkydiveMode } from './skydive/skydive';
import { glideKind } from './hangglide/glide';
import { secretGate } from './secret-gate';
import { loadThemePreference, saveThemePreference, type Theme } from './theme';
import { loadVehiclePreference, saveVehiclePreference, vehicles, type VehicleId } from './vehicle-specs';
import { loadRecords, recordFinish, type RecordLeg } from './records';
import { EGG_HANDOFF_DURATION, EGG_HANDOFF_GROWTH_END, HIPPO_RUN_TIME, SPEAKER_OFF_TIME, World, type Shot } from './world';
import { EGG_RACE_INTRO } from './egg-race';
import { CROCODILE_HEALTH, DOG, MOAT_INTRO, MoatEncounter, PLAYER_HEALTH, ULT_CHARGE } from './moat';
import { preloadElza } from './versus/abilities/elza-model';
import {
  RIDE_LIMITS,
  loadCheckpoint,
  FUEL_PRICE,
  PRICE,
  REQUIRED_EGGS,
  STARTING_EGGS,
  Ride,
  saveCheckpoint,
  type Checkpoint,
  type Tool,
  type Upgrade,
} from './ride';
import { neighborStop, sisterStop, type Leg } from './route';

function element<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}

const game = element('game');
const canvas = element<HTMLCanvasElement>('scene');
const panel = element('panel');
const content = element('panel-content');
const mission = element('mission');
const level = element('level');
const objective = element('objective');
const racePosition = element('race-position');
const raceBanner = element('race-banner');
const progress = element('route-progress');
const metric = element('metric');
const stopwatch = element('stopwatch');
const stopwatchValue = element('stopwatch-value');
const stopwatchHand = element('stopwatch-hand');
const metricValue = element('metric-value');
const pauseButton = element<HTMLButtonElement>('pause');
const notice = element('notification');
const characterQuote = element('character-quote');
const dogQuote = element('dog-quote');
const mayorQuote = element('mayor-quote');
const mayorLeaflet = element('mayor-leaflet');
const speed = element('speed');
const speedValue = element('speed-value');
const footStatus = element('foot-status');
const keyboard = element('keyboard');
const controllerHint = element('controller');
const upLabel = element('up-label');
const downLabel = element('down-label');
const nitroKey = element('nitro-key');
const touch = element('touch');
const touchDirections = touch.querySelectorAll<HTMLButtonElement>('button[data-drive]');
const touchNitro = touch.querySelector<HTMLButtonElement>('[data-drive="nitro"]')!;
const nitro = element('nitro');
const nitroCharge = element<HTMLProgressElement>('nitro-charge');
const fuel = element('fuel');
const fuelLevel = element<HTMLProgressElement>('fuel-level');
const interactButton = element<HTMLButtonElement>('interact');
const interactKey = interactButton.querySelector('kbd')!;
const interactionLabel = element('interaction-label');
const inventory = element<HTMLDialogElement>('inventory');
const inventoryMessage = element('inventory-message');
const closeInventoryButton = element<HTMLButtonElement>('close-inventory');
const inventoryTools = [...inventory.querySelectorAll<HTMLButtonElement>('button[data-tool]')];
const soundButton = element<HTMLButtonElement>('sound');
const replayNav = element('level-replay');
const secretMenuButton = element<HTMLButtonElement>('secret-menu');
const achievementToast = element('achievement-toast');
let toastTimer = 0;

/** Unlocks achievements for the current driver and announces the new ones at the top of the screen. */
function achieve(...ids: string[]) {
  const titles = ids.flatMap((id) => unlock(world.driverId, id) ?? []);
  if (!titles.length) return;
  achievementToast.textContent = `🏆 Nový úspech: ${titles.join(' · ')}`;
  achievementToast.hidden = false;
  achievementToast.classList.remove('pop');
  void achievementToast.offsetWidth;
  achievementToast.classList.add('pop');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (achievementToast.hidden = true), 4200);
  audio.reward();
}
const cakeOverlay = element('cake-game');
const moatHud = element('moat-hud');
const moatCue = element('moat-cue');
const fightHealth = element('fight-health');
const fightAnnouncement = element('fight-announcement');
const jankoHealth = element<HTMLMeterElement>('janko-health');
const fighterName = element('fighter-name');
const crocodileHealth = element<HTMLMeterElement>('crocodile-health');
const fightControls = element('fight-controls');
const fightSwingKey = element('fight-swing').querySelector('kbd')!;
const fightSwingLabel = element('fight-swing-label');
const fightUlt = element<HTMLButtonElement>('fight-ult');
const fightUltKey = fightUlt.querySelector('kbd')!;
const fightUltLabel = element('fight-ult-label');
const fightBriefing = element('fight-briefing');
const briefingStart = element<HTMLButtonElement>('briefing-start');
/** The encounter the briefing was last filled for, so it is built once per fight. */
let briefed: MoatEncounter | null = null;
const audio = new ScooterAudio();
const cakes = new CakeGame();

const labels = {
  outbound: ['1. úroveň · Pizza', 'Zájdi do hostinca Hubert'],
  delivery: ['1. úroveň · Pizza', 'Dovez pizzu domov'],
  eggs: ['2. úroveň · Vajcia', 'Zájdi k starej mame'],
  'eggs-return': ['2. úroveň · Vajcia', `Dovez aspoň ${REQUIRED_EGGS} vajíčka`],
  neighbor: ['3. úroveň · Sused', 'Prejdi cez cestu k susedovi'],
} as const;

type Screen =
  | 'welcome'
  | 'riding'
  | 'hubert'
  | 'short'
  | 'no-fuel-money'
  | 'cold'
  | 'pizza-home'
  | 'eggs-timeout'
  | 'eggs-short'
  | 'choose'
  | 'equipped'
  | 'eggs'
  | 'eggs-pickup'
  | 'egg-race-intro'
  | 'eggs-handoff'
  | 'neighbor-intro'
  | 'neighbor-greet'
  | 'neighbor-offer'
  | 'cake-game'
  | 'cake-bite'
  | 'neighbor-switch'
  | 'neighbor-silent'
  | 'gift'
  | 'revealed'
  | 'replay-finished'
  | 'moat'
  | 'moat-paused'
  | 'moat-lost'
  | 'paused';
type Quote = { speaker: 'home' | 'grandmother' | 'driver' | 'racer' | 'dog' | 'mayor' | 'busdriver' | 'harry'; text: string };
const quotes: Partial<Record<Screen, Quote>> = {
  welcome: { speaker: 'home', text: 'Dala by som si pizzu!' },
  'pizza-home': { speaker: 'home', text: 'Dik. Môže byť.' },
};

function screenQuote(screen: Screen, driver: DriverId): Quote | undefined {
  if (screen === 'gift') {
    return { speaker: 'home', text: `Dik. No čo, chutilo, ${drivers[driver].name}?` };
  }
  if (screen === 'eggs-pickup') {
    const recipient = driver === 'janka' ? 'Mirke' : 'Janke';
    return { speaker: 'grandmother', text: `Povedz ${recipient}, že keď chce mať cici aj rici, musí jesť!` };
  }
  return quotes[screen];
}

const cakePraise: Quote = { speaker: 'driver', text: 'Mňam.' };
const eggThanks: Quote = { speaker: 'home', text: 'Dik za vajcá. Teraz mám fakt cici aj rici.' };

type Action = { label: string; handler: () => void };
type ReplayLevel = 1 | 2 | 3;
type CompletedCheckpoint = { phase: 'gift' | 'revealed'; upgrade: Upgrade };
const saved = loadCheckpoint();
let checkpoint: Checkpoint = saved ?? { phase: 'outbound', upgrade: null };
let replay: { level: ReplayLevel; saved: CompletedCheckpoint } | null = null;
let records = loadRecords();
const secondsFormat = new Intl.NumberFormat('sk-SK', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
let ride = new Ride('outbound', null);
let screen: Screen = 'welcome';
let shot: Shot = 'home';
let world: World;
let versus: VersusMode | undefined;
let skydive: SkydiveMode | undefined;
let glide: SkydiveMode | undefined;
/** The skydive or the hang-glider flight, if one is running. */
function flightActive() {
  return !!skydive?.active || !!glide?.active;
}
const gameOptions = new GameOptions(() => world, changeDriver, changeReward, changeTheme, changeVehicle);
let wasBoosting = false;
let repaintUnderOptions = false;
let exhaustPreview: ExhaustPreview | undefined;
let paintBackdrop = true;
let lastFrame = 0;
let remainder = 0;
let noticeTime = 0;
let noticePriority = false;
let handoffTime = 0;
let raceIntroTime = 0;
let handoffRecord = false;
let cakeBite: { time: number; homemade: boolean } | null = null;
// Seconds since the driver greeted Gabina the hippo, while the exchange lasts.
let hippoTalk: number | null = null;
// The dog answers 1.5 s after the driver's greeting.
const HIPPO_REPLY = 1.5;
const HIPPO_END = 5.5;
// Seconds since the mayor jumped out of his bush, and how the meeting went.
let mayorTalk: { time: number; outcome: 'out' | 'hit' | 'miss' } | null = null;
const MAYOR_LANDED = 1.3;
const MAYOR_END = 5;
const MAYOR_AMBUSH = false;
// Seconds since the driver noticed the handbrake was still on.
let handbrakeTalk: number | null = null;
const HANDBRAKE_TALK_END = 3.2;

/** His leaflet slapped across the screen: the real poster, or its cartoon in the cartoon theme. */
function slapLeaflet() {
  mayorLeaflet.replaceChildren();
  if (world.currentTheme === 'cartoon') {
    const canvas = document.createElement('canvas');
    canvas.width = 300;
    canvas.height = 420;
    drawCartoonPoster(canvas.getContext('2d')!, 300, 420);
    mayorLeaflet.append(canvas);
  } else {
    const image = new Image();
    image.src = mayorPosterUrl;
    image.alt = 'Leták kandidáta na starostu';
    mayorLeaflet.append(image);
  }
  mayorLeaflet.hidden = false;
  mayorLeaflet.classList.remove('slap');
  void mayorLeaflet.offsetWidth;
  mayorLeaflet.classList.add('slap');
}
mayorLeaflet.addEventListener('animationend', () => (mayorLeaflet.hidden = true));
const cakeImages: Partial<Record<Theme, Record<Cake, string>>> = {};
let speakerSwitchTime = 0;
let selectedTool: Tool | null = null;
let moatEncounter: MoatEncounter | null = null;
const keys = new Set<string>();
const fingers = new Map<string, HTMLButtonElement>();
type GamepadInput = ReturnType<typeof readGamepad>;
let gamepad: GamepadInput = null;
let gamepadInput: GamepadInput = null;
let gamepadFocused = document.hasFocus();
const hasTouch = navigator.maxTouchPoints > 0;
const nativeTouch = 'TouchEvent' in window;
type DriveAction = 'throttle' | 'brake' | 'left' | 'right' | 'camera-left' | 'camera-right' | 'nitro';
const bindings: Partial<Record<string, DriveAction>> = {
  ArrowUp: 'throttle',
  KeyW: 'throttle',
  ArrowDown: 'brake',
  KeyS: 'brake',
  ArrowLeft: 'left',
  KeyA: 'camera-left',
  ArrowRight: 'right',
  KeyD: 'camera-right',
  Space: 'nitro',
  ShiftLeft: 'nitro',
  ShiftRight: 'nitro',
};
const fixedStep = 1 / 120;

function clearInput() {
  keys.clear();
  for (const control of fingers.values()) delete control.dataset.held;
  fingers.clear();
  gamepadInput = null;
}
function pressed(action: DriveAction) {
  return (
    [...keys].some((key) => bindings[key] === action) ||
    [...fingers.values()].some((control) => control.dataset.drive === action) ||
    (!inventory.open && !!gamepadInput?.[action])
  );
}

function refreshControlHints() {
  keyboard.hidden = screen !== 'riding' || !!gamepad;
  controllerHint.hidden = !gamepad || (panel.hidden && cakeOverlay.hidden && screen !== 'riding' && screen !== 'moat');
  if (controllerHint.hidden) return;

  if (screen === 'moat') {
    controllerHint.textContent = 'Xbox · Ľavá páčka / D-pad pohyb · Menu pauza';
  } else if (screen === 'riding') {
    controllerHint.textContent = ride.foot
      ? 'Xbox · Ľavá páčka / D-pad pohyb · Menu pauza'
      : 'Xbox · Ľavá páčka / D-pad: ← → smer, ↑ plyn, ↓ brzda · LT brzda · RT nitro · Pravá páčka kamera · Menu pauza';
  } else {
    controllerHint.textContent = 'Xbox · Ľavá páčka / D-pad výber · A potvrdiť';
  }
}

function commit(next: Checkpoint) {
  checkpoint = next;
  if (!replay) saveCheckpoint(next);
}

function isComplete(checkpoint: Checkpoint): checkpoint is CompletedCheckpoint {
  return checkpoint.phase === 'gift' || checkpoint.phase === 'revealed';
}

function startReplay(level: ReplayLevel) {
  const saved = replay?.saved ?? checkpoint;
  if (!isComplete(saved)) return;
  replay = { level, saved };
  if (level === 1) {
    begin();
  } else if (level === 2) {
    commit({ phase: 'eggs', upgrade: saved.upgrade });
    prepareEggs();
  } else {
    commit({ phase: 'neighbor', upgrade: saved.upgrade });
    neighborIntro();
  }
}

function finishReplay(mode: 'delivery' | 'eggs', improved: boolean) {
  const [tag, title] =
    mode === 'delivery' ? ['1. úroveň splnená', 'Pizza je doma!'] : ['2. úroveň splnená', 'Vajíčka sú doma!'];
  overlay(
    'replay-finished',
    'home-handoff',
    tag,
    title,
    '',
    [{ label: 'Späť k odmene', handler: exitReplay }],
    {
      records: mode,
      improved,
    },
  );
}

function exitReplay() {
  if (!replay) return;
  checkpoint = replay.saved;
  replay = null;
  restore();
}

function setRide(leg: Leg) {
  moatEncounter = null;
  ride = new Ride(leg, checkpoint.upgrade, checkpoint.phase === 'eggs-return' && checkpoint.race);
  hippoTalk = null;
  mayorTalk = null;
  if (handbrakeTalk !== null) characterQuote.hidden = true;
  handbrakeTalk = null;
  mayorQuote.hidden = mayorLeaflet.hidden = true;
  setSelectedTool(null);
  if (leg === 'neighbor') {
    audio.stopEngines();
    if (checkpoint.phase === 'neighbor-return') ride.startStreetReturn();
  }
  world.setLeg(leg, checkpoint.upgrade);
  ride.icy = world.currentTheme === 'winter';
  ride.vehicle = vehicles[world.vehicleId];
  // Andrej Vanderflit's ambush from the bush is switched off for now; set MAYOR_AMBUSH to bring it back.
  ride.mayorAhead = MAYOR_AMBUSH && leg === 'eggs';
  // Zdenka and the sisters set off at the start of a level with the handbrake still on (the line is feminine).
  ride.handbrakeOn = (leg === 'outbound' || leg === 'eggs') && !drivers[world.driverId].male;
}

function speakerPowered() {
  return ride.leg === 'neighbor' &&
    (checkpoint.phase === 'neighbor' || checkpoint.phase === 'cake') &&
    (screen !== 'neighbor-switch' || speakerSwitchTime < SPEAKER_OFF_TIME);
}

function syncSpeakerAudio() {
  audio.setSpeaker(
    speakerPowered(),
    screen === 'paused' || gameOptions.dialog.open || document.hidden || !!versus?.active || flightActive(),
  );
  syncFestiveMusic();
}

function syncFestiveMusic() {
  const encounter = moatEncounter;
  const fighting = !!encounter && !encounter.dog && !encounter.outcome && screen === 'moat';
  const theme = world?.currentTheme;
  // The sled run is always a snowy Christmas: it has the winter theme's song whatever the story's look.
  const track = versus?.sledding ? 'xmas' : theme === 'winter' ? 'xmas' : theme === 'cartoon' ? 'cartoon' : null;
  audio.setThemeMusic(track && !document.hidden && !speakerPowered() && !fighting ? track : null);
}

function themedCakes(theme: Theme) {
  return (cakeImages[theme] ??= renderCakes(world.renderer, theme));
}

function changeVehicle(id: VehicleId) {
  if (!world) return;
  world.selectVehicle(id);
  ride.vehicle = vehicles[id];
  audio.setVehicleSound(world.vehicleSound);
  saveVehiclePreference(id);
  paintBackdrop = repaintUnderOptions = true;
}

async function changeTheme(theme: Theme) {
  if (!world || world.currentTheme === theme) return;
  // Let the dialog show its status before the new village is built.
  await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
  audio.unlock();
  await world.setTheme(theme);
  saveThemePreference(theme);
  ride.icy = theme === 'winter';
  if (screen === 'cake-game') cakes.setTheme(themedCakes(theme), theme);
  if (screen === 'neighbor-offer') hearOffer();
  paintBackdrop = repaintUnderOptions = true;
  syncFestiveMusic();
}

/** Whether Elza's song is on: it replaces the fight music while Mato is Elza. */
let elzaSong = false;
/** Whether the Pokémon song is on: it plays while Janka's Pikachu wins the fight. */
let pokemonSong = false;

function syncFightAudio() {
  const encounter = moatEncounter;
  const running = screen === 'moat' && !gameOptions.dialog.open && !document.hidden && !!encounter?.active;
  const elza = running && !!encounter?.elza;
  if (elza !== elzaSong) {
    elzaSong = elza;
    audio.elzaMusic(elza, 0.8);
  }
  const pikachu = screen === 'moat' && !gameOptions.dialog.open && !document.hidden
    && encounter?.finisher === 'pikachu';
  if (pikachu !== pokemonSong) {
    pokemonSong = pikachu;
    audio.pokemonMusic(pikachu);
  }
  if (!encounter || encounter.dog || encounter.outcome) {
    audio.setFightMusic('idle');
  } else {
    audio.setFightMusic(running && !elza ? 'playing' : 'paused');
  }
  syncFestiveMusic();
}

async function changeDriver(id: DriverId) {
  await world.selectDriver(id, ride.upgrade);
  fighterName.textContent = drivers[id].name;
  saveDriverPreference(id);
  paintBackdrop = true;
  if (screen === 'equipped' && checkpoint.upgrade === 'helmet') showEquipped('helmet');
}

function changeReward(upgrade: Upgrade) {
  if (!checkpoint.upgrade || checkpoint.upgrade === upgrade) return;
  commit({ ...checkpoint, upgrade });
  ride.upgrade = upgrade;
  world.setUpgrade(upgrade);
  paintBackdrop = true;
  if (screen === 'equipped') showEquipped(upgrade);
}

/**
 * The race for two, or against the computer; or the sled run (`kind` null: it asks which first).
 * The story pauses where it is and carries on after the race mode closes.
 */
function openVersus(kind: VersusKind | null = 'duel', variant: VersusVariant = 'race') {
  if (!world) return;
  versus ??= new VersusMode(world, audio, game, closedVersus);
  if (gameOptions.dialog.open) gameOptions.dialog.close();
  if (screen === 'riding' || screen === 'moat') togglePause();
  clearInput();
  audio.stopEngines();
  game.toggleAttribute('data-versus', true);
  versus.open(kind, variant);
  syncSpeakerAudio();
  syncFightAudio();
}

function closedVersus() {
  game.removeAttribute('data-versus');
  clearInput();
  lastFrame = 0;
  paintBackdrop = repaintUnderOptions = true;
  syncSpeakerAudio();
  syncFightAudio();
  refreshControlHints();
}

/** The skydive for Paťo and Mima. Like the race mode, the story waits where it is. */
function openSkydive() {
  if (!world) return;
  skydive ??= new SkydiveMode(world, audio, game, closedSkydive);
  openFlight(skydive);
}

/** The hang-glider flight for Paťo and Mima, the skydive's alternative. */
function openGlide() {
  if (!world) return;
  glide ??= new SkydiveMode(world, audio, game, closedSkydive, glideKind);
  openFlight(glide);
}

function openFlight(mode: SkydiveMode) {
  if (gameOptions.dialog.open) gameOptions.dialog.close();
  if (screen === 'riding' || screen === 'moat') togglePause();
  clearInput();
  audio.stopEngines();
  game.toggleAttribute('data-skydive', true);
  mode.open();
  syncSpeakerAudio();
  syncFightAudio();
}

function closedSkydive() {
  game.removeAttribute('data-skydive');
  clearInput();
  lastFrame = 0;
  paintBackdrop = repaintUnderOptions = true;
  syncSpeakerAudio();
  syncFightAudio();
  refreshControlHints();
}

function openGameOptions() {
  if (!world) return;
  clearInput();
  gameOptions.show(checkpoint.upgrade);
  cakes.setPaused(true);
  audio.stopEngines();
  syncSpeakerAudio();
  syncFightAudio();
}

function visual(next: Screen, camera: Shot) {
  clearInput();
  closeInventory();
  canvas.style.cursor = '';
  remainder = 0;
  notice.hidden = true;
  raceBanner.hidden = true;
  racePosition.hidden = true;
  characterQuote.hidden = dogQuote.hidden = true;
  characterQuote.textContent = screenQuote(next, world.driverId)?.text ?? '';
  exhaustPreview?.dispose();
  exhaustPreview = undefined;
  paintBackdrop = true;
  noticeTime = 0;
  noticePriority = false;
  screen = next;
  shot = camera;
  const riding = next === 'riding';
  const cutscene = next === 'eggs-handoff' || next === 'egg-race-intro' || next === 'cake-bite' || next === 'neighbor-switch';
  const moat = next === 'moat';
  const cakeGame = next === 'cake-game';
  const street = ride.leg === 'neighbor';
  game.dataset.screen = riding || cutscene || cakeGame || moat ? 'ride' : 'panel';
  game.dataset.state = next;
  const showReplay =
    next === 'gift' ||
    next === 'revealed' ||
    next === 'replay-finished' ||
    (next === 'welcome' && isComplete(checkpoint)) ||
    (next === 'paused' && !!replay);
  replayNav.hidden = !showReplay;
  // The hidden menu's "?" once the whole story is done (the gift opened).
  secretMenuButton.hidden = checkpoint.phase !== 'revealed';
  game.classList.toggle('has-level-replay', showReplay);
  panel.hidden = riding || cutscene || cakeGame || moat;
  cakeOverlay.hidden = !cakeGame;
  moatHud.hidden = !moat;
  mission.hidden = !riding;
  metric.hidden = !riding || (ride.leg !== 'outbound' && ride.leg !== 'eggs-return');
  metric.dataset.kind = ride.leg === 'eggs-return' ? 'eggs' : 'coins';
  stopwatch.hidden =
    ride.timeLimit === null || !(riding || next === 'paused' || next === 'cold' || next === 'eggs-timeout');
  if (!stopwatch.hidden) refreshStopwatch();
  pauseButton.hidden = !riding && !moat;
  const speakerOn = speakerPowered();
  soundButton.hidden = !riding && !moat && next !== 'paused' && next !== 'moat-paused' && !speakerOn;
  nitro.hidden = !riding || !!ride.foot;
  fuel.hidden = !riding || ride.leg !== 'outbound';
  interactButton.hidden = true;
  delete game.dataset.interaction;
  speed.hidden = !riding || !!ride.foot;
  footStatus.hidden = !riding || !ride.foot || street;
  element('camera-key').hidden = street;
  refreshControlHints();
  touch.hidden = !riding;
  if (riding || moat || next === 'egg-race-intro' || speakerOn) audio.unlock();
  syncSpeakerAudio();
  syncFightAudio();
  if (riding) {
    if (!hasTouch) canvas.focus({ preventScroll: true });
    refreshHud();
  }
}

function button(action: Action, secondary = false) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = secondary ? 'action secondary' : 'action';
  button.textContent = action.label;
  if (!secondary) {
    const arrow = document.createElement('span');
    arrow.className = 'action-arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '→';
    button.append(arrow);
  }
  button.addEventListener('click', action.handler);
  return button;
}

function formatSeconds(seconds: number) {
  return `${secondsFormat.format(seconds)} s`;
}

function showRecords(mode: RecordLeg | 'all', improved = false) {
  const values: [string, string][] = [];
  if (mode === 'all') {
    if (records.delivery) values.push(['Pizza domov', formatSeconds(records.delivery.best)]);
    if (records.eggs) values.push(['Vajíčka od starej mamy', formatSeconds(records.eggs.best)]);
  } else {
    const result = records[mode];
    if (result) {
      values.push(['Čas jazdy', formatSeconds(result.last)], ['Najlepší čas', formatSeconds(result.best)]);
      if (mode === 'delivery') {
        values.push(['Časová rezerva', formatSeconds(RIDE_LIMITS.delivery - result.last)]);
      } else {
        values.push(['Bez nehody', result.clean ? 'Áno' : 'Nie']);
      }
    }
  }
  if (!values.length) return;
  const summary = document.createElement('section');
  summary.className = 'run-records';
  const heading = document.createElement('h2');
  heading.textContent = improved
    ? 'Nový osobný rekord!'
    : mode === 'all'
      ? 'Osobné rekordy'
      : 'Výsledok jazdy';
  const list = document.createElement('dl');
  for (const [label, value] of values) {
    const item = document.createElement('div');
    const term = document.createElement('dt');
    const result = document.createElement('dd');
    term.textContent = label;
    result.textContent = value;
    item.append(term, result);
    list.append(item);
  }
  summary.append(heading, list);
  content.append(summary);
}

function overlay(
  next: Screen,
  camera: Shot,
  tag: string,
  title: string,
  text: string,
  actions: Action[],
  options: {
    dialogue?: boolean;
    hint?: string;
    rewards?: boolean;
    records?: RecordLeg | 'all';
    improved?: boolean;
  } = {},
) {
  visual(next, camera);
  panel.classList.toggle('intro', next === 'welcome');
  panel.classList.toggle('reward-panel', next === 'choose' || next === 'revealed');
  panel.classList.toggle('exhaust-panel', next === 'revealed');
  const label = document.createElement('p');
  label.className = 'eyebrow';
  const dot = document.createElement('span');
  dot.className = 'dot';
  dot.setAttribute('aria-hidden', 'true');
  label.append(dot, tag);
  const titleNode = document.createElement('h1');
  titleNode.id = 'panel-title';
  titleNode.tabIndex = -1;
  titleNode.textContent = title;
  const copy = document.createElement('p');
  if (options.dialogue) copy.className = 'dialogue';
  copy.textContent = text;
  content.replaceChildren(label, titleNode);
  if (text) {
    if (next === 'eggs-pickup') titleNode.before(copy);
    else content.append(copy);
  }
  if (options.rewards) {
    const choices = document.createElement('div');
    choices.className = 'reward-options';
    for (const [upgrade, label, detail] of [
      ['sidecar', 'Sajdkára', 'Čaká ťa v nej prekvapenie.'],
      ['helmet', 'Prilba', 'Nová prilba na cestu.'],
    ] as const) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'reward';
      card.dataset.upgrade = upgrade;
      const title = document.createElement('strong');
      title.textContent = label;
      const subtitle = document.createElement('small');
      subtitle.textContent = detail;
      card.append(title, subtitle);
      card.addEventListener('click', () => equip(upgrade));
      choices.append(card);
    }
    content.append(choices);
  }
  if (next === 'revealed') {
    const stage = document.createElement('div');
    stage.className = 'exhaust-stage';
    const model = document.createElement('canvas');
    model.setAttribute('role', 'img');
    model.setAttribute('aria-label', 'Rotujúci 3D model výfuku');
    stage.append(model);
    content.append(stage);
    try {
      exhaustPreview = new ExhaustPreview(model);
    } catch (error) {
      stage.remove();
      console.warn('3D náhľad výfuku sa nepodarilo zobraziť.', error);
    }
    // A wink towards the hidden menu.
    const more = document.createElement('p');
    more.className = 'exhaust-more';
    more.textContent = '… a to nie je všetko';
    const show = document.createElement('button');
    show.type = 'button';
    show.className = 'exhaust-more-button';
    show.textContent = 'Ukáž mi viac';
    show.addEventListener('click', openGameOptions);
    content.append(more, show);
  }
  if (actions.length) {
    const group = document.createElement('div');
    group.className = 'actions';
    group.append(...actions.map((action, i) => button(action, i > 0)));
    content.append(group);
  }
  if (options.hint) {
    const hint = document.createElement('p');
    hint.className = 'hint';
    hint.textContent = options.hint;
    content.append(hint);
  }
  if (options.records) showRecords(options.records, options.improved);
  titleNode.focus({ preventScroll: true });
}

function rideFrom(leg: Leg, reset = true) {
  if (reset) moatDogAsked = false;
  if (reset) setRide(leg);
  visual('riding', leg === 'neighbor' ? 'street' : 'ride');
  if (reset && leg === 'outbound') message('Cestou k Hubertovi pozbieraj 10 mincí.');
  if (reset && leg === 'delivery') message('Pizza je horúca! Vráť sa do Dolných Otrokoviec.');
  if (reset && leg === 'eggs') message('Choď po ceste k starej mame.');
  if (reset && leg === 'eggs-return')
    message(`V košíku máš ${STARTING_EGGS} vajíčok. Domov dovez aspoň ${REQUIRED_EGGS}.`);
}
function welcome() {
  setRide('outbound');
  const resume = checkpoint.phase !== 'outbound';
  overlay(
    'welcome',
    'home',
    'Dolné Otrokovce',
    'Vianočná jazda na skútri',
    'Zájdi po pizzu do hostinca Hubert v Horných Otrokovciach.',
    [
      {
        label: resume ? 'Pokračovať v hre' : 'Vyraziť po pizzu',
        handler: () => (resume ? restore() : begin()),
      },
      ...(resume ? [{ label: 'Nová hra', handler: restart }] : []),
    ],
    { hint: 'Cestou pozbieraj 10 mincí a dovez pizzu domov, kým je horúca.', records: 'all' },
  );
}
function begin() {
  commit({ phase: 'outbound', upgrade: null });
  rideFrom('outbound');
}
function restart() {
  if (window.confirm('Začať novú hru a prepísať uložený postup?')) {
    begin();
  }
}
function atHubert() {
  setRide('delivery');
  overlay(
    'hubert',
    'hubert',
    'Horné Otrokovce · Hostinec Hubert',
    'Pizza je hotová!',
    '„Nech sa páči! Šup s ňou domov, kým je teplá.“',
    [{ label: 'Vziať pizzu domov', handler: () => rideFrom('delivery') }],
    {
      dialogue: true,
      hint: `Pizza stála ${PRICE} mincí. Na cestu domov máš ${RIDE_LIMITS.delivery} sekúnd.`,
    },
  );
}
function pizzaHome(improved = false) {
  if (replay?.level === 1) {
    finishReplay('delivery', improved);
    return;
  }
  overlay(
    'pizza-home',
    'home-handoff',
    '1. úroveň splnená',
    'Pizza je doma!',
    'Stihol si doviesť horúcu pizzu.',
    [
      {
        label: 'Vybrať odmenu',
        handler: () => {
          commit({ phase: 'choose', upgrade: null });
          options();
        },
      },
    ],
    { records: 'delivery', improved },
  );
}

function options() {
  overlay(
    'choose',
    'upgrade',
    'Odmena za dovoz pizze',
    'Vyber si odmenu',
    'Vezmi si ju na jazdu k starej mame.',
    [],
    { rewards: true },
  );
}

function equip(upgrade: Upgrade) {
  audio.reward();
  commit({ phase: 'eggs', upgrade });
  ride.upgrade = upgrade;
  world.setUpgrade(upgrade);
  showEquipped(upgrade);
}

function showEquipped(upgrade: Upgrade) {
  const pikachu = world.driverId === 'janka' && upgrade === 'helmet';
  const title = upgrade === 'sidecar' ? 'Pozri, kto ide s tebou!' : pikachu ? 'Pikachu čiapka nasadená' : 'Prilba nasadená';
  const detail = upgrade === 'sidecar'
    ? 'Psík v sajdkáre zašteká, keď začne padať strom alebo do niečoho narazíš.'
    : pikachu ? 'Máš na hlave Pikachu čiapku. Môžeš vyraziť.' : 'Novú prilbu máš na hlave. Môžeš vyraziť.';
  overlay(
    'equipped',
    'upgrade',
    'Odmena odomknutá',
    title,
    detail,
    [{ label: 'Prejsť na 2. úroveň', handler: prepareEggs }],
  );
}

function prepareEggs() {
  setRide('eggs');
  overlay(
    'eggs',
    'home',
    '2. úroveň · Vajcia',
    'Hurá k starej mame!',
    `Stará mama má pre teba vajíčka. Prejdi cez most s modrým zábradlím, vyjdi hore kopcom a dovez domov aspoň ${REQUIRED_EGGS} vajíčka.`,
    [{ label: 'Vyraziť po vajíčka', handler: () => rideFrom('eggs') }],
    { hint: `Máš ${RIDE_LIMITS.eggs} sekúnd tam a ďalších ${RIDE_LIMITS['eggs-return']} sekúnd naspäť.` },
  );
}
function pickupEggs() {
  setRide('eggs');
  ride.at = ride.data.finish;
  overlay(
    'eggs-pickup',
    'grandmother',
    'Stará mama',
    'Stará mama sa ťa ale pýta, či to chceš trochu okkoreniť?',
    `Tvojou úlohou je doniesť vajcia domov. Máš ${STARTING_EGGS} vajec, musíš ich priniesť aspoň ${REQUIRED_EGGS}. Vždy, keď nabúraš, jedno sa rozbije.`,
    [
      { label: 'Akceptujem výzvu!', handler: () => chooseEggReturn(true) },
      { label: 'Nie, som slabčák, len zanesiem vajcia.', handler: () => chooseEggReturn(false) },
    ],
  );
}

function chooseEggReturn(race: boolean) {
  if (checkpoint.phase !== 'eggs-return') return;
  commit({ ...checkpoint, race });
  if (!race) {
    rideFrom('eggs-return');
    return;
  }
  setRide('eggs-return');
  raceIntroTime = 0;
  visual('egg-race-intro', 'egg-race-intro');
  raceBanner.textContent = 'Stará mama vyráža na preteky!';
  raceBanner.hidden = false;
}
function neighborIntro(improved = false) {
  setRide('neighbor');
  overlay(
    'neighbor-intro',
    'home',
    labels.neighbor[0],
    'Hudba na celú ulicu',
    'Oci, sused púšťa hudbu na celú ulicu. Má dom rovno oproti. Prosím, choď ho poprosiť, aby ju vypol.',
    [{ label: 'Prejsť k susedovi', handler: () => rideFrom('neighbor') }],
    { records: 'eggs', improved },
  );
}

function greetNeighbor() {
  const foot = ride.foot!;
  foot.at = neighborStop.at + 0.55;
  foot.lane = neighborStop.lane - 1.15;
  foot.facing = Math.atan2(1.15, -0.55);
  foot.pace = 0;
  overlay(
    'neighbor-greet',
    'neighbor',
    labels.neighbor[0],
    'Pri susedovej bráne',
    '„Sused, vypneš tú hudbu? Počuť ju po celej ulici.“',
    [{ label: 'Vypočuť suseda', handler: hearOffer }],
    { dialogue: true },
  );
}

function hearOffer() {
  const theme = world.currentTheme;
  overlay(
    'neighbor-offer',
    'neighbor',
    labels.neighbor[0],
    'Sused má podmienku',
    theme === 'winter'
      ? '„Vypnem ju, ak vypiješ jednu horúcu čokoládu. Dve sú z kaviarne, tretiu som varil ja. Zakryjem ich a zamiešam. Vypiješ tú, ktorú si vyberieš.“'
      : theme === 'cartoon'
        ? '„Vypnem ju, ak zješ jeden donut. Dva sú z obchodu, tretí som piekol ja. Zakryjem ich a zamiešam. Zješ ten, ktorý si vyberieš.“'
        : '„Vypnem ju, ak zješ jednu bábovku. Dve sú z obchodu, tretiu som piekol ja. Zakryjem ich a zamiešam. Zješ tú, ktorú si vyberieš.“',
    [
      {
        label: theme === 'winter' ? 'Pozrieť si čokolády' : theme === 'cartoon' ? 'Pozrieť si donuty' : 'Pozrieť si bábovky',
        handler: () => {
          visual('cake-game', 'neighbor');
          const theme = world.currentTheme;
          cakes.open(themedCakes(theme), (homemade) => {
            cakeBite = { time: 0, homemade };
            // The neighbour's own is the spoiled one.
            if (!homemade) achieve('cake');
            visual('cake-bite', 'tasting');
          }, theme);
        },
      },
    ],
    { dialogue: true },
  );
}

function quietStreet() {
  if (checkpoint.phase !== 'cake') return;
  commit({ phase: 'neighbor-return', upgrade: checkpoint.upgrade });
  showStreetReturn();
}

function showStreetReturn() {
  overlay(
    'neighbor-silent',
    'neighbor',
    labels.neighbor[0],
    'Na ulici je konečne ticho',
    'Sused vypol reproduktor. Vráť sa cez cestu domov.',
    [{ label: 'Vrátiť sa domov', handler: () => rideFrom('neighbor') }],
  );
}

function gift() {
  if (ride.leg !== 'neighbor') setRide('neighbor');
  if (ride.foot) {
    const foot = ride.foot;
    foot.facing = Math.atan2(sisterStop.lane - foot.lane, sisterStop.at - foot.at);
    foot.pace = 0;
  }
  overlay(
    'gift',
    'home-gift',
    '3. úroveň splnená',
    'Darček je pripravený!',
    '',
    [{ label: 'Rozbaliť darček', handler: openGift }],
    { records: 'eggs' },
  );
}
function openGift() {
  if (checkpoint.phase !== 'gift') return;
  achieve('story');
  if (replay) {
    checkpoint = replay.saved;
    replay = null;
    if (checkpoint.phase === 'revealed') {
      revealed();
      return;
    }
  }
  audio.reward();
  commit({ phase: 'revealed', upgrade: checkpoint.upgrade });
  revealed();
}

function revealed() {
  overlay(
    'revealed',
    'home-handoff',
    'Veselé Vianoce, oci!',
    'Poukaz na výfuk',
    'Tvoj darček je poukaz na nový parádny výfuk pre tvoju Yamahu XMAX.',
    [],
    { records: 'eggs' },
  );
}
function restore() {
  switch (checkpoint.phase) {
    case 'outbound':
      rideFrom('outbound');
      break;
    case 'delivery':
      atHubert();
      break;
    case 'pizza-home':
      setRide('delivery');
      ride.at = ride.data.finish;
      pizzaHome();
      break;
    case 'choose':
      setRide('delivery');
      ride.at = ride.data.finish;
      options();
      break;
    case 'eggs':
      prepareEggs();
      break;
    case 'eggs-return':
      if (checkpoint.race === undefined) pickupEggs();
      else chooseEggReturn(checkpoint.race);
      break;
    case 'neighbor':
      neighborIntro();
      break;
    case 'cake':
      setRide('neighbor');
      greetNeighbor();
      break;
    case 'neighbor-return':
      setRide('neighbor');
      showStreetReturn();
      break;
    case 'gift':
      gift();
      break;
    case 'revealed':
      setRide('eggs-return');
      ride.at = ride.data.finish;
      revealed();
      break;
  }
}
function pause() {
  if (gameOptions.dialog.open) return;
  if (screen === 'moat') {
    overlay('moat-paused', 'ride', 'Priekopa', 'Hra pozastavená', '', [
      { label: 'Pokračovať', handler: resumeMoat },
    ]);
    return;
  }
  if (screen !== 'riding') return;
  overlay(
    'paused',
    ride.leg === 'neighbor' ? 'street' : 'ride',
    labels[ride.leg][0],
    ride.leg === 'neighbor' ? 'Hra pozastavená' : 'Jazda pozastavená',
    'Keď budeš pripravený, môžeš pokračovať.',
    [
      {
        label: ride.leg === 'neighbor' ? 'Pokračovať pešo' : 'Pokračovať v jazde',
        handler: () => rideFrom(ride.leg, false),
      },
      { label: 'Zopakovať tento úsek', handler: () => rideFrom(ride.leg) },
      ...(replay ? [{ label: 'Späť k odmene', handler: exitReplay }] : []),
    ],
  );
}

function togglePause() {
  if (screen === 'paused') rideFrom(ride.leg, false);
  else if (screen === 'moat-paused') resumeMoat();
  else pause();
}

/** The sidecar dog has already tried the crocodile at this moat and asked for help: a retry skips its scene. */
let moatDogAsked = false;

function startMoat() {
  if (!ride.splashMoat) return;
  const withDog = ride.upgrade === 'sidecar';
  moatEncounter = withDog && !moatDogAsked
    ? new MoatEncounter(ride.splashMoat, true, world.driverId, true)
    // After the dog's scene the crocodile is already out of the water.
    : new MoatEncounter(ride.splashMoat, false, world.driverId, withDog, withDog ? 1.5 : 0);
  if (world.driverId === 'mato') {
    preloadElza(world.currentTheme === 'cartoon').catch((error: unknown) =>
      console.warn('Elzu sa nepodarilo načítať.', error));
    audio.loadElzaMusic();
  }
  if (world.driverId === 'janka') audio.loadPokemonMusic();
  resumeMoat();
  audio.moatEffect('splash');
}

function resumeMoat() {
  visual('moat', 'ride');
  refreshMoatHud();
  if (!hasTouch) canvas.focus({ preventScroll: true });
}

/** Fills the briefing for this fight and the controls the player is using now. */
function fillBriefing(encounter: MoatEncounter) {
  briefed = encounter;
  const touch = !gamepad && matchMedia('(any-pointer: coarse)').matches;
  element('briefing-how').textContent =
    `Zober krokodílovi všetkých ${CROCODILE_HEALTH} životov mečom a svojou ultinou. Každý jeho útok má inú odpoveď:`;
  element('briefing-answers').innerHTML = [
    ['Uhryznutie', 'ustúp od neho'],
    ['Švih chvostom', 'preskoč ho'],
    ['Skok vpred', 'sekni doňho, keď letí'],
  ].map(([attack, answer]) => `<li><b>${attack}</b> → ${answer}</li>`).join('');
  const keys: [string, string][] = gamepad
    ? [['Páčka / kríž ← →', 'pohyb'], ['↑', 'skok'], ['A', 'sek mečom'], ['Y', 'ultina'], ['Menu', 'pauza']]
    : touch
      ? [['← →', 'pohyb (tlačidlá dole)'], ['Skočiť', 'skok'], ['Seknúť', 'sek mečom'], ['Ultina', 'ultina']]
      : [['← →', 'pohyb'], ['↑', 'skok'], ['E', 'sek mečom'], ['Q', 'ultina'], ['Esc', 'pauza']];
  element('briefing-keys').innerHTML = keys.map(([key, action]) => `<dt>${key}</dt><dd>${action}</dd>`).join('');
  const ult = encounter.ult;
  element('briefing-ult').textContent =
    `Po ${ULT_CHARGE} zásahoch sa nabije tvoja ultina „${ult.name}“: ${ult.description}.`;
  briefingStart.querySelector('kbd')!.textContent = gamepad ? 'A' : 'E';
  briefingStart.querySelector('kbd')!.hidden = touch;
}

/** The player has read the briefing: the fight starts. */
function beginMoatFight() {
  const encounter = moatEncounter;
  if (screen !== 'moat' || !encounter?.briefing) return false;
  encounter.ready = true;
  return true;
}

function refreshMoatHud() {
  const encounter = moatEncounter;
  if (!encounter) return;
  let cue = 'Pozor, krokodíl!';
  let phase = 'warning';
  if (encounter.dog) {
    cue = encounter.time < 1.05 ? 'Niečo sa hýbe pod mostom…'
      : encounter.time < DOG.growl - 0.2 ? 'Hav! Hav!'
        : encounter.time < DOG.seated ? 'Krokodíl zavrčal!' : 'Pes potrebuje tvoju pomoc!';
  } else if (encounter.outcome === 'win' && encounter.finisher) {
    const knockedOut = encounter.crocodileHealth === 0;
    cue = knockedOut ? finisherCue[encounter.finisher] : `Ultina: ${encounter.ult.name}!`;
    phase = 'ult';
  } else if (encounter.outcome === 'win') {
    cue = 'Krokodíl ustupuje!';
  } else if (encounter.outcome === 'loss') {
    cue = 'Krokodíl ťa premohol!';
  } else if (encounter.active) {
    if (encounter.ultKind && encounter.ultTime < 1.6) {
      cue = `Ultina: ${encounter.ult.name}!`;
      phase = 'ult';
    } else if (encounter.buff > 0 && encounter.readyToHit) {
      cue = 'Svaly! Udri ho!';
      phase = 'ult';
    } else if (encounter.frozen > 0) {
      cue = encounter.elza ? 'Zamrznutý! Hádž ľad!' : 'Zamrznutý! Udri ho!';
      phase = 'opening';
    } else if (encounter.dangerCue) {
      cue = encounter.attack.answer;
      phase = 'strike';
    } else if (encounter.elza) {
      cue = 'Hádž ľad! ❄️';
      phase = 'ult';
    } else if (!encounter.dazed && encounter.recovery > 0 && encounter.readyToHit) {
      cue = 'Teraz udri!';
      phase = 'opening';
    } else if (encounter.angryAt !== null && encounter.time - encounter.angryAt < 1.4) {
      cue = 'Krokodíl sa rozzúril!';
      phase = 'angry';
    } else if (encounter.ultReady) {
      cue = `Ultina je pripravená: ${encounter.ult.name}!`;
      phase = 'ult';
    } else if (encounter.dazed) {
      cue = 'Krokodíl je omráčený!';
      phase = 'opening';
    } else {
      cue = `${encounter.attack.name} · Priprav sa!`;
    }
  }
  if (moatCue.textContent !== cue) moatCue.textContent = cue;
  moatCue.dataset.phase = phase;
  fightHealth.hidden = encounter.dog || encounter.time < MOAT_INTRO;
  jankoHealth.max = PLAYER_HEALTH;
  crocodileHealth.max = CROCODILE_HEALTH;
  jankoHealth.value = encounter.playerHealth;
  crocodileHealth.value = encounter.crocodileHealth;
  fightControls.hidden = !encounter.active;
  if (encounter.briefing && briefed !== encounter) fillBriefing(encounter);
  fightBriefing.hidden = !encounter.briefing;
  moatCue.hidden = encounter.briefing;
  const swingLabel = encounter.elza ? 'Hodiť ľad' : 'Seknúť';
  if (fightSwingLabel.textContent !== swingLabel) fightSwingLabel.textContent = swingLabel;
  const label = encounter.ultReady ? encounter.ult.name : `Ultina ${encounter.charge}/${ULT_CHARGE}`;
  if (fightUltLabel.textContent !== label) fightUltLabel.textContent = label;
  fightUlt.disabled = !encounter.ultReady;
  fightUlt.toggleAttribute('data-ready', encounter.ultReady);
  fightUlt.style.setProperty('--charge', `${(encounter.ultKind ? 0 : encounter.charge / ULT_CHARGE) * 100}%`);
  fightAnnouncement.hidden = !encounter.announceFight;
}

function stepMoat(dt: number) {
  const encounter = moatEncounter;
  if (!encounter) return;
  const direction = Number(pressed('right')) - Number(pressed('left'));
  remainder += dt;
  while (remainder >= fixedStep) {
    remainder -= fixedStep;
    for (const event of encounter.step(fixedStep, direction)) {
      if (event === 'bark') audio.bark();
      else if (event === 'growl') audio.growl();
      else if (event === 'whine') audio.whine();
      else if (event === 'hit' || event === 'splash') audio.moatEffect(event);
      else audio.ultEffect(event);
      if (event === 'splash') world.splash(encounter);
    }
  }
  refreshMoatHud();
  syncFightAudio();
  if (encounter.outcome === 'loss' && encounter.resultTime > 0.75) {
    overlay('moat-lost', 'ride', 'Priekopa', 'Krokodíl ťa premohol',
      'Uhryznutiu ustúp, cez švih chvostom preskoč a do skoku vpred sekni. Po dvoch zásahoch máš ultinu.',
      [{ label: 'Skúsiť znova', handler: startMoat }]);
  } else if (encounter.done && encounter.outcome === 'handoff') {
    // The dog gave up: the camera cuts to the fight, the dog watching from the sidecar.
    moatDogAsked = true;
    moatEncounter = new MoatEncounter(encounter.moat, false, world.driverId, true, 1.5);
  } else if (encounter.done) {
    if (encounter.outcome === 'win') {
      achieve(
        'crocodile',
        ...(encounter.finisher || encounter.ultKind ? ['crocodile-ult'] : []),
        ...(encounter.playerHealth === PLAYER_HEALTH ? ['crocodile-flawless'] : []),
      );
    }
    moatEncounter = null;
    moatDogAsked = false;
    ride.splashMoat = null;
    rideFrom(ride.leg, false);
    message('Krokodíl je preč. Rozbehni sa a prejdi stredom rampy.', true);
  }
}

function fightJump() {
  if (screen === 'moat') moatEncounter?.jump();
}

function fightSwing() {
  if (screen === 'moat' && moatEncounter?.swingBlade()) audio.moatEffect('swing');
}

function fightUltimate() {
  if (screen === 'moat') moatEncounter?.useUlt();
}

const finisherCue: Record<string, string> = {
  forklift: 'Krokodíl odchádza na paletách!',
  plant: 'Kvetinka ho hodila do rieky!',
  pikachu: 'Pika-pikáá! Krokodíl je K.O.!',
  hammer: 'Rozsudok je právoplatný. Krokodíl je K.O.!',
  muscle: 'Krokodíl letí do rieky! 💪',
};

/** The driver calls out the ultimate in a speech bubble. */
function ultQuote(): Quote | undefined {
  const encounter = moatEncounter;
  if (screen !== 'moat' || !encounter?.ultKind || encounter.flung) return undefined;
  const time = encounter.finisher ? encounter.resultTime : encounter.ultTime;
  return time < 1.9 ? { speaker: 'driver', text: encounter.ult.line } : undefined;
}

function arrived() {
  if (ride.leg === 'neighbor' && checkpoint.phase === 'neighbor') {
    commit({ phase: 'cake', upgrade: checkpoint.upgrade });
    greetNeighbor();
  } else if (ride.leg === 'neighbor' && checkpoint.phase === 'neighbor-return') {
    commit({ phase: 'gift', upgrade: checkpoint.upgrade });
    gift();
  } else if (ride.leg === 'outbound') {
    if (ride.coins < PRICE) {
      overlay(
        'short',
        'hubert',
        'Horné Otrokovce · Hostinec Hubert',
        'Chýbajú ti mince',
        `Pizza stojí ${PRICE} mincí. Zatiaľ máš ${ride.coins}/${PRICE}. Pri ďalšej jazde sleduj mince na ceste.`,
        [{ label: 'Skúsiť znova od domu', handler: () => rideFrom('outbound') }],
      );
      return;
    }
    commit({ phase: 'delivery', upgrade: null });
    atHubert();
  } else if (ride.leg === 'delivery') {
    const result = recordFinish(records, 'delivery', ride.elapsed, ride.clean);
    records = result.records;
    achieve('pizza');
    commit({ phase: 'pizza-home', upgrade: null });
    pizzaHome(result.improved);
  } else if (ride.leg === 'eggs' && checkpoint.phase === 'eggs') {
    commit({
      phase: 'eggs-return',
      upgrade: checkpoint.upgrade,
      pickup: { elapsed: ride.elapsed, clean: ride.clean },
    });
    pickupEggs();
  } else if (ride.leg === 'eggs-return' && checkpoint.phase === 'eggs-return') {
    if (ride.eggs < REQUIRED_EGGS) {
      overlay(
        'eggs-short',
        'home-handoff',
        '2. úroveň · Vajcia',
        'Chýbajú vajíčka',
        `Domov si doviezol ${ride.eggs} z ${STARTING_EGGS}. Potrebuješ aspoň ${REQUIRED_EGGS}.`,
        [{ label: 'Skúsiť znova od starej mamy', handler: pickupEggs }],
      );
      return;
    }
    const result = recordFinish(
      records,
      'eggs',
      checkpoint.pickup.elapsed + ride.elapsed,
      checkpoint.pickup.clean && ride.clean,
    );
    records = result.records;
    achieve('eggs', ...(ride.race && !ride.race.finished ? ['egg-race'] : []));
    commit({ phase: 'neighbor', upgrade: checkpoint.upgrade });
    ride.lane = -1.6;
    handoffTime = 0;
    handoffRecord = result.improved;
    visual('eggs-handoff', 'eggs-handoff');
    if (ride.race) {
      raceBanner.textContent = ride.race.finished ? '2. miesto · Vyhrala stará mama' : '1. miesto · Vyhral si preteky!';
      raceBanner.hidden = false;
    }
  }
}
function message(text: string, priority = false) {
  if (noticeTime > 0 && noticePriority && !priority) return;
  notice.textContent = text;
  notice.hidden = false;
  noticeTime = priority ? 1.6 : 2.3;
  noticePriority = priority;
}
function toggleMount() {
  const result = ride.toggleMount();
  switch (result) {
    case 'moving':
      message('Najprv zabrzdi a zastav.');
      return;
    case 'unsafe':
      message('Zastav mimo rampy.');
      return;
    case 'too-far':
      message('Príď bližšie ku skútru.');
      return;
    case 'damaged':
      message('Najprv oprav skúter.');
      return;
    case 'busy':
      return;
  }
  clearInput();
  noticeTime = 0;
  noticePriority = false;
  notice.hidden = true;
  if (result === 'dismounted' && ride.damage)
    message('Pri skútri vyber správne náradie a použi ho.');
  else if (result === 'dismounted' && ride.lowFuel) {
    message(hayStop() ? `Pri traktore kúp malý balík sena za ${FUEL_PRICE} mince a zanes ho jednorožcovi.`
      : `Pri autobuse kúp voľný kanister za ${FUEL_PRICE} mince a vráť sa k skútru.`);
  }
  refreshHud();
}
function openInventory(hint = '') {
  clearInput();
  inventoryMessage.textContent = hint;
  inventoryMessage.hidden = !hint;
  inventory.showModal();
  const current = inventoryTools.find((tool) => tool.dataset.tool === selectedTool);
  (current ?? inventoryTools[0]).focus({ preventScroll: true });
}
function closeInventory() {
  if (inventory.open) inventory.close();
}
function setSelectedTool(tool: Tool | null) {
  selectedTool = tool;
  for (const option of inventoryTools) {
    option.setAttribute('aria-pressed', String(option.dataset.tool === tool));
  }
}
function selectTool(tool: Tool) {
  setSelectedTool(tool);
  closeInventory();
  message(tool === 'wrench' ? 'Máš pripravený kľúč.' : 'Máš pripravenú lepiacu pásku.');
  refreshHud();
}
function useTool() {
  switch (ride.startRepair(selectedTool)) {
    case 'started':
      clearInput();
      notice.hidden = true;
      noticeTime = 0;
      refreshHud();
      break;
    case 'select-tool':
      openInventory();
      break;
    case 'wrong-tool':
      openInventory(
        ride.damage === 'wheel'
          ? `Na ${ride.vehicle.parts.wheel} potrebuješ kľúč.`
          : `Na ${ride.vehicle.parts.glass} potrebuješ lepiacu pásku.`,
      );
      break;
  }
}
/** A unicorn eats hay: the fuel stop sells it instead of petrol, and the texts say so. */
function hayStop() {
  return world.vehicleId === 'unicorn';
}

function useFuel() {
  const action = ride.useFuelAction();
  const hay = hayStop();
  if (action === 'broke') {
    const has = ride.coins ? 'máš len jednu' : 'nemáš ani jednu';
    overlay(
      'no-fuel-money',
      'ride',
      hay ? 'Pri traktore' : 'Pri autobuse',
      hay ? 'Nemáš na seno' : 'Nemáš na benzín',
      hay
        ? `Sedliak chce za balík sena ${FUEL_PRICE} mince, ale ty ${has}. Hladný jednorožec ďalej nepôjde, musíš začať odznova. Cestou zbieraj mince.`
        : `Šofér chce za kanister ${FUEL_PRICE} mince, ale ty ${has}. Bez paliva ďalej nezájdeš, musíš začať odznova. Cestou zbieraj mince.`,
      [{ label: 'Skúsiť znova od domu', handler: () => rideFrom('outbound') }],
    );
    return;
  }
  if (action === 'take') {
    const paid = drivers[world.driverId].male ? 'Zaplatil' : 'Zaplatila';
    message(hay ? `${paid} si ${FUEL_PRICE} mince. Zanes seno jednorožcovi.`
      : `${paid} si ${FUEL_PRICE} mince. Vráť sa k skútru a doplň palivo.`);
  }
  if (action === 'fill') {
    message(hay ? 'Jednorožec sa najedol! Nasadni a pokračuj do Huberta.' : 'Natankované! Nasadni a pokračuj do Huberta.');
  }
  refreshHud();
}

function scooterInteraction() {
  if (screen !== 'riding' || ride.leg === 'neighbor' || ride.repair) return null;
  if (!ride.foot) return 'dismount';
  if (ride.foot.mode !== 'walking') return null;
  if (ride.damage && ride.atRepairDistance) return 'repair';
  return ride.fuelAction ?? (ride.atMountDistance ? 'mount' : null);
}

function interact() {
  if (inventory.open) return;
  switch (scooterInteraction()) {
    case 'mount':
    case 'dismount':
      toggleMount();
      break;
    case 'repair':
      useTool();
      break;
    case 'take':
    case 'fill':
      useFuel();
      break;
  }
}
function timeout() {
  ride.speed = 0;
  if (ride.leg === 'delivery') {
    overlay(
      'cold',
      'ride',
      labels.delivery[0],
      'Pizza vychladla',
      'V Huberte už majú pripravenú čerstvú pizzu. Skús cestu domov znova.',
      [{ label: 'Skúsiť znova od Huberta', handler: atHubert }],
    );
  } else {
    const returning = ride.leg === 'eggs-return';
    overlay(
      'eggs-timeout',
      'ride',
      labels.eggs[0],
      'Čas vypršal',
      returning
        ? 'Vajíčka ešte treba doviezť. Skús cestu od starej mamy znova.'
        : 'Stará mama s vajíčkami stále čaká. Skús jazdu k nej ešte raz.',
      [
        {
          label: returning ? 'Skúsiť znova od starej mamy' : 'Skúsiť znova od domu',
          handler: () => (returning ? pickupEggs() : rideFrom('eggs')),
        },
      ],
    );
  }
}

function tick() {
  const input = {
    throttle: pressed('throttle'),
    brake: pressed('brake'),
    nitro: pressed('nitro'),
    steer: Number(pressed('right')) - Number(pressed('left')),
  };
  const events = ride.step(fixedStep, input);
  for (const event of events) {
    if (event === 'timeout') {
      timeout();
      return;
    }
    if (event === 'arrived') {
      ride.speed = 0;
      arrived();
      return;
    }
    if (event === 'bark') {
      audio.bark();
      message('Hav! Padá strom!', true);
    }
    if (event === 'splash') {
      startMoat();
      return;
    }
    if (event === 'fuel-low') {
      message(hayStop() ? 'Jednorožec je hladný. Vpravo pri ceste stojí traktor so senom, zastav pri ňom.'
        : 'Dochádza palivo. Vpravo pri ceste stojí autobus, zastav pri ňom.', true);
    }
    if (event === 'fuel-empty') {
      message(hayStop() ? 'Jednorožec už nevládze. Zosadni a choď k traktoru.' : 'Palivo sa minulo. Zosadni a choď k autobusu.', true);
    }
    if (event === 'hit') {
      clearInput();
      audio.crash(ride.damage === 'glass');
      if (ride.upgrade === 'sidecar') {
        audio.bark();
        const driver = world.driverId;
        const verb = drivers[driver].male ? 'pil' : 'pila';
        message(`Hav! ${drivers[driver].name}, ty si ${verb}?`, true);
      } else {
        message(ride.damage === 'wheel' ? ride.vehicle.damage.wheel : ride.vehicle.damage.glass, true);
      }
    }
    if (event === 'egg-lost') {
      world.dropEgg(ride);
      if (ride.upgrade !== 'sidecar')
        message(`Vypadlo vajíčko. V košíku je ${ride.eggs} z ${STARTING_EGGS}.`, true);
    }
    if (event === 'repaired') {
      setSelectedTool(null);
      message('Opravené. Nasadni a pokračuj.', true);
    }
    if (event === 'hippo') {
      // Gabina gallops across the road first; the greetings start once she is across.
      world.hippoRun();
      hippoTalk = -HIPPO_RUN_TIME;
    }
    if (event === 'handbrake') handbrakeTalk = 0;
    if (event === 'mayor-out') {
      world.mayorOut(ride.sign);
      mayorTalk = { time: 0, outcome: 'out' };
    }
    if (event === 'mayor-hit' && mayorTalk) {
      world.mayorHit();
      audio.crash(false);
      mayorTalk.outcome = 'hit';
      mayorTalk.time = 0;
    }
    if (event === 'mayor-miss' && mayorTalk) {
      world.mayorMiss();
      slapLeaflet();
      mayorTalk.outcome = 'miss';
      mayorTalk.time = 0;
    }
    if (event === 'ice') {
      audio.skid();
      message('Poľadovica! Skúter sa šmýka, zatáčaj jemne.', true);
    }
    if (event === 'coin') {
      audio.coin();
      if (ride.coins === PRICE) message('Máš 10 mincí! U Huberta môžeš zaplatiť za pizzu.');
    }
  }
}
function refreshStopwatch() {
  if (ride.timeLimit === null) return;
  const remaining = Math.ceil(ride.time);
  const fraction = ride.time / ride.timeLimit;
  const minutes = String(Math.floor(remaining / 60)).padStart(2, '0');
  const seconds = String(remaining % 60).padStart(2, '0');
  const text = `${minutes}:${seconds}`;
  if (stopwatchValue.textContent !== text) {
    stopwatchValue.textContent = text;
    stopwatch.setAttribute('aria-label', `Zostáva ${remaining} s`);
  }
  stopwatch.dataset.low = String(remaining <= 9);
  stopwatch.style.setProperty('--remaining', `${fraction * 100}%`);
  stopwatchHand.style.transform = `rotate(${(1 - fraction) * 360}deg)`;
}

function refreshHud() {
  if (ride.race) {
    racePosition.textContent = `${ride.race.place(ride.at)}. miesto / 2`;
    racePosition.hidden = false;
  }
  const walking = !!ride.foot;
  const mode = walking ? 'walking' : 'scooter';
  if (game.dataset.mode !== mode) {
    game.dataset.mode = mode;
    upLabel.textContent = walking ? 'Vpred' : 'Plyn';
    downLabel.textContent = walking ? 'Vzad' : 'Brzda';
    nitroKey.hidden = touchNitro.hidden = walking;
    refreshControlHints();
    const directions = walking
      ? { left: 'Kráčať doľava', right: 'Kráčať doprava', brake: 'Kráčať vzad', throttle: 'Kráčať vpred' }
      : { left: 'Zabočiť doľava', right: 'Zabočiť doprava', brake: 'Brzdiť', throttle: 'Pridať plyn' };
    for (const control of touchDirections) {
      const direction = control.dataset.drive as keyof typeof directions;
      if (direction in directions) control.setAttribute('aria-label', directions[direction]);
    }
  }
  speed.hidden = nitro.hidden = walking;
  footStatus.hidden = !walking || ride.leg === 'neighbor';
  if (!footStatus.hidden) {
    const status = `Pešo · Skúter ${Math.round(ride.scooterDistance)} m`;
    if (footStatus.textContent !== status) footStatus.textContent = status;
  }
  level.textContent = labels[ride.leg][0];
  const damageTask = `Oprav ${ride.damage === 'wheel' ? ride.vehicle.parts.wheel : ride.vehicle.parts.glass}`;
  const task = ride.damage
    ? damageTask
    : ride.lowFuel
      ? walking
        ? ride.carryingFuel
          ? hayStop() ? 'Zanes seno jednorožcovi' : 'Vráť sa ku skútru'
          : hayStop() ? 'Kúp seno' : 'Vezmi kanister'
        : hayStop() ? 'Nakŕm jednorožca' : 'Natankuj'
      : ride.streetReturning
        ? 'Vráť sa cez cestu domov'
        : labels[ride.leg][1];
  if (objective.textContent !== task) objective.textContent = task;
  speedValue.textContent = String(Math.round(ride.speed * 3.6));
  progress.style.width = `${ride.progress * 100}%`;
  nitroCharge.value = ride.nitroCharge;
  nitro.dataset.active = String(ride.boosting);
  if (ride.leg === 'outbound') {
    fuelLevel.value = ride.fuel;
    fuel.dataset.low = String(ride.lowFuel);
    metricValue.textContent = `${ride.coins} / ${PRICE}`;
    metric.setAttribute('aria-label', `Mince: ${ride.coins} z ${PRICE}`);
  } else {
    if (ride.leg === 'eggs-return') {
      metricValue.textContent = `${ride.eggs} / ${STARTING_EGGS}`;
      metric.setAttribute(
        'aria-label',
        `Vajíčka v košíku: ${ride.eggs} z ${STARTING_EGGS}. Cieľ: aspoň ${REQUIRED_EGGS}.`,
      );
      metric.dataset.low = String(ride.eggs < REQUIRED_EGGS);
    }
    refreshStopwatch();
  }
  const action = scooterInteraction();
  if (action) {
    const labels = {
      dismount: ride.speed > 0.35 ? 'Zastav a zosadni' : 'Zosadnúť',
      mount: 'Nasadnúť',
      repair: !selectedTool ? 'Vybrať náradie' : selectedTool === 'wrench' ? 'Použiť kľúč' : 'Použiť pásku',
      take: hayStop() ? `Kúpiť seno (${FUEL_PRICE} mince)` : `Kúpiť benzín (${FUEL_PRICE} mince)`,
      fill: hayStop() ? 'Nakŕmiť jednorožca' : 'Doplniť palivo',
    };
    if (interactionLabel.textContent !== labels[action]) interactionLabel.textContent = labels[action];
  }
  interactButton.hidden = !action;
  game.dataset.interaction = String(!!action);
  game.dataset.repair = ride.repair?.damage ?? '';
}

function updateGamepad() {
  const previous = gamepad;
  gamepad = readGamepad();
  if (!!gamepad !== !!previous) {
    game.toggleAttribute('data-gamepad', !!gamepad);
    interactKey.textContent = fightSwingKey.textContent = gamepad ? 'A' : 'E';
    fightUltKey.textContent = gamepad ? 'Y' : 'Q';
    refreshControlHints();
  }

  const focused = !document.hidden && document.hasFocus();
  gamepadInput = focused ? gamepad : null;
  const acceptPresses = gamepadFocused && focused;
  gamepadFocused = focused;
  if (!gamepad || !acceptPresses) return;

  const current = gamepad;
  const before = current.index === previous?.index ? previous : null;
  const justPressed = (action: Exclude<keyof typeof current, 'index'>) => current[action] && !before?.[action];
  if (justPressed('view')) {
    if (gameOptions.dialog.open) gameOptions.dialog.close();
    else openGameOptions();
    return;
  }
  const optionsOpen = gameOptions.dialog.open;
  if ((optionsOpen || !inventory.open) && justPressed('menu')) {
    if (optionsOpen) gameOptions.dialog.close();
    else togglePause();
    return;
  }
  if (!optionsOpen && !inventory.open && screen === 'riding') {
    if (justPressed('a')) interact();
    return;
  }
  if (!optionsOpen && screen === 'moat') {
    if (justPressed('a') && beginMoatFight()) return;
    if (justPressed('up')) fightJump();
    if (justPressed('a')) fightSwing();
    if (justPressed('y')) fightUltimate();
    return;
  }

  const forward = justPressed('down') || justPressed('right');
  const back = justPressed('up') || justPressed('left');
  const select = justPressed('a');
  if (!forward && !back && !select) return;

  const buttons = optionsOpen
    ? [...gameOptions.dialog.querySelectorAll<HTMLButtonElement>('button:enabled')]
        .filter((button) => !button.closest('[hidden]'))
    : inventory.open
    ? inventoryTools
    : [
        ...(!panel.hidden ? content.querySelectorAll<HTMLButtonElement>('button:enabled') : []),
        ...(!cakeOverlay.hidden ? cakeOverlay.querySelectorAll<HTMLButtonElement>('button:enabled') : []),
        ...(!replayNav.hidden ? replayNav.querySelectorAll<HTMLButtonElement>('button:enabled') : []),
        ...(!soundButton.hidden && !panel.hidden ? [soundButton] : []),
      ];
  if (!buttons.length) return;
  const active = buttons.findIndex((button) => button === document.activeElement);
  const next = active < 0
    ? (back ? buttons.length - 1 : 0)
    : (active + Number(forward) - Number(back) + buttons.length) % buttons.length;
  if (forward || back) buttons[next].focus();
  else if (select) buttons[next].click();
}

function frame(now: number) {
  const dt = lastFrame ? Math.min(0.1, (now - lastFrame) / 1000) : 1 / 60;
  lastFrame = now;
  if (versus?.active) {
    versus.frame(document.hidden ? 0 : dt);
    requestAnimationFrame(frame);
    return;
  }
  const flight = skydive?.active ? skydive : glide?.active ? glide : undefined;
  if (flight) {
    flight.frame(document.hidden ? 0 : dt);
    requestAnimationFrame(frame);
    return;
  }
  updateGamepad();
  if (gameOptions.dialog.open) {
    if (repaintUnderOptions) {
      repaintUnderOptions = false;
      drawWorld(0, false, 0);
    }
    requestAnimationFrame(frame);
    return;
  }
  if (screen === 'moat' && !document.hidden) stepMoat(dt);
  if (screen === 'riding' && !document.hidden) {
    remainder += dt;
    while (remainder >= fixedStep && screen === 'riding') {
      remainder -= fixedStep;
      tick();
    }
    if (screen === 'riding') {
      noticeTime = Math.max(0, noticeTime - dt);
      notice.hidden = noticeTime === 0;
      refreshHud();
    }
  }
  const driving = screen === 'riding' && !document.hidden;
  if (driving && ride.boosting && !wasBoosting && world.vehicleId === 'unicorn') audio.fart();
  wasBoosting = driving && ride.boosting;
  if (hippoTalk !== null && screen === 'riding' && !document.hidden) {
    const before = hippoTalk;
    hippoTalk += dt;
    if (before < HIPPO_REPLY && hippoTalk >= HIPPO_REPLY) audio.bark();
    if (hippoTalk >= HIPPO_END) {
      hippoTalk = null;
      characterQuote.hidden = dogQuote.hidden = true;
    }
  }
  if (handbrakeTalk !== null && screen === 'riding' && !document.hidden) {
    handbrakeTalk += dt;
    if (handbrakeTalk >= HANDBRAKE_TALK_END) {
      // Nothing else hides the driver's bubble once her line is over.
      handbrakeTalk = null;
      characterQuote.hidden = true;
    }
  }
  if (mayorTalk !== null && screen === 'riding' && !document.hidden) {
    const before = mayorTalk.time;
    mayorTalk.time += dt;
    const dogSpeaks = mayorTalk.outcome === 'hit' && ride.upgrade === 'sidecar';
    if (dogSpeaks && before < MAYOR_LANDED + 1.2 && mayorTalk.time >= MAYOR_LANDED + 1.2) audio.bark();
    if (mayorTalk.outcome !== 'out' && mayorTalk.time >= MAYOR_END) {
      mayorTalk = null;
      mayorQuote.hidden = dogQuote.hidden = true;
    }
  }
  if (screen === 'egg-race-intro' && !document.hidden) {
    raceIntroTime += dt;
    if (raceIntroTime >= EGG_RACE_INTRO) {
      rideFrom('eggs-return', false);
      message('Štart! Dovez domov aspoň tri vajíčka.', true);
    }
  }
  if (screen === 'eggs-handoff' && !document.hidden) {
    handoffTime += dt;
    if (handoffTime >= EGG_HANDOFF_DURATION) {
      if (replay?.level === 2) finishReplay('eggs', handoffRecord);
      else neighborIntro(handoffRecord);
    }
  }
  if (screen === 'cake-bite' && cakeBite && !document.hidden) {
    cakeBite.time += dt;
    if (cakeBite.time >= 3.05) {
      speakerSwitchTime = 0;
      cakeBite = null;
      visual('neighbor-switch', 'neighbor');
    }
  }
  if (screen === 'neighbor-switch' && !document.hidden) {
    const wasOn = speakerPowered();
    speakerSwitchTime += dt;
    if (wasOn && !speakerPowered()) {
      syncSpeakerAudio();
      soundButton.hidden = true;
    }
    if (speakerSwitchTime >= 2.95) quietStreet();
  }
  audio.update(
    dt,
    driving && !ride.foot && ride.fuel > 0,
    ride.speed,
    !pressed('brake') && (pressed('throttle') || ride.boosting),
    ride.boosting,
  );
  const cameraTurn = driving ? Number(pressed('camera-right')) - Number(pressed('camera-left')) : 0;
  drawWorld(dt, driving, cameraTurn);
  frameTail(dt, driving);
}

function drawWorld(dt: number, driving: boolean, cameraTurn: number) {
  const carryingPizza = checkpoint.phase === 'delivery' && ride.leg === 'delivery' && screen !== 'hubert';
  const carryingEggs =
    (checkpoint.phase === 'eggs-return' || screen === 'eggs-handoff') && ride.leg === 'eggs-return';
  if (moatEncounter) {
    world.renderMoat(ride, moatEncounter, screen === 'moat' && !document.hidden ? dt : 0);
  } else if (!exhaustPreview || paintBackdrop) {
    world.render(ride, shot, dt, {
      carryingPizza,
      carryingEggs,
      driving,
      cameraTurn,
      handoffTime: screen === 'eggs-handoff' ? handoffTime : null,
      raceIntroTime,
      speakerOn: speakerPowered(),
      speakerSwitchTime:
        screen === 'neighbor-switch'
          ? speakerSwitchTime
          : ride.leg === 'neighbor' && checkpoint.phase === 'neighbor-return'
            ? SPEAKER_OFF_TIME + 1
            : null,
      cakeBite: screen === 'cake-bite' ? cakeBite : null,
    });
    paintBackdrop = false;
  }
}

function frameTail(dt: number, driving: boolean) {
  const race = ride.race;
  const raceIntro = screen === 'egg-race-intro' && !document.hidden;
  if (race && !race.finished && (driving || raceIntro)) {
    const approachSpeed = 5 * Math.sin(Math.PI * Math.min(1, raceIntroTime / 2.82));
    audio.updateCruiser(world.cruiserDistance, raceIntro ? approachSpeed : race.speed, raceIntro ? 0 : race.boost);
  } else {
    audio.updateCruiser(Infinity);
  }
  exhaustPreview?.render(dt);
  const quote: Quote | undefined =
    screen === 'cake-bite' && cakeBite && !cakeBite.homemade && cakeBite.time >= 1.13
      ? cakePraise
      : screen === 'eggs-handoff' && handoffTime >= EGG_HANDOFF_GROWTH_END
        ? eggThanks
        : screen === 'eggs-handoff' && ride.race?.finished && handoffTime >= 4.12
          ? { speaker: 'racer', text: `Ha, ha, ha! Predbehla som ťa, ${drivers[world.driverId].name}!` }
          : screen === 'riding' && handbrakeTalk !== null
            ? { speaker: 'driver', text: 'Ach, zase som zabudla dať ručnú dole.' }
            : screen === 'riding' && hippoTalk !== null && hippoTalk >= 0
              ? { speaker: 'driver', text: 'Ahoj, Gabina!' }
              : screen === 'moat'
                ? ultQuote()
                : screen === 'riding' && ride.fuelOffer
                  ? {
                    speaker: 'busdriver',
                    text: hayStop() ? 'Hej, psst, potrebuješ seno? Lacno, dve mince!' : 'Hej, psst, potrebuješ nejaký benzín? Lacno, dve mince!',
                  }
                  : screenQuote(screen, world.driverId);
  const driverTop = quote ? placeBubble(characterQuote, quote) : null;
  if (!quote && (screen === 'moat' || screen === 'riding')) characterQuote.hidden = true;
  const moatDog = screen === 'moat' && moatEncounter?.dog
    && moatEncounter.time >= DOG.speakFrom && moatEncounter.time < DOG.speakTo;
  const dogLine: Quote | null =
    screen === 'riding' && hippoTalk !== null && hippoTalk >= HIPPO_REPLY
      ? { speaker: 'dog', text: `To je hroch, ${drivers[world.driverId].name}.` }
      : moatDog
        ? { speaker: 'dog', text: `Pomôž mi, ${drivers[world.driverId].name}!` }
        : null;
  const talk = screen === 'riding' ? mayorTalk : null;
  const mayorLine: Quote | null = !talk
    ? null
    : talk.outcome === 'out'
      ? { speaker: 'mayor', text: 'Stoj! Mám pre teba leták!' }
      : talk.outcome === 'miss'
        ? { speaker: 'mayor', text: 'Šťastná je tá dedina, ktorá volí Andina!' }
        : talk.time >= MAYOR_LANDED
          ? { speaker: 'mayor', text: 'Aj tak ma voľte!' }
          : null;
  // Harry cheers from her table at whoever rides by (the bubble shows only while she is close and in view).
  const harryLine: Quote | null = screen === 'riding' && !mayorLine
    ? { speaker: 'harry', text: harryCheer() }
    : null;
  const sideLine = mayorLine ?? harryLine;
  if (!sideLine || placeBubble(mayorQuote, sideLine) === null) mayorQuote.hidden = true;
  const mayorDog: Quote | null =
    talk?.outcome === 'hit' && ride.upgrade === 'sidecar' && talk.time >= MAYOR_LANDED + 1.2
      ? { speaker: 'dog', text: 'Hav! Starostu sme zrazili!' }
      : null;
  if (dogLine) placeBubble(dogQuote, dogLine, driverTop);
  else if (mayorDog) placeBubble(dogQuote, mayorDog);
  else dogQuote.hidden = true;
  requestAnimationFrame(frame);
}

function harryCheer() {
  const lines = [
    drivers[world.driverId].male ? 'Na zdravie, susedko!' : 'Na zdravie, susedka!',
    'Poď si štrngnúť!',
    world.currentTheme === 'winter' ? 'Veselé Vianoce! Hopsasa!' : 'Hopsasa, dnes sa tancuje!',
  ];
  return lines[Math.floor(performance.now() / 3200) % lines.length];
}

/**
 * Places a speech bubble above its speaker and returns its top edge. With `below`, the bubble is
 * nudged down so it does not cover a bubble placed above it.
 */
function placeBubble(bubble: HTMLElement, quote: Quote, below: number | null = null) {
  const point = world.quotePoint(quote.speaker);
  if (!point) return null;
  if (bubble.textContent !== quote.text) bubble.textContent = quote.text;
  bubble.hidden = false;
  const anchor = ((point.x + 1) * canvas.clientWidth) / 2;
  const half = bubble.offsetWidth / 2;
  const center = Math.max(half + 12, Math.min(canvas.clientWidth - half - 12, anchor));
  let top = ((1 - point.y) * canvas.clientHeight) / 2;
  if (below !== null && Math.abs(top - below) < bubble.offsetHeight + 8) top = below + bubble.offsetHeight + 8;
  bubble.style.left = `${center}px`;
  bubble.style.top = `${top}px`;
  bubble.style.setProperty('--tail', `${Math.max(14, Math.min(half * 2 - 14, half + anchor - center))}px`);
  return top;
}

canvas.tabIndex = -1;
for (const shortcut of replayNav.querySelectorAll<HTMLButtonElement>('button[data-replay-level]')) {
  shortcut.addEventListener('click', () => startReplay(Number(shortcut.dataset.replayLevel) as ReplayLevel));
}
canvas.addEventListener('pointermove', (event) => {
  canvas.style.cursor = screen === 'gift' && world.isGiftAt(event.clientX, event.clientY) ? 'pointer' : '';
});
canvas.addEventListener('click', (event) => {
  if (screen === 'gift' && world.isGiftAt(event.clientX, event.clientY)) openGift();
});
pauseButton.addEventListener('click', pause);
element('game-options-versus').addEventListener('click', () => openVersus('duel'));
secretMenuButton.addEventListener('click', openGameOptions);
element('game-options-solo').addEventListener('click', () => openVersus('solo'));
element('game-options-sled').addEventListener('click', () => openVersus(null, 'sled'));
element('game-options-skydive').addEventListener('click', openSkydive);
element('game-options-glide').addEventListener('click', openGlide);
element('fight-jump').addEventListener('click', fightJump);
element('fight-swing').addEventListener('click', fightSwing);
fightUlt.addEventListener('click', fightUltimate);
briefingStart.addEventListener('click', beginMoatFight);
interactButton.addEventListener('click', interact);
closeInventoryButton.addEventListener('click', closeInventory);
inventory.addEventListener('cancel', (event) => {
  event.preventDefault();
  closeInventory();
});
for (const option of inventoryTools) {
  option.addEventListener('click', () => selectTool(option.dataset.tool as Tool));
}
function labelSound() {
  const title = audio.muted ? 'Zapnúť zvuk hry' : 'Stíšiť zvuk hry';
  soundButton.title = title;
  soundButton.setAttribute('aria-label', title);
  soundButton.setAttribute('aria-pressed', String(audio.muted));
}
labelSound();
gameOptions.dialog.addEventListener('close', () => {
  clearInput();
  lastFrame = 0;
  cakes.setPaused(false);
  syncSpeakerAudio();
  syncFightAudio();
});
soundButton.addEventListener('click', () => {
  audio.toggle();
  labelSound();
  syncSpeakerAudio();
  syncFightAudio();
});
window.addEventListener('keydown', (event) => {
  if (versus?.active || flightActive()) return;
  if (event.code === 'Backquote' || event.key === '`') {
    event.preventDefault();
    if (!event.repeat) {
      if (gameOptions.dialog.open) gameOptions.dialog.close();
      else openGameOptions();
    }
    return;
  }
  if (gameOptions.dialog.open) {
    if (event.code === 'Escape') {
      event.preventDefault();
      if (!event.repeat) gameOptions.dialog.close();
    }
    return;
  }
  if (inventory.open) {
    if (event.code === 'ArrowLeft' || event.code === 'ArrowRight') {
      event.preventDefault();
      inventoryTools[event.code === 'ArrowLeft' ? 0 : 1].focus();
    }
    return;
  }
  if (event.code === 'Escape' && !event.repeat) togglePause();
  if (screen === 'moat' && ['KeyE', 'Enter', 'NumpadEnter', 'Space'].includes(event.code) && moatEncounter?.briefing) {
    event.preventDefault();
    if (!event.repeat) beginMoatFight();
    return;
  }
  if (screen === 'moat' && (event.code === 'ArrowUp' || event.code === 'KeyE' || event.code === 'KeyQ')) {
    event.preventDefault();
    if (!event.repeat) (event.code === 'ArrowUp' ? fightJump : event.code === 'KeyQ' ? fightUltimate : fightSwing)();
    return;
  }
  if (screen === 'moat' && (event.code === 'ArrowLeft' || event.code === 'ArrowRight')) {
    event.preventDefault();
    if (moatEncounter?.active) keys.add(event.code);
    return;
  }
  if (screen === 'riding' && event.code === 'KeyE') {
    event.preventDefault();
    if (!event.repeat) interact();
  }
  if (screen === 'riding' && bindings[event.code]) {
    event.preventDefault();
    keys.add(event.code);
  }
});
window.addEventListener('keyup', (event) => keys.delete(event.code));
window.addEventListener('blur', () => {
  gamepadFocused = false;
  clearInput();
  if (!hasTouch) pause();
});
document.addEventListener('visibilitychange', () => {
  clearInput();
  lastFrame = 0;
  if (document.hidden) {
    gamepadFocused = false;
    pause();
    audio.update(0, false, ride.speed, false);
    audio.updateCruiser(Infinity);
  }
  syncSpeakerAudio();
  syncFightAudio();
});
function holdControl(id: string, control: HTMLButtonElement) {
  fingers.set(id, control);
  control.dataset.held = '';
}
function releaseControl(id: string) {
  const control = fingers.get(id);
  if (!control) return;
  fingers.delete(id);
  if (![...fingers.values()].includes(control)) delete control.dataset.held;
}
const fightDirections = fightControls.querySelectorAll<HTMLButtonElement>('button[data-drive]');
for (const control of [...touchDirections, ...fightDirections]) {
  const available = () => fightControls.contains(control)
    ? screen === 'moat' && !!moatEncounter?.active
    : screen === 'riding';
  control.addEventListener(
    'touchstart',
    (event) => {
      if (!available()) return;
      event.preventDefault();
      for (const touch of Array.from(event.changedTouches)) holdControl(`touch:${touch.identifier}`, control);
    },
    { passive: false },
  );
  control.addEventListener('pointerdown', (event) => {
    if (!available() || event.button !== 0 || (nativeTouch && event.pointerType === 'touch')) return;
    event.preventDefault();
    holdControl(`pointer:${event.pointerId}`, control);
  });
  control.addEventListener('contextmenu', (event) => event.preventDefault());
}
for (const name of ['touchend', 'touchcancel'] as const) {
  window.addEventListener(
    name,
    (event) => {
      for (const touch of Array.from(event.changedTouches)) releaseControl(`touch:${touch.identifier}`);
    },
    { passive: true },
  );
}
for (const name of ['pointerup', 'pointercancel'] as const) {
  window.addEventListener(name, (event) => releaseControl(`pointer:${event.pointerId}`));
}

game.dataset.screen = 'panel';
// The world loads behind the "Prísne tajné" screen; the game starts once it is unlocked.
const unlocked = secretGate();
World.create(canvas, loadDriverPreference(), loadThemePreference(), loadVehiclePreference())
  .then(async (created) => {
    await unlocked;
    world = created;
    ride.vehicle = vehicles[world.vehicleId];
    audio.setVehicleSound(world.vehicleSound);
    fighterName.textContent = drivers[world.driverId].name;
    welcome();
    requestAnimationFrame(frame);
  })
  .catch((error) => {
    console.error(error);
    content.replaceChildren();
    const heading = document.createElement('h1');
    heading.id = 'panel-title';
    heading.textContent = 'Hru sa nepodarilo načítať';
    const help = document.createElement('p');
    help.textContent = 'Skús prehliadač so zapnutým WebGL a hardvérovou akceleráciou.';
    content.append(heading, help);
  });
