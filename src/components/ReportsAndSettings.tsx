import React, { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, KeyRound, Printer, Shield, UserPlus } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatDateTime, formatMoney } from '../shared/localization.ts';
import type { BusinessRole, SupportedLocale } from '../shared/types.ts';

export const ReportsCenter: React.FC<{ orgId: string; branchId: string; currency: string; locale: SupportedLocale }> = ({
  orgId,
  branchId,
  currency,
  locale,
}) => {
  const [reportData, setReportData] = useState<{
    orders: Array<{ orderNumber: string; channel: string; status: string; subtotal: string; discountAmount: string; taxAmount: string; totalAmount: string; createdAt: string }>;
    expenses: Array<{ categoryName: string; description: string; amount: string; expenseDate: string }>;
  } | null>(null);

  useEffect(() => {
    Promise.all([
      authFetch(`/api/organizations/${orgId}/orders?branchId=${branchId}`, {}, orgId).then((r) => r.json()),
      authFetch(`/api/organizations/${orgId}/finance?branchId=${branchId}`, {}, orgId).then((r) => r.json()),
    ]).then(([o, f]) => {
      setReportData({ orders: o.orders ?? [], expenses: f.expenses ?? [] });
    });
  }, [orgId, branchId]);

  const downloadCsv = () => {
    if (!reportData) return;
    const rows = [
      ['OrderNumber', 'Channel', 'Status', 'Subtotal', 'Discount', 'Tax', 'Total', 'CreatedAt'],
      ...reportData.orders.map((o) => [o.orderNumber, o.channel, o.status, o.subtotal, o.discountAmount, o.taxAmount, o.totalAmount, o.createdAt]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `restaurantos-sales-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold flex items-center gap-2"><FileSpreadsheet className="w-6 h-6 text-[#D6A64B]" /> Reports &amp; Exports</h2>
          <p className="text-xs text-slate-500 dark:text-[#9BA8BA]">Sales, daily closing, expense summaries &amp; CSV / Print-to-PDF exports</p>
        </div>
        <div className="flex gap-2 no-print">
          <button type="button" onClick={downloadCsv} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D6A64B] text-[#0B1424] text-xs font-semibold cursor-pointer">
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
          <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-white/15 text-xs font-semibold cursor-pointer">
            <Printer className="w-3.5 h-3.5" /> Print / Save PDF
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-4">
          <div className="text-xs text-slate-500 dark:text-[#9BA8BA]">Orders in Report</div>
          <div className="text-xl font-bold font-mono mt-1">{reportData?.orders.length ?? 0}</div>
        </div>
        <div className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-4">
          <div className="text-xs text-slate-500 dark:text-[#9BA8BA]">Total Sales Value</div>
          <div className="text-xl font-bold font-mono mt-1">
            {formatMoney((reportData?.orders ?? []).reduce((a, b) => a + Number(b.totalAmount), 0), currency, locale)}
          </div>
        </div>
        <div className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-4">
          <div className="text-xs text-slate-500 dark:text-[#9BA8BA]">Recorded Expenses</div>
          <div className="text-xl font-bold font-mono mt-1">
            {formatMoney((reportData?.expenses ?? []).reduce((a, b) => a + Number(b.amount), 0), currency, locale)}
          </div>
        </div>
      </div>
    </div>
  );
};

export const SettingsAndLicensing: React.FC<{
  orgId: string;
  orgName: string;
  locale: SupportedLocale;
  onBranchCreated: () => Promise<void>;
}> = ({ orgId, orgName, locale, onBranchCreated }) => {
  const [settings, setSettings] = useState<{ receiptHeader: string; receiptFooter: string; autoDeductInventory: boolean; liveMenuGuardianEnabled: boolean } | null>(null);
  const [licenses, setLicenses] = useState<Array<{ id: string; licenseKey: string; edition: string; status: string; maxBranches: number; maxDevices: number; signedToken: string }>>([]);
  const [integrations, setIntegrations] = useState<Array<{ provider: string; displayName: string; category: string; configured: boolean; statusMessage: string }>>([]);
  const [auditLogs, setAuditLogs] = useState<Array<{ id: string; action: string; actorRole: string; entityType: string; createdAt: string }>>([]);
  const [members, setMembers] = useState<Array<{ id: string; invitedEmail: string; role: string; status: string }>>([]);

  const [newBranchName, setNewBranchName] = useState('');
  const [newBranchCode, setNewBranchCode] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<BusinessRole>('branch_manager');
  const [licenseInput, setLicenseInput] = useState('');

  const load = async () => {
    const [setRes, teamRes] = await Promise.all([
      authFetch(`/api/organizations/${orgId}/settings`, {}, orgId),
      authFetch(`/api/organizations/${orgId}/team`, {}, orgId),
    ]);
    if (setRes.ok) {
      const s = await setRes.json();
      setSettings(s.settings);
      setLicenses(s.licenses ?? []);
      setIntegrations(s.integrations ?? []);
      setAuditLogs(s.auditLogs ?? []);
    }
    if (teamRes.ok) {
      setMembers((await teamRes.json()).members ?? []);
    }
  };

  useEffect(() => {
    load();
  }, [orgId]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    await authFetch(`/api/organizations/${orgId}/settings`, {
      method: 'PATCH',
      body: JSON.stringify(settings),
    }, orgId);
    await load();
  };

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBranchName.trim() || !newBranchCode.trim()) return;
    await authFetch(`/api/organizations/${orgId}/branches`, {
      method: 'POST',
      body: JSON.stringify({ name: newBranchName.trim(), code: newBranchCode.trim() }),
    }, orgId);
    setNewBranchName('');
    setNewBranchCode('');
    await onBranchCreated();
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    await authFetch(`/api/organizations/${orgId}/team/invite`, {
      method: 'POST',
      body: JSON.stringify({ email: inviteEmail.trim(), role: inviteRole }),
    }, orgId);
    setInviteEmail('');
    await load();
  };

  const handleActivateLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!licenseInput.trim()) return;
    await authFetch(`/api/organizations/${orgId}/license/activate`, {
      method: 'POST',
      body: JSON.stringify({ licenseKey: licenseInput.trim(), edition: 'multi_branch_pro' }),
    }, orgId);
    setLicenseInput('');
    await load();
  };

  const handleTransferLicense = async () => {
    await authFetch(`/api/organizations/${orgId}/license/transfer`, { method: 'POST', body: '{}' }, orgId);
    await load();
  };

  const handleExportJson = async () => {
    const res = await authFetch(`/api/organizations/${orgId}/export`, {}, orgId);
    if (!res.ok) return;
    const json = await res.json();
    const blob = new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${orgName.toLowerCase().replace(/\s+/g, '-')}-backup.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeLicense = licenses.find((l) => l.status === 'active');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold">Settings, RBAC &amp; Perpetual Licensing</h2>
          <p className="text-xs text-slate-500 dark:text-[#9BA8BA]">Multi-branch provisioning, one-time offline license, hardware adapters &amp; security audit logs</p>
        </div>
        <button type="button" onClick={handleExportJson} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-white/15 text-xs font-semibold cursor-pointer">
          Export Full Organization Backup (JSON)
        </button>
      </div>

      {/* Perpetual One-Time License */}
      <div className="rounded-xl bg-white dark:bg-[#101C30] border border-[#D6A64B]/40 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold flex items-center gap-2"><KeyRound className="w-4 h-4 text-[#D6A64B]" /> One-Time Perpetual Software License</h3>
            <p className="text-xs text-slate-500 dark:text-[#9BA8BA] mt-0.5">
              Core local POS, KDS &amp; inventory operate perpetually without mandatory subscriptions. Optional cloud/AI services are billed separately.
            </p>
          </div>
          {activeLicense && (
            <button type="button" onClick={handleTransferLicense} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/15 text-xs font-medium cursor-pointer">
              Rotate / Transfer Key
            </button>
          )}
        </div>
        {activeLicense && (
          <div className="rounded-lg bg-slate-50 dark:bg-[#0B1424] border border-slate-200 dark:border-white/10 p-3 text-xs font-mono">
            Key: <strong className="text-[#D6A64B]">{activeLicense.licenseKey}</strong> · Edition: {activeLicense.edition} · Max Branches: {activeLicense.maxBranches} · Offline Signed Token Active
          </div>
        )}
        <form onSubmit={handleActivateLicense} className="flex gap-2">
          <input type="text" value={licenseInput} onChange={(e) => setLicenseInput(e.target.value)} placeholder="Enter Perpetual License Key (e.g. ROS-PRO-2026-XXXX)" className="flex-1 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs font-mono" />
          <button type="submit" className="px-4 py-2 rounded-lg bg-[#D6A64B] text-[#0B1424] text-xs font-semibold cursor-pointer">Activate Key</button>
        </form>
      </div>

      {/* Branch & Team Management */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={handleCreateBranch} className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-5 space-y-3">
          <h3 className="text-sm font-semibold">Add New Branch</h3>
          <div className="grid grid-cols-3 gap-2">
            <input type="text" required value={newBranchName} onChange={(e) => setNewBranchName(e.target.value)} placeholder="Branch Name" className="col-span-2 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs" />
            <input type="text" required value={newBranchCode} onChange={(e) => setNewBranchCode(e.target.value)} placeholder="Code (ISB-02)" className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs font-mono" />
          </div>
          <button type="submit" className="px-4 py-2 rounded-lg bg-[#17263B] text-[#D6A64B] border border-[#D6A64B]/40 text-xs font-semibold cursor-pointer">Provision Branch</button>
        </form>

        <form onSubmit={handleInvite} className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-5 space-y-3">
          <h3 className="text-sm font-semibold flex items-center gap-2"><UserPlus className="w-4 h-4 text-[#D6A64B]" /> Invite Staff &amp; Assign Role</h3>
          <div className="grid grid-cols-3 gap-2">
            <input type="email" required value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder="staff@restaurant.pk" className="col-span-2 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs" />
            <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value as BusinessRole)} className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-2 py-2 text-xs">
              <option value="admin">Admin</option>
              <option value="branch_manager">Branch Manager</option>
              <option value="cashier">Cashier</option>
              <option value="waiter">Waiter</option>
              <option value="kitchen_staff">Kitchen Staff</option>
              <option value="inventory_manager">Inventory Manager</option>
              <option value="accountant">Accountant</option>
              <option value="delivery_staff">Delivery Staff</option>
            </select>
          </div>
          <button type="submit" className="px-4 py-2 rounded-lg bg-[#D6A64B] text-[#0B1424] text-xs font-semibold cursor-pointer">Send Invite</button>
          <div className="text-xs text-slate-500 dark:text-[#9BA8BA] pt-1">
            Active &amp; Invited: {members.map((m) => `${m.invitedEmail} (${m.role})`).join(', ')}
          </div>
        </form>
      </div>

      {/* Receipt & Operational Preferences */}
      {settings && (
        <form onSubmit={handleSaveSettings} className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-5 space-y-3">
          <h3 className="text-sm font-semibold">Receipt &amp; Automation Settings</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input type="text" value={settings.receiptHeader} onChange={(e) => setSettings({ ...settings, receiptHeader: e.target.value })} placeholder="Receipt Header" className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs" />
            <input type="text" value={settings.receiptFooter} onChange={(e) => setSettings({ ...settings, receiptFooter: e.target.value })} placeholder="Receipt Footer" className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-3 py-2 text-xs" />
          </div>
          <div className="flex flex-wrap gap-6 text-xs pt-1">
            <label className="flex items-center gap-2"><input type="checkbox" checked={settings.autoDeductInventory} onChange={(e) => setSettings({ ...settings, autoDeductInventory: e.target.checked })} className="accent-[#D6A64B]" /> Auto-deduct recipe ingredients on order</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={settings.liveMenuGuardianEnabled} onChange={(e) => setSettings({ ...settings, liveMenuGuardianEnabled: e.target.checked })} className="accent-[#D6A64B]" /> Enable Live Menu Guardian alerts</label>
          </div>
          <button type="submit" className="px-4 py-2 rounded-lg bg-[#D6A64B] text-[#0B1424] text-xs font-semibold cursor-pointer">Save Settings</button>
        </form>
      )}

      {/* Hardware & External Integration Adapters */}
      <div className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-5 space-y-3">
        <h3 className="text-sm font-semibold">Hardware &amp; External Integration Adapters</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          {integrations.map((intg) => (
            <div key={intg.provider} className="rounded-lg border border-slate-200 dark:border-white/10 p-3">
              <div className="flex items-center justify-between font-semibold">
                <span>{intg.displayName}</span>
                <span className={intg.configured ? 'text-emerald-500' : 'text-amber-500'}>
                  {intg.configured ? 'Ready' : 'Unconfigured'}
                </span>
              </div>
              <div className="text-slate-500 dark:text-[#9BA8BA] mt-1">{intg.statusMessage}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Immutable Audit Logs */}
      <div className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-5">
        <h3 className="text-sm font-semibold flex items-center gap-2 mb-3"><Shield className="w-4 h-4 text-[#D6A64B]" /> Immutable Security &amp; Audit History</h3>
        <div className="divide-y divide-slate-100 dark:divide-white/5 text-xs">
          {auditLogs.slice(0, 12).map((a) => (
            <div key={a.id} className="py-2 flex justify-between">
              <span><strong>{a.action}</strong> · {a.entityType} ({a.actorRole})</span>
              <span className="font-mono text-slate-500">{formatDateTime(a.createdAt, locale)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
