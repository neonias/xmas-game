import { g } from '../skydive/lines';

/** What Paťo (0), Mima (1) and grandma say on the hang-glider flight. */
export const lines = {
  brakes: 'Mima, kde sú brzdy?',
  pray: 'Na bicykli. Tu sa môžeš tak akurát modliť.',
  takeoff: 'Juchúúú!',

  baubleTaken: ['Mám ozdobu!', 'Ďalšia do zbierky!', 'Na stromček!'],
  rockHit: ['To bola skala alebo moja hlava?', 'Au! Tá skala tam predtým nebola!'],
  iceHit: ['Cencúľ za golierom! Brrr!', 'Studené! Studené!'],
  obstacles: 'Pozor, skaly!',

  clapping: 'Mima! Moje rogalo robí klap-klap… a teraz už iba klap!',
  idea: 'To je zlé… ale mám nápad! Leť ku mne!',
  dontLook: 'Drž! A nepozeraj!',
  isThatABra: 'Mima… to je… podprsenka?!',
  oversized: 'Nadrozmerná. Daj pozor, je to môj darček od Ježiška!',
  fliesBetter: 'Letí to lepšie ako rogalo!',

  grandmaHurry: 'Uhnite, mladí! Maslo v Kauflande je v akcii len do dvanástej!',
  grandmaAbove: 'Chlapče, čo to máš nad hlavou? Za mojich čias sme také sušili na šnúre!',
  grandmaOldDays: 'Za mojich čias sa z lietadiel neskákalo, chodilo sa pešo!',
  grandmaBump: (i: 0 | 1) => `Ty si si to ${g(i, 'nevšimol', 'nevšimla')}?! Mám prednosť zľava!`,

  ladiesFirst: 'Dámy majú prednosť.',
  thenFly: 'Tak leť, ty dáma!',
  echo: 'Au… au… au…',
  bats: 'Netopiere! Mima, maj sa na pozore, ten najväčší má tvoju farbu očí!',
  vampire: 'Ešte že nie som upír, toto by som nepredýchala.',
  light: 'Svetlo! Buď je to východ, alebo sme už v nebi.',

  windAustria: 'Mima, prečo letíme do Rakúska?',
  windPull: (side: 'doprava' | 'doľava') => `Lebo vietor nemá navigáciu! Ťahaj ${side}!`,

  again: 'Opäť porucha. Táto podprsenka už asi má niečo za sebou, že?',
  strapSnapped: 'Ramienko prasklo! Mima, chytám sa ťa!',
  tooHeavy: 'Takto nás dvoch neudrží!',
  tooLow: 'PRÍLIŠ NÍZKO!',
  oneMust: 'Jeden z nás sa musí pustiť…',
  knife: 'Ja mám nožík na otváranie darčekov!',

  rescueButter: (i: 0 | 1) => `No čo, ${g(i, 'chlapče', 'dievča')}, aj ty si ${g(i, 'išiel', 'išla')} na maslo?`,
  rescueHold: 'Držte sa, mám plnú tašku! Tri kúsky po 1,49 €!',
  rescueAngel: 'Babka, vy ste anjel!',
  rescueRetired: 'Anjel nie, len dôchodkyňa s metlou.',

  hayAlive: '…žijeme?',
  hayStink: 'Žijeme. Ale smrdíme.',
  hayGrandma: 'Keby ste šli so mnou na maslo, nemuseli ste sa váľať v sene!',

  landBullseye: 'Ako perie na Vianoce!',
  landClose: 'Skoro! Ešte kúsok a si v obývačke.',
  landFar: 'Dobre, dopadli ste… do susedovej záhrady.',
};
