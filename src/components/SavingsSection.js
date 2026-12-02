// ============================================================================
// src/components/SavingsSection.js
// Dedicated Savings Goals (Solo & Save Together) + Offline Invite/Sync Links
// ============================================================================

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Alert,
  Share,
  ActivityIndicator
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { useTheme } from '../theme/colors';
import {
  makeId,
  nowIso,
  toLocalDateKey,
  dateKeyToIso,
  addDaysToDateKey,
  formatShortDate,
  formatDate,
  formatPeso,
  hapticTap,
  hapticNotify
} from '../utils/helpers';
import {
  ALKANSYA_GOAL_ID,
  computeAlkansyaStats,
  computeSavingsGoalStats,
  computeOverallSavingsStats,
  containsSavingsToken,
  extractAndDecodeSavingsToken,
  previewSavingsMerge
} from '../utils/savingsSync';
import {
  generateRoomCode,
  extractRoomCode,
  containsRoomCode,
  buildRoomInviteMessage,
  fetchSharedGoalByRoomCode
} from '../utils/supabaseSavings';
import DatePickerModal from './DatePickerModal';
import PaginationBar from './PaginationBar';
import PulseDot from './PulseDot';

const GOAL_CATEGORIES = ['Wishlist', 'Travel', 'Date Fund', 'Tech', 'Emergency', 'Gift', 'Other'];
const TARGET_PRESETS = [1000, 3000, 5000, 10000, 25000, 50000];
const DEPOSIT_PRESETS = [20, 50, 100, 200, 500, 1000];

const GOAL_FILTERS = [
  { id: 'ALL', label: 'All Goals' },
  { id: 'SOLO', label: 'Solo' },
  { id: 'TOGETHER', label: 'Save Together' },
  { id: 'DONE', label: 'Reached' }
];

const GOALS_PAGE_SIZE = 6;
const ALKANSYA_PAGE_SIZE = 10;
const LEDGER_PAGE_SIZE = 8;

export default function SavingsSection({
  goals = [],
  entries = [],
  cloudSyncStatus = 'idle',
  onManualSync,
  onOpenTransfer,
  onSaveGoal,
  onDeleteGoal,
  onAddEntry,
  onDeleteEntry,
  onJoinCloudGoal,
  onMergeSharedGoal,
  externalAddTrigger = null,
  onExternalTriggerHandled,
  incomingSyncToken = null,
  onIncomingSyncHandled,
  onShowToast
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const scrollRef = useRef(null);
  const [activeTab, setActiveTab] = useState('ALKANSYA'); // 'ALKANSYA' | 'GOALS'
  const [alkansyaPage, setAlkansyaPage] = useState(1);
  const [filterMode, setFilterMode] = useState('ALL');
  const [goalPage, setGoalPage] = useState(1);

  // Clipboard invite auto-detect banner
  const [clipboardToken, setClipboardToken] = useState(null);

  // Create / Edit Goal Modal
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [editingGoalId, setEditingGoalId] = useState(null);
  const [goalMode, setGoalMode] = useState('SOLO');
  const [goalTitle, setGoalTitle] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalCategory, setGoalCategory] = useState('Wishlist');
  const [goalTargetDate, setGoalTargetDate] = useState(null);
  const [targetDatePickerOpen, setTargetDatePickerOpen] = useState(false);
  const [ownerName, setOwnerName] = useState('Me');
  const [partnerName, setPartnerName] = useState('GF');
  const [goalNote, setGoalNote] = useState('');
  const [goalError, setGoalError] = useState('');

  // Quick Deposit / Withdraw Modal
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTxEntry, setEditingTxEntry] = useState(null);
  const [txGoalId, setTxGoalId] = useState(null);
  const [txKind, setTxKind] = useState('DEPOSIT');
  const [txAmount, setTxAmount] = useState('');
  const [txByRole, setTxByRole] = useState('OWNER');
  const [txNote, setTxNote] = useState('');
  const [txDateKey, setTxDateKey] = useState(toLocalDateKey(new Date()));
  const [txDatePickerOpen, setTxDatePickerOpen] = useState(false);
  const [txError, setTxError] = useState('');

  // Goal Detail & Paginated Ledger Modal
  const [detailGoalId, setDetailGoalId] = useState(null);
  const [ledgerPage, setLedgerPage] = useState(1);

  // Invite / Share Partner Sheet
  const [inviteGoalId, setInviteGoalId] = useState(null);

  // Join / Sync Code Modal (Live Supabase Room Code + legacy SBV1_ fallback)
  const [joinModalOpen, setJoinModalOpen] = useState(false);
  const [joinInput, setJoinInput] = useState('');
  const [joinError, setJoinError] = useState('');
  const [joinLoading, setJoinLoading] = useState(false);
  const [cloudLookup, setCloudLookup] = useState(null); // { goal, entries, stats }

  const todayKey = toLocalDateKey(new Date());
  const yestKey = addDaysToDateKey(todayKey, -1);

  // Check clipboard when opening Savings section for any Save Together room code
  useEffect(() => {
    Clipboard.getStringAsync()
      .then((clip) => {
        if (clip && (containsRoomCode(clip) || containsSavingsToken(clip))) {
          setClipboardToken(clip);
        } else {
          setClipboardToken(null);
        }
      })
      .catch(() => {});
  }, [goals.length, entries.length]);

  useEffect(() => {
    if (!externalAddTrigger) return;
    if (activeTab === 'ALKANSYA' && externalAddTrigger !== 'TOGETHER') {
      openAlkansyaTxModal('DEPOSIT');
    } else {
      setActiveTab('GOALS');
      openCreateGoalModal(externalAddTrigger === 'TOGETHER' ? 'TOGETHER' : 'SOLO');
    }
    onExternalTriggerHandled && onExternalTriggerHandled();
  }, [externalAddTrigger]);

  useEffect(() => {
    if (!incomingSyncToken) return;
    setActiveTab('GOALS');
    setJoinInput(incomingSyncToken);
    setJoinError('');
    setCloudLookup(null);
    setJoinModalOpen(true);
    const code = extractRoomCode(incomingSyncToken);
    if (code) {
      lookupCloudRoom(code);
    }
    onIncomingSyncHandled && onIncomingSyncHandled();
  }, [incomingSyncToken]);

  const alkansyaStats = useMemo(() => computeAlkansyaStats(entries), [entries]);
  const alkansyaTotalPages = Math.max(
    1,
    Math.ceil(alkansyaStats.entries.length / ALKANSYA_PAGE_SIZE)
  );
  const safeAlkansyaPage = Math.min(alkansyaPage, alkansyaTotalPages);

  useEffect(() => {
    if (alkansyaPage > alkansyaTotalPages) setAlkansyaPage(alkansyaTotalPages);
  }, [alkansyaPage, alkansyaTotalPages]);

  const paginatedAlkansyaEntries = useMemo(() => {
    const start = (safeAlkansyaPage - 1) * ALKANSYA_PAGE_SIZE;
    return alkansyaStats.entries.slice(start, start + ALKANSYA_PAGE_SIZE);
  }, [alkansyaStats.entries, safeAlkansyaPage]);

  const overallStats = useMemo(
    () => computeOverallSavingsStats(goals, entries),
    [goals, entries]
  );

  const enrichedGoals = useMemo(() => {
    return goals
      .map((g) => ({ ...g, stats: computeSavingsGoalStats(g, entries) }))
      .sort((a, b) => {
        if (a.stats.isCompleted !== b.stats.isCompleted) {
          return a.stats.isCompleted ? 1 : -1;
        }
        return (b.updatedAt || '').localeCompare(a.updatedAt || '');
      });
  }, [goals, entries]);

  const filteredGoals = useMemo(() => {
    if (filterMode === 'SOLO') return enrichedGoals.filter((g) => g.mode !== 'TOGETHER');
    if (filterMode === 'TOGETHER') return enrichedGoals.filter((g) => g.mode === 'TOGETHER');
    if (filterMode === 'DONE') return enrichedGoals.filter((g) => g.stats.isCompleted);
    return enrichedGoals;
  }, [enrichedGoals, filterMode]);

  const goalTotalPages = Math.max(1, Math.ceil(filteredGoals.length / GOALS_PAGE_SIZE));
  const safeGoalPage = Math.min(goalPage, goalTotalPages);

  useEffect(() => {
    setGoalPage(1);
  }, [filterMode]);

  useEffect(() => {
    if (goalPage > goalTotalPages) setGoalPage(goalTotalPages);
  }, [goalPage, goalTotalPages]);

  const paginatedGoals = useMemo(() => {
    const start = (safeGoalPage - 1) * GOALS_PAGE_SIZE;
    return filteredGoals.slice(start, start + GOALS_PAGE_SIZE);
  }, [filteredGoals, safeGoalPage]);

  const activeDetailGoal = useMemo(
    () => (detailGoalId ? enrichedGoals.find((g) => g.id === detailGoalId) || null : null),
    [detailGoalId, enrichedGoals]
  );

  const detailEntries = useMemo(() => {
    if (!activeDetailGoal) return [];
    return [...(activeDetailGoal.stats.entries || [])].sort((a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || '')
    );
  }, [activeDetailGoal]);

  const ledgerTotalPages = Math.max(1, Math.ceil(detailEntries.length / LEDGER_PAGE_SIZE));
  const safeLedgerPage = Math.min(ledgerPage, ledgerTotalPages);

  useEffect(() => {
    setLedgerPage(1);
  }, [detailGoalId]);

  useEffect(() => {
    if (ledgerPage > ledgerTotalPages) setLedgerPage(ledgerTotalPages);
  }, [ledgerPage, ledgerTotalPages]);

  const paginatedDetailEntries = useMemo(() => {
    const start = (safeLedgerPage - 1) * LEDGER_PAGE_SIZE;
    return detailEntries.slice(start, start + LEDGER_PAGE_SIZE);
  }, [detailEntries, safeLedgerPage]);

  const isAlkansyaTx = txGoalId === ALKANSYA_GOAL_ID;

  const activeTxGoal = useMemo(
    () =>
      txGoalId && txGoalId !== ALKANSYA_GOAL_ID
        ? enrichedGoals.find((g) => g.id === txGoalId) || null
        : null,
    [txGoalId, enrichedGoals]
  );

  const activeInviteGoal = useMemo(
    () => (inviteGoalId ? enrichedGoals.find((g) => g.id === inviteGoalId) || null : null),
    [inviteGoalId, enrichedGoals]
  );

  const decodedJoinPreview = useMemo(() => {
    if (!joinInput.trim()) return null;
    const decoded = extractAndDecodeSavingsToken(joinInput);
    if (!decoded.ok) return { ok: false, error: decoded.error };
    const mergeInfo = previewSavingsMerge(goals, entries, decoded.payload);
    return { ok: true, payload: decoded.payload, mergeInfo };
  }, [joinInput, goals, entries]);

  function sanitizeMoney(raw) {
    const cleaned = raw.replace(/[^0-9.]/g, '');
    const parts = cleaned.split('.');
    return parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : cleaned;
  }

  function openCreateGoalModal(defaultMode = 'SOLO') {
    hapticTap('light');
    setEditingGoalId(null);
    setGoalMode(defaultMode);
    setGoalTitle('');
    setGoalTarget('');
    setGoalCategory(defaultMode === 'TOGETHER' ? 'Date Fund' : 'Wishlist');
    setGoalTargetDate(null);
    setOwnerName('Me');
    setPartnerName('GF');
    setGoalNote('');
    setGoalError('');
    setGoalModalOpen(true);
  }

  function openEditGoalModal(goal) {
    hapticTap('light');
    setEditingGoalId(goal.id);
    setGoalMode(goal.mode === 'TOGETHER' ? 'TOGETHER' : 'SOLO');
    setGoalTitle(goal.title || '');
    setGoalTarget(goal.targetAmount > 0 ? String(goal.targetAmount) : '');
    setGoalCategory(goal.category || 'Wishlist');
    setGoalTargetDate(goal.targetDate || null);
    setOwnerName(goal.ownerName || 'Me');
    setPartnerName(goal.partnerName || 'GF');
    setGoalNote(goal.note || '');
    setGoalError('');
    setGoalModalOpen(true);
  }

  async function handleSaveGoalForm() {
    const title = goalTitle.trim();
    if (!title) {
      hapticNotify('error');
      setGoalError('Enter what you are saving for (e.g. New Phone, Baguio Trip).');
      return;
    }
    const targetNum = parseFloat(goalTarget);
    if (!goalTarget || Number.isNaN(targetNum) || targetNum <= 0) {
      hapticNotify('error');
      setGoalError('Enter a target amount greater than ₱0.');
      return;
    }

    const existing = editingGoalId ? goals.find((g) => g.id === editingGoalId) : null;
    const ts = nowIso();
    const isTogetherMode = goalMode === 'TOGETHER';
    const savedGoal = {
      id: editingGoalId || makeId('sav'),
      roomCode: isTogetherMode ? existing?.roomCode || generateRoomCode() : existing?.roomCode || null,
      title,
      targetAmount: Math.round(targetNum * 100) / 100,
      targetDate: goalTargetDate || null,
      category: goalCategory || 'Wishlist',
      mode: isTogetherMode ? 'TOGETHER' : 'SOLO',
      myRole: existing?.myRole || 'OWNER',
      ownerName: ownerName.trim() || 'Me',
      partnerName: partnerName.trim() || 'GF',
      note: goalNote.trim(),
      createdAt: existing?.createdAt || ts,
      updatedAt: ts
    };

    hapticNotify('success');
    await onSaveGoal?.(savedGoal);
    setGoalModalOpen(false);
  }

  function openAlkansyaTxModal(kind = 'DEPOSIT') {
    hapticTap('light');
    setEditingTxEntry(null);
    setTxGoalId(ALKANSYA_GOAL_ID);
    setTxKind(kind);
    setTxAmount('');
    setTxByRole('OWNER');
    setTxNote('');
    setTxDateKey(todayKey);
    setTxError('');
    setTxModalOpen(true);
  }

  function openTxModal(goal, kind = 'DEPOSIT') {
    hapticTap('light');
    setEditingTxEntry(null);
    setTxGoalId(goal.id);
    setTxKind(kind);
    setTxAmount('');
    setTxByRole(goal.mode === 'TOGETHER' ? goal.myRole || 'OWNER' : 'OWNER');
    setTxNote('');
    setTxDateKey(todayKey);
    setTxError('');
    setTxModalOpen(true);
  }

  function openEditTxModal(entry, goal = null) {
    hapticTap('light');
    setEditingTxEntry(entry);
    setTxGoalId(goal ? goal.id : ALKANSYA_GOAL_ID);
    setTxKind(entry.kind === 'WITHDRAW' ? 'WITHDRAW' : 'DEPOSIT');
    setTxAmount(String(entry.amount || ''));
    setTxByRole(entry.byRole === 'PARTNER' ? 'PARTNER' : 'OWNER');
    setTxNote(entry.note || '');
    setTxDateKey(toLocalDateKey(entry.createdAt));
    setTxError('');
    setTxModalOpen(true);
  }

  async function handleSaveTx() {
    if (!isAlkansyaTx && !activeTxGoal) return;
    const num = parseFloat(txAmount);
    if (!txAmount || Number.isNaN(num) || num <= 0) {
      hapticNotify('error');
      setTxError('Enter an amount greater than ₱0.');
      return;
    }

    const preservedIso =
      editingTxEntry && toLocalDateKey(editingTxEntry.createdAt) === txDateKey
        ? editingTxEntry.createdAt
        : dateKeyToIso(txDateKey);

    if (isAlkansyaTx) {
      const entry = {
        id: editingTxEntry?.id || makeId('alk'),
        goalId: ALKANSYA_GOAL_ID,
        kind: txKind === 'WITHDRAW' ? 'WITHDRAW' : 'DEPOSIT',
        amount: Math.round(num * 100) / 100,
        byRole: 'OWNER',
        byName: editingTxEntry?.byName || 'Me',
        note: txNote.trim(),
        createdAt: preservedIso
      };
      hapticNotify('success');
      await onAddEntry?.(entry, null);
      setEditingTxEntry(null);
      setTxModalOpen(false);
      return;
    }

    const byRole = activeTxGoal.mode === 'TOGETHER' ? txByRole : 'OWNER';
    const byName =
      byRole === 'PARTNER'
        ? activeTxGoal.partnerName || 'Partner'
        : activeTxGoal.ownerName || 'Me';

    const entry = {
      id: editingTxEntry?.id || makeId('se'),
      goalId: activeTxGoal.id,
      kind: txKind === 'WITHDRAW' ? 'WITHDRAW' : 'DEPOSIT',
      amount: Math.round(num * 100) / 100,
      byRole,
      byName,
      note: txNote.trim(),
      createdAt: preservedIso
    };

    hapticNotify('success');
    await onAddEntry?.(entry, activeTxGoal);
    setEditingTxEntry(null);
    setTxModalOpen(false);
  }

  function confirmDeleteGoal(goal) {
    hapticTap('heavy');
    Alert.alert(
      'Delete Savings Goal',
      `Remove "${goal.title}" and all its savings history?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            if (detailGoalId === goal.id) setDetailGoalId(null);
            onDeleteGoal?.(goal.id);
          }
        }
      ]
    );
  }

  function confirmDeleteEntry(entry) {
    hapticTap('light');
    Alert.alert(
      'Remove Entry',
      `Delete ${entry.kind === 'WITHDRAW' ? 'withdrawal' : 'deposit'} of ${formatPeso(entry.amount)}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => onDeleteEntry?.(entry.id)
        }
      ]
    );
  }

  async function handleShareInvite(goal) {
    hapticTap('medium');
    const message = buildRoomInviteMessage(goal, entries);
    try {
      await Share.share({
        title: `Save Together: ${goal.title}`,
        message
      });
    } catch (e) {}
  }

  async function handleCopyRoomCode(goal) {
    hapticTap('light');
    if (!goal.roomCode) return;
    try {
      await Clipboard.setStringAsync(goal.roomCode);
      hapticNotify('success');
      onShowToast && onShowToast(`Copied invite code: ${goal.roomCode}`);
    } catch (e) {}
  }

  async function handleCopyFullInviteMessage(goal) {
    hapticTap('light');
    const msg = buildRoomInviteMessage(goal, entries);
    try {
      await Clipboard.setStringAsync(msg);
      hapticNotify('success');
      onShowToast && onShowToast('Invite message copied — paste in Messenger!');
    } catch (e) {}
  }

  async function lookupCloudRoom(rawText) {
    const code = extractRoomCode(rawText);
    if (!code) {
      setJoinError('Enter a valid invite code (e.g. SBV-K7M4P2).');
      return;
    }
    setJoinLoading(true);
    setJoinError('');
    setCloudLookup(null);
    const res = await fetchSharedGoalByRoomCode(code);
    setJoinLoading(false);
    if (!res.ok) {
      hapticNotify('error');
      setJoinError(res.error || 'Could not find that goal.');
      return;
    }
    hapticNotify('success');
    setCloudLookup({
      goal: res.goal,
      entries: res.entries,
      stats: computeSavingsGoalStats(res.goal, res.entries)
    });
  }

  async function handleOpenJoinModal(prefill = '') {
    hapticTap('light');
    setJoinError('');
    setCloudLookup(null);
    let initial = prefill;
    if (!initial) {
      try {
        const clip = await Clipboard.getStringAsync();
        if (clip && (containsRoomCode(clip) || containsSavingsToken(clip))) {
          initial = extractRoomCode(clip) || clip;
        }
      } catch (e) {}
    }
    setJoinInput(initial || '');
    setJoinModalOpen(true);
    if (initial && extractRoomCode(initial)) {
      lookupCloudRoom(initial);
    }
  }

  async function handlePasteIntoJoin() {
    hapticTap('light');
    try {
      const clip = await Clipboard.getStringAsync();
      if (clip) {
        const extracted = extractRoomCode(clip) || clip;
        setJoinInput(extracted);
        setJoinError('');
        setCloudLookup(null);
        if (extractRoomCode(extracted)) {
          lookupCloudRoom(extracted);
        }
      } else {
        setJoinError('Clipboard is empty.');
      }
    } catch (e) {
      setJoinError('Could not read clipboard.');
    }
  }

  async function handleConfirmJoinMerge() {
    if (cloudLookup?.goal) {
      hapticNotify('success');
      await onJoinCloudGoal?.(cloudLookup.goal, cloudLookup.entries || []);
      setJoinModalOpen(false);
      setJoinInput('');
      setCloudLookup(null);
      setClipboardToken(null);
      return;
    }
    if (decodedJoinPreview?.ok) {
      const { mergeInfo } = decodedJoinPreview;
      hapticNotify('success');
      await onMergeSharedGoal?.(mergeInfo);
      setJoinModalOpen(false);
      setJoinInput('');
      setClipboardToken(null);
      return;
    }
    const code = extractRoomCode(joinInput);
    if (code) {
      await lookupCloudRoom(code);
      return;
    }
    hapticNotify('error');
    setJoinError('Enter your partner’s 6-character Invite Code (e.g. SBV-K7M4P2).');
  }

  function getRoleDisplayLabel(goal, role) {
    const isMe = (goal.myRole || 'OWNER') === role;
    const name = role === 'PARTNER' ? goal.partnerName || 'Partner' : goal.ownerName || 'Me';
    return isMe ? `${name} (You)` : name;
  }

  const txAmountNum = parseFloat(txAmount) || 0;
  const oldTxSigned = editingTxEntry
    ? editingTxEntry.kind === 'WITHDRAW'
      ? -(Number(editingTxEntry.amount) || 0)
      : Number(editingTxEntry.amount) || 0
    : 0;
  const newTxSigned = txKind === 'WITHDRAW' ? -txAmountNum : txAmountNum;
  const txPreviewSaved = isAlkansyaTx
    ? alkansyaStats.balance - oldTxSigned + newTxSigned
    : activeTxGoal
    ? activeTxGoal.stats.savedAmount - oldTxSigned + newTxSigned
    : 0;
  const txPreviewPct =
    activeTxGoal && activeTxGoal.targetAmount > 0
      ? Math.max(0, Math.min(100, Math.round((txPreviewSaved / activeTxGoal.targetAmount) * 100)))
      : 0;

  return (
    <View style={styles.container}>
      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Clipboard Invite Auto-Detect Banner */}
        {clipboardToken && (
          <TouchableOpacity
            style={styles.clipBanner}
            onPress={() => {
              setActiveTab('GOALS');
              handleOpenJoinModal(clipboardToken);
            }}
            activeOpacity={0.8}
          >
            <View style={styles.clipIconBox}>
              <Feather name="users" size={14} color={colors.solidBtnText} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.clipTitle}>Save Together Invite Detected</Text>
              <Text style={styles.clipSub}>
                Tap to preview & sync partner savings from your clipboard
              </Text>
            </View>
            <Feather name="chevron-right" size={15} color={colors.textSecondary} />
          </TouchableOpacity>
        )}

        {/* Overall Savings Hero Card (Alkansya + Goals Combined) */}
        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <Text style={styles.heroLabel}>TOTAL SAVINGS (ALKANSYA + GOALS)</Text>
            {onOpenTransfer && (
              <TouchableOpacity
                style={styles.transferMiniBtn}
                onPress={() => {
                  hapticTap('light');
                  onOpenTransfer('CASH', ALKANSYA_GOAL_ID);
                }}
                hitSlop={6}
              >
                <Feather name="repeat" size={11} color={colors.textPrimary} />
                <Text style={styles.transferMiniText}>Transfer</Text>
              </TouchableOpacity>
            )}
          </View>

          <Text style={styles.heroAmount}>{formatPeso(overallStats.totalSaved)}</Text>

          <View style={styles.metricsRow}>
            <TouchableOpacity
              style={styles.metricBox}
              onPress={() => {
                hapticTap('light');
                setActiveTab('ALKANSYA');
              }}
              activeOpacity={0.75}
            >
              <Text style={styles.metricVal}>{formatPeso(overallStats.alkansyaSaved)}</Text>
              <Text style={styles.metricLbl}>ALKANSYA</Text>
            </TouchableOpacity>
            <View style={styles.metricDivider} />
            <TouchableOpacity
              style={styles.metricBox}
              onPress={() => {
                hapticTap('light');
                setActiveTab('GOALS');
              }}
              activeOpacity={0.75}
            >
              <Text style={styles.metricVal}>{formatPeso(overallStats.goalsSaved)}</Text>
              <Text style={styles.metricLbl}>GOALS ({overallStats.goalCount})</Text>
            </TouchableOpacity>
          </View>

          {/* Clean 2-Tab Switcher: Alkansya vs Goals */}
          <View style={[styles.segment, { marginBottom: 0 }]}>
            <TouchableOpacity
              style={[styles.segBtn, activeTab === 'ALKANSYA' && styles.segBtnActive]}
              onPress={() => {
                hapticTap('light');
                setActiveTab('ALKANSYA');
              }}
            >
              <Feather
                name="archive"
                size={13}
                color={activeTab === 'ALKANSYA' ? colors.solidBtnText : colors.textMuted}
              />
              <Text style={[styles.segText, activeTab === 'ALKANSYA' && styles.segTextActive]}>
                Alkansya
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.segBtn, activeTab === 'GOALS' && styles.segBtnActive]}
              onPress={() => {
                hapticTap('light');
                setActiveTab('GOALS');
              }}
            >
              <Feather
                name="target"
                size={13}
                color={activeTab === 'GOALS' ? colors.solidBtnText : colors.textMuted}
              />
              <Text style={[styles.segText, activeTab === 'GOALS' && styles.segTextActive]}>
                Goals ({overallStats.goalCount})
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* ==================== ALKANSYA TAB (GENERAL SAVINGS) ==================== */}
        {activeTab === 'ALKANSYA' && (
          <>
            <View style={styles.goalCard}>
              <View style={styles.goalTopRow}>
                <View style={styles.badge}>
                  <Feather name="archive" size={10} color={colors.textSecondary} />
                  <Text style={styles.badgeText}>ALKANSYA • GENERAL SAVINGS</Text>
                </View>
                <Text style={styles.goalMetaText}>{alkansyaStats.entryCount} records</Text>
              </View>

              <Text style={styles.heroAmount}>{formatPeso(alkansyaStats.balance)}</Text>
              <Text style={[styles.goalMetaText, { marginBottom: 14 }]}>
                Simple piggy-bank savings with no target item required — deposit or withdraw anytime.
              </Text>

              <View style={styles.metricsRow}>
                <View style={styles.metricBox}>
                  <Text style={[styles.metricVal, { color: colors.success }]}>
                    +{formatPeso(alkansyaStats.totalDeposits)}
                  </Text>
                  <Text style={styles.metricLbl}>DEPOSITED</Text>
                </View>
                <View style={styles.metricDivider} />
                <View style={styles.metricBox}>
                  <Text style={styles.metricVal}>
                    -{formatPeso(alkansyaStats.totalWithdrawals)}
                  </Text>
                  <Text style={styles.metricLbl}>WITHDRAWN</Text>
                </View>
              </View>

              <View style={styles.heroActions}>
                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={() => openAlkansyaTxModal('DEPOSIT')}
                  activeOpacity={0.85}
                >
                  <Feather name="plus" size={15} color={colors.solidBtnText} />
                  <Text style={styles.primaryBtnText}>Put in Alkansya</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.outlineBtn}
                  onPress={() => openAlkansyaTxModal('WITHDRAW')}
                  activeOpacity={0.75}
                >
                  <Feather name="minus" size={15} color={colors.textPrimary} />
                  <Text style={styles.outlineBtnText}>Take Out</Text>
                </TouchableOpacity>
              </View>
            </View>

            <Text style={[styles.label, { marginTop: 16 }]}>
              ALKANSYA HISTORY ({alkansyaStats.entryCount})
            </Text>

            {alkansyaStats.entries.length === 0 ? (
              <View style={styles.emptyCard}>
                <View style={styles.emptyIconBox}>
                  <Feather name="archive" size={22} color={colors.textSecondary} />
                </View>
                <Text style={styles.emptyTitle}>Your Alkansya is Empty</Text>
                <Text style={styles.emptySub}>
                  Tap "Put in Alkansya" whenever you want to set aside extra cash or sukli — completely separate from your Expenses and specific buying Goals.
                </Text>
              </View>
            ) : (
              <View style={{ gap: 8 }}>
                {paginatedAlkansyaEntries.map((entry) => {
                  const isWithdraw = entry.kind === 'WITHDRAW';
                  return (
                    <View key={entry.id} style={styles.txRow}>
                      <View
                        style={[
                          styles.txIconBox,
                          !isWithdraw && { borderColor: colors.borderHover }
                        ]}
                      >
                        <Feather
                          name={isWithdraw ? 'arrow-up-right' : 'arrow-down-left'}
                          size={14}
                          color={isWithdraw ? colors.danger : colors.success}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.txTitle} numberOfLines={1}>
                          {entry.note || (isWithdraw ? 'Alkansya Withdrawal' : 'Alkansya Deposit')}
                        </Text>
                        <Text style={styles.txMeta}>{formatDate(entry.createdAt)}</Text>
                      </View>
                      <Text
                        style={[
                          styles.txAmt,
                          { color: isWithdraw ? colors.danger : colors.success }
                        ]}
                      >
                        {isWithdraw ? '-' : '+'}
                        {formatPeso(entry.amount)}
                      </Text>
                      <TouchableOpacity
                        onPress={() => openEditTxModal(entry, null)}
                        style={{ padding: 4 }}
                        hitSlop={8}
                      >
                        <Feather name="edit-2" size={13} color={colors.textSecondary} />
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => confirmDeleteEntry(entry)}
                        style={{ padding: 4 }}
                        hitSlop={8}
                      >
                        <Feather name="trash-2" size={13} color={colors.textMuted} />
                      </TouchableOpacity>
                    </View>
                  );
                })}

                <PaginationBar
                  currentPage={safeAlkansyaPage}
                  totalItems={alkansyaStats.entries.length}
                  pageSize={ALKANSYA_PAGE_SIZE}
                  itemLabel="records"
                  onPageChange={(nextPage) => {
                    setAlkansyaPage(nextPage);
                    scrollRef.current?.scrollTo?.({ y: 0, animated: true });
                  }}
                />
              </View>
            )}
          </>
        )}

        {/* ==================== GOALS TAB (SOLO & SAVE TOGETHER) ==================== */}
        {activeTab === 'GOALS' && (
          <>
            <View style={[styles.heroActions, { marginBottom: 10 }]}>
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={() => openCreateGoalModal('SOLO')}
                activeOpacity={0.85}
              >
                <Feather name="plus" size={15} color={colors.solidBtnText} />
                <Text style={styles.primaryBtnText}>New Goal</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.outlineBtn}
                onPress={() => handleOpenJoinModal()}
                activeOpacity={0.75}
              >
                <Feather name="users" size={14} color={colors.textPrimary} />
                <Text style={styles.outlineBtnText}>Join Code</Text>
              </TouchableOpacity>
            </View>

            {overallStats.togetherCount > 0 && (
              <View style={styles.syncStatusBar}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                  <PulseDot
                    color={
                      cloudSyncStatus === 'live'
                        ? colors.success
                        : cloudSyncStatus === 'syncing'
                        ? colors.warning
                        : colors.textMuted
                    }
                    size={6}
                    active={cloudSyncStatus === 'live' || cloudSyncStatus === 'syncing'}
                  />
                  <Text style={styles.syncStatusText}>
                    {cloudSyncStatus === 'live'
                      ? 'Save Together Live Sync Active'
                      : cloudSyncStatus === 'syncing'
                      ? 'Syncing with partner...'
                      : 'Offline mode — will sync when online'}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => {
                    hapticTap('light');
                    onManualSync?.();
                  }}
                  hitSlop={8}
                  style={styles.syncNowBtn}
                >
                  <Feather name="refresh-cw" size={11} color={colors.textSecondary} />
                  <Text style={styles.syncNowText}>Sync</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Filter Chips */}
            {goals.length > 0 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterRow}
              >
                {GOAL_FILTERS.map((f) => {
                  const active = filterMode === f.id;
                  return (
                    <TouchableOpacity
                      key={f.id}
                      style={[styles.filterPill, active && styles.filterPillActive]}
                      onPress={() => {
                        hapticTap('light');
                        setFilterMode(f.id);
                      }}
                    >
                      <Text style={[styles.filterPillText, active && styles.filterPillTextActive]}>
                        {f.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}

            {/* Goals List */}
            {filteredGoals.length === 0 ? (
              <View style={styles.emptyCard}>
                <View style={styles.emptyIconBox}>
                  <Feather name="target" size={24} color={colors.textSecondary} />
                </View>
                <Text style={styles.emptyTitle}>
                  {goals.length === 0 ? 'Start Your First Buying Goal' : 'No Goals in This Filter'}
                </Text>
                <Text style={styles.emptySub}>
                  {goals.length === 0
                    ? 'Save on your own for something you want to buy (e.g. ₱10,000 phone), or create a Save Together goal and share an offline invite link with your GF via Messenger.'
                    : 'Try switching filters or create a new Solo / Save Together goal.'}
                </Text>
                {goals.length === 0 && (
                  <View style={styles.emptyBtnRow}>
                    <TouchableOpacity
                      style={styles.emptyChipBtn}
                      onPress={() => openCreateGoalModal('SOLO')}
                    >
                      <Feather name="user" size={13} color={colors.textPrimary} />
                      <Text style={styles.emptyChipText}>+ Solo Goal</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.emptyChipBtn}
                      onPress={() => openCreateGoalModal('TOGETHER')}
                    >
                      <Feather name="users" size={13} color={colors.textPrimary} />
                      <Text style={styles.emptyChipText}>+ Save Together</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            ) : (
              <View style={{ gap: 12 }}>
                {paginatedGoals.map((goal) => {
                  const st = goal.stats;
                  const isTogether = goal.mode === 'TOGETHER';
                  return (
                    <TouchableOpacity
                      key={goal.id}
                      style={[
                        styles.goalCard,
                        st.isCompleted && { borderColor: colors.success }
                      ]}
                      onPress={() => {
                        hapticTap('light');
                        setDetailGoalId(goal.id);
                      }}
                      activeOpacity={0.85}
                    >
                      {/* Top Badges */}
                      <View style={styles.goalTopRow}>
                        <View style={styles.badgeGroup}>
                          <View style={styles.badge}>
                            <Feather
                              name={isTogether ? 'users' : 'user'}
                              size={10}
                              color={colors.textSecondary}
                            />
                            <Text style={styles.badgeText}>
                              {isTogether
                                ? goal.roomCode
                                  ? `TOGETHER · ${goal.roomCode}`
                                  : 'SAVE TOGETHER'
                                : 'SOLO'}
                            </Text>
                          </View>
                          {goal.category ? (
                            <View style={styles.badge}>
                              <Text style={styles.badgeText}>{goal.category}</Text>
                            </View>
                          ) : null}
                          {st.isCompleted && (
                            <View style={[styles.badge, styles.badgeDone]}>
                              <Feather name="check" size={10} color={colors.success} />
                              <Text style={[styles.badgeText, { color: colors.success }]}>
                                REACHED
                              </Text>
                            </View>
                          )}
                        </View>

                        <Text style={styles.goalPctText}>{st.progressPct}%</Text>
                      </View>

                      <Text style={styles.goalTitle}>{goal.title}</Text>

                      <View style={styles.goalAmountRow}>
                        <Text style={styles.goalSavedAmt}>{formatPeso(st.savedAmount)}</Text>
                        <Text style={styles.goalTargetAmt}>
                          of {formatPeso(st.targetAmount)}
                        </Text>
                      </View>

                      <View style={styles.goalProgressTrack}>
                        <View
                          style={[
                            styles.goalProgressFill,
                            { width: `${st.progressPct}%` },
                            st.isCompleted && { backgroundColor: colors.success }
                          ]}
                        />
                      </View>

                      <View style={styles.goalMetaRow}>
                        <Text style={styles.goalMetaText}>
                          {st.isCompleted
                            ? 'Goal reached!'
                            : `${formatPeso(st.remainingAmount)} left to go`}
                        </Text>
                        {goal.targetDate ? (
                          <Text style={styles.goalMetaText}>
                            Target: {formatShortDate(goal.targetDate)}
                          </Text>
                        ) : null}
                      </View>

                      {/* Save Together Dual Contributor Breakdown */}
                      {isTogether && (
                        <View style={styles.splitBox}>
                          <View style={styles.splitHeader}>
                            <Text style={styles.splitName} numberOfLines={1}>
                              {getRoleDisplayLabel(goal, 'OWNER')}: {formatPeso(st.ownerSaved)}
                            </Text>
                            <Text style={styles.splitName} numberOfLines={1}>
                              {getRoleDisplayLabel(goal, 'PARTNER')}: {formatPeso(st.partnerSaved)}
                            </Text>
                          </View>
                          <View style={styles.splitTrack}>
                            <View style={[styles.splitOwnerFill, { width: `${st.ownerPct}%` }]} />
                            <View style={[styles.splitPartnerFill, { width: `${st.partnerPct}%` }]} />
                          </View>
                        </View>
                      )}

                      {/* Quick Card Actions */}
                      <View style={styles.goalActions}>
                        <TouchableOpacity
                          style={styles.cardPrimaryBtn}
                          onPress={() => openTxModal(goal, 'DEPOSIT')}
                          activeOpacity={0.8}
                        >
                          <Feather name="plus" size={12} color={colors.solidBtnText} />
                          <Text style={styles.cardPrimaryBtnText}>Save</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={styles.cardOutlineBtn}
                          onPress={() => {
                            hapticTap('light');
                            setDetailGoalId(goal.id);
                          }}
                          activeOpacity={0.75}
                        >
                          <Feather name="list" size={12} color={colors.textPrimary} />
                          <Text style={styles.cardOutlineBtnText}>
                            History ({st.entryCount})
                          </Text>
                        </TouchableOpacity>

                        {isTogether && (
                          <TouchableOpacity
                            style={styles.cardOutlineBtn}
                            onPress={() => {
                              hapticTap('light');
                              setInviteGoalId(goal.id);
                            }}
                            activeOpacity={0.75}
                          >
                            <Feather name="share-2" size={12} color={colors.textPrimary} />
                            <Text style={styles.cardOutlineBtnText}>Invite Code</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    </TouchableOpacity>
                  );
                })}

                <PaginationBar
                  currentPage={safeGoalPage}
                  totalItems={filteredGoals.length}
                  pageSize={GOALS_PAGE_SIZE}
                  itemLabel="goals"
                  onPageChange={(nextPage) => {
                    setGoalPage(nextPage);
                    scrollRef.current?.scrollTo?.({ y: 0, animated: true });
                  }}
                />
              </View>
            )}
          </>
        )}
      </ScrollView>

      {/* ==================== CREATE / EDIT GOAL MODAL ==================== */}
      <Modal
        visible={goalModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setGoalModalOpen(false)}
      >
        <KeyboardAvoidingView
          style={styles.backdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={[styles.sheet, { paddingBottom: Math.max(18, insets.bottom + 8) }]}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>
                {editingGoalId ? 'Edit Savings Goal' : 'New Savings Goal'}
              </Text>
              <TouchableOpacity
                onPress={() => setGoalModalOpen(false)}
                style={styles.closeBtn}
                hitSlop={10}
              >
                <Feather name="x" size={16} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              {/* Mode Switcher: Solo vs Save Together */}
              <Text style={styles.label}>SAVING MODE</Text>
              <View style={styles.segment}>
                <TouchableOpacity
                  style={[styles.segBtn, goalMode === 'SOLO' && styles.segBtnActive]}
                  onPress={() => {
                    hapticTap('light');
                    setGoalMode('SOLO');
                  }}
                >
                  <Feather
                    name="user"
                    size={13}
                    color={goalMode === 'SOLO' ? colors.solidBtnText : colors.textMuted}
                  />
                  <Text style={[styles.segText, goalMode === 'SOLO' && styles.segTextActive]}>
                    Save Solo
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.segBtn, goalMode === 'TOGETHER' && styles.segBtnActive]}
                  onPress={() => {
                    hapticTap('light');
                    setGoalMode('TOGETHER');
                  }}
                >
                  <Feather
                    name="users"
                    size={13}
                    color={goalMode === 'TOGETHER' ? colors.solidBtnText : colors.textMuted}
                  />
                  <Text style={[styles.segText, goalMode === 'TOGETHER' && styles.segTextActive]}>
                    Save Together
                  </Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.label}>WHAT ARE YOU SAVING FOR?</Text>
              <TextInput
                style={styles.input}
                placeholder={
                  goalMode === 'TOGETHER'
                    ? 'e.g. Baguio Trip, Anniversary Staycation'
                    : 'e.g. New Phone, Shoes, Emergency Fund'
                }
                placeholderTextColor={colors.textMuted}
                value={goalTitle}
                onChangeText={(t) => {
                  setGoalTitle(t);
                  setGoalError('');
                }}
              />

              <Text style={styles.label}>TARGET AMOUNT (PESOS)</Text>
              <View style={styles.amountWrap}>
                <Text style={styles.pesoSign}>₱</Text>
                <TextInput
                  style={styles.amountInput}
                  placeholder="0"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="decimal-pad"
                  value={goalTarget}
                  onChangeText={(raw) => {
                    setGoalTarget(sanitizeMoney(raw));
                    setGoalError('');
                  }}
                />
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ marginBottom: 14 }}
              >
                {TARGET_PRESETS.map((val) => (
                  <TouchableOpacity
                    key={val}
                    style={styles.presetChip}
                    onPress={() => {
                      hapticTap('light');
                      setGoalTarget(String(val));
                      setGoalError('');
                    }}
                  >
                    <Text style={styles.presetChipText}>{formatPeso(val)}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <Text style={styles.label}>CATEGORY</Text>
              <View style={styles.catGrid}>
                {GOAL_CATEGORIES.map((cat) => {
                  const active = goalCategory === cat;
                  return (
                    <TouchableOpacity
                      key={cat}
                      style={[styles.catChip, active && styles.catChipActive]}
                      onPress={() => {
                        hapticTap('light');
                        setGoalCategory(cat);
                      }}
                    >
                      <Text style={[styles.catChipText, active && styles.catChipTextActive]}>
                        {cat}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.label}>TARGET DATE (OPTIONAL)</Text>
              <View style={styles.rowGap}>
                <TouchableOpacity
                  style={[styles.dateSelectBtn, { flex: 1 }]}
                  onPress={() => {
                    hapticTap('light');
                    setTargetDatePickerOpen(true);
                  }}
                >
                  <Feather name="calendar" size={14} color={colors.textSecondary} />
                  <Text style={styles.dateSelectText}>
                    {goalTargetDate ? formatShortDate(goalTargetDate) : 'Pick target date'}
                  </Text>
                </TouchableOpacity>
                {goalTargetDate && (
                  <TouchableOpacity
                    style={styles.clearDateBtn}
                    onPress={() => {
                      hapticTap('light');
                      setGoalTargetDate(null);
                    }}
                  >
                    <Feather name="x" size={14} color={colors.textMuted} />
                  </TouchableOpacity>
                )}
              </View>

              {goalMode === 'TOGETHER' && (
                <View style={styles.togetherInfoBox}>
                  <Text style={styles.label}>SAVING PARTNERS</Text>
                  <View style={styles.rowGap}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.miniFieldLbl}>Your Name</Text>
                      <TextInput
                        style={[styles.input, { marginBottom: 0 }]}
                        placeholder="e.g. Luis"
                        placeholderTextColor={colors.textMuted}
                        value={ownerName}
                        onChangeText={setOwnerName}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.miniFieldLbl}>Partner's Name</Text>
                      <TextInput
                        style={[styles.input, { marginBottom: 0 }]}
                        placeholder="e.g. GF"
                        placeholderTextColor={colors.textMuted}
                        value={partnerName}
                        onChangeText={setPartnerName}
                      />
                    </View>
                  </View>
                  <Text style={styles.togetherHint}>
                    Live automatic sync: after creating this goal, you’ll get a short 6-character Invite Code (e.g. SBV-K7M4P2). Your GF enters it once and both phones update automatically in real time!
                  </Text>
                </View>
              )}

              <Text style={styles.label}>NOTE (OPTIONAL)</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. ₱200 each every week"
                placeholderTextColor={colors.textMuted}
                value={goalNote}
                onChangeText={setGoalNote}
              />

              {goalError ? <Text style={styles.errorText}>{goalError}</Text> : null}

              <TouchableOpacity
                style={styles.saveBtn}
                onPress={handleSaveGoalForm}
                activeOpacity={0.85}
              >
                <Text style={styles.saveBtnText}>
                  {editingGoalId ? 'Update Goal' : 'Create Savings Goal'}
                </Text>
              </TouchableOpacity>
              <View style={{ height: 22 }} />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>

        <DatePickerModal
          visible={targetDatePickerOpen}
          selectedDateKey={goalTargetDate || todayKey}
          title="Target Savings Date"
          onSelect={(key) => {
            setGoalTargetDate(key);
            setTargetDatePickerOpen(false);
          }}
          onClose={() => setTargetDatePickerOpen(false)}
        />
      </Modal>

      {/* ==================== QUICK DEPOSIT / WITHDRAW MODAL ==================== */}
      <Modal
        visible={txModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setTxModalOpen(false)}
      >
        <KeyboardAvoidingView
          style={styles.backdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={[styles.sheet, { paddingBottom: Math.max(18, insets.bottom + 8) }]}>
            <View style={styles.sheetHeader}>
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text style={styles.sheetTitle}>
                  {editingTxEntry
                    ? isAlkansyaTx
                      ? 'Edit Alkansya Entry'
                      : 'Edit Goal Entry'
                    : isAlkansyaTx
                    ? txKind === 'WITHDRAW'
                      ? 'Take Out of Alkansya'
                      : 'Put in Alkansya'
                    : txKind === 'WITHDRAW'
                    ? 'Withdraw Savings'
                    : 'Add to Goal'}
                </Text>
                <Text style={styles.sheetSub} numberOfLines={1}>
                  {isAlkansyaTx
                    ? 'General Savings (Alkansya)'
                    : activeTxGoal?.title || ''}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setTxModalOpen(false)}
                style={styles.closeBtn}
                hitSlop={10}
              >
                <Feather name="x" size={16} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <View style={styles.segment}>
                <TouchableOpacity
                  style={[styles.segBtn, txKind === 'DEPOSIT' && styles.segBtnActive]}
                  onPress={() => {
                    hapticTap('light');
                    setTxKind('DEPOSIT');
                    setTxError('');
                  }}
                >
                  <Text style={[styles.segText, txKind === 'DEPOSIT' && styles.segTextActive]}>
                    + Deposit
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.segBtn, txKind === 'WITHDRAW' && styles.segBtnActive]}
                  onPress={() => {
                    hapticTap('light');
                    setTxKind('WITHDRAW');
                    setTxError('');
                  }}
                >
                  <Text style={[styles.segText, txKind === 'WITHDRAW' && styles.segTextActive]}>
                    - Withdraw
                  </Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.label}>AMOUNT (PESOS)</Text>
              <View style={styles.amountWrap}>
                <Text style={styles.pesoSign}>₱</Text>
                <TextInput
                  style={styles.amountInput}
                  placeholder="0"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="decimal-pad"
                  value={txAmount}
                  onChangeText={(raw) => {
                    setTxAmount(sanitizeMoney(raw));
                    setTxError('');
                  }}
                  autoFocus
                />
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ marginBottom: 14 }}
              >
                {DEPOSIT_PRESETS.map((val) => (
                  <TouchableOpacity
                    key={val}
                    style={styles.presetChip}
                    onPress={() => {
                      hapticTap('light');
                      setTxAmount(String(val));
                      setTxError('');
                    }}
                  >
                    <Text style={styles.presetChipText}>{formatPeso(val)}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              {activeTxGoal?.mode === 'TOGETHER' && (
                <>
                  <Text style={styles.label}>WHO SAVED THIS?</Text>
                  <View style={styles.segment}>
                    <TouchableOpacity
                      style={[styles.segBtn, txByRole === 'OWNER' && styles.segBtnActive]}
                      onPress={() => {
                        hapticTap('light');
                        setTxByRole('OWNER');
                      }}
                    >
                      <Text
                        style={[styles.segText, txByRole === 'OWNER' && styles.segTextActive]}
                        numberOfLines={1}
                      >
                        {getRoleDisplayLabel(activeTxGoal, 'OWNER')}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.segBtn, txByRole === 'PARTNER' && styles.segBtnActive]}
                      onPress={() => {
                        hapticTap('light');
                        setTxByRole('PARTNER');
                      }}
                    >
                      <Text
                        style={[styles.segText, txByRole === 'PARTNER' && styles.segTextActive]}
                        numberOfLines={1}
                      >
                        {getRoleDisplayLabel(activeTxGoal, 'PARTNER')}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </>
              )}

              <Text style={styles.label}>DATE</Text>
              <View style={[styles.rowGap, { marginBottom: 14 }]}>
                <TouchableOpacity
                  style={[
                    styles.dateChip,
                    txDateKey === todayKey && styles.dateChipActive
                  ]}
                  onPress={() => {
                    hapticTap('light');
                    setTxDateKey(todayKey);
                  }}
                >
                  <Text
                    style={[
                      styles.dateChipText,
                      txDateKey === todayKey && styles.dateChipTextActive
                    ]}
                  >
                    Today
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.dateChip,
                    txDateKey === yestKey && styles.dateChipActive
                  ]}
                  onPress={() => {
                    hapticTap('light');
                    setTxDateKey(yestKey);
                  }}
                >
                  <Text
                    style={[
                      styles.dateChipText,
                      txDateKey === yestKey && styles.dateChipTextActive
                    ]}
                  >
                    Yesterday
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.dateChip,
                    { flex: 1, justifyContent: 'center' },
                    txDateKey !== todayKey && txDateKey !== yestKey && styles.dateChipActive
                  ]}
                  onPress={() => {
                    hapticTap('light');
                    setTxDatePickerOpen(true);
                  }}
                >
                  <Feather name="calendar" size={12} color={colors.textSecondary} />
                  <Text
                    style={[
                      styles.dateChipText,
                      txDateKey !== todayKey && txDateKey !== yestKey && styles.dateChipTextActive
                    ]}
                    numberOfLines={1}
                  >
                    {formatShortDate(txDateKey)}
                  </Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.label}>NOTE (OPTIONAL)</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Weekly ipon, extra allowance"
                placeholderTextColor={colors.textMuted}
                value={txNote}
                onChangeText={setTxNote}
              />

              {txAmountNum > 0 && (isAlkansyaTx || activeTxGoal) && (
                <View style={styles.previewBox}>
                  <Text style={styles.previewLbl}>
                    {isAlkansyaTx ? 'Updated Alkansya balance:' : 'Updated progress:'}
                  </Text>
                  <Text
                    style={[
                      styles.previewVal,
                      isAlkansyaTx
                        ? txPreviewSaved < 0 && { color: colors.danger }
                        : txPreviewSaved >= activeTxGoal.targetAmount && { color: colors.success }
                    ]}
                  >
                    {isAlkansyaTx
                      ? formatPeso(txPreviewSaved)
                      : `${formatPeso(txPreviewSaved)} (${txPreviewPct}%)`}
                  </Text>
                </View>
              )}

              {txError ? <Text style={styles.errorText}>{txError}</Text> : null}

              <TouchableOpacity
                style={styles.saveBtn}
                onPress={handleSaveTx}
                activeOpacity={0.85}
              >
                <Text style={styles.saveBtnText}>
                  {editingTxEntry
                    ? 'Save Changes'
                    : txKind === 'WITHDRAW'
                    ? txAmountNum > 0
                      ? `Withdraw ${formatPeso(txAmountNum)}`
                      : 'Save Withdrawal'
                    : txAmountNum > 0
                    ? `Save ${formatPeso(txAmountNum)}`
                    : 'Save Deposit'}
                </Text>
              </TouchableOpacity>
              <View style={{ height: 22 }} />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>

        <DatePickerModal
          visible={txDatePickerOpen}
          selectedDateKey={txDateKey}
          title="Select Savings Date"
          onSelect={(key) => {
            setTxDateKey(key);
            setTxDatePickerOpen(false);
          }}
          onClose={() => setTxDatePickerOpen(false)}
        />
      </Modal>

      {/* ==================== GOAL DETAIL & LEDGER MODAL ==================== */}
      <Modal
        visible={Boolean(activeDetailGoal)}
        transparent
        animationType="slide"
        onRequestClose={() => setDetailGoalId(null)}
      >
        <View style={styles.backdrop}>
          <View
            style={[
              styles.sheet,
              { maxHeight: '92%', paddingBottom: Math.max(18, insets.bottom + 8) }
            ]}
          >
            {activeDetailGoal && (
              <>
                <View style={styles.sheetHeader}>
                  <View style={{ flex: 1, marginRight: 10 }}>
                    <Text style={styles.sheetTitle} numberOfLines={1}>
                      {activeDetailGoal.title}
                    </Text>
                    <Text style={styles.sheetSub}>
                      {activeDetailGoal.mode === 'TOGETHER' ? 'Save Together' : 'Solo Goal'}
                      {activeDetailGoal.category ? ` • ${activeDetailGoal.category}` : ''}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => setDetailGoalId(null)}
                    style={styles.closeBtn}
                    hitSlop={10}
                  >
                    <Feather name="x" size={16} color={colors.textSecondary} />
                  </TouchableOpacity>
                </View>

                <ScrollView showsVerticalScrollIndicator={false}>
                  {/* Detail Progress Card */}
                  <View style={styles.detailSummary}>
                    <View style={styles.goalAmountRow}>
                      <Text style={styles.detailBigAmt}>
                        {formatPeso(activeDetailGoal.stats.savedAmount)}
                      </Text>
                      <Text style={styles.goalTargetAmt}>
                        / {formatPeso(activeDetailGoal.targetAmount)} ({activeDetailGoal.stats.progressPct}%)
                      </Text>
                    </View>
                    <View style={styles.goalProgressTrack}>
                      <View
                        style={[
                          styles.goalProgressFill,
                          { width: `${activeDetailGoal.stats.progressPct}%` },
                          activeDetailGoal.stats.isCompleted && { backgroundColor: colors.success }
                        ]}
                      />
                    </View>
                    {activeDetailGoal.note ? (
                      <Text style={styles.detailNote}>{activeDetailGoal.note}</Text>
                    ) : null}

                    {activeDetailGoal.mode === 'TOGETHER' && (
                      <View style={[styles.splitBox, { marginTop: 10, marginBottom: 0 }]}>
                        <View style={styles.splitHeader}>
                          <Text style={styles.splitName}>
                            {getRoleDisplayLabel(activeDetailGoal, 'OWNER')}:{' '}
                            {formatPeso(activeDetailGoal.stats.ownerSaved)}
                          </Text>
                          <Text style={styles.splitName}>
                            {getRoleDisplayLabel(activeDetailGoal, 'PARTNER')}:{' '}
                            {formatPeso(activeDetailGoal.stats.partnerSaved)}
                          </Text>
                        </View>
                        <View style={styles.splitTrack}>
                          <View
                            style={[
                              styles.splitOwnerFill,
                              { width: `${activeDetailGoal.stats.ownerPct}%` }
                            ]}
                          />
                          <View
                            style={[
                              styles.splitPartnerFill,
                              { width: `${activeDetailGoal.stats.partnerPct}%` }
                            ]}
                          />
                        </View>
                      </View>
                    )}

                    <View style={[styles.rowGap, { marginTop: 12 }]}>
                      <TouchableOpacity
                        style={[styles.primaryBtn, { flex: 1 }]}
                        onPress={() => openTxModal(activeDetailGoal, 'DEPOSIT')}
                      >
                        <Feather name="plus" size={14} color={colors.solidBtnText} />
                        <Text style={styles.primaryBtnText}>Deposit</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.outlineBtn, { flex: 1 }]}
                        onPress={() => openTxModal(activeDetailGoal, 'WITHDRAW')}
                      >
                        <Feather name="minus" size={14} color={colors.textPrimary} />
                        <Text style={styles.outlineBtnText}>Withdraw</Text>
                      </TouchableOpacity>
                    </View>

                    <View style={styles.detailSubActions}>
                      {activeDetailGoal.mode === 'TOGETHER' && (
                        <TouchableOpacity
                          style={styles.smallTextBtn}
                          onPress={() => setInviteGoalId(activeDetailGoal.id)}
                        >
                          <Feather name="share-2" size={12} color={colors.textPrimary} />
                          <Text style={styles.smallTextBtnLbl}>Invite / Sync Partner</Text>
                        </TouchableOpacity>
                      )}
                      <TouchableOpacity
                        style={styles.smallTextBtn}
                        onPress={() => openEditGoalModal(activeDetailGoal)}
                      >
                        <Feather name="edit-2" size={12} color={colors.textSecondary} />
                        <Text style={styles.smallTextBtnLbl}>Edit Goal</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.smallTextBtn}
                        onPress={() => confirmDeleteGoal(activeDetailGoal)}
                      >
                        <Feather name="trash-2" size={12} color={colors.danger} />
                        <Text style={[styles.smallTextBtnLbl, { color: colors.danger }]}>
                          Delete
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>

                  {/* Savings History List (Paginated) */}
                  <Text style={styles.label}>
                    SAVINGS HISTORY ({detailEntries.length})
                  </Text>

                  {detailEntries.length === 0 ? (
                    <Text style={styles.emptyHistoryText}>
                      No deposits yet. Tap "Deposit" above to start building this goal!
                    </Text>
                  ) : (
                    <View style={{ gap: 8 }}>
                      {paginatedDetailEntries.map((entry) => {
                        const isWithdraw = entry.kind === 'WITHDRAW';
                        return (
                          <View key={entry.id} style={styles.txRow}>
                            <View
                              style={[
                                styles.txIconBox,
                                !isWithdraw && { borderColor: colors.borderHover }
                              ]}
                            >
                              <Feather
                                name={isWithdraw ? 'arrow-up-right' : 'arrow-down-left'}
                                size={14}
                                color={isWithdraw ? colors.danger : colors.success}
                              />
                            </View>
                            <View style={{ flex: 1 }}>
                              <Text style={styles.txTitle} numberOfLines={1}>
                                {entry.note ||
                                  (isWithdraw ? 'Withdrawal' : 'Savings Deposit')}
                              </Text>
                              <Text style={styles.txMeta}>
                                {activeDetailGoal.mode === 'TOGETHER'
                                  ? `${entry.byName || (entry.byRole === 'PARTNER' ? activeDetailGoal.partnerName : activeDetailGoal.ownerName)} • `
                                  : ''}
                                {formatDate(entry.createdAt)}
                              </Text>
                            </View>
                            <Text
                              style={[
                                styles.txAmt,
                                { color: isWithdraw ? colors.danger : colors.success }
                              ]}
                            >
                              {isWithdraw ? '-' : '+'}
                              {formatPeso(entry.amount)}
                            </Text>
                            <TouchableOpacity
                              onPress={() => openEditTxModal(entry, activeDetailGoal)}
                              style={{ padding: 4 }}
                              hitSlop={8}
                            >
                              <Feather name="edit-2" size={13} color={colors.textSecondary} />
                            </TouchableOpacity>
                            <TouchableOpacity
                              onPress={() => confirmDeleteEntry(entry)}
                              style={{ padding: 4 }}
                              hitSlop={8}
                            >
                              <Feather name="trash-2" size={13} color={colors.textMuted} />
                            </TouchableOpacity>
                          </View>
                        );
                      })}

                      <PaginationBar
                        currentPage={safeLedgerPage}
                        totalItems={detailEntries.length}
                        pageSize={LEDGER_PAGE_SIZE}
                        itemLabel="entries"
                        compact={true}
                        onPageChange={setLedgerPage}
                      />
                    </View>
                  )}
                  <View style={{ height: 22 }} />
                </ScrollView>
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* ==================== INVITE / SYNC SHARE SHEET ==================== */}
      <Modal
        visible={Boolean(activeInviteGoal)}
        transparent
        animationType="fade"
        onRequestClose={() => setInviteGoalId(null)}
      >
        <View style={styles.centerBackdrop}>
          <View style={styles.inviteCard}>
            {activeInviteGoal && (
              <>
                <View style={styles.sheetHeader}>
                  <Text style={styles.sheetTitle}>Save Together Invite Code</Text>
                  <TouchableOpacity
                    onPress={() => setInviteGoalId(null)}
                    style={styles.closeBtn}
                    hitSlop={10}
                  >
                    <Feather name="x" size={16} color={colors.textSecondary} />
                  </TouchableOpacity>
                </View>

                <Text style={styles.inviteGoalName}>{activeInviteGoal.title}</Text>
                <Text style={styles.inviteDesc}>
                  Share this code with {activeInviteGoal.partnerName || 'your partner'} ONCE.
                  After they join, every deposit or withdrawal syncs automatically in real time —
                  no need to send codes again!
                </Text>

                <TouchableOpacity
                  style={styles.roomCodeBox}
                  onPress={() => handleCopyRoomCode(activeInviteGoal)}
                  activeOpacity={0.75}
                >
                  <Text style={styles.roomCodeLabel}>INVITE CODE (TAP TO COPY)</Text>
                  <Text style={styles.roomCodeBig}>
                    {activeInviteGoal.roomCode || 'SAVING...'}
                  </Text>
                </TouchableOpacity>

                <View style={styles.inviteStatsBox}>
                  <Text style={styles.inviteStatLine}>
                    Combined: {formatPeso(activeInviteGoal.stats.savedAmount)} /{' '}
                    {formatPeso(activeInviteGoal.targetAmount)} ({activeInviteGoal.stats.progressPct}%)
                  </Text>
                  <Text style={styles.inviteStatSub}>
                    {activeInviteGoal.ownerName}: {formatPeso(activeInviteGoal.stats.ownerSaved)} ·{' '}
                    {activeInviteGoal.partnerName}: {formatPeso(activeInviteGoal.stats.partnerSaved)}
                  </Text>
                </View>

                <TouchableOpacity
                  style={styles.saveBtn}
                  onPress={() => handleShareInvite(activeInviteGoal)}
                  activeOpacity={0.85}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                    <Feather name="share-2" size={14} color={colors.solidBtnText} />
                    <Text style={styles.saveBtnText}>Share Invite via Messenger</Text>
                  </View>
                </TouchableOpacity>

                <View style={[styles.rowGap, { marginTop: 10 }]}>
                  <TouchableOpacity
                    style={[styles.outlineBtn, { flex: 1 }]}
                    onPress={() => handleCopyRoomCode(activeInviteGoal)}
                  >
                    <Feather name="copy" size={13} color={colors.textPrimary} />
                    <Text style={styles.outlineBtnText}>Copy Code</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.outlineBtn, { flex: 1 }]}
                    onPress={() => handleCopyFullInviteMessage(activeInviteGoal)}
                  >
                    <Feather name="message-square" size={13} color={colors.textPrimary} />
                    <Text style={styles.outlineBtnText}>Copy Message</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* ==================== JOIN / SYNC PARTNER CODE MODAL ==================== */}
      <Modal
        visible={joinModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setJoinModalOpen(false)}
      >
        <KeyboardAvoidingView
          style={styles.backdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={[styles.sheet, { paddingBottom: Math.max(18, insets.bottom + 8) }]}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Join Save Together Goal</Text>
              <TouchableOpacity
                onPress={() => setJoinModalOpen(false)}
                style={styles.closeBtn}
                hitSlop={10}
              >
                <Feather name="x" size={16} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <Text style={styles.inviteDesc}>
                Enter the 6-character Invite Code your partner shared (e.g. SBV-K7M4P2). You only
                need to join once — all deposits sync automatically in real time!
              </Text>

              <View style={styles.joinHeaderRow}>
                <Text style={styles.label}>INVITE CODE</Text>
                <TouchableOpacity style={styles.pasteBtn} onPress={handlePasteIntoJoin}>
                  <Text style={styles.pasteBtnText}>Paste</Text>
                </TouchableOpacity>
              </View>

              <View style={[styles.rowGap, { marginBottom: 14 }]}>
                <TextInput
                  style={[
                    styles.input,
                    {
                      flex: 1,
                      marginBottom: 0,
                      fontWeight: '700',
                      letterSpacing: 1
                    }
                  ]}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  placeholder="SBV-K7M4P2"
                  placeholderTextColor={colors.textMuted}
                  value={joinInput}
                  onChangeText={(t) => {
                    setJoinInput(t);
                    setJoinError('');
                    setCloudLookup(null);
                  }}
                />
                <TouchableOpacity
                  style={styles.findBtn}
                  onPress={() => lookupCloudRoom(joinInput)}
                  disabled={joinLoading}
                >
                  {joinLoading ? (
                    <ActivityIndicator size="small" color={colors.solidBtnText} />
                  ) : (
                    <Text style={styles.findBtnText}>Find</Text>
                  )}
                </TouchableOpacity>
              </View>

              {cloudLookup?.goal && (
                <View style={styles.mergePreviewCard}>
                  <View style={styles.mergeBadge}>
                    <Feather name="wifi" size={12} color={colors.success} />
                    <Text style={styles.mergeBadgeText}>
                      LIVE GOAL FOUND · {cloudLookup.goal.roomCode}
                    </Text>
                  </View>

                  <Text style={styles.mergeGoalTitle}>{cloudLookup.goal.title}</Text>
                  <Text style={styles.mergeMeta}>
                    Partners: {cloudLookup.goal.ownerName} & {cloudLookup.goal.partnerName}
                  </Text>
                  <Text style={styles.mergeMeta}>
                    {cloudLookup.entries.length}{' '}
                    {cloudLookup.entries.length === 1 ? 'deposit' : 'deposits'} synced
                  </Text>
                  <Text style={styles.mergeTotal}>
                    Saved: {formatPeso(cloudLookup.stats.savedAmount)} /{' '}
                    {formatPeso(cloudLookup.goal.targetAmount)} ({cloudLookup.stats.progressPct}%)
                  </Text>
                </View>
              )}

              {!cloudLookup && decodedJoinPreview?.ok && (
                <View style={styles.mergePreviewCard}>
                  <View style={styles.mergeBadge}>
                    <Feather name="check-circle" size={12} color={colors.success} />
                    <Text style={styles.mergeBadgeText}>OFFLINE INVITE CODE DETECTED</Text>
                  </View>
                  <Text style={styles.mergeGoalTitle}>
                    {decodedJoinPreview.mergeInfo.mergedGoal.title}
                  </Text>
                  <Text style={styles.mergeTotal}>
                    Combined Total:{' '}
                    {formatPeso(decodedJoinPreview.mergeInfo.statsAfter.savedAmount)} /{' '}
                    {formatPeso(decodedJoinPreview.mergeInfo.mergedGoal.targetAmount)}
                  </Text>
                </View>
              )}

              {joinError ? <Text style={styles.errorText}>{joinError}</Text> : null}

              <TouchableOpacity
                style={[
                  styles.saveBtn,
                  !cloudLookup?.goal && !decodedJoinPreview?.ok && !extractRoomCode(joinInput) && {
                    opacity: 0.45
                  }
                ]}
                disabled={
                  joinLoading ||
                  (!cloudLookup?.goal && !decodedJoinPreview?.ok && !extractRoomCode(joinInput))
                }
                onPress={handleConfirmJoinMerge}
                activeOpacity={0.85}
              >
                <Text style={styles.saveBtnText}>
                  {cloudLookup?.goal
                    ? 'Join & Enable Live Sync'
                    : decodedJoinPreview?.ok
                    ? 'Merge Offline Code'
                    : 'Find Shared Goal'}
                </Text>
              </TouchableOpacity>
              <View style={{ height: 22 }} />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const makeStyles = (colors) =>
  StyleSheet.create({
    container: { flex: 1 },
    scroll: { flex: 1 },
    content: {
      paddingHorizontal: 20,
      paddingTop: 6,
      paddingBottom: 28
    },
    clipBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderHover,
      borderRadius: 14,
      padding: 12,
      marginBottom: 12
    },
    clipIconBox: {
      width: 30,
      height: 30,
      borderRadius: 15,
      backgroundColor: colors.solidBtnBg,
      alignItems: 'center',
      justifyContent: 'center'
    },
    clipTitle: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.textPrimary
    },
    clipSub: {
      fontSize: 11,
      color: colors.textMuted,
      marginTop: 1
    },
    heroCard: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 18,
      padding: 18,
      marginBottom: 14
    },
    heroTopRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 6
    },
    heroLabel: {
      fontSize: 10,
      fontWeight: '700',
      color: colors.textMuted,
      letterSpacing: 0.9
    },
    heroPctBadge: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.textSecondary,
      fontVariant: ['tabular-nums']
    },
    heroAmount: {
      fontSize: 34,
      fontWeight: '800',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
      letterSpacing: -1,
      marginBottom: 10
    },
    progressTrack: {
      height: 4,
      backgroundColor: colors.surfaceSubtle,
      borderRadius: 2,
      overflow: 'hidden',
      marginBottom: 6
    },
    progressFill: {
      height: '100%',
      backgroundColor: colors.textPrimary,
      borderRadius: 2
    },
    heroTargetSub: {
      fontSize: 11.5,
      color: colors.textMuted,
      marginBottom: 12,
      fontVariant: ['tabular-nums']
    },
    metricsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surfaceElevated,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      paddingVertical: 10,
      marginBottom: 14
    },
    metricBox: { flex: 1, alignItems: 'center' },
    metricVal: {
      fontSize: 16,
      fontWeight: '800',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums']
    },
    metricLbl: {
      fontSize: 9.5,
      fontWeight: '700',
      color: colors.textMuted,
      letterSpacing: 0.6,
      marginTop: 2
    },
    metricDivider: {
      width: 1,
      height: 24,
      backgroundColor: colors.border
    },
    heroActions: {
      flexDirection: 'row',
      gap: 10
    },
    primaryBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: colors.solidBtnBg,
      borderRadius: 10,
      paddingVertical: 11
    },
    primaryBtnText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.solidBtnText
    },
    outlineBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.borderHover,
      borderRadius: 10,
      paddingVertical: 11
    },
    outlineBtnText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.textPrimary
    },
    filterRow: {
      gap: 6,
      marginBottom: 12
    },
    filterPill: {
      paddingHorizontal: 13,
      paddingVertical: 7,
      borderRadius: 16,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border
    },
    filterPillActive: {
      backgroundColor: colors.solidBtnBg,
      borderColor: colors.solidBtnBg
    },
    filterPillText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary
    },
    filterPillTextActive: {
      color: colors.solidBtnText,
      fontWeight: '700'
    },
    emptyCard: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 16,
      padding: 24,
      alignItems: 'center'
    },
    emptyIconBox: {
      width: 48,
      height: 48,
      borderRadius: 24,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 12
    },
    emptyTitle: {
      fontSize: 16,
      fontWeight: '700',
      color: colors.textPrimary,
      marginBottom: 6
    },
    emptySub: {
      fontSize: 13,
      color: colors.textMuted,
      textAlign: 'center',
      lineHeight: 19,
      marginBottom: 16
    },
    emptyBtnRow: {
      flexDirection: 'row',
      gap: 10
    },
    emptyChipBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.borderHover,
      borderRadius: 9,
      paddingHorizontal: 14,
      paddingVertical: 9
    },
    emptyChipText: {
      fontSize: 12.5,
      fontWeight: '700',
      color: colors.textPrimary
    },
    goalCard: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 16,
      padding: 16
    },
    goalTopRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 8
    },
    badgeGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 6,
      flex: 1
    },
    badge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 6,
      paddingHorizontal: 7,
      paddingVertical: 3
    },
    badgeDone: {
      backgroundColor: colors.successTint,
      borderColor: colors.success
    },
    badgeText: {
      fontSize: 9.5,
      fontWeight: '700',
      color: colors.textSecondary,
      letterSpacing: 0.5,
      textTransform: 'uppercase'
    },
    goalPctText: {
      fontSize: 13,
      fontWeight: '800',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
      marginLeft: 8
    },
    goalTitle: {
      fontSize: 17,
      fontWeight: '800',
      color: colors.textPrimary,
      marginBottom: 6
    },
    goalAmountRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 6,
      marginBottom: 8
    },
    goalSavedAmt: {
      fontSize: 22,
      fontWeight: '800',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums']
    },
    goalTargetAmt: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.textMuted,
      fontVariant: ['tabular-nums']
    },
    goalProgressTrack: {
      height: 5,
      backgroundColor: colors.surfaceSubtle,
      borderRadius: 3,
      overflow: 'hidden',
      marginBottom: 7
    },
    goalProgressFill: {
      height: '100%',
      backgroundColor: colors.textPrimary,
      borderRadius: 3
    },
    goalMetaRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 10
    },
    goalMetaText: {
      fontSize: 11.5,
      color: colors.textMuted,
      fontWeight: '600'
    },
    splitBox: {
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 10,
      padding: 10,
      marginBottom: 12
    },
    splitHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: 8,
      marginBottom: 6
    },
    splitName: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.textSecondary,
      fontVariant: ['tabular-nums'],
      flexShrink: 1
    },
    splitTrack: {
      flexDirection: 'row',
      height: 5,
      borderRadius: 3,
      overflow: 'hidden',
      backgroundColor: colors.surfaceSubtle,
      gap: 2
    },
    splitOwnerFill: {
      height: '100%',
      backgroundColor: colors.textPrimary
    },
    splitPartnerFill: {
      height: '100%',
      backgroundColor: colors.textMuted
    },
    goalActions: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      paddingTop: 10,
      borderTopWidth: 1,
      borderTopColor: colors.border
    },
    cardPrimaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.solidBtnBg,
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 7
    },
    cardPrimaryBtnText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.solidBtnText
    },
    cardOutlineBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 8,
      paddingHorizontal: 10,
      paddingVertical: 7
    },
    cardOutlineBtnText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textPrimary
    },
    backdrop: {
      flex: 1,
      backgroundColor: colors.backdrop,
      justifyContent: 'flex-end'
    },
    centerBackdrop: {
      flex: 1,
      backgroundColor: colors.backdrop,
      justifyContent: 'center',
      paddingHorizontal: 20
    },
    sheet: {
      maxHeight: '90%',
      backgroundColor: colors.surface,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 18,
      paddingTop: 16
    },
    inviteCard: {
      backgroundColor: colors.surface,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: colors.borderHover,
      padding: 18
    },
    sheetHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 14
    },
    sheetTitle: {
      fontSize: 17,
      fontWeight: '700',
      color: colors.textPrimary
    },
    sheetSub: {
      fontSize: 12,
      color: colors.textMuted,
      marginTop: 2
    },
    closeBtn: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: colors.surfaceElevated,
      alignItems: 'center',
      justifyContent: 'center'
    },
    label: {
      fontSize: 10.5,
      fontWeight: '700',
      color: colors.textMuted,
      letterSpacing: 0.8,
      marginBottom: 6
    },
    miniFieldLbl: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.textSecondary,
      marginBottom: 4
    },
    segment: {
      flexDirection: 'row',
      backgroundColor: colors.surfaceElevated,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 3,
      marginBottom: 14,
      gap: 4
    },
    segBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 8,
      borderRadius: 7
    },
    segBtnActive: {
      backgroundColor: colors.solidBtnBg
    },
    segText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: colors.textMuted
    },
    segTextActive: {
      color: colors.solidBtnText,
      fontWeight: '700'
    },
    input: {
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 10,
      color: colors.textPrimary,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 14,
      marginBottom: 14
    },
    multiInput: {
      minHeight: 84,
      textAlignVertical: 'top',
      fontSize: 12.5
    },
    amountWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      paddingHorizontal: 14,
      marginBottom: 10
    },
    pesoSign: {
      fontSize: 22,
      fontWeight: '800',
      color: colors.textSecondary,
      marginRight: 6
    },
    amountInput: {
      flex: 1,
      fontSize: 24,
      fontWeight: '800',
      color: colors.textPrimary,
      paddingVertical: 10,
      fontVariant: ['tabular-nums']
    },
    presetChip: {
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 8,
      paddingHorizontal: 11,
      paddingVertical: 6,
      marginRight: 6
    },
    presetChipText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums']
    },
    catGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
      marginBottom: 14
    },
    catChip: {
      paddingHorizontal: 11,
      paddingVertical: 6,
      borderRadius: 8,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border
    },
    catChipActive: {
      backgroundColor: colors.solidBtnBg,
      borderColor: colors.solidBtnBg
    },
    catChipText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary
    },
    catChipTextActive: {
      color: colors.solidBtnText,
      fontWeight: '700'
    },
    rowGap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8
    },
    dateSelectBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 11,
      marginBottom: 14
    },
    dateSelectText: {
      fontSize: 13.5,
      fontWeight: '600',
      color: colors.textPrimary
    },
    clearDateBtn: {
      width: 40,
      height: 40,
      borderRadius: 10,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 14
    },
    togetherInfoBox: {
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      padding: 12,
      marginBottom: 14
    },
    togetherHint: {
      fontSize: 11.5,
      color: colors.textMuted,
      lineHeight: 16,
      marginTop: 8
    },
    dateChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 8,
      paddingHorizontal: 11,
      paddingVertical: 9
    },
    dateChipActive: {
      borderColor: colors.textPrimary,
      backgroundColor: colors.surfaceSubtle
    },
    dateChipText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary
    },
    dateChipTextActive: {
      color: colors.textPrimary,
      fontWeight: '700'
    },
    previewBox: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 10,
      marginBottom: 12
    },
    previewLbl: {
      fontSize: 12,
      color: colors.textSecondary,
      fontWeight: '600'
    },
    previewVal: {
      fontSize: 13.5,
      fontWeight: '800',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums']
    },
    errorText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.danger,
      marginBottom: 10
    },
    saveBtn: {
      backgroundColor: colors.solidBtnBg,
      borderRadius: 12,
      paddingVertical: 13,
      alignItems: 'center',
      justifyContent: 'center'
    },
    saveBtnText: {
      fontSize: 14,
      fontWeight: '800',
      color: colors.solidBtnText
    },
    detailSummary: {
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 14,
      padding: 14,
      marginBottom: 16
    },
    detailBigAmt: {
      fontSize: 24,
      fontWeight: '800',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums']
    },
    detailNote: {
      fontSize: 12.5,
      color: colors.textSecondary,
      marginTop: 6
    },
    detailSubActions: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 12,
      marginTop: 12,
      paddingTop: 10,
      borderTopWidth: 1,
      borderTopColor: colors.border
    },
    smallTextBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5
    },
    smallTextBtnLbl: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary
    },
    emptyHistoryText: {
      fontSize: 12.5,
      color: colors.textMuted,
      textAlign: 'center',
      paddingVertical: 20
    },
    txRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      padding: 11
    },
    txIconBox: {
      width: 30,
      height: 30,
      borderRadius: 8,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center'
    },
    txTitle: {
      fontSize: 13.5,
      fontWeight: '700',
      color: colors.textPrimary
    },
    txMeta: {
      fontSize: 11,
      color: colors.textMuted,
      marginTop: 1
    },
    txAmt: {
      fontSize: 13.5,
      fontWeight: '800',
      fontVariant: ['tabular-nums']
    },
    inviteGoalName: {
      fontSize: 18,
      fontWeight: '800',
      color: colors.textPrimary,
      marginBottom: 6
    },
    inviteDesc: {
      fontSize: 12.5,
      color: colors.textSecondary,
      lineHeight: 18,
      marginBottom: 12
    },
    inviteStatsBox: {
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      padding: 12,
      marginBottom: 14
    },
    inviteStatLine: {
      fontSize: 13.5,
      fontWeight: '800',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums']
    },
    inviteStatSub: {
      fontSize: 11.5,
      color: colors.textMuted,
      marginTop: 4,
      fontVariant: ['tabular-nums']
    },
    joinHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 6
    },
    pasteBtn: {
      backgroundColor: colors.surfaceSubtle,
      borderRadius: 6,
      paddingHorizontal: 10,
      paddingVertical: 4
    },
    pasteBtnText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.textPrimary
    },
    mergePreviewCard: {
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.success,
      borderRadius: 12,
      padding: 12,
      marginBottom: 14,
      gap: 4
    },
    mergeBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      marginBottom: 2
    },
    mergeBadgeText: {
      fontSize: 10,
      fontWeight: '800',
      color: colors.success,
      letterSpacing: 0.6
    },
    mergeGoalTitle: {
      fontSize: 16,
      fontWeight: '800',
      color: colors.textPrimary
    },
    mergeMeta: {
      fontSize: 12,
      color: colors.textSecondary
    },
    mergeTotal: {
      fontSize: 13,
      fontWeight: '800',
      color: colors.textPrimary,
      marginTop: 4,
      fontVariant: ['tabular-nums']
    },
    syncStatusBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 11,
      paddingHorizontal: 12,
      paddingVertical: 8,
      marginBottom: 12
    },
    syncStatusText: {
      fontSize: 11.5,
      fontWeight: '600',
      color: colors.textSecondary
    },
    syncNowBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 6,
      paddingHorizontal: 8,
      paddingVertical: 4
    },
    syncNowText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.textPrimary
    },
    roomCodeBox: {
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.borderHover,
      borderRadius: 12,
      paddingVertical: 14,
      paddingHorizontal: 12,
      alignItems: 'center',
      marginBottom: 12
    },
    roomCodeLabel: {
      fontSize: 9.5,
      fontWeight: '700',
      color: colors.textMuted,
      letterSpacing: 0.8,
      marginBottom: 4
    },
    roomCodeBig: {
      fontSize: 24,
      fontWeight: '800',
      color: colors.textPrimary,
      letterSpacing: 2.5,
      fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace'
    },
    findBtn: {
      backgroundColor: colors.solidBtnBg,
      borderRadius: 10,
      paddingHorizontal: 16,
      paddingVertical: 12,
      alignItems: 'center',
      justifyContent: 'center',
      minWidth: 66
    },
    findBtnText: {
      fontSize: 13,
      fontWeight: '800',
      color: colors.solidBtnText
    },
    transferMiniBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.borderHover,
      borderRadius: 8,
      paddingHorizontal: 9,
      paddingVertical: 4
    },
    transferMiniText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.textPrimary
    }
  });
