import React, { useEffect, useState } from 'react';
import { Award, Banknote, Clock, Users, Wallet } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatDateTime, formatMoney } from '../shared/localization.ts';
import type { SupportedLocale } from '../shared/types.ts';

export const CustomersManager: React.FC<{ orgId: string }> = ({ orgId }) => {
  const [customers, setCustomers] = useState<Array<{ id: string; fullName: string; phone: string; preferences: string | null; marketingConsent: boolean; loyalty: { pointsBalance: number; tier: string } | null }>>([]);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [preferences, setPreferences] = useState('');
  const [consent, setConsent] = useState(true);

  const load = async () => {
    const res = await authFetch(`/api/organizations/${orgId}/customers`, {}, orgId);
    if (res.ok) setCustomers((await res.json()).customers ?? []);
  };

  useEffect(() => {
    load();
  }, [orgId]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !phone.trim()) return;
    await authFetch(`/api/organizations/${orgId}/customers`, {
      method: 'POST',
      body: JSON.stringify({ fullName, phone, preferences, marketingConsent: consent }),
    }, orgId);
    setFullName('');
    setPhone('');
    setPreferences('');
    await load();
  };

  const adjustPoints = async (customerId: string, delta: number) => {
    await authFetch(`/api/organizations/${orgId}/customers/${customerId}/loyalty`, {
      method: 'POST',
      body: JSON.stringify({ pointsDelta: delta, reason: delta > 0 ? 'Order reward' : 'Reward redemption' }),
    }, orgId);
    await load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold flex items-center gap-2"><Award className="w-6 h-6 text-[#D6A64B]" /> Customer CRM &amp; Loyalty</h2>
        <p className="text-xs text-slate-500 dark:text-[#9BA8BA]">Guest profiles, dining preferences, loyalty tiers &amp; marketing consent</p>
      </div>

      <form onSubmit={handleAdd} className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-5 grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
        <input type="text" required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Customer Name" className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs" />
        <input type="text" required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone (+92...)" className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs" />
        <input type="text" value={preferences} onChange={(e) => setPreferences(e.target.value)} placeholder="Preferences / Allergies" className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs" />
        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="accent-[#D6A64B]" />
          SMS/WhatsApp Consent
        </label>
        <button type="submit" className="h-[38px] rounded-lg bg-[#D6A64B] text-[#0B1424] text-xs font-semibold cursor-pointer">Add Guest</button>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {customers.map((c) => (
          <div key={c.id} className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <div className="font-semibold text-sm">{c.fullName}</div>
              <span className="text-xs font-mono capitalize text-[#D6A64B]">{c.loyalty?.tier ?? 'bronze'} · {c.loyalty?.pointsBalance ?? 0} pts</span>
            </div>
            <div className="text-xs text-slate-500 dark:text-[#9BA8BA]">{c.phone}</div>
            {c.preferences && <div className="text-xs text-slate-600 dark:text-[#9BA8BA]">Pref: {c.preferences}</div>}
            <div className="flex gap-2 pt-2">
              <button type="button" onClick={() => adjustPoints(c.id, 50)} className="flex-1 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 text-xs hover:border-[#D6A64B] cursor-pointer">+50 Pts</button>
              <button type="button" onClick={() => adjustPoints(c.id, -50)} className="flex-1 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 text-xs hover:border-[#D6A64B] cursor-pointer">Redeem 50</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const EmployeesManager: React.FC<{ orgId: string; branchId: string; currency: string; locale: SupportedLocale }> = ({
  orgId,
  branchId,
  currency,
  locale,
}) => {
  const [employees, setEmployees] = useState<Array<{ id: string; fullName: string; role: string; phone: string | null; hourlyRate: string }>>([]);
  const [attendance, setAttendance] = useState<Array<{ id: string; employeeId: string; clockInAt: string; clockOutAt: string | null }>>([]);
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState('waiter');
  const [phone, setPhone] = useState('');
  const [hourlyRate, setHourlyRate] = useState('500');

  const load = async () => {
    const res = await authFetch(`/api/organizations/${orgId}/employees`, {}, orgId);
    if (res.ok) {
      const data = await res.json();
      setEmployees(data.employees ?? []);
      setAttendance(data.attendance ?? []);
    }
  };

  useEffect(() => {
    load();
  }, [orgId]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) return;
    await authFetch(`/api/organizations/${orgId}/employees`, {
      method: 'POST',
      body: JSON.stringify({ branchId, fullName, role, phone, hourlyRate: Number(hourlyRate) }),
    }, orgId);
    setFullName('');
    setPhone('');
    await load();
  };

  const handleAttendance = async (employeeId: string, action: 'clock_in' | 'clock_out') => {
    await authFetch(`/api/organizations/${orgId}/employees/${employeeId}/attendance`, {
      method: 'POST',
      body: JSON.stringify({ branchId, action }),
    }, orgId);
    await load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold flex items-center gap-2"><Users className="w-6 h-6 text-[#D6A64B]" /> Team, Shifts &amp; Attendance</h2>
        <p className="text-xs text-slate-500 dark:text-[#9BA8BA]">Staff directory, shift clock-in/clock-out &amp; payroll rates</p>
      </div>

      <form onSubmit={handleAdd} className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-5 grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
        <input type="text" required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Staff Name" className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs" />
        <select value={role} onChange={(e) => setRole(e.target.value)} className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-2.5 py-2 text-xs">
          <option value="branch_manager">Branch Manager</option>
          <option value="cashier">Cashier</option>
          <option value="waiter">Waiter</option>
          <option value="kitchen_staff">Kitchen Staff</option>
          <option value="inventory_manager">Inventory Manager</option>
          <option value="delivery_staff">Delivery Staff</option>
        </select>
        <input type="text" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone" className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs" />
        <input type="number" value={hourlyRate} onChange={(e) => setHourlyRate(e.target.value)} placeholder="Hourly Rate" className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs font-mono" />
        <button type="submit" className="h-[38px] rounded-lg bg-[#D6A64B] text-[#0B1424] text-xs font-semibold cursor-pointer">Add Staff</button>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {employees.map((emp) => {
          const activeClock = attendance.find((a) => a.employeeId === emp.id && !a.clockOutAt);
          return (
            <div key={emp.id} className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-4 flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold">{emp.fullName}</div>
                <div className="text-xs text-slate-500 dark:text-[#9BA8BA] capitalize">
                  {emp.role.replace('_', ' ')} · {formatMoney(emp.hourlyRate, currency, locale)}/hr
                </div>
                {activeClock && (
                  <div className="text-[11px] text-emerald-500 mt-1 flex items-center gap-1">
                    <Clock className="w-3 h-3" /> Clocked in {formatDateTime(activeClock.clockInAt, locale)}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => handleAttendance(emp.id, activeClock ? 'clock_out' : 'clock_in')}
                className={`px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                  activeClock ? 'bg-amber-500 text-white' : 'bg-[#17263B] text-[#D6A64B] border border-[#D6A64B]/40'
                }`}
              >
                {activeClock ? 'Clock Out' : 'Clock In'}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const FinanceManager: React.FC<{ orgId: string; branchId: string; currency: string; locale: SupportedLocale }> = ({
  orgId,
  branchId,
  currency,
  locale,
}) => {
  const [expenses, setExpenses] = useState<Array<{ id: string; categoryName: string; description: string; amount: string; expenseDate: string }>>([]);
  const [cashSessions, setCashSessions] = useState<Array<{ id: string; openingBalance: string; expectedClosingBalance: string | null; actualClosingBalance: string | null; status: string; openedAt: string }>>([]);
  const [openingBalance, setOpeningBalance] = useState('15000');
  const [actualClosing, setActualClosing] = useState('');
  const [expCategory, setExpCategory] = useState('Branch Rent');
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');

  const load = async () => {
    const res = await authFetch(`/api/organizations/${orgId}/finance?branchId=${branchId}`, {}, orgId);
    if (res.ok) {
      const data = await res.json();
      setExpenses(data.expenses ?? []);
      setCashSessions(data.cashSessions ?? []);
    }
  };

  useEffect(() => {
    load();
  }, [orgId, branchId]);

  const openSession = cashSessions.find((s) => s.status === 'open');

  const handleOpenCash = async () => {
    await authFetch(`/api/organizations/${orgId}/finance/cash-sessions/open`, {
      method: 'POST',
      body: JSON.stringify({ branchId, openingBalance: Number(openingBalance) }),
    }, orgId);
    await load();
  };

  const handleCloseCash = async (sessionId: string) => {
    await authFetch(`/api/organizations/${orgId}/finance/cash-sessions/${sessionId}/close`, {
      method: 'POST',
      body: JSON.stringify({ actualClosingBalance: Number(actualClosing || 0) }),
    }, orgId);
    setActualClosing('');
    await load();
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expDesc.trim() || !expAmount) return;
    await authFetch(`/api/organizations/${orgId}/finance/expenses`, {
      method: 'POST',
      body: JSON.stringify({ branchId, categoryName: expCategory, description: expDesc.trim(), amount: Number(expAmount) }),
    }, orgId);
    setExpDesc('');
    setExpAmount('');
    await load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold flex items-center gap-2"><Wallet className="w-6 h-6 text-[#D6A64B]" /> Finance, Expenses &amp; Daily Reconciliation</h2>
        <p className="text-xs text-slate-500 dark:text-[#9BA8BA]">Cash register sessions, opening/closing balance variance &amp; operating expenses</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-5 space-y-4">
          <h3 className="text-sm font-semibold flex items-center gap-2"><Banknote className="w-4 h-4 text-[#D6A64B]" /> Cash Register Session</h3>
          {openSession ? (
            <div className="space-y-3 text-xs">
              <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30">
                Active Session Open · Opening Float: <strong className="font-mono">{formatMoney(openSession.openingBalance, currency, locale)}</strong>
              </div>
              <div className="flex gap-2">
                <input type="number" value={actualClosing} onChange={(e) => setActualClosing(e.target.value)} placeholder={`Actual Counted Cash (${currency})`} className="flex-1 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 font-mono" />
                <button type="button" onClick={() => handleCloseCash(openSession.id)} className="px-4 py-2 rounded-lg bg-[#D6A64B] text-[#0B1424] font-semibold cursor-pointer">
                  Close &amp; Reconcile
                </button>
              </div>
            </div>
          ) : (
            <div className="flex gap-2 text-xs">
              <input type="number" value={openingBalance} onChange={(e) => setOpeningBalance(e.target.value)} placeholder="Opening Cash Float" className="flex-1 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 font-mono" />
              <button type="button" onClick={handleOpenCash} className="px-4 py-2 rounded-lg bg-[#D6A64B] text-[#0B1424] font-semibold cursor-pointer">
                Open Cash Session
              </button>
            </div>
          )}

          <div className="divide-y divide-slate-100 dark:divide-white/5 text-xs pt-2">
            {cashSessions.slice(0, 5).map((cs) => (
              <div key={cs.id} className="py-2 flex justify-between">
                <span>{formatDateTime(cs.openedAt, locale)} · <span className="capitalize">{cs.status}</span></span>
                <span className="font-mono tabular-nums">
                  Open {formatMoney(cs.openingBalance, currency, locale)}
                  {cs.actualClosingBalance ? ` → Close ${formatMoney(cs.actualClosingBalance, currency, locale)}` : ''}
                </span>
              </div>
            ))}
          </div>
        </div>

        <form onSubmit={handleAddExpense} className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-5 space-y-3">
          <h3 className="text-sm font-semibold">Record Operating Expense</h3>
          <div className="grid grid-cols-2 gap-2">
            <select value={expCategory} onChange={(e) => setExpCategory(e.target.value)} className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-2.5 py-2 text-xs">
              <option value="Branch Rent">Branch Rent</option>
              <option value="Electricity & Gas Utilities">Electricity &amp; Gas Utilities</option>
              <option value="Staff Payroll">Staff Payroll</option>
              <option value="Marketing & Promotions">Marketing &amp; Promotions</option>
              <option value="Maintenance & Repairs">Maintenance &amp; Repairs</option>
            </select>
            <input type="number" required value={expAmount} onChange={(e) => setExpAmount(e.target.value)} placeholder={`Amount (${currency})`} className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs font-mono" />
            <input type="text" required value={expDesc} onChange={(e) => setExpDesc(e.target.value)} placeholder="Description (e.g. Monthly gas cylinder refill)" className="col-span-2 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs" />
          </div>
          <button type="submit" className="px-4 py-2 rounded-lg bg-[#D6A64B] text-[#0B1424] text-xs font-semibold cursor-pointer">Post Expense</button>
        </form>
      </div>

      <div className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-5">
        <h3 className="text-sm font-semibold mb-3">Expense Ledger</h3>
        <div className="divide-y divide-slate-100 dark:divide-white/5 text-xs">
          {expenses.map((ex) => (
            <div key={ex.id} className="py-2.5 flex justify-between">
              <div>
                <div className="font-semibold">{ex.categoryName}</div>
                <div className="text-slate-500 dark:text-[#9BA8BA]">{ex.description} · {formatDateTime(ex.expenseDate, locale)}</div>
              </div>
              <div className="font-mono tabular-nums font-semibold text-red-500">-{formatMoney(ex.amount, currency, locale)}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
