// ============================================================================
// src/utils/supabasePartner.js
// Optional Consent-Based Partner Finance Helper via Supabase Realtime.
// Strictly Finance-Only (Cash/Expenses, Budget Limits, Alkansya & Goals).
// Private Notes, Passwords, Photos, Voice Memos, Tasks & Links NEVER leave device.
// ============================================================================

import { supabase } from './supabaseSavings';
import { computeExpenseStats, makeId, nowIso, toLocalDateKey } from './helpers';
import { computeOverallSavingsStats, computeSavingsGoalStats } from './savingsSync';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PAIR_CODE_REGEX = /PAIR-[A-Z0-9]{6}/i;

export function generatePairCode() {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return `PAIR-${code}`;
}

export function extractPairCode(rawInput = '') {
  if (!rawInput || typeof rawInput !== 'string') return null;
  const full = rawInput.toUpperCase().match(PAIR_CODE_REGEX);
  if (full) return full[0];
  const compact = rawInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (compact.length === 6) return `PAIR-${compact}`;
  if (compact.length === 10 && compact.startsWith('PAIR')) {
    return `PAIR-${compact.slice(4)}`;
  }
  return null;
}

export function containsPairCode(text = '') {
  if (!text || typeof text !== 'string') return false;
  return PAIR_CODE_REGEX.test(text);
}

export function buildPairInviteMessage(hostName = 'Partner', pairCode = '') {
  return [
    `SecondBrain Partner Helper Pair`,
    `${hostName} invited you to help manage their Expenses, Budget & Savings!`,
    `Pair Code: ${pairCode}`,
    ``,
    `Open SecondBrain → Sections → Partner Pair → Help My Partner and enter:`,
    pairCode,
    ``,
    `Or tap: secondbrain://partner?pair=${pairCode}`,
    `(Private notes, passwords & photos stay 100% hidden on their phone.)`
  ].join('\n');
}

/**
 * Builds a compact, strictly finance-only snapshot for the paired helper.
 * Notes, passwords, photos, voice memos, checklists, links & calendar are NEVER included.
 */
export function buildFinanceSnapshot({
  expenses = [],
  savingsGoals = [],
  savingsEntries = [],
  settings = {}
}) {
  const expStats = computeExpenseStats(expenses);
  const todayKey = toLocalDateKey(new Date());
  const monthPrefix = todayKey.slice(0, 7);

  let todaySpend = 0;
  let monthSpend = 0;
  for (const e of expenses) {
    if (!e || e.kind === 'CASH_IN') continue;
    const dk = toLocalDateKey(e.createdAt);
    const amt = Number(e.amount) || 0;
    if (dk === todayKey) todaySpend += amt;
    if (dk.startsWith(monthPrefix)) monthSpend += amt;
  }

  const savStats = computeOverallSavingsStats(savingsGoals, savingsEntries);

  const goals = savingsGoals.slice(0, 20).map((g) => {
    const st = computeSavingsGoalStats(g, savingsEntries);
    return {
      id: g.id,
      title: g.title || 'Goal',
      category: g.category || 'Wishlist',
      mode: g.mode === 'TOGETHER' ? 'TOGETHER' : 'SOLO',
      targetAmount: st.targetAmount,
      savedAmount: st.savedAmount,
      progressPct: st.progressPct
    };
  });

  const recentExpenses = [...expenses]
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
    .slice(0, 15)
    .map((e) => ({
      id: e.id,
      kind: e.kind === 'CASH_IN' ? 'CASH_IN' : 'EXPENSE',
      amount: Number(e.amount) || 0,
      title: e.title || '',
      category: e.category || '',
      createdAt: e.createdAt || ''
    }));

  return {
    cashBalance: Math.round(expStats.balance * 100) / 100,
    totalCashIn: Math.round(expStats.totalCashIn * 100) / 100,
    totalSpent: Math.round(expStats.totalSpent * 100) / 100,
    todaySpend: Math.round(todaySpend * 100) / 100,
    monthSpend: Math.round(monthSpend * 100) / 100,
    dailyBudgetLimit: Number(settings?.dailyBudgetLimit) || 0,
    monthlyBudgetLimit: Number(settings?.monthlyBudgetLimit) || 0,
    alkansyaBalance: savStats.alkansyaSaved,
    goalsSaved: savStats.goalsSaved,
    totalSavings: savStats.totalSaved,
    goals,
    recentExpenses,
    syncedAt: nowIso()
  };
}

export async function createPartnerPairing({
  hostName = 'Partner',
  allowExpenses = true,
  allowBudget = true,
  allowSavings = true,
  snapshot = {}
}) {
  const pairCode = generatePairCode();
  const ts = nowIso();
  try {
    const { data, error } = await supabase
      .from('partner_pairings')
      .insert({
        pair_code: pairCode,
        host_name: hostName.trim() || 'Partner',
        helper_name: '',
        allow_expenses: Boolean(allowExpenses),
        allow_budget: Boolean(allowBudget),
        allow_savings: Boolean(allowSavings),
        is_active: true,
        snapshot,
        created_at: ts,
        updated_at: ts
      })
      .select()
      .maybeSingle();

    if (error) return { ok: false, error: error.message };
    return { ok: true, pairing: data };
  } catch (e) {
    return { ok: false, error: e?.message || 'Could not reach Supabase. Check internet.' };
  }
}

export async function updatePartnerPairingPermissions(
  pairCode,
  { allowExpenses, allowBudget, allowSavings }
) {
  if (!pairCode) return { ok: false };
  try {
    const { data, error } = await supabase
      .from('partner_pairings')
      .update({
        allow_expenses: Boolean(allowExpenses),
        allow_budget: Boolean(allowBudget),
        allow_savings: Boolean(allowSavings),
        updated_at: nowIso()
      })
      .eq('pair_code', pairCode)
      .select()
      .maybeSingle();
    if (error) return { ok: false, error: error.message };
    return { ok: true, pairing: data };
  } catch (e) {
    return { ok: false, error: e?.message || 'Offline' };
  }
}

export async function uploadHostFinanceSnapshot(pairCode, snapshot) {
  if (!pairCode) return { ok: false };
  try {
    const { error } = await supabase
      .from('partner_pairings')
      .update({
        snapshot,
        updated_at: nowIso()
      })
      .eq('pair_code', pairCode);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e?.message || 'Offline' };
  }
}

export async function revokePartnerPairing(pairCode) {
  if (!pairCode) return { ok: true };
  try {
    const { error } = await supabase
      .from('partner_pairings')
      .delete()
      .eq('pair_code', pairCode);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e?.message || 'Offline' };
  }
}

export async function fetchPairingByCode(rawCode) {
  const pairCode = extractPairCode(rawCode);
  if (!pairCode) {
    return { ok: false, error: 'Enter a valid Pair Code (e.g. PAIR-K7M4P2).' };
  }
  try {
    const { data, error } = await supabase
      .from('partner_pairings')
      .select('*')
      .eq('pair_code', pairCode)
      .maybeSingle();

    if (error) return { ok: false, error: error.message };
    if (!data || !data.is_active) {
      return {
        ok: false,
        error: `No active Partner Pair found for "${pairCode}". Ask your partner to generate a Pair Code.`
      };
    }
    return { ok: true, pairing: data };
  } catch (e) {
    return { ok: false, error: 'Could not reach Supabase. Check your internet connection.' };
  }
}

export async function registerHelperOnPairing(pairCode, helperName = 'Partner') {
  try {
    const { data, error } = await supabase
      .from('partner_pairings')
      .update({
        helper_name: helperName.trim() || 'Partner',
        updated_at: nowIso()
      })
      .eq('pair_code', pairCode)
      .select()
      .maybeSingle();
    if (error) return { ok: false, error: error.message };
    return { ok: true, pairing: data };
  } catch (e) {
    return { ok: false, error: e?.message || 'Offline' };
  }
}

export async function sendPartnerAction({ pairCode, actionType, payload, byName = 'Partner' }) {
  if (!pairCode || !actionType) return { ok: false, error: 'Missing pairing info' };
  const id = makeId('pa');
  const ts = nowIso();
  try {
    const { data, error } = await supabase
      .from('partner_actions')
      .insert({
        id,
        pair_code: pairCode,
        action_type: actionType,
        payload: payload || {},
        by_name: byName.trim() || 'Partner',
        status: 'PENDING',
        created_at: ts
      })
      .select()
      .maybeSingle();

    if (error) return { ok: false, error: error.message };
    return { ok: true, action: data };
  } catch (e) {
    return { ok: false, error: e?.message || 'Could not send action. Check internet.' };
  }
}

export async function fetchPendingActionsForHost(pairCode) {
  if (!pairCode) return { ok: true, actions: [] };
  try {
    const { data, error } = await supabase
      .from('partner_actions')
      .select('*')
      .eq('pair_code', pairCode)
      .eq('status', 'PENDING')
      .order('created_at', { ascending: true });
    if (error) return { ok: false, actions: [], error: error.message };
    return { ok: true, actions: data || [] };
  } catch (e) {
    return { ok: false, actions: [], error: e?.message || 'Offline' };
  }
}

export async function fetchRecentActions(pairCode, limit = 40) {
  if (!pairCode) return { ok: true, actions: [] };
  try {
    const { data, error } = await supabase
      .from('partner_actions')
      .select('*')
      .eq('pair_code', pairCode)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) return { ok: false, actions: [], error: error.message };
    return { ok: true, actions: data || [] };
  } catch (e) {
    return { ok: false, actions: [], error: e?.message || 'Offline' };
  }
}

export async function markPartnerActionApplied(actionId) {
  if (!actionId) return { ok: false };
  try {
    const { error } = await supabase
      .from('partner_actions')
      .update({
        status: 'APPLIED',
        applied_at: nowIso()
      })
      .eq('id', actionId);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e?.message || 'Offline' };
  }
}

export function describePartnerAction(action) {
  if (!action) return '';
  const p = action.payload || {};
  const by = action.by_name || 'Partner';
  if (action.action_type === 'ADD_EXPENSE') {
    const verb = p.kind === 'CASH_IN' ? 'added cash' : 'logged expense';
    return `${by} ${verb} ₱${p.amount} (${p.title || p.category || 'Entry'})`;
  }
  if (action.action_type === 'SET_BUDGET') {
    return `${by} updated limits (Daily ₱${p.dailyBudgetLimit || 0} / Monthly ₱${p.monthlyBudgetLimit || 0})`;
  }
  if (action.action_type === 'ALKANSYA_TX') {
    const verb = p.kind === 'WITHDRAW' ? 'withdrew' : 'put';
    return `${by} ${verb} ₱${p.amount} ${p.kind === 'WITHDRAW' ? 'from' : 'into'} Alkansya`;
  }
  if (action.action_type === 'ADD_GOAL') {
    return `${by} created goal "${p.title}" (₱${p.targetAmount})`;
  }
  if (action.action_type === 'GOAL_TX') {
    const verb = p.kind === 'WITHDRAW' ? 'withdrew' : 'saved';
    return `${by} ${verb} ₱${p.amount} (${p.goalTitle || 'Goal'})`;
  }
  return `${by} sent an update`;
}

export function subscribeAsHost(pairCode, handlers = {}) {
  if (!pairCode) return () => {};
  const channel = supabase
    .channel(`sbv_host_${pairCode}_${Date.now()}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'partner_actions',
        filter: `pair_code=eq.${pairCode}`
      },
      (payload) => {
        if (payload.new) handlers.onNewAction?.(payload.new);
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'partner_pairings',
        filter: `pair_code=eq.${pairCode}`
      },
      (payload) => {
        if (payload.new) handlers.onPairingUpdate?.(payload.new);
      }
    )
    .subscribe((status) => handlers.onStatusChange?.(status));

  return () => {
    try {
      supabase.removeChannel(channel);
    } catch (e) {}
  };
}

export function subscribeAsHelper(pairCode, handlers = {}) {
  if (!pairCode) return () => {};
  const channel = supabase
    .channel(`sbv_helper_${pairCode}_${Date.now()}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'partner_pairings',
        filter: `pair_code=eq.${pairCode}`
      },
      (payload) => {
        if (payload.eventType === 'DELETE') {
          handlers.onPairingRevoked?.();
        } else if (payload.new) {
          if (!payload.new.is_active) handlers.onPairingRevoked?.();
          else handlers.onPairingUpdate?.(payload.new);
        }
      }
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'partner_actions',
        filter: `pair_code=eq.${pairCode}`
      },
      (payload) => {
        if (payload.new) handlers.onActionUpdate?.(payload.new);
      }
    )
    .subscribe((status) => handlers.onStatusChange?.(status));

  return () => {
    try {
      supabase.removeChannel(channel);
    } catch (e) {}
  };
}
