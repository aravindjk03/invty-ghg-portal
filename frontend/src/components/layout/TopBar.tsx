import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/lib/utils';
import { useGHG } from '../../context/GHGContext';
import { authService } from '../../services/authService';
import { PlanPill } from '../PlanStatus';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import {
  HelpCircle,
  Settings,
  Save,
  Home,
  Flame,
  Zap,
  Link2,
  BarChart3,
  FileText,
  BookOpen,
  LogIn,
  LogOut,
  Menu,
  X,
  LucideIcon,
  Package,
  Globe,
  Sprout,
  History,
  ChevronDown,
} from 'lucide-react';

// ─── Navigation: four groups instead of eleven equal tabs ───────────────────────
// Eleven tabs plus the account controls did not fit a laptop header: the right
// side was pushed off the screen. Grouping keeps every page one click from the
// menu and leaves the header row narrower than any desktop viewport.

interface NavItem {
  icon: LucideIcon;
  label: string;
  page: string;
  note: string;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Inventory',
    items: [
      { icon: Home, label: 'Hub', page: 'scope-hub', note: 'Totals, coverage and uploads' },
      { icon: Flame, label: 'Scope 1', page: 'scope-1', note: 'Fuel, process and refrigerant' },
      { icon: Zap, label: 'Scope 2', page: 'scope-2', note: 'Electricity, steam, heat' },
      { icon: Link2, label: 'Scope 3', page: 'scope-3', note: 'The 15 value-chain categories' },
      { icon: Sprout, label: 'Methods', page: 'methods', note: 'IPCC equation methods' },
    ],
  },
  {
    label: 'Products',
    items: [
      { icon: Package, label: 'Product carbon', page: 'product-carbon', note: 'Footprint of one product (ISO 14067)' },
      { icon: Globe, label: 'CBAM', page: 'cbam', note: 'Embedded emissions for EU exports' },
    ],
  },
  {
    label: 'Outputs',
    items: [
      { icon: BarChart3, label: 'Dashboard', page: 'dashboard', note: 'Charts and exports' },
      { icon: FileText, label: 'Report', page: 'report', note: 'The inventory report' },
      { icon: History, label: 'Record', page: 'audit-trail', note: 'Every calculation, for verifiers' },
    ],
  },
  {
    label: 'Factors',
    items: [
      { icon: BookOpen, label: 'Factors', page: 'factor-library', note: 'Published factor library' },
    ],
  },
];

// ─── Desktop menu bar ────────────────────────────────────────────────────────────

interface MenuBarProps {
  activePage: string;
  onNavigate: (page: string) => void;
}

function MenuBar({ activePage, onNavigate }: MenuBarProps) {
  const [open, setOpen] = useState<string | null>(null);
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(null); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const go = (page: string) => { setOpen(null); onNavigate(page); };

  return (
    <nav ref={ref} aria-label="Main" className="flex items-center gap-0.5">
      {NAV_GROUPS.map((group) => {
        const current = group.items.find((i) => i.page === activePage);
        const single = group.items.length === 1;
        const isOpen = open === group.label;
        return (
          <div key={group.label} className="relative">
            <button
              type="button"
              aria-haspopup={single ? undefined : 'menu'}
              aria-expanded={single ? undefined : isOpen}
              aria-current={current ? 'page' : undefined}
              onClick={() => (single ? go(group.items[0].page) : setOpen(isOpen ? null : group.label))}
              className={cn(
                'h-9 px-3 rounded-md flex items-center gap-1.5 text-[13px] font-medium whitespace-nowrap transition-colors',
                current ? 'text-brand-heading bg-surface' : 'text-brand-muted hover:text-brand-heading hover:bg-surface',
              )}
            >
              <span>{group.label}</span>
              {current && !single && (
                <span className="hidden xl:inline text-brand-muted font-normal">· {current.label}</span>
              )}
              {!single && <ChevronDown size={14} className={cn('transition-transform', isOpen && 'rotate-180')} />}
            </button>
            {current && (
              <span aria-hidden className="absolute left-3 right-3 -bottom-[13px] h-[2px] bg-blue-600" />
            )}
            {isOpen && (
              <div
                role="menu"
                aria-label={group.label}
                className="absolute left-0 top-[calc(100%+10px)] z-dropdown w-72 rounded-lg border border-border bg-surface-raised shadow-nm-raised-lg p-1.5"
              >
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = item.page === activePage;
                  return (
                    <button
                      key={item.page}
                      type="button"
                      role="menuitem"
                      aria-current={active ? 'page' : undefined}
                      onClick={() => go(item.page)}
                      className={cn(
                        'w-full flex items-start gap-3 rounded-md px-3 py-2.5 text-left transition-colors',
                        active ? 'bg-blue-50' : 'hover:bg-surface',
                      )}
                    >
                      <Icon size={16} className={cn('mt-0.5 flex-shrink-0', active ? 'text-blue-600' : 'text-brand-muted')} />
                      <span className="min-w-0">
                        <span className={cn('block text-[13px] font-semibold', active ? 'text-blue-700' : 'text-brand-heading')}>{item.label}</span>
                        <span className="block text-[12px] text-brand-muted">{item.note}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}

// ─── Mobile and tablet drawer ────────────────────────────────────────────────────

interface MobileDrawerProps {
  open: boolean;
  activePage: string;
  onNavigate: (page: string) => void;
  onClose: () => void;
}

function MobileDrawer({ open, activePage, onNavigate, onClose }: MobileDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="bd"
            className="fixed inset-0 top-[64px] z-drawer bg-black/20"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={onClose}
          />
          <motion.nav
            key="drawer"
            aria-label="Main"
            className="fixed top-[64px] inset-x-0 z-drawer max-h-[calc(100dvh-64px)] overflow-y-auto bg-surface-raised border-b border-border shadow-nm-raised-lg px-4 sm:px-6 py-4"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.15 }}
          >
            <div className="max-w-3xl mx-auto grid gap-5 sm:grid-cols-3">
              {NAV_GROUPS.map((group) => (
                <section key={group.label}>
                  <h2 className="text-[12px] font-semibold text-brand-muted mb-1.5 px-2">{group.label}</h2>
                  <ul className="m-0 p-0 list-none">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const isActive = item.page === activePage;
                      return (
                        <li key={item.page}>
                          <button
                            type="button"
                            aria-current={isActive ? 'page' : undefined}
                            onClick={() => { onNavigate(item.page); onClose(); }}
                            className={cn(
                              'w-full min-h-[44px] flex items-center gap-3 px-2 rounded-md text-[14px] text-left transition-colors',
                              isActive ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-brand-heading hover:bg-surface',
                            )}
                          >
                            <Icon size={17} className={isActive ? 'text-blue-600' : 'text-brand-muted'} />
                            {item.label}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </div>
          </motion.nav>
        </>
      )}
    </AnimatePresence>
  );
}

// ─── TopBar ──────────────────────────────────────────────────────────────────────

export interface TopBarProps {
  currentPage: string;
  onNavigate: (page: string) => void;
}

export const TopBar: React.FC<TopBarProps> = ({ currentPage, onNavigate }) => {
  const { companyName, reportingPeriod, boundaryApproach, saveToStorage, currentUser, logout } =
    useGHG();
  const [helpOpen, setHelpOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleSave = () => { saveToStorage(); onNavigate('scope-hub'); };
  const handleLogout = async () => { await logout(); onNavigate('login'); };

  return (
    <>
      {/* ── Main header ────────────────────────────────────────────── */}
      <header className="sticky top-0 z-header h-[64px] bg-surface-raised border-b border-border flex items-center print:hidden">
        <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 flex items-center gap-3 min-w-0">

          {/* ── Logo (unchanged) ─────────────────────────────── */}
          <button
            type="button"
            onClick={() => onNavigate(currentUser ? 'scope-hub' : 'login')}
            className="flex-shrink-0 flex items-center gap-2.5 rounded-md py-1 pr-2"
          >
            <img
              src={`${import.meta.env.BASE_URL}invty-logo.png`}
              alt="IINVTY Logo"
              className="w-8 h-8 object-contain"
            />
            <div className="flex flex-col text-left">
              <span className="font-brand font-bold text-[14px] tracking-wider text-brand-heading leading-tight">
                IINVTY
              </span>
              <span className="text-[10px] text-brand-muted font-medium leading-tight">
                GHG Portal
              </span>
            </div>
          </button>

          {currentUser && <div className="hidden lg:block w-px h-6 bg-border flex-shrink-0" />}

          {/* ── Desktop navigation ───────────────────────────── */}
          {currentUser && (
            <div className="hidden lg:flex items-center min-w-0">
              <MenuBar activePage={currentPage} onNavigate={onNavigate} />
            </div>
          )}

          <div className="flex-1 min-w-0" />

          {/* ── Workspace (wide screens only) ────────────────── */}
          {currentUser && (
            <div
              className="hidden 2xl:flex items-center gap-1.5 text-[12px] text-brand-muted min-w-0 max-w-[320px]"
              title={`${companyName} · ${reportingPeriod} · ${boundaryApproach}`}
            >
              <span className="font-medium text-brand-heading truncate">{companyName}</span>
              <span className="text-brand-decorative">/</span>
              <span className="truncate">{reportingPeriod}</span>
            </div>
          )}

          {/* ── Plan ─────────────────────────────────────────── */}
          {currentUser && <PlanPill onNavigate={onNavigate} />}

          {/* ── Browser trial: where this inventory lives ────── */}
          {currentUser && authService.isTrialSession() && (
            <span
              className="hidden sm:flex items-center text-[12px] font-medium text-amber-900 bg-amber-50 border border-amber-200 px-2 h-7 rounded-md flex-shrink-0 whitespace-nowrap"
              title="Browser trial: no account. Your inventory is stored in this browser only; clearing site data deletes it. Export a backup."
            >
              Stored in this browser only
            </span>
          )}

          {/* ── Right actions: never shrink, never pushed off-screen ── */}
          <div className="flex items-center gap-1 flex-shrink-0">
            {currentUser ? (
              <>
                <button
                  type="button"
                  onClick={handleSave}
                  className="hidden xl:flex items-center gap-1.5 h-8 px-3 rounded-md border border-border bg-surface-raised text-brand-body text-[13px] font-medium hover:bg-surface transition-colors"
                >
                  <Save size={14} />
                  <span>Save</span>
                </button>

                <button
                  type="button"
                  aria-label="Settings"
                  title="Settings"
                  onClick={() => onNavigate('settings')}
                  className={cn(
                    'w-9 h-9 rounded-md flex items-center justify-center transition-colors',
                    currentPage === 'settings' ? 'bg-blue-50 text-blue-700' : 'text-brand-muted hover:text-brand-heading hover:bg-surface',
                  )}
                >
                  <Settings size={16} />
                </button>

                <button
                  type="button"
                  aria-label="Help"
                  title="Help"
                  onClick={() => setHelpOpen(true)}
                  className="w-9 h-9 rounded-md flex items-center justify-center text-brand-muted hover:text-brand-heading hover:bg-surface transition-colors"
                >
                  <HelpCircle size={16} />
                </button>

                {/* Account */}
                <div className="flex items-center gap-0.5 pl-2 ml-1 border-l border-border">
                  {currentUser.avatarUrl ? (
                    <img
                      src={currentUser.avatarUrl}
                      alt=""
                      referrerPolicy="no-referrer"
                      title={currentUser.name}
                      className="w-8 h-8 rounded-full object-cover flex-shrink-0"
                    />
                  ) : (
                    <div
                      title={currentUser.name}
                      className="w-8 h-8 rounded-full bg-brand-heading text-white flex items-center justify-center font-semibold text-[12px] flex-shrink-0"
                    >
                      {currentUser.name?.charAt(0).toUpperCase() ?? 'U'}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={handleLogout}
                    aria-label="Sign out"
                    title="Sign out"
                    className="w-9 h-9 rounded-md flex items-center justify-center text-brand-muted hover:text-red-700 hover:bg-red-50 transition-colors"
                  >
                    <LogOut size={15} />
                  </button>
                </div>

                {/* Menu below 1024 px */}
                <button
                  type="button"
                  aria-label="Toggle navigation"
                  aria-expanded={mobileOpen}
                  onClick={() => setMobileOpen((v) => !v)}
                  className="lg:hidden w-9 h-9 rounded-md flex items-center justify-center text-brand-heading hover:bg-surface border border-border transition-colors"
                >
                  {mobileOpen ? <X size={17} /> : <Menu size={17} />}
                </button>
              </>
            ) : (
              <>
                {currentPage === 'login' ? null : (
                  <button
                    type="button"
                    onClick={() => onNavigate('login')}
                    className="flex items-center gap-1.5 h-9 px-4 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-[13px] font-semibold transition-colors"
                  >
                    <LogIn size={14} />
                    <span>Sign in</span>
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Help"
                  title="Help"
                  onClick={() => setHelpOpen(true)}
                  className="w-9 h-9 rounded-md flex items-center justify-center text-brand-muted hover:text-brand-heading hover:bg-surface transition-colors"
                >
                  <HelpCircle size={16} />
                </button>
              </>
            )}
          </div>

        </div>
      </header>

      {/* ── Mobile nav drawer ──────────────────────────────────────── */}
      {currentUser && (
        <MobileDrawer
          open={mobileOpen}
          activePage={currentPage}
          onNavigate={onNavigate}
          onClose={() => setMobileOpen(false)}
        />
      )}

      {/* ── Help modal ─────────────────────────────────────────────── */}
      <Modal
        isOpen={helpOpen}
        onClose={() => setHelpOpen(false)}
        title="How this tool works"
      >
        <div className="space-y-4 text-xs text-[#64748B] leading-relaxed">
          <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-blue-900">
            <strong className="block font-semibold mb-1 text-blue-950">
              What it follows
            </strong>
            Every figure is calculated to the GHG Protocol Corporate Standard,
            ISO 14064-1:2018 and SEBI BRSR Core.
          </div>
          <div>
            <h4 className="font-bold text-[#0F172A] mb-1 flex items-center gap-1.5">
              <BookOpen size={14} /> The rules it applies
            </h4>
            <ul className="list-disc pl-5 space-y-1.5">
              <li><strong>Electricity is counted twice, side by side.</strong> Once at your grid's
                average, once at what your contracts actually buy. The two are reported
                separately and never added together.</li>
              <li><strong>Some of Scope 3 is worked out for you.</strong> The emissions from
                producing and delivering the fuel you burn come from the quantities you have
                already entered, against the published factor for that fuel. Anything that
                cannot be worked out this way is listed on the Scope 3 page, with the reason,
                rather than quietly left out.</li>
              <li><strong>A few gases are reported apart from the totals.</strong> Biogenic CO₂ and
                ozone-depleting refrigerants such as R-22 are shown on their own, as the
                standards require, and never added into Scope 1.</li>
              <li><strong>The arithmetic is exact.</strong> Totals are added in decimal, so a large
                inventory does not drift by rounding.</li>
            </ul>
          </div>
          <div className="pt-2 flex justify-end">
            <Button variant="primary" size="sm" onClick={() => setHelpOpen(false)}>Got it</Button>
          </div>
        </div>
      </Modal>
    </>
  );
};
