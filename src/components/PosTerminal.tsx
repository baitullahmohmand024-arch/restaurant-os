import React, { useEffect, useMemo, useState } from 'react';
import { Check, CreditCard, Minus, Plus, Printer, Search, Split, Trash2, UtensilsCrossed, WifiOff } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { enqueueSyncItem, getOrCreateDeviceFingerprint, loadOrgSnapshot, saveOfflineOrder, saveOrgSnapshot } from '../lib/offlineDb.ts';
import { formatMoney, TRANSLATIONS } from '../shared/localization.ts';
import type { OrderChannel, PaymentMethod, SupportedLocale } from '../shared/types.ts';

interface MenuCategory {
  id: string;
  name: string;
  nameUr?: string | null;
}

interface ProductVariant {
  id: string;
  productId: string;
  name: string;
  priceDelta: string;
  isDefault: boolean;
}

interface ModifierItem {
  id: string;
  name: string;
  price: string;
}

interface ProductItem {
  id: string;
  categoryId: string | null;
  name: string;
  nameUr?: string | null;
  price: string;
  promotionalPrice?: string | null;
  imageUrl?: string | null;
  station: string;
  isAvailable: boolean;
  guardianStatus: string;
}

interface TableItem {
  id: string;
  tableNumber: string;
  zone: string;
  capacity: number;
  status: string;
}

interface CartLine {
  lineKey: string;
  product: ProductItem;
  variant?: ProductVariant;
  modifiers: ModifierItem[];
  quantity: number;
  notes?: string;
}

interface PosTerminalProps {
  orgId: string;
  orgName: string;
  branchId: string;
  branchName: string;
  taxRatePercent: number;
  currency: string;
  locale: SupportedLocale;
  isOnline: boolean;
  onOrderCreated: () => void;
}

export const PosTerminal: React.FC<PosTerminalProps> = ({
  orgId,
  orgName,
  branchId,
  branchName,
  taxRatePercent,
  currency,
  locale,
  isOnline,
  onOrderCreated,
}) => {
  const t = TRANSLATIONS[locale];
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [variants, setVariants] = useState<ProductVariant[]>([]);
  const [modifiers, setModifiers] = useState<ModifierItem[]>([]);
  const [tables, setTables] = useState<TableItem[]>([]);

  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [channel, setChannel] = useState<OrderChannel>('dine_in');
  const [selectedTableId, setSelectedTableId] = useState<string>('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [discountAmount, setDiscountAmount] = useState<string>('0');
  const [cart, setCart] = useState<CartLine[]>([]);

  // Product customization modal
  const [customizingProduct, setCustomizingProduct] = useState<ProductItem | null>(null);
  const [chosenVariantId, setChosenVariantId] = useState<string>('');
  const [chosenModifiers, setChosenModifiers] = useState<string[]>([]);
  const [itemNote, setItemNote] = useState('');

  // Split & Payment modal
  const [showCheckout, setShowCheckout] = useState(false);
  const [paymentLines, setPaymentLines] = useState<Array<{ method: PaymentMethod; amount: number; reference?: string }>>([]);
  const [submitting, setSubmitting] = useState(false);
  const [receiptPreview, setReceiptPreview] = useState<{ orderNumber: string; lines: string[] } | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  useEffect(() => {
    const loadCatalog = async () => {
      try {
        if (isOnline) {
          const [menuRes, tblRes] = await Promise.all([
            authFetch(`/api/organizations/${orgId}/menu`, {}, orgId),
            authFetch(`/api/organizations/${orgId}/tables?branchId=${branchId}`, {}, orgId),
          ]);
          if (menuRes.ok) {
            const m = await menuRes.json();
            setCategories(m.categories ?? []);
            setProducts(m.products ?? []);
            setVariants(m.variants ?? []);
            setModifiers(m.modifiers ?? []);
            const tbls = tblRes.ok ? (await tblRes.json()).tables ?? [] : [];
            setTables(tbls);
            await saveOrgSnapshot({
              organizationId: orgId,
              updatedAt: new Date().toISOString(),
              menu: m,
              ingredients: [],
              tables: tbls,
            });
            return;
          }
        }
      } catch (err) {
        console.warn('Online catalog load failed, falling back to IndexedDB snapshot:', err);
      }

      const snap = await loadOrgSnapshot(orgId);
      if (snap?.menu) {
        const m = snap.menu as {
          categories?: MenuCategory[];
          products?: ProductItem[];
          variants?: ProductVariant[];
          modifiers?: ModifierItem[];
        };
        setCategories(m.categories ?? []);
        setProducts(m.products ?? []);
        setVariants(m.variants ?? []);
        setModifiers(m.modifiers ?? []);
        setTables((snap.tables as TableItem[]) ?? []);
      }
    };
    loadCatalog();
  }, [orgId, branchId, isOnline]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (selectedCategory !== 'all' && p.categoryId !== selectedCategory) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return p.name.toLowerCase().includes(q) || (p.nameUr ?? '').includes(q);
      }
      return true;
    });
  }, [products, selectedCategory, search]);

  const openProductModal = (prod: ProductItem) => {
    if (!prod.isAvailable) return;
    const prodVariants = variants.filter((v) => v.productId === prod.id);
    if (prodVariants.length === 0 && modifiers.length === 0) {
      addToCart(prod, undefined, [], '');
      return;
    }
    const defVar = prodVariants.find((v) => v.isDefault) ?? prodVariants[0];
    setCustomizingProduct(prod);
    setChosenVariantId(defVar?.id ?? '');
    setChosenModifiers([]);
    setItemNote('');
  };

  const addToCart = (prod: ProductItem, variant?: ProductVariant, mods: ModifierItem[] = [], notes = '') => {
    const lineKey = `${prod.id}:${variant?.id ?? 'base'}:${mods.map((m) => m.id).sort().join(',')}:${notes}`;
    setCart((prev) => {
      const existing = prev.find((l) => l.lineKey === lineKey);
      if (existing) {
        return prev.map((l) => (l.lineKey === lineKey ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [...prev, { lineKey, product: prod, variant, modifiers: mods, quantity: 1, notes }];
    });
  };

  const getLineUnitPrice = (line: CartLine) => {
    const base = Number(line.product.promotionalPrice ?? line.product.price);
    const vDelta = line.variant ? Number(line.variant.priceDelta) : 0;
    const mSum = line.modifiers.reduce((acc, m) => acc + Number(m.price), 0);
    return Math.max(0, base + vDelta + mSum);
  };

  const subtotal = cart.reduce((acc, line) => acc + getLineUnitPrice(line) * line.quantity, 0);
  const discount = Math.min(subtotal, Math.max(0, Number(discountAmount) || 0));
  const taxable = Math.max(0, subtotal - discount);
  const tax = (taxable * taxRatePercent) / 100;
  const total = taxable + tax;

  const openCheckoutModal = () => {
    setPaymentLines([{ method: 'cash', amount: Number(total.toFixed(2)) }]);
    setShowCheckout(true);
  };

  const handleSplitEqual = (ways: number) => {
    const perWay = Number((total / ways).toFixed(2));
    const lines = Array.from({ length: ways }, (_, idx) => ({
      method: (idx === 0 ? 'cash' : 'card') as PaymentMethod,
      amount: idx === ways - 1 ? Number((total - perWay * (ways - 1)).toFixed(2)) : perWay,
    }));
    setPaymentLines(lines);
  };

  const handleFinalizeOrder = async () => {
    if (cart.length === 0) return;
    setSubmitting(true);
    setFeedbackMsg(null);
    const orderId = crypto.randomUUID();
    const idempotencyKey = crypto.randomUUID();
    const deviceId = await getOrCreateDeviceFingerprint();

    const payload = {
      id: orderId,
      branchId,
      channel,
      tableId: channel === 'dine_in' && selectedTableId ? selectedTableId : null,
      customerName: customerName.trim() || undefined,
      customerPhone: customerPhone.trim() || undefined,
      discountAmount: discount,
      idempotencyKey,
      createdOffline: !isOnline,
      items: cart.map((l) => ({
        productId: l.product.id,
        variantId: l.variant?.id ?? null,
        quantity: l.quantity,
        notes: l.notes || undefined,
        modifierIds: l.modifiers.map((m) => m.id),
      })),
      payments: paymentLines.filter((p) => p.amount > 0),
    };

    const buildLocalReceipt = (orderNumber: string) => {
      const lines = [
        orgName.toUpperCase(),
        branchName,
        `Order: ${orderNumber} (${channel.toUpperCase()})`,
        '----------------------------------',
        ...cart.map((l) => `${l.quantity}x ${l.product.name} — ${formatMoney(getLineUnitPrice(l) * l.quantity, currency, locale)}`),
        '----------------------------------',
        `Subtotal: ${formatMoney(subtotal, currency, locale)}`,
        `Discount: -${formatMoney(discount, currency, locale)}`,
        `Tax (${taxRatePercent}%): ${formatMoney(tax, currency, locale)}`,
        `TOTAL: ${formatMoney(total, currency, locale)}`,
      ];
      setReceiptPreview({ orderNumber, lines });
    };

    try {
      if (isOnline) {
        const res = await authFetch(
          `/api/organizations/${orgId}/orders`,
          { method: 'POST', body: JSON.stringify(payload) },
          orgId,
        );
        if (res.ok) {
          const data = await res.json();
          buildLocalReceipt(data.order.orderNumber);
          setCart([]);
          setDiscountAmount('0');
          setShowCheckout(false);
          setFeedbackMsg(`Order ${data.order.orderNumber} finalized & sent to KitchenFlow.`);
          onOrderCreated();
          setSubmitting(false);
          return;
        }
      }
      throw new Error('Offline or unreachable');
    } catch {
      // Offline-first fallback: persist order in IndexedDB + durable sync queue
      const offlineOrderNum = `OFF-${Date.now().toString().slice(-5)}`;
      await saveOfflineOrder({
        id: orderId,
        idempotencyKey,
        organizationId: orgId,
        branchId,
        orderNumber: offlineOrderNum,
        channel,
        status: 'accepted',
        tableId: payload.tableId,
        customerName: payload.customerName,
        customerPhone: payload.customerPhone,
        subtotal: subtotal.toFixed(2),
        discountAmount: discount.toFixed(2),
        taxAmount: tax.toFixed(2),
        totalAmount: total.toFixed(2),
        paidAmount: paymentLines.reduce((a, b) => a + b.amount, 0).toFixed(2),
        currency,
        createdOffline: true,
        synced: false,
        createdAt: new Date().toISOString(),
        items: cart.map((l) => ({
          productId: l.product.id,
          productName: l.product.name,
          quantity: l.quantity,
          unitPrice: getLineUnitPrice(l).toFixed(2),
          lineTotal: (getLineUnitPrice(l) * l.quantity).toFixed(2),
          station: l.product.station,
          notes: l.notes,
          modifierIds: l.modifiers.map((m) => m.id),
        })),
        payments: paymentLines,
      });

      await enqueueSyncItem({
        id: crypto.randomUUID(),
        idempotencyKey,
        organizationId: orgId,
        branchId,
        deviceId,
        eventType: 'CREATE_ORDER',
        payload,
        createdAt: new Date().toISOString(),
        attempts: 0,
        status: 'pending',
      });

      buildLocalReceipt(offlineOrderNum);
      setCart([]);
      setDiscountAmount('0');
      setShowCheckout(false);
      setFeedbackMsg(`Saved offline (${offlineOrderNum}) in IndexedDB. Will sync automatically on reconnect.`);
      onOrderCreated();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 h-full">
      {/* Left: Catalog & Categories */}
      <div className="lg:col-span-7 xl:col-span-8 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search dishes, SKU, or Urdu name..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 text-sm focus:outline-none focus:border-[#D6A64B]"
            />
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#101C30] border border-slate-200 dark:border-white/10">
            {(['dine_in', 'takeaway', 'delivery'] as const).map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => setChannel(ch)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer min-h-[40px] ${
                  channel === ch
                    ? 'bg-[#D6A64B] text-[#0B1424]'
                    : 'text-slate-600 dark:text-[#9BA8BA] hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {ch === 'dine_in' ? t.dineIn : ch === 'takeaway' ? t.takeaway : t.delivery}
              </button>
            ))}
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`px-4 py-2.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer min-h-[44px] border ${
              selectedCategory === 'all'
                ? 'bg-[#17263B] text-[#D6A64B] border-[#D6A64B]'
                : 'bg-white dark:bg-[#101C30] border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#9BA8BA]'
            }`}
          >
            All Categories
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={`px-4 py-2.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer min-h-[44px] border ${
                selectedCategory === cat.id
                  ? 'bg-[#17263B] text-[#D6A64B] border-[#D6A64B]'
                  : 'bg-white dark:bg-[#101C30] border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#9BA8BA]'
              }`}
            >
              {locale === 'ur' && cat.nameUr ? cat.nameUr : cat.name}
            </button>
          ))}
        </div>

        {feedbackMsg && (
          <div className="rounded-lg border border-emerald-300 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 flex items-center justify-between">
            <span>{feedbackMsg}</span>
            {!isOnline && <WifiOff className="w-4 h-4 shrink-0" />}
          </div>
        )}

        {/* Touch-friendly Product Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3.5">
          {filteredProducts.map((prod) => (
            <button
              key={prod.id}
              type="button"
              disabled={!prod.isAvailable}
              onClick={() => openProductModal(prod)}
              className={`group text-left rounded-xl overflow-hidden border transition-all flex flex-col cursor-pointer ${
                prod.isAvailable
                  ? 'bg-white dark:bg-[#101C30] border-slate-200 dark:border-white/10 hover:border-[#D6A64B]'
                  : 'bg-slate-100 dark:bg-[#101C30]/40 border-slate-200 dark:border-white/5 opacity-55 cursor-not-allowed'
              }`}
            >
              <div className="aspect-[4/3] w-full bg-slate-100 dark:bg-[#17263B] relative overflow-hidden">
                {prod.imageUrl ? (
                  <img
                    src={prod.imageUrl}
                    alt={prod.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-slate-400 dark:text-[#9BA8BA]">
                    <UtensilsCrossed className="w-8 h-8 opacity-50" />
                  </div>
                )}
              </div>
              <div className="p-3 flex-1 flex flex-col justify-between">
                <div>
                  <div className="text-sm font-semibold leading-snug line-clamp-2">
                    {locale === 'ur' && prod.nameUr ? prod.nameUr : prod.name}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-[#9BA8BA] mt-1 capitalize">
                    {prod.station} · {prod.isAvailable ? 'Available' : 'Paused (Guardian)'}
                  </div>
                </div>
                <div className="mt-2 font-mono tabular-nums text-sm font-bold text-[#B8862D] dark:text-[#D6A64B]">
                  {formatMoney(prod.promotionalPrice ?? prod.price, currency, locale)}
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Right: Order Cart & Ticket Builder */}
      <div className="lg:col-span-5 xl:col-span-4 rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-4 flex flex-col justify-between min-h-[540px]">
        <div className="space-y-3">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-white/10">
            <h3 className="font-display text-base font-bold">Active Ticket</h3>
            <span className="text-xs text-slate-500 dark:text-[#9BA8BA] tabular-nums">{cart.length} line(s)</span>
          </div>

          {channel === 'dine_in' && tables.length > 0 && (
            <select
              value={selectedTableId}
              onChange={(e) => setSelectedTableId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2.5 text-xs"
            >
              <option value="">Walk-in / Select Table...</option>
              {tables.map((tbl) => (
                <option key={tbl.id} value={tbl.id}>
                  {tbl.tableNumber} · {tbl.zone} ({tbl.capacity} seats · {tbl.status})
                </option>
              ))}
            </select>
          )}

          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Guest Name (opt.)"
              className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="Phone (opt.)"
              className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs"
            />
          </div>

          <div className="divide-y divide-slate-100 dark:divide-white/5 max-h-[300px] overflow-y-auto">
            {cart.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500 dark:text-[#9BA8BA]">
                Tap dishes on the left to add them to this ticket.
              </div>
            ) : (
              cart.map((line) => (
                <div key={line.lineKey} className="py-3 flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium truncate">{line.product.name}</div>
                    {(line.variant || line.modifiers.length > 0) && (
                      <div className="text-[11px] text-slate-500 dark:text-[#9BA8BA]">
                        {[line.variant?.name, ...line.modifiers.map((m) => m.name)].filter(Boolean).join(' · ')}
                      </div>
                    )}
                    <div className="font-mono tabular-nums text-xs text-[#B8862D] dark:text-[#D6A64B] mt-0.5">
                      {formatMoney(getLineUnitPrice(line) * line.quantity, currency, locale)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setCart((prev) =>
                          prev
                            .map((l) => (l.lineKey === line.lineKey ? { ...l, quantity: l.quantity - 1 } : l))
                            .filter((l) => l.quantity > 0),
                        )
                      }
                      className="w-10 h-10 rounded-lg border border-slate-200 dark:border-white/15 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-[#17263B] cursor-pointer"
                      aria-label="Decrease quantity"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-7 text-center font-mono tabular-nums text-sm font-semibold">{line.quantity}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setCart((prev) =>
                          prev.map((l) => (l.lineKey === line.lineKey ? { ...l, quantity: l.quantity + 1 } : l)),
                        )
                      }
                      className="w-10 h-10 rounded-lg border border-slate-200 dark:border-white/15 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-[#17263B] cursor-pointer"
                      aria-label="Increase quantity"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Totals & Checkout */}
        <div className="pt-4 border-t border-slate-200 dark:border-white/10 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-[#9BA8BA]">Discount ({currency})</span>
            <input
              type="number"
              min="0"
              value={discountAmount}
              onChange={(e) => setDiscountAmount(e.target.value)}
              className="w-24 text-right rounded-md border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-2 py-1 font-mono tabular-nums"
            />
          </div>
          <div className="flex justify-between text-xs text-slate-500 dark:text-[#9BA8BA]">
            <span>Subtotal</span>
            <span className="font-mono tabular-nums">{formatMoney(subtotal, currency, locale)}</span>
          </div>
          <div className="flex justify-between text-xs text-slate-500 dark:text-[#9BA8BA]">
            <span>Tax ({taxRatePercent}%)</span>
            <span className="font-mono tabular-nums">{formatMoney(tax, currency, locale)}</span>
          </div>
          <div className="flex justify-between text-base font-bold pt-2 border-t border-slate-200 dark:border-white/10">
            <span>Total</span>
            <span className="font-mono tabular-nums text-[#B8862D] dark:text-[#D6A64B]">{formatMoney(total, currency, locale)}</span>
          </div>

          <div className="grid grid-cols-4 gap-2 pt-1">
            <button
              type="button"
              onClick={() => setCart([])}
              disabled={cart.length === 0}
              className="col-span-1 min-h-[48px] rounded-xl border border-slate-300 dark:border-white/15 flex items-center justify-center text-slate-600 dark:text-[#9BA8BA] hover:text-red-500 cursor-pointer disabled:opacity-40"
              aria-label="Clear Cart"
            >
              <Trash2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={cart.length === 0}
              onClick={openCheckoutModal}
              className="col-span-3 min-h-[48px] rounded-xl bg-[#D6A64B] text-[#0B1424] font-semibold text-sm flex items-center justify-center gap-2 hover:bg-[#c5963e] transition-colors cursor-pointer disabled:opacity-40"
            >
              <CreditCard className="w-4 h-4" />
              <span>{t.checkout}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Product Variants & Modifiers Modal */}
      {customizingProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-6 space-y-5">
            <h3 className="font-display text-lg font-bold">{customizingProduct.name}</h3>
            {variants.filter((v) => v.productId === customizingProduct.id).length > 0 && (
              <div>
                <div className="text-xs font-medium text-slate-500 dark:text-[#9BA8BA] mb-2">Portion / Variant</div>
                <div className="grid grid-cols-2 gap-2">
                  {variants
                    .filter((v) => v.productId === customizingProduct.id)
                    .map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setChosenVariantId(v.id)}
                        className={`p-3 rounded-xl border text-left text-xs cursor-pointer ${
                          chosenVariantId === v.id
                            ? 'border-[#D6A64B] bg-[#D6A64B]/15 font-semibold'
                            : 'border-slate-200 dark:border-white/10'
                        }`}
                      >
                        <div>{v.name}</div>
                        <div className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-[#9BA8BA] mt-0.5">
                          {Number(v.priceDelta) >= 0 ? `+${v.priceDelta}` : v.priceDelta} {currency}
                        </div>
                      </button>
                    ))}
                </div>
              </div>
            )}

            {modifiers.length > 0 && (
              <div>
                <div className="text-xs font-medium text-slate-500 dark:text-[#9BA8BA] mb-2">Add-ons &amp; Modifiers</div>
                <div className="space-y-2">
                  {modifiers.map((m) => {
                    const checked = chosenModifiers.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          setChosenModifiers((prev) => (checked ? prev.filter((id) => id !== m.id) : [...prev, m.id]))
                        }
                        className={`w-full p-3 rounded-xl border flex items-center justify-between text-xs cursor-pointer ${
                          checked ? 'border-[#D6A64B] bg-[#D6A64B]/10' : 'border-slate-200 dark:border-white/10'
                        }`}
                      >
                        <span>{m.name}</span>
                        <span className="font-mono tabular-nums">+{formatMoney(m.price, currency, locale)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <input
              type="text"
              value={itemNote}
              onChange={(e) => setItemNote(e.target.value)}
              placeholder="Kitchen note (e.g., less spicy, no onions)..."
              className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2.5 text-xs"
            />

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setCustomizingProduct(null)}
                className="flex-1 py-3 rounded-xl border border-slate-300 dark:border-white/15 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const v = variants.find((vr) => vr.id === chosenVariantId);
                  const mods = modifiers.filter((md) => chosenModifiers.includes(md.id));
                  addToCart(customizingProduct, v, mods, itemNote);
                  setCustomizingProduct(null);
                }}
                className="flex-1 py-3 rounded-xl bg-[#D6A64B] text-[#0B1424] text-xs font-semibold cursor-pointer"
              >
                Add to Ticket
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Split Bill & Multi-Payment Checkout Modal */}
      {showCheckout && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">Payment &amp; Split Bill</h3>
              <span className="font-mono tabular-nums text-lg font-bold text-[#D6A64B]">{formatMoney(total, currency, locale)}</span>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500 dark:text-[#9BA8BA] flex items-center gap-1">
                <Split className="w-3.5 h-3.5" /> Quick Split:
              </span>
              {[1, 2, 3].map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => handleSplitEqual(w)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/15 text-xs font-medium hover:border-[#D6A64B] cursor-pointer"
                >
                  {w === 1 ? 'Full' : `${w}-Way`}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setPaymentLines((p) => [...p, { method: 'easypaisa', amount: 0 }])}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/15 text-xs font-medium hover:border-[#D6A64B] cursor-pointer"
              >
                + Add Tender
              </button>
            </div>

            <div className="space-y-3 max-h-[240px] overflow-y-auto">
              {paymentLines.map((pl, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <select
                    value={pl.method}
                    onChange={(e) =>
                      setPaymentLines((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, method: e.target.value as PaymentMethod } : item)),
                      )
                    }
                    className="col-span-5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-2.5 py-2.5 text-xs"
                  >
                    <option value="cash">Cash</option>
                    <option value="card">Card Terminal</option>
                    <option value="easypaisa">EasyPaisa</option>
                    <option value="jazzcash">JazzCash</option>
                    <option value="bank_transfer">Bank Transfer</option>
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    value={pl.amount}
                    onChange={(e) =>
                      setPaymentLines((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, amount: Number(e.target.value) } : item)),
                      )
                    }
                    className="col-span-4 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-2.5 py-2.5 text-xs font-mono tabular-nums"
                  />
                  <input
                    type="text"
                    placeholder="Ref #"
                    value={pl.reference ?? ''}
                    onChange={(e) =>
                      setPaymentLines((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, reference: e.target.value } : item)),
                      )
                    }
                    className="col-span-3 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-2.5 py-2.5 text-xs"
                  />
                </div>
              ))}
            </div>

            <div className="text-xs text-slate-500 dark:text-[#9BA8BA] flex justify-between">
              <span>Tendered Total (supports partial payment):</span>
              <span className="font-mono tabular-nums font-semibold">
                {formatMoney(paymentLines.reduce((a, b) => a + b.amount, 0), currency, locale)}
              </span>
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowCheckout(false)}
                className="flex-1 py-3 rounded-xl border border-slate-300 dark:border-white/15 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleFinalizeOrder}
                className="flex-1 py-3 rounded-xl bg-[#D6A64B] text-[#0B1424] text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>{submitting ? 'Processing...' : isOnline ? 'Complete Order' : 'Save Offline Order'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Thermal Receipt Preview Modal */}
      {receiptPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white text-slate-900 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h4 className="font-bold text-sm">Receipt · {receiptPreview.orderNumber}</h4>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-slate-900 text-white cursor-pointer no-print"
              >
                <Printer className="w-3.5 h-3.5" /> Print
              </button>
            </div>
            <pre className="font-mono text-[11px] leading-relaxed whitespace-pre-wrap bg-slate-50 p-3 rounded-lg border border-slate-200">
              {receiptPreview.lines.join('\n')}
            </pre>
            <button
              type="button"
              onClick={() => setReceiptPreview(null)}
              className="w-full py-2.5 rounded-lg bg-[#D6A64B] text-[#0B1424] text-xs font-semibold cursor-pointer no-print"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
