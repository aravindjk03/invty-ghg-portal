/** The Settings sections, in menu order, and how a link picks one. */
import type { LucideIcon } from 'lucide-react';
import { Building2, SlidersHorizontal, Users, Gauge, Database, UserCircle2, AlertTriangle } from 'lucide-react';

export type SectionId = 'organisation' | 'reporting' | 'team' | 'plan' | 'data' | 'account' | 'danger';

export interface SectionDef {
  id: SectionId;
  label: string;
  icon: LucideIcon;
  /** Shown in the menu group under the main list. */
  group: 'main' | 'danger';
}

export const SECTIONS: SectionDef[] = [
  { id: 'organisation', label: 'Organisation', icon: Building2, group: 'main' },
  { id: 'reporting', label: 'Reporting', icon: SlidersHorizontal, group: 'main' },
  { id: 'team', label: 'Team', icon: Users, group: 'main' },
  { id: 'plan', label: 'Plan & usage', icon: Gauge, group: 'main' },
  { id: 'data', label: 'Data & backup', icon: Database, group: 'main' },
  { id: 'account', label: 'Account', icon: UserCircle2, group: 'main' },
  { id: 'danger', label: 'Danger zone', icon: AlertTriangle, group: 'danger' },
];

export const DEFAULT_SECTION: SectionId = 'organisation';

const ALIASES: Record<string, SectionId> = {
  org: 'organisation', organization: 'organisation', company: 'organisation',
  billing: 'plan', usage: 'plan', backup: 'data', profile: 'account', security: 'account',
};

/** A section id from free text (a link), or null when it names none. */
export function toSection(value: string | null | undefined): SectionId | null {
  if (!value) return null;
  const key = value.replace(/^#/, '').trim().toLowerCase();
  if (!key) return null;
  if (SECTIONS.some((s) => s.id === key)) return key as SectionId;
  return ALIASES[key] ?? null;
}

/** ?section= wins, then #hash, then the first section. */
export function resolveSection(search: string, hash: string): SectionId {
  const fromQuery = toSection(new URLSearchParams(search).get('section'));
  return fromQuery ?? toSection(hash) ?? DEFAULT_SECTION;
}
