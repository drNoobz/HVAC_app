/** How a typed search matches a text: every word typed has to start a word of it, or be a short form of one. */
const ALIASES: Record<string, string[]> = {
  rtu: ['rooftop'],
  ahu: ['air handler', 'air handling'],
  mau: ['make up air unit'],
  makeup: ['make up'],
  erv: ['energy recovery'],
  hrv: ['energy recovery'],
  doas: ['energy recovery', 'make up air unit'],
  hp: ['heat pump'],
  ac: ['rooftop', 'mini split', 'condensing unit'],
  cu: ['condensing unit'],
  ef: ['exhaust fan', 'ceiling fan'],
  sd: ['supply diffuser'],
  rg: ['return grille'],
  eg: ['exhaust grille'],
  tg: ['transfer grille'],
  register: ['diffuser', 'grille'],
  vent: ['diffuser', 'grille', 'louver', 'ventilator'],
  flex: ['flexible'],
  spiral: ['round'],
  wc: ['toilet'],
  lavatory: ['sink', 'toilet'],
  basin: ['sink'],
  bathroom: ['restroom', 'bathroom'],
  fridge: ['refrigerator', 'refrigerated', 'refrigeration'],
  stove: ['range'],
  cooktop: ['range'],
  dishwasher: ['dishwashing', 'dishwasher', 'dish'],
  couch: ['sofa'],
  lamp: ['lighting', 'street lamp'],
  pc: ['computer'],
  plug: ['plug'],
  person: ['people'],
  tree: ['tree', 'conifer'],
};

// 1,600 is found by 1600.
export const searchWords = (text: string): string[] => text.replace(/(\d),(?=\d{3}(?!\d))/g, '$1').toLowerCase().normalize('NFKD').split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** True when every word of the query is found in the text. An empty query matches everything. */
export function matchesSearch(query: string, text: string): boolean {
  const have = searchWords(text);
  const starts = (word: string) => have.some(item => item.startsWith(word));
  return searchWords(query).every(word => {
    const alias = ALIASES[word];
    if (!alias) return starts(word);
    // A short form is a word of its own ("ef" is not the start of "efficient").
    return have.includes(word) || (word.length > 3 && starts(word)) || alias.some(phrase => searchWords(phrase).every(starts));
  });
}
