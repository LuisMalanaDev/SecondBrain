// ============================================================================
// src/utils/savingsSync.js
// 100% Offline Save-Together Invite Links, Deep Links & Smart-Merge Engine
// Zero server/hosting required — encodes shared goal + deduplicated entries
// into compact URL-safe SBV1_ tokens shareable via Messenger/Viber/SMS.
// ============================================================================

import { formatPeso, nowIso } from './helpers';

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const TOKEN_PREFIX = 'SBV1_';
const TOKEN_REGEX = /SBV1_[A-Za-z0-9_-]+/;
export const ALKANSYA_GOAL_ID = 'ALKANSYA_MAIN';

function utf8ToBytes(str) {
  const bytes = [];
  for (let i = 0; i < str.length; i++) {
    let code = str.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = ((code - 0xd800) << 10) + (next - 0xdc00) + 0x10000;
        i++;
      }
    }
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      bytes.push(
        0xe0 | (code >> 12),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    }
  }
  return bytes;
}

function bytesToUtf8(bytes) {
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b1 = bytes[i++];
    if (b1 < 0x80) {
      out += String.fromCharCode(b1);
    } else if ((b1 & 0xe0) === 0xc0 && i < bytes.length) {
      const b2 = bytes[i++];
      out += String.fromCharCode(((b1 & 0x1f) << 6) | (b2 & 0x3f));
    } else if ((b1 & 0xf0) === 0xe0 && i + 1 < bytes.length) {
      const b2 = bytes[i++];
      const b3 = bytes[i++];
      out += String.fromCharCode(((b1 & 0x0f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f));
    } else if ((b1 & 0xf8) === 0xf0 && i + 2 < bytes.length) {
      const b2 = bytes[i++];
      const b3 = bytes[i++];
      const b4 = bytes[i++];
      const cp =
        (((b1 & 0x07) << 18) |
          ((b2 & 0x3f) << 12) |
          ((b3 & 0x3f) << 6) |
          (b4 & 0x3f)) -
        0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
    }
  }
  return out;
}

function encodeBase64Url(str) {
  const bytes = utf8ToBytes(str);
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const has1 = i + 1 < bytes.length;
    const has2 = i + 2 < bytes.length;
    const b1 = has1 ? bytes[i + 1] : 0;
    const b2 = has2 ? bytes[i + 2] : 0;

    const trip = (b0 << 16) | (b1 << 8) | b2;
    out += B64_CHARS[(trip >> 18) & 63];
    out += B64_CHARS[(trip >> 12) & 63];
    if (has1) out += B64_CHARS[(trip >> 6) & 63];
    if (has2) out += B64_CHARS[trip & 63];
  }
  return out;
}

function decodeBase64Url(str) {
  const clean = str.replace(/=+$/, '');
  const bytes = [];
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = B64_CHARS.indexOf(clean[i]);
    const c1 = i + 1 < clean.length ? B64_CHARS.indexOf(clean[i + 1]) : -1;
    const c2 = i + 2 < clean.length ? B64_CHARS.indexOf(clean[i + 2]) : -1;
    const c3 = i + 3 < clean.length ? B64_CHARS.indexOf(clean[i + 3]) : -1;
    if (c0 < 0 || c1 < 0) return null;

    bytes.push((c0 << 2) | (c1 >> 4));
    if (c2 >= 0) {
      bytes.push(((c1 & 15) << 4) | (c2 >> 2));
      if (c3 >= 0) {
        bytes.push(((c2 & 3) << 6) | c3);
      }
    }
  }
  return bytesToUtf8(bytes);
}

export function containsSavingsToken(text = '') {
  if (!text || typeof text !== 'string') return false;
  return TOKEN_REGEX.test(text);
}

export function extractSavingsTokenString(text = '') {
  if (!text || typeof text !== 'string') return null;
  const match = text.match(TOKEN_REGEX);
  return match ? match[0] : null;
}

export function computeSavingsGoalStats(goal, allEntries = []) {
  const goalEntries = allEntries.filter((e) => e && e.goalId === goal.id);
  let ownerSaved = 0;
  let partnerSaved = 0;
  let totalDeposits = 0;
  let totalWithdrawals = 0;

  for (const e of goalEntries) {
    const amt = Number(e.amount) || 0;
    const signed = e.kind === 'WITHDRAW' ? -amt : amt;
    if (e.kind === 'WITHDRAW') totalWithdrawals += amt;
    else totalDeposits += amt;

    if (e.byRole === 'PARTNER') partnerSaved += signed;
    else ownerSaved += signed;
  }

  const savedAmount = Math.round((ownerSaved + partnerSaved) * 100) / 100;
  const targetAmount = Number(goal.targetAmount) || 0;
  const remainingAmount = Math.max(0, Math.round((targetAmount - savedAmount) * 100) / 100);
  const progressPct =
    targetAmount > 0
      ? Math.max(0, Math.min(100, Math.round((savedAmount / targetAmount) * 100)))
      : savedAmount > 0
      ? 100
      : 0;
  const isCompleted = targetAmount > 0 && savedAmount >= targetAmount;

  const positiveOwner = Math.max(0, ownerSaved);
  const positivePartner = Math.max(0, partnerSaved);
  const splitSum = positiveOwner + positivePartner;
  const ownerPct = splitSum > 0 ? Math.round((positiveOwner / splitSum) * 100) : 50;
  const partnerPct = splitSum > 0 ? 100 - ownerPct : 50;

  return {
    savedAmount,
    targetAmount,
    remainingAmount,
    progressPct,
    isCompleted,
    ownerSaved: Math.round(ownerSaved * 100) / 100,
    partnerSaved: Math.round(partnerSaved * 100) / 100,
    ownerPct,
    partnerPct,
    totalDeposits: Math.round(totalDeposits * 100) / 100,
    totalWithdrawals: Math.round(totalWithdrawals * 100) / 100,
    entryCount: goalEntries.length,
    entries: goalEntries
  };
}

export function computeAlkansyaStats(allEntries = []) {
  const entries = allEntries
    .filter((e) => e && e.goalId === ALKANSYA_GOAL_ID)
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

  let totalDeposits = 0;
  let totalWithdrawals = 0;
  for (const e of entries) {
    const amt = Number(e.amount) || 0;
    if (e.kind === 'WITHDRAW') totalWithdrawals += amt;
    else totalDeposits += amt;
  }
  const balance = Math.round((totalDeposits - totalWithdrawals) * 100) / 100;

  return {
    balance,
    totalDeposits: Math.round(totalDeposits * 100) / 100,
    totalWithdrawals: Math.round(totalWithdrawals * 100) / 100,
    entryCount: entries.length,
    entries
  };
}

export function computeOverallSavingsStats(goals = [], entries = []) {
  const alkansya = computeAlkansyaStats(entries);
  let goalsSaved = 0;
  let totalTarget = 0;
  let completedGoals = 0;
  let soloCount = 0;
  let togetherCount = 0;

  for (const g of goals) {
    const st = computeSavingsGoalStats(g, entries);
    goalsSaved += st.savedAmount;
    totalTarget += st.targetAmount;
    if (st.isCompleted) completedGoals++;
    if (g.mode === 'TOGETHER') togetherCount++;
    else soloCount++;
  }

  goalsSaved = Math.round(goalsSaved * 100) / 100;
  const totalSaved = Math.round((alkansya.balance + goalsSaved) * 100) / 100;
  const overallPct =
    totalTarget > 0
      ? Math.max(0, Math.min(100, Math.round((goalsSaved / totalTarget) * 100)))
      : goalsSaved > 0
      ? 100
      : 0;

  return {
    alkansyaSaved: alkansya.balance,
    alkansyaCount: alkansya.entryCount,
    goalsSaved,
    totalSaved,
    totalTarget: Math.round(totalTarget * 100) / 100,
    goalCount: goals.length,
    completedGoals,
    soloCount,
    togetherCount,
    overallPct
  };
}

export function encodeSavingsInviteToken(goal, allEntries = []) {
  const goalEntries = allEntries
    .filter((e) => e && e.goalId === goal.id)
    .sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));

  const compact = {
    v: 1,
    g: {
      id: goal.id,
      t: goal.title || 'Shared Savings',
      ta: Number(goal.targetAmount) || 0,
      td: goal.targetDate || null,
      c: goal.category || 'Date Fund',
      o: goal.ownerName || 'Me',
      p: goal.partnerName || 'Partner',
      n: goal.note || '',
      ca: goal.createdAt || nowIso(),
      ua: goal.updatedAt || nowIso()
    },
    e: goalEntries.map((x) => ({
      i: x.id,
      k: x.kind === 'WITHDRAW' ? 'W' : 'D',
      a: Number(x.amount) || 0,
      r: x.byRole === 'PARTNER' ? 'P' : 'O',
      b: x.byName || '',
      n: x.note || '',
      c: x.createdAt || nowIso()
    }))
  };

  return `${TOKEN_PREFIX}${encodeBase64Url(JSON.stringify(compact))}`;
}

export function buildSavingsInviteLink(goal, allEntries = []) {
  const token = encodeSavingsInviteToken(goal, allEntries);
  return {
    token,
    deepLink: `secondbrain://savings?sync=${token}`
  };
}

export function buildSavingsShareMessage(goal, allEntries = []) {
  const stats = computeSavingsGoalStats(goal, allEntries);
  const { deepLink } = buildSavingsInviteLink(goal, allEntries);
  const targetLine =
    stats.targetAmount > 0
      ? `${formatPeso(stats.savedAmount)} / ${formatPeso(stats.targetAmount)} (${stats.progressPct}%)`
      : formatPeso(stats.savedAmount);

  const splitLine = `${goal.ownerName || 'Owner'}: ${formatPeso(stats.ownerSaved)} · ${
    goal.partnerName || 'Partner'
  }: ${formatPeso(stats.partnerSaved)}`;

  return [
    `SecondBrain Save Together`,
    `Goal: ${goal.title}`,
    `Progress: ${targetLine}`,
    splitLine,
    ``,
    `Tap this link or copy this message & open SecondBrain → Savings → Join / Sync:`,
    deepLink
  ].join('\n');
}

export function extractAndDecodeSavingsToken(rawInput = '') {
  try {
    const token = extractSavingsTokenString(rawInput);
    if (!token) {
      return {
        ok: false,
        error: 'No valid SecondBrain Save Together invite link or SBV1_ code found.'
      };
    }

    const encodedPart = token.slice(TOKEN_PREFIX.length);
    const jsonStr = decodeBase64Url(encodedPart);
    if (!jsonStr) {
      return { ok: false, error: 'Invite code is incomplete or corrupted.' };
    }

    const parsed = JSON.parse(jsonStr);
    if (!parsed || parsed.v !== 1 || !parsed.g || typeof parsed.g.id !== 'string') {
      return { ok: false, error: 'Unsupported or invalid Save Together code.' };
    }

    const g = parsed.g;
    const goal = {
      id: g.id,
      title: String(g.t || 'Shared Savings'),
      targetAmount: Number(g.ta) || 0,
      targetDate: g.td || null,
      category: g.c || 'Date Fund',
      mode: 'TOGETHER',
      ownerName: String(g.o || 'Owner'),
      partnerName: String(g.p || 'Partner'),
      note: String(g.n || ''),
      createdAt: g.ca || nowIso(),
      updatedAt: g.ua || nowIso()
    };

    const entries = Array.isArray(parsed.e)
      ? parsed.e
          .filter((x) => x && typeof x.i === 'string')
          .map((x) => ({
            id: x.i,
            goalId: goal.id,
            kind: x.k === 'W' ? 'WITHDRAW' : 'DEPOSIT',
            amount: Number(x.a) || 0,
            byRole: x.r === 'P' ? 'PARTNER' : 'OWNER',
            byName: String(x.b || (x.r === 'P' ? goal.partnerName : goal.ownerName)),
            note: String(x.n || ''),
            createdAt: x.c || nowIso()
          }))
      : [];

    return { ok: true, payload: { goal, entries } };
  } catch (e) {
    return { ok: false, error: 'Could not read invite code. Make sure you copied the full message.' };
  }
}

export function previewSavingsMerge(existingGoals = [], existingEntries = [], payload) {
  const incomingGoal = payload.goal;
  const existing = existingGoals.find((g) => g.id === incomingGoal.id) || null;
  const isNewGoal = !existing;

  const existingIds = new Set(
    existingEntries.filter((e) => e.goalId === incomingGoal.id).map((e) => e.id)
  );
  const newEntries = (payload.entries || []).filter((e) => !existingIds.has(e.id));

  let newEntriesNet = 0;
  for (const e of newEntries) {
    newEntriesNet += e.kind === 'WITHDRAW' ? -Number(e.amount || 0) : Number(e.amount || 0);
  }

  let mergedGoal;
  if (isNewGoal) {
    mergedGoal = {
      ...incomingGoal,
      mode: 'TOGETHER',
      myRole: 'PARTNER',
      updatedAt: incomingGoal.updatedAt || nowIso()
    };
  } else {
    const incomingNewer = (incomingGoal.updatedAt || '') > (existing.updatedAt || '');
    mergedGoal = {
      ...existing,
      ...(incomingNewer
        ? {
            title: incomingGoal.title || existing.title,
            targetAmount: incomingGoal.targetAmount,
            targetDate: incomingGoal.targetDate,
            category: incomingGoal.category || existing.category,
            ownerName: incomingGoal.ownerName || existing.ownerName,
            partnerName: incomingGoal.partnerName || existing.partnerName,
            note: incomingGoal.note !== undefined ? incomingGoal.note : existing.note
          }
        : {}),
      mode: 'TOGETHER',
      myRole: existing.myRole || 'OWNER',
      updatedAt: nowIso()
    };
  }

  const combinedEntries = [
    ...existingEntries.filter((e) => e.goalId === incomingGoal.id),
    ...newEntries
  ];
  const statsAfter = computeSavingsGoalStats(mergedGoal, combinedEntries);

  return {
    isNewGoal,
    mergedGoal,
    newEntries,
    newEntriesCount: newEntries.length,
    newEntriesNet: Math.round(newEntriesNet * 100) / 100,
    statsAfter
  };
}
