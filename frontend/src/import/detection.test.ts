/**
 * What an upload's line names are matched to, for the names Indian plant,
 * travel and purchase registers use. Each line goes to the right source and
 * scope, or waits for the person; a wrong source is never chosen just because
 * the sheet is called "Refrigerants" or "Electricity".
 */
import { describe, expect, it } from 'vitest';
import type { ReportingPeriod } from '../report/reportingPeriod';
import { analyseUploads } from './autoImport';

const period: ReportingPeriod = { start: '2025-04', months: 12 };
const today = { year: 2026, month: 3, day: 15 };

/** [what the register says, quantity, unit, expected source, or undefined: waits for the person] */
const CASES: [string, number, string, string | undefined][] = [
  // Fuels
  ['Diesel', 1200, 'L', 'fuel.diesel.stationary'], ['HSD', 800, 'L', 'fuel.diesel.stationary'],
  ['High speed diesel for DG', 500, 'L', 'fuel.diesel.stationary'], ['DG set HSD consumption', 450, 'L', 'fuel.diesel.stationary'],
  ['Petrol', 300, 'L', 'mobile.petrol'], ['Company car petrol', 140, 'L', 'mobile.petrol'],
  ['Petrol for company bikes', 90, 'L', 'mobile.petrol'], ['Staff bus diesel', 600, 'L', 'mobile.diesel'],
  ['Diesel for JCB', 220, 'L', 'mobile.offroad.excavator'],
  ['LPG', 950, 'kg', 'fuel.lpg.stationary'], ['LPG for canteen', 120, 'kg', 'fuel.lpg.stationary'],
  ['Forklift LPG', 85, 'kg', 'mobile.forklift_lpg'], ['PNG', 4200, 'SCM', 'fuel.natural_gas'],
  ['Natural gas', 5100, 'm3', 'fuel.natural_gas'], ['CNG', 610, 'kg', 'fuel.cng.stationary'],
  ['Coal', 35, 't', 'fuel.coal.indian_domestic'], ['Boiler coal', 40, 't', 'fuel.coal.indian_domestic'],
  ['Lignite', 22, 't', 'fuel.coal.lignite'], ['Furnace oil', 12, 'kl', 'fuel.furnace_oil'],
  ['Boiler fuel - LSHS', 9, 'kl', 'fuel.furnace_oil'], ['Thermic fluid heater fuel (FO)', 4, 'kl', 'fuel.furnace_oil'],
  ['LDO', 900, 'L', 'fuel.ldo'], ['Kerosene', 120, 'L', 'fuel.kerosene_sko'], ['Propane', 400, 'kg', 'fuel.propane'],
  ['Petcoke', 18, 't', 'fuel.coke.petroleum'], ['Pet coke kiln', 15, 't', 'fuel.coke.petroleum'],
  ['Coke for cupola', 10, 't', 'fuel.coke.metallurgical'], ['Biomass briquettes', 20, 't', 'fuel.biomass.briquettes'],
  ['Rice husk for boiler', 30, 't', 'fuel.biomass.rice_husk'], ['Wood for boiler', 12, 't', 'fuel.biomass.wood_logs'],
  ['Bagasse', 50, 't', 'fuel.biomass.bagasse'], ['Welding gas acetylene', 30, 'kg', 'combustion.acetylene'],
  ['Generator', 300, 'L', 'mobile.offroad.genset_mobile'],
  // Refrigerants and other gases
  ['R-410A', 4.5, 'kg', 'fugitive.refrigerant.r410a'], ['R-32', 3, 'kg', 'fugitive.refrigerant.r32'], ['AC gas top-up R32', 2, 'kg', 'fugitive.refrigerant.r32'],
  ['R-134a', 2, 'kg', 'fugitive.refrigerant.r134a'], ['HFC-134a refill', 3, 'kg', 'fugitive.refrigerant.r134a'], ['R-404A', 7, 'kg', 'fugitive.refrigerant.r404a'],
  ['R407C AC refill', 5, 'kg', 'fugitive.refrigerant.r407c'], ['SF6', 0.8, 'kg', 'fugitive.sf6'],
  ['CO2 fire extinguisher refill', 25, 'kg', 'fugitive.fire_co2'],
  ['R-22', 6, 'kg', undefined],            // HCFC: reported apart from Scope 1, so the person decides
  ['Chiller R-123', 10, 'kg', undefined],
  // Electricity and energy
  ['Grid electricity', 41000, 'kWh', 'elec.grid.location'], ['EB bill units', 38000, 'kWh', 'elec.grid.location'],
  ['TNEB HT supply', 52000, 'kWh', 'elec.grid.location'], ['Grid power - HT', 70000, 'kWh', 'elec.grid.location'],
  ['Open access wind', 12000, 'kWh', 'elec.open_access'], ['Green power PPA', 20000, 'kWh', 'elec.ppa_renewable'],
  ['DG electricity', 3000, 'kWh', 'elec.dg_backup_purchased'], ['Steam from vendor', 80, 't', 'steam.purchased'],
  ['Rooftop solar', 5200, 'kWh', undefined], // own solar is not purchased grid power
  // Travel and commuting (distances in km ask for passenger-km)
  ['Flight Chennai to Delhi', 1760, 'km', 'cat6.air_domestic_economy'],
  ['Air travel international', 9000, 'km', 'cat6.air_long_haul_economy'],
  ['Train travel', 650, 'km', 'cat6.rail'], ['Taxi', 220, 'km', 'cat6.taxi'], ['Car rental', 400, 'km', 'cat6.rental_car'],
  ['Hotel stay', 6, 'nights', 'cat6.hotel_nights'], ['Employee commute by bus', 18000, 'km', 'cat7.bus'],
  ['Two wheeler commute', 9000, 'km', 'cat7.two_wheeler'], ['Auto rickshaw', 120, 'km', 'cat7.auto_rickshaw'],
  ['Metro commute', 3000, 'km', 'cat7.metro_rail'],
  // Purchases, freight and waste
  ['Steel', 40, 't', 'cat1.material.steel'], ['Aluminium', 5, 't', 'cat1.material.aluminium'],
  ['Paper', 300, 'kg', 'cat1.material.paper'], ['Cement', 120, 't', 'cat1.material.cement'],
  ['Copper wire', 2, 't', 'cat1.material.copper'], ['Glass', 3, 't', 'cat1.material.glass'],
  ['Water supply', 900, 'm3', 'cat1.material.water_supply'], ['Sea freight import', 300000, 't.km', 'cat4.sea_container'],
  ['Waste to landfill', 14, 't', 'cat5.landfill_mixed'], ['Hazardous waste incineration', 2, 't', 'cat5.hazardous'],
  ['Wastewater treated', 1200, 'm3', 'cat5.wastewater_treated'],
  // Nothing to go on
  ['Misc expenses', 3, 'L', undefined], ['Canteen gas cylinders', 190, 'kg', undefined],
];

describe('which source each register line goes to', () => {
  const sheets = [
    { name: 'Register', rows: [['Date', 'Description', 'Qty', 'Unit'], ...CASES.map(([name, qty, unit], i) => [`${(i % 28) + 1}/06/2025`, name, qty, unit])] },
    // The sheet name must not decide what an unknown line is.
    { name: 'Refrigerant top-ups', rows: [['Date', 'Gas', 'Qty (kg)'], ['02/06/2025', 'R-22', 6]] },
    { name: 'Electricity', rows: [['Date', 'Source', 'kWh'], ['02/06/2025', 'Rooftop solar', 5200]] },
  ];
  const { lines } = analyseUploads([{ name: 'register.xlsx', sheets }], { today, period, withScope3: true, existing: [] });

  it.each(CASES.map(([name, , , key]) => [name, key]))('%s → %s', (name, key) => {
    const line = lines.find((item) => item.ctx.sheetName === 'Register' && item.sourceText === name);
    expect(line?.sourceKey).toBe(key);
  });

  it('does not place an unknown line from the sheet name', () => {
    expect(lines.filter((line) => line.ctx.sheetName !== 'Register').every((line) => !line.sourceKey)).toBe(true);
  });
});

describe('a sheet with no usable headings', () => {
  it('reads "1200 ltr" cells as quantity and unit, and the names beside them', () => {
    const rows = [
      ['x1', 'x2', 'x3', 'x4'],
      ['A-1', '01-05-2025', 'HSD', '1200 ltr'], ['A-2', '05-05-2025', 'Coal', '12 t'],
      ['A-3', '09-05-2025', 'LPG', '300 kg'], ['A-4', '14-05-2025', 'Grid power', '9000 kWh'],
    ];
    const { lines } = analyseUploads([{ name: 'store.xlsx', sheets: [{ name: 'Issues', rows }] }],
      { today, period, withScope3: true, existing: [] });
    const read = lines.filter((line) => line.status !== 'invalid')
      .map((line) => [line.sourceText, line.quantity, line.unit, line.sourceKey]);
    expect(read).toEqual([
      ['HSD', 1200, 'L', 'fuel.diesel.stationary'],
      ['Coal', 12, 't', 'fuel.coal.indian_domestic'],
      ['LPG', 300, 'kg', 'fuel.lpg.stationary'],
      ['Grid power', 9000, 'kWh', 'elec.grid.location'],
    ]);
  });
});
