/**
 * Units as people type them in a log, mapped to the units the catalogue uses.
 *
 * Only the spelling changes here. No quantity is converted: a value in litres
 * stays in litres and the engine converts it, if it needs to, with the same
 * conversions it uses for a row typed by hand.
 */

const ALIASES: Record<string, string> = {
  l: 'L', lt: 'L', lts: 'L', ltr: 'L', ltrs: 'L', litre: 'L', litres: 'L', liter: 'L', liters: 'L',
  kl: 'kL', kilolitre: 'kL', kilolitres: 'kL', kiloliter: 'kL', kiloliters: 'kL',
  m3: 'm3', cum: 'm3', cbm: 'm3', cubicmetre: 'm3', cubicmetres: 'm3', cubicmeter: 'm3', cubicmeters: 'm3',
  scm: 'scm', sm3: 'scm', nm3: 'Nm3', mmbtu: 'MMBtu', gj: 'GJ',
  kwh: 'kWh', kwhr: 'kWh', kilowatthour: 'kWh', kilowatthours: 'kWh',
  units: 'kWh', unit: 'kWh', // an Indian electricity bill's "units" are kWh
  mwh: 'MWh', gwh: 'GWh',
  kg: 'kg', kgs: 'kg', kilo: 'kg', kilos: 'kg', kilogram: 'kg', kilograms: 'kg',
  g: 'g', gm: 'g', gms: 'g', gram: 'g', grams: 'g',
  t: 't', mt: 't', ton: 't', tons: 't', tonne: 't', tonnes: 't', metricton: 't', metrictonnes: 't',
  lb: 'lb', lbs: 'lb', pound: 'lb', pounds: 'lb',
  gal: 'gal', gals: 'gal', gallon: 'gal', gallons: 'gal',
  km: 'km', kms: 'km', kilometre: 'km', kilometres: 'km', kilometer: 'km', kilometers: 'km',
  mi: 'mi', mile: 'mi', miles: 'mi',
  pkm: 'pax.km', paxkm: 'pax.km', passengerkm: 'pax.km', passengerkms: 'pax.km',
  tkm: 't.km', tonnekm: 't.km', tonkm: 't.km',
  night: 'night', nights: 'night', roomnight: 'night', roomnights: 'night',
  usd: 'USD', $: 'USD', inr: 'INR', rs: 'INR', rupee: 'INR', rupees: 'INR', '₹': 'INR', eur: 'EUR', '€': 'EUR',
  ha: 'ha', hectare: 'ha', hectares: 'ha', m2: 'm2', sqm: 'm2',
};

const squash = (raw: string): string =>
  raw.toLowerCase().replace(/[\s._\-()[\]/]+/g, '').replace(/³/g, '3').replace(/²/g, '2');

/** The catalogue spelling of a unit, or undefined when it is not recognised. */
export function canonicalUnit(raw: unknown): string | undefined {
  if (raw === null || raw === undefined) return undefined;
  const text = String(raw).trim();
  if (!text) return undefined;
  return ALIASES[squash(text)];
}

/**
 * The unit this source accepts for what was typed, or undefined. "units" on a
 * source that lists "units" itself stays "units"; anywhere else it is kWh.
 */
export function unitForSource(raw: unknown, allowed: string[]): string | undefined {
  const text = raw === null || raw === undefined ? '' : String(raw).trim();
  if (!text) return undefined;
  const exact = allowed.find((unit) => unit.toLowerCase() === text.toLowerCase());
  if (exact) return exact;
  const canonical = canonicalUnit(text);
  if (!canonical) return undefined;
  return allowed.find((unit) => unit.toLowerCase() === canonical.toLowerCase());
}

/** A unit written inside a header, such as "Consumption (kWh)" or "Diesel in Litres". */
export function unitInText(text: string): string | undefined {
  const bracketed = text.match(/[([]\s*([^)\]]+?)\s*[)\]]/);
  if (bracketed) {
    const unit = canonicalUnit(bracketed[1]);
    if (unit) return unit;
  }
  const words = text.split(/[\s,:/-]+/).filter(Boolean);
  // Single letters ("l", "t", "g") are too common in ordinary words to trust here.
  for (const word of words) {
    if (squash(word).length < 2) continue;
    const unit = canonicalUnit(word);
    if (unit) return unit;
  }
  return undefined;
}
