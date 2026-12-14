import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PremiumGate } from './PremiumGate';
import { PlanContext, PlanState } from '../context/PlanContext';
import type { Feature } from '../services/orgService';

function plan(features: Feature[], extra: Partial<PlanState> = {}): PlanState {
  return {
    plan: features.length ? 'pilot' : 'free', premium: features.length > 0, daysLeft: null, endsAt: null, features,
    ai: null, lastEnded: null, role: 'admin', org: null, browserOnly: false,
    can: (f) => features.includes(f), refresh: async () => undefined, askUpgrade: () => undefined, ...extra,
  };
}

const page = <table><tbody><tr><td>Existing Scope 3 row: steel 450 t</td></tr></tbody></table>;

function render(state: PlanState, mode: 'read-only' | 'locked') {
  return renderToStaticMarkup(
    <PlanContext.Provider value={state}><PremiumGate feature="scope3" mode={mode}>{page}</PremiumGate></PlanContext.Provider>,
  );
}

describe('PremiumGate', () => {
  it('shows the page untouched on Premium', () => {
    const html = render(plan(['scope3']), 'read-only');
    expect(html).toContain('Existing Scope 3 row');
    expect(html).not.toContain('premium-lock');
    expect(html).not.toContain('<fieldset');
  });

  it('on Free shows existing rows read-only, under a lock card', () => {
    const html = render(plan([], { lastEnded: { plan: 'pilot', endedAt: '2027-02-01T00:00:00Z' } }), 'read-only');
    expect(html).toContain('premium-lock');
    expect(html).toContain('Existing Scope 3 row');
    expect(html).toMatch(/<fieldset[^>]*disabled/);
    expect(html).toContain('still count in your totals');
    expect(html).toContain('Your pilot has ended.');
  });

  it('locked mode shows only the lock card', () => {
    const html = render(plan([]), 'locked');
    expect(html).toContain('premium-lock');
    expect(html).not.toContain('Existing Scope 3 row');
  });
});
