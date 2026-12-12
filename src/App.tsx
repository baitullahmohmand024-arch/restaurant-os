import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Award,
  BrainCircuit,
  ChefHat,
  ClipboardList,
  CreditCard,
  FileSpreadsheet,
  Flame,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  QrCode,
  RefreshCw,
  Settings,
  Sun,
  TrendingUp,
  Truck,
  Users,
  Utensils,
  Wallet,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { auth, authFetch, logOut } from './lib/firebase.ts';
import { getOrCreateDeviceFingerprint, getPendingSyncItems, markOfflineOrderSynced, updateSyncItemStatus } from './lib/offlineDb.ts';
import { useOnlineStatus } from './lib/usePWAInstall.ts';
import { LOCALE_META, TRANSLATIONS } from './shared/localization.ts';
import type { SupportedLocale } from './shared/types.ts';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';
import { AuthGateScreen, BusinessOnboarding } from './components/AuthOnboarding.tsx';
import { OwnerDashboard } from './components/OwnerDashboard.tsx';
import { PosTerminal } from './components/PosTerminal.tsx';
import { KitchenDisplaySystem, OrdersManager } from './components/OrdersAndKds.tsx';
import { MenuStudio, RecipeManager, TablesAndReservations } from './components/TablesAndMenu.tsx';
import { InventoryAndGuardian, PurchasingManager } from './components/InventoryAndPurchasing.tsx';
import { CustomersManager, EmployeesManager, FinanceManager } from './components/CustomersEmployeesFinance.tsx';
import { IntelligenceAiPanel, ProfitPulseModule } from './components/ProfitPulseAndAI.tsx';
import { CustomerQrPortal } from './components/CustomerQrOrdering.tsx';
import { ReportsCenter, SettingsAndLicensing } from './components/ReportsAndSettings.tsx';

interface OrgBranch {
  id: string;
  name: string;
  code: string;
  currency: string;
  taxRatePercent: string;
}

interface OrgRecord {
  id: string;
  name: string;
  slug: string;
  businessType: string;
  defaultCurrency: string;
  defaultLanguage: SupportedLocale;
  role: string;
  isDemo: boolean;
  branches: OrgBranch[];
}

export default function App() {
  const params = new URLSearchParams(window.location.search);
  const publicQrSlug = params.get('qr');
  const publicQrBranch = params.get('branch');

  if (publicQrSlug && publicQrBranch) {
    return <CustomerQrPortal orgSlug={publicQrSlug} branchId={publicQrBranch} isStandalonePublic />;
  }

  return <AuthenticatedWorkspace />;
}

function AuthenticatedWorkspace() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [orgs, setOrgs] = useState<OrgRecord[]>([]);
  const [activeOrgId, setActiveOrgId] = useState<string>('');
  const [activeBranchId, setActiveBranchId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [locale, setLocale] = useState<SupportedLocale>('en');
  const [darkMode, setDarkMode] = useState<boolean>(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [syncing, setSyncing] = useState(false);

  const isOnline = useOnlineStatus();

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    const meta = LOCALE_META[locale];
    document.documentElement.dir = meta.dir;
    document.documentElement.lang = locale;
  }, [locale]);

  const loadWorkspace = async () => {
    try {
      const res = await authFetch('/api/auth/me');
      if (res.ok) {
        const data = await res.json();
        const list = (data.organizations ?? []) as OrgRecord[];
        setOrgs(list);
        if (list.length > 0 && !list.find((o) => o.id === activeOrgId)) {
          setActiveOrgId(list[0]!.id);
          setActiveBranchId(list[0]!.branches[0]?.id ?? '');
          setLocale(list[0]!.defaultLanguage || 'en');
        }
      }
    } catch (err) {
      console.error('Failed loading workspace:', err);
    }
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u) {
        await loadWorkspace();
      } else {
        setOrgs([]);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const activeOrg = orgs.find((o) => o.id === activeOrgId) ?? orgs[0];
  const activeBranch = activeOrg?.branches.find((b) => b.id === activeBranchId) ?? activeOrg?.branches[0];

  const refreshSyncQueueCount = async () => {
    if (!activeOrg) return;
    const pending = await getPendingSyncItems(activeOrg.id);
    setPendingSyncCount(pending.length);
  };

  const flushSyncQueue = async () => {
    if (!activeOrg || !activeBranch || !isOnline || syncing) return;
    const pending = await getPendingSyncItems(activeOrg.id);
    if (pending.length === 0) {
      setPendingSyncCount(0);
      return;
    }
    setSyncing(true);
    try {
      const deviceId = await getOrCreateDeviceFingerprint();
      const res = await authFetch(
        `/api/organizations/${activeOrg.id}/sync`,
        {
          method: 'POST',
          body: JSON.stringify({
            deviceId,
            branchId: activeBranch.id,
            events: pending.map((p) => ({
              idempotencyKey: p.idempotencyKey,
              eventType: p.eventType,
              payload: p.payload,
            })),
          }),
        },
        activeOrg.id,
      );
      if (res.ok) {
        const data = await res.json();
        const acks = (data.acknowledgements ?? []) as Array<{ idempotencyKey: string; status: string }>;
        for (const item of pending) {
          const ack = acks.find((a) => a.idempotencyKey === item.idempotencyKey);
          if (ack?.status === 'acknowledged') {
            await updateSyncItemStatus(item.id, 'acknowledged');
            if (item.payload['id']) await markOfflineOrderSynced(String(item.payload['id']));
          }
        }
      }
    } catch (err) {
      console.error('Sync flush error:', err);
    } finally {
      setSyncing(false);
      await refreshSyncQueueCount();
    }
  };

  useEffect(() => {
    refreshSyncQueueCount();
    if (isOnline && activeOrg) {
      flushSyncQueue();
    }
  }, [isOnline, activeOrg?.id]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#0B1424] text-[#F8F7F3] flex items-center justify-center text-sm">
        Initializing RestaurantOS...
      </div>
    );
  }

  if (!user) {
    return <AuthGateScreen />;
  }

  if (orgs.length === 0 || !activeOrg || !activeBranch) {
    return <BusinessOnboarding userEmail={user.email ?? ''} onCreated={loadWorkspace} />;
  }

  const t = TRANSLATIONS[locale];
  const currency = activeBranch.currency || activeOrg.defaultCurrency || 'PKR';
  const taxRate = Number(activeBranch.taxRatePercent ?? 16);

  const navItems = [
    { id: 'dashboard', label: t.navDashboard, icon: LayoutDashboard },
    { id: 'pos', label: t.navPos, icon: CreditCard },
    { id: 'orders', label: t.navOrders, icon: ClipboardList },
    { id: 'kds', label: t.navKds, icon: Flame },
    { id: 'tables', label: t.navTables, icon: Utensils },
    { id: 'menu', label: t.navMenu, icon: Menu },
    { id: 'recipes', label: t.navRecipes, icon: ChefHat },
    { id: 'inventory', label: t.navInventory, icon: Package },
    { id: 'purchasing', label: t.navPurchasing, icon: Truck },
    { id: 'customers', label: t.navCustomers, icon: Award },
    { id: 'employees', label: t.navEmployees, icon: Users },
    { id: 'finance', label: t.navFinance, icon: Wallet },
    { id: 'profit_pulse', label: t.navProfitPulse, icon: TrendingUp },
    { id: 'ai', label: t.navAi, icon: BrainCircuit },
    { id: 'qr', label: t.navQr, icon: QrCode },
    { id: 'reports', label: t.navReports, icon: FileSpreadsheet },
    { id: 'settings', label: t.navSettings, icon: Settings },
  ];

  return (
    <div className={`min-h-screen flex bg-[#F4F6F9] dark:bg-[#0B1424] text-slate-900 dark:text-[#F8F7F3] ${LOCALE_META[locale].fontClass}`}>
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 start-0 z-40 w-64 bg-white dark:bg-[#101C30] border-e border-slate-200 dark:border-white/10 flex flex-col transition-transform lg:static lg:translate-x-0 no-print ${
          mobileMenuOpen ? 'translate-x-0' : locale === 'en' ? '-translate-x-full' : 'translate-x-full'
        }`}
      >
        <div className="p-5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
          <div className="min-w-0">
            <div className="font-display text-lg font-bold tracking-tight text-[#B8862D] dark:text-[#D6A64B] truncate">
              {t.brandName}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-[#9BA8BA] truncate">
              {activeOrg.name} {activeOrg.isDemo ? '· Demo' : ''}
            </div>
          </div>
          <button type="button" onClick={() => setMobileMenuOpen(false)} className="lg:hidden p-1.5 text-slate-400">
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-0.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#D6A64B]/15 text-[#B8862D] dark:text-[#D6A64B] font-semibold'
                    : 'text-slate-600 dark:text-[#9BA8BA] hover:bg-slate-100 dark:hover:bg-[#17263B]/60 hover:text-slate-900 dark:hover:text-[#F8F7F3]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 dark:border-white/10">
          <button
            type="button"
            onClick={() => logOut()}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-[#9BA8BA] hover:text-red-500 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>{t.signOut}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-white/85 dark:bg-[#0B1424]/85 backdrop-blur-md border-b border-slate-200 dark:border-white/10 px-4 lg:px-6 py-3 flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-white/10"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>

            <select
              value={activeBranch.id}
              onChange={(e) => setActiveBranchId(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#101C30] px-3 py-1.5 text-xs font-medium"
              aria-label="Active branch"
            >
              {activeOrg.branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.code})
                </option>
              ))}
            </select>

            <div className="hidden sm:flex items-center gap-1.5 text-xs text-slate-500 dark:text-[#9BA8BA]">
              {isOnline ? <Wifi className="w-3.5 h-3.5 text-emerald-500" /> : <WifiOff className="w-3.5 h-3.5 text-amber-500" />}
              <span>{isOnline ? 'Online' : 'Offline Mode'}</span>
              {pendingSyncCount > 0 && (
                <button type="button" onClick={flushSyncQueue} className="text-[#D6A64B] hover:underline inline-flex items-center gap-1 ms-1 cursor-pointer">
                  <RefreshCw className={`w-3 h-3 ${syncing ? 'animate-spin' : ''}`} />
                  {pendingSyncCount} queued
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <PWAInstallButton />

            <select
              value={locale}
              onChange={(e) => setLocale(e.target.value as SupportedLocale)}
              className="rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#101C30] px-2.5 py-1.5 text-xs font-medium"
              aria-label="Language"
            >
              <option value="en">EN</option>
              <option value="ur">اردو (RTL)</option>
              <option value="ps">پښتو (RTL)</option>
            </select>

            <button
              type="button"
              onClick={() => setDarkMode(!darkMode)}
              className="p-2 rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#101C30] hover:border-[#D6A64B] cursor-pointer"
              aria-label="Toggle color theme"
            >
              {darkMode ? <Sun className="w-4 h-4 text-[#D6A64B]" /> : <Moon className="w-4 h-4 text-slate-700" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">
          {activeTab === 'dashboard' && (
            <OwnerDashboard
              orgId={activeOrg.id}
              branchId={activeBranch.id}
              currency={currency}
              locale={locale}
              pendingSyncCount={pendingSyncCount}
              isOnline={isOnline}
              onSyncNow={flushSyncQueue}
              onNavigate={setActiveTab}
            />
          )}
          {activeTab === 'pos' && (
            <PosTerminal
              orgId={activeOrg.id}
              orgName={activeOrg.name}
              branchId={activeBranch.id}
              branchName={activeBranch.name}
              taxRatePercent={taxRate}
              currency={currency}
              locale={locale}
              isOnline={isOnline}
              onOrderCreated={refreshSyncQueueCount}
            />
          )}
          {activeTab === 'orders' && (
            <OrdersManager orgId={activeOrg.id} branchId={activeBranch.id} currency={currency} locale={locale} isOnline={isOnline} />
          )}
          {activeTab === 'kds' && <KitchenDisplaySystem orgId={activeOrg.id} branchId={activeBranch.id} />}
          {activeTab === 'tables' && <TablesAndReservations orgId={activeOrg.id} branchId={activeBranch.id} locale={locale} />}
          {activeTab === 'menu' && <MenuStudio orgId={activeOrg.id} currency={currency} locale={locale} />}
          {activeTab === 'recipes' && <RecipeManager orgId={activeOrg.id} branchId={activeBranch.id} currency={currency} locale={locale} />}
          {activeTab === 'inventory' && (
            <InventoryAndGuardian orgId={activeOrg.id} branchId={activeBranch.id} branches={activeOrg.branches} currency={currency} locale={locale} />
          )}
          {activeTab === 'purchasing' && <PurchasingManager orgId={activeOrg.id} branchId={activeBranch.id} currency={currency} locale={locale} />}
          {activeTab === 'customers' && <CustomersManager orgId={activeOrg.id} />}
          {activeTab === 'employees' && <EmployeesManager orgId={activeOrg.id} branchId={activeBranch.id} currency={currency} locale={locale} />}
          {activeTab === 'finance' && <FinanceManager orgId={activeOrg.id} branchId={activeBranch.id} currency={currency} locale={locale} />}
          {activeTab === 'profit_pulse' && <ProfitPulseModule orgId={activeOrg.id} branchId={activeBranch.id} currency={currency} locale={locale} />}
          {activeTab === 'ai' && <IntelligenceAiPanel orgId={activeOrg.id} branchId={activeBranch.id} locale={locale} />}
          {activeTab === 'qr' && <CustomerQrPortal orgSlug={activeOrg.slug} branchId={activeBranch.id} />}
          {activeTab === 'reports' && <ReportsCenter orgId={activeOrg.id} branchId={activeBranch.id} currency={currency} locale={locale} />}
          {activeTab === 'settings' && (
            <SettingsAndLicensing orgId={activeOrg.id} orgName={activeOrg.name} locale={locale} onBranchCreated={loadWorkspace} />
          )}
        </main>
      </div>
    </div>
  );
}
