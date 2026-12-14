/**
 * What the signed-in company's plan allows. Rules: docs/product/plans-and-onboarding.md.
 *
 * Server accounts ask the server (GET /org); the server also enforces it.
 * The browser trial has no server, so its 7-day trial is timed in this browser.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { authService } from '../services/authService';
import { Feature, OrgProfile, OrgRole, orgService, PlanSummary, SubPlan } from '../services/orgService';
import { browserPlan, FEATURE_LABELS, setPlanCheck } from '../services/planStore';
import { UpgradeDialog } from '../components/UpgradeDialog';

export interface PlanState {
  /** 'unknown' while loading, or when the server could not be asked. Nothing is locked then. */
  plan: SubPlan | 'unknown';
  premium: boolean;
  daysLeft: number | null;
  endsAt: string | null;
  features: Feature[];
  ai: PlanSummary['ai'] | null;
  lastEnded: PlanSummary['lastEnded'];
  role: OrgRole;
  org: OrgProfile | null;
  /** true for the browser trial (no server). */
  browserOnly: boolean;
  can: (feature: Feature) => boolean;
  refresh: () => Promise<void>;
  /** Opens the Premium explanation for a feature. */
  askUpgrade: (feature?: Feature) => void;
}

/** Exported for tests, which supply a plan directly. */
export const PlanContext = createContext<PlanState | undefined>(undefined);

interface Snapshot {
  plan: SubPlan | 'unknown'; daysLeft: number | null; endsAt: string | null; features: Feature[];
  ai: PlanSummary['ai'] | null; lastEnded: PlanSummary['lastEnded']; role: OrgRole; org: OrgProfile | null;
}

const UNKNOWN: Snapshot = { plan: 'unknown', daysLeft: null, endsAt: null, features: [], ai: null, lastEnded: null, role: 'admin', org: null };

export const PlanProvider: React.FC<{ userId: string | null; children: React.ReactNode }> = ({ userId, children }) => {
  const browserOnly = authService.isTrialSession();
  const [snap, setSnap] = useState<Snapshot>(UNKNOWN);
  const [upgradeFor, setUpgradeFor] = useState<Feature | null | undefined>(undefined);

  const refresh = useCallback(async () => {
    if (!userId) { setSnap(UNKNOWN); return; }
    if (authService.isTrialSession()) {
      const p = browserPlan();
      setSnap({ plan: p.plan, daysLeft: p.daysLeft, endsAt: p.endsAt, features: p.features, ai: null,
        lastEnded: p.plan === 'free' ? { plan: 'trial', endedAt: p.endsAt } : null, role: 'admin', org: null });
      return;
    }
    try {
      const res = await orgService.get();
      setSnap({ plan: res.plan.plan, daysLeft: res.plan.daysLeft, endsAt: res.plan.endsAt, features: res.plan.features,
        ai: res.plan.ai, lastEnded: res.plan.lastEnded, role: res.role, org: res.org });
    } catch {
      // Not reachable: lock nothing here. The server still refuses what the plan does not include.
      setSnap(UNKNOWN);
    }
  }, [userId]);

  useEffect(() => { void refresh(); }, [refresh]);

  // A plan can end while the tab is open.
  useEffect(() => {
    if (!userId) return undefined;
    const timer = window.setInterval(() => { void refresh(); }, 15 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [userId, refresh]);

  const can = useCallback((feature: Feature) => snap.plan === 'unknown' || snap.features.includes(feature), [snap]);

  useEffect(() => { setPlanCheck(can); }, [can]);

  const askUpgrade = useCallback((feature?: Feature) => setUpgradeFor(feature ?? null), []);

  useEffect(() => {
    const onRequired = (e: Event) => askUpgrade((e as CustomEvent<{ feature?: Feature }>).detail?.feature);
    window.addEventListener('invty:premium-required', onRequired);
    return () => window.removeEventListener('invty:premium-required', onRequired);
  }, [askUpgrade]);

  const value = useMemo<PlanState>(() => ({
    ...snap,
    premium: snap.plan !== 'free' && snap.plan !== 'unknown',
    browserOnly,
    can,
    refresh,
    askUpgrade,
  }), [snap, browserOnly, can, refresh, askUpgrade]);

  return (
    <PlanContext.Provider value={value}>
      {children}
      <UpgradeDialog
        isOpen={upgradeFor !== undefined}
        featureLabel={upgradeFor ? FEATURE_LABELS[upgradeFor] : null}
        onClose={() => setUpgradeFor(undefined)}
      />
    </PlanContext.Provider>
  );
};

const FALLBACK: PlanState = {
  ...UNKNOWN, premium: false, browserOnly: false, can: () => true, refresh: async () => undefined, askUpgrade: () => undefined,
};

/** Outside a provider (tests, previews) nothing is locked. */
export function usePlan(): PlanState {
  return useContext(PlanContext) ?? FALLBACK;
}
