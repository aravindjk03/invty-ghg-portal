/**
 * Settings (ADR-002): a left menu of sections, one shown at a time.
 *
 * `?section=` or `#section` opens a section directly (the Premium dialog uses
 * `#plan`); the open section is mirrored to the hash so it survives a reload,
 * and the hash is cleared again when Settings is left.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, Building2 } from 'lucide-react';
import { useGHG } from '../context/GHGContext';
import { SECTIONS, SectionId, resolveSection, toSection } from '../components/settings/sections';
import { SectionTransition } from '../components/settings/SettingsKit';
import { OrganisationSection, ReportingSection } from '../components/settings/WorkspaceSections';
import { TeamSection } from '../components/settings/TeamCard';
import { PlanSection } from '../components/settings/PlanUsageCard';
import { AccountSection } from '../components/settings/AccountSection';
import { DataSection, DangerSection } from '../components/settings/DataSections';

interface SettingsPageProps {
  onNavigate: (page: string) => void;
}

const HEADING_ID = 'settings-section-heading';

function setHash(section: SectionId | null) {
  try {
    // `?section=` only opens Settings at a section; from then on the hash
    // says which one is open, so a reload returns to it.
    const params = new URLSearchParams(window.location.search);
    params.delete('section');
    const search = params.toString() ? `?${params}` : '';
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${search}${section ? `#${section}` : ''}`);
  } catch { /* ignore */ }
}

export const SettingsPage: React.FC<SettingsPageProps> = ({ onNavigate }) => {
  const { companyName, reportingPeriod } = useGHG();
  const reduce = useReducedMotion();
  const [section, setSection] = useState<SectionId>(() => resolveSection(window.location.search, window.location.hash));
  const moved = useRef(false);
  const tabStrip = useRef<HTMLDivElement>(null);

  const open = useCallback((next: SectionId) => {
    moved.current = true;
    setSection(next);
  }, []);

  // Mirror the open section to the hash; clear it when Settings closes.
  useEffect(() => { setHash(section); }, [section]);
  useEffect(() => () => setHash(null), []);

  // Links that arrive while Settings is already open: the Premium dialog sets
  // #plan and sends invty:navigate with a section.
  useEffect(() => {
    const onHash = () => { const s = toSection(window.location.hash); if (s) open(s); };
    const onNav = (e: Event) => {
      const s = toSection((e as CustomEvent<{ section?: string }>).detail?.section);
      if (s) open(s);
    };
    window.addEventListener('hashchange', onHash);
    window.addEventListener('invty:navigate', onNav);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('invty:navigate', onNav);
    };
  }, [open]);

  // After a switch, keep the chosen tab in view on a phone.
  useEffect(() => {
    if (!moved.current) return;
    tabStrip.current?.querySelector<HTMLElement>(`[data-section="${section}"]`)
      ?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: reduce ? 'auto' : 'smooth' });
  }, [section, reduce]);

  // Once the new section is in the page, put focus on its heading (for
  // keyboard and screen-reader users) and bring it into view. Not on first load.
  const onEnter = useCallback(() => {
    if (!moved.current) return;
    document.getElementById(HEADING_ID)?.focus({ preventScroll: true });
    if (window.scrollY > 120) window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
  }, [reduce]);

  // Arrow keys move through the menu, as in a tab list.
  const onMenuKey = (e: React.KeyboardEvent) => {
    if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    const i = SECTIONS.findIndex((s) => s.id === section);
    const last = SECTIONS.length - 1;
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? last
      : (e.key === 'ArrowDown' || e.key === 'ArrowRight') ? Math.min(last, i + 1) : Math.max(0, i - 1);
    e.preventDefault();
    open(SECTIONS[next].id);
    (e.currentTarget.querySelector(`[data-section="${SECTIONS[next].id}"]`) as HTMLElement | null)?.focus();
  };

  const body = (() => {
    switch (section) {
      case 'organisation': return <OrganisationSection headingId={HEADING_ID} />;
      case 'reporting': return <ReportingSection headingId={HEADING_ID} />;
      case 'team': return <TeamSection headingId={HEADING_ID} />;
      case 'plan': return <PlanSection headingId={HEADING_ID} onNavigate={onNavigate} />;
      case 'data': return <DataSection headingId={HEADING_ID} />;
      case 'account': return <AccountSection headingId={HEADING_ID} />;
      case 'danger': return <DangerSection headingId={HEADING_ID} />;
      default: return null;
    }
  })();

  const main = SECTIONS.filter((s) => s.group === 'main');
  const danger = SECTIONS.filter((s) => s.group === 'danger');

  const menuItem = (s: typeof SECTIONS[number], variant: 'side' | 'strip') => {
    const active = s.id === section;
    const Icon = s.icon;
    const isDanger = s.group === 'danger';
    if (variant === 'strip') {
      return (
        <button
          key={s.id}
          type="button"
          data-section={s.id}
          aria-current={active ? 'page' : undefined}
          onClick={() => open(s.id)}
          className={`relative flex-shrink-0 h-11 px-3 text-[14px] whitespace-nowrap transition-colors ${
            active ? (isDanger ? 'text-red-700 font-medium' : 'text-brand-heading font-medium') : 'text-brand-muted hover:text-brand-heading'}`}
        >
          {s.label}
          {active && (
            <motion.span
              layoutId="settings-strip-underline"
              transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 500, damping: 40 }}
              className={`absolute left-2 right-2 -bottom-px h-[2px] rounded-full ${isDanger ? 'bg-red-600' : 'bg-blue-600'}`}
            />
          )}
        </button>
      );
    }
    return (
      <button
        key={s.id}
        type="button"
        data-section={s.id}
        aria-current={active ? 'page' : undefined}
        tabIndex={active ? 0 : -1}
        onClick={() => open(s.id)}
        className={`group relative w-full h-9 px-3 rounded-md flex items-center gap-2.5 text-left text-[14px] transition-colors ${
          active
            ? (isDanger ? 'text-red-700 font-medium' : 'text-brand-heading font-medium')
            : (isDanger ? 'text-red-700/80 hover:text-red-700 hover:bg-red-50' : 'text-brand-body hover:text-brand-heading hover:bg-surface-sunken/60')}`}
      >
        {active && (
          <motion.span
            layoutId="settings-side-active"
            transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 500, damping: 40 }}
            className={`absolute inset-0 rounded-md ${isDanger ? 'bg-red-50' : 'bg-surface-sunken'}`}
            aria-hidden
          />
        )}
        <Icon size={16} className={`relative flex-shrink-0 ${active ? '' : 'opacity-70 group-hover:opacity-100'}`} />
        <span className="relative">{s.label}</span>
      </button>
    );
  };

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 pb-24">
      {/* Page header */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-6 border-b border-border">
        <div className="min-w-0">
          <button
            type="button"
            onClick={() => onNavigate('scope-hub')}
            className="inline-flex items-center gap-1.5 min-h-[32px] -ml-2 px-2 rounded-md text-[13px] text-brand-muted hover:text-brand-heading hover:bg-surface transition-colors"
          >
            <ArrowLeft size={14} />
            Back to inventory
          </button>
          <h1 className="mt-2 text-[28px] leading-tight font-semibold text-brand-heading tracking-tight">Settings</h1>
          <p className="mt-1 text-[14px] text-brand-muted">Manage your organisation, reporting rules, team, plan and account.</p>
        </div>
        <div className="flex items-center gap-2.5 h-10 px-3 rounded-md border border-border bg-surface-raised text-[13px] max-w-full">
          <Building2 size={15} className="text-brand-muted flex-shrink-0" />
          <span className="font-medium text-brand-heading truncate">{companyName || 'Organisation not named'}</span>
          <span className="text-border-strong" aria-hidden>|</span>
          <span className="text-brand-muted whitespace-nowrap">{reportingPeriod}</span>
        </div>
      </div>

      {/* Phone and tablet: a tab strip */}
      <nav aria-label="Settings sections" className="lg:hidden -mx-4 sm:-mx-6 border-b border-border bg-canvas sticky top-[64px] z-sticky">
        <div ref={tabStrip} className="flex overflow-x-auto px-2 sm:px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {SECTIONS.map((s) => menuItem(s, 'strip'))}
        </div>
      </nav>

      <div className="mt-6 lg:mt-8 grid lg:grid-cols-[220px_minmax(0,1fr)] gap-8 lg:gap-12 items-start">
        {/* Desktop: the left menu */}
        <nav aria-label="Settings sections" className="hidden lg:block lg:sticky lg:top-[88px]" onKeyDown={onMenuKey}>
          <div className="space-y-0.5">{main.map((s) => menuItem(s, 'side'))}</div>
          <div className="mt-4 pt-4 border-t border-border space-y-0.5">{danger.map((s) => menuItem(s, 'side'))}</div>
        </nav>

        <section aria-labelledby={HEADING_ID} className="min-w-0 max-w-[820px]">
          <SectionTransition id={section} onEnter={onEnter}>{body}</SectionTransition>
        </section>
      </div>
    </div>
  );
};
