import { describe, expect, it } from 'vitest';
import { resolveSection, toSection, SECTIONS } from './sections';
import { isDirty } from './SettingsKit';

describe('Settings section links', () => {
  it('opens Plan & usage from the #plan link the upgrade dialog uses', () => {
    expect(resolveSection('?page=settings', '#plan')).toBe('plan');
  });

  it('prefers ?section= over the hash', () => {
    expect(resolveSection('?page=settings&section=team', '#plan')).toBe('team');
  });

  it('falls back to Organisation for an unknown or empty link', () => {
    expect(resolveSection('', '')).toBe('organisation');
    expect(resolveSection('?section=nope', '#also-nope')).toBe('organisation');
  });

  it('accepts common aliases and any case', () => {
    expect(toSection('Billing')).toBe('plan');
    expect(toSection('#ACCOUNT')).toBe('account');
    expect(toSection('organization')).toBe('organisation');
  });

  it('keeps the danger zone last and on its own', () => {
    expect(SECTIONS[SECTIONS.length - 1]).toMatchObject({ id: 'danger', group: 'danger' });
    expect(SECTIONS.filter((s) => s.group === 'danger')).toHaveLength(1);
  });
});

describe('isDirty', () => {
  it('is false for equal values and true for any change, added or removed key', () => {
    expect(isDirty({ a: '1', b: '' }, { a: '1', b: '' })).toBe(false);
    expect(isDirty({ a: '1', b: 'x' }, { a: '1', b: '' })).toBe(true);
    expect(isDirty({ a: '1' } as Record<string, string>, { a: '1', b: '' })).toBe(true);
  });
});
