// ============================================================================
// src/utils/financeReport.js
// Monthly Expense, Savings (Alkansya + Goals) & Utang Report (Text & CSV)
// ============================================================================

import { Share } from 'react-native';
import { Paths, File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { MONTH_NAMES, toLocalDateKey, formatPeso } from './helpers';
import { ALKANSYA_GOAL_ID, computeOverallSavingsStats } from './savingsSync';

export function getMonthKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function shiftMonthKey(monthKey, delta) {
  const [y, m] = (monthKey || getMonthKey()).split('-').map(Number);
  const dt = new Date(y || new Date().getFullYear(), (m || 1) - 1 + delta, 1);
  return getMonthKey(dt);
}

export function formatMonthKeyLabel(monthKey) {
  const [y, m] = (monthKey || getMonthKey()).split('-').map(Number);
  if (!y || !m) return monthKey;
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

export function computeMonthlyFinanceSummary({
  monthKey,
  expenses = [],
  savingsGoals = [],
  savingsEntries = [],
  debts = [],
  monthlyBudgetLimit = 0
}) {
  const mk = monthKey || getMonthKey();
  const monthExpenses = expenses
    .filter((e) => e && toLocalDateKey(e.createdAt).startsWith(mk))
    .sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));

  let cashIn = 0;
  let totalSpent = 0;
  const catMap = {};

  for (const e of monthExpenses) {
    const amt = Number(e.amount) || 0;
    if (e.kind === 'CASH_IN') {
      cashIn += amt;
    } else {
      totalSpent += amt;
      const cat = e.category || 'Other';
      catMap[cat] = (catMap[cat] || 0) + amt;
    }
  }

  const topCategories = Object.entries(catMap)
    .map(([category, amount]) => ({
      category,
      amount: Math.round(amount * 100) / 100,
      pct: totalSpent > 0 ? Math.round((amount / totalSpent) * 100) : 0
    }))
    .sort((a, b) => b.amount - a.amount);

  const monthSavings = savingsEntries
    .filter((e) => e && toLocalDateKey(e.createdAt).startsWith(mk))
    .sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));

  let alkansyaNet = 0;
  let goalsNet = 0;
  for (const s of monthSavings) {
    const signed = s.kind === 'WITHDRAW' ? -(Number(s.amount) || 0) : Number(s.amount) || 0;
    if (s.goalId === ALKANSYA_GOAL_ID) alkansyaNet += signed;
    else goalsNet += signed;
  }

  const overallSavings = computeOverallSavingsStats(savingsGoals, savingsEntries);

  let owedToMeOpen = 0;
  let iOweOpen = 0;
  for (const d of debts) {
    if (!d || d.isSettled) continue;
    const rem = Math.max(0, (Number(d.totalAmount) || 0) - (Number(d.paidAmount) || 0));
    if (d.direction === 'I_OWE') iOweOpen += rem;
    else owedToMeOpen += rem;
  }

  const netCashFlow = Math.round((cashIn - totalSpent) * 100) / 100;

  return {
    monthKey: mk,
    monthLabel: formatMonthKeyLabel(mk),
    cashIn: Math.round(cashIn * 100) / 100,
    totalSpent: Math.round(totalSpent * 100) / 100,
    netCashFlow,
    monthlyBudgetLimit: Number(monthlyBudgetLimit) || 0,
    topCategories,
    monthExpenses,
    monthSavings,
    alkansyaNet: Math.round(alkansyaNet * 100) / 100,
    goalsNet: Math.round(goalsNet * 100) / 100,
    totalSavedAllTime: overallSavings.totalSaved,
    alkansyaBalanceAllTime: overallSavings.alkansyaSaved,
    goalsBalanceAllTime: overallSavings.goalsSaved,
    owedToMeOpen: Math.round(owedToMeOpen * 100) / 100,
    iOweOpen: Math.round(iOweOpen * 100) / 100
  };
}

export function buildMonthlyTextReport(params) {
  const s = computeMonthlyFinanceSummary(params);
  const lines = [
    `SecondBrain Monthly Finance Report`,
    `Month: ${s.monthLabel}`,
    `────────────────────────`,
    `CASH & EXPENSES`,
    `• Cash Added:   +${formatPeso(s.cashIn)}`,
    `• Total Spent:  -${formatPeso(s.totalSpent)}`,
    `• Net Flow:     ${s.netCashFlow >= 0 ? '+' : ''}${formatPeso(s.netCashFlow)}`
  ];

  if (s.monthlyBudgetLimit > 0) {
    const pct = Math.round((s.totalSpent / s.monthlyBudgetLimit) * 100);
    const over = s.totalSpent - s.monthlyBudgetLimit;
    lines.push(
      `• Budget Cap:   ${formatPeso(s.monthlyBudgetLimit)} (${pct}% used${
        over > 0 ? ` — OVER by ${formatPeso(over)}` : ''
      })`
    );
  }

  if (s.topCategories.length > 0) {
    lines.push(``, `TOP SPENDING CATEGORIES`);
    s.topCategories.forEach((c, idx) => {
      lines.push(`${idx + 1}. ${c.category}: ${formatPeso(c.amount)} (${c.pct}%)`);
    });
  }

  lines.push(
    ``,
    `SAVINGS (ALKANSYA + GOALS)`,
    `• Added this month (Alkansya): ${s.alkansyaNet >= 0 ? '+' : ''}${formatPeso(s.alkansyaNet)}`,
    `• Added this month (Goals):    ${s.goalsNet >= 0 ? '+' : ''}${formatPeso(s.goalsNet)}`,
    `• Total Savings Balance:       ${formatPeso(s.totalSavedAllTime)} (Alkansya: ${formatPeso(
      s.alkansyaBalanceAllTime
    )} | Goals: ${formatPeso(s.goalsBalanceAllTime)})`
  );

  if (s.owedToMeOpen > 0 || s.iOweOpen > 0) {
    lines.push(
      ``,
      `UTANG / IOU (OPEN)`,
      `• Owes Me: ${formatPeso(s.owedToMeOpen)}`,
      `• I Owe:   ${formatPeso(s.iOweOpen)}`
    );
  }

  lines.push(``, `Generated by SecondBrain Vault`);
  return lines.join('\n');
}

function csvEscape(val) {
  const str = String(val ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildMonthlyCsvContent(params) {
  const s = computeMonthlyFinanceSummary(params);
  const goalNameMap = new Map(
    (params.savingsGoals || []).map((g) => [g.id, g.title || 'Goal'])
  );

  const rows = [
    ['Date', 'Section', 'Type', 'Title / Target', 'Category / By', 'Amount (PHP)', 'Note']
  ];

  for (const e of s.monthExpenses) {
    rows.push([
      toLocalDateKey(e.createdAt),
      'Expenses',
      e.kind === 'CASH_IN' ? 'Cash Added' : 'Expense',
      e.title || '',
      e.category || '',
      e.kind === 'CASH_IN' ? Number(e.amount || 0) : -Number(e.amount || 0),
      ''
    ]);
  }

  for (const se of s.monthSavings) {
    const isAlk = se.goalId === ALKANSYA_GOAL_ID;
    rows.push([
      toLocalDateKey(se.createdAt),
      'Savings',
      se.kind === 'WITHDRAW' ? 'Withdraw' : 'Deposit',
      isAlk ? 'Alkansya' : goalNameMap.get(se.goalId) || 'Savings Goal',
      se.byName || 'Me',
      se.kind === 'WITHDRAW' ? -Number(se.amount || 0) : Number(se.amount || 0),
      se.note || ''
    ]);
  }

  rows.push([]);
  rows.push(['SUMMARY', s.monthLabel, 'Cash Added', '', '', s.cashIn, '']);
  rows.push(['SUMMARY', s.monthLabel, 'Total Spent', '', '', -s.totalSpent, '']);
  rows.push(['SUMMARY', s.monthLabel, 'Net Cash Flow', '', '', s.netCashFlow, '']);
  rows.push(['SUMMARY', s.monthLabel, 'Alkansya Net (Month)', '', '', s.alkansyaNet, '']);
  rows.push(['SUMMARY', s.monthLabel, 'Goals Net (Month)', '', '', s.goalsNet, '']);
  rows.push(['SUMMARY', s.monthLabel, 'Total Savings Balance', '', '', s.totalSavedAllTime, '']);

  return rows.map((r) => r.map(csvEscape).join(',')).join('\n');
}

export async function shareMonthlyTextReport(params) {
  const text = buildMonthlyTextReport(params);
  const label = formatMonthKeyLabel(params.monthKey);
  await Share.share({
    title: `SecondBrain Report — ${label}`,
    message: text
  });
}

export async function exportMonthlyCsvFile(params) {
  const mk = params.monthKey || getMonthKey();
  const csv = buildMonthlyCsvContent(params);
  const fileName = `SecondBrain_Report_${mk}.csv`;

  const csvFile = new File(Paths.cache, fileName);
  if (csvFile.exists) {
    csvFile.delete();
  }
  csvFile.create({ intermediates: true, overwrite: true });
  await csvFile.write(csv);

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('File sharing is not available on this device.');
  }
  await Sharing.shareAsync(csvFile.uri, {
    mimeType: 'text/csv',
    dialogTitle: `Export ${formatMonthKeyLabel(mk)} CSV Report`,
    UTI: 'public.comma-separated-values-text'
  });
}
