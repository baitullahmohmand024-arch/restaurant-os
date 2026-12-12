import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Package, ShieldAlert, Truck } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatDateTime, formatMoney } from '../shared/localization.ts';
import type { SupportedLocale } from '../shared/types.ts';

interface BranchRef {
  id: string;
  name: string;
}

export const InventoryAndGuardian: React.FC<{
  orgId: string;
  branchId: string;
  branches: BranchRef[];
  currency: string;
  locale: SupportedLocale;
}> = ({ orgId, branchId, branches, currency, locale }) => {
  const [ingredients, setIngredients] = useState<Array<{ id: string; branchId: string; name: string; unit: string; currentStock: string; reorderPoint: string; unitCost: string }>>([]);
  const [movements, setMovements] = useState<Array<{ id: string; movementType: string; quantityDelta: string; notes: string | null; createdAt: string }>>([]);
  const [guardianImpacted, setGuardianImpacted] = useState<Array<{ id: string; name: string; isAvailable: boolean; guardianStatus: string }>>([]);
  const [valuation, setValuation] = useState(0);

  // Forms
  const [newIngName, setNewIngName] = useState('');
  const [newIngUnit, setNewIngUnit] = useState<'kg' | 'g' | 'L' | 'ml' | 'pcs'>('kg');
  const [newIngStock, setNewIngStock] = useState('10');
  const [newIngCost, setNewIngCost] = useState('500');

  const [movIngId, setMovIngId] = useState('');
  const [movType, setMovType] = useState<'waste' | 'damaged' | 'stock_count_adjustment' | 'transfer_out'>('waste');
  const [movQty, setMovQty] = useState('1');
  const [movReason, setMovReason] = useState('spoiled');
  const [targetBranchId, setTargetBranchId] = useState('');

  const load = async () => {
    const res = await authFetch(`/api/organizations/${orgId}/inventory?branchId=${branchId}`, {}, orgId);
    if (res.ok) {
      const data = await res.json();
      setIngredients(data.ingredients ?? []);
      setMovements(data.movements ?? []);
      setGuardianImpacted(data.guardianImpacted ?? []);
      setValuation(data.inventoryValuation ?? 0);
      if (!movIngId && data.ingredients?.[0]) setMovIngId(data.ingredients[0].id);
    }
  };

  useEffect(() => {
    load();
  }, [orgId, branchId]);

  const handleAddIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newIngName.trim()) return;
    await authFetch(`/api/organizations/${orgId}/inventory/ingredients`, {
      method: 'POST',
      body: JSON.stringify({
        branchId,
        name: newIngName.trim(),
        unit: newIngUnit,
        currentStock: Number(newIngStock),
        unitCost: Number(newIngCost),
      }),
    }, orgId);
    setNewIngName('');
    await load();
  };

  const handleStockMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!movIngId) return;
    await authFetch(`/api/organizations/${orgId}/inventory/movements`, {
      method: 'POST',
      body: JSON.stringify({
        branchId,
        ingredientId: movIngId,
        movementType: movType,
        quantityDelta: Number(movQty),
        reason: movReason,
        targetBranchId: movType === 'transfer_out' ? targetBranchId : undefined,
        idempotencyKey: crypto.randomUUID(),
      }),
    }, orgId);
    await load();
  };

  const handleGuardianAction = async (productId: string, action: 'pause' | 'restore') => {
    await authFetch(`/api/organizations/${orgId}/inventory/guardian/resolve`, {
      method: 'POST',
      body: JSON.stringify({ productId, action }),
    }, orgId);
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold flex items-center gap-2">
            <Package className="w-6 h-6 text-[#D6A64B]" /> Smart Stock &amp; Live Menu Guardian
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#9BA8BA]">
            Append-only stock movements, wastage tracking, branch transfers &amp; automated ingredient depletion protection
          </p>
        </div>
        <div className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 px-4 py-2.5 text-xs">
          Inventory Valuation: <strong className="font-mono text-[#D6A64B]">{formatMoney(valuation, currency, locale)}</strong>
        </div>
      </div>

      {/* Live Menu Guardian Banner */}
      {guardianImpacted.length > 0 && (
        <div className="rounded-xl border border-amber-400/50 bg-amber-50 dark:bg-amber-950/20 p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-amber-800 dark:text-amber-300">
            <ShieldAlert className="w-5 h-5" />
            Live Menu Guardian: {guardianImpacted.length} Menu Item(s) Flagged or Paused
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {guardianImpacted.map((prod) => (
              <div key={prod.id} className="rounded-lg bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-3 flex items-center justify-between gap-2 text-xs">
                <div>
                  <div className="font-semibold">{prod.name}</div>
                  <div className="text-slate-500 dark:text-[#9BA8BA] capitalize">{prod.guardianStatus.replace(/_/g, ' ')}</div>
                </div>
                <div className="flex gap-1.5">
                  {prod.isAvailable ? (
                    <button type="button" onClick={() => handleGuardianAction(prod.id, 'pause')} className="px-2.5 py-1.5 rounded-md bg-amber-500 text-white font-semibold cursor-pointer">
                      Approve Pause
                    </button>
                  ) : (
                    <button type="button" onClick={() => handleGuardianAction(prod.id, 'restore')} className="px-2.5 py-1.5 rounded-md bg-emerald-600 text-white font-semibold cursor-pointer">
                      Restore
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Forms: Add Ingredient & Log Movement/Wastage/Transfer */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={handleAddIngredient} className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-5 space-y-3">
          <h3 className="text-sm font-semibold">Register Ingredient</h3>
          <div className="grid grid-cols-2 gap-2">
            <input type="text" required value={newIngName} onChange={(e) => setNewIngName(e.target.value)} placeholder="Ingredient name" className="col-span-2 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs" />
            <select value={newIngUnit} onChange={(e) => setNewIngUnit(e.target.value as 'kg' | 'g' | 'L' | 'ml' | 'pcs')} className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-2.5 py-2 text-xs">
              <option value="kg">kg</option><option value="g">g</option><option value="L">L</option><option value="ml">ml</option><option value="pcs">pcs</option>
            </select>
            <input type="number" step="0.01" value={newIngStock} onChange={(e) => setNewIngStock(e.target.value)} placeholder="Opening Qty" className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs font-mono" />
            <input type="number" step="0.01" value={newIngCost} onChange={(e) => setNewIngCost(e.target.value)} placeholder={`Unit Cost (${currency})`} className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs font-mono" />
            <button type="submit" className="rounded-lg bg-[#D6A64B] text-[#0B1424] text-xs font-semibold cursor-pointer">Add Ingredient</button>
          </div>
        </form>

        <form onSubmit={handleStockMovement} className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-5 space-y-3">
          <h3 className="text-sm font-semibold">Record Wastage, Adjustment or Branch Transfer</h3>
          <div className="grid grid-cols-2 gap-2">
            <select value={movIngId} onChange={(e) => setMovIngId(e.target.value)} className="col-span-2 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-2.5 py-2 text-xs">
              {ingredients.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.currentStock} {i.unit})</option>)}
            </select>
            <select value={movType} onChange={(e) => setMovType(e.target.value as typeof movType)} className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-2.5 py-2 text-xs">
              <option value="waste">Log Wastage</option>
              <option value="damaged">Damaged Stock</option>
              <option value="stock_count_adjustment">Stock Count (+/-)</option>
              <option value="transfer_out">Transfer to Branch</option>
            </select>
            <input type="number" step="0.001" value={movQty} onChange={(e) => setMovQty(e.target.value)} placeholder="Qty" className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs font-mono" />
            {movType === 'transfer_out' ? (
              <select value={targetBranchId} onChange={(e) => setTargetBranchId(e.target.value)} className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-2.5 py-2 text-xs">
                <option value="">Target Branch...</option>
                {branches.filter((b) => b.id !== branchId).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            ) : (
              <input type="text" value={movReason} onChange={(e) => setMovReason(e.target.value)} placeholder="Reason" className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs" />
            )}
            <button type="submit" className="rounded-lg bg-[#17263B] text-[#D6A64B] border border-[#D6A64B]/40 text-xs font-semibold cursor-pointer">Post Stock Movement</button>
          </div>
        </form>
      </div>

      {/* Ingredient Table */}
      <div className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-[#9BA8BA]">
              <th className="p-3.5 font-medium">Ingredient</th>
              <th className="p-3.5 font-medium">Unit</th>
              <th className="p-3.5 font-medium text-right">Current Stock</th>
              <th className="p-3.5 font-medium text-right">Reorder Point</th>
              <th className="p-3.5 font-medium text-right">Unit Cost</th>
              <th className="p-3.5 font-medium text-right">Stock Health</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-white/5">
            {ingredients.map((i) => {
              const isLow = Number(i.currentStock) <= Number(i.reorderPoint);
              return (
                <tr key={i.id}>
                  <td className="p-3.5 font-medium">{i.name}</td>
                  <td className="p-3.5">{i.unit}</td>
                  <td className="p-3.5 text-right font-mono tabular-nums font-semibold">{Number(i.currentStock).toFixed(3)}</td>
                  <td className="p-3.5 text-right font-mono tabular-nums text-slate-500">{Number(i.reorderPoint).toFixed(3)}</td>
                  <td className="p-3.5 text-right font-mono tabular-nums">{formatMoney(i.unitCost, currency, locale)}</td>
                  <td className="p-3.5 text-right">
                    {isLow ? (
                      <span className="inline-flex items-center gap-1 text-amber-500 font-semibold"><AlertTriangle className="w-3.5 h-3.5" /> Low Stock</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-emerald-500 font-medium"><CheckCircle2 className="w-3.5 h-3.5" /> Nominal</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Recent Append-Only Stock Movements */}
      <div className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-5">
        <h3 className="text-sm font-semibold mb-3">Recent Stock Movement Ledger</h3>
        <div className="divide-y divide-slate-100 dark:divide-white/5 text-xs">
          {movements.slice(0, 10).map((m) => (
            <div key={m.id} className="py-2 flex items-center justify-between">
              <div>
                <span className="font-semibold capitalize">{m.movementType.replace(/_/g, ' ')}</span>
                {m.notes && <span className="text-slate-500 dark:text-[#9BA8BA]"> · {m.notes}</span>}
              </div>
              <div className="font-mono tabular-nums">
                <span className={Number(m.quantityDelta) >= 0 ? 'text-emerald-500' : 'text-amber-500'}>
                  {Number(m.quantityDelta) >= 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                </span>
                <span className="text-slate-500 dark:text-[#9BA8BA] ms-3">{formatDateTime(m.createdAt, locale)}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const PurchasingManager: React.FC<{ orgId: string; branchId: string; currency: string; locale: SupportedLocale }> = ({
  orgId,
  branchId,
  currency,
  locale,
}) => {
  const [suppliers, setSuppliers] = useState<Array<{ id: string; name: string; contactPerson: string | null; phone: string | null; balancePayable: string }>>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<Array<{ id: string; poNumber: string; status: string; totalCost: string; orderedAt: string }>>([]);
  const [ingredients, setIngredients] = useState<Array<{ id: string; name: string; unit: string; unitCost: string }>>([]);

  const [supName, setSupName] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [poSupId, setPoSupId] = useState('');
  const [poIngId, setPoIngId] = useState('');
  const [poQty, setPoQty] = useState('10');
  const [poCost, setPoCost] = useState('500');

  const load = async () => {
    const [pRes, iRes] = await Promise.all([
      authFetch(`/api/organizations/${orgId}/purchasing`, {}, orgId),
      authFetch(`/api/organizations/${orgId}/inventory?branchId=${branchId}`, {}, orgId),
    ]);
    if (pRes.ok) {
      const data = await pRes.json();
      setSuppliers(data.suppliers ?? []);
      setPurchaseOrders(data.purchaseOrders ?? []);
      if (!poSupId && data.suppliers?.[0]) setPoSupId(data.suppliers[0].id);
    }
    if (iRes.ok) {
      const ings = (await iRes.json()).ingredients ?? [];
      setIngredients(ings);
      if (!poIngId && ings[0]) setPoIngId(ings[0].id);
    }
  };

  useEffect(() => {
    load();
  }, [orgId, branchId]);

  const handleAddSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supName.trim()) return;
    await authFetch(`/api/organizations/${orgId}/purchasing/suppliers`, {
      method: 'POST',
      body: JSON.stringify({ name: supName.trim(), phone: supPhone.trim() }),
    }, orgId);
    setSupName('');
    setSupPhone('');
    await load();
  };

  const handleCreatePo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!poSupId || !poIngId) return;
    await authFetch(`/api/organizations/${orgId}/purchasing/purchase-orders`, {
      method: 'POST',
      body: JSON.stringify({
        branchId,
        supplierId: poSupId,
        items: [{ ingredientId: poIngId, quantityOrdered: Number(poQty), unitCost: Number(poCost) }],
      }),
    }, orgId);
    await load();
  };

  const handleReceivePo = async (poId: string) => {
    await authFetch(`/api/organizations/${orgId}/purchasing/purchase-orders/${poId}/receive`, {
      method: 'POST',
      body: JSON.stringify({}),
    }, orgId);
    await load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold flex items-center gap-2">
          <Truck className="w-6 h-6 text-[#D6A64B]" /> Suppliers &amp; Purchasing
        </h2>
        <p className="text-xs text-slate-500 dark:text-[#9BA8BA]">Vendor directory, purchase orders, goods receiving &amp; live ingredient cost updates</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={handleAddSupplier} className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-5 space-y-3">
          <h3 className="text-sm font-semibold">Add Supplier</h3>
          <div className="grid grid-cols-3 gap-2">
            <input type="text" required value={supName} onChange={(e) => setSupName(e.target.value)} placeholder="Supplier Name" className="col-span-2 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs" />
            <input type="text" value={supPhone} onChange={(e) => setSupPhone(e.target.value)} placeholder="Phone" className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs" />
          </div>
          <button type="submit" className="px-4 py-2 rounded-lg bg-[#D6A64B] text-[#0B1424] text-xs font-semibold cursor-pointer">Save Supplier</button>
        </form>

        <form onSubmit={handleCreatePo} className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-5 space-y-3">
          <h3 className="text-sm font-semibold">Create Purchase Order</h3>
          <div className="grid grid-cols-2 gap-2">
            <select value={poSupId} onChange={(e) => setPoSupId(e.target.value)} className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-2.5 py-2 text-xs">
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <select value={poIngId} onChange={(e) => setPoIngId(e.target.value)} className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-2.5 py-2 text-xs">
              {ingredients.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}
            </select>
            <input type="number" step="0.1" value={poQty} onChange={(e) => setPoQty(e.target.value)} placeholder="Qty" className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs font-mono" />
            <input type="number" step="0.01" value={poCost} onChange={(e) => setPoCost(e.target.value)} placeholder="Unit Cost" className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs font-mono" />
          </div>
          <button type="submit" className="px-4 py-2 rounded-lg bg-[#17263B] text-[#D6A64B] border border-[#D6A64B]/40 text-xs font-semibold cursor-pointer">Issue PO</button>
        </form>
      </div>

      <div className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-5">
        <h3 className="text-sm font-semibold mb-3">Purchase Orders &amp; Goods Receiving</h3>
        <div className="divide-y divide-slate-100 dark:divide-white/5 text-xs">
          {purchaseOrders.map((po) => (
            <div key={po.id} className="py-3 flex items-center justify-between gap-4">
              <div>
                <div className="font-mono font-semibold">{po.poNumber}</div>
                <div className="text-slate-500 dark:text-[#9BA8BA]">{formatDateTime(po.orderedAt, locale)} · Status: <span className="capitalize">{po.status}</span></div>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono font-bold">{formatMoney(po.totalCost, currency, locale)}</span>
                {po.status !== 'received' && (
                  <button type="button" onClick={() => handleReceivePo(po.id)} className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer">
                    Receive Goods
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
