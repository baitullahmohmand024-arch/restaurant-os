import React, { useEffect, useMemo, useState } from 'react';
import { Clock, Flame, History, Printer, RotateCcw, Search, Undo2 } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { getOfflineOrders, type OfflineOrderRecord } from '../lib/offlineDb.ts';
import { formatDateTime, formatMoney } from '../shared/localization.ts';
import type { OrderStatus, SupportedLocale } from '../shared/types.ts';

interface OrderRecord {
  id: string;
  orderNumber: string;
  channel: string;
  status: OrderStatus;
  totalAmount: string;
  paidAmount: string;
  currency: string;
  customerName?: string | null;
  cancellationReason?: string | null;
  createdOffline?: boolean;
  createdAt: string;
  items: Array<{ id: string; productName: string; quantity: number; lineTotal: string; station: string }>;
  history: Array<{ id: string; previousStatus: string | null; newStatus: string; reason: string | null; createdAt: string }>;
}

interface KdsTicket {
  id: string;
  orderId: string;
  orderNumber: string;
  channel: string;
  stationCode: string;
  status: string;
  startedAt: string;
  readyAt: string | null;
  orderNotes: string | null;
  items: Array<{
    id: string;
    productName: string;
    variantName: string | null;
    quantity: number;
    status: string;
    notes: string | null;
  }>;
}

export const OrdersManager: React.FC<{
  orgId: string;
  branchId: string;
  currency: string;
  locale: SupportedLocale;
  isOnline: boolean;
}> = ({ orgId, branchId, currency, locale, isOnline }) => {
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [offlineOrders, setOfflineOrders] = useState<OfflineOrderRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);
  const [refundReason, setRefundReason] = useState('');
  const [refundAmount, setRefundAmount] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [receiptLines, setReceiptLines] = useState<string[] | null>(null);

  const loadOrders = async () => {
    const local = await getOfflineOrders(orgId);
    setOfflineOrders(local.filter((l) => !l.synced));
    if (!isOnline) return;
    try {
      const res = await authFetch(`/api/organizations/${orgId}/orders?branchId=${branchId}&status=${statusFilter}`, {}, orgId);
      if (res.ok) {
        const data = await res.json();
        setOrders(data.orders ?? []);
      }
    } catch (err) {
      console.error('Load orders failed:', err);
    }
  };

  useEffect(() => {
    loadOrders();
  }, [orgId, branchId, statusFilter, isOnline]);

  const updateStatus = async (orderId: string, status: OrderStatus, reason?: string) => {
    const res = await authFetch(
      `/api/organizations/${orgId}/orders/${orderId}/status`,
      { method: 'PATCH', body: JSON.stringify({ status, reason }) },
      orgId,
    );
    if (res.ok) {
      await loadOrders();
      setSelectedOrder(null);
      setCancelReason('');
    }
  };

  const issueRefund = async (orderId: string) => {
    if (!refundAmount || !refundReason.trim()) return;
    const res = await authFetch(
      `/api/organizations/${orgId}/orders/${orderId}/refunds`,
      { method: 'POST', body: JSON.stringify({ amount: Number(refundAmount), reason: refundReason.trim() }) },
      orgId,
    );
    if (res.ok) {
      setRefundAmount('');
      setRefundReason('');
      await loadOrders();
      setSelectedOrder(null);
    }
  };

  const viewReceipt = async (orderId: string) => {
    const res = await authFetch(`/api/organizations/${orgId}/orders/${orderId}/receipt`, {}, orgId);
    if (res.ok) {
      const data = await res.json();
      setReceiptLines(data.textLines ?? []);
    }
  };

  const filtered = orders.filter((o) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return o.orderNumber.toLowerCase().includes(q) || (o.customerName ?? '').toLowerCase().includes(q);
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold">Order Management</h2>
          <p className="text-xs text-slate-500 dark:text-[#9BA8BA]">
            Complete order lifecycle, audit trail, cancellations &amp; partial/full refunds
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search order # or guest..."
              className="pl-9 pr-3 py-2 rounded-lg bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 text-xs"
            />
          </div>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#101C30] border border-slate-200 dark:border-white/10">
            {(['all', 'new', 'accepted', 'preparing', 'ready', 'completed', 'cancelled'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium capitalize cursor-pointer ${
                  statusFilter === st ? 'bg-[#D6A64B] text-[#0B1424]' : 'text-slate-600 dark:text-[#9BA8BA]'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>
      </div>

      {offlineOrders.length > 0 && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-950/20 p-4">
          <div className="text-xs font-semibold text-amber-800 dark:text-amber-300">
            Local Offline Orders Awaiting Synchronization ({offlineOrders.length})
          </div>
          <div className="mt-2 grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {offlineOrders.map((oo) => (
              <div key={oo.id} className="rounded-lg bg-white dark:bg-[#101C30] border border-amber-200 dark:border-white/10 p-3 text-xs">
                <div className="font-mono font-semibold">{oo.orderNumber}</div>
                <div className="text-slate-500 dark:text-[#9BA8BA] mt-0.5">
                  {oo.channel} · {formatMoney(oo.totalAmount, currency, locale)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-[#9BA8BA]">
              <th className="p-3.5 font-medium">Order #</th>
              <th className="p-3.5 font-medium">Channel &amp; Guest</th>
              <th className="p-3.5 font-medium">Items</th>
              <th className="p-3.5 font-medium">Status</th>
              <th className="p-3.5 font-medium">Created</th>
              <th className="p-3.5 font-medium text-right">Total / Paid</th>
              <th className="p-3.5 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-white/5">
            {filtered.map((o) => (
              <tr key={o.id} className="hover:bg-slate-50 dark:hover:bg-[#17263B]/40">
                <td className="p-3.5 font-mono font-semibold">
                  {o.orderNumber}
                  {o.createdOffline && <span className="text-[10px] text-amber-500 block">Synced Offline</span>}
                </td>
                <td className="p-3.5">
                  <div className="capitalize font-medium">{o.channel.replace('_', ' ')}</div>
                  <div className="text-[11px] text-slate-500 dark:text-[#9BA8BA]">{o.customerName || 'Walk-in Guest'}</div>
                </td>
                <td className="p-3.5 text-slate-600 dark:text-[#9BA8BA]">
                  {o.items.map((i) => `${i.quantity}x ${i.productName}`).join(', ')}
                </td>
                <td className="p-3.5 capitalize font-medium">{o.status}</td>
                <td className="p-3.5 text-slate-500 dark:text-[#9BA8BA]">{formatDateTime(o.createdAt, locale)}</td>
                <td className="p-3.5 text-right font-mono tabular-nums">
                  <div className="font-semibold">{formatMoney(o.totalAmount, currency, locale)}</div>
                  <div className="text-[11px] text-slate-500 dark:text-[#9BA8BA]">Paid {formatMoney(o.paidAmount, currency, locale)}</div>
                </td>
                <td className="p-3.5 text-right space-x-2 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => viewReceipt(o.id)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 hover:border-[#D6A64B] cursor-pointer"
                    title="Receipt"
                  >
                    <Printer className="w-3.5 h-3.5 inline" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedOrder(o);
                      setRefundAmount(o.paidAmount);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-[#17263B] text-[#D6A64B] border border-[#D6A64B]/30 text-xs font-medium cursor-pointer"
                  >
                    Manage
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length === 0 && (
          <div className="py-12 text-center text-sm text-slate-500 dark:text-[#9BA8BA]">No orders match the active filters.</div>
        )}
      </div>

      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">Order {selectedOrder.orderNumber}</h3>
              <button type="button" onClick={() => setSelectedOrder(null)} className="text-xs text-slate-500 hover:text-white cursor-pointer">
                Close
              </button>
            </div>

            <div>
              <div className="text-xs font-medium text-slate-500 dark:text-[#9BA8BA] mb-2">Advance Order Status</div>
              <div className="flex flex-wrap gap-2">
                {(['accepted', 'preparing', 'ready', 'completed'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => updateStatus(selectedOrder.id, st)}
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-white/15 text-xs font-medium capitalize hover:border-[#D6A64B] cursor-pointer"
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {selectedOrder.status !== 'completed' && selectedOrder.status !== 'cancelled' && (
              <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-2">
                <div className="text-xs font-medium text-red-500">Cancel Order (Audit Required)</div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    placeholder="Cancellation reason..."
                    className="flex-1 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => updateStatus(selectedOrder.id, 'cancelled', cancelReason || 'Customer requested cancellation')}
                    className="px-3 py-2 rounded-lg bg-red-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    Cancel Order
                  </button>
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-2">
              <div className="text-xs font-medium flex items-center gap-1.5">
                <Undo2 className="w-3.5 h-3.5 text-[#D6A64B]" /> Issue Refund (Append-Only Ledger)
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="number"
                  value={refundAmount}
                  onChange={(e) => setRefundAmount(e.target.value)}
                  placeholder="Amount"
                  className="col-span-1 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs font-mono"
                />
                <input
                  type="text"
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  placeholder="Reason (e.g. Wrong dish)"
                  className="col-span-2 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs"
                />
              </div>
              <button
                type="button"
                onClick={() => issueRefund(selectedOrder.id)}
                className="w-full py-2.5 rounded-lg bg-[#D6A64B] text-[#0B1424] text-xs font-semibold cursor-pointer"
              >
                Record Authorized Refund
              </button>
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-white/10">
              <div className="text-xs font-medium flex items-center gap-1.5 mb-2">
                <History className="w-3.5 h-3.5" /> Status Audit History
              </div>
              <div className="space-y-1.5 text-xs text-slate-600 dark:text-[#9BA8BA]">
                {selectedOrder.history.map((h) => (
                  <div key={h.id} className="flex justify-between">
                    <span>
                      {h.previousStatus ? `${h.previousStatus} → ` : ''}
                      <strong className="text-slate-900 dark:text-[#F8F7F3] capitalize">{h.newStatus}</strong>
                      {h.reason ? ` (${h.reason})` : ''}
                    </span>
                    <span className="font-mono">{formatDateTime(h.createdAt, locale)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {receiptLines && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white text-slate-900 p-6 space-y-4">
            <pre className="font-mono text-[11px] leading-relaxed whitespace-pre-wrap bg-slate-50 p-3 rounded-lg border">
              {receiptLines.join('\n')}
            </pre>
            <div className="flex gap-2 no-print">
              <button type="button" onClick={() => window.print()} className="flex-1 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer">
                Print ESC/POS
              </button>
              <button type="button" onClick={() => setReceiptLines(null)} className="flex-1 py-2 rounded-lg border text-xs font-semibold cursor-pointer">
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const KitchenDisplaySystem: React.FC<{ orgId: string; branchId: string }> = ({ orgId, branchId }) => {
  const [tickets, setTickets] = useState<KdsTicket[]>([]);
  const [stationFilter, setStationFilter] = useState<string>('all');
  const [nowMs, setNowMs] = useState(Date.now());

  const loadTickets = async () => {
    try {
      const res = await authFetch(`/api/organizations/${orgId}/kds?branchId=${branchId}`, {}, orgId);
      if (res.ok) {
        const data = await res.json();
        setTickets(data.tickets ?? []);
      }
    } catch (err) {
      console.error('KDS load error:', err);
    }
  };

  useEffect(() => {
    loadTickets();
    const poll = setInterval(loadTickets, 8000);
    const tick = setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      clearInterval(poll);
      clearInterval(tick);
    };
  }, [orgId, branchId]);

  const toggleItemStatus = async (ticketId: string, itemId: string, nextStatus: string) => {
    const res = await authFetch(
      `/api/organizations/${orgId}/kds/tickets/${ticketId}/items/${itemId}`,
      { method: 'PATCH', body: JSON.stringify({ status: nextStatus }) },
      orgId,
    );
    if (res.ok) loadTickets();
  };

  const activeTickets = tickets.filter((t) => {
    if (stationFilter !== 'all' && t.stationCode !== stationFilter) return false;
    return true;
  });

  const avgPrepMin = useMemo(() => {
    const completed = tickets.filter((t) => t.readyAt);
    if (completed.length === 0) return 0;
    const totalMin = completed.reduce(
      (acc, t) => acc + (new Date(t.readyAt!).getTime() - new Date(t.startedAt).getTime()) / 60_000,
      0,
    );
    return Math.round(totalMin / completed.length);
  }, [tickets]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold flex items-center gap-2">
            <Flame className="w-6 h-6 text-[#D6A64B]" /> KitchenFlow Display System
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#9BA8BA] mt-1 tabular-nums">
            Station routing · Avg Ticket Time: {avgPrepMin} min · Delayed threshold: 12 min
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#101C30] border border-slate-200 dark:border-white/10">
            {(['all', 'grill', 'drinks', 'bakery', 'packing'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStationFilter(st)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold capitalize cursor-pointer ${
                  stationFilter === st ? 'bg-[#D6A64B] text-[#0B1424]' : 'text-slate-600 dark:text-[#9BA8BA]'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={loadTickets}
            className="p-2 rounded-lg border border-slate-200 dark:border-white/15 hover:border-[#D6A64B] cursor-pointer"
            aria-label="Refresh KDS"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {activeTickets.length === 0 ? (
        <div className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 py-16 text-center text-sm text-slate-500 dark:text-[#9BA8BA]">
          No kitchen tickets at this station. New POS &amp; QR orders route here automatically.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {activeTickets.map((tk) => {
            const elapsedSec = Math.max(0, Math.floor((nowMs - new Date(tk.startedAt).getTime()) / 1000));
            const mins = Math.floor(elapsedSec / 60);
            const secs = elapsedSec % 60;
            const isDelayed = mins >= 12 && tk.status !== 'ready';

            return (
              <div
                key={tk.id}
                className={`rounded-xl border p-4 space-y-3 bg-white dark:bg-[#101C30] ${
                  isDelayed
                    ? 'border-red-500/60'
                    : tk.status === 'ready'
                      ? 'border-emerald-500/40 opacity-75'
                      : 'border-slate-200 dark:border-white/10'
                }`}
              >
                <div className="flex items-center justify-between pb-2.5 border-b border-slate-200 dark:border-white/10">
                  <div>
                    <div className="font-mono text-sm font-bold">{tk.orderNumber}</div>
                    <div className="text-[11px] text-slate-500 dark:text-[#9BA8BA] capitalize">
                      {tk.stationCode} Station · {tk.channel.replace('_', ' ')}
                    </div>
                  </div>
                  <div className={`flex items-center gap-1.5 font-mono tabular-nums text-xs font-bold ${isDelayed ? 'text-red-500' : 'text-[#D6A64B]'}`}>
                    <Clock className="w-3.5 h-3.5" />
                    <span>
                      {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
                    </span>
                    {isDelayed && <span>DELAYED</span>}
                  </div>
                </div>

                <div className="space-y-2">
                  {tk.items.map((it) => (
                    <div key={it.id} className="flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold">
                          {it.quantity}x {it.productName} {it.variantName ? `(${it.variantName})` : ''}
                        </div>
                        {it.notes && <div className="text-[11px] text-amber-500">Note: {it.notes}</div>}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          toggleItemStatus(
                            tk.id,
                            it.id,
                            it.status === 'queued' ? 'preparing' : it.status === 'preparing' ? 'ready' : 'queued',
                          )
                        }
                        className={`px-3 py-1.5 rounded-lg font-semibold capitalize shrink-0 cursor-pointer min-h-[36px] ${
                          it.status === 'ready'
                            ? 'bg-emerald-600 text-white'
                            : it.status === 'preparing'
                              ? 'bg-[#D6A64B] text-[#0B1424]'
                              : 'bg-slate-200 dark:bg-[#17263B] text-slate-800 dark:text-[#F8F7F3]'
                        }`}
                      >
                        {it.status}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
