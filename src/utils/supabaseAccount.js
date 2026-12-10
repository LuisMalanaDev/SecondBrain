// ============================================================================
// src/utils/supabaseAccount.js
// Optional User Account & Cloud Vault Sync via Supabase Auth + RLS
// - Existing users with local data: safely claims & uploads all current data
// - New users on a fresh phone: starts cleanly at 0 records
// - Multi-device restore & non-destructive ID-based merge
// - Large local Photos & Voice audio files stay on-device (text & metadata sync)
// ============================================================================

import { supabase } from './supabaseSavings';

export const ACCOUNT_TABLE = 'user_vault_snapshots';

export const ACCOUNT_SUPABASE_SQL = `-- Run ONCE in Supabase SQL Editor (Project: ujfpmfxtaatupnbcobjz)
create table if not exists public.user_vault_snapshots (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text,
  snapshot_json jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.user_vault_snapshots enable row level security;

drop policy if exists "Users can view own vault snapshot" on public.user_vault_snapshots;
create policy "Users can view own vault snapshot"
  on public.user_vault_snapshots for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own vault snapshot" on public.user_vault_snapshots;
create policy "Users can insert own vault snapshot"
  on public.user_vault_snapshots for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own vault snapshot" on public.user_vault_snapshots;
create policy "Users can update own vault snapshot"
  on public.user_vault_snapshots for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own vault snapshot" on public.user_vault_snapshots;
create policy "Users can delete own vault snapshot"
  on public.user_vault_snapshots for delete
  using (auth.uid() = user_id);`;

function formatAccountUser(user) {
  if (!user) return null;
  const metaName = user.user_metadata?.display_name || user.user_metadata?.name || '';
  const fallbackName = (user.email || 'Account').split('@')[0];
  return {
    id: user.id,
    email: user.email || '',
    displayName: (metaName || fallbackName).trim()
  };
}

export async function getCurrentAccountSession() {
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data?.session?.user) return null;
    return formatAccountUser(data.session.user);
  } catch (e) {
    return null;
  }
}

export function onAccountAuthChange(callback) {
  try {
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      callback && callback(session?.user ? formatAccountUser(session.user) : null);
    });
    return () => {
      data?.subscription?.unsubscribe?.();
    };
  } catch (e) {
    return () => {};
  }
}

export async function signUpAccount(email, password, displayName = '') {
  try {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanName = String(displayName || '').trim() || cleanEmail.split('@')[0] || 'User';
    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        data: { display_name: cleanName }
      }
    });
    if (error) return { ok: false, error: error.message || 'Could not create account.' };

    // If Supabase "Confirm email" is enabled, session may be null until verified
    if (!data?.session && data?.user) {
      return {
        ok: false,
        needsEmailConfirm: true,
        error:
          'Check your email inbox to confirm your account, then sign in. (Tip: You can disable "Confirm email" in Supabase Auth → Providers → Email for instant sign-up.)'
      };
    }

    return { ok: true, user: formatAccountUser(data.user) };
  } catch (e) {
    return { ok: false, error: e?.message || 'Network error while creating account.' };
  }
}

export async function signInAccount(email, password) {
  try {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password
    });
    if (error) return { ok: false, error: error.message || 'Invalid email or password.' };
    return { ok: true, user: formatAccountUser(data.user) };
  } catch (e) {
    return { ok: false, error: e?.message || 'Network error while signing in.' };
  }
}

export async function signOutAccount() {
  try {
    await supabase.auth.signOut();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e?.message || 'Could not sign out.' };
  }
}

/**
 * Builds the sanitized snapshot payload synced to Supabase.
 * Large local file URIs (photos/voice recordings) stay on-device, while all text,
 * checklists, passwords, links, expenses, savings, utang, calendar, settings & companion sync.
 */
export function buildCloudSnapshotPayload({
  items = [],
  expenses = [],
  events = [],
  savingsGoals = [],
  savingsEntries = [],
  debts = [],
  settings = {},
  companionState = {},
  acknowledgedAlerts = {}
}) {
  const sanitizedItems = (items || [])
    .filter((i) => i && i.id)
    .map((i) => ({
      ...i,
      // Keep media metadata/notes without uploading binary device file blobs
      attachments: Array.isArray(i.attachments)
        ? i.attachments.filter((a) => typeof a === 'string' && a.startsWith('http'))
        : [],
      audioUri:
        typeof i.audioUri === 'string' && i.audioUri.startsWith('http') ? i.audioUri : null
    }));

  return {
    schemaVersion: 7,
    syncedAt: new Date().toISOString(),
    items: sanitizedItems,
    expenses: Array.isArray(expenses) ? expenses : [],
    events: Array.isArray(events) ? events : [],
    savingsGoals: Array.isArray(savingsGoals) ? savingsGoals : [],
    savingsEntries: Array.isArray(savingsEntries) ? savingsEntries : [],
    debts: Array.isArray(debts) ? debts : [],
    settings: settings && typeof settings === 'object' ? settings : {},
    companionState: companionState && typeof companionState === 'object' ? companionState : {},
    acknowledgedAlerts:
      acknowledgedAlerts && typeof acknowledgedAlerts === 'object' ? acknowledgedAlerts : {}
  };
}

export function countSnapshotRecords(snap) {
  if (!snap || typeof snap !== 'object') {
    return { items: 0, expenses: 0, events: 0, savings: 0, debts: 0, total: 0 };
  }
  const items = Array.isArray(snap.items) ? snap.items.length : 0;
  const expenses = Array.isArray(snap.expenses) ? snap.expenses.length : 0;
  const events = Array.isArray(snap.events) ? snap.events.length : 0;
  const savings =
    (Array.isArray(snap.savingsGoals) ? snap.savingsGoals.length : 0) +
    (Array.isArray(snap.savingsEntries) ? snap.savingsEntries.length : 0);
  const debts = Array.isArray(snap.debts) ? snap.debts.length : 0;
  return {
    items,
    expenses,
    events,
    savings,
    debts,
    total: items + expenses + events + savings + debts
  };
}

export function hasMeaningfulSnapshotData(snap) {
  return countSnapshotRecords(snap).total > 0;
}

function mergeByIdNewest(localList = [], cloudList = []) {
  const map = new Map();
  for (const item of cloudList || []) {
    if (item && item.id) map.set(item.id, item);
  }
  for (const item of localList || []) {
    if (!item || !item.id) continue;
    const prev = map.get(item.id);
    if (!prev) {
      map.set(item.id, item);
    } else {
      const localTs = item.updatedAt || item.createdAt || '';
      const cloudTs = prev.updatedAt || prev.createdAt || '';
      // Keep whichever version was modified more recently, preserving any local attachments/audioUri
      const winner = localTs >= cloudTs ? item : prev;
      map.set(item.id, {
        ...winner,
        attachments:
          Array.isArray(item.attachments) && item.attachments.length > 0
            ? item.attachments
            : winner.attachments || [],
        audioUri: item.audioUri || winner.audioUri || null
      });
    }
  }
  return Array.from(map.values()).sort((a, b) =>
    (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '')
  );
}

export function mergeVaultSnapshots(localSnap, cloudSnap) {
  const loc = localSnap || {};
  const cld = cloudSnap || {};

  const localComp = loc.companionState || {};
  const cloudComp = cld.companionState || {};
  const mergedCompanion = {
    ...cloudComp,
    ...localComp,
    streakDays: Math.max(Number(localComp.streakDays) || 0, Number(cloudComp.streakDays) || 0),
    bonusXp: Math.max(Number(localComp.bonusXp) || 0, Number(cloudComp.bonusXp) || 0),
    focusSessionsCount: Math.max(
      Number(localComp.focusSessionsCount) || 0,
      Number(cloudComp.focusSessionsCount) || 0
    ),
    focusMinutesTotal: Math.max(
      Number(localComp.focusMinutesTotal) || 0,
      Number(cloudComp.focusMinutesTotal) || 0
    ),
    quizzesSolvedCount: Math.max(
      Number(localComp.quizzesSolvedCount) || 0,
      Number(cloudComp.quizzesSolvedCount) || 0
    )
  };

  return {
    items: mergeByIdNewest(loc.items, cld.items),
    expenses: mergeByIdNewest(loc.expenses, cld.expenses),
    events: mergeByIdNewest(loc.events, cld.events),
    savingsGoals: mergeByIdNewest(loc.savingsGoals, cld.savingsGoals),
    savingsEntries: mergeByIdNewest(loc.savingsEntries, cld.savingsEntries),
    debts: mergeByIdNewest(loc.debts, cld.debts),
    settings: {
      ...(cld.settings || {}),
      ...(loc.settings || {})
    },
    companionState: mergedCompanion,
    acknowledgedAlerts: {
      ...(cld.acknowledgedAlerts || {}),
      ...(loc.acknowledgedAlerts || {})
    }
  };
}

function isMissingTableError(error) {
  const msg = String(error?.message || '').toLowerCase();
  return (
    error?.code === '42P01' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('schema cache')
  );
}

export async function fetchCloudVaultSnapshot(userId) {
  if (!userId) return { ok: false, error: 'Not signed in.' };
  try {
    const { data, error } = await supabase
      .from(ACCOUNT_TABLE)
      .select('user_id, email, display_name, snapshot_json, updated_at')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      return {
        ok: false,
        missingTable: isMissingTableError(error),
        error: isMissingTableError(error)
          ? 'Cloud table not created yet. Run the 1-time SQL setup in Supabase.'
          : error.message || 'Could not fetch cloud backup.'
      };
    }

    if (!data) {
      return { ok: true, snapshot: null, updatedAt: null };
    }

    return {
      ok: true,
      snapshot: data.snapshot_json || null,
      updatedAt: data.updated_at || null,
      displayName: data.display_name || ''
    };
  } catch (e) {
    return { ok: false, error: e?.message || 'Offline — could not reach cloud.' };
  }
}

export async function uploadCloudVaultSnapshot(user, payload) {
  if (!user?.id) return { ok: false, error: 'Not signed in.' };
  try {
    const now = new Date().toISOString();
    const { error } = await supabase.from(ACCOUNT_TABLE).upsert(
      {
        user_id: user.id,
        email: user.email || '',
        display_name: user.displayName || '',
        snapshot_json: payload,
        updated_at: now
      },
      { onConflict: 'user_id' }
    );

    if (error) {
      return {
        ok: false,
        missingTable: isMissingTableError(error),
        error: isMissingTableError(error)
          ? 'Cloud table not created yet. Run the 1-time SQL setup in Supabase.'
          : error.message || 'Could not upload cloud backup.'
      };
    }

    return { ok: true, updatedAt: now };
  } catch (e) {
    return { ok: false, error: e?.message || 'Offline — will sync when online.' };
  }
}
