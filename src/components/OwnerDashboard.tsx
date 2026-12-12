import React, { useEffect, useState } from 'react';
import { AlertTriangle, ArrowUpRight, RefreshCw, TrendingUp } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatDateTime, formatMoney, TRANSLATIONS } from '../shared/localization.ts';
import type { ProfitPulseSummary, SupportedLocale } from '../shared/types.ts';

interface OwnerDashboardProps {
  orgId: string;
  branchId: string;
  currency: string;
  locale: SupportedLocale;
  pendingSyncCount: number;
  isOnline: boolean;
  onSyncNow: () => void;
  onNavigate: (tab: string) => void;
}

export const OwnerDashboard: React.FC<OwnerDashboardProps> = ({
  orgId,
  branchId,
  currency,
  locale,
  pendingSyncCount,
  isOnline,
  onSyncNow,
  onNavigate,
}) => {
  const t = TRANSLATIONS[locale];
  const [dateRange, setDateRange] = useState<'today' | '7d' | '30d' | 'all'>('30d');
  const [loading, setLoading] = useState(true);
  const [profitPulse, setProfitPulse] = useState<ProfitPulseSummary | null>(null);
  const [recentOrders, setRecentOrders] = useState<Array<{
    id: string;
    orderNumber: string;
    channel: string;
    status: string;
    totalAmount: string;
    createdAt: string;
    createdOffline: boolean;
  }>>([]);
  const [lowStock, setLowStock] = useState<Array<{ id: string; name: string; currentStock: string; reorderPoint: string; unit: string }>>([]);
  const [activeKdsCount, setActiveKdsCount] = useState(0);

  const loadData = async () => {
    setLoading(true);
    try {
      const now = new Date();
      let fromParam = '';
      if (dateRange === 'today') {
        const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        fromParam = `&from=${encodeURIComponent(start.toISOString())}`;
      } else if (dateRange === '7d') {
        fromParam = `&from=${encodeURIComponent(new Date(now.getTime() - 7 * 86400_000).toISOString())}`;
      } else if (dateRange === '30d') {
        fromParam = `&from=${encodeURIComponent(new Date(now.getTime() - 30 * 86400_000).toISOString())}`;
      }

      const [ppRes, ordRes, invRes, kdsRes] = await Promise.all([
        authFetch(`/api/organizations/${orgId}/profit-pulse?branchId=${branchId}${fromParam}`, {}, orgId),
        authFetch(`/api/organizations/${orgId}/orders?branchId=${branchId}${fromParam}`, {}, orgId),
        authFetch(`/api/organizations/${orgId}/inventory?branchId=${branchId}`, {}, orgId),
        authFetch(`/api/organizations/${orgId}/kds?branchId=${branchId}`, {}, orgId),
      ]);

      if (ppRes.ok) {
        const ppJson = await ppRes.json();
        setProfitPulse(ppJson.profitPulse);
      }
      if (ordRes.ok) {
        const ordJson = await ordRes.json();
        setRecentOrders(ordJson.orders ?? []);
      }
      if (invRes.ok) {
        const invJson = await invRes.json();
        const ings = (invJson.ingredients ?? []) as Array<{ id: string; name: string; currentStock: string; reorderPoint: string; unit: string }>;
        setLowStock(ings.filter((i) => Number(i.currentStock) <= Number(i.reorderPoint)));
      }
      if (kdsRes.ok) {
        const kdsJson = await kdsRes.json();
        const tickets = (kdsJson.tickets ?? []) as Array<{ status: string }>;
        setActiveKdsCount(tickets.filter((tk) => tk.status === 'queued' || tk.status === 'preparing').length);
      }
    } catch (err) {
      console.error('Dashboard load error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOnline) loadData();
  }, [orgId, branchId, dateRange, isOnline]);

  const maxBranchSales = Math.max(1, ...(profitPulse?.branchProfitability.map((b) => b.netSales) ?? [1]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight">{t.navDashboard}</h2>
          <p className="text-xs text-slate-500 dark:text-[#9BA8BA] mt-1">
            Live branch performance · {isOnline ? t.onlineSynced : t.offlineMode}
            {pendingSyncCount > 0 && ` · ${pendingSyncCount} ${t.pendingSync}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#101C30] border border-slate-200 dark:border-white/10">
            {(['today', '7d', '30d', 'all'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setDateRange(r)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  dateRange === r
                    ? 'bg-white dark:bg-[#17263B] text-slate-900 dark:text-[#D6A64B] shadow-sm'
                    : 'text-slate-600 dark:text-[#9BA8BA] hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {r === 'today' ? 'Today' : r === '7d' ? '7 Days' : r === '30d' ? '30 Days' : 'All Time'}
              </button>
            ))}
          </div>

          {pendingSyncCount > 0 && isOnline && (
            <button
              type="button"
              onClick={onSyncNow}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#D6A64B] text-[#0B1424] text-xs font-semibold cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Sync Queue ({pendingSyncCount})
            </button>
          )}
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        <div className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-4">
          <div className="text-xs text-slate-500 dark:text-[#9BA8BA]">{t.todaysSales}</div>
          <div className="text-xl font-bold tabular-nums font-mono mt-1.5">
            {loading ? '...' : formatMoney(profitPulse?.grossSales ?? 0, currency, locale)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-[#9BA8BA] mt-1">Gross subtotal</div>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-4">
          <div className="text-xs text-slate-500 dark:text-[#9BA8BA]">{t.totalOrders}</div>
          <div className="text-xl font-bold tabular-nums font-mono mt-1.5">
            {loading ? '...' : recentOrders.length}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-[#9BA8BA] mt-1">Active &amp; settled</div>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-4">
          <div className="text-xs text-slate-500 dark:text-[#9BA8BA]">{t.netSales}</div>
          <div className="text-xl font-bold tabular-nums font-mono mt-1.5 text-emerald-600 dark:text-emerald-400">
            {loading ? '...' : formatMoney(profitPulse?.netSales ?? 0, currency, locale)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-[#9BA8BA] mt-1">Excl. tax &amp; refunds</div>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-4">
          <div className="text-xs text-slate-500 dark:text-[#9BA8BA]">{t.recordedExpenses}</div>
          <div className="text-xl font-bold tabular-nums font-mono mt-1.5">
            {loading ? '...' : formatMoney(profitPulse?.recordedOperatingExpenses ?? 0, currency, locale)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-[#9BA8BA] mt-1">Operating ledger</div>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-4">
          <div className="text-xs text-slate-500 dark:text-[#9BA8BA]">{t.operatingProfit}</div>
          <div className="text-xl font-bold tabular-nums font-mono mt-1.5 text-[#B8862D] dark:text-[#D6A64B]">
            {loading ? '...' : formatMoney(profitPulse?.estimatedOperatingProfit ?? 0, currency, locale)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-[#9BA8BA] mt-1">After COGS &amp; OpEx</div>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-4">
          <div className="text-xs text-slate-500 dark:text-[#9BA8BA]">{t.activeKitchenOrders}</div>
          <div className="text-xl font-bold tabular-nums font-mono mt-1.5">{activeKdsCount}</div>
          <button
            type="button"
            onClick={() => onNavigate('kds')}
            className="text-[11px] text-[#B8862D] dark:text-[#D6A64B] hover:underline mt-1 inline-flex items-center gap-0.5 cursor-pointer"
          >
            Open KitchenFlow <ArrowUpRight className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Main Split: Branch Performance & Best Selling Dishes */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold">Branch Performance</h3>
              <p className="text-xs text-slate-500 dark:text-[#9BA8BA]">Net sales vs estimated operating profit</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('profit_pulse')}
              className="text-xs font-medium text-[#B8862D] dark:text-[#D6A64B] hover:underline cursor-pointer"
            >
              Full Profit Pulse
            </button>
          </div>

          {!profitPulse || profitPulse.branchProfitability.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-[#9BA8BA]">
              No branch revenue recorded in this period. Create an order in POS to see live financial tracking.
            </div>
          ) : (
            <div className="space-y-4">
              {profitPulse.branchProfitability.map((b) => {
                const widthPct = Math.max(4, Math.round((b.netSales / maxBranchSales) * 100));
                return (
                  <div key={b.branchId} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium">{b.branchName}</span>
                      <span className="font-mono tabular-nums text-slate-600 dark:text-[#9BA8BA]">
                        Net {formatMoney(b.netSales, currency, locale)} · Est. Profit {formatMoney(b.estimatedOperatingProfit, currency, locale)}
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-[#17263B] overflow-hidden">
                      <div className="h-full bg-[#D6A64B] rounded-full" style={{ width: `${widthPct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold">Best-Selling Dishes</h3>
            <TrendingUp className="w-4 h-4 text-[#D6A64B]" />
          </div>

          {!profitPulse || profitPulse.productProfitability.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-[#9BA8BA]">
              No dishes sold yet for this timeframe.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/5">
              {profitPulse.productProfitability.slice(0, 5).map((p) => (
                <div key={p.productId} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <div className="font-medium truncate">{p.productName}</div>
                    <div className="text-xs text-slate-500 dark:text-[#9BA8BA] tabular-nums">
                      {p.unitsSold} sold · {p.marginPercent}% margin
                    </div>
                  </div>
                  <div className="font-mono tabular-nums text-xs font-semibold shrink-0">
                    {formatMoney(p.netRevenue, currency, locale)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Split: Low-Stock Ingredients & Recent Transactions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold">{t.lowStockAlerts}</h3>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs text-[#B8862D] dark:text-[#D6A64B] hover:underline cursor-pointer"
            >
              Manage Stock
            </button>
          </div>
          {lowStock.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500 dark:text-[#9BA8BA]">
              All tracked ingredients are above reorder thresholds.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/5">
              {lowStock.slice(0, 6).map((ing) => (
                <div key={ing.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                    <span className="truncate">{ing.name}</span>
                  </div>
                  <span className="font-mono tabular-nums text-xs text-amber-600 dark:text-amber-400 shrink-0">
                    {Number(ing.currentStock).toFixed(2)} / {Number(ing.reorderPoint).toFixed(2)} {ing.unit}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold">Recent Transactions</h3>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="text-xs text-[#B8862D] dark:text-[#D6A64B] hover:underline cursor-pointer"
            >
              View All Orders
            </button>
          </div>
          {recentOrders.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500 dark:text-[#9BA8BA]">
              No recent orders. Launch Point of Sale to process your first order.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-[#9BA8BA]">
                    <th className="py-2 font-medium">Order</th>
                    <th className="py-2 font-medium">Channel</th>
                    <th className="py-2 font-medium">Status</th>
                    <th className="py-2 font-medium">Time</th>
                    <th className="py-2 font-medium text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                  {recentOrders.slice(0, 7).map((o) => (
                    <tr key={o.id} className="hover:bg-slate-50 dark:hover:bg-[#17263B]/40">
                      <td className="py-2.5 font-mono font-medium">
                        {o.orderNumber}
                        {o.createdOffline && ' · Offline'}
                      </td>
                      <td className="py-2.5 capitalize text-slate-600 dark:text-[#9BA8BA]">{o.channel.replace('_', ' ')}</td>
                      <td className="py-2.5 capitalize">{o.status}</td>
                      <td className="py-2.5 text-slate-500 dark:text-[#9BA8BA]">{formatDateTime(o.createdAt, locale)}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums font-semibold">
                        {formatMoney(o.totalAmount, currency, locale)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
