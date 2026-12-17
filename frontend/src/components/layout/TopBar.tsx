import React, { useState } from 'react';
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
  CheckCircle2,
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
} from 'lucide-react';

// ─── Types ──────────────────────────────────────────────────────────────────────

interface NavItem {
  icon: LucideIcon;
  label: string;
  page: string;
  gradient: string;
  activeTextClass: string;
  activeIconStyle: React.CSSProperties;
}

// ─── Nav items ──────────────────────────────────────────────────────────────────

const NAV_ITEMS: NavItem[] = [
  {
    icon: Home,
    label: 'Hub',
    page: 'scope-hub',
    gradient: 'linear-gradient(135deg,rgba(59,130,246,0.18),rgba(99,102,241,0.18))',
    activeTextClass: 'text-blue-700',
    activeIconStyle: { color: '#1d4ed8' },
  },
  {
    icon: Package,
    label: 'Product Carbon',
    page: 'product-carbon',
    gradient: 'linear-gradient(135deg,rgba(13,148,136,0.18),rgba(20,184,166,0.18))',
    activeTextClass: 'text-teal-700',
    activeIconStyle: { color: '#0f766e' },
  },
  {
    icon: Globe,
    label: 'CBAM',
    page: 'cbam',
    gradient: 'linear-gradient(135deg,rgba(37,99,235,0.16),rgba(14,165,233,0.16))',
    activeTextClass: 'text-sky-700',
    activeIconStyle: { color: '#0369a1' },
  },
  {
    icon: Flame,
    label: 'Scope 1',
    page: 'scope-1',
    gradient: 'linear-gradient(135deg,rgba(239,68,68,0.18),rgba(234,88,12,0.18))',
    activeTextClass: 'text-red-600',
    activeIconStyle: { color: '#dc2626' },
  },
  {
    icon: Sprout,
    label: 'Methods',
    page: 'methods',
    gradient: 'linear-gradient(135deg,rgba(132,204,22,0.18),rgba(22,163,74,0.18))',
    activeTextClass: 'text-lime-700',
    activeIconStyle: { color: '#4d7c0f' },
  },
  {
    icon: Zap,
    label: 'Scope 2',
    page: 'scope-2',
    gradient: 'linear-gradient(135deg,rgba(202,138,4,0.18),rgba(250,204,21,0.18))',
    activeTextClass: 'text-yellow-600',
    activeIconStyle: { color: '#ca8a04' },
  },
  {
    icon: Link2,
    label: 'Scope 3',
    page: 'scope-3',
    gradient: 'linear-gradient(135deg,rgba(22,163,74,0.18),rgba(16,185,129,0.18))',
    activeTextClass: 'text-emerald-600',
    activeIconStyle: { color: '#16a34a' },
  },
  {
    icon: BarChart3,
    label: 'Dashboard',
    page: 'dashboard',
    gradient: 'linear-gradient(135deg,rgba(147,51,234,0.18),rgba(139,92,246,0.18))',
    activeTextClass: 'text-purple-600',
    activeIconStyle: { color: '#9333ea' },
  },
  {
    icon: FileText,
    label: 'Report',
    page: 'report',
    gradient: 'linear-gradient(135deg,rgba(2,132,199,0.18),rgba(6,182,212,0.18))',
    activeTextClass: 'text-sky-600',
    activeIconStyle: { color: '#0284c7' },
  },
  {
    icon: BookOpen,
    label: 'Factors',
    page: 'factor-library',
    gradient: 'linear-gradient(135deg,rgba(13,148,136,0.18),rgba(14,116,144,0.18))',
    activeTextClass: 'text-cyan-700',
    activeIconStyle: { color: '#0e7490' },
  },
  {
    icon: History,
    label: 'Record',
    page: 'audit-trail',
    gradient: 'linear-gradient(135deg,rgba(71,85,105,0.18),rgba(100,116,139,0.18))',
    activeTextClass: 'text-slate-700',
    activeIconStyle: { color: '#334155' },
  },
];

// ─── Framer-motion animation variants ────────────────────────────────────────────

const frontVariants = {
  initial: { rotateX: 0, opacity: 1 },
  hover: {
    rotateX: -90,
    opacity: 0,
    transition: { type: 'spring', stiffness: 100, damping: 20, duration: 0.5 },
  },
};

const backVariants = {
  initial: { rotateX: 90, opacity: 0 },
  hover: {
    rotateX: 0,
    opacity: 1,
    transition: { type: 'spring', stiffness: 100, damping: 20, duration: 0.5 },
  },
};

const navBgGlow = {
  initial: { opacity: 0 },
  hover: {
    opacity: 1,
    transition: { duration: 0.45, ease: [0.4, 0, 0.2, 1] as [number,number,number,number] },
  },
};

// ─── Single animated nav pill ────────────────────────────────────────────────────

interface NavPillProps {
  item: NavItem;
  isActive: boolean;
  onNavigate: (page: string) => void;
}

function NavPill({ item, isActive, onNavigate }: NavPillProps) {
  const Icon = item.icon;

  return (
    <li className="relative list-none">
      <motion.div
        className="relative rounded-xl"
        style={{ perspective: '600px' }}
        whileHover="hover"
        initial="initial"
      >
        {/* Coloured glow behind the pill (active = always visible, else on hover) */}
        <motion.div
          className="absolute inset-0 rounded-xl pointer-events-none"
          style={{ background: item.gradient, zIndex: 0 }}
          animate={isActive ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.85 }}
          whileHover={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.25, ease: 'easeOut' }}
        />

        <button
          type="button"
          onClick={() => onNavigate(item.page)}
          title={item.label}
          aria-label={item.label}
          className="relative z-10 block focus-visible:outline-2 focus-visible:outline-blue-600 rounded-xl overflow-hidden"
          style={{ WebkitTapHighlightColor: 'transparent' }}
        >
          {/* Front face */}
          <motion.div
            className={cn(
              'flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl',
              isActive ? item.activeTextClass : 'text-[#64748b]',
            )}
            variants={frontVariants}
            style={{ transformStyle: 'preserve-3d', transformOrigin: 'center bottom' }}
          >
            <Icon
              className="h-[15px] w-[15px] flex-shrink-0"
              style={isActive ? item.activeIconStyle : undefined}
            />
            <span className="hidden min-[1400px]:inline leading-none">{item.label}</span>
          </motion.div>

          {/* Back face – appears on flip */}
          <motion.div
            className={cn(
              'flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl absolute inset-0',
              item.activeTextClass,
            )}
            variants={backVariants}
            style={{
              transformStyle: 'preserve-3d',
              transformOrigin: 'center top',
              rotateX: 90,
            }}
          >
            <Icon
              className="h-[15px] w-[15px] flex-shrink-0"
              style={item.activeIconStyle}
            />
            <span className="hidden min-[1400px]:inline leading-none">{item.label}</span>
          </motion.div>
        </button>
      </motion.div>
    </li>
  );
}

// ─── Desktop animated menu bar ───────────────────────────────────────────────────

interface AnimatedMenuBarProps {
  activePage: string;
  onNavigate: (page: string) => void;
}

function AnimatedMenuBar({ activePage, onNavigate }: AnimatedMenuBarProps) {
  return (
    <motion.nav
      className="relative flex items-center gap-0.5 px-1.5 py-1.5 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] shadow-[0_1px_3px_0_rgb(15_23_42/0.07)]"
      initial="initial"
      whileHover="hover"
      style={{ overflow: 'visible' }}
    >
      {/* Subtle rainbow radial glow across the whole nav on hover */}
      <motion.div
        className="absolute -inset-3 rounded-3xl pointer-events-none"
        variants={navBgGlow}
        style={{
          background:
            'radial-gradient(ellipse 80% 80% at 50% 50%, rgba(59,130,246,0.08) 0%, rgba(168,85,247,0.06) 50%, transparent 100%)',
          zIndex: -1,
        }}
      />

      <ul className="flex items-center gap-0.5 m-0 p-0">
        {NAV_ITEMS.map((item) => (
          <NavPill
            key={item.page}
            item={item}
            isActive={item.page === activePage}
            onNavigate={onNavigate}
          />
        ))}
      </ul>
    </motion.nav>
  );
}

// ─── Mobile bottom-sheet drawer ──────────────────────────────────────────────────

interface MobileDrawerProps {
  open: boolean;
  activePage: string;
  onNavigate: (page: string) => void;
  onClose: () => void;
}

function MobileDrawer({ open, activePage, onNavigate, onClose }: MobileDrawerProps) {
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="bd"
            className="fixed inset-0 z-40 bg-black/25 backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
          />
          <motion.div
            key="drawer"
            className="fixed top-[64px] inset-x-0 z-50 bg-white border-b border-[#E2E8F0] shadow-[0_8px_24px_-4px_rgb(15_23_42/0.14)] px-5 py-4"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ type: 'spring', stiffness: 380, damping: 34 }}
          >
            <div className="grid grid-cols-4 sm:grid-cols-7 gap-2 max-w-xl mx-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = item.page === activePage;
                return (
                  <button
                    key={item.page}
                    type="button"
                    onClick={() => { onNavigate(item.page); onClose(); }}
                    className={cn(
                      'flex flex-col items-center gap-1.5 py-3 px-2 rounded-xl text-[11px] font-semibold transition-all',
                      isActive ? item.activeTextClass : 'text-[#64748b] hover:bg-[#F1F5F9] hover:text-[#0F172A]',
                    )}
                    style={isActive ? { background: item.gradient } : undefined}
                  >
                    <Icon
                      className="h-5 w-5"
                      style={isActive ? item.activeIconStyle : undefined}
                    />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </motion.div>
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
      <header className="sticky top-0 z-40 h-[64px] bg-[#FFFFFF] border-b border-[#E2E8F0] shadow-[0_1px_3px_0_rgb(15_23_42/0.06)] flex items-center">
        <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 flex items-center gap-3">

          {/* ── LOGO ─────────────────────────────────────────── */}
          <button
            type="button"
            onClick={() => onNavigate(currentUser ? 'scope-hub' : 'login')}
            className="flex-shrink-0 flex items-center gap-2.5 rounded-lg focus-visible:outline-2 focus-visible:outline-blue-600 py-1 pr-2 group"
          >
            <img
              src={`${import.meta.env.BASE_URL}invty-logo.png`}
              alt="IINVTY Logo"
              className="w-8 h-8 object-contain transition-transform group-hover:scale-105"
            />
            <div className="flex flex-col text-left">
              <span className="font-brand font-bold text-[14px] tracking-wider text-[#0F172A] leading-tight">
                IINVTY
              </span>
              <span className="text-[9px] uppercase tracking-widest text-[#94A3B8] font-semibold leading-tight">
                GHG Portal
              </span>
            </div>
          </button>

          {/* ── Divider ──────────────────────────────────────── */}
          <div className="hidden lg:block w-px h-7 bg-[#E2E8F0] flex-shrink-0" />

          {/* ── DESKTOP NAV ──────────────────────────────────── */}
          {currentUser ? (
            <div className="hidden lg:flex items-center flex-shrink-0">
              <AnimatedMenuBar activePage={currentPage} onNavigate={onNavigate} />
            </div>
          ) : null}

          {/* ── SPACER (pushes right content to edge) ────────── */}
          <div className="flex-1" />

          {/* ── CONTEXT PILL (centre-ish, desktop only) ──────── */}
          {currentUser && (
            <div className="hidden 2xl:flex items-center gap-1.5 text-[11px] text-[#64748B] bg-[#F1F5F9] px-3 py-1.5 rounded-full border border-[#E2E8F0] max-w-[260px] xl:max-w-[340px] overflow-hidden flex-shrink min-w-0">
              <span className="font-semibold text-[#0F172A] truncate shrink-0 max-w-[100px]">{companyName}</span>
              <span className="text-[#CBD5E1] flex-shrink-0">·</span>
              <span className="truncate flex-shrink min-w-0">{reportingPeriod}</span>
              <span className="text-[#CBD5E1] flex-shrink-0">·</span>
              <span className="flex items-center gap-1 flex-shrink-0">
                <CheckCircle2 size={11} className="text-emerald-500 flex-shrink-0" />
                <span className="hidden xl:inline truncate">{boundaryApproach}</span>
              </span>
            </div>
          )}

          {/* ── PLAN PILL: what this company's plan is, and for how long ── */}
          {currentUser && <PlanPill onNavigate={onNavigate} />}

          {/* ── BROWSER TRIAL BADGE: where this inventory actually lives ── */}
          {currentUser && authService.isTrialSession() && (
            <span
              className="flex items-center text-[11px] font-semibold text-amber-900 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-full mr-1.5 flex-shrink-0 whitespace-nowrap"
              title="Browser trial: no account. Your inventory is stored in this browser only; clearing site data deletes it. Export a backup."
            >
              <span className="hidden sm:inline">Stored in this browser only</span>
              <span className="sm:hidden">Browser only</span>
            </span>
          )}

          {/* ── RIGHT ACTIONS ─────────────────────────────────── */}
          <div className="flex items-center gap-1.5 flex-shrink-0">

            {currentUser ? (
              <>
                {/* User avatar pill */}
                <div className="flex items-center gap-1.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-full pl-1 pr-1 py-1 shadow-[0_1px_2px_0_rgb(15_23_42/0.04)]">
                  {currentUser.avatarUrl ? (
                    <img
                      src={currentUser.avatarUrl}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-7 h-7 rounded-full object-cover flex-shrink-0"
                    />
                  ) : (
                    <div className="w-7 h-7 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-[12px] flex-shrink-0">
                      {currentUser.name?.charAt(0).toUpperCase() ?? 'U'}
                    </div>
                  )}
                  <div className="hidden 2xl:flex flex-col text-left pr-1" title={currentUser.name}>
                    <span className="text-[12px] font-semibold text-[#0F172A] leading-tight truncate max-w-[90px]">
                      {currentUser.name}
                    </span>
                    <span className="text-[9px] uppercase tracking-wider text-[#94A3B8] font-medium leading-tight">
                      {currentUser.role.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleLogout}
                    title="Sign out"
                    className="w-7 h-7 rounded-full flex items-center justify-center text-[#94A3B8] hover:text-red-600 hover:bg-red-50 transition-colors"
                  >
                    <LogOut size={13} />
                  </button>
                </div>

                {/* Save — hidden on mobile */}
                <button
                  type="button"
                  onClick={handleSave}
                  className="hidden sm:flex items-center gap-1.5 h-8 px-3 rounded-lg border border-[#E2E8F0] bg-white text-[#334155] text-xs font-medium hover:bg-[#F1F5F9] hover:border-[#CBD5E1] transition-colors shadow-[0_1px_2px_0_rgb(15_23_42/0.04)]"
                >
                  <Save size={13} />
                  <span>Save</span>
                </button>

                {/* Settings */}
                <button
                  type="button"
                  aria-label="Settings"
                  onClick={() => onNavigate('settings')}
                  className={cn(
                    'w-8 h-8 rounded-lg flex items-center justify-center border transition-colors focus-visible:outline-2 focus-visible:outline-blue-600',
                    currentPage === 'settings'
                      ? 'bg-blue-50 text-blue-600 border-blue-200'
                      : 'text-[#94A3B8] hover:text-[#334155] hover:bg-[#F1F5F9] border-transparent hover:border-[#E2E8F0]',
                  )}
                >
                  <Settings size={15} />
                </button>

                {/* Mobile hamburger */}
                <button
                  type="button"
                  aria-label="Toggle navigation"
                  onClick={() => setMobileOpen((v) => !v)}
                  className="lg:hidden w-8 h-8 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-[#F1F5F9] border border-transparent hover:border-[#E2E8F0] transition-colors"
                >
                  {mobileOpen ? <X size={16} /> : <Menu size={16} />}
                </button>
              </>
            ) : currentPage === 'login' ? null : (
              // On the sign-in page itself a "Sign In" button only repeated
              // the form beneath it.
              <button
                type="button"
                onClick={() => onNavigate('login')}
                className="flex items-center gap-1.5 h-8 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors shadow-sm focus-visible:outline-2 focus-visible:outline-blue-600"
              >
                <LogIn size={13} />
                <span>Sign In</span>
              </button>
            )}

            {/* Help */}
            <button
              type="button"
              aria-label="Help"
              onClick={() => setHelpOpen(true)}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-[#94A3B8] hover:text-[#334155] hover:bg-[#F1F5F9] border border-transparent hover:border-[#E2E8F0] transition-colors focus-visible:outline-2 focus-visible:outline-blue-600"
            >
              <HelpCircle size={15} />
            </button>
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
