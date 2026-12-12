import React, { useEffect, useState } from 'react';
import { ArrowRightLeft, Calendar, ChefHat, Combine, Plus, Utensils } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatDateTime, formatMoney } from '../shared/localization.ts';
import type { SupportedLocale } from '../shared/types.ts';

export const TablesAndReservations: React.FC<{
  orgId: string;
  branchId: string;
  locale: SupportedLocale;
}> = ({ orgId, branchId, locale }) => {
  const [tables, setTables] = useState<Array<{ id: string; tableNumber: string; zone: string; capacity: number; status: string }>>([]);
  const [reservations, setReservations] = useState<Array<{ id: string; customerName: string; customerPhone: string; partySize: number; reservedFor: string; status: string }>>([]);
  const [fromTableId, setFromTableId] = useState('');
  const [toTableId, setToTableId] = useState('');
  const [resName, setResName] = useState('');
  const [resPhone, setResPhone] = useState('');
  const [resParty, setResParty] = useState('4');
  const [resTime, setResTime] = useState('');

  const load = async () => {
    const res = await authFetch(`/api/organizations/${orgId}/tables?branchId=${branchId}`, {}, orgId);
    if (res.ok) {
      const data = await res.json();
      setTables(data.tables ?? []);
      setReservations(data.reservations ?? []);
    }
  };

  useEffect(() => {
    load();
  }, [orgId, branchId]);

  const handleTransfer = async () => {
    if (!fromTableId || !toTableId || fromTableId === toTableId) return;
    await authFetch(`/api/organizations/${orgId}/tables/transfer`, {
      method: 'POST',
      body: JSON.stringify({ fromTableId, toTableId }),
    }, orgId);
    await load();
  };

  const handleMerge = async () => {
    if (!fromTableId || !toTableId || fromTableId === toTableId) return;
    await authFetch(`/api/organizations/${orgId}/tables/merge`, {
      method: 'POST',
      body: JSON.stringify({ primaryTableId: fromTableId, secondaryTableId: toTableId }),
    }, orgId);
    await load();
  };

  const handleCreateReservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resName || !resPhone || !resTime) return;
    await authFetch(`/api/organizations/${orgId}/reservations`, {
      method: 'POST',
      body: JSON.stringify({
        branchId,
        customerName: resName,
        customerPhone: resPhone,
        partySize: Number(resParty),
        reservedFor: new Date(resTime).toISOString(),
      }),
    }, orgId);
    setResName('');
    setResPhone('');
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold">Floor Plan &amp; Reservations</h2>
          <p className="text-xs text-slate-500 dark:text-[#9BA8BA]">Table availability, live transfers, table merging &amp; reservation calendar</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select value={fromTableId} onChange={(e) => setFromTableId(e.target.value)} className="rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#101C30] px-3 py-2 text-xs">
            <option value="">Source / Primary Table</option>
            {tables.map((t) => (
              <option key={t.id} value={t.id}>{t.tableNumber} ({t.status})</option>
            ))}
          </select>
          <select value={toTableId} onChange={(e) => setToTableId(e.target.value)} className="rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#101C30] px-3 py-2 text-xs">
            <option value="">Target / Merge Table</option>
            {tables.map((t) => (
              <option key={t.id} value={t.id}>{t.tableNumber} ({t.status})</option>
            ))}
          </select>
          <button type="button" onClick={handleTransfer} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-white/15 text-xs font-medium hover:border-[#D6A64B] cursor-pointer">
            <ArrowRightLeft className="w-3.5 h-3.5" /> Transfer
          </button>
          <button type="button" onClick={handleMerge} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#D6A64B] text-[#0B1424] text-xs font-semibold cursor-pointer">
            <Combine className="w-3.5 h-3.5" /> Merge
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        {tables.map((t) => (
          <div
            key={t.id}
            className={`rounded-xl border p-4 text-center ${
              t.status === 'occupied'
                ? 'border-[#D6A64B] bg-[#D6A64B]/10'
                : t.status === 'merged'
                  ? 'border-indigo-400/50 bg-indigo-500/10'
                  : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#101C30]'
            }`}
          >
            <div className="font-mono text-lg font-bold">{t.tableNumber}</div>
            <div className="text-xs text-slate-500 dark:text-[#9BA8BA] mt-0.5">{t.zone}</div>
            <div className="text-[11px] font-semibold capitalize mt-2">
              {t.capacity} Seats · {t.status}
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form onSubmit={handleCreateReservation} className="lg:col-span-5 rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-5 space-y-3">
          <h3 className="text-sm font-semibold flex items-center gap-2"><Calendar className="w-4 h-4 text-[#D6A64B]" /> New Reservation</h3>
          <input type="text" required value={resName} onChange={(e) => setResName(e.target.value)} placeholder="Guest Name" className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs" />
          <div className="grid grid-cols-2 gap-2">
            <input type="text" required value={resPhone} onChange={(e) => setResPhone(e.target.value)} placeholder="Phone" className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs" />
            <input type="number" min="1" value={resParty} onChange={(e) => setResParty(e.target.value)} placeholder="Party Size" className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs font-mono" />
          </div>
          <input type="datetime-local" required value={resTime} onChange={(e) => setResTime(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs" />
          <button type="submit" className="w-full py-2.5 rounded-lg bg-[#D6A64B] text-[#0B1424] text-xs font-semibold cursor-pointer">Confirm Booking</button>
        </form>

        <div className="lg:col-span-7 rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-5">
          <h3 className="text-sm font-semibold mb-3">Upcoming Reservations</h3>
          {reservations.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-[#9BA8BA] py-8 text-center">No upcoming table bookings.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/5 text-xs">
              {reservations.map((r) => (
                <div key={r.id} className="py-2.5 flex items-center justify-between">
                  <div>
                    <div className="font-semibold">{r.customerName} · {r.partySize} guests</div>
                    <div className="text-slate-500 dark:text-[#9BA8BA]">{r.customerPhone}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono">{formatDateTime(r.reservedFor, locale)}</div>
                    <div className="capitalize text-[#D6A64B]">{r.status}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const MenuStudio: React.FC<{ orgId: string; currency: string; locale: SupportedLocale }> = ({ orgId, currency, locale }) => {
  const [categories, setCategories] = useState<Array<{ id: string; name: string }>>([]);
  const [products, setProducts] = useState<Array<{ id: string; name: string; nameUr?: string | null; price: string; promotionalPrice?: string | null; packagingCost: string; station: string; menuType: string; isAvailable: boolean; imageUrl?: string | null }>>([]);
  const [name, setName] = useState('');
  const [nameUr, setNameUr] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [price, setPrice] = useState('');
  const [packagingCost, setPackagingCost] = useState('50');
  const [station, setStation] = useState<'grill' | 'drinks' | 'bakery' | 'packing'>('grill');

  const load = async () => {
    const res = await authFetch(`/api/organizations/${orgId}/menu`, {}, orgId);
    if (res.ok) {
      const data = await res.json();
      setCategories(data.categories ?? []);
      setProducts(data.products ?? []);
      if (!categoryId && data.categories?.[0]?.id) setCategoryId(data.categories[0].id);
    }
  };

  useEffect(() => {
    load();
  }, [orgId]);

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !price) return;
    await authFetch(`/api/organizations/${orgId}/menu/products`, {
      method: 'POST',
      body: JSON.stringify({
        categoryId: categoryId || null,
        name: name.trim(),
        nameUr: nameUr.trim() || undefined,
        price: Number(price),
        packagingCost: Number(packagingCost),
        station,
      }),
    }, orgId);
    setName('');
    setNameUr('');
    setPrice('');
    await load();
  };

  const toggleAvailability = async (id: string, current: boolean) => {
    await authFetch(`/api/organizations/${orgId}/menu/products/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isAvailable: !current }),
    }, orgId);
    await load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold">Menu Studio</h2>
        <p className="text-xs text-slate-500 dark:text-[#9BA8BA]">Categories, bilingual dishes, promotional pricing, packaging costs &amp; station routing</p>
      </div>

      <form onSubmit={handleAddProduct} className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-5 grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
        <div className="md:col-span-2">
          <label className="block text-[11px] text-slate-500 dark:text-[#9BA8BA] mb-1">Dish Name</label>
          <input type="text" required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Mutton Shinwari Karahi" className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs" />
        </div>
        <div>
          <label className="block text-[11px] text-slate-500 dark:text-[#9BA8BA] mb-1">Urdu Name</label>
          <input type="text" value={nameUr} onChange={(e) => setNameUr(e.target.value)} placeholder="مٹن شنواری کڑاہی" className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs font-urdu" />
        </div>
        <div>
          <label className="block text-[11px] text-slate-500 dark:text-[#9BA8BA] mb-1">Category</label>
          <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-2.5 py-2 text-xs">
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[11px] text-slate-500 dark:text-[#9BA8BA] mb-1">Price ({currency})</label>
          <input type="number" required value={price} onChange={(e) => setPrice(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs font-mono" />
        </div>
        <button type="submit" className="h-[38px] rounded-lg bg-[#D6A64B] text-[#0B1424] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer">
          <Plus className="w-3.5 h-3.5" /> Add Dish
        </button>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {products.map((p) => (
          <div key={p.id} className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-4 flex gap-3.5 items-center">
            <div className="w-16 h-16 rounded-lg overflow-hidden bg-slate-100 dark:bg-[#17263B] shrink-0 flex items-center justify-center">
              {p.imageUrl ? <img src={p.imageUrl} alt={p.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" /> : <Utensils className="w-5 h-5 text-slate-400" />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold truncate">{p.name}</div>
              <div className="text-xs text-slate-500 dark:text-[#9BA8BA] capitalize">{p.station} · Pack {formatMoney(p.packagingCost, currency, locale)}</div>
              <div className="font-mono text-xs font-bold text-[#D6A64B] mt-1">{formatMoney(p.price, currency, locale)}</div>
            </div>
            <button
              type="button"
              onClick={() => toggleAvailability(p.id, p.isAvailable)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${p.isAvailable ? 'bg-emerald-500/15 text-emerald-500' : 'bg-red-500/15 text-red-500'}`}
            >
              {p.isAvailable ? 'Active' : 'Paused'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

export const RecipeManager: React.FC<{ orgId: string; branchId: string; currency: string; locale: SupportedLocale }> = ({
  orgId,
  branchId,
  currency,
  locale,
}) => {
  const [recipes, setRecipes] = useState<Array<{ id: string; name: string; version: number; yieldQuantity: string; yieldUnit: string; unitCost: number; isActive: boolean; items: Array<{ id: string; ingredientName: string; quantity: string; unit: string; lineCost: number }> }>>([]);
  const [products, setProducts] = useState<Array<{ id: string; name: string; price: string }>>([]);
  const [ingredients, setIngredients] = useState<Array<{ id: string; name: string; unit: string }>>([]);
  const [selectedProdId, setSelectedProdId] = useState('');
  const [recipeName, setRecipeName] = useState('');
  const [ingId, setIngId] = useState('');
  const [qty, setQty] = useState('0.250');
  const [unit, setUnit] = useState<'kg' | 'g' | 'L' | 'ml' | 'pcs'>('kg');

  const load = async () => {
    const [rRes, mRes, iRes] = await Promise.all([
      authFetch(`/api/organizations/${orgId}/recipes`, {}, orgId),
      authFetch(`/api/organizations/${orgId}/menu`, {}, orgId),
      authFetch(`/api/organizations/${orgId}/inventory?branchId=${branchId}`, {}, orgId),
    ]);
    if (rRes.ok) setRecipes((await rRes.json()).recipes ?? []);
    if (mRes.ok) {
      const p = (await mRes.json()).products ?? [];
      setProducts(p);
      if (!selectedProdId && p[0]) setSelectedProdId(p[0].id);
    }
    if (iRes.ok) {
      const ings = (await iRes.json()).ingredients ?? [];
      setIngredients(ings);
      if (!ingId && ings[0]) setIngId(ings[0].id);
    }
  };

  useEffect(() => {
    load();
  }, [orgId, branchId]);

  const handleCreateVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipeName.trim() || !ingId) return;
    await authFetch(`/api/organizations/${orgId}/recipes`, {
      method: 'POST',
      body: JSON.stringify({
        productId: selectedProdId || null,
        name: recipeName.trim(),
        yieldQuantity: 1,
        yieldUnit: 'portion',
        items: [{ ingredientId: ingId, quantity: Number(qty), unit }],
      }),
    }, orgId);
    setRecipeName('');
    await load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold flex items-center gap-2">
          <ChefHat className="w-6 h-6 text-[#D6A64B]" /> Recipe Manager &amp; Dish Costing
        </h2>
        <p className="text-xs text-slate-500 dark:text-[#9BA8BA]">Versioned ingredient recipes, unit conversions (kg/g, L/ml) &amp; automatic Profit Pulse costing</p>
      </div>

      <form onSubmit={handleCreateVersion} className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-5 grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
        <div>
          <label className="block text-[11px] text-slate-500 dark:text-[#9BA8BA] mb-1">Linked Product</label>
          <select value={selectedProdId} onChange={(e) => setSelectedProdId(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-2.5 py-2 text-xs">
            {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[11px] text-slate-500 dark:text-[#9BA8BA] mb-1">Recipe Version Name</label>
          <input type="text" required value={recipeName} onChange={(e) => setRecipeName(e.target.value)} placeholder="Standard Portion v2" className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs" />
        </div>
        <div>
          <label className="block text-[11px] text-slate-500 dark:text-[#9BA8BA] mb-1">Primary Ingredient</label>
          <select value={ingId} onChange={(e) => setIngId(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-2.5 py-2 text-xs">
            {ingredients.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[11px] text-slate-500 dark:text-[#9BA8BA] mb-1">Qty</label>
          <input type="number" step="0.001" value={qty} onChange={(e) => setQty(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs font-mono" />
        </div>
        <div>
          <label className="block text-[11px] text-slate-500 dark:text-[#9BA8BA] mb-1">Unit</label>
          <select value={unit} onChange={(e) => setUnit(e.target.value as 'kg' | 'g' | 'L' | 'ml' | 'pcs')} className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-2.5 py-2 text-xs">
            <option value="kg">kg</option>
            <option value="g">g</option>
            <option value="L">L</option>
            <option value="ml">ml</option>
            <option value="pcs">pcs</option>
          </select>
        </div>
        <button type="submit" className="h-[38px] rounded-lg bg-[#D6A64B] text-[#0B1424] text-xs font-semibold cursor-pointer">
          Save Recipe Version
        </button>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {recipes.map((r) => (
          <div key={r.id} className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-semibold text-sm">{r.name}</div>
                <div className="text-xs text-slate-500 dark:text-[#9BA8BA]">
                  Version {r.version} · {r.isActive ? 'Active' : 'Archived'} · Yield {r.yieldQuantity} {r.yieldUnit}
                </div>
              </div>
              <div className="font-mono text-sm font-bold text-[#D6A64B]">
                {formatMoney(r.unitCost, currency, locale)} / {r.yieldUnit}
              </div>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-white/5 text-xs">
              {r.items.map((it) => (
                <div key={it.id} className="py-1.5 flex justify-between">
                  <span>{it.ingredientName}</span>
                  <span className="font-mono tabular-nums text-slate-600 dark:text-[#9BA8BA]">
                    {it.quantity} {it.unit} · {formatMoney(it.lineCost, currency, locale)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
