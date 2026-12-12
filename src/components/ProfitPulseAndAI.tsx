import React, { useEffect, useState } from 'react';
import { BrainCircuit, Send, TrendingUp } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatMoney } from '../shared/localization.ts';
import type { ProfitPulseSummary, SupportedLocale } from '../shared/types.ts';

export const ProfitPulseModule: React.FC<{
  orgId: string;
  branchId: string;
  currency: string;
  locale: SupportedLocale;
}> = ({ orgId, branchId, currency, locale }) => {
  const [summary, setSummary] = useState<ProfitPulseSummary | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const res = await authFetch(`/api/organizations/${orgId}/profit-pulse?branchId=${branchId}`, {}, orgId);
        if (res.ok) setSummary((await res.json()).profitPulse);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [orgId, branchId]);

  if (loading) return <div className="py-12 text-center text-sm text-slate-500">Computing Profit Pulse...</div>;
  if (!summary) return null;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold flex items-center gap-2">
          <TrendingUp className="w-6 h-6 text-[#D6A64B]" /> Profit Pulse Financial Intelligence
        </h2>
        <p className="text-xs text-slate-500 dark:text-[#9BA8BA] mt-1">
          Verified P&amp;L breakdown separating tax liabilities, recipe COGS, packaging costs, contribution margin &amp; operating expenses
        </p>
      </div>

      {/* P&L Waterfall */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-4">
          <div className="text-xs text-slate-500 dark:text-[#9BA8BA]">Net Sales (Excl. Tax)</div>
          <div className="text-xl font-bold font-mono tabular-nums mt-1">{formatMoney(summary.netSales, currency, locale)}</div>
          <div className="text-[11px] text-slate-500 mt-1">Discounts: {formatMoney(summary.discounts, currency, locale)} · Refunds: {formatMoney(summary.refunds, currency, locale)}</div>
        </div>
        <div className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-4">
          <div className="text-xs text-slate-500 dark:text-[#9BA8BA]">Recipe + Packaging COGS</div>
          <div className="text-xl font-bold font-mono tabular-nums mt-1">
            {formatMoney(summary.recipeCosts + summary.packagingCosts, currency, locale)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Food Cost: {summary.foodCostPercentage}%</div>
        </div>
        <div className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-4">
          <div className="text-xs text-slate-500 dark:text-[#9BA8BA]">Contribution Margin (Not Net Profit)</div>
          <div className="text-xl font-bold font-mono tabular-nums mt-1 text-emerald-500">{formatMoney(summary.contributionMargin, currency, locale)}</div>
          <div className="text-[11px] text-slate-500 mt-1">{summary.contributionMarginPercentage}% margin</div>
        </div>
        <div className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-4">
          <div className="text-xs text-slate-500 dark:text-[#9BA8BA]">Estimated Operating Profit</div>
          <div className="text-xl font-bold font-mono tabular-nums mt-1 text-[#D6A64B]">{formatMoney(summary.estimatedOperatingProfit, currency, locale)}</div>
          <div className="text-[11px] text-slate-500 mt-1">OpEx: {formatMoney(summary.recordedOperatingExpenses, currency, locale)}</div>
        </div>
      </div>

      {/* Transparent Calculation Assumptions */}
      <div className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-5">
        <h3 className="text-sm font-semibold mb-2">Calculation Methodology &amp; Assumptions</h3>
        <ul className="space-y-1 text-xs text-slate-600 dark:text-[#9BA8BA] list-disc ps-5">
          {summary.assumptions.map((a, i) => <li key={i}>{a}</li>)}
          <li>Sales Tax Collected ({formatMoney(summary.taxCollected, currency, locale)}) is tracked separately as a pass-through tax liability.</li>
        </ul>
      </div>

      {/* Product Profitability */}
      <div className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 overflow-x-auto">
        <div className="p-4 border-b border-slate-200 dark:border-white/10 text-sm font-semibold">Dish-Level Profitability</div>
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-[#9BA8BA]">
              <th className="p-3.5 font-medium">Dish</th>
              <th className="p-3.5 font-medium text-right">Units</th>
              <th className="p-3.5 font-medium text-right">Net Revenue</th>
              <th className="p-3.5 font-medium text-right">Recipe Cost</th>
              <th className="p-3.5 font-medium text-right">Packaging</th>
              <th className="p-3.5 font-medium text-right">Contribution Margin</th>
              <th className="p-3.5 font-medium text-right">Margin %</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-white/5">
            {summary.productProfitability.map((p) => (
              <tr key={p.productId}>
                <td className="p-3.5 font-medium">{p.productName}</td>
                <td className="p-3.5 text-right font-mono tabular-nums">{p.unitsSold}</td>
                <td className="p-3.5 text-right font-mono tabular-nums">{formatMoney(p.netRevenue, currency, locale)}</td>
                <td className="p-3.5 text-right font-mono tabular-nums">{formatMoney(p.recipeCost, currency, locale)}</td>
                <td className="p-3.5 text-right font-mono tabular-nums">{formatMoney(p.packagingCost, currency, locale)}</td>
                <td className="p-3.5 text-right font-mono tabular-nums font-semibold text-[#D6A64B]">{formatMoney(p.contributionMargin, currency, locale)}</td>
                <td className="p-3.5 text-right font-mono tabular-nums">{p.marginPercent}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const IntelligenceAiPanel: React.FC<{ orgId: string; branchId: string; locale: SupportedLocale }> = ({
  orgId,
  branchId,
  locale,
}) => {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<Array<{ role: 'user' | 'assistant' | 'error'; text: string }>>([]);

  const quickQuestions = [
    'Why did my food costs increase?',
    'Which dishes have the highest contribution?',
    'Which ingredients are frequently wasted?',
    'What ingredients should I consider purchasing?',
    'Compare this week with last week.',
    'Summarize my branch performance.',
  ];

  const askAi = async (promptText: string) => {
    if (!promptText.trim() || loading) return;
    const q = promptText.trim();
    setMessages((prev) => [...prev, { role: 'user', text: q }]);
    setQuestion('');
    setLoading(true);
    try {
      const res = await authFetch(`/api/organizations/${orgId}/ai/query`, {
        method: 'POST',
        body: JSON.stringify({ question: q, branchId: branchId === 'all' ? undefined : branchId, language: locale }),
      }, orgId);
      const data = await res.json();
      if (!res.ok) {
        setMessages((prev) => [...prev, { role: 'error', text: data.error || 'AI service unavailable.' }]);
      } else {
        setMessages((prev) => [...prev, { role: 'assistant', text: data.answer }]);
      }
    } catch (err) {
      setMessages((prev) => [...prev, { role: 'error', text: err instanceof Error ? err.message : 'Network error' }]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h2 className="font-display text-2xl font-bold flex items-center gap-2">
          <BrainCircuit className="w-6 h-6 text-[#D6A64B]" /> Restaurant Intelligence AI
        </h2>
        <p className="text-xs text-slate-500 dark:text-[#9BA8BA] mt-1">
          Grounded exclusively in your authorized Cloud SQL sales, recipe costs, wastage &amp; branch records. Optional service — core POS runs locally without AI.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {quickQuestions.map((qq) => (
          <button
            key={qq}
            type="button"
            onClick={() => askAi(qq)}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#101C30] text-xs hover:border-[#D6A64B] transition-colors cursor-pointer"
          >
            {qq}
          </button>
        ))}
      </div>

      <div className="rounded-xl bg-white dark:bg-[#101C30] border border-slate-200 dark:border-white/10 p-5 space-y-4 min-h-[340px] flex flex-col justify-between">
        <div className="space-y-3 overflow-y-auto max-h-[420px]">
          {messages.length === 0 ? (
            <div className="py-14 text-center text-xs text-slate-500 dark:text-[#9BA8BA]">
              Ask a business question above to analyze food costs, dish margins, waste trends, or purchasing priorities.
            </div>
          ) : (
            messages.map((m, idx) => (
              <div
                key={idx}
                className={`rounded-xl p-3.5 text-sm whitespace-pre-wrap leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-[#D6A64B]/15 border border-[#D6A64B]/30 ms-8'
                    : m.role === 'error'
                      ? 'bg-red-500/10 border border-red-500/30 text-red-500'
                      : 'bg-slate-50 dark:bg-[#17263B]/60 border border-slate-200 dark:border-white/10 me-8'
                }`}
              >
                {m.text}
              </div>
            ))
          )}
          {loading && <div className="text-xs text-slate-500 dark:text-[#9BA8BA]">Analyzing authorized business records...</div>}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            askAi(question);
          }}
          className="flex gap-2 pt-3 border-t border-slate-200 dark:border-white/10"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about food costs, slow-moving dishes, wastage, or branch performance..."
            className="flex-1 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B1424] px-4 py-2.5 text-sm focus:outline-none focus:border-[#D6A64B]"
          />
          <button
            type="submit"
            disabled={loading || !question.trim()}
            className="px-5 py-2.5 rounded-xl bg-[#D6A64B] text-[#0B1424] text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Send className="w-4 h-4" /> Ask
          </button>
        </form>
      </div>
    </div>
  );
};
