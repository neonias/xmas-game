/** Who says a line: one of the two jumpers (by index), the instructor, grandma or the altimeter. */
export type Speaker = 0 | 1 | 'instructor' | 'grandma' | 'altimeter' | 'harry' | 'devil';

export const JUMPERS = [
  { name: 'Paťo', male: true },
  { name: 'Mima', male: false },
] as const;

/** Picks the masculine or feminine form for jumper `i`. */
export function g(i: 0 | 1, male: string, female: string) {
  return JUMPERS[i].male ? male : female;
}

export const lines = {
  cabinHeight: 'Výška štyritisíc metrov. Kto sa bojí, môže ešte vystúpiť… aha, vlastne nemôže.',
  cabinReady: 'Pripravení? Stlačte tlačidlo, keď budete pripravení.',
  cabinCount: 'Na tri skáčete. Raz… dva…',
  cabinPush: '…to už bolo tri.',

  geeseSpotted: 'Husi! V tvare V!',
  geeseDodge: 'V ako vyhni sa!',
  geeseHit: ['Mám pierko v nose!', 'Prepáčte, pani hus!'],

  tangled: (other: 0 | 1) => `${JUMPERS[other].name}, tvoj padák vyzerá ako rozbalený vianočný darček!`,
  spare: 'Mima, nemáš náhodou ešte jeden padák?',
  idea: 'Padák nie… ale mám nápad! Počkaj, letím k tebe!',
  dontLook: 'Drž! A nepozeraj!',
  isThatABra: 'Mima… to je… podprsenka?!',
  oversized: 'Nadrozmerná. Daj pozor, je to môj darček od Ježiška!',
  fliesBetter: 'Letí to lepšie ako padák!',

  grandmaHurry: 'Uhnite, mladí! Maslo v Kauflande je v akcii len do dvanástej!',
  grandmaOldDays: 'Za mojich čias sa z lietadiel neskákalo, chodilo sa pešo!',
  grandmaAbove: 'Chlapče, čo to máš nad hlavou? Za mojich čias sme také sušili na šnúre!',
  grandmaBump: (i: 0 | 1) => `Ty si si to ${g(i, 'nevšimol', 'nevšimla')}?! Mám prednosť zľava!`,

  windAustria: 'Mima, prečo letíme do Rakúska?',
  windPull: (side: 'doprava' | 'doľava') => `Lebo vietor nemá navigáciu! Ťahaj ${side}!`,

  again: 'Opäť porucha. Táto podprsenka už asi má niečo za sebou, že?',
  grabMe: 'Chyť sa ma!',
  tooFast: 'PRÍLIŠ RÝCHLO!',
  oneMust: 'Jeden z nás sa musí odpojiť…',
  knife: 'Ja mám nožík na otváranie darčekov!',

  rescueButter: (i: 0 | 1) => `No čo, ${g(i, 'chlapče', 'dievča')}, aj ty si ${g(i, 'išiel', 'išla')} na maslo?`,
  rescueHold: 'Držte sa, mám plnú tašku! Tri kúsky po 1,49 €!',

  hayAlive: '…žijeme?',
  hayStink: 'Žijeme. Ale smrdíme.',
  hayGrandma: 'Keby ste šli so mnou na maslo, nemuseli ste sa váľať v sene!',

  landBullseye: 'Ako perie na Vianoce!',
  landClose: 'Skoro! Ešte dva skoky a si inštruktor.',
  landFar: 'Dobre, dopadli ste… do susedovej záhrady.',
};
