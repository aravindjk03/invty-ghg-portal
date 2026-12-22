/**
 * Matches what a log calls a fuel or activity ("HSD", "DG diesel", "EB bill",
 * "R134a top-up", "Flight BLR-DEL") to a source in the catalogue.
 *
 * Words are compared, with a short list of the abbreviations Indian logs use.
 * Only a SOURCE is chosen here, never a number: the published factor for that
 * source is attached by the engine, exactly as for a row typed by hand. When
 * nothing matches, the line is left for the person to choose; nothing is guessed.
 */
import { CATALOGUE_SOURCES, type CatalogueSource } from '../data/catalogueData';
import { unitsFor } from '../data/factorCatalogue';

export type Confidence = 'sure' | 'check' | 'none';

export interface SourceMatch {
  key?: string;
  confidence: Confidence;
}

/** Abbreviations and trade names, expanded to the words the catalogue uses. */
const EXPANSIONS: Record<string, string[]> = {
  hsd: ['diesel'], ldo: ['light', 'diesel', 'oil'], dg: ['dg', 'generator'], genset: ['generator', 'dg'],
  gen: ['generator'], ms: ['petrol'], gasoline: ['petrol'], gas: ['gas'],
  eb: ['electricity', 'grid'], electric: ['electricity'], power: ['electricity'], kwh: ['electricity'],
  tneb: ['electricity', 'grid'], msedcl: ['electricity', 'grid'], bescom: ['electricity', 'grid'],
  tangedco: ['electricity', 'grid'], discom: ['electricity', 'grid'], mseb: ['electricity', 'grid'],
  kseb: ['electricity', 'grid'], tata: [], adani: [], bses: ['electricity', 'grid'],
  grid: ['grid', 'electricity'], ppa: ['ppa', 'renewable'], rec: ['rec'], irec: ['rec'],
  png: ['piped', 'natural', 'gas'], cng: ['cng'],
  fo: ['furnace', 'oil'], lshs: ['furnace', 'oil', 'heavy'], hfo: ['furnace', 'oil', 'heavy'],
  truck: ['vehicles', 'truck'], car: ['vehicles', 'car'], vehicle: ['vehicles'], fleet: ['vehicles'],
  bus: ['bus', 'vehicles'], van: ['vehicles'], jeep: ['vehicles'],
  commute: ['commute', 'commuting'], commuting: ['commute', 'commuting'],
  flight: ['flight', 'air', 'travel'], flights: ['flight', 'air', 'travel'], airfare: ['flight', 'air', 'travel'],
  air: ['air', 'flight'], international: ['international', 'long', 'haul'],
  incineration: ['incineration', 'incinerated'], jcb: ['excavator'], hydra: ['crane'], earthmover: ['excavator'],
  train: ['rail', 'train'], rail: ['rail'], taxi: ['taxi'], cab: ['taxi'], hotel: ['hotel'],
  bike: ['two', 'wheeler'], scooter: ['two', 'wheeler'],
};

const STOP = new Set([
  'the', 'and', 'of', 'for', 'to', 'in', 'at', 'on', 'a', 'an', 'by', 'with', 'from', 'per',
  'total', 'consumption', 'consumed', 'usage', 'used', 'qty', 'quantity', 'litres', 'liters',
  'ltr', 'ltrs', 'kg', 'kgs', 'units', 'unit', 'bill', 'log', 'logs', 'data', 'sheet', 'month',
  'monthly', 'fy', 'cy', 'report', 'register', 'details', 'xlsx', 'xls', 'csv', 'issued', 'filled',
  'purchase', 'purchased', 'reading', 'readings', 'no', 'owned', 'leased', 'based', 'location',
  // Words that name a place or a file, not a fuel: "Plant data FY26.xlsx" says nothing about what was burnt.
  'plant', 'site', 'factory', 'office', 'branch', 'main', 'pvt', 'ltd', 'limited', 'company', 'co',
  'dept', 'department', 'book', 'workbook', 'file', 'export', 'final', 'draft', 'copy', 'new', 'old',
  'pack', 'summary', 'annual', 'year', 'yearly', 'quarter', 'quarterly', 'unit2', 'unit1',
]);

/**
 * Words too general to identify a source on their own. "Mystery gas X" shares
 * "gas" with the welding CO2 line, which says nothing about what it is. A
 * match needs at least one word outside this list.
 */
const GENERIC = new Set([
  'gas', 'gases', 'oil', 'fuel', 'fuels', 'other', 'misc', 'miscellaneous', 'general', 'type',
  'water', 'material', 'materials', 'service', 'services', 'equipment', 'system', 'process',
  'top', 'up', 'leak', 'leakage', 'refill', 'charge', 'kg', 'cost', 'expense', 'expenses', 'x',
]);

/**
 * Words naming where a fuel is burnt, not the fuel: "Boiler coal" is coal even though
 * the diesel line mentions boilers. They count half, below the fuel's own name.
 */
const CONTEXT = new Set([
  'boiler', 'boilers', 'dg', 'generator', 'genset', 'set', 'kiln', 'heater', 'stationary',
  'canteen', 'kitchen', 'machine', 'machines', 'plant', 'cupola', 'oven', 'dryer',
]);

/** Year and period labels: FY26, FY2025, Q1, H2, 2025-26. */
const PERIOD_WORD = /^(fy|cy|q|h)\d+$|^\d+$/;

/** Lowercase words, with "R-134a" kept as "r134a" and digits split from letters elsewhere. */
export function words(text: string): string[] {
  const lowered = text.toLowerCase()
    .replace(/\b(r|hfc|hcfc)[\s-]+(\d)/g, '$1$2')     // R-134a → r134a, HFC-134a → hfc134a
    .replace(/\bpet[\s-]*coke\b/g, 'petcoke')          // "pet coke" is petroleum coke, not PET plastic
    .replace(/[^a-z0-9]+/g, ' ');
  return lowered.split(' ').filter((word) => word && !STOP.has(word) && !PERIOD_WORD.test(word));
}

const expand = (list: string[]): string[] =>
  [...new Set(list.flatMap((word) => [word, ...(EXPANSIONS[word] ?? [])]))];

const sourceWords = new Map<string, Set<string>>();
const wordsOfSource = (source: CatalogueSource): Set<string> => {
  let found = sourceWords.get(source.activity_key);
  if (!found) {
    found = new Set(words(`${source.display_name} ${source.activity_key.replace(/[._]/g, ' ')} ${source.group}`));
    sourceWords.set(source.activity_key, found);
  }
  return found;
};

/**
 * Sources an otherwise even match falls back to: diesel with nothing else said
 * is the stationary DG/boiler line, electricity is the grid. The match is still
 * marked for checking, so the person sees it.
 */
const PREFERRED = [
  'fuel.diesel.stationary', 'elec.grid.location', 'mobile.petrol', 'fuel.lpg.stationary',
  'fuel.natural_gas', 'mobile.diesel', 'fuel.coal.indian_domestic',
  // A material named on its own is a purchase, not a process line or a packaging type.
  'cat1.material.steel', 'cat1.material.aluminium', 'cat1.material.paper', 'cat1.material.cement',
  'cat5.landfill_mixed',
  'cat6.air_domestic_economy', 'cat6.air_long_haul_economy',
];

/** Every word any catalogue source uses, including sources not offered in this section. */
let catalogueWords: Set<string> | undefined;
const knownToCatalogue = (word: string): boolean => {
  catalogueWords ??= new Set(CATALOGUE_SOURCES.flatMap((source) => [...wordsOfSource(source)]));
  return catalogueWords.has(word);
};

/** Matched words, a general word ("gas", "oil") counting half. Nothing counts without a specific word. */
function scoreAgainst(said: string[], pool: CatalogueSource[]) {
  return pool.map((source) => {
    const own = wordsOfSource(source);
    const matched = said.filter((word) => own.has(word));
    const strong = matched.filter((word) => !GENERIC.has(word) && !CONTEXT.has(word)).length;
    const weak = matched.length - strong;
    const hits = matched.some((word) => !GENERIC.has(word)) ? strong + weak * 0.5 : 0;
    // Most of what was said is in the name, and little of the name is extra.
    const score = hits === 0 ? 0 : hits + hits / said.length - (own.size - matched.length) * 0.05;
    return { source, score, hits };
  }).filter((item) => item.hits > 0).sort((a, b) => b.score - a.score);
}

/**
 * The catalogue source that best fits these hints, given in order of trust
 * (the line's own text first, then the column header, the sheet, the file).
 */
export function matchSource(
  hints: (string | undefined)[], unit: string | undefined, candidates: CatalogueSource[],
): SourceMatch {
  const usable = unit
    ? candidates.filter((source) => unitsFor(source.activity_key).some((u) => u.toLowerCase() === unit.toLowerCase()))
    : candidates;
  const pool = usable.length > 0 ? usable : candidates;
  if (pool.length === 0) return { confidence: 'none' };

  for (const hint of hints) {
    if (!hint) continue;
    const said = expand(words(hint));
    if (said.length === 0) continue;

    const own = hint === hints[0];
    const scored = scoreAgainst(said, pool);
    if (own) {
      // The line's own words fit a source better whose unit differs ("Flight 1,760 km" is
      // passenger-km): place it there, so the person is asked for the unit, rather than on a
      // wrong source that happens to take km.
      const anyUnit = pool === candidates ? scored : scoreAgainst(said, candidates);
      if (anyUnit.length > 0 && anyUnit[0].hits > (scored[0]?.hits ?? 0)) {
        return { key: pick(anyUnit).source.activity_key, confidence: 'check' };
      }
    }
    if (scored.length === 0) {
      // The line names something we do not offer here ("Rooftop solar", "R-22") or a
      // material we do not know ("Mystery gas X"): the sheet or file name must not place
      // it on a guess. It waits for the person.
      const namesSomethingElse = own && said.some((word) => !GENERIC.has(word) && knownToCatalogue(word));
      const namesUnknownMaterial = own
        && said.some((word) => GENERIC.has(word) && pool.some((source) => wordsOfSource(source).has(word)));
      if (namesSomethingElse || namesUnknownMaterial) return { confidence: 'none' };
      continue;
    }

    const [best, second] = scored;
    const clear = !second || best.score - second.score >= 0.3;
    return { key: pick(scored).source.activity_key, confidence: clear ? 'sure' : 'check' };
  }

  // Nothing said matches, but only one source in this section takes this unit.
  if (unit && usable.length === 1) return { key: usable[0].activity_key, confidence: 'check' };
  return { confidence: 'none' };
}

/** The best match; among near-even ones, the usual source first, then the plainest name. */
function pick<T extends { source: CatalogueSource; score: number }>(scored: T[]): T {
  const [best] = scored;
  return scored
    .filter((item) => best.score - item.score < 0.3)
    .sort((a, b) => rank(a.source.activity_key) - rank(b.source.activity_key)
      || b.score - a.score
      || a.source.display_name.length - b.source.display_name.length)[0];
}

const rank = (key: string): number => {
  const index = PREFERRED.indexOf(key);
  return index === -1 ? PREFERRED.length : index;
};
