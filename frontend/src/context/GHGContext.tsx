import React, { createContext, useContext, useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { simulateScenario, ScenarioOutcome } from '../engine/scenario';
import { ActivityEntry, ScopeSummary, WhatIfScenario, ToastMessage } from '../types/ghg';
import { DEFAULT_FACTORS } from '../services/ghgService';
import { calculateDataQualityGrade } from '../engine/calculator';
import { factorsFor } from '../data/factorCatalogue';
import { CATALOGUE_SOURCES } from '../data/catalogueData';
import { mappingFor, startingUnit, unitChoicesFor } from '../services/catalogueMap';
import { useCatalogueMapState } from '../services/useCatalogueMap';
import { EngineInventory, marketRecordId, useEngineInventory } from '../report/useEngineInventory';
import { useMethodResults } from '../report/useMethodResults';
import { MethodEntry, MethodKey, MethodResult, emptyInput } from '../types/methods';
import { GwpSetName } from '../types/inventory';
import { ConsolidationBoundary, IntegratedSteelMethod } from '../engine/scopeRouter';
import { User, authService } from '../services/authService';
import {
  DEFAULT_PERIOD, ReportingPeriod, periodLabel, periodSpan, reportingYearOf,
} from '../report/reportingPeriod';

interface GHGContextType {
  companyName: string;
  /** What to call the period. Derived from `period`, never set on its own. */
  reportingPeriod: string;
  /** The period the WHOLE inventory covers: one setting, every scope. */
  period: ReportingPeriod;
  setPeriod: (period: ReportingPeriod) => void;
  /**
   * The transmission and distribution loss rate published for this grid or
   * utility, as a fraction, and where it came from. Scope 3 Category 3 needs
   * it to work out the electricity paid for and never received; India's rates
   * vary several-fold by state, so it is the customer's figure, not ours.
   */
  tdLoss: { rate?: number; source: string };
  setTdLoss: (loss: { rate?: number; source: string }) => void;
  /** Rupees per US dollar and its source, for spend-based factors published in USD. */
  fx: { rate?: number; source: string };
  setFx: (fx: { rate?: number; source: string }) => void;
  /**
   * The upstream emissions of purchased electricity — the fuel burned to
   * generate it, before it reaches the grid — in kgCO2e per kWh, with its
   * source. No published set gives one for India, so a company that holds a
   * figure supplies it and Category 3 includes the line.
   */
  electricityWtt: { factor?: number; source: string };
  setElectricityWtt: (wtt: { factor?: number; source: string }) => void;
  /**
   * Scope 3 Category 3, worked out from the Scope 1 and Scope 2 rows rather
   * than entered: what was derived, what could not be and why, and the total.
   */
  category3: {
    tco2e: number;
    derived: Array<{ record_id: string; from_record_id: string; kind: string; basis: string }>;
    notDerived: Array<{ from_record_id: string; kind: string; reason: string }>;
  };
  boundaryApproach: ConsolidationBoundary;
  steelMethod: IntegratedSteelMethod;
  /**
   * Annual turnover in ₹ crore, for the emissions-intensity figure BRSR asks
   * for. Undefined until the company states it: a denominator nobody supplied
   * makes the intensity a number about some other company.
   */
  annualTurnoverCr?: number;
  setAnnualTurnoverCr: (value: number | undefined) => void;
  setCompanyName: (name: string) => void;
  setBoundaryApproach: (boundary: ConsolidationBoundary) => void;
  setSteelMethod: (method: IntegratedSteelMethod) => void;
  currentUser: User | null;
  setCurrentUser: (user: User | null) => void;
  authLoading: boolean;
  logout: () => Promise<void>;
  scope1Entries: ActivityEntry[];
  scope2Entries: ActivityEntry[];
  scope3Entries: ActivityEntry[];
  /** The IPCC sources that are equations rather than a factor per unit. */
  methodEntries: MethodEntry[];
  /** What the engine made of each one, keyed by entry id. */
  methodResults: Map<string, MethodResult>;
  methodErrors: Map<string, string>;
  methodsLoading: boolean;
  addMethodEntry: (method: MethodKey, label?: string) => string;
  updateMethodEntry: (id: string, updates: Partial<MethodEntry>) => void;
  deleteMethodEntry: (id: string) => void;
  summary: ScopeSummary;
  /** Which IPCC basis every figure is calculated under. */
  gwpSet: GwpSetName;
  setGwpSet: (set: GwpSetName) => void;
  /**
   * THE engine run for this inventory, and the only one.
   *
   * The report page used to call useEngineInventory a second time, on a
   * different GWP basis and a reporting year scraped out of the display label
   * by regular expression, without the T&D loss, well-to-tank and FX inputs
   * this run is given. It then printed that second run's calculation reference
   * beside totals the first run had produced. A verifier checking the
   * reference against the figures would have been checking two different
   * calculations.
   */
  engine: EngineInventory;
  /** How the current figures were produced, and what could not be produced. */
  engineStatus: {
    state: 'calculated' | 'starting' | 'calculating' | 'unavailable' | 'nothing_mapped';
    message?: string;
    runId?: string;
    engineVersion?: string;
    unmappedCount: number;
    excludedCount: number;
  };
  scenario: WhatIfScenario;
  /** What-if result, plus which rows the levers could actually act on. */
  scenarioResult: ScenarioOutcome;
  toasts: ToastMessage[];
  addToast: (type: ToastMessage['type'], message: string) => void;
  dismissToast: (id: string) => void;
  updateRow: (scope: 'scope-1' | 'scope-2' | 'scope-3', id: string, updates: Partial<ActivityEntry>) => void;
  addRow: (scope: 'scope-1' | 'scope-2' | 'scope-3', category: string) => void;
  deleteRow: (scope: 'scope-1' | 'scope-2' | 'scope-3', id: string) => void;
  duplicateRow: (scope: 'scope-1' | 'scope-2' | 'scope-3', id: string) => void;
  /** Adds rows and returns their ids, so an import can be undone. */
  addBatchEntries: (scope: 'scope-1' | 'scope-2' | 'scope-3', entries: Partial<ActivityEntry>[], options?: { quiet?: boolean }) => string[];
  /** Removes the rows with these ids from every scope (undo of an import). */
  removeEntries: (ids: string[]) => void;
  updateScenario: (scenario: Partial<WhatIfScenario>) => void;
  recalculateAll: () => void;
  resetToDefaults: () => void;
  saveToStorage: () => void;
  /**
   * False until this workspace has been set up: a new visitor states their
   * organisation, reporting period and consolidation approach before any
   * figure is entered, because all three change what the numbers mean.
   */
  workspaceReady: boolean;
  /** Records the first-run answers and opens the workspace. */
  completeSetup: (setup: {
    companyName: string;
    period: ReportingPeriod;
    boundaryApproach: ConsolidationBoundary;
    withExample: boolean;
    workRole: WorkRole;
  }) => void;
  /**
   * What the person at the keyboard does. Plant staff know their diesel and
   * their meter readings but not "consolidation boundary"; an ESG reviewer
   * expects the standard's own words. The field existed on the user record,
   * hardcoded to ESG_ANALYST for every account and shown nowhere, so nothing
   * could adapt to it.
   */
  workRole: WorkRole;
  setWorkRole: (role: WorkRole) => void;
  /** True where the plain-language register is wanted over the standard's. */
  plainLanguage: boolean;
  /** Loads the worked steel-plant example over whatever is there. */
  loadExampleInventory: () => void;
}

export type WorkRole = 'site' | 'esg' | 'auditor';

const STORAGE_KEY = 'INVTY_GHG_INVENTORY_DATA_V2';

/**
 * A useState that survives a reload, and refuses a stored value it does not
 * recognise rather than letting it through.
 *
 * Storage can throw outright (a private window, a blocked origin, a full
 * quota), so every access is total: the setting falls back to its default and
 * the app keeps working.
 */
function usePersistentState<T extends string>(
  key: string,
  fallback: T,
  isValid: (value: string) => value is T,
): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const saved = localStorage.getItem(key);
      return saved && isValid(saved) ? saved : fallback;
    } catch {
      return fallback;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Nothing to store it in; the choice holds for this session only.
    }
  }, [key, value]);

  return [value, setValue];
}

// A worked example inventory: one integrated steel plant.
//
// A new workspace does NOT start with these. Landing a reporter in someone
// else's plant means their first screen is full of figures they did not enter
// and must now hunt down and delete. They are loaded only when asked for, from
// the first-run step or from Settings, so an example stays an example.
//
// None of them names a factor. Which published factor calculates a source is
// the catalogue map's job, and pinning one here let the two drift: the
// stationary boiler row was pinned to the road diesel blend while the map said
// 100% mineral diesel, so a demo inventory quietly reported the wrong one.

const EXAMPLE_SCOPE1_ENTRIES: ActivityEntry[] = [
  {
    id: 's1-row-1',
    facility: 'Plant 1 - Rolling Mill',
    scope: 'scope-1',
    category: 'stationary_combustion',
    fuelOrSource: 'Diesel / HSD — stationary (DG set, boiler)',
    amount: 45000,
    unit: 'L',
    emissionFactor: DEFAULT_FACTORS.find((f) => f.id === 'fuel.diesel.stationary') || DEFAULT_FACTORS[0],
    calculatedTco2e: 120.89,
    warning: 'This is 8× typical diesel use for a plant this size — please check the unit.',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 's1-row-2',
    facility: 'Plant 1 - Re-heating Furnace',
    scope: 'scope-1',
    category: 'stationary_combustion',
    fuelOrSource: 'Natural gas',
    amount: 18500,
    unit: 'm3',
    emissionFactor: DEFAULT_FACTORS.find((f) => f.id === 'fuel.natural_gas') || DEFAULT_FACTORS[1],
    calculatedTco2e: 37.52,
    updatedAt: new Date().toISOString(),
  },
  {
    id: 's1-row-3',
    facility: 'Billet Cutting Station',
    scope: 'scope-1',
    category: 'stationary_combustion',
    fuelOrSource: 'LPG — stationary',
    amount: 2400,
    unit: 'kg',
    emissionFactor: DEFAULT_FACTORS.find((f) => f.id === 'fuel.lpg.stationary') || DEFAULT_FACTORS[2],
    calculatedTco2e: 7.06,
    updatedAt: new Date().toISOString(),
  },
  {
    id: 's1-row-4',
    facility: 'Logistics Fleet',
    scope: 'scope-1',
    category: 'mobile_combustion',
    fuelOrSource: 'Diesel — owned/leased vehicles',
    amount: 9200,
    unit: 'L',
    emissionFactor: DEFAULT_FACTORS.find((f) => f.id === 'mobile.diesel') || DEFAULT_FACTORS[0],
    calculatedTco2e: 24.72,
    updatedAt: new Date().toISOString(),
  },
  {
    id: 's1-row-5',
    facility: 'Scrap Yard',
    scope: 'scope-1',
    category: 'mobile_combustion',
    fuelOrSource: 'Forklift / material handling — diesel',
    amount: 3100,
    unit: 'L',
    emissionFactor: DEFAULT_FACTORS.find((f) => f.id === 'mobile.forklift_diesel') || DEFAULT_FACTORS[0],
    calculatedTco2e: 8.33,
    updatedAt: new Date().toISOString(),
  },
  {
    id: 's1-row-6',
    facility: 'EAF Meltshop',
    scope: 'scope-1',
    category: 'process_emissions',
    fuelOrSource: 'Limestone / dolomite used as flux',
    amount: 320,
    unit: 't',
    emissionFactor: DEFAULT_FACTORS.find((f) => f.id === 'process.limestone_flux') || DEFAULT_FACTORS[5],
    calculatedTco2e: 140.8,
    updatedAt: new Date().toISOString(),
  },
  {
    id: 's1-row-7',
    facility: 'Central Control Instrumentation',
    scope: 'scope-1',
    category: 'fugitive_emissions',
    fuelOrSource: 'R-134a (HFC-134a)',
    amount: 25,
    unit: 'kg',
    emissionFactor: DEFAULT_FACTORS.find((f) => f.id === 'fugitive.refrigerant.r134a') || DEFAULT_FACTORS[7],
    calculatedTco2e: 35.75,
    updatedAt: new Date().toISOString(),
  },
];

// Baseline Scope 2 Entries (Purchased Electricity & Steam)
const EXAMPLE_SCOPE2_ENTRIES: ActivityEntry[] = [
  {
    id: 's2-row-1',
    facility: 'Main Plant — Jamshedpur',
    scope: 'scope-2',
    category: 'purchased_electricity',
    fuelOrSource: 'Grid electricity — location-based',
    amount: 576000,
    unit: 'kWh',
    emissionFactor: DEFAULT_FACTORS.find((f) => f.id === 'elec.grid.location') || DEFAULT_FACTORS[10],
    calculatedTco2e: 412.42,
    updatedAt: new Date().toISOString(),
  },
  {
    id: 's2-row-2',
    facility: 'Main Plant — Captive Substation',
    scope: 'scope-2',
    category: 'market_instruments',
    fuelOrSource: 'Electricity — green tariff',
    amount: 220000,
    unit: 'kWh',
    emissionFactor: DEFAULT_FACTORS.find((f) => f.id === 'elec.green_tariff') || DEFAULT_FACTORS[10],
    calculatedTco2e: 0.0,
    notes: 'Green Tariff power purchase with RECs retained',
    updatedAt: new Date().toISOString(),
  },
];

// Baseline Scope 3 Entries (Purchased Goods, Business Travel, Logistics)
const EXAMPLE_SCOPE3_ENTRIES: ActivityEntry[] = [
  {
    id: 's3-row-1',
    facility: 'Supply Chain — Inbound Sourcing',
    scope: 'scope-3',
    category: 'cat1_purchased_goods',
    fuelOrSource: 'Steel (crude, rebar, HR/CR coil)',
    amount: 450,
    unit: 't',
    emissionFactor: DEFAULT_FACTORS.find((f) => f.id === 'cat1.material.steel') || DEFAULT_FACTORS[12],
    calculatedTco2e: 810.0,
    updatedAt: new Date().toISOString(),
  },
  {
    id: 's3-row-2',
    facility: 'Inbound Raw Material Logistics',
    scope: 'scope-3',
    category: 'cat4_upstream_transport',
    fuelOrSource: 'Road freight — HGV by size/load',
    amount: 1250000,
    unit: 't.km',
    emissionFactor: DEFAULT_FACTORS.find((f) => f.id === 'cat4.road_hgv') || DEFAULT_FACTORS[14],
    calculatedTco2e: 143.75,
    updatedAt: new Date().toISOString(),
  },
  {
    id: 's3-row-3',
    facility: 'Corporate Headquarters',
    scope: 'scope-3',
    category: 'cat6_business_travel',
    fuelOrSource: 'Air — domestic, economy',
    amount: 142000,
    unit: 'km',
    emissionFactor: DEFAULT_FACTORS.find((f) => f.id === 'cat6.air_domestic_economy') || DEFAULT_FACTORS[16],
    calculatedTco2e: 20.59,
    updatedAt: new Date().toISOString(),
  },
];

const GHGContext = createContext<GHGContextType | undefined>(undefined);

export const GHGProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // authLoading is true only during the initial async session verification
  const hasStoredToken = Boolean(authService.getToken());
  const [authLoading, setAuthLoading] = useState<boolean>(hasStoredToken);
  // An account that still has to set its own password is not let in; it signs
  // in again and the sign-in page asks for the new password first.
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    const stored = authService.getStoredUser();
    return stored?.mustChangePassword ? null : stored;
  });
  // The organisation the inventory is for. Typing it into Settings used to be
  // lost on reload, which put a mobile-OTP account's "My Organization" back on
  // the report cover.
  const [companyName, setCompanyName] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(`${STORAGE_KEY}_COMPANY`);
      if (saved) return saved;
    } catch {
      // fall through to the account's own name
    }
    const stored = authService.getStoredUser();
    // Until first-run setup states it, there is no company. A placeholder that
    // reads like a real name ends up on exports and reports as if it were one.
    return stored?.companyName || '';
  });

  useEffect(() => {
    try {
      if (companyName) localStorage.setItem(`${STORAGE_KEY}_COMPANY`, companyName);
    } catch {
      // Held for this session only.
    }
  }, [companyName]);
  // One period for the whole inventory. Stored as a start month and a length
  // so the label, the factor vintage and the months a row may be dated in all
  // come from the same place and cannot disagree.
  const [period, setPeriod] = useState<ReportingPeriod>(() => {
    try {
      const saved = localStorage.getItem(`${STORAGE_KEY}_PERIOD`);
      const parsed = saved ? JSON.parse(saved) : null;
      return parsed && typeof parsed.start === 'string' && typeof parsed.months === 'number'
        ? parsed : DEFAULT_PERIOD;
    } catch {
      return DEFAULT_PERIOD;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(`${STORAGE_KEY}_PERIOD`, JSON.stringify(period));
    } catch {
      // A browser refusing storage must not stop the page working.
    }
  }, [period]);

  const reportingPeriod = useMemo(() => periodLabel(period), [period]);

  const [tdLoss, setTdLoss] = useState<{ rate?: number; source: string }>(() => {
    try {
      const saved = localStorage.getItem(`${STORAGE_KEY}_TD_LOSS`);
      const parsed = saved ? JSON.parse(saved) : null;
      return parsed && typeof parsed.source === 'string' ? parsed : { source: '' };
    } catch {
      return { source: '' };
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(`${STORAGE_KEY}_TD_LOSS`, JSON.stringify(tdLoss));
    } catch {
      // A browser refusing storage must not stop the page working.
    }
  }, [tdLoss]);

  const [fx, setFx] = useState<{ rate?: number; source: string }>(() => {
    try {
      const saved = localStorage.getItem(`${STORAGE_KEY}_FX`);
      const parsed = saved ? JSON.parse(saved) : null;
      return parsed && typeof parsed.source === 'string' ? parsed : { source: '' };
    } catch {
      return { source: '' };
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(`${STORAGE_KEY}_FX`, JSON.stringify(fx));
    } catch {
      // A browser refusing storage must not stop the page working.
    }
  }, [fx]);

  const [electricityWtt, setElectricityWtt] = useState<{ factor?: number; source: string }>(() => {
    try {
      const saved = localStorage.getItem(`${STORAGE_KEY}_ELEC_WTT`);
      const parsed = saved ? JSON.parse(saved) : null;
      return parsed && typeof parsed.source === 'string' ? parsed : { source: '' };
    } catch {
      return { source: '' };
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(`${STORAGE_KEY}_ELEC_WTT`, JSON.stringify(electricityWtt));
    } catch {
      // As above.
    }
  }, [electricityWtt]);
  /**
   * Settings that survive a reload.
   *
   * The consolidation boundary, the steel method, the organisation name and
   * the GWP set were held in plain React state while "Save Settings" toasted
   * success. Changing the boundary, confirming the save and reloading put it
   * silently back to Operational control — and the boundary is printed on the
   * report cover, in the workbook and in the calculation record's CSV header.
   */
  const [boundaryApproach, setBoundaryApproach] = usePersistentState<ConsolidationBoundary>(
    `${STORAGE_KEY}_BOUNDARY`, 'Operational control',
    (v): v is ConsolidationBoundary =>
      v === 'Operational control' || v === 'Financial control' || v === 'Equity share');

  // A workspace that has been through first-run setup. Anyone with saved rows
  // from before this step existed is already past it and is not asked again.
  const [workspaceReady, setWorkspaceReady] = useState<boolean>(() => {
    try {
      if (localStorage.getItem(`${STORAGE_KEY}_SETUP`) === 'done') return true;
      return !!localStorage.getItem(`${STORAGE_KEY}_S1`)
        || !!localStorage.getItem(`${STORAGE_KEY}_S2`)
        || !!localStorage.getItem(`${STORAGE_KEY}_S3`);
    } catch {
      // Storage refused: do not trap the visitor behind a step that cannot be
      // recorded as finished.
      return true;
    }
  });
  const [workRole, setWorkRole] = usePersistentState<WorkRole>(
    `${STORAGE_KEY}_ROLE`, 'esg',
    (v): v is WorkRole => v === 'site' || v === 'esg' || v === 'auditor');
  const plainLanguage = workRole === 'site';

  const [steelMethod, setSteelMethod] = usePersistentState<IntegratedSteelMethod>(
    `${STORAGE_KEY}_STEEL_METHOD`, 'fuel_based',
    (v): v is IntegratedSteelMethod => v === 'fuel_based' || v === 'carbon_balance');

  const [annualTurnoverCr, setAnnualTurnoverCr] = useState<number | undefined>(() => {
    try {
      const saved = localStorage.getItem(`${STORAGE_KEY}_TURNOVER`);
      const parsed = saved ? Number(saved) : NaN;
      return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
    } catch {
      return undefined;
    }
  });

  useEffect(() => {
    try {
      if (annualTurnoverCr && annualTurnoverCr > 0) {
        localStorage.setItem(`${STORAGE_KEY}_TURNOVER`, String(annualTurnoverCr));
      } else {
        localStorage.removeItem(`${STORAGE_KEY}_TURNOVER`);
      }
    } catch {
      // A browser refusing storage must not stop the page working.
    }
  }, [annualTurnoverCr]);

  useEffect(() => {
    if (!authService.getToken()) {
      // No token: definitely not logged in, nothing to verify
      setAuthLoading(false);
      return;
    }
    authService.verifySession().then((user) => {
      if (user?.mustChangePassword) {
        authService.clearSession();
        setCurrentUser(null);
      } else if (user) {
        setCurrentUser(user);
        // The inventory's own company name wins, as on first render: a team
        // shares one inventory, and each member's sign-up profile would
        // otherwise rename it (and autosave would push that to the company).
        let saved: string | null = null;
        try { saved = localStorage.getItem(`${STORAGE_KEY}_COMPANY`); } catch { /* storage blocked */ }
        if (user.companyName && !saved) {
          setCompanyName(user.companyName);
        }
      } else {
        // Token was stale — clear user so login page is shown
        setCurrentUser(null);
      }
    }).finally(() => {
      setAuthLoading(false);
    });
  }, []);

/**
 * Bring a saved row's unit back into the set the catalogue offers.
 *
 * A source's units can change when the factor behind it is understood better.
 * Bus, rail, ferry and air travel moved from kilometres to passenger-
 * kilometres, because that is what the published factor is per and what a
 * traveller is actually entering. A row saved before that keeps "km", which is
 * no longer on its dropdown, and the engine then refuses it - correctly, since
 * a vehicle-kilometre and a passenger-kilometre are different quantities.
 *
 * The quantity does not change, only what it is called, so the row is moved to
 * the source's current default and calculates again.
 */
function reconcileUnits(entries: ActivityEntry[]): ActivityEntry[] {
  return entries.map((entry) => {
    const source = CATALOGUE_SOURCES.find(
      (item) => item.activity_key === entry.emissionFactor?.id);
    if (!source || !entry.unit) return entry;
    const allowed = source.allowed_units.split('|');
    if (allowed.includes(entry.unit)) return entry;
    return { ...entry, unit: source.default_unit };
  });
}

  const [scope1Entries, setScope1Entries] = useState<ActivityEntry[]>(() => {
    try {
      const saved = localStorage.getItem(`${STORAGE_KEY}_S1`);
      return saved ? reconcileUnits(JSON.parse(saved)) : [];
    } catch {
      return [];
    }
  });

  const [scope2Entries, setScope2Entries] = useState<ActivityEntry[]>(() => {
    try {
      const saved = localStorage.getItem(`${STORAGE_KEY}_S2`);
      return saved ? reconcileUnits(JSON.parse(saved)) : [];
    } catch {
      return [];
    }
  });

  const [scope3Entries, setScope3Entries] = useState<ActivityEntry[]>(() => {
    try {
      const saved = localStorage.getItem(`${STORAGE_KEY}_S3`);
      return saved ? reconcileUnits(JSON.parse(saved)) : [];
    } catch {
      return [];
    }
  });

  // The IPCC methods. Only the INPUTS live here: the answers are recalculated
  // by the engine on every change, including a change of GWP basis, so a figure
  // stated under AR5 can never survive into an AR6 report.
  const [methodEntries, setMethodEntries] = useState<MethodEntry[]>(() => {
    try {
      const saved = localStorage.getItem(`${STORAGE_KEY}_METHODS`);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Which published factor calculates each source a user may pick. Until it
  // arrives, rows keep whatever key they were saved with, and nothing is
  // invented for the ones that have none.
  const { map: catalogueMap, loading: catalogueLoading } = useCatalogueMapState();

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const addToast = useCallback((type: ToastMessage['type'], message: string, duration = 4000) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
    setToasts((prev) => [...prev, { id, type, message, duration }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, duration);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  /**
   * Autosave. A failure here used to go to the console and nowhere else, so a
   * reporter whose storage was full or blocked kept typing into an inventory
   * that had stopped being saved and would be gone on reload. It is said once,
   * plainly, and not repeated on every keystroke after that.
   */
  const autosaveFailed = useRef(false);
  useEffect(() => {
    try {
      localStorage.setItem(`${STORAGE_KEY}_S1`, JSON.stringify(scope1Entries));
      localStorage.setItem(`${STORAGE_KEY}_S2`, JSON.stringify(scope2Entries));
      localStorage.setItem(`${STORAGE_KEY}_S3`, JSON.stringify(scope3Entries));
      localStorage.setItem(`${STORAGE_KEY}_METHODS`, JSON.stringify(methodEntries));
      autosaveFailed.current = false;
    } catch {
      if (!autosaveFailed.current) {
        autosaveFailed.current = true;
        addToast('error',
          'This browser is not saving your inventory — its storage is full or blocked. '
          + 'Export a backup from Settings before you close this tab.');
      }
    }
  }, [scope1Entries, scope2Entries, scope3Entries, methodEntries, addToast]);

  // Scenario Simulator State
  const [scenario, setScenario] = useState<WhatIfScenario>({
    renewableElectricityPercent: 25,
    dieselReductionPercent: 15,
    switchFleetToElectric: false,
  });


  // Bug Guard #6: Compute summary via useMemo from active entries (never store derived total in useState)
  // Every figure in the app comes from ghg_core. The browser holds the records
  // and displays the result; it does not compute emissions itself, so there is
  // no second method that could disagree with the report.
  // Which IPCC basis every figure is calculated under. This was read from
  // storage on start-up but never written back, so switching AR5/AR6 changed
  // the whole inventory and was silently undone by the next reload.
  const [gwpSet, setGwpSet] = usePersistentState<GwpSetName>(
    `${STORAGE_KEY}_GWP_SET`,
    (() => {
      try {
        const stored = JSON.parse(localStorage.getItem('INVTY_GHG_REPORT_META_V1') || '{}');
        return stored.gwpSet === 'AR6' ? 'AR6' : 'AR5';
      } catch {
        return 'AR5';
      }
    })() as GwpSetName,
    (v): v is GwpSetName => v === 'AR5' || v === 'AR6');

  /**
   * Attach the published factor a row's source maps to.
   *
   * A row stores which SOURCE it is (its catalogue key, on the emission
   * factor) and which UNIT it was entered in. Which published factor that
   * resolves to is not the user's business to look up, and until this existed
   * they had to: every row said "no published factor chosen" and the whole
   * inventory came to 0.00.
   *
   * A row the user has already pointed at a specific factor keeps it. A source
   * with no published factor gets nothing, and stays uncalculated.
   */
  const resolved = useCallback((entries: ActivityEntry[]): ActivityEntry[] => {
    if (catalogueMap.size === 0) return entries;
    return entries.map((entry) => {
      // A factor the user picked themselves stands, whatever the map says.
      if (entry.engineActivityKey && entry.factorChosenByUser) return entry;

      // A row saved before a mapping was corrected keeps the old factor
      // otherwise, and goes on quietly reporting the wrong number: the
      // stationary boiler row was once attached to the road diesel blend, and
      // a green tariff to the grid average — which in the market-based column
      // is the error the Scope 2 Guidance exists to prevent.
      const published = catalogueMap.get(entry.emissionFactor?.id ?? '') ?? [];
      const stillPublished = published.some(
        (row) => row.activity_key === entry.engineActivityKey);
      if (entry.engineActivityKey && stillPublished) return entry;

      const mapping = mappingFor(catalogueMap, entry.emissionFactor?.id, entry.unit);
      if (!mapping) {
        // Nothing published covers this source. Any factor still on the row
        // came from somewhere that no longer stands behind it, so it goes, and
        // the row asks for a published factor or the company's own.
        return entry.engineActivityKey
          ? { ...entry, engineActivityKey: undefined, engineRegion: undefined }
          : entry;
      }

      return {
        ...entry,
        engineActivityKey: mapping.activity_key,
        engineRegion: mapping.region,
      };
    });
  }, [catalogueMap]);

  const scope1Resolved = useMemo(() => resolved(scope1Entries), [resolved, scope1Entries]);
  const scope2Resolved = useMemo(() => resolved(scope2Entries), [resolved, scope2Entries]);
  const scope3Resolved = useMemo(() => resolved(scope3Entries), [resolved, scope3Entries]);

  const allEntries = useMemo(
    () => [...scope1Resolved, ...scope2Resolved, ...scope3Resolved],
    [scope1Resolved, scope2Resolved, scope3Resolved],
  );

  const reportingYear = useMemo(() => reportingYearOf(period), [period]);

  const engine = useEngineInventory(allEntries, gwpSet, reportingYear, tdLoss, electricityWtt, fx);
  const methods = useMethodResults(methodEntries, gwpSet);

  const addMethodEntry = useCallback((method: MethodKey, label?: string): string => {
    const id = `method-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setMethodEntries((prev) => [...prev, {
      id,
      method,
      label: label || '',
      facility: '',
      input: emptyInput(method, reportingYear),
      // A new entry starts out of the totals: half-filled inputs would either
      // be refused or, worse, quietly understate the source.
      included: false,
    }]);
    return id;
  }, [reportingYear]);

  const updateMethodEntry = useCallback((id: string, updates: Partial<MethodEntry>) => {
    setMethodEntries((prev) => prev.map((entry) => (
      entry.id === id ? { ...entry, ...updates } : entry)));
  }, []);

  const deleteMethodEntry = useCallback((id: string) => {
    setMethodEntries((prev) => prev.filter((entry) => entry.id !== id));
  }, []);

  /** Engine result per record, in tonnes, with the reason when there is none. */
  // Category 3 is derived by the engine from what is already recorded, so the
  // page reports it rather than asking for it twice.
  const category3 = useMemo(() => ({
    tco2e: Number(engine.result?.totals.scope3_by_category?.['3.3'] ?? 0) / 1000,
    derived: engine.result?.derived ?? [],
    notDerived: engine.result?.not_derived ?? [],
  }), [engine.result]);

  const engineByRecord = useMemo(() => {
    const map = new Map<string, {
      tco2e: number; warning?: string;
      factorValue?: number; factorSource?: string; factorUnit?: string; factorYear?: number;
    }>();
    engine.result?.lines.forEach((line) => {
      map.set(line.record_id, {
        tco2e: Number(line.emissions_kgco2e) / 1000,
        warning: line.status === 'calculated' ? undefined : line.message,
        // The factor that MULTIPLIES OUT to this line's emissions, across every
        // gas. factor_value is the factor for whichever gas resolved first, and
        // a fuel emits three - a column headed "Factor" beside a total it
        // cannot reproduce is how a verifier loses confidence in a report.
        factorValue: line.effective_factor != null ? Number(line.effective_factor)
          : line.factor_value != null ? Number(line.factor_value) : undefined,
        factorSource: line.factor_source ?? undefined,
        factorUnit: line.factor_unit ?? undefined,
        factorYear: line.factor_reference_year ?? undefined,
      });
    });
    engine.unmapped.forEach((entry) => map.set(entry.id, {
      tco2e: 0,
      warning: 'No published factor chosen, so this row is not calculated and is excluded from every total.',
    }));
    return map;
  }, [engine.result, engine.unmapped]);

  const withEngineValues = useCallback(
    (entries: ActivityEntry[]): ActivityEntry[] => entries.map((entry) => {
      const line = engineByRecord.get(entry.id);
      // A Scope 2 row is calculated twice, so it carries both figures.
      const market = engineByRecord.get(marketRecordId(entry.id));
      if (!line) return entry;
      return {
        ...entry,
        calculatedTco2e: line.tco2e,
        marketTco2e: market?.tco2e,
        warning: line.warning,
        engineFactorValue: line.factorValue,
        engineFactorSource: line.factorSource,
        engineFactorUnit: line.factorUnit,
        engineFactorYear: line.factorYear,
      };
    }),
    [engineByRecord],
  );

  const scope1Calculated = useMemo(() => withEngineValues(scope1Resolved), [withEngineValues, scope1Resolved]);
  const scope2Calculated = useMemo(() => withEngineValues(scope2Resolved), [withEngineValues, scope2Resolved]);
  const scope3Calculated = useMemo(() => withEngineValues(scope3Resolved), [withEngineValues, scope3Resolved]);

  // The totals ARE the engine's totals, in tonnes. Nothing is re-added here:
  // summing the rows again in the browser is how two figures for one inventory
  // start to drift apart.
  const summary = useMemo<ScopeSummary>(() => {
    const totals = engine.result?.totals;
    const tonnes = (kg?: string) => (kg ? Number(kg) / 1000 : 0);
    const scope3Categories = new Set(
      scope3Resolved.filter((entry) => entry.engineActivityKey).map((entry) => entry.category));

    // The methods are Scope 1 sources, so their CO2e joins Scope 1 and the
    // grand total. They are calculated by the same engine under the same GWP
    // set, just through equations instead of a factor per unit.
    const methodTonnes = methods.totalCo2eKg / 1000;

    return {
      scope1: tonnes(totals?.scope1) + methodTonnes,
      scope2Location: tonnes(totals?.scope2_location),
      scope2Market: tonnes(totals?.scope2_market),
      scope3: tonnes(totals?.scope3),
      biogenicMemo: tonnes(totals?.memo?.biogenic_co2),
      totalEmissions: tonnes(totals?.total_all) + methodTonnes,
      dataQualityGrade: calculateDataQualityGrade(
        [...scope1Calculated, ...scope2Calculated, ...scope3Calculated]),
      coverage: {
        scopesCompleted: [tonnes(totals?.scope1) + methodTonnes,
          Number(totals?.scope2_headline), Number(totals?.scope3)]
          .filter((value) => value > 0).length,
        totalScopes: 3,
        scope3CategoriesIncluded: scope3Categories.size,
        totalScope3Categories: 15,
      },
    };
  }, [engine.result, methods.totalCo2eKg, scope1Calculated, scope2Calculated,
      scope3Calculated, scope3Resolved]);

  const engineStatus = useMemo(() => {
    const unmappedCount = engine.unmapped.length;
    const excludedCount = engine.result?.excluded.length ?? 0;
    // The engine runs Python in the browser and fetches it on first visit,
    // which takes seconds. Until the catalogue answers, no row can name a
    // factor yet — that is the engine starting, not a row without a factor,
    // and saying the latter made a normal first load read as a failure.
    if (catalogueLoading) return { state: 'starting' as const, unmappedCount, excludedCount };
    if (engine.loading) {
      return {
        state: 'calculating' as const,
        // A returning visitor's last figures, for exactly these inputs and this
        // engine build, are on screen while the engine confirms them.
        message: engine.result
          ? 'Showing your last calculation for these exact figures while the engine confirms it.'
          : undefined,
        unmappedCount, excludedCount,
      };
    }
    if (engine.error) {
      return { state: 'unavailable' as const, message: engine.error, unmappedCount, excludedCount };
    }
    if (!engine.result) {
      return {
        state: 'nothing_mapped' as const,
        message: 'No row names a published factor yet, so nothing can be calculated.',
        unmappedCount, excludedCount,
      };
    }
    return {
      state: 'calculated' as const,
      runId: engine.result.run_id,
      engineVersion: engine.result.engine_version,
      unmappedCount, excludedCount,
    };
  }, [engine, catalogueLoading]);

  // What-if modelling, derived from the rows that are actually in the inventory
  // rather than fetched. There is no second opinion to drift from, and nothing
  // is shown before the real answer arrives.
  const scenarioResult = useMemo(
    () => simulateScenario(
      // The engine's values for each row, not the stored ones: a row's saved
      // figure can predate the factor it is now calculated against.
      scope1Calculated,
      summary.scope1,
      summary.scope2Location,
      summary.scope3,
      scenario
    ),
    [scope1Calculated, summary.scope1, summary.scope2Location, summary.scope3, scenario]
  );

  // Mutation handlers with Bug Guard #14 (immutable reference returns)
  const updateRow = useCallback(
    (scope: 'scope-1' | 'scope-2' | 'scope-3', id: string, updates: Partial<ActivityEntry>) => {
      const updater = (prev: ActivityEntry[]) =>
        prev.map((row) => {
          if (row.id !== id) return row;
          // No arithmetic here: the engine recalculates the row and its value
          // arrives through engineByRecord on the next render.
          return { ...row, ...updates, updatedAt: new Date().toISOString() };
        });

      if (scope === 'scope-1') setScope1Entries(updater);
      else if (scope === 'scope-2') setScope2Entries(updater);
      else setScope3Entries(updater);
    },
    []
  );

  const addRow = useCallback(
    (scope: 'scope-1' | 'scope-2' | 'scope-3', category: string) => {
      // A new row starts on a source that belongs to ITS scope and category, and
      // prefers one the engine can actually calculate.
      const available = factorsFor(scope, category);
      const factor = available.find((candidate) => unitChoicesFor(candidate.id).length > 0)
        || available[0]
        || DEFAULT_FACTORS[0];

      const unit = startingUnit(factor.id, factor.unit);
      const defaultAmount = unit.toLowerCase() === 'kwh' ? 10000 : 100;

      const newRow: ActivityEntry = {
        id: `${scope}-row-${Date.now()}`,
        facility: 'Main Plant Facility',
        scope,
        category,
        fuelOrSource: factor.fuelOrActivity,
        amount: defaultAmount,
        unit,
        emissionFactor: factor,
        calculatedTco2e: 0,
        warning: 'Choose a published factor for this row so it can be calculated.',
        // Who to ask about this figure. The field existed and the calculation
        // record printed it, but nothing ever filled it, so the column was
        // always blank — and "who entered this?" is a verifier's first
        // question. It is editable on the row.
        dataOwner: currentUser?.name || undefined,
        updatedAt: new Date().toISOString(),
      };

      if (scope === 'scope-1') setScope1Entries((prev) => [...prev, newRow]);
      else if (scope === 'scope-2') setScope2Entries((prev) => [...prev, newRow]);
      else setScope3Entries((prev) => [...prev, newRow]);

      addToast('info', `Added new row in ${category.replace(/_/g, ' ')}`);
    },
    [addToast, currentUser]
  );

  const deleteRow = useCallback(
    (scope: 'scope-1' | 'scope-2' | 'scope-3', id: string) => {
      if (scope === 'scope-1') setScope1Entries((prev) => prev.filter((r) => r.id !== id));
      else if (scope === 'scope-2') setScope2Entries((prev) => prev.filter((r) => r.id !== id));
      else setScope3Entries((prev) => prev.filter((r) => r.id !== id));
      addToast('warning', 'Row deleted');
    },
    [addToast]
  );

  const duplicateRow = useCallback(
    (scope: 'scope-1' | 'scope-2' | 'scope-3', id: string) => {
      const findAndDup = (prev: ActivityEntry[]) => {
        const item = prev.find((r) => r.id === id);
        if (!item) return prev;
        const duplicated: ActivityEntry = {
          ...item,
          id: `${scope}-dup-${Date.now()}`,
          facility: `${item.facility} (Copy)`,
          updatedAt: new Date().toISOString(),
        };
        return [...prev, duplicated];
      };

      if (scope === 'scope-1') setScope1Entries(findAndDup);
      else if (scope === 'scope-2') setScope2Entries(findAndDup);
      else setScope3Entries(findAndDup);

      addToast('success', 'Entry duplicated');
    },
    [addToast]
  );

  const addBatchEntries = useCallback(
    (scope: 'scope-1' | 'scope-2' | 'scope-3', entries: Partial<ActivityEntry>[], options?: { quiet?: boolean }): string[] => {
      const batch = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const mapped = entries.map((e, idx) => {
        const factor = e.emissionFactor || DEFAULT_FACTORS[0];
        const amount = e.amount || 0;

        return {
          id: `${scope}-import-${batch}-${idx}`,
          facility: e.facility || 'Main Plant Facility',
          scope,
          category: e.category || (scope === 'scope-1' ? 'stationary_combustion' : 'purchased_electricity'),
          fuelOrSource: e.fuelOrSource || factor.fuelOrActivity,
          amount,
          unit: e.unit || factor.unit,
          emissionFactor: factor,
          calculatedTco2e: 0,
          warning: 'Choose a published factor for this row so it can be calculated.',
          // Kept from a spreadsheet import: the month the reading belongs to
          // and where in the file it came from.
          ...(e.periodMonth ? { periodMonth: e.periodMonth } : {}),
          ...(e.notes ? { notes: e.notes } : {}),
          dataOwner: e.dataOwner ?? currentUser?.name ?? undefined,
          updatedAt: new Date().toISOString(),
        } as ActivityEntry;
      });

      if (scope === 'scope-1') setScope1Entries((prev) => [...prev, ...mapped]);
      else if (scope === 'scope-2') setScope2Entries((prev) => [...prev, ...mapped]);
      else setScope3Entries((prev) => [...prev, ...mapped]);

      if (!options?.quiet) addToast('success', `Imported ${mapped.length} rows successfully`);
      return mapped.map((row) => row.id);
    },
    [addToast, currentUser]
  );

  const removeEntries = useCallback((ids: string[]) => {
    const gone = new Set(ids);
    const keep = (prev: ActivityEntry[]) => prev.filter((row) => !gone.has(row.id));
    setScope1Entries(keep);
    setScope2Entries(keep);
    setScope3Entries(keep);
  }, []);

  const updateScenario = useCallback((updates: Partial<WhatIfScenario>) => {
    setScenario((prev) => ({ ...prev, ...updates }));
  }, []);

  const recalculateAll = useCallback(() => {
    // The engine is the only calculator. Touching updatedAt re-sends the records.
    const touch = (list: ActivityEntry[]) =>
      list.map((row) => ({ ...row, updatedAt: new Date().toISOString() }));
    setScope1Entries(touch);
    setScope2Entries(touch);
    setScope3Entries(touch);
    addToast('info', 'Recalculating with the engine…');
  }, [addToast]);

  const loadExampleInventory = useCallback(() => {
    setScope1Entries(EXAMPLE_SCOPE1_ENTRIES);
    setScope2Entries(EXAMPLE_SCOPE2_ENTRIES);
    setScope3Entries(EXAMPLE_SCOPE3_ENTRIES);
    addToast('info', 'Loaded the worked example: one integrated steel plant. Edit or delete any row.');
  }, [addToast]);

  /** Empties the inventory. The example is loaded explicitly, never by a reset. */
  const resetToDefaults = useCallback(() => {
    setScope1Entries([]);
    setScope2Entries([]);
    setScope3Entries([]);
    localStorage.removeItem(`${STORAGE_KEY}_S1`);
    localStorage.removeItem(`${STORAGE_KEY}_S2`);
    localStorage.removeItem(`${STORAGE_KEY}_S3`);
    addToast('warning', 'Cleared every activity row from this inventory');
  }, [addToast]);

  const completeSetup = useCallback(
    (setup: {
      companyName: string;
      period: ReportingPeriod;
      boundaryApproach: ConsolidationBoundary;
      withExample: boolean;
      workRole: WorkRole;
    }) => {
      setCompanyName(setup.companyName);
      setPeriod(setup.period);
      setBoundaryApproach(setup.boundaryApproach);
      setWorkRole(setup.workRole);
      if (setup.withExample) loadExampleInventory();
      try {
        localStorage.setItem(`${STORAGE_KEY}_SETUP`, 'done');
      } catch {
        // Nothing to record it in; the workspace still opens for this session.
      }
      setWorkspaceReady(true);
    },
    [loadExampleInventory, setWorkRole]
  );

  const saveToStorage = useCallback(() => {
    try {
      localStorage.setItem(`${STORAGE_KEY}_S1`, JSON.stringify(scope1Entries));
      localStorage.setItem(`${STORAGE_KEY}_S2`, JSON.stringify(scope2Entries));
      localStorage.setItem(`${STORAGE_KEY}_S3`, JSON.stringify(scope3Entries));
      addToast('success', 'Draft inventory saved successfully to local storage');
    } catch {
      addToast('error', 'Failed to save inventory');
    }
  }, [scope1Entries, scope2Entries, scope3Entries, addToast]);

  const logout = useCallback(async () => {
    await authService.logout();
    setCurrentUser(null);
    addToast('info', 'Logged out successfully');
  }, [addToast]);

  // A 401 from any API call means the server no longer recognises this session.
  // Send the user back to sign-in rather than leaving them on a page that cannot save.
  useEffect(() => {
    const onExpired = () => {
      authService.clearSession();
      setCurrentUser(null);
      addToast('error', 'Your session has expired. Please sign in again.');
    };
    window.addEventListener('invty:session-expired', onExpired);
    return () => window.removeEventListener('invty:session-expired', onExpired);
  }, [addToast]);

  return (
    <GHGContext.Provider
      value={{
        companyName,
        reportingPeriod,
        period,
        setPeriod,
        tdLoss,
        setTdLoss,
        fx,
        setFx,
        electricityWtt,
        setElectricityWtt,
        category3,
        boundaryApproach,
        annualTurnoverCr,
        setAnnualTurnoverCr,
        steelMethod,
        setCompanyName,
        setBoundaryApproach,
        setSteelMethod,
        currentUser,
        setCurrentUser,
        authLoading,
        logout,
        scope1Entries: scope1Calculated,
        scope2Entries: scope2Calculated,
        scope3Entries: scope3Calculated,
        methodEntries,
        methodResults: methods.byEntry,
        methodErrors: methods.errors,
        methodsLoading: methods.loading,
        addMethodEntry,
        updateMethodEntry,
        deleteMethodEntry,
        summary,
        gwpSet,
        setGwpSet,
        engine,
        engineStatus,
        scenario,
        scenarioResult,
        toasts,
        addToast,
        dismissToast,
        updateRow,
        addRow,
        deleteRow,
        duplicateRow,
        addBatchEntries,
        removeEntries,
        updateScenario,
        recalculateAll,
        resetToDefaults,
        workspaceReady,
        workRole,
        setWorkRole,
        plainLanguage,
        completeSetup,
        loadExampleInventory,
        saveToStorage,
      }}
    >
      {children}
    </GHGContext.Provider>
  );
};

export const useGHG = () => {
  const context = useContext(GHGContext);
  if (!context) {
    throw new Error('useGHG must be used within a GHGProvider');
  }
  return context;
};
