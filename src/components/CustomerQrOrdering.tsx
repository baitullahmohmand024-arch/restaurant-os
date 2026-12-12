import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { CheckCircle2, ExternalLink, Minus, Plus, QrCode, ShoppingBag, UtensilsCrossed } from 'lucide-react';
import { formatMoney } from '../shared/localization.ts';

interface QrMenuData {
  restaurant: { id: string; name: string; slug: string; currency: string; taxRatePercent: string };
  branch: { id: string; name: string; city: string | null };
  categories: Array<{ id: string; name: string }>;
  products: Array<{ id: string; categoryId: string | null; name: string; description: string | null; price: string; imageUrl: string | null }>;
  modifiers: Array<{ id: string; name: string; price: string }>;
}

export const CustomerQrPortal: React.FC<{ orgSlug: string; branchId: string; isStandalonePublic?: boolean }> = ({
  orgSlug,
  branchId,
  isStandalonePublic = false,
}) => {
  const [data, setData] = useState<QrMenuData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [tableNote, setTableNote] = useState('');
  const [submittedOrder, setSubmittedOrder] = useState<{ id: string; orderNumber: string; status: string; totalAmount: string } | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const qrUrl = `${window.location.origin}/?qr=${encodeURIComponent(orgSlug)}&branch=${encodeURIComponent(branchId)}`;

  useEffect(() => {
    QRCode.toDataURL(qrUrl, { width: 220, margin: 1 }).then(setQrDataUrl).catch(() => {});
  }, [qrUrl]);

  useEffect(() => {
    fetch(`/api/public/qr/${encodeURIComponent(orgSlug)}/${encodeURIComponent(branchId)}`)
      .then((r) => r.json())
      .then((json) => {
        if (json.error) setError(json.error);
        else setData(json);
      })
      .catch(() => setError('Remote QR ordering requires an active internet connection.'));
  }, [orgSlug, branchId]);

  useEffect(() => {
    if (!submittedOrder) return;
    const poll = setInterval(async () => {
      const r = await fetch(`/api/public/qr/orders/${submittedOrder.id}`);
      if (r.ok) {
        const j = await r.json();
        if (j.order) setSubmittedOrder(j.order);
      }
    }, 6000);
    return () => clearInterval(poll);
  }, [submittedOrder?.id]);

  const submitQrOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const items = Object.entries(cart)
      .filter(([, q]) => q > 0)
      .map(([productId, quantity]) => ({ productId, quantity, modifierIds: [] }));
    if (items.length === 0) return;

    const res = await fetch(`/api/public/qr/${encodeURIComponent(orgSlug)}/${encodeURIComponent(branchId)}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerName: guestName || 'QR Guest',
        customerPhone: guestPhone || undefined,
        notes: tableNote || undefined,
        idempotencyKey: crypto.randomUUID(),
        items,
      }),
    });
    const json = await res.json();
    if (res.ok && json.order) {
      setSubmittedOrder(json.order);
      setCart({});
    }
  };

  if (error) {
    return (
      <div className="rounded-xl border border-amber-400/40 bg-amber-50 dark:bg-amber-950/20 p-6 text-sm text-amber-800 dark:text-amber-300">
        {error}
      </div>
    );
  }

  if (!data) return <div className="py-10 text-center text-sm text-slate-500">Loading digital QR menu...</div>;

  const totalItems = Object.values(cart).reduce((a, b) => a + b, 0);
  const subtotal = data.products.reduce((acc, p) => acc + (cart[p.id] ?? 0) * Number(p.price), 0);

  return (
    <div className={isStandalonePublic ? 'min-h-screen bg-[#0B1424] text-[#F8F7F3] pb-24' : 'space-y-6'}>
      {!isStandalonePublic && (
        <div className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-5 flex flex-wrap items-center justify-between gap-6">
          <div className="space-y-1.5 max-w-xl">
            <h2 className="font-display text-xl font-bold flex items-center gap-2"><QrCode className="w-5 h-5 text-[#D6A64B]" /> Customer QR Ordering Portal</h2>
            <p className="text-xs text-slate-500 dark:text-[#9BA8BA]">
              Guests scan this table QR code on their phone to browse your live menu, customize orders, and track kitchen status. Remote QR ordering requires cloud connectivity.
            </p>
            <a href={qrUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D6A64B] hover:underline pt-1">
              Open Standalone Guest View <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
          {qrDataUrl && (
            <div className="bg-white p-2.5 rounded-xl border border-slate-200 shrink-0">
              <img src={qrDataUrl} alt="Scannable Restaurant QR Code" className="w-28 h-28" />
            </div>
          )}
        </div>
      )}

      <div className="max-w-3xl mx-auto p-4 space-y-6">
        <div className="rounded-2xl bg-[#101C30] border border-white/10 p-5 text-[#F8F7F3]">
          <div className="text-xs text-[#D6A64B] font-medium">Digital Table Menu</div>
          <h3 className="font-display text-2xl font-bold mt-0.5">{data.restaurant.name}</h3>
          <div className="text-xs text-[#9BA8BA] mt-1">{data.branch.name} · {data.branch.city}</div>
        </div>

        {submittedOrder && (
          <div className="rounded-2xl border border-emerald-500/40 bg-emerald-950/30 p-5 text-[#F8F7F3] space-y-2">
            <div className="flex items-center gap-2 font-semibold text-emerald-400">
              <CheckCircle2 className="w-5 h-5" /> Order Received · {submittedOrder.orderNumber}
            </div>
            <div className="text-sm">
              Current Kitchen Status: <strong className="uppercase text-[#D6A64B]">{submittedOrder.status}</strong>
            </div>
            <div className="text-xs text-[#9BA8BA] font-mono">
              Total: {formatMoney(submittedOrder.totalAmount, data.restaurant.currency)}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {data.products.map((p) => {
            const qty = cart[p.id] ?? 0;
            return (
              <div key={p.id} className="rounded-2xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 overflow-hidden flex flex-col">
                <div className="aspect-[4/3] bg-[#17263B]">
                  {p.imageUrl ? (
                    <img src={p.imageUrl} alt={p.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[#9BA8BA]">
                      <UtensilsCrossed className="w-7 h-7 opacity-40" />
                    </div>
                  )}
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <div className="font-semibold text-sm">{p.name}</div>
                    {p.description && <p className="text-xs text-slate-500 dark:text-[#9BA8BA] mt-1 line-clamp-2">{p.description}</p>}
                  </div>
                  <div className="flex items-center justify-between pt-2">
                    <span className="font-mono font-bold text-sm text-[#D6A64B]">
                      {formatMoney(p.price, data.restaurant.currency)}
                    </span>
                    <div className="flex items-center gap-2">
                      {qty > 0 && (
                        <>
                          <button type="button" onClick={() => setCart((c) => ({ ...c, [p.id]: Math.max(0, qty - 1) }))} className="w-9 h-9 rounded-lg border border-slate-300 dark:border-white/15 flex items-center justify-center cursor-pointer">
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="font-mono text-sm font-bold">{qty}</span>
                        </>
                      )}
                      <button type="button" onClick={() => setCart((c) => ({ ...c, [p.id]: qty + 1 }))} className="w-9 h-9 rounded-lg bg-[#D6A64B] text-[#0B1424] flex items-center justify-center cursor-pointer">
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {totalItems > 0 && (
          <form onSubmit={submitQrOrder} className="rounded-2xl bg-white dark:bg-[#101C30] border border-[#D6A64B]/50 p-5 space-y-3">
            <div className="flex items-center justify-between font-semibold text-sm">
              <span className="flex items-center gap-2"><ShoppingBag className="w-4 h-4 text-[#D6A64B]" /> Your Order ({totalItems} items)</span>
              <span className="font-mono text-[#D6A64B]">{formatMoney(subtotal, data.restaurant.currency)} + tax</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input type="text" value={guestName} onChange={(e) => setGuestName(e.target.value)} placeholder="Your Name" className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs" />
              <input type="text" value={guestPhone} onChange={(e) => setGuestPhone(e.target.value)} placeholder="Phone (optional)" className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs" />
              <input type="text" value={tableNote} onChange={(e) => setTableNote(e.target.value)} placeholder="Table # / Note" className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs" />
            </div>
            <button type="submit" className="w-full py-3 rounded-xl bg-[#D6A64B] text-[#0B1424] text-sm font-semibold cursor-pointer">
              Place Order to Kitchen
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
