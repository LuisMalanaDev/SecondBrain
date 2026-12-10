// ============================================================================
// src/utils/supabaseSavings.js
// Real-Time Cloud Sync ONLY for "Save Together" Savings Goals via Supabase.
// All Notes, Passwords, Photos, Voice, Expenses, Alkansya & Solo Goals remain
// 100% offline on the device.
// ============================================================================

import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { formatPeso, nowIso } from './helpers';
import { computeSavingsGoalStats } from './savingsSync';

export const SUPABASE_URL = 'https://ujfpmfxtaatupnbcobjz.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_tSYCjdYYgUwcl6ZiP-CTlA_QpDefIZS';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    storage: AsyncStorage,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false
  }
});

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_CODE_REGEX = /SBV-[A-Z0-9]{6}/i;

export function generateRoomCode() {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return `SBV-${code}`;
}

export function extractRoomCode(rawInput = '') {
  if (!rawInput || typeof rawInput !== 'string') return null;
  const fullMatch = rawInput.toUpperCase().match(ROOM_CODE_REGEX);
  if (fullMatch) return fullMatch[0];

  const compact = rawInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (compact.length === 6) {
    return `SBV-${compact}`;
  }
  if (compact.length === 9 && compact.startsWith('SBV')) {
    return `SBV-${compact.slice(3)}`;
  }
  return null;
}

export function containsRoomCode(text = '') {
  if (!text || typeof text !== 'string') return false;
  return ROOM_CODE_REGEX.test(text);
}

export function buildRoomInviteLink(roomCode) {
  return `secondbrain://savings?room=${roomCode}`;
}

export function buildRoomInviteMessage(goal, allEntries = []) {
  const code = goal.roomCode || '';
  const stats = computeSavingsGoalStats(goal, allEntries);
  const progressStr =
    stats.targetAmount > 0
      ? `${formatPeso(stats.savedAmount)} / ${formatPeso(stats.targetAmount)} (${stats.progressPct}%)`
      : formatPeso(stats.savedAmount);

  return [
    `SecondBrain Save Together Invite`,
    `Goal: ${goal.title}`,
    `Progress: ${progressStr}`,
    `Invite Code: ${code}`,
    ``,
    `Open SecondBrain → Savings → Goals → Join Code and enter:`,
    code,
    ``,
    `Or tap: ${buildRoomInviteLink(code)}`
  ].join('\n');
}

function goalToCloudRow(goal) {
  return {
    id: goal.id,
    room_code: goal.roomCode || generateRoomCode(),
    title: goal.title || 'Shared Savings',
    target_amount: Number(goal.targetAmount || 0),
    target_date: goal.targetDate || null,
    category: goal.category || 'Date Fund',
    owner_name: goal.ownerName || 'Me',
    partner_name: goal.partnerName || 'Partner',
    note: goal.note || '',
    created_at: goal.createdAt || nowIso(),
    updated_at: goal.updatedAt || nowIso()
  };
}

export function cloudRowToGoal(row, existingMyRole = 'PARTNER') {
  return {
    id: row.id,
    roomCode: row.room_code || null,
    title: row.title || 'Shared Savings',
    targetAmount: Number(row.target_amount || 0),
    targetDate: row.target_date || null,
    category: row.category || 'Date Fund',
    mode: 'TOGETHER',
    myRole: existingMyRole === 'OWNER' ? 'OWNER' : 'PARTNER',
    ownerName: row.owner_name || 'Me',
    partnerName: row.partner_name || 'Partner',
    note: row.note || '',
    createdAt: row.created_at || nowIso(),
    updatedAt: row.updated_at || nowIso()
  };
}

function entryToCloudRow(entry) {
  return {
    id: entry.id,
    goal_id: entry.goalId,
    kind: entry.kind === 'WITHDRAW' ? 'WITHDRAW' : 'DEPOSIT',
    amount: Number(entry.amount || 0),
    by_role: entry.byRole === 'PARTNER' ? 'PARTNER' : 'OWNER',
    by_name: entry.byName || '',
    note: entry.note || '',
    created_at: entry.createdAt || nowIso()
  };
}

export function cloudRowToEntry(row) {
  return {
    id: row.id,
    goalId: row.goal_id,
    kind: row.kind === 'WITHDRAW' ? 'WITHDRAW' : 'DEPOSIT',
    amount: Number(row.amount || 0),
    byRole: row.by_role === 'PARTNER' ? 'PARTNER' : 'OWNER',
    byName: row.by_name || '',
    note: row.note || '',
    createdAt: row.created_at || nowIso()
  };
}

export async function pushSharedGoalToCloud(goal) {
  try {
    const row = goalToCloudRow(goal);
    const { data, error } = await supabase
      .from('shared_savings_goals')
      .upsert(row, { onConflict: 'id' })
      .select()
      .maybeSingle();

    if (error) return { ok: false, error: error.message };
    return { ok: true, goal: data ? cloudRowToGoal(data, goal.myRole || 'OWNER') : goal };
  } catch (e) {
    return { ok: false, error: e?.message || 'Offline — saved locally' };
  }
}

export async function pushSharedEntryToCloud(entry) {
  try {
    const row = entryToCloudRow(entry);
    const { error } = await supabase
      .from('shared_savings_entries')
      .upsert(row, { onConflict: 'id' });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e?.message || 'Offline — saved locally' };
  }
}

export async function pushGoalAndEntriesToCloud(goal, allEntries = []) {
  const goalRes = await pushSharedGoalToCloud(goal);
  if (!goalRes.ok) return goalRes;

  const goalEntries = allEntries.filter((e) => e && e.goalId === goal.id);
  if (goalEntries.length > 0) {
    try {
      const rows = goalEntries.map(entryToCloudRow);
      const { error } = await supabase
        .from('shared_savings_entries')
        .upsert(rows, { onConflict: 'id' });
      if (error) return { ok: false, error: error.message };
    } catch (e) {
      return { ok: false, error: e?.message || 'Offline — saved locally' };
    }
  }
  return { ok: true, goal: goalRes.goal };
}

export async function deleteSharedEntryFromCloud(entryId) {
  try {
    const { error } = await supabase
      .from('shared_savings_entries')
      .delete()
      .eq('id', entryId);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e?.message || 'Offline' };
  }
}

export async function deleteSharedGoalFromCloud(goalId) {
  try {
    const { error } = await supabase
      .from('shared_savings_goals')
      .delete()
      .eq('id', goalId);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e?.message || 'Offline' };
  }
}

export async function fetchSharedGoalByRoomCode(rawCode) {
  const roomCode = extractRoomCode(rawCode);
  if (!roomCode) {
    return { ok: false, error: 'Enter a valid 6-character code (e.g. SBV-K7M4P2).' };
  }

  try {
    const { data: goalRow, error: goalErr } = await supabase
      .from('shared_savings_goals')
      .select('*')
      .eq('room_code', roomCode)
      .maybeSingle();

    if (goalErr) {
      return { ok: false, error: goalErr.message || 'Could not reach Supabase.' };
    }
    if (!goalRow) {
      return {
        ok: false,
        error: `No Save Together goal found for "${roomCode}". Double-check the code with your partner.`
      };
    }

    const { data: entryRows, error: entryErr } = await supabase
      .from('shared_savings_entries')
      .select('*')
      .eq('goal_id', goalRow.id)
      .order('created_at', { ascending: false });

    if (entryErr) {
      return { ok: false, error: entryErr.message || 'Could not load goal entries.' };
    }

    const goal = cloudRowToGoal(goalRow, 'PARTNER');
    const entries = (entryRows || []).map(cloudRowToEntry);
    return { ok: true, goal, entries };
  } catch (e) {
    return { ok: false, error: 'No internet connection. Connect to Wi-Fi/data and try again.' };
  }
}

/**
 * Bidirectional sync for all local Save Together goals:
 * - Pushes any locally created Save Together goals/entries made while offline
 * - Pulls latest goal edits & partner entries from Supabase
 */
export async function syncAllSharedGoalsFromCloud(localGoals = [], localEntries = []) {
  const sharedLocal = localGoals.filter((g) => g && g.mode === 'TOGETHER' && g.roomCode);
  if (sharedLocal.length === 0) {
    return { ok: true, updatedGoals: [], goalEntriesMap: {} };
  }

  try {
    const goalIds = sharedLocal.map((g) => g.id);

    const [{ data: cloudGoals, error: gErr }, { data: cloudEntries, error: eErr }] =
      await Promise.all([
        supabase.from('shared_savings_goals').select('*').in('id', goalIds),
        supabase
          .from('shared_savings_entries')
          .select('*')
          .in('goal_id', goalIds)
          .order('created_at', { ascending: false })
      ]);

    if (gErr || eErr) {
      return { ok: false, error: gErr?.message || eErr?.message };
    }

    const cloudGoalMap = new Map((cloudGoals || []).map((r) => [r.id, r]));
    const cloudEntriesByGoal = new Map();
    for (const row of cloudEntries || []) {
      const list = cloudEntriesByGoal.get(row.goal_id) || [];
      list.push(cloudRowToEntry(row));
      cloudEntriesByGoal.set(row.goal_id, list);
    }

    const updatedGoals = [];
    const goalEntriesMap = {};

    for (const localGoal of sharedLocal) {
      const cloudRow = cloudGoalMap.get(localGoal.id);
      const localGoalEntries = localEntries.filter((e) => e.goalId === localGoal.id);

      if (!cloudRow) {
        // Local shared goal hasn't been uploaded yet (created while offline) -> push it now!
        await pushGoalAndEntriesToCloud(localGoal, localGoalEntries);
        updatedGoals.push(localGoal);
        goalEntriesMap[localGoal.id] = localGoalEntries;
        continue;
      }

      const remoteGoal = cloudRowToGoal(cloudRow, localGoal.myRole || 'OWNER');
      const localNewer = (localGoal.updatedAt || '') > (remoteGoal.updatedAt || '');
      if (localNewer) {
        await pushSharedGoalToCloud(localGoal);
        updatedGoals.push(localGoal);
      } else {
        updatedGoals.push(remoteGoal);
      }

      const remoteEntries = cloudEntriesByGoal.get(localGoal.id) || [];
      const remoteEntryIds = new Set(remoteEntries.map((e) => e.id));
      const offlineOnlyLocal = localGoalEntries.filter((e) => !remoteEntryIds.has(e.id));

      if (offlineOnlyLocal.length > 0) {
        await supabase
          .from('shared_savings_entries')
          .upsert(offlineOnlyLocal.map(entryToCloudRow), { onConflict: 'id' });
      }

      const mergedEntries = [...offlineOnlyLocal, ...remoteEntries].sort((a, b) =>
        (b.createdAt || '').localeCompare(a.createdAt || '')
      );
      goalEntriesMap[localGoal.id] = mergedEntries;
    }

    return { ok: true, updatedGoals, goalEntriesMap };
  } catch (e) {
    return { ok: false, error: e?.message || 'Offline' };
  }
}

/**
 * Live Supabase Realtime subscription for all Save Together goals on this phone.
 */
export function subscribeToSharedGoals(goalIds = [], handlers = {}) {
  if (!Array.isArray(goalIds) || goalIds.length === 0) {
    return () => {};
  }

  const idSet = new Set(goalIds);
  const channelName = `sbv_shared_savings_${Date.now()}`;

  const channel = supabase
    .channel(channelName)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'shared_savings_entries' },
      (payload) => {
        const row = payload.new && Object.keys(payload.new).length > 0 ? payload.new : payload.old;
        const gid = row?.goal_id;
        if (!gid || !idSet.has(gid)) return;

        if (payload.eventType === 'DELETE') {
          if (row?.id) handlers.onEntryDelete?.(row.id, gid);
        } else if (payload.new?.id) {
          handlers.onEntryUpsert?.(cloudRowToEntry(payload.new));
        }
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'shared_savings_goals' },
      (payload) => {
        const row = payload.new && Object.keys(payload.new).length > 0 ? payload.new : payload.old;
        const gid = row?.id;
        if (!gid || !idSet.has(gid)) return;

        if (payload.eventType === 'UPDATE' || payload.eventType === 'INSERT') {
          handlers.onGoalUpdate?.(payload.new);
        }
      }
    )
    .subscribe((status) => {
      handlers.onStatusChange?.(status);
    });

  return () => {
    try {
      supabase.removeChannel(channel);
    } catch (e) {}
  };
}
