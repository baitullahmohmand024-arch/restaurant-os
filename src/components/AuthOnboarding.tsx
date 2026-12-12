import React, { useState } from 'react';
import { ArrowRight, Building2, Check, Globe, ShieldCheck, Store } from 'lucide-react';
import { BUSINESS_TYPE_WORKFLOWS } from '../shared/business-rules.ts';
import type { BusinessType, SupportedLocale } from '../shared/types.ts';
import { authFetch, signInWithGoogle } from '../lib/firebase.ts';

interface AuthGateProps {
  onOpenQrDemo?: () => void;
}

export const AuthGateScreen: React.FC<AuthGateProps> = () => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setError(null);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : '';
      if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
        setError(
          `Domain "${host}" is not authorized in Firebase Console. Add "${host}" under Firebase Console → Authentication → Settings → Authorized domains, then retry.`,
        );
      } else if (code === 'auth/popup-closed-by-user') {
        setError('Google sign-in popup was closed before completing login.');
      } else if (code === 'auth/popup-blocked') {
        setError('Sign-in popup was blocked by your browser. Please allow popups for this site and try again.');
      } else {
        setError(err instanceof Error ? err.message : 'Sign-in could not be completed.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6F9] dark:bg-[#0B1424] text-slate-900 dark:text-[#F8F7F3] flex flex-col">
      <header className="w-full border-b border-slate-200 dark:border-white/10 bg-white/80 dark:bg-[#101C30]/80 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-[#F8F7F3] whitespace-nowrap shrink-0">
            RestaurantOS
          </span>
          <nav className="hidden md:flex items-center gap-6 text-sm text-slate-600 dark:text-[#9BA8BA]">
            <a href="#capabilities" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Operations
            </a>
            <a href="#profit-pulse" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Profit Pulse
            </a>
            <a href="#offline" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Offline Engine
            </a>
            <a href="#licensing" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Perpetual License
            </a>
          </nav>
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={loading}
            className="px-4 py-2 rounded-lg bg-[#D6A64B] text-[#0B1424] text-sm font-semibold hover:bg-[#c5963e] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            {loading ? 'Connecting...' : 'Sign In'}
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-12 lg:py-16 grid lg:grid-cols-12 gap-10 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
          <div className="text-xs font-medium text-[#B8862D] dark:text-[#D6A64B] tracking-wide">
            Hospitality Operating System · Pakistan &amp; Global
          </div>
          <h1 className="font-display text-4xl lg:text-5xl font-bold tracking-tight leading-[1.12] text-slate-900 dark:text-[#F8F7F3]">
            Run Your Food Business. Master Every Operation.
          </h1>
          <p className="text-base text-slate-600 dark:text-[#9BA8BA] leading-relaxed max-w-xl">
            One unified offline-first platform for full-service restaurants, fast food, cafés, bakeries, dhabas, cloud kitchens, and multi-branch groups. Control tablet POS, KitchenFlow displays, recipe-linked inventory, and real-time Profit Pulse from anywhere.
          </p>

          {error && (
            <div className="rounded-lg border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-4 pt-2">
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={loading}
              className="inline-flex items-center gap-2.5 px-6 py-3.5 rounded-xl bg-[#D6A64B] text-[#0B1424] font-semibold text-sm hover:bg-[#c5963e] transition-colors cursor-pointer disabled:opacity-60"
            >
              <span>{loading ? 'Signing in...' : 'Continue with Google'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-[#9BA8BA]">
              <ShieldCheck className="w-4 h-4 text-[#D6A64B]" />
              <span>One-time perpetual license · Offline-ready IndexedDB</span>
            </div>
          </div>

          <div id="capabilities" className="grid grid-cols-2 sm:grid-cols-3 gap-4 pt-6 border-t border-slate-200 dark:border-white/10">
            <div id="profit-pulse">
              <div className="text-sm font-semibold text-slate-900 dark:text-[#F8F7F3]">Profit Pulse</div>
              <div className="text-xs text-slate-500 dark:text-[#9BA8BA] mt-1">Net sales, recipe COGS &amp; operating profit</div>
            </div>
            <div id="offline">
              <div className="text-sm font-semibold text-slate-900 dark:text-[#F8F7F3]">Offline-First POS</div>
              <div className="text-xs text-slate-500 dark:text-[#9BA8BA] mt-1">Idempotent local orders &amp; safe sync</div>
            </div>
            <div id="licensing">
              <div className="text-sm font-semibold text-slate-900 dark:text-[#F8F7F3]">Urdu RTL &amp; PKR</div>
              <div className="text-xs text-slate-500 dark:text-[#9BA8BA] mt-1">Bilingual receipts &amp; directional UI</div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 relative rounded-2xl overflow-hidden border border-slate-200 dark:border-white/10 bg-[#101C30] min-h-[380px]">
          <img
            src="/src/assets/images/hero_hospitality_interior_1797079346406.jpg"
            alt="Contemporary hospitality dining room powered by RestaurantOS"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B1424]/90 via-[#0B1424]/30 to-transparent" />
          <div className="absolute bottom-6 left-6 right-6 grid grid-cols-3 gap-4 border-t border-white/15 pt-4 text-[#F8F7F3]">
            <div>
              <div className="text-xs text-[#9BA8BA]">Business Models</div>
              <div className="text-lg font-semibold tabular-nums mt-0.5">10 Workflows</div>
            </div>
            <div>
              <div className="text-xs text-[#9BA8BA]">Stock Ledger</div>
              <div className="text-lg font-semibold tabular-nums mt-0.5">Auto-Deduct</div>
            </div>
            <div>
              <div className="text-xs text-[#9BA8BA]">Licensing</div>
              <div className="text-lg font-semibold tabular-nums mt-0.5">Perpetual</div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};

interface OnboardingProps {
  userEmail: string;
  onCreated: () => Promise<void>;
}

export const BusinessOnboarding: React.FC<OnboardingProps> = ({ userEmail, onCreated }) => {
  const [name, setName] = useState('');
  const [businessType, setBusinessType] = useState<BusinessType>('full_service');
  const [branchName, setBranchName] = useState('Gulberg III Flagship');
  const [branchCity, setBranchCity] = useState('Lahore');
  const [defaultCurrency, setDefaultCurrency] = useState('PKR');
  const [defaultLanguage, setDefaultLanguage] = useState<SupportedLocale>('en');
  const [taxRatePercent, setTaxRatePercent] = useState('16');
  const [seedDemoCatalog, setSeedDemoCatalog] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Please enter your restaurant or food business name.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await authFetch('/api/organizations', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          businessType,
          country: defaultCurrency === 'PKR' ? 'PK' : 'INTL',
          defaultCurrency,
          defaultLanguage,
          taxRatePercent: Number(taxRatePercent),
          branchName: branchName.trim() || 'Main Branch',
          branchCity: branchCity.trim() || 'Lahore',
          seedDemoCatalog,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Onboarding failed');
      await onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to provision organization');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6F9] dark:bg-[#0B1424] text-slate-900 dark:text-[#F8F7F3] py-10 px-4">
      <div className="max-w-4xl mx-auto rounded-2xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-6 md:p-10">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-white/10">
          <div>
            <div className="text-xs font-medium text-[#B8862D] dark:text-[#D6A64B]">Workspace Setup · {userEmail}</div>
            <h1 className="font-display text-2xl md:text-3xl font-bold mt-1">Configure Your Food Business</h1>
          </div>
          <Building2 className="w-8 h-8 text-[#D6A64B]" />
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-8">
          {error && (
            <div className="rounded-lg border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <div>
            <label className="block text-sm font-medium mb-3">1. Select Business Workflow</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {Object.values(BUSINESS_TYPE_WORKFLOWS).map((wf) => {
                const selected = businessType === wf.id;
                return (
                  <button
                    key={wf.id}
                    type="button"
                    onClick={() => setBusinessType(wf.id)}
                    className={`text-left rounded-xl p-3.5 border transition-colors cursor-pointer ${
                      selected
                        ? 'border-[#D6A64B] bg-[#D6A64B]/10'
                        : 'border-slate-200 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/25 bg-slate-50 dark:bg-[#17263B]/50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold">{wf.label}</span>
                      {selected && <Check className="w-4 h-4 text-[#D6A64B]" />}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-[#9BA8BA] mt-1 leading-relaxed">{wf.description}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-[#9BA8BA] mb-1.5">Business / Brand Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Haveli Gold Kitchen"
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1424] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#D6A64B]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-[#9BA8BA] mb-1.5">Primary Branch Name</label>
              <input
                type="text"
                required
                value={branchName}
                onChange={(e) => setBranchName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1424] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#D6A64B]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-[#9BA8BA] mb-1.5">City</label>
              <input
                type="text"
                value={branchCity}
                onChange={(e) => setBranchCity(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1424] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#D6A64B]"
              />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-[#9BA8BA] mb-1.5">Currency</label>
                <select
                  value={defaultCurrency}
                  onChange={(e) => setDefaultCurrency(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1424] px-2.5 py-2.5 text-sm"
                >
                  <option value="PKR">PKR</option>
                  <option value="USD">USD</option>
                  <option value="AED">AED</option>
                  <option value="SAR">SAR</option>
                  <option value="GBP">GBP</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-[#9BA8BA] mb-1.5">Tax %</label>
                <input
                  type="number"
                  min="0"
                  max="50"
                  step="0.5"
                  value={taxRatePercent}
                  onChange={(e) => setTaxRatePercent(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1424] px-2.5 py-2.5 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-[#9BA8BA] mb-1.5">Language</label>
                <select
                  value={defaultLanguage}
                  onChange={(e) => setDefaultLanguage(e.target.value as SupportedLocale)}
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1424] px-2.5 py-2.5 text-sm"
                >
                  <option value="en">English</option>
                  <option value="ur">اردو</option>
                  <option value="ps">پښتو</option>
                </select>
              </div>
            </div>
          </div>

          <label className="flex items-start gap-3 p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#17263B]/40 cursor-pointer">
            <input
              type="checkbox"
              checked={seedDemoCatalog}
              onChange={(e) => setSeedDemoCatalog(e.target.checked)}
              className="mt-1 h-4 w-4 accent-[#D6A64B]"
            />
            <div>
              <div className="text-sm font-medium">Initialize with Demo Menu, Recipes &amp; Floor Plan</div>
              <div className="text-xs text-slate-500 dark:text-[#9BA8BA] mt-0.5">
                Loads sample Pakistani signature dishes, ingredients, linked recipes, suppliers, and tables (marked as demo catalog; uncheck for an empty production ledger).
              </div>
            </div>
          </label>

          <div className="flex items-center justify-between pt-4 border-t border-slate-200 dark:border-white/10">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-[#9BA8BA]">
              <Globe className="w-4 h-4" />
              <span>Includes Perpetual Core Software License</span>
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#D6A64B] text-[#0B1424] text-sm font-semibold hover:bg-[#c5963e] transition-colors cursor-pointer disabled:opacity-60"
            >
              <Store className="w-4 h-4" />
              <span>{submitting ? 'Provisioning...' : 'Launch RestaurantOS'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
