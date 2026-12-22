import React, { Suspense, lazy, useCallback, useState } from 'react';
import { GHGProvider, useGHG } from './context/GHGContext';
import { TopBar } from './components/layout/TopBar';
import { LoginPage } from './pages/LoginPage';
import { WorkspaceSetup } from './components/WorkspaceSetup';
import { ErrorBoundary } from './components/ErrorBoundary';

// Each workspace is a self-contained screen and most sessions only visit a
// couple of them, so they are split out of the initial bundle.
const ScopeHubPage = lazy(() => import('./pages/ScopeHubPage').then((m) => ({ default: m.ScopeHubPage })));
const Scope1Page = lazy(() => import('./pages/Scope1Page').then((m) => ({ default: m.Scope1Page })));
const Scope2Page = lazy(() => import('./pages/Scope2Page').then((m) => ({ default: m.Scope2Page })));
const Scope3Page = lazy(() => import('./pages/Scope3Page').then((m) => ({ default: m.Scope3Page })));
const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const ReportPreviewPage = lazy(() => import('./pages/ReportPreviewPage').then((m) => ({ default: m.ReportPreviewPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const ShowcasePage = lazy(() => import('./pages/ShowcasePage').then((m) => ({ default: m.ShowcasePage })));
const ProductCarbonPage = lazy(() => import('./pages/ProductCarbonPage').then((m) => ({ default: m.ProductCarbonPage })));
const MethodsPage = lazy(() => import('./pages/MethodsPage').then((m) => ({ default: m.MethodsPage })));
const FactorLibraryPage = lazy(() => import('./pages/FactorLibraryPage').then((m) => ({ default: m.FactorLibraryPage })));
const AuditTrailPage = lazy(() => import('./pages/AuditTrailPage').then((m) => ({ default: m.AuditTrailPage })));

const RedeemPage = lazy(() => import('./pages/RedeemPage').then((m) => ({ default: m.RedeemPage })));
const JoinPage = lazy(() => import('./pages/RedeemPage').then((m) => ({ default: m.JoinPage })));

const CBAMPage = lazy(() => import('./pages/CBAMPage').then((m) => ({ default: m.CBAMPage })));
// BRSRPage, CEMSMonitorPage and SupplierPortalPage are intentionally not
// routed. See PARKED_PAGES in config/routes.ts.
import { authService } from './services/authService';
import { leadService } from './services/leadService';
import { Toast } from './components/ui/Toast';
import { motion, AnimatePresence } from 'framer-motion';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DEFAULT_PAGE, PageKey, resolvePage } from './config/routes';
import { PlanProvider, usePlan } from './context/PlanContext';
import { PremiumGate } from './components/PremiumGate';
import { PlanBanner } from './components/PlanStatus';
import { InventorySync } from './components/InventorySync';
import { captureLinkFromUrl, pendingLink } from './services/planStore';

// A pilot code or invitation link is kept through sign-in.
if (typeof window !== 'undefined') captureLinkFromUrl();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60 * 1000,
      refetchOnWindowFocus: false,
    },
  },
});

function ToastPortal() {
  const { toasts, dismissToast } = useGHG();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-[calc(var(--bottombar-h,0px)+16px)] right-4 left-4 sm:left-auto items-end z-toast flex flex-col gap-2 pointer-events-none">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            initial={{ opacity: 0, y: 15, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={{ duration: 0.2 }}
            className="pointer-events-auto"
          >
            <Toast
              id={t.id}
              type={t.type === 'error' ? 'danger' : t.type}
              title={t.type.toUpperCase()}
              message={t.message}
              onClose={dismissToast}
            />
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

function PageFallback() {
  return (
    <div className="max-w-[1440px] mx-auto w-full px-6 py-16" role="status" aria-live="polite">
      <div className="h-1 w-full max-w-xs mx-auto rounded-pill bg-surface-sunken overflow-hidden">
        <div className="h-full w-1/3 bg-blue-600 animate-pulse rounded-pill" />
      </div>
      <p className="text-center text-xs text-brand-muted mt-3">Loading workspace…</p>
    </div>
  );
}

/**
 * Read the deep-link page once, synchronously, before the first paint.
 * Setting the page from an effect instead would hand AnimatePresence a key
 * change on mount, which deadlocks `mode="wait"`.
 */
function readInitialPage(): PageKey {
  if (typeof window === 'undefined') return DEFAULT_PAGE;
  return resolvePage(new URLSearchParams(window.location.search).get('page'));
}

/** Saves a server account's inventory to its company once the company is known. */
function CompanySync() {
  const { currentUser } = useGHG();
  const { org, role, browserOnly } = usePlan();
  if (!currentUser || browserOnly || !org?.id) return null;
  return <InventorySync key={`${currentUser.id}:${org.id}`} userId={currentUser.id} orgId={org.id} role={role} />;
}

function MainApp() {
  const { currentUser, authLoading, workspaceReady, setCompanyName, addToast } = useGHG();
  const [currentPage, setCurrentPage] = useState<PageKey>(readInitialPage);

  // After sign-in, a kept pilot code or invitation link opens its page.
  React.useEffect(() => {
    if (!currentUser) return;
    const link = pendingLink();
    if (link) setCurrentPage(link.kind === 'redeem' ? 'redeem' : 'join');
  }, [currentUser]);

  // Other parts of the app (the Premium dialog) can ask to open a page.
  React.useEffect(() => {
    const onNav = (e: Event) => {
      const page = (e as CustomEvent<{ page?: string }>).detail?.page;
      if (page) setCurrentPage(resolvePage(page));
    };
    window.addEventListener('invty:navigate', onNav);
    return () => window.removeEventListener('invty:navigate', onNav);
  }, []);

  // Unknown keys (stale links, typos) land on the hub instead of a blank page.
  const navigate = useCallback((page: string) => {
    setCurrentPage(resolvePage(page));
  }, []);

  const goHome = useCallback(() => setCurrentPage(DEFAULT_PAGE), []);

  // Ingest portfolio redirect params on mount
  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('ref');
    const company = params.get('company');

    if (company) {
      setCompanyName(company);
    }
    if (ref === 'portfolio') {
      addToast('info', 'Welcome from Portfolio. Guest session activated.');
    }
  }, [setCompanyName, addToast]);

  // Leads captured while no server was reachable are held in this browser.
  // Retry them once per load; a no-op when the queue is empty.
  React.useEffect(() => {
    leadService.flush().catch(() => {
      // Still queued. It will be retried on the next load.
    });
  }, []);

  // Each workspace is a full page swap, so carry-over scroll leaves the user
  // stranded mid-document on arrival.
  React.useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [currentPage]);

  // While verifying session, show a loading screen instead of flickering
  if (authLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#EDF1F7] gap-4">
        <img
          src={`${import.meta.env.BASE_URL}invty-logo.png`}
          alt="IINVTY Logo"
          className="w-14 h-14 object-contain drop-shadow-md animate-pulse"
        />
        <p className="text-sm text-gray-500 font-medium tracking-wide">Verifying session…</p>
      </div>
    );
  }

  const activePage = currentPage;

  const renderPage = () => {
    if (!currentUser) {
      return <LoginPage onNavigate={navigate} />;
    }

    // A workspace with no organisation, period or boundary cannot produce a
    // figure that means anything, so setup comes before any page.
    // An invitation is accepted before setup: the company being joined is already set up.
    if (activePage === 'join') {
      return <JoinPage onNavigate={navigate} />;
    }

    if (!workspaceReady) {
      return <WorkspaceSetup />;
    }

    switch (activePage) {
      case 'scope-1':
        return <Scope1Page onNavigate={navigate} />;
      case 'scope-2':
        return <Scope2Page onNavigate={navigate} />;
      case 'scope-3':
        return <PremiumGate feature="scope3" mode="read-only"><Scope3Page onNavigate={navigate} /></PremiumGate>;
      case 'methods':
        return <PremiumGate feature="methods" mode="read-only"><MethodsPage onNavigate={navigate} /></PremiumGate>;
      case 'product-carbon':
        return <ProductCarbonPage onNavigate={navigate} />;
      case 'cbam':
        return <PremiumGate feature="cbam" mode="locked"><CBAMPage onNavigate={navigate} /></PremiumGate>;
      case 'dashboard':
        return <DashboardPage onNavigate={navigate} />;
      case 'report':
        return <ReportPreviewPage onNavigate={navigate} />;
      case 'factor-library':
        return <FactorLibraryPage onNavigate={navigate} />;
      case 'audit-trail':
        return <PremiumGate feature="audit" mode="locked"><AuditTrailPage onNavigate={navigate} /></PremiumGate>;
      case 'settings':
        return <SettingsPage onNavigate={navigate} />;
      case 'showcase':
        return <ShowcasePage />;
      case 'redeem':
        return <RedeemPage onNavigate={navigate} />;
      case 'scope-hub':
      default:
        return <ScopeHubPage onNavigate={navigate} />;
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-brand-body flex flex-col antialiased">
      {/* Persistent Top Navigation Bar. Hidden during first-run setup: there is
          nowhere to navigate to until the workspace exists. */}
      {!(currentUser && !workspaceReady) && (
        <div className="print:hidden">
          <TopBar currentPage={currentPage} onNavigate={navigate} />
          {currentUser && <PlanBanner />}
        </div>
      )}
      <CompanySync />

      {/* Dynamic Page Workspace with Transition */}
      <main className="flex-1 w-full">
        <AnimatePresence mode="wait">
          <motion.div
            key={currentPage}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
            className="w-full"
          >
            <ErrorBoundary resetKey={currentPage} onReset={goHome}>
              <Suspense fallback={<PageFallback />}>{renderPage()}</Suspense>
            </ErrorBoundary>
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Global Toast Portal */}
      <ToastPortal />
    </div>
  );
}

/** The plan follows whoever is signed in. */
function PlanRoot({ children }: { children: React.ReactNode }) {
  const { currentUser } = useGHG();
  return <PlanProvider userId={currentUser?.id ?? null}>{children}</PlanProvider>;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <GHGProvider>
        <PlanRoot>
          <MainApp />
        </PlanRoot>
      </GHGProvider>
    </QueryClientProvider>
  );
}

export default App;
