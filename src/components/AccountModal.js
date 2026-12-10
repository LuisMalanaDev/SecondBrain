// ============================================================================
// src/components/AccountModal.js
// Optional Monochrome Cloud Account Modal (Sign Up / Sign In / Safe Migration)
// - Claims existing local SQLite data automatically when an existing user signs up
// - New users with 0 local data start fresh at 0
// - Resolves conflicts cleanly if both phone & cloud have data on sign-in
// ============================================================================

import React, { useState, useMemo } from 'react';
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
  ActivityIndicator,
  Alert
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { useTheme } from '../theme/colors';
import { formatDate, hapticTap, hapticNotify } from '../utils/helpers';
import { ACCOUNT_SUPABASE_SQL, countSnapshotRecords } from '../utils/supabaseAccount';
import PulseDot from './PulseDot';

export default function AccountModal({
  visible,
  onClose,
  accountUser = null,
  syncStatus = 'idle', // 'idle' | 'syncing' | 'synced' | 'offline' | 'error'
  lastSyncedAt = null,
  syncError = null,
  missingTable = false,
  localCounts = { items: 0, expenses: 0, events: 0, savings: 0, debts: 0, total: 0 },
  pendingConflict = null, // { user, localCounts, cloudCounts, cloudSnapshot, cloudUpdatedAt }
  onSignUp,
  onSignIn,
  onResolveConflict,
  onManualSync,
  onRestoreFromCloud,
  onSignOut,
  onShowToast
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [authTab, setAuthTab] = useState('SIGNUP'); // 'SIGNUP' | 'SIGNIN'
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState('');

  async function handleSubmitAuth() {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrorText('Enter a valid email address.');
      hapticNotify('error');
      return;
    }
    if (password.length < 6) {
      setErrorText('Password must be at least 6 characters.');
      hapticNotify('error');
      return;
    }

    setBusy(true);
    setErrorText('');
    const res =
      authTab === 'SIGNUP'
        ? await onSignUp?.({ email: cleanEmail, password, displayName: displayName.trim() })
        : await onSignIn?.({ email: cleanEmail, password });
    setBusy(false);

    if (!res?.ok) {
      hapticNotify('error');
      setErrorText(res?.error || 'Authentication failed.');
      return;
    }

    hapticNotify('success');
    setPassword('');
    setErrorText('');
  }

  async function handleCopySql() {
    hapticTap('light');
    try {
      await Clipboard.setStringAsync(ACCOUNT_SUPABASE_SQL);
      onShowToast && onShowToast('Copied Supabase SQL setup to clipboard!');
    } catch (e) {}
  }

  function handleConfirmSignOut() {
    hapticTap('medium');
    Alert.alert(
      'Sign Out of Account',
      'What should happen to the data currently saved on this phone?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Keep on This Phone',
          onPress: () => onSignOut && onSignOut({ clearLocal: false })
        },
        {
          text: 'Clear Phone Data (Start at 0)',
          style: 'destructive',
          onPress: () => onSignOut && onSignOut({ clearLocal: true })
        }
      ]
    );
  }

  function handleConfirmRestore() {
    hapticTap('medium');
    Alert.alert(
      'Restore Cloud Backup?',
      'This will replace the current data on this phone with your latest saved cloud snapshot.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Restore Cloud',
          onPress: () => onRestoreFromCloud && onRestoreFromCloud()
        }
      ]
    );
  }

  const syncDotColor =
    syncStatus === 'synced'
      ? colors.success
      : syncStatus === 'syncing'
      ? colors.warning
      : syncStatus === 'error'
      ? colors.danger
      : colors.textMuted;

  const syncLabel =
    syncStatus === 'synced'
      ? lastSyncedAt
        ? `Cloud synced • ${formatDate(lastSyncedAt)}`
        : 'Cloud synced'
      : syncStatus === 'syncing'
      ? 'Syncing with cloud...'
      : syncStatus === 'offline'
      ? 'Offline — saved locally, will sync online'
      : syncStatus === 'error'
      ? syncError || 'Sync needs attention'
      : 'Ready to sync';

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.backdrop}
      >
        <View style={[styles.sheet, { paddingBottom: Math.max(22, insets.bottom + 14) }]}>
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <View style={styles.headerIcon}>
                <Feather name="cloud" size={16} color={colors.textPrimary} />
              </View>
              <View>
                <Text style={styles.title}>Account & Cloud Sync</Text>
                <Text style={styles.subtitle}>Optional backup across devices</Text>
              </View>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={8}>
              <Feather name="x" size={19} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            {/* ============================================================ */}
            {/* CASE 1: CONFLICT CHOICE (Both Phone AND Cloud Have Data!)     */}
            {/* ============================================================ */}
            {pendingConflict ? (
              <View style={styles.sectionBox}>
                <View style={styles.infoBanner}>
                  <Feather name="git-merge" size={15} color={colors.warning} />
                  <Text style={styles.infoBannerText}>
                    Both this phone and your cloud account have saved data. Choose how to sync:
                  </Text>
                </View>

                <View style={styles.compareRow}>
                  <View style={styles.compareCard}>
                    <Text style={styles.compareLabel}>THIS PHONE</Text>
                    <Text style={styles.compareCount}>{pendingConflict.localCounts.total}</Text>
                    <Text style={styles.compareSub}>
                      {pendingConflict.localCounts.expenses} exp • {pendingConflict.localCounts.savings} sav • {pendingConflict.localCounts.items} items
                    </Text>
                  </View>
                  <View style={styles.compareCard}>
                    <Text style={styles.compareLabel}>CLOUD ACCOUNT</Text>
                    <Text style={styles.compareCount}>{pendingConflict.cloudCounts.total}</Text>
                    <Text style={styles.compareSub}>
                      {pendingConflict.cloudCounts.expenses} exp • {pendingConflict.cloudCounts.savings} sav • {pendingConflict.cloudCounts.items} items
                    </Text>
                  </View>
                </View>

                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={() => onResolveConflict && onResolveConflict('MERGE')}
                  activeOpacity={0.85}
                >
                  <Feather name="git-merge" size={15} color={colors.solidBtnText} />
                  <Text style={styles.primaryBtnText}>Merge Both Safely (Recommended)</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.secondaryBtn}
                  onPress={() => onResolveConflict && onResolveConflict('CLOUD')}
                  activeOpacity={0.8}
                >
                  <Feather name="download-cloud" size={14} color={colors.textPrimary} />
                  <Text style={styles.secondaryBtnText}>Use Cloud Backup (Replace Phone)</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.secondaryBtn}
                  onPress={() => onResolveConflict && onResolveConflict('LOCAL')}
                  activeOpacity={0.8}
                >
                  <Feather name="upload-cloud" size={14} color={colors.textPrimary} />
                  <Text style={styles.secondaryBtnText}>Keep This Phone Data (Overwrite Cloud)</Text>
                </TouchableOpacity>
              </View>
            ) : accountUser ? (
              /* ============================================================ */
              /* CASE 2: SIGNED IN DASHBOARD                                  */
              /* ============================================================ */
              <View style={styles.sectionBox}>
                <View style={styles.profileCard}>
                  <View style={styles.avatarCircle}>
                    <Text style={styles.avatarLetter}>
                      {(accountUser.displayName || accountUser.email || 'U')[0].toUpperCase()}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.profileName} numberOfLines={1}>
                      {accountUser.displayName || 'Vault User'}
                    </Text>
                    <Text style={styles.profileEmail} numberOfLines={1}>
                      {accountUser.email}
                    </Text>
                    <View style={styles.statusRow}>
                      <PulseDot
                        color={syncDotColor}
                        size={7}
                        active={syncStatus === 'synced' || syncStatus === 'syncing'}
                      />
                      <Text style={styles.statusText} numberOfLines={1}>
                        {syncLabel}
                      </Text>
                    </View>
                  </View>
                </View>

                {missingTable && (
                  <View style={styles.sqlWarningBox}>
                    <Text style={styles.sqlWarningTitle}>1-Time Supabase Table Setup Needed</Text>
                    <Text style={styles.sqlWarningSub}>
                      Your account is signed in! Paste the table SQL once in Supabase SQL Editor to enable cloud sync.
                    </Text>
                    <TouchableOpacity style={styles.copySqlBtn} onPress={handleCopySql}>
                      <Feather name="copy" size={13} color={colors.solidBtnText} />
                      <Text style={styles.copySqlBtnText}>Copy Setup SQL</Text>
                    </TouchableOpacity>
                  </View>
                )}

                <Text style={styles.fieldLabel}>SYNCED VAULT SUMMARY</Text>
                <View style={styles.countsGrid}>
                  {[
                    { label: 'Expenses', val: localCounts.expenses },
                    { label: 'Savings', val: localCounts.savings },
                    { label: 'Utang', val: localCounts.debts },
                    { label: 'Calendar', val: localCounts.events },
                    { label: 'Notes & Vault', val: localCounts.items }
                  ].map((c) => (
                    <View key={c.label} style={styles.countChip}>
                      <Text style={styles.countChipVal}>{c.val}</Text>
                      <Text style={styles.countChipLabel}>{c.label}</Text>
                    </View>
                  ))}
                </View>

                <Text style={styles.privacyFootnote}>
                  All text, expenses, savings, utang, calendar, settings, quick-log presets & Vault Tree sync automatically when online. Large local photos & voice files stay private on-device.
                </Text>

                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={() => onManualSync && onManualSync()}
                  disabled={syncStatus === 'syncing'}
                  activeOpacity={0.85}
                >
                  {syncStatus === 'syncing' ? (
                    <ActivityIndicator size="small" color={colors.solidBtnText} />
                  ) : (
                    <Feather name="refresh-cw" size={14} color={colors.solidBtnText} />
                  )}
                  <Text style={styles.primaryBtnText}>
                    {syncStatus === 'syncing' ? 'Syncing Now...' : 'Sync Now'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.secondaryBtn}
                  onPress={handleConfirmRestore}
                  activeOpacity={0.8}
                >
                  <Feather name="download-cloud" size={14} color={colors.textPrimary} />
                  <Text style={styles.secondaryBtnText}>Restore Latest from Cloud</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.dangerBtn}
                  onPress={handleConfirmSignOut}
                  activeOpacity={0.8}
                >
                  <Feather name="log-out" size={14} color={colors.danger} />
                  <Text style={styles.dangerBtnText}>Sign Out</Text>
                </TouchableOpacity>
              </View>
            ) : (
              /* ============================================================ */
              /* CASE 3: SIGNED OUT (SIGN UP / SIGN IN)                       */
              /* ============================================================ */
              <View style={styles.sectionBox}>
                {/* Smart Migration Reassurance Pill */}
                <View style={styles.infoBanner}>
                  <Feather
                    name={localCounts.total > 0 ? 'shield' : 'cloud'}
                    size={15}
                    color={localCounts.total > 0 ? colors.success : colors.textSecondary}
                  />
                  <Text style={styles.infoBannerText}>
                    {localCounts.total > 0
                      ? `Found ${localCounts.total} saved records on this phone (${localCounts.expenses} expenses, ${localCounts.savings} savings, ${localCounts.items} vault items). Creating an account will safely save & link ALL of your existing data!`
                      : 'Starting fresh (0 local records). Create an account to auto-backup your data across devices, or keep using the app offline anytime.'}
                  </Text>
                </View>

                <View style={styles.tabRow}>
                  <TouchableOpacity
                    style={[styles.tabBtn, authTab === 'SIGNUP' && styles.tabBtnActive]}
                    onPress={() => {
                      hapticTap('light');
                      setAuthTab('SIGNUP');
                      setErrorText('');
                    }}
                  >
                    <Text style={[styles.tabText, authTab === 'SIGNUP' && styles.tabTextActive]}>
                      Create Account
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.tabBtn, authTab === 'SIGNIN' && styles.tabBtnActive]}
                    onPress={() => {
                      hapticTap('light');
                      setAuthTab('SIGNIN');
                      setErrorText('');
                    }}
                  >
                    <Text style={[styles.tabText, authTab === 'SIGNIN' && styles.tabTextActive]}>
                      Sign In
                    </Text>
                  </TouchableOpacity>
                </View>

                {authTab === 'SIGNUP' && (
                  <>
                    <Text style={styles.fieldLabel}>NAME (OPTIONAL)</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="e.g. Luis"
                      placeholderTextColor={colors.textMuted}
                      value={displayName}
                      onChangeText={setDisplayName}
                      maxLength={32}
                    />
                  </>
                )}

                <Text style={styles.fieldLabel}>EMAIL</Text>
                <TextInput
                  style={styles.input}
                  placeholder="you@example.com"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={email}
                  onChangeText={(t) => {
                    setEmail(t);
                    if (errorText) setErrorText('');
                  }}
                />

                <Text style={styles.fieldLabel}>PASSWORD</Text>
                <View style={styles.passWrap}>
                  <TextInput
                    style={styles.passInput}
                    placeholder="At least 6 characters"
                    placeholderTextColor={colors.textMuted}
                    secureTextEntry={!showPass}
                    autoCapitalize="none"
                    value={password}
                    onChangeText={(t) => {
                      setPassword(t);
                      if (errorText) setErrorText('');
                    }}
                    onSubmitEditing={handleSubmitAuth}
                  />
                  <TouchableOpacity onPress={() => setShowPass((v) => !v)} hitSlop={8}>
                    <Feather
                      name={showPass ? 'eye-off' : 'eye'}
                      size={16}
                      color={colors.textMuted}
                    />
                  </TouchableOpacity>
                </View>

                {errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}

                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={handleSubmitAuth}
                  disabled={busy}
                  activeOpacity={0.85}
                >
                  {busy ? (
                    <ActivityIndicator size="small" color={colors.solidBtnText} />
                  ) : (
                    <Feather
                      name={authTab === 'SIGNUP' ? 'user-plus' : 'log-in'}
                      size={15}
                      color={colors.solidBtnText}
                    />
                  )}
                  <Text style={styles.primaryBtnText}>
                    {busy
                      ? authTab === 'SIGNUP'
                        ? 'Creating & Backing Up...'
                        : 'Signing In...'
                      : authTab === 'SIGNUP'
                      ? localCounts.total > 0
                        ? `Create Account & Save ${localCounts.total} Records`
                        : 'Create Free Account'
                      : 'Sign In & Sync'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.sqlTinyLink} onPress={handleCopySql}>
                  <Feather name="database" size={11} color={colors.textMuted} />
                  <Text style={styles.sqlTinyLinkText}>Copy 1-Time Supabase Setup SQL</Text>
                </TouchableOpacity>
              </View>
            )}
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
      backgroundColor: 'rgba(0,0,0,0.75)',
      justifyContent: 'flex-end'
    },
    sheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      borderTopWidth: 1,
      borderColor: colors.borderHover,
      paddingHorizontal: 18,
      paddingTop: 18,
      maxHeight: '90%'
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 14
    },
    headerLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10
    },
    headerIcon: {
      width: 34,
      height: 34,
      borderRadius: 11,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center'
    },
    title: {
      fontSize: 16,
      fontWeight: '800',
      color: colors.textPrimary
    },
    subtitle: {
      fontSize: 11.5,
      color: colors.textMuted,
      marginTop: 1
    },
    sectionBox: {
      paddingBottom: 6
    },
    infoBanner: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 9,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      padding: 12,
      marginBottom: 14
    },
    infoBannerText: {
      flex: 1,
      fontSize: 12,
      lineHeight: 17,
      color: colors.textSecondary
    },
    tabRow: {
      flexDirection: 'row',
      backgroundColor: colors.surfaceElevated,
      borderRadius: 12,
      padding: 3,
      borderWidth: 1,
      borderColor: colors.border,
      marginBottom: 14
    },
    tabBtn: {
      flex: 1,
      paddingVertical: 8,
      borderRadius: 9,
      alignItems: 'center'
    },
    tabBtnActive: {
      backgroundColor: colors.solidBtnBg
    },
    tabText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textMuted
    },
    tabTextActive: {
      color: colors.solidBtnText
    },
    fieldLabel: {
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 0.9,
      color: colors.textMuted,
      marginBottom: 6
    },
    input: {
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 11,
      fontSize: 13.5,
      color: colors.textPrimary,
      marginBottom: 12
    },
    passWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      paddingHorizontal: 12,
      marginBottom: 12
    },
    passInput: {
      flex: 1,
      paddingVertical: 11,
      fontSize: 13.5,
      color: colors.textPrimary
    },
    errorText: {
      color: colors.danger,
      fontSize: 12,
      lineHeight: 17,
      fontWeight: '600',
      marginBottom: 12
    },
    primaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      backgroundColor: colors.solidBtnBg,
      borderRadius: 12,
      paddingVertical: 13,
      marginBottom: 10
    },
    primaryBtnText: {
      fontSize: 13.5,
      fontWeight: '800',
      color: colors.solidBtnText
    },
    secondaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.borderHover,
      borderRadius: 12,
      paddingVertical: 12,
      marginBottom: 10
    },
    secondaryBtnText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.textPrimary
    },
    dangerBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.danger,
      borderRadius: 12,
      paddingVertical: 12,
      marginTop: 2
    },
    dangerBtnText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.danger
    },
    profileCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.borderHover,
      borderRadius: 14,
      padding: 13,
      marginBottom: 14
    },
    avatarCircle: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: colors.solidBtnBg,
      alignItems: 'center',
      justifyContent: 'center'
    },
    avatarLetter: {
      fontSize: 18,
      fontWeight: '800',
      color: colors.solidBtnText
    },
    profileName: {
      fontSize: 15,
      fontWeight: '800',
      color: colors.textPrimary
    },
    profileEmail: {
      fontSize: 12,
      color: colors.textMuted,
      marginTop: 1
    },
    statusRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginTop: 5
    },
    statusText: {
      fontSize: 11,
      color: colors.textSecondary,
      flex: 1
    },
    countsGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginBottom: 12
    },
    countChip: {
      minWidth: '30%',
      flexGrow: 1,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 10,
      paddingVertical: 8,
      paddingHorizontal: 10,
      alignItems: 'center'
    },
    countChipVal: {
      fontSize: 15,
      fontWeight: '800',
      color: colors.textPrimary
    },
    countChipLabel: {
      fontSize: 10,
      fontWeight: '700',
      color: colors.textMuted,
      marginTop: 2
    },
    privacyFootnote: {
      fontSize: 11,
      lineHeight: 16,
      color: colors.textMuted,
      marginBottom: 14
    },
    sqlWarningBox: {
      backgroundColor: colors.warningTint,
      borderWidth: 1,
      borderColor: colors.warningBorder,
      borderRadius: 12,
      padding: 12,
      marginBottom: 14
    },
    sqlWarningTitle: {
      fontSize: 12.5,
      fontWeight: '800',
      color: colors.warning,
      marginBottom: 4
    },
    sqlWarningSub: {
      fontSize: 11.5,
      lineHeight: 16,
      color: colors.textSecondary,
      marginBottom: 10
    },
    copySqlBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: colors.solidBtnBg,
      borderRadius: 9,
      paddingVertical: 9
    },
    copySqlBtnText: {
      fontSize: 12,
      fontWeight: '800',
      color: colors.solidBtnText
    },
    sqlTinyLink: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      paddingVertical: 8
    },
    sqlTinyLinkText: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.textMuted
    },
    compareRow: {
      flexDirection: 'row',
      gap: 10,
      marginBottom: 14
    },
    compareCard: {
      flex: 1,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      padding: 12,
      alignItems: 'center'
    },
    compareLabel: {
      fontSize: 9.5,
      fontWeight: '800',
      letterSpacing: 0.9,
      color: colors.textMuted
    },
    compareCount: {
      fontSize: 22,
      fontWeight: '800',
      color: colors.textPrimary,
      marginVertical: 4
    },
    compareSub: {
      fontSize: 10.5,
      color: colors.textSecondary,
      textAlign: 'center'
    }
  });
