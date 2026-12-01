// ============================================================================
// src/components/TransferMoneyModal.js
// 1-Tap Transfer Between Cash on Hand (Expenses), Alkansya & Savings Goals
// ============================================================================

import React, { useState, useEffect, useMemo } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  KeyboardAvoidingView,
  Platform
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/colors';
import { formatPeso, hapticTap, hapticNotify } from '../utils/helpers';
import { ALKANSYA_GOAL_ID, computeSavingsGoalStats } from '../utils/savingsSync';

const TRANSFER_PRESETS = [50, 100, 200, 500, 1000];

export default function TransferMoneyModal({
  visible,
  initialFrom = 'CASH',
  initialTo = ALKANSYA_GOAL_ID,
  cashBalance = 0,
  alkansyaBalance = 0,
  goals = [],
  savingsEntries = [],
  onTransfer,
  onClose
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [fromId, setFromId] = useState(initialFrom);
  const [toId, setToId] = useState(initialTo);
  const [amountText, setAmountText] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const accounts = useMemo(() => {
    const list = [
      {
        id: 'CASH',
        label: 'Cash on Hand',
        sub: 'Expenses balance',
        icon: 'credit-card',
        balance: cashBalance
      },
      {
        id: ALKANSYA_GOAL_ID,
        label: 'Alkansya',
        sub: 'General savings',
        icon: 'archive',
        balance: alkansyaBalance
      }
    ];
    for (const g of goals) {
      const st = computeSavingsGoalStats(g, savingsEntries);
      list.push({
        id: g.id,
        label: g.title,
        sub: g.mode === 'TOGETHER' ? 'Save Together goal' : 'Solo goal',
        icon: g.mode === 'TOGETHER' ? 'users' : 'target',
        balance: st.savedAmount,
        goal: g
      });
    }
    return list;
  }, [cashBalance, alkansyaBalance, goals, savingsEntries]);

  useEffect(() => {
    if (!visible) return;
    setFromId(initialFrom || 'CASH');
    setToId(
      initialTo && initialTo !== initialFrom
        ? initialTo
        : initialFrom === 'CASH'
        ? ALKANSYA_GOAL_ID
        : 'CASH'
    );
    setAmountText('');
    setNote('');
    setError('');
  }, [visible, initialFrom, initialTo]);

  const fromAcc = accounts.find((a) => a.id === fromId) || accounts[0];
  const toAcc = accounts.find((a) => a.id === toId) || accounts[1];

  function handleSelectFrom(id) {
    hapticTap('light');
    setFromId(id);
    if (id === toId) {
      const fallback = accounts.find((a) => a.id !== id);
      if (fallback) setToId(fallback.id);
    }
    setError('');
  }

  function handleSelectTo(id) {
    hapticTap('light');
    setToId(id);
    if (id === fromId) {
      const fallback = accounts.find((a) => a.id !== id);
      if (fallback) setFromId(fallback.id);
    }
    setError('');
  }

  function handleSwap() {
    hapticTap('light');
    const prevFrom = fromId;
    setFromId(toId);
    setToId(prevFrom);
    setError('');
  }

  function handleAmountChange(raw) {
    const cleaned = raw.replace(/[^0-9.]/g, '');
    const parts = cleaned.split('.');
    setAmountText(parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : cleaned);
    setError('');
  }

  const amountNum = parseFloat(amountText) || 0;

  async function handleConfirm() {
    if (!amountText || Number.isNaN(amountNum) || amountNum <= 0) {
      hapticNotify('error');
      setError('Enter an amount greater than ₱0.');
      return;
    }
    if (fromId === toId) {
      hapticNotify('error');
      setError('Pick two different accounts to transfer between.');
      return;
    }

    hapticNotify('success');
    await onTransfer?.({
      fromId,
      toId,
      fromLabel: fromAcc?.label || 'Source',
      toLabel: toAcc?.label || 'Destination',
      amount: Math.round(amountNum * 100) / 100,
      note: note.trim()
    });
    onClose && onClose();
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={[styles.sheet, { paddingBottom: Math.max(18, insets.bottom + 8) }]}>
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>1-Tap Transfer</Text>
              <Text style={styles.sub}>Move money between Cash, Alkansya & Goals</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} hitSlop={10}>
              <Feather name="x" size={16} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {/* FROM Selector */}
            <Text style={styles.label}>FROM</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.acctScroll}
            >
              {accounts.map((acc) => {
                const active = acc.id === fromId;
                return (
                  <TouchableOpacity
                    key={`from_${acc.id}`}
                    style={[styles.acctChip, active && styles.acctChipActive]}
                    onPress={() => handleSelectFrom(acc.id)}
                    activeOpacity={0.75}
                  >
                    <Feather
                      name={acc.icon}
                      size={12}
                      color={active ? colors.solidBtnText : colors.textSecondary}
                    />
                    <View>
                      <Text
                        style={[styles.acctChipTitle, active && styles.acctChipTitleActive]}
                        numberOfLines={1}
                      >
                        {acc.label}
                      </Text>
                      <Text style={[styles.acctChipBal, active && styles.acctChipBalActive]}>
                        {formatPeso(acc.balance)}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {/* Swap Row */}
            <View style={styles.swapRow}>
              <View style={styles.swapLine} />
              <TouchableOpacity style={styles.swapBtn} onPress={handleSwap} activeOpacity={0.75}>
                <Feather name="repeat" size={13} color={colors.textPrimary} />
                <Text style={styles.swapBtnText}>Swap</Text>
              </TouchableOpacity>
              <View style={styles.swapLine} />
            </View>

            {/* TO Selector */}
            <Text style={styles.label}>TO</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.acctScroll}
            >
              {accounts.map((acc) => {
                const active = acc.id === toId;
                return (
                  <TouchableOpacity
                    key={`to_${acc.id}`}
                    style={[styles.acctChip, active && styles.acctChipActive]}
                    onPress={() => handleSelectTo(acc.id)}
                    activeOpacity={0.75}
                  >
                    <Feather
                      name={acc.icon}
                      size={12}
                      color={active ? colors.solidBtnText : colors.textSecondary}
                    />
                    <View>
                      <Text
                        style={[styles.acctChipTitle, active && styles.acctChipTitleActive]}
                        numberOfLines={1}
                      >
                        {acc.label}
                      </Text>
                      <Text style={[styles.acctChipBal, active && styles.acctChipBalActive]}>
                        {formatPeso(acc.balance)}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {/* Amount Input */}
            <Text style={styles.label}>AMOUNT (PESOS)</Text>
            <View style={styles.amountWrap}>
              <Text style={styles.peso}>₱</Text>
              <TextInput
                style={styles.amountInput}
                placeholder="0"
                placeholderTextColor={colors.textMuted}
                keyboardType="decimal-pad"
                value={amountText}
                onChangeText={handleAmountChange}
                autoFocus
              />
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ marginBottom: 14 }}
            >
              {TRANSFER_PRESETS.map((val) => (
                <TouchableOpacity
                  key={val}
                  style={styles.presetChip}
                  onPress={() => {
                    hapticTap('light');
                    setAmountText(String(val));
                    setError('');
                  }}
                >
                  <Text style={styles.presetText}>{formatPeso(val)}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <Text style={styles.label}>NOTE (OPTIONAL)</Text>
            <TextInput
              style={styles.input}
              placeholder={`e.g. Weekly ipon to ${toAcc?.label || 'savings'}`}
              placeholderTextColor={colors.textMuted}
              value={note}
              onChangeText={setNote}
            />

            {/* Live Before/After Preview */}
            {amountNum > 0 && fromAcc && toAcc && (
              <View style={styles.previewCard}>
                <View style={styles.previewRow}>
                  <Text style={styles.previewLbl} numberOfLines={1}>
                    {fromAcc.label} (after)
                  </Text>
                  <Text
                    style={[
                      styles.previewVal,
                      fromAcc.balance - amountNum < 0 && { color: colors.danger }
                    ]}
                  >
                    {formatPeso(fromAcc.balance - amountNum)}
                  </Text>
                </View>
                <View style={styles.previewDivider} />
                <View style={styles.previewRow}>
                  <Text style={styles.previewLbl} numberOfLines={1}>
                    {toAcc.label} (after)
                  </Text>
                  <Text style={[styles.previewVal, { color: colors.success }]}>
                    {formatPeso(toAcc.balance + amountNum)}
                  </Text>
                </View>
              </View>
            )}

            {error ? <Text style={styles.errorText}>{error}</Text> : null}

            <TouchableOpacity
              style={styles.confirmBtn}
              onPress={handleConfirm}
              activeOpacity={0.85}
            >
              <Text style={styles.confirmBtnText}>
                {amountNum > 0
                  ? `Move ${formatPeso(amountNum)} → ${toAcc?.label || ''}`
                  : 'Confirm Transfer'}
              </Text>
            </TouchableOpacity>
            <View style={{ height: 22 }} />
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const makeStyles = (colors) =>
  StyleSheet.create({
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
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 14
    },
    title: {
      fontSize: 17,
      fontWeight: '700',
      color: colors.textPrimary
    },
    sub: {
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
    acctScroll: {
      gap: 8,
      marginBottom: 10
    },
    acctChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 10,
      paddingHorizontal: 11,
      paddingVertical: 8,
      maxWidth: 175
    },
    acctChipActive: {
      backgroundColor: colors.solidBtnBg,
      borderColor: colors.solidBtnBg
    },
    acctChipTitle: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textPrimary
    },
    acctChipTitleActive: {
      color: colors.solidBtnText
    },
    acctChipBal: {
      fontSize: 10.5,
      fontWeight: '600',
      color: colors.textMuted,
      fontVariant: ['tabular-nums']
    },
    acctChipBalActive: {
      color: colors.solidBtnText,
      opacity: 0.78
    },
    swapRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginVertical: 4
    },
    swapLine: {
      flex: 1,
      height: 1,
      backgroundColor: colors.border
    },
    swapBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.borderHover,
      borderRadius: 14,
      paddingHorizontal: 10,
      paddingVertical: 4
    },
    swapBtnText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.textPrimary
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
    presetChip: {
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 8,
      paddingHorizontal: 11,
      paddingVertical: 6,
      marginRight: 6
    },
    presetText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums']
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
    previewCard: {
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 10,
      marginBottom: 12
    },
    previewRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 2
    },
    previewDivider: {
      height: 1,
      backgroundColor: colors.border,
      marginVertical: 6
    },
    previewLbl: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
      flex: 1,
      marginRight: 8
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
    confirmBtn: {
      backgroundColor: colors.solidBtnBg,
      borderRadius: 12,
      paddingVertical: 13,
      alignItems: 'center'
    },
    confirmBtnText: {
      fontSize: 14,
      fontWeight: '800',
      color: colors.solidBtnText
    }
  });
