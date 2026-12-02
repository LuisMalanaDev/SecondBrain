// ============================================================================
// src/components/UtangTabView.js
// Utang / "Who Owes Who" Split Tracker (IOU) with Partial Payments,
// 1-Tap Settle -> Cash on Hand, and Pagination
// ============================================================================

import React, { useState, useMemo, useEffect, useRef } from 'react';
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
  Switch,
  Alert
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/colors';
import {
  makeId,
  nowIso,
  toLocalDateKey,
  dateKeyToIso,
  formatDate,
  formatShortDate,
  formatPeso,
  hapticTap,
  hapticNotify
} from '../utils/helpers';
import DatePickerModal from './DatePickerModal';
import PaginationBar from './PaginationBar';

const UTANG_FILTERS = [
  { id: 'ALL', label: 'All' },
  { id: 'OWED_TO_ME', label: 'Owes Me' },
  { id: 'I_OWE', label: 'I Owe' },
  { id: 'SETTLED', label: 'Settled' }
];

const UTANG_PAGE_SIZE = 8;

export default function UtangTabView({
  debts = [],
  onSaveDebt,
  onDeleteDebt,
  onRecordPayment
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const scrollRef = useRef(null);
  const [filter, setFilter] = useState('ALL');
  const [page, setPage] = useState(1);

  // Add / Edit Utang Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [direction, setDirection] = useState('OWED_TO_ME');
  const [personName, setPersonName] = useState('');
  const [totalText, setTotalText] = useState('');
  const [reason, setReason] = useState('');
  const [dueDate, setDueDate] = useState(null);
  const [duePickerOpen, setDuePickerOpen] = useState(false);
  const [formError, setFormError] = useState('');

  // Partial Payment Modal
  const [payDebtId, setPayDebtId] = useState(null);
  const [payAmountText, setPayAmountText] = useState('');
  const [payNote, setPayNote] = useState('');
  const [syncToCash, setSyncToCash] = useState(true);
  const [payError, setPayError] = useState('');

  // Payment History & Edit Payment Modal
  const [historyDebtId, setHistoryDebtId] = useState(null);
  const [editingPayment, setEditingPayment] = useState(null);
  const [editPayAmountText, setEditPayAmountText] = useState('');
  const [editPayNote, setEditPayNote] = useState('');
  const [editPayDateKey, setEditPayDateKey] = useState(toLocalDateKey(new Date()));
  const [editPayDatePickerOpen, setEditPayDatePickerOpen] = useState(false);
  const [editPayError, setEditPayError] = useState('');

  const summary = useMemo(() => {
    let owedToMe = 0;
    let iOwe = 0;
    let openCount = 0;
    let settledCount = 0;

    for (const d of debts) {
      if (!d) continue;
      const rem = Math.max(0, (Number(d.totalAmount) || 0) - (Number(d.paidAmount) || 0));
      if (d.isSettled || rem <= 0) {
        settledCount++;
      } else {
        openCount++;
        if (d.direction === 'I_OWE') iOwe += rem;
        else owedToMe += rem;
      }
    }
    return {
      owedToMe: Math.round(owedToMe * 100) / 100,
      iOwe: Math.round(iOwe * 100) / 100,
      openCount,
      settledCount
    };
  }, [debts]);

  const filteredDebts = useMemo(() => {
    const sorted = [...debts].sort((a, b) => {
      if (a.isSettled !== b.isSettled) return a.isSettled ? 1 : -1;
      return (b.updatedAt || '').localeCompare(a.updatedAt || '');
    });
    if (filter === 'OWED_TO_ME') {
      return sorted.filter((d) => !d.isSettled && d.direction !== 'I_OWE');
    }
    if (filter === 'I_OWE') {
      return sorted.filter((d) => !d.isSettled && d.direction === 'I_OWE');
    }
    if (filter === 'SETTLED') {
      return sorted.filter((d) => d.isSettled);
    }
    return sorted;
  }, [debts, filter]);

  const totalPages = Math.max(1, Math.ceil(filteredDebts.length / UTANG_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    setPage(1);
  }, [filter]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const paginatedDebts = useMemo(() => {
    const start = (safePage - 1) * UTANG_PAGE_SIZE;
    return filteredDebts.slice(start, start + UTANG_PAGE_SIZE);
  }, [filteredDebts, safePage]);

  const activePayDebt = useMemo(
    () => (payDebtId ? debts.find((d) => d.id === payDebtId) || null : null),
    [payDebtId, debts]
  );

  const activeHistoryDebt = useMemo(
    () => (historyDebtId ? debts.find((d) => d.id === historyDebtId) || null : null),
    [historyDebtId, debts]
  );

  function cleanMoney(raw) {
    const cleaned = raw.replace(/[^0-9.]/g, '');
    const parts = cleaned.split('.');
    return parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : cleaned;
  }

  function openAddModal(dir = 'OWED_TO_ME') {
    hapticTap('light');
    setEditingId(null);
    setDirection(dir);
    setPersonName('');
    setTotalText('');
    setReason('');
    setDueDate(null);
    setFormError('');
    setFormOpen(true);
  }

  function openEditModal(d) {
    hapticTap('light');
    setEditingId(d.id);
    setDirection(d.direction === 'I_OWE' ? 'I_OWE' : 'OWED_TO_ME');
    setPersonName(d.personName || '');
    setTotalText(String(d.totalAmount || ''));
    setReason(d.reason || '');
    setDueDate(d.dueDate || null);
    setFormError('');
    setFormOpen(true);
  }

  async function handleSaveForm() {
    const name = personName.trim();
    if (!name) {
      hapticNotify('error');
      setFormError('Enter who owes or who you owe (e.g. GF, Juan, Ate).');
      return;
    }
    const amt = parseFloat(totalText);
    if (!totalText || Number.isNaN(amt) || amt <= 0) {
      hapticNotify('error');
      setFormError('Enter an amount greater than ₱0.');
      return;
    }

    const existing = editingId ? debts.find((d) => d.id === editingId) : null;
    const paid = existing ? Number(existing.paidAmount || 0) : 0;
    const roundedTotal = Math.round(amt * 100) / 100;
    const ts = nowIso();

    const saved = {
      id: editingId || makeId('iou'),
      direction,
      personName: name,
      totalAmount: roundedTotal,
      paidAmount: Math.min(paid, roundedTotal),
      reason: reason.trim(),
      dueDate: dueDate || null,
      payments: existing?.payments || [],
      isSettled: paid >= roundedTotal,
      createdAt: existing?.createdAt || ts,
      updatedAt: ts
    };

    hapticNotify('success');
    await onSaveDebt?.(saved);
    setFormOpen(false);
  }

  function openPaymentModal(debt) {
    hapticTap('light');
    const rem = Math.max(0, (Number(debt.totalAmount) || 0) - (Number(debt.paidAmount) || 0));
    setPayDebtId(debt.id);
    setPayAmountText(rem > 0 ? String(Math.round(rem * 100) / 100) : '');
    setPayNote('');
    setSyncToCash(true);
    setPayError('');
  }

  async function handleConfirmPayment() {
    if (!activePayDebt) return;
    const rem = Math.max(
      0,
      (Number(activePayDebt.totalAmount) || 0) - (Number(activePayDebt.paidAmount) || 0)
    );
    const num = parseFloat(payAmountText);
    if (!payAmountText || Number.isNaN(num) || num <= 0) {
      hapticNotify('error');
      setPayError('Enter a payment amount greater than ₱0.');
      return;
    }
    if (num > rem + 0.01) {
      hapticNotify('error');
      setPayError(`Amount exceeds remaining balance (${formatPeso(rem)}).`);
      return;
    }

    hapticNotify('success');
    await onRecordPayment?.({
      debt: activePayDebt,
      amount: Math.round(num * 100) / 100,
      note: payNote.trim(),
      syncToCash
    });
    setPayDebtId(null);
  }

  function handleQuickSettle(debt) {
    const rem = Math.max(
      0,
      Math.round(((Number(debt.totalAmount) || 0) - (Number(debt.paidAmount) || 0)) * 100) / 100
    );
    if (rem <= 0) return;
    hapticTap('medium');
    const isOwedToMe = debt.direction !== 'I_OWE';
    Alert.alert(
      'Settle Full Balance',
      isOwedToMe
        ? `Mark ${debt.personName}'s remaining ${formatPeso(rem)} as PAID?\n\nChoose "Settle & Add Cash" to automatically add +${formatPeso(rem)} back to your Cash on Hand.`
        : `Mark your remaining ${formatPeso(rem)} owed to ${debt.personName} as PAID?\n\nChoose "Settle & Deduct Cash" to deduct -${formatPeso(rem)} from your Cash on Hand.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Settle Only',
          onPress: () =>
            onRecordPayment?.({
              debt,
              amount: rem,
              note: 'Settled in full',
              syncToCash: false
            })
        },
        {
          text: isOwedToMe ? 'Settle & Add Cash' : 'Settle & Deduct Cash',
          onPress: () =>
            onRecordPayment?.({
              debt,
              amount: rem,
              note: 'Settled in full',
              syncToCash: true
            })
        }
      ]
    );
  }

  function confirmDelete(debt) {
    hapticTap('heavy');
    Alert.alert(
      'Delete Utang Record',
      `Remove "${debt.personName}" (${formatPeso(debt.totalAmount)})?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => onDeleteDebt?.(debt.id)
        }
      ]
    );
  }

  function openHistoryModal(debt) {
    hapticTap('light');
    setHistoryDebtId(debt.id);
    setEditingPayment(null);
    setEditPayError('');
  }

  function closeHistoryModal() {
    setHistoryDebtId(null);
    setEditingPayment(null);
    setEditPayError('');
    setEditPayDatePickerOpen(false);
  }

  function startEditPayment(payment, idx) {
    hapticTap('light');
    setEditingPayment({ ...payment, _idx: idx });
    setEditPayAmountText(String(payment.amount ?? ''));
    setEditPayNote(payment.note || '');
    setEditPayDateKey(
      payment.createdAt ? toLocalDateKey(payment.createdAt) : toLocalDateKey(new Date())
    );
    setEditPayError('');
  }

  async function handleSaveEditedPayment() {
    if (!activeHistoryDebt || !editingPayment) return;
    const num = parseFloat(editPayAmountText);
    if (!editPayAmountText || Number.isNaN(num) || num <= 0) {
      hapticNotify('error');
      setEditPayError('Enter a payment amount greater than ₱0.');
      return;
    }

    const totalAmt = Number(activeHistoryDebt.totalAmount) || 0;
    const list = Array.isArray(activeHistoryDebt.payments) ? activeHistoryDebt.payments : [];
    const targetIdx = list.findIndex((p, i) =>
      editingPayment.id ? p.id === editingPayment.id : i === editingPayment._idx
    );
    if (targetIdx < 0) return;

    const otherSum = list.reduce(
      (sum, p, i) => (i === targetIdx ? sum : sum + (Number(p.amount) || 0)),
      0
    );
    const maxAllowed = Math.max(0, Math.round((totalAmt - otherSum) * 100) / 100);
    if (num > maxAllowed + 0.01) {
      hapticNotify('error');
      setEditPayError(`Total payments cannot exceed ${formatPeso(totalAmt)} (max ${formatPeso(maxAllowed)}).`);
      return;
    }

    const rounded = Math.round(num * 100) / 100;
    const origKey = editingPayment.createdAt ? toLocalDateKey(editingPayment.createdAt) : null;
    const nextCreatedAt =
      origKey && origKey === editPayDateKey
        ? editingPayment.createdAt
        : dateKeyToIso(editPayDateKey);

    const nextPayments = list.map((p, i) =>
      i === targetIdx
        ? {
            ...p,
            id: p.id || makeId('pay'),
            amount: rounded,
            note: editPayNote.trim(),
            createdAt: nextCreatedAt
          }
        : p
    );

    const nextPaid = Math.min(
      totalAmt,
      Math.round(nextPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0) * 100) / 100
    );
    const updatedDebt = {
      ...activeHistoryDebt,
      paidAmount: nextPaid,
      isSettled: nextPaid >= totalAmt - 0.005,
      payments: nextPayments,
      updatedAt: nowIso()
    };

    hapticNotify('success');
    await onSaveDebt?.(updatedDebt);
    setEditingPayment(null);
    setEditPayError('');
  }

  function confirmDeletePayment(payment, idx) {
    if (!activeHistoryDebt) return;
    hapticTap('medium');
    Alert.alert(
      'Delete Payment',
      `Remove this ${formatPeso(payment.amount)} payment from ${activeHistoryDebt.personName}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            const list = Array.isArray(activeHistoryDebt.payments)
              ? activeHistoryDebt.payments
              : [];
            const nextPayments = list.filter((p, i) =>
              payment.id ? p.id !== payment.id : i !== idx
            );
            const totalAmt = Number(activeHistoryDebt.totalAmount) || 0;
            const nextPaid = Math.min(
              totalAmt,
              Math.round(
                nextPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0) * 100
              ) / 100
            );
            const updatedDebt = {
              ...activeHistoryDebt,
              paidAmount: nextPaid,
              isSettled: nextPaid >= totalAmt - 0.005,
              payments: nextPayments,
              updatedAt: nowIso()
            };
            await onSaveDebt?.(updatedDebt);
          }
        }
      ]
    );
  }

  const todayKey = toLocalDateKey(new Date());

  return (
    <ScrollView
      ref={scrollRef}
      style={styles.scroll}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* Summary Hero Card */}
      <View style={styles.heroCard}>
        <Text style={styles.heroLabel}>UTANG / WHO OWES WHO (OPEN)</Text>
        <View style={styles.metricsRow}>
          <View style={styles.metricBox}>
            <Text style={[styles.metricVal, { color: colors.success }]}>
              {formatPeso(summary.owedToMe)}
            </Text>
            <Text style={styles.metricLbl}>OWES ME</Text>
          </View>
          <View style={styles.metricDivider} />
          <View style={styles.metricBox}>
            <Text
              style={[
                styles.metricVal,
                summary.iOwe > 0 && { color: colors.warning }
              ]}
            >
              {formatPeso(summary.iOwe)}
            </Text>
            <Text style={styles.metricLbl}>I OWE</Text>
          </View>
        </View>

        <View style={styles.actionRow}>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => openAddModal('OWED_TO_ME')}
            activeOpacity={0.85}
          >
            <Feather name="plus" size={14} color={colors.solidBtnText} />
            <Text style={styles.primaryBtnText}>Someone Owes Me</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.outlineBtn}
            onPress={() => openAddModal('I_OWE')}
            activeOpacity={0.75}
          >
            <Feather name="user-minus" size={14} color={colors.textPrimary} />
            <Text style={styles.outlineBtnText}>I Owe Someone</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Filter Pills */}
      {debts.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {UTANG_FILTERS.map((f) => {
            const active = filter === f.id;
            return (
              <TouchableOpacity
                key={f.id}
                style={[styles.filterPill, active && styles.filterPillActive]}
                onPress={() => {
                  hapticTap('light');
                  setFilter(f.id);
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

      {/* Utang List */}
      {filteredDebts.length === 0 ? (
        <View style={styles.emptyCard}>
          <View style={styles.emptyIconBox}>
            <Feather name="users" size={22} color={colors.textSecondary} />
          </View>
          <Text style={styles.emptyTitle}>
            {debts.length === 0 ? 'No Utang or Split Bills Tracked' : 'No Records in This Filter'}
          </Text>
          <Text style={styles.emptySub}>
            {debts.length === 0
              ? 'Track money you lent friends/family or split date bills — record partial payments and settle directly back into your Cash on Hand.'
              : 'Switch filters above to view open or settled records.'}
          </Text>
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          {paginatedDebts.map((debt) => {
            const isOwedToMe = debt.direction !== 'I_OWE';
            const total = Number(debt.totalAmount) || 0;
            const paid = Number(debt.paidAmount) || 0;
            const remaining = Math.max(0, Math.round((total - paid) * 100) / 100);
            const pct = total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : 100;

            return (
              <View
                key={debt.id}
                style={[
                  styles.card,
                  debt.isSettled && { opacity: 0.72, borderColor: colors.success }
                ]}
              >
                <View style={styles.cardTopRow}>
                  <View style={styles.badgeGroup}>
                    <View
                      style={[
                        styles.badge,
                        debt.isSettled
                          ? styles.badgeSettled
                          : isOwedToMe
                          ? { borderColor: colors.success }
                          : { borderColor: colors.warning }
                      ]}
                    >
                      <Text
                        style={[
                          styles.badgeText,
                          debt.isSettled
                            ? { color: colors.success }
                            : isOwedToMe
                            ? { color: colors.success }
                            : { color: colors.warning }
                        ]}
                      >
                        {debt.isSettled
                          ? 'SETTLED ✓'
                          : isOwedToMe
                          ? 'OWES ME'
                          : 'I OWE'}
                      </Text>
                    </View>
                    {debt.dueDate && !debt.isSettled && (
                      <View style={styles.badge}>
                        <Feather name="calendar" size={9.5} color={colors.textMuted} />
                        <Text style={styles.badgeText}>Due {formatShortDate(debt.dueDate)}</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.pctText}>{pct}%</Text>
                </View>

                <View style={styles.titleRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.personTitle}>{debt.personName}</Text>
                    {debt.reason ? (
                      <Text style={styles.reasonText}>{debt.reason}</Text>
                    ) : null}
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.remainingAmt}>
                      {debt.isSettled ? formatPeso(total) : formatPeso(remaining)}
                    </Text>
                    <Text style={styles.remainingSub}>
                      {debt.isSettled ? 'Fully paid' : 'left'}
                    </Text>
                  </View>
                </View>

                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      { width: `${pct}%` },
                      debt.isSettled && { backgroundColor: colors.success }
                    ]}
                  />
                </View>

                <TouchableOpacity
                  activeOpacity={(debt.payments || []).length > 0 ? 0.7 : 1}
                  disabled={(debt.payments || []).length === 0}
                  onPress={() => openHistoryModal(debt)}
                >
                  <Text style={styles.paidSummary}>
                    Paid {formatPeso(paid)} of {formatPeso(total)}
                    {(debt.payments || []).length > 0
                      ? ` • ${debt.payments.length} ${
                          debt.payments.length === 1 ? 'payment' : 'payments'
                        } ›`
                      : ''}
                  </Text>
                </TouchableOpacity>

                {/* Card Actions */}
                <View style={styles.cardActions}>
                  {!debt.isSettled && (
                    <>
                      <TouchableOpacity
                        style={styles.cardPrimaryBtn}
                        onPress={() => openPaymentModal(debt)}
                        activeOpacity={0.8}
                      >
                        <Feather name="plus" size={12} color={colors.solidBtnText} />
                        <Text style={styles.cardPrimaryBtnText}>Payment</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.cardOutlineBtn}
                        onPress={() => handleQuickSettle(debt)}
                        activeOpacity={0.75}
                      >
                        <Feather name="check" size={12} color={colors.success} />
                        <Text style={[styles.cardOutlineBtnText, { color: colors.success }]}>
                          Settle
                        </Text>
                      </TouchableOpacity>
                    </>
                  )}
                  {(debt.payments || []).length > 0 && (
                    <TouchableOpacity
                      style={styles.cardOutlineBtn}
                      onPress={() => openHistoryModal(debt)}
                      activeOpacity={0.75}
                    >
                      <Feather name="clock" size={11.5} color={colors.textSecondary} />
                      <Text style={styles.cardOutlineBtnText}>
                        History ({debt.payments.length})
                      </Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    style={styles.cardOutlineBtn}
                    onPress={() => openEditModal(debt)}
                  >
                    <Feather name="edit-2" size={11.5} color={colors.textSecondary} />
                    <Text style={styles.cardOutlineBtnText}>Edit</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.iconBtn}
                    onPress={() => confirmDelete(debt)}
                    hitSlop={8}
                  >
                    <Feather name="trash-2" size={13} color={colors.danger} />
                  </TouchableOpacity>
                </View>
              </View>
            );
          })}

          <PaginationBar
            currentPage={safePage}
            totalItems={filteredDebts.length}
            pageSize={UTANG_PAGE_SIZE}
            itemLabel="records"
            onPageChange={(nextPage) => {
              setPage(nextPage);
              scrollRef.current?.scrollTo?.({ y: 0, animated: true });
            }}
          />
        </View>
      )}

      {/* ==================== ADD / EDIT UTANG MODAL ==================== */}
      <Modal
        visible={formOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setFormOpen(false)}
      >
        <KeyboardAvoidingView
          style={styles.backdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={[styles.sheet, { paddingBottom: Math.max(18, insets.bottom + 8) }]}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>
                {editingId ? 'Edit Utang / Split' : 'New Utang / Split'}
              </Text>
              <TouchableOpacity
                onPress={() => setFormOpen(false)}
                style={styles.closeBtn}
                hitSlop={10}
              >
                <Feather name="x" size={16} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <View style={styles.segment}>
                <TouchableOpacity
                  style={[styles.segBtn, direction === 'OWED_TO_ME' && styles.segBtnActive]}
                  onPress={() => {
                    hapticTap('light');
                    setDirection('OWED_TO_ME');
                  }}
                >
                  <Text
                    style={[
                      styles.segText,
                      direction === 'OWED_TO_ME' && styles.segTextActive
                    ]}
                  >
                    Owes Me
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.segBtn, direction === 'I_OWE' && styles.segBtnActive]}
                  onPress={() => {
                    hapticTap('light');
                    setDirection('I_OWE');
                  }}
                >
                  <Text style={[styles.segText, direction === 'I_OWE' && styles.segTextActive]}>
                    I Owe
                  </Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.label}>PERSON NAME</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. GF, Juan, Kuya, Classmate"
                placeholderTextColor={colors.textMuted}
                value={personName}
                onChangeText={(t) => {
                  setPersonName(t);
                  setFormError('');
                }}
              />

              <Text style={styles.label}>TOTAL AMOUNT (PESOS)</Text>
              <View style={styles.amountWrap}>
                <Text style={styles.peso}>₱</Text>
                <TextInput
                  style={styles.amountInput}
                  placeholder="0"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="decimal-pad"
                  value={totalText}
                  onChangeText={(raw) => {
                    setTotalText(cleanMoney(raw));
                    setFormError('');
                  }}
                />
              </View>

              <Text style={styles.label}>WHAT FOR? (OPTIONAL)</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Samgyup split, Grab fare, Coffee"
                placeholderTextColor={colors.textMuted}
                value={reason}
                onChangeText={setReason}
              />

              <Text style={styles.label}>DUE DATE (OPTIONAL)</Text>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
                <TouchableOpacity
                  style={[styles.dateBtn, { flex: 1 }]}
                  onPress={() => {
                    hapticTap('light');
                    setDuePickerOpen(true);
                  }}
                >
                  <Feather name="calendar" size={14} color={colors.textSecondary} />
                  <Text style={styles.dateBtnText}>
                    {dueDate ? formatShortDate(dueDate) : 'Pick due date'}
                  </Text>
                </TouchableOpacity>
                {dueDate && (
                  <TouchableOpacity
                    style={styles.clearDateBtn}
                    onPress={() => setDueDate(null)}
                  >
                    <Feather name="x" size={14} color={colors.textMuted} />
                  </TouchableOpacity>
                )}
              </View>

              {formError ? <Text style={styles.errorText}>{formError}</Text> : null}

              <TouchableOpacity
                style={styles.saveBtn}
                onPress={handleSaveForm}
                activeOpacity={0.85}
              >
                <Text style={styles.saveBtnText}>
                  {editingId ? 'Update Record' : 'Save Utang Record'}
                </Text>
              </TouchableOpacity>
              <View style={{ height: 22 }} />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>

        <DatePickerModal
          visible={duePickerOpen}
          selectedDateKey={dueDate || todayKey}
          title="Select Due Date"
          onSelect={(key) => {
            setDueDate(key);
            setDuePickerOpen(false);
          }}
          onClose={() => setDuePickerOpen(false)}
        />
      </Modal>

      {/* ==================== PARTIAL PAYMENT MODAL ==================== */}
      <Modal
        visible={Boolean(activePayDebt)}
        transparent
        animationType="slide"
        onRequestClose={() => setPayDebtId(null)}
      >
        <KeyboardAvoidingView
          style={styles.backdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={[styles.sheet, { paddingBottom: Math.max(18, insets.bottom + 8) }]}>
            {activePayDebt && (
              <>
                <View style={styles.sheetHeader}>
                  <View>
                    <Text style={styles.sheetTitle}>Record Payment</Text>
                    <Text style={styles.sheetSub}>
                      {activePayDebt.personName} • Remaining:{' '}
                      {formatPeso(
                        Math.max(
                          0,
                          (Number(activePayDebt.totalAmount) || 0) -
                            (Number(activePayDebt.paidAmount) || 0)
                        )
                      )}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => setPayDebtId(null)}
                    style={styles.closeBtn}
                    hitSlop={10}
                  >
                    <Feather name="x" size={16} color={colors.textSecondary} />
                  </TouchableOpacity>
                </View>

                <Text style={styles.label}>PAYMENT AMOUNT (PESOS)</Text>
                <View style={styles.amountWrap}>
                  <Text style={styles.peso}>₱</Text>
                  <TextInput
                    style={styles.amountInput}
                    placeholder="0"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="decimal-pad"
                    value={payAmountText}
                    onChangeText={(raw) => {
                      setPayAmountText(cleanMoney(raw));
                      setPayError('');
                    }}
                    autoFocus
                  />
                </View>

                <Text style={styles.label}>NOTE (OPTIONAL)</Text>
                <TextInput
                  style={styles.input}
                  placeholder="e.g. Sent via GCash, Cash partial"
                  placeholderTextColor={colors.textMuted}
                  value={payNote}
                  onChangeText={setPayNote}
                />

                <View style={styles.syncToggleCard}>
                  <View style={{ flex: 1, marginRight: 10 }}>
                    <Text style={styles.syncToggleTitle}>
                      {activePayDebt.direction !== 'I_OWE'
                        ? 'Add back to Cash on Hand'
                        : 'Deduct from Cash on Hand'}
                    </Text>
                    <Text style={styles.syncToggleSub}>
                      Automatically updates your Expenses balance
                    </Text>
                  </View>
                  <Switch
                    value={syncToCash}
                    onValueChange={(v) => {
                      hapticTap('light');
                      setSyncToCash(v);
                    }}
                    trackColor={{
                      false: colors.switchTrackFalse,
                      true: colors.switchTrackTrue
                    }}
                    thumbColor={syncToCash ? colors.switchThumbTrue : colors.switchThumbFalse}
                  />
                </View>

                {payError ? <Text style={styles.errorText}>{payError}</Text> : null}

                <TouchableOpacity
                  style={styles.saveBtn}
                  onPress={handleConfirmPayment}
                  activeOpacity={0.85}
                >
                  <Text style={styles.saveBtnText}>Save Payment</Text>
                </TouchableOpacity>
                <View style={{ height: 14 }} />
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ==================== PAYMENT HISTORY & EDIT MODAL ==================== */}
      <Modal
        visible={Boolean(activeHistoryDebt)}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (editingPayment) {
            setEditingPayment(null);
            setEditPayError('');
          } else {
            closeHistoryModal();
          }
        }}
      >
        <KeyboardAvoidingView
          style={styles.backdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={[styles.sheet, { paddingBottom: Math.max(18, insets.bottom + 8) }]}>
            {activeHistoryDebt && (
              <>
                <View style={styles.sheetHeader}>
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text style={styles.sheetTitle}>
                      {editingPayment ? 'Edit Payment' : 'Payment History'}
                    </Text>
                    <Text style={styles.sheetSub}>
                      {activeHistoryDebt.personName} • Paid{' '}
                      {formatPeso(activeHistoryDebt.paidAmount || 0)} of{' '}
                      {formatPeso(activeHistoryDebt.totalAmount || 0)}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => {
                      if (editingPayment) {
                        setEditingPayment(null);
                        setEditPayError('');
                      } else {
                        closeHistoryModal();
                      }
                    }}
                    style={styles.closeBtn}
                    hitSlop={10}
                  >
                    <Feather
                      name={editingPayment ? 'arrow-left' : 'x'}
                      size={16}
                      color={colors.textSecondary}
                    />
                  </TouchableOpacity>
                </View>

                {editingPayment ? (
                  <ScrollView
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator={false}
                  >
                    <Text style={styles.label}>PAYMENT AMOUNT (PESOS)</Text>
                    <View style={styles.amountWrap}>
                      <Text style={styles.peso}>₱</Text>
                      <TextInput
                        style={styles.amountInput}
                        placeholder="0"
                        placeholderTextColor={colors.textMuted}
                        keyboardType="decimal-pad"
                        value={editPayAmountText}
                        onChangeText={(raw) => {
                          setEditPayAmountText(cleanMoney(raw));
                          setEditPayError('');
                        }}
                        autoFocus
                      />
                    </View>

                    <Text style={styles.label}>NOTE (OPTIONAL)</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="e.g. Sent via GCash, Cash partial"
                      placeholderTextColor={colors.textMuted}
                      value={editPayNote}
                      onChangeText={setEditPayNote}
                    />

                    <Text style={styles.label}>DATE</Text>
                    <TouchableOpacity
                      style={[styles.dateBtn, { marginBottom: 14 }]}
                      onPress={() => {
                        hapticTap('light');
                        setEditPayDatePickerOpen(true);
                      }}
                    >
                      <Feather name="calendar" size={14} color={colors.textSecondary} />
                      <Text style={styles.dateBtnText}>
                        {formatShortDate(editPayDateKey)}
                      </Text>
                    </TouchableOpacity>

                    {editPayError ? (
                      <Text style={styles.errorText}>{editPayError}</Text>
                    ) : null}

                    <View style={styles.editPayBtnRow}>
                      <TouchableOpacity
                        style={styles.cancelEditBtn}
                        onPress={() => {
                          hapticTap('light');
                          setEditingPayment(null);
                          setEditPayError('');
                        }}
                      >
                        <Text style={styles.cancelEditBtnText}>Cancel</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.saveBtn, { flex: 1 }]}
                        onPress={handleSaveEditedPayment}
                        activeOpacity={0.85}
                      >
                        <Text style={styles.saveBtnText}>Save Changes</Text>
                      </TouchableOpacity>
                    </View>
                    <View style={{ height: 18 }} />
                  </ScrollView>
                ) : (
                  <ScrollView showsVerticalScrollIndicator={false}>
                    {(activeHistoryDebt.payments || []).length === 0 ? (
                      <View style={styles.emptyHistoryBox}>
                        <Feather name="clock" size={20} color={colors.textMuted} />
                        <Text style={styles.emptyHistoryText}>
                          No payments recorded yet.
                        </Text>
                      </View>
                    ) : (
                      <View style={styles.historyListCard}>
                        {(activeHistoryDebt.payments || []).map((p, idx) => (
                          <View
                            key={p.id || `pay_${idx}`}
                            style={[
                              styles.historyRow,
                              idx > 0 && styles.historyRowBorder
                            ]}
                          >
                            <View style={styles.historyIconBox}>
                              <Feather
                                name="check"
                                size={13}
                                color={colors.success}
                              />
                            </View>
                            <View style={{ flex: 1, marginRight: 8 }}>
                              <Text style={styles.historyNote} numberOfLines={1}>
                                {p.note || 'Payment recorded'}
                              </Text>
                              <Text style={styles.historyDate}>
                                {p.createdAt ? formatDate(p.createdAt) : 'Logged'}
                              </Text>
                            </View>
                            <Text style={styles.historyAmt}>
                              +{formatPeso(p.amount)}
                            </Text>
                            <TouchableOpacity
                              onPress={() => startEditPayment(p, idx)}
                              style={styles.historyActionBtn}
                              hitSlop={8}
                            >
                              <Feather
                                name="edit-2"
                                size={13}
                                color={colors.textSecondary}
                              />
                            </TouchableOpacity>
                            <TouchableOpacity
                              onPress={() => confirmDeletePayment(p, idx)}
                              style={styles.historyActionBtn}
                              hitSlop={8}
                            >
                              <Feather
                                name="trash-2"
                                size={13}
                                color={colors.danger}
                              />
                            </TouchableOpacity>
                          </View>
                        ))}
                      </View>
                    )}
                    <View style={{ height: 16 }} />
                  </ScrollView>
                )}
              </>
            )}
          </View>
        </KeyboardAvoidingView>

        <DatePickerModal
          visible={editPayDatePickerOpen}
          selectedDateKey={editPayDateKey}
          title="Select Payment Date"
          onSelect={(key) => {
            setEditPayDateKey(key);
            setEditPayDatePickerOpen(false);
          }}
          onClose={() => setEditPayDatePickerOpen(false)}
        />
      </Modal>
    </ScrollView>
  );
}

const makeStyles = (colors) =>
  StyleSheet.create({
    scroll: { flex: 1 },
    content: {
      paddingHorizontal: 20,
      paddingTop: 6,
      paddingBottom: 28
    },
    heroCard: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 18,
      padding: 16,
      marginBottom: 12
    },
    heroLabel: {
      fontSize: 10,
      fontWeight: '700',
      color: colors.textMuted,
      letterSpacing: 0.9,
      marginBottom: 10
    },
    metricsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surfaceElevated,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      paddingVertical: 12,
      marginBottom: 12
    },
    metricBox: { flex: 1, alignItems: 'center' },
    metricVal: {
      fontSize: 19,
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
      height: 28,
      backgroundColor: colors.border
    },
    actionRow: {
      flexDirection: 'row',
      gap: 8
    },
    primaryBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: colors.solidBtnBg,
      borderRadius: 10,
      paddingVertical: 10
    },
    primaryBtnText: {
      fontSize: 12.5,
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
      paddingVertical: 10
    },
    outlineBtnText: {
      fontSize: 12.5,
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
      width: 46,
      height: 46,
      borderRadius: 23,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 10
    },
    emptyTitle: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.textPrimary,
      marginBottom: 6
    },
    emptySub: {
      fontSize: 12.5,
      color: colors.textMuted,
      textAlign: 'center',
      lineHeight: 18
    },
    card: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 15,
      padding: 14
    },
    cardTopRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 8
    },
    badgeGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flexWrap: 'wrap'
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
      paddingVertical: 2.5
    },
    badgeSettled: {
      backgroundColor: colors.successTint,
      borderColor: colors.success
    },
    badgeText: {
      fontSize: 9.5,
      fontWeight: '700',
      color: colors.textSecondary,
      letterSpacing: 0.5
    },
    pctText: {
      fontSize: 12,
      fontWeight: '800',
      color: colors.textSecondary,
      fontVariant: ['tabular-nums']
    },
    titleRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: 10,
      marginBottom: 8
    },
    personTitle: {
      fontSize: 16,
      fontWeight: '800',
      color: colors.textPrimary
    },
    reasonText: {
      fontSize: 12,
      color: colors.textMuted,
      marginTop: 2
    },
    remainingAmt: {
      fontSize: 18,
      fontWeight: '800',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums']
    },
    remainingSub: {
      fontSize: 10.5,
      color: colors.textMuted,
      fontWeight: '600'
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
    paidSummary: {
      fontSize: 11.5,
      color: colors.textSecondary,
      marginBottom: 10,
      fontVariant: ['tabular-nums']
    },
    cardActions: {
      flexDirection: 'row',
      alignItems: 'center',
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
      paddingHorizontal: 11,
      paddingVertical: 6.5
    },
    cardPrimaryBtnText: {
      fontSize: 11.5,
      fontWeight: '700',
      color: colors.solidBtnText
    },
    cardOutlineBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 8,
      paddingHorizontal: 10,
      paddingVertical: 6.5
    },
    cardOutlineBtnText: {
      fontSize: 11.5,
      fontWeight: '700',
      color: colors.textPrimary
    },
    iconBtn: {
      marginLeft: 'auto',
      padding: 6
    },
    backdrop: {
      flex: 1,
      backgroundColor: colors.backdrop,
      justifyContent: 'flex-end'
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
      paddingVertical: 8,
      alignItems: 'center',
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
    label: {
      fontSize: 10.5,
      fontWeight: '700',
      color: colors.textMuted,
      letterSpacing: 0.8,
      marginBottom: 6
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
    amountWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      paddingHorizontal: 14,
      marginBottom: 14
    },
    peso: {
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
    dateBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 11
    },
    dateBtnText: {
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
      justifyContent: 'center'
    },
    syncToggleCard: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      padding: 12,
      marginBottom: 14
    },
    syncToggleTitle: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.textPrimary
    },
    syncToggleSub: {
      fontSize: 11.5,
      color: colors.textMuted,
      marginTop: 2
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
      alignItems: 'center'
    },
    saveBtnText: {
      fontSize: 14,
      fontWeight: '800',
      color: colors.solidBtnText
    },
    editPayBtnRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10
    },
    cancelEditBtn: {
      paddingHorizontal: 16,
      paddingVertical: 13,
      borderRadius: 12,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border
    },
    cancelEditBtnText: {
      fontSize: 13.5,
      fontWeight: '700',
      color: colors.textSecondary
    },
    emptyHistoryBox: {
      alignItems: 'center',
      paddingVertical: 24,
      gap: 8
    },
    emptyHistoryText: {
      fontSize: 13,
      color: colors.textMuted
    },
    historyListCard: {
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 14,
      overflow: 'hidden'
    },
    historyRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 12,
      paddingVertical: 11,
      gap: 8
    },
    historyRowBorder: {
      borderTopWidth: 1,
      borderTopColor: colors.border
    },
    historyIconBox: {
      width: 28,
      height: 28,
      borderRadius: 8,
      backgroundColor: colors.successTint,
      alignItems: 'center',
      justifyContent: 'center'
    },
    historyNote: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.textPrimary
    },
    historyDate: {
      fontSize: 11,
      color: colors.textMuted,
      marginTop: 2
    },
    historyAmt: {
      fontSize: 13.5,
      fontWeight: '800',
      color: colors.success,
      fontVariant: ['tabular-nums'],
      marginRight: 2
    },
    historyActionBtn: {
      padding: 6
    }
  });
