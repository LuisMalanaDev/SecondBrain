// ============================================================================
// src/components/PartnerSection.js
// Optional Consent-Based Partner Finance Helper (Host & Helper Views)
// Lets a paired partner add Cash/Expenses, Budget Limits, Alkansya & Goals
// while keeping Notes, Passwords, Photos, Voice Memos & Tasks 100% private.
// ============================================================================

import React, { useState, useEffect, useMemo } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Switch,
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
  formatPeso,
  formatDate,
  toLocalDateKey,
  dateKeyToIso,
  hapticTap,
  hapticNotify
} from '../utils/helpers';
import {
  extractPairCode,
  containsPairCode,
  buildPairInviteMessage,
  describePartnerAction
} from '../utils/supabasePartner';
import PulseDot from './PulseDot';
import PaginationBar from './PaginationBar';

const EXPENSE_CATEGORIES = ['Transpo', 'Food', 'Bills', 'Load', 'Shopping', 'Other'];
const GOAL_CATEGORIES = ['Wishlist', 'Travel', 'Date Fund', 'Tech', 'Emergency', 'Gift', 'Other'];
const QUICK_AMOUNTS = [50, 100, 200, 500, 1000];
const ACTIONS_PAGE_SIZE = 6;

export default function PartnerSection({
  pairState = null, // null | { role: 'HOST'|'HELPER', pairCode, myName, hostName, helperName, permissions }
  remotePairing = null, // latest partner_pairings row from Supabase
  recentActions = [], // latest partner_actions rows
  syncStatus = 'idle',
  incomingPairCode = null,
  onIncomingPairHandled,
  onCreateHostPairing,
  onUpdateHostPermissions,
  onRevokeHostPairing,
  onJoinAsHelper,
  onDisconnectHelper,
  onSendRemoteAction,
  onRefreshPartner,
  onShowToast
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  // Setup state (when unpaired)
  const [setupTab, setSetupTab] = useState('HELPER'); // 'HELPER' | 'HOST'
  const [hostNameInput, setHostNameInput] = useState('');
  const [allowExp, setAllowExp] = useState(true);
  const [allowBud, setAllowBud] = useState(true);
  const [allowSav, setAllowSav] = useState(true);

  const [helperNameInput, setHelperNameInput] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [setupError, setSetupError] = useState('');

  // Pagination for activity log
  const [actionsPage, setActionsPage] = useState(1);

  // Remote Action Modal (for Helper)
  // mode: null | 'EXPENSE' | 'BUDGET' | 'ALKANSYA' | 'NEW_GOAL' | 'GOAL_TX'
  const [actionModal, setActionModal] = useState(null);
  const [expKind, setExpKind] = useState('EXPENSE');
  const [amountInput, setAmountInput] = useState('');
  const [titleInput, setTitleInput] = useState('');
  const [catInput, setCatInput] = useState('Food');
  const [dailyBudInput, setDailyBudInput] = useState('');
  const [monthlyBudInput, setMonthlyBudInput] = useState('');
  const [targetGoal, setTargetGoal] = useState(null);
  const [sendingAction, setSendingAction] = useState(false);
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    if (!incomingPairCode) return;
    setSetupTab('HELPER');
    setJoinCodeInput(incomingPairCode);
    setSetupError('');
    onIncomingPairHandled && onIncomingPairHandled();
  }, [incomingPairCode]);

  useEffect(() => {
    if (pairState) return;
    Clipboard.getStringAsync()
      .then((clip) => {
        if (clip && containsPairCode(clip)) {
          const c = extractPairCode(clip);
          if (c && !joinCodeInput) setJoinCodeInput(c);
        }
      })
      .catch(() => {});
  }, [pairState]);

  const actionsTotalPages = Math.max(1, Math.ceil(recentActions.length / ACTIONS_PAGE_SIZE));
  const safeActionsPage = Math.min(actionsPage, actionsTotalPages);
  useEffect(() => {
    if (actionsPage > actionsTotalPages) setActionsPage(actionsTotalPages);
  }, [actionsPage, actionsTotalPages]);

  const paginatedActions = useMemo(() => {
    const start = (safeActionsPage - 1) * ACTIONS_PAGE_SIZE;
    return recentActions.slice(start, start + ACTIONS_PAGE_SIZE);
  }, [recentActions, safeActionsPage]);

  function cleanMoney(raw) {
    const cleaned = raw.replace(/[^0-9.]/g, '');
    const parts = cleaned.split('.');
    return parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : cleaned;
  }

  async function handleStartHost() {
    setBusy(true);
    setSetupError('');
    const res = await onCreateHostPairing?.({
      hostName: hostNameInput.trim() || 'Partner',
      allowExpenses: allowExp,
      allowBudget: allowBud,
      allowSavings: allowSav
    });
    setBusy(false);
    if (!res?.ok) {
      hapticNotify('error');
      setSetupError(res?.error || 'Could not create Pair Code. Check internet & Supabase SQL.');
    }
  }

  async function handleConnectHelper() {
    const code = extractPairCode(joinCodeInput);
    if (!code) {
      hapticNotify('error');
      setSetupError('Enter a valid Pair Code (e.g. PAIR-K7M4P2).');
      return;
    }
    setBusy(true);
    setSetupError('');
    const res = await onJoinAsHelper?.({
      pairCode: code,
      helperName: helperNameInput.trim() || 'Partner'
    });
    setBusy(false);
    if (!res?.ok) {
      hapticNotify('error');
      setSetupError(res?.error || 'Could not connect with that Pair Code.');
    }
  }

  async function handleCopyPairCode(code) {
    hapticTap('light');
    try {
      await Clipboard.setStringAsync(code);
      hapticNotify('success');
      onShowToast && onShowToast(`Copied Pair Code: ${code}`);
    } catch (e) {}
  }

  async function handleSharePairInvite(hostName, code) {
    hapticTap('medium');
    try {
      await Share.share({
        title: 'SecondBrain Partner Pair',
        message: buildPairInviteMessage(hostName, code)
      });
    } catch (e) {}
  }

  function confirmRevokeHost() {
    hapticTap('heavy');
    Alert.alert(
      'Revoke Partner Access',
      'Disconnect your partner immediately? They will no longer be able to view your balances or add entries.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Revoke & Unpair',
          style: 'destructive',
          onPress: () => onRevokeHostPairing?.()
        }
      ]
    );
  }

  function confirmDisconnectHelper() {
    hapticTap('medium');
    Alert.alert(
      'Disconnect Partner Helper',
      'Unpair from your partner’s finance desk on this phone?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Disconnect',
          style: 'destructive',
          onPress: () => onDisconnectHelper?.()
        }
      ]
    );
  }

  function openRemoteModal(mode, opts = {}) {
    hapticTap('light');
    setActionError('');
    setAmountInput('');
    setTitleInput('');
    if (mode === 'EXPENSE') {
      setExpKind(opts.kind || 'EXPENSE');
      setCatInput('Food');
    } else if (mode === 'BUDGET') {
      const snap = remotePairing?.snapshot || {};
      setDailyBudInput(snap.dailyBudgetLimit > 0 ? String(snap.dailyBudgetLimit) : '');
      setMonthlyBudInput(snap.monthlyBudgetLimit > 0 ? String(snap.monthlyBudgetLimit) : '');
    } else if (mode === 'ALKANSYA') {
      setExpKind(opts.kind || 'DEPOSIT');
    } else if (mode === 'NEW_GOAL') {
      setCatInput('Wishlist');
    } else if (mode === 'GOAL_TX') {
      setTargetGoal(opts.goal || null);
      setExpKind('DEPOSIT');
    }
    setActionModal(mode);
  }

  async function handleSubmitRemoteAction() {
    let actionType = null;
    let payload = {};

    if (actionModal === 'EXPENSE') {
      const amt = parseFloat(amountInput);
      if (!amountInput || Number.isNaN(amt) || amt <= 0) {
        setActionError('Enter an amount greater than ₱0.');
        return;
      }
      actionType = 'ADD_EXPENSE';
      payload = {
        kind: expKind === 'CASH_IN' ? 'CASH_IN' : 'EXPENSE',
        amount: Math.round(amt * 100) / 100,
        title:
          titleInput.trim() ||
          (expKind === 'CASH_IN' ? 'Cash added by partner' : catInput || 'Expense'),
        category: expKind === 'CASH_IN' ? 'Cash' : catInput,
        createdAt: dateKeyToIso(toLocalDateKey(new Date()))
      };
    } else if (actionModal === 'BUDGET') {
      actionType = 'SET_BUDGET';
      payload = {
        dailyBudgetLimit: Math.max(0, Math.round((parseFloat(dailyBudInput) || 0) * 100) / 100),
        monthlyBudgetLimit: Math.max(0, Math.round((parseFloat(monthlyBudInput) || 0) * 100) / 100)
      };
    } else if (actionModal === 'ALKANSYA') {
      const amt = parseFloat(amountInput);
      if (!amountInput || Number.isNaN(amt) || amt <= 0) {
        setActionError('Enter an amount greater than ₱0.');
        return;
      }
      actionType = 'ALKANSYA_TX';
      payload = {
        kind: expKind === 'WITHDRAW' ? 'WITHDRAW' : 'DEPOSIT',
        amount: Math.round(amt * 100) / 100,
        note: titleInput.trim() || 'Added by partner'
      };
    } else if (actionModal === 'NEW_GOAL') {
      const amt = parseFloat(amountInput);
      if (!titleInput.trim()) {
        setActionError('Enter a goal name.');
        return;
      }
      if (!amountInput || Number.isNaN(amt) || amt <= 0) {
        setActionError('Enter a target amount greater than ₱0.');
        return;
      }
      actionType = 'ADD_GOAL';
      payload = {
        title: titleInput.trim(),
        targetAmount: Math.round(amt * 100) / 100,
        category: catInput || 'Wishlist'
      };
    } else if (actionModal === 'GOAL_TX') {
      const amt = parseFloat(amountInput);
      if (!targetGoal?.id) return;
      if (!amountInput || Number.isNaN(amt) || amt <= 0) {
        setActionError('Enter an amount greater than ₱0.');
        return;
      }
      actionType = 'GOAL_TX';
      payload = {
        goalId: targetGoal.id,
        goalTitle: targetGoal.title,
        kind: expKind === 'WITHDRAW' ? 'WITHDRAW' : 'DEPOSIT',
        amount: Math.round(amt * 100) / 100,
        note: titleInput.trim() || 'Added by partner'
      };
    }

    setSendingAction(true);
    setActionError('');
    const res = await onSendRemoteAction?.(actionType, payload);
    setSendingAction(false);
    if (!res?.ok) {
      hapticNotify('error');
      setActionError(res?.error || 'Could not send action.');
      return;
    }
    hapticNotify('success');
    setActionModal(null);
  }

  // ==================== 1. UNPAIRED SETUP VIEW ====================
  if (!pairState) {
    return (
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.heroCard}>
          <View style={styles.privacyPill}>
            <Feather name="shield" size={11} color={colors.success} />
            <Text style={styles.privacyPillText}>OPTIONAL • FINANCE HELPER ONLY</Text>
          </View>
          <Text style={styles.heroTitle}>Partner Finance Helper</Text>
          <Text style={styles.heroBody}>
            Pair optionally so one partner can help log Expenses, Cash, Budget Limits, Alkansya &
            Savings for the other. Private Notes, Passwords, Photos, Voice Memos & Tasks stay 100%
            locked and invisible on each phone.
          </Text>

          <View style={styles.segment}>
            <TouchableOpacity
              style={[styles.segBtn, setupTab === 'HELPER' && styles.segBtnActive]}
              onPress={() => {
                hapticTap('light');
                setSetupTab('HELPER');
                setSetupError('');
              }}
            >
              <Text style={[styles.segText, setupTab === 'HELPER' && styles.segTextActive]}>
                Help My Partner
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.segBtn, setupTab === 'HOST' && styles.segBtnActive]}
              onPress={() => {
                hapticTap('light');
                setSetupTab('HOST');
                setSetupError('');
              }}
            >
              <Text style={[styles.segText, setupTab === 'HOST' && styles.segTextActive]}>
                Let Partner Help Me
              </Text>
            </TouchableOpacity>
          </View>

          {setupTab === 'HELPER' ? (
            <View>
              <Text style={styles.label}>YOUR NAME</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Luis"
                placeholderTextColor={colors.textMuted}
                value={helperNameInput}
                onChangeText={setHelperNameInput}
              />

              <View style={styles.rowBetween}>
                <Text style={styles.label}>PARTNER'S PAIR CODE</Text>
                <TouchableOpacity
                  onPress={async () => {
                    hapticTap('light');
                    const clip = await Clipboard.getStringAsync().catch(() => '');
                    const extracted = extractPairCode(clip) || clip;
                    if (extracted) setJoinCodeInput(extracted);
                  }}
                >
                  <Text style={styles.pasteLink}>Paste</Text>
                </TouchableOpacity>
              </View>
              <TextInput
                style={[styles.input, { fontWeight: '700', letterSpacing: 1 }]}
                placeholder="PAIR-K7M4P2"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="characters"
                autoCorrect={false}
                value={joinCodeInput}
                onChangeText={(t) => {
                  setJoinCodeInput(t);
                  setSetupError('');
                }}
              />

              {setupError ? <Text style={styles.errorText}>{setupError}</Text> : null}

              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={handleConnectHelper}
                disabled={busy}
                activeOpacity={0.85}
              >
                {busy ? (
                  <ActivityIndicator size="small" color={colors.solidBtnText} />
                ) : (
                  <>
                    <Feather name="link-2" size={14} color={colors.solidBtnText} />
                    <Text style={styles.primaryBtnText}>Connect as Partner Helper</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          ) : (
            <View>
              <Text style={styles.label}>YOUR NAME</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Babe / GF's Name"
                placeholderTextColor={colors.textMuted}
                value={hostNameInput}
                onChangeText={setHostNameInput}
              />

              <Text style={styles.label}>WHAT CAN YOUR PARTNER HELP WITH?</Text>
              <View style={styles.permCard}>
                <View style={styles.permRow}>
                  <Text style={styles.permLbl}>Add Cash & Expenses</Text>
                  <Switch
                    value={allowExp}
                    onValueChange={setAllowExp}
                    trackColor={{ false: colors.switchTrackFalse, true: colors.switchTrackTrue }}
                    thumbColor={allowExp ? colors.switchThumbTrue : colors.switchThumbFalse}
                  />
                </View>
                <View style={[styles.permRow, styles.permBorder]}>
                  <Text style={styles.permLbl}>Set Daily / Monthly Budget Limits</Text>
                  <Switch
                    value={allowBud}
                    onValueChange={setAllowBud}
                    trackColor={{ false: colors.switchTrackFalse, true: colors.switchTrackTrue }}
                    thumbColor={allowBud ? colors.switchThumbTrue : colors.switchThumbFalse}
                  />
                </View>
                <View style={[styles.permRow, styles.permBorder]}>
                  <Text style={styles.permLbl}>Add Alkansya & Savings Goals</Text>
                  <Switch
                    value={allowSav}
                    onValueChange={setAllowSav}
                    trackColor={{ false: colors.switchTrackFalse, true: colors.switchTrackTrue }}
                    thumbColor={allowSav ? colors.switchThumbTrue : colors.switchThumbFalse}
                  />
                </View>
              </View>

              {setupError ? <Text style={styles.errorText}>{setupError}</Text> : null}

              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={handleStartHost}
                disabled={busy}
                activeOpacity={0.85}
              >
                {busy ? (
                  <ActivityIndicator size="small" color={colors.solidBtnText} />
                ) : (
                  <>
                    <Feather name="key" size={14} color={colors.solidBtnText} />
                    <Text style={styles.primaryBtnText}>Generate Pair Code</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          )}
        </View>
      </ScrollView>
    );
  }

  // ==================== 2. HOST VIEW (GF's PHONE) ====================
  if (pairState.role === 'HOST') {
    const perms = {
      allowExpenses: remotePairing ? Boolean(remotePairing.allow_expenses) : pairState.allowExpenses !== false,
      allowBudget: remotePairing ? Boolean(remotePairing.allow_budget) : pairState.allowBudget !== false,
      allowSavings: remotePairing ? Boolean(remotePairing.allow_savings) : pairState.allowSavings !== false
    };
    const helperConnectedName = remotePairing?.helper_name || pairState.helperName || '';

    return (
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.heroCard}>
          <View style={styles.rowBetween}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <PulseDot
                color={syncStatus === 'live' ? colors.success : colors.warning}
                size={6}
                active={syncStatus === 'live'}
              />
              <Text style={styles.heroLabel}>PARTNER HELPER ACTIVE (HOST)</Text>
            </View>
            <TouchableOpacity onPress={onRefreshPartner} hitSlop={8}>
              <Feather name="refresh-cw" size={14} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={styles.codeBox}
            onPress={() => handleCopyPairCode(pairState.pairCode)}
            activeOpacity={0.75}
          >
            <Text style={styles.codeBoxLbl}>YOUR PAIR CODE (TAP TO COPY)</Text>
            <Text style={styles.codeBoxVal}>{pairState.pairCode}</Text>
          </TouchableOpacity>

          <Text style={styles.connectedSub}>
            {helperConnectedName
              ? `Connected helper: ${helperConnectedName} — actions apply automatically to your phone.`
              : 'Waiting for your partner to enter this Pair Code on their phone.'}
          </Text>

          <View style={styles.btnRow}>
            <TouchableOpacity
              style={[styles.primaryBtn, { flex: 1 }]}
              onPress={() => handleSharePairInvite(pairState.hostName || 'Me', pairState.pairCode)}
            >
              <Feather name="share-2" size={14} color={colors.solidBtnText} />
              <Text style={styles.primaryBtnText}>Share Pair Code</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.dangerOutlineBtn]}
              onPress={confirmRevokeHost}
            >
              <Feather name="x-circle" size={14} color={colors.danger} />
              <Text style={[styles.outlineBtnText, { color: colors.danger }]}>Revoke</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>LIVE PERMISSIONS (TOGGLE ANYTIME)</Text>
          <View style={styles.permRow}>
            <Text style={styles.permLbl}>Add Cash & Expenses</Text>
            <Switch
              value={perms.allowExpenses}
              onValueChange={(v) =>
                onUpdateHostPermissions?.({ ...perms, allowExpenses: v })
              }
              trackColor={{ false: colors.switchTrackFalse, true: colors.switchTrackTrue }}
              thumbColor={perms.allowExpenses ? colors.switchThumbTrue : colors.switchThumbFalse}
            />
          </View>
          <View style={[styles.permRow, styles.permBorder]}>
            <Text style={styles.permLbl}>Set Budget Limits</Text>
            <Switch
              value={perms.allowBudget}
              onValueChange={(v) =>
                onUpdateHostPermissions?.({ ...perms, allowBudget: v })
              }
              trackColor={{ false: colors.switchTrackFalse, true: colors.switchTrackTrue }}
              thumbColor={perms.allowBudget ? colors.switchThumbTrue : colors.switchThumbFalse}
            />
          </View>
          <View style={[styles.permRow, styles.permBorder]}>
            <Text style={styles.permLbl}>Add Alkansya & Savings Goals</Text>
            <Switch
              value={perms.allowSavings}
              onValueChange={(v) =>
                onUpdateHostPermissions?.({ ...perms, allowSavings: v })
              }
              trackColor={{ false: colors.switchTrackFalse, true: colors.switchTrackTrue }}
              thumbColor={perms.allowSavings ? colors.switchThumbTrue : colors.switchThumbFalse}
            />
          </View>
          <Text style={styles.privacyFootnote}>
            Notes, Passwords, Private Photos, Voice Memos, Tasks & Links are NEVER shared.
          </Text>
        </View>

        <Text style={styles.label}>RECENT PARTNER UPDATES ({recentActions.length})</Text>
        {recentActions.length === 0 ? (
          <View style={styles.emptySmallBox}>
            <Text style={styles.emptySmallText}>
              No remote updates yet. When your partner logs an expense or savings for you, it will
              appear here and save automatically!
            </Text>
          </View>
        ) : (
          <View style={{ gap: 8 }}>
            {paginatedActions.map((act) => (
              <View key={act.id} style={styles.actRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.actDesc}>{describePartnerAction(act)}</Text>
                  <Text style={styles.actMeta}>{formatDate(act.created_at)}</Text>
                </View>
                <View
                  style={[
                    styles.statusPill,
                    act.status === 'APPLIED' && { borderColor: colors.success }
                  ]}
                >
                  <Text
                    style={[
                      styles.statusPillText,
                      act.status === 'APPLIED' && { color: colors.success }
                    ]}
                  >
                    {act.status === 'APPLIED' ? 'Applied ✓' : 'Pending'}
                  </Text>
                </View>
              </View>
            ))}
            <PaginationBar
              currentPage={safeActionsPage}
              totalItems={recentActions.length}
              pageSize={ACTIONS_PAGE_SIZE}
              itemLabel="updates"
              compact={true}
              onPageChange={setActionsPage}
            />
          </View>
        )}
      </ScrollView>
    );
  }

  // ==================== 3. HELPER VIEW (YOUR PHONE) ====================
  const snap = remotePairing?.snapshot || {};
  const hostName = remotePairing?.host_name || pairState.hostName || 'Partner';
  const canExpenses = remotePairing ? Boolean(remotePairing.allow_expenses) : true;
  const canBudget = remotePairing ? Boolean(remotePairing.allow_budget) : true;
  const canSavings = remotePairing ? Boolean(remotePairing.allow_savings) : true;
  const goals = Array.isArray(snap.goals) ? snap.goals : [];
  const recentExp = Array.isArray(snap.recentExpenses) ? snap.recentExpenses : [];

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Helper Live Status Header */}
        <View style={styles.heroCard}>
          <View style={styles.rowBetween}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
              <PulseDot
                color={syncStatus === 'live' ? colors.success : colors.warning}
                size={6}
                active={syncStatus === 'live'}
              />
              <Text style={styles.heroLabel}>
                HELPING {hostName.toUpperCase()} · {pairState.pairCode}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <TouchableOpacity onPress={onRefreshPartner} hitSlop={8}>
                <Feather name="refresh-cw" size={14} color={colors.textSecondary} />
              </TouchableOpacity>
              <TouchableOpacity onPress={confirmDisconnectHelper} hitSlop={8}>
                <Feather name="log-out" size={14} color={colors.danger} />
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.metricsRow}>
            <View style={styles.metricBox}>
              <Text style={styles.metricVal}>{formatPeso(snap.cashBalance || 0)}</Text>
              <Text style={styles.metricLbl}>HER CASH</Text>
            </View>
            <View style={styles.metricDivider} />
            <View style={styles.metricBox}>
              <Text style={styles.metricVal}>{formatPeso(snap.alkansyaBalance || 0)}</Text>
              <Text style={styles.metricLbl}>ALKANSYA</Text>
            </View>
            <View style={styles.metricDivider} />
            <View style={styles.metricBox}>
              <Text style={styles.metricVal}>{formatPeso(snap.goalsSaved || 0)}</Text>
              <Text style={styles.metricLbl}>GOALS</Text>
            </View>
          </View>

          {(snap.dailyBudgetLimit > 0 || snap.monthlyBudgetLimit > 0) && (
            <View style={styles.miniBudBox}>
              {snap.dailyBudgetLimit > 0 && (
                <Text style={styles.miniBudText}>
                  Today: {formatPeso(snap.todaySpend || 0)} / {formatPeso(snap.dailyBudgetLimit)}
                </Text>
              )}
              {snap.monthlyBudgetLimit > 0 && (
                <Text style={styles.miniBudText}>
                  Month: {formatPeso(snap.monthSpend || 0)} / {formatPeso(snap.monthlyBudgetLimit)}
                </Text>
              )}
            </View>
          )}

          {/* Quick Remote Action Grid */}
          <Text style={[styles.label, { marginTop: 4 }]}>REMOTE ACTIONS FOR {hostName.toUpperCase()}</Text>
          <View style={styles.quickGrid}>
            {canExpenses && (
              <>
                <TouchableOpacity
                  style={styles.quickActionBtn}
                  onPress={() => openRemoteModal('EXPENSE', { kind: 'EXPENSE' })}
                  activeOpacity={0.8}
                >
                  <Feather name="minus-circle" size={14} color={colors.solidBtnText} />
                  <Text style={styles.quickActionPrimaryText}>Log Expense</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.quickActionOutline}
                  onPress={() => openRemoteModal('EXPENSE', { kind: 'CASH_IN' })}
                  activeOpacity={0.75}
                >
                  <Feather name="plus-circle" size={14} color={colors.textPrimary} />
                  <Text style={styles.quickActionOutlineText}>Add Cash</Text>
                </TouchableOpacity>
              </>
            )}

            {canBudget && (
              <TouchableOpacity
                style={styles.quickActionOutline}
                onPress={() => openRemoteModal('BUDGET')}
                activeOpacity={0.75}
              >
                <Feather name="sliders" size={14} color={colors.textPrimary} />
                <Text style={styles.quickActionOutlineText}>Set Budget</Text>
              </TouchableOpacity>
            )}

            {canSavings && (
              <>
                <TouchableOpacity
                  style={styles.quickActionOutline}
                  onPress={() => openRemoteModal('ALKANSYA', { kind: 'DEPOSIT' })}
                  activeOpacity={0.75}
                >
                  <Feather name="archive" size={14} color={colors.textPrimary} />
                  <Text style={styles.quickActionOutlineText}>Alkansya +/-</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.quickActionOutline}
                  onPress={() => openRemoteModal('NEW_GOAL')}
                  activeOpacity={0.75}
                >
                  <Feather name="target" size={14} color={colors.textPrimary} />
                  <Text style={styles.quickActionOutlineText}>+ New Goal</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>

        {/* Her Savings Goals */}
        {canSavings && goals.length > 0 && (
          <View style={styles.card}>
            <Text style={styles.label}>{hostName.toUpperCase()}'S SAVINGS GOALS ({goals.length})</Text>
            <View style={{ gap: 8 }}>
              {goals.map((g) => (
                <View key={g.id} style={styles.goalMiniRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.goalMiniTitle} numberOfLines={1}>
                      {g.title}
                    </Text>
                    <Text style={styles.goalMiniSub}>
                      {formatPeso(g.savedAmount)} / {formatPeso(g.targetAmount)} ({g.progressPct}%)
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.miniSaveBtn}
                    onPress={() => openRemoteModal('GOAL_TX', { goal: g })}
                  >
                    <Feather name="plus" size={11} color={colors.solidBtnText} />
                    <Text style={styles.miniSaveBtnText}>Save</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* Her Recent Expenses */}
        {canExpenses && recentExp.length > 0 && (
          <View style={styles.card}>
            <Text style={styles.label}>{hostName.toUpperCase()}'S RECENT EXPENSES</Text>
            {recentExp.slice(0, 6).map((e, idx) => (
              <View
                key={e.id}
                style={[styles.expMiniRow, idx > 0 && styles.permBorder]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.expMiniTitle} numberOfLines={1}>
                    {e.title}
                  </Text>
                  <Text style={styles.actMeta}>
                    {e.category ? `${e.category} • ` : ''}
                    {formatDate(e.createdAt)}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.expMiniAmt,
                    e.kind === 'CASH_IN' && { color: colors.success }
                  ]}
                >
                  {e.kind === 'CASH_IN' ? '+' : '-'}
                  {formatPeso(e.amount)}
                </Text>
              </View>
            ))}
          </View>
        )}

        {/* Sent Actions Queue (Paginated) */}
        <Text style={styles.label}>SENT UPDATES ({recentActions.length})</Text>
        {recentActions.length === 0 ? (
          <View style={styles.emptySmallBox}>
            <Text style={styles.emptySmallText}>
              Anything you log for {hostName} above will show here and auto-sync to their phone!
            </Text>
          </View>
        ) : (
          <View style={{ gap: 8 }}>
            {paginatedActions.map((act) => (
              <View key={act.id} style={styles.actRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.actDesc}>{describePartnerAction(act)}</Text>
                  <Text style={styles.actMeta}>{formatDate(act.created_at)}</Text>
                </View>
                <View
                  style={[
                    styles.statusPill,
                    act.status === 'APPLIED' && { borderColor: colors.success }
                  ]}
                >
                  <Text
                    style={[
                      styles.statusPillText,
                      act.status === 'APPLIED' && { color: colors.success }
                    ]}
                  >
                    {act.status === 'APPLIED' ? 'Applied ✓' : 'Pending'}
                  </Text>
                </View>
              </View>
            ))}
            <PaginationBar
              currentPage={safeActionsPage}
              totalItems={recentActions.length}
              pageSize={ACTIONS_PAGE_SIZE}
              itemLabel="updates"
              compact={true}
              onPageChange={setActionsPage}
            />
          </View>
        )}
      </ScrollView>

      {/* ==================== REMOTE ACTION MODAL ==================== */}
      <Modal
        visible={Boolean(actionModal)}
        transparent
        animationType="slide"
        onRequestClose={() => setActionModal(null)}
      >
        <KeyboardAvoidingView
          style={styles.backdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={[styles.sheet, { paddingBottom: Math.max(18, insets.bottom + 8) }]}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>
                {actionModal === 'EXPENSE'
                  ? expKind === 'CASH_IN'
                    ? `Add Cash for ${hostName}`
                    : `Log Expense for ${hostName}`
                  : actionModal === 'BUDGET'
                  ? `Set ${hostName}'s Budget Limits`
                  : actionModal === 'ALKANSYA'
                  ? `${hostName}'s Alkansya`
                  : actionModal === 'NEW_GOAL'
                  ? `New Goal for ${hostName}`
                  : `Update "${targetGoal?.title || 'Goal'}"`}
              </Text>
              <TouchableOpacity
                onPress={() => setActionModal(null)}
                style={styles.closeBtn}
                hitSlop={10}
              >
                <Feather name="x" size={16} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              {(actionModal === 'EXPENSE' || actionModal === 'ALKANSYA' || actionModal === 'GOAL_TX') && (
                <View style={styles.segment}>
                  <TouchableOpacity
                    style={[
                      styles.segBtn,
                      (expKind === 'CASH_IN' || expKind === 'DEPOSIT') && styles.segBtnActive
                    ]}
                    onPress={() =>
                      setExpKind(actionModal === 'EXPENSE' ? 'CASH_IN' : 'DEPOSIT')
                    }
                  >
                    <Text
                      style={[
                        styles.segText,
                        (expKind === 'CASH_IN' || expKind === 'DEPOSIT') && styles.segTextActive
                      ]}
                    >
                      {actionModal === 'EXPENSE' ? '+ Add Cash' : '+ Deposit'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.segBtn,
                      (expKind === 'EXPENSE' || expKind === 'WITHDRAW') && styles.segBtnActive
                    ]}
                    onPress={() =>
                      setExpKind(actionModal === 'EXPENSE' ? 'EXPENSE' : 'WITHDRAW')
                    }
                  >
                    <Text
                      style={[
                        styles.segText,
                        (expKind === 'EXPENSE' || expKind === 'WITHDRAW') && styles.segTextActive
                      ]}
                    >
                      {actionModal === 'EXPENSE' ? '- Expense' : '- Withdraw'}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}

              {actionModal === 'BUDGET' ? (
                <>
                  <Text style={styles.label}>DAILY SPENDING LIMIT (₱)</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="e.g. 300 (blank = off)"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="decimal-pad"
                    value={dailyBudInput}
                    onChangeText={(r) => setDailyBudInput(cleanMoney(r))}
                  />
                  <Text style={styles.label}>MONTHLY SPENDING LIMIT (₱)</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="e.g. 5000 (blank = off)"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="decimal-pad"
                    value={monthlyBudInput}
                    onChangeText={(r) => setMonthlyBudInput(cleanMoney(r))}
                  />
                </>
              ) : (
                <>
                  {actionModal === 'NEW_GOAL' && (
                    <>
                      <Text style={styles.label}>GOAL NAME</Text>
                      <TextInput
                        style={styles.input}
                        placeholder="e.g. New Bag, Makeup, Emergency Fund"
                        placeholderTextColor={colors.textMuted}
                        value={titleInput}
                        onChangeText={(t) => {
                          setTitleInput(t);
                          setActionError('');
                        }}
                      />
                    </>
                  )}

                  <Text style={styles.label}>
                    {actionModal === 'NEW_GOAL' ? 'TARGET AMOUNT (₱)' : 'AMOUNT (₱)'}
                  </Text>
                  <View style={styles.amountWrap}>
                    <Text style={styles.peso}>₱</Text>
                    <TextInput
                      style={styles.amountInput}
                      placeholder="0"
                      placeholderTextColor={colors.textMuted}
                      keyboardType="decimal-pad"
                      value={amountInput}
                      onChangeText={(r) => {
                        setAmountInput(cleanMoney(r));
                        setActionError('');
                      }}
                      autoFocus
                    />
                  </View>

                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={{ marginBottom: 12 }}
                  >
                    {QUICK_AMOUNTS.map((v) => (
                      <TouchableOpacity
                        key={v}
                        style={styles.presetChip}
                        onPress={() => {
                          hapticTap('light');
                          setAmountInput(String(v));
                          setActionError('');
                        }}
                      >
                        <Text style={styles.presetText}>{formatPeso(v)}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>

                  {((actionModal === 'EXPENSE' && expKind === 'EXPENSE') ||
                    actionModal === 'NEW_GOAL') && (
                    <>
                      <Text style={styles.label}>CATEGORY</Text>
                      <View style={styles.catGrid}>
                        {(actionModal === 'NEW_GOAL' ? GOAL_CATEGORIES : EXPENSE_CATEGORIES).map(
                          (cat) => {
                            const active = catInput === cat;
                            return (
                              <TouchableOpacity
                                key={cat}
                                style={[styles.catChip, active && styles.catChipActive]}
                                onPress={() => setCatInput(cat)}
                              >
                                <Text
                                  style={[styles.catChipText, active && styles.catChipTextActive]}
                                >
                                  {cat}
                                </Text>
                              </TouchableOpacity>
                            );
                          }
                        )}
                      </View>
                    </>
                  )}

                  {actionModal !== 'NEW_GOAL' && (
                    <>
                      <Text style={styles.label}>NOTE / WHAT FOR?</Text>
                      <TextInput
                        style={styles.input}
                        placeholder="e.g. Milk tea, Pamasahe, Weekly ipon"
                        placeholderTextColor={colors.textMuted}
                        value={titleInput}
                        onChangeText={setTitleInput}
                      />
                    </>
                  )}
                </>
              )}

              {actionError ? <Text style={styles.errorText}>{actionError}</Text> : null}

              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={handleSubmitRemoteAction}
                disabled={sendingAction}
                activeOpacity={0.85}
              >
                {sendingAction ? (
                  <ActivityIndicator size="small" color={colors.solidBtnText} />
                ) : (
                  <Text style={styles.primaryBtnText}>Send to {hostName}'s App</Text>
                )}
              </TouchableOpacity>
              <View style={{ height: 18 }} />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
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
      marginBottom: 14
    },
    card: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 16,
      padding: 15,
      marginBottom: 14
    },
    privacyPill: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: 5,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 6,
      paddingHorizontal: 8,
      paddingVertical: 3,
      marginBottom: 10
    },
    privacyPillText: {
      fontSize: 9.5,
      fontWeight: '700',
      color: colors.textSecondary,
      letterSpacing: 0.6
    },
    heroTitle: {
      fontSize: 20,
      fontWeight: '800',
      color: colors.textPrimary,
      marginBottom: 6
    },
    heroBody: {
      fontSize: 13,
      color: colors.textSecondary,
      lineHeight: 19,
      marginBottom: 14
    },
    heroLabel: {
      fontSize: 10.5,
      fontWeight: '800',
      color: colors.textMuted,
      letterSpacing: 0.7
    },
    rowBetween: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 8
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
      fontSize: 12,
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
    pasteLink: {
      fontSize: 11.5,
      fontWeight: '700',
      color: colors.textPrimary,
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
      marginBottom: 12
    },
    permCard: {
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      paddingHorizontal: 12,
      marginBottom: 14
    },
    permRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 9
    },
    permBorder: {
      borderTopWidth: 1,
      borderTopColor: colors.border
    },
    permLbl: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.textPrimary
    },
    privacyFootnote: {
      fontSize: 11,
      color: colors.textMuted,
      marginTop: 8
    },
    primaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      backgroundColor: colors.solidBtnBg,
      borderRadius: 11,
      paddingVertical: 12,
      paddingHorizontal: 14
    },
    primaryBtnText: {
      fontSize: 13.5,
      fontWeight: '800',
      color: colors.solidBtnText
    },
    dangerOutlineBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.danger,
      borderRadius: 11,
      paddingVertical: 12,
      paddingHorizontal: 14
    },
    outlineBtnText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.textPrimary
    },
    btnRow: {
      flexDirection: 'row',
      gap: 8,
      marginTop: 10
    },
    codeBox: {
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.borderHover,
      borderRadius: 12,
      paddingVertical: 14,
      alignItems: 'center',
      marginVertical: 8
    },
    codeBoxLbl: {
      fontSize: 9.5,
      fontWeight: '700',
      color: colors.textMuted,
      letterSpacing: 0.8,
      marginBottom: 4
    },
    codeBoxVal: {
      fontSize: 24,
      fontWeight: '800',
      color: colors.textPrimary,
      letterSpacing: 2.5,
      fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace'
    },
    connectedSub: {
      fontSize: 12,
      color: colors.textSecondary,
      lineHeight: 17
    },
    metricsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surfaceElevated,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      paddingVertical: 12,
      marginTop: 4,
      marginBottom: 12
    },
    metricBox: { flex: 1, alignItems: 'center' },
    metricVal: {
      fontSize: 15,
      fontWeight: '800',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums']
    },
    metricLbl: {
      fontSize: 9,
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
    miniBudBox: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 9,
      paddingHorizontal: 10,
      paddingVertical: 7,
      marginBottom: 12
    },
    miniBudText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.textSecondary,
      fontVariant: ['tabular-nums']
    },
    quickGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8
    },
    quickActionBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.solidBtnBg,
      borderRadius: 9,
      paddingHorizontal: 12,
      paddingVertical: 9
    },
    quickActionPrimaryText: {
      fontSize: 12,
      fontWeight: '800',
      color: colors.solidBtnText
    },
    quickActionOutline: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.borderHover,
      borderRadius: 9,
      paddingHorizontal: 11,
      paddingVertical: 9
    },
    quickActionOutlineText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textPrimary
    },
    goalMiniRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 10,
      padding: 10
    },
    goalMiniTitle: {
      fontSize: 13.5,
      fontWeight: '700',
      color: colors.textPrimary
    },
    goalMiniSub: {
      fontSize: 11.5,
      color: colors.textMuted,
      marginTop: 2,
      fontVariant: ['tabular-nums']
    },
    miniSaveBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.solidBtnBg,
      borderRadius: 7,
      paddingHorizontal: 10,
      paddingVertical: 6
    },
    miniSaveBtnText: {
      fontSize: 11.5,
      fontWeight: '800',
      color: colors.solidBtnText
    },
    expMiniRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 8,
      gap: 10
    },
    expMiniTitle: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.textPrimary
    },
    expMiniAmt: {
      fontSize: 13,
      fontWeight: '800',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums']
    },
    actRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      padding: 12
    },
    actDesc: {
      fontSize: 12.5,
      fontWeight: '700',
      color: colors.textPrimary
    },
    actMeta: {
      fontSize: 10.5,
      color: colors.textMuted,
      marginTop: 2
    },
    statusPill: {
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.borderHover,
      borderRadius: 7,
      paddingHorizontal: 8,
      paddingVertical: 3
    },
    statusPillText: {
      fontSize: 10,
      fontWeight: '800',
      color: colors.textSecondary
    },
    emptySmallBox: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      padding: 16
    },
    emptySmallText: {
      fontSize: 12.5,
      color: colors.textMuted,
      textAlign: 'center',
      lineHeight: 18
    },
    errorText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.danger,
      marginBottom: 10
    },
    backdrop: {
      flex: 1,
      backgroundColor: colors.backdrop,
      justifyContent: 'flex-end'
    },
    sheet: {
      maxHeight: '88%',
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
    closeBtn: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: colors.surfaceElevated,
      alignItems: 'center',
      justifyContent: 'center'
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
    catGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
      marginBottom: 12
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
    }
  });
