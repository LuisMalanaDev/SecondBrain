// ============================================================================
// App.js — SecondBrain Vault
// Standalone Offline Vault: Home Guide, Expenses, Analytics, Notes, Voice, Passwords, Tasks & Links
// Supports OLED Dark (Default) & Clean Monochrome Light Themes
// ============================================================================

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  Platform,
  Animated,
  AppState,
  Share,
  Linking
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Feather } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Notifications from 'expo-notifications';

import { ThemeProvider, useTheme, VAULT_SECTIONS } from './src/theme/colors';
import {
  loadVaultState,
  upsertVaultItem,
  deleteVaultItemById,
  replaceAllVaultItems,
  addExpenseEntry,
  deleteExpenseEntryById,
  replaceAllExpenses,
  clearAllExpenses,
  upsertVaultEvent,
  deleteVaultEventById,
  replaceAllVaultEvents,
  clearAllVaultEvents,
  upsertSavingsGoal,
  deleteSavingsGoalById,
  addSavingsEntry,
  addSavingsEntriesBatch,
  deleteSavingsEntryById,
  replaceEntriesForGoal,
  replaceAllSavings,
  clearAllSavings,
  upsertDebt,
  deleteDebtById,
  replaceAllDebts,
  clearAllDebts,
  saveAcknowledgedAlerts,
  saveCompanionState,
  savePartnerPairState,
  deleteMediaFile,
  clearAllMediaFiles,
  saveVaultPin,
  saveVaultSettings
} from './src/storage/vaultStorage';
import {
  makeId,
  filterItems,
  computeStats,
  computeExpenseStats,
  computeEventStats,
  getActiveAlertKeyForToday,
  toLocalDateKey,
  addDaysToDateKey,
  formatShareText,
  hapticTap,
  hapticNotify
} from './src/utils/helpers';
import {
  DEFAULT_COMPANION_STATE,
  computeCompanionProgress
} from './src/utils/companionEngine';
import {
  ALKANSYA_GOAL_ID,
  computeOverallSavingsStats,
  extractSavingsTokenString
} from './src/utils/savingsSync';
import {
  generateRoomCode,
  extractRoomCode,
  cloudRowToGoal,
  pushGoalAndEntriesToCloud,
  pushSharedEntryToCloud,
  deleteSharedEntryFromCloud,
  deleteSharedGoalFromCloud,
  syncAllSharedGoalsFromCloud,
  subscribeToSharedGoals
} from './src/utils/supabaseSavings';
import {
  extractPairCode,
  buildFinanceSnapshot,
  createPartnerPairing,
  updatePartnerPairingPermissions,
  uploadHostFinanceSnapshot,
  revokePartnerPairing,
  fetchPairingByCode,
  registerHelperOnPairing,
  sendPartnerAction,
  fetchPendingActionsForHost,
  fetchRecentActions,
  markPartnerActionApplied,
  describePartnerAction,
  subscribeAsHost,
  subscribeAsHelper
} from './src/utils/supabasePartner';
import {
  configureNotifications,
  syncEventNotifications,
  dismissTrayNotifications
} from './src/utils/eventNotifications';
import {
  getCurrentAccountSession,
  onAccountAuthChange,
  signUpAccount,
  signInAccount,
  signOutAccount,
  buildCloudSnapshotPayload,
  countSnapshotRecords,
  hasMeaningfulSnapshotData,
  mergeVaultSnapshots,
  fetchCloudVaultSnapshot,
  uploadCloudVaultSnapshot
} from './src/utils/supabaseAccount';

import SectionDropdown from './src/components/SectionDropdown';
import HomeSection from './src/components/HomeSection';
import ExpensesSection from './src/components/ExpensesSection';
import SavingsSection from './src/components/SavingsSection';
import PartnerSection from './src/components/PartnerSection';
import AnalyticsSection from './src/components/AnalyticsSection';
import CalendarSection from './src/components/CalendarSection';
import CompanionSection from './src/components/CompanionSection';
import VaultItemCard from './src/components/VaultItemCard';
import QuickCaptureModal from './src/components/QuickCaptureModal';
import PinLockModal from './src/components/PinLockModal';
import SettingsModal from './src/components/SettingsModal';
import ItemDetailModal from './src/components/ItemDetailModal';
import PaginationBar from './src/components/PaginationBar';
import TransferMoneyModal from './src/components/TransferMoneyModal';
import AccountModal from './src/components/AccountModal';
import { DEFAULT_QUICK_PRESETS } from './src/components/QuickLogStrip';

const VAULT_PAGE_SIZE = 8;
const DEFAULT_BOTTOM_TABS = ['HOME', 'EXPENSES', 'CALENDAR', 'NOTE'];

export default function App() {
  const [items, setItems] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [events, setEvents] = useState([]);
  const [savingsGoals, setSavingsGoals] = useState([]);
  const [savingsEntries, setSavingsEntries] = useState([]);
  const [debts, setDebts] = useState([]);
  const [acknowledgedAlerts, setAcknowledgedAlerts] = useState({});
  const [companionState, setCompanionState] = useState(DEFAULT_COMPANION_STATE);
  const [partnerPairState, setPartnerPairState] = useState(null);
  const [pinCode, setPinCode] = useState(null);
  const [settings, setSettings] = useState({
    lockOnAppOpen: false,
    biometricEnabled: false,
    autoLockOnBackground: true,
    autoClearClipboard: true,
    notificationsEnabled: true,
    themeMode: 'dark',
    dailyBudgetLimit: 0,
    monthlyBudgetLimit: 0,
    bottomTabs: DEFAULT_BOTTOM_TABS
  });
  const [isLoaded, setIsLoaded] = useState(false);
  const [isAppLocked, setIsAppLocked] = useState(false);

  useEffect(() => {
    configureNotifications();
    (async () => {
      const state = await loadVaultState();
      const cleanItems = (state.items || []).filter(
        (i) => i && !i.id?.startsWith('seed_') && i.type !== 'SNIPPET'
      );
      setItems(cleanItems);
      setExpenses(state.expenses || []);
      setEvents(state.events || []);
      setSavingsGoals(state.savingsGoals || []);
      setSavingsEntries(state.savingsEntries || []);
      setDebts(state.debts || []);
      setAcknowledgedAlerts(state.acknowledgedAlerts || {});
      setCompanionState({
        ...DEFAULT_COMPANION_STATE,
        ...(state.companionState || {})
      });
      setPartnerPairState(state.partnerPairState || null);
      setPinCode(state.pinCode);
      setSettings(state.settings);

      if (state.settings?.lockOnAppOpen && state.pinCode) {
        setIsAppLocked(true);
      }
      setIsLoaded(true);
    })();
  }, []);

  return (
    <SafeAreaProvider>
      <ThemeProvider mode={settings.themeMode || 'dark'}>
        <AppShell
          items={items}
          setItems={setItems}
          expenses={expenses}
          setExpenses={setExpenses}
          events={events}
          setEvents={setEvents}
          savingsGoals={savingsGoals}
          setSavingsGoals={setSavingsGoals}
          savingsEntries={savingsEntries}
          setSavingsEntries={setSavingsEntries}
          debts={debts}
          setDebts={setDebts}
          acknowledgedAlerts={acknowledgedAlerts}
          setAcknowledgedAlerts={setAcknowledgedAlerts}
          companionState={companionState}
          setCompanionState={setCompanionState}
          partnerPairState={partnerPairState}
          setPartnerPairState={setPartnerPairState}
          pinCode={pinCode}
          setPinCode={setPinCode}
          settings={settings}
          setSettings={setSettings}
          isLoaded={isLoaded}
          isAppLocked={isAppLocked}
          setIsAppLocked={setIsAppLocked}
        />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

function AppShell({
  items,
  setItems,
  expenses,
  setExpenses,
  events,
  setEvents,
  savingsGoals,
  setSavingsGoals,
  savingsEntries,
  setSavingsEntries,
  debts,
  setDebts,
  acknowledgedAlerts,
  setAcknowledgedAlerts,
  companionState,
  setCompanionState,
  partnerPairState,
  setPartnerPairState,
  pinCode,
  setPinCode,
  settings,
  setSettings,
  isLoaded,
  isAppLocked,
  setIsAppLocked
}) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [sessionUnlocked, setSessionUnlocked] = useState(false);
  const [privacyShield, setPrivacyShield] = useState(false);

  const [activeSection, setActiveSection] = useState('HOME');
  const [searchQuery, setSearchQuery] = useState('');
  const [vaultPage, setVaultPage] = useState(1);
  const vaultListRef = useRef(null);
  const [expenseModalTrigger, setExpenseModalTrigger] = useState(null);
  const [savingsModalTrigger, setSavingsModalTrigger] = useState(null);
  const [incomingSavingsSync, setIncomingSavingsSync] = useState(null);
  const [incomingPairCode, setIncomingPairCode] = useState(null);
  const [remotePairing, setRemotePairing] = useState(null);
  const [partnerActions, setPartnerActions] = useState([]);
  const [partnerSyncStatus, setPartnerSyncStatus] = useState('idle');
  const [cloudSyncStatus, setCloudSyncStatus] = useState('idle'); // 'idle' | 'syncing' | 'live' | 'offline'
  const [calendarModalTrigger, setCalendarModalTrigger] = useState(null);
  const savingsGoalsRef = useRef(savingsGoals);
  const savingsEntriesRef = useRef(savingsEntries);
  const expensesRef = useRef(expenses);
  const settingsRef = useRef(settings);
  const partnerPairRef = useRef(partnerPairState);
  const appliedActionIdsRef = useRef(new Set());
  useEffect(() => {
    savingsGoalsRef.current = savingsGoals;
  }, [savingsGoals]);
  useEffect(() => {
    savingsEntriesRef.current = savingsEntries;
  }, [savingsEntries]);
  useEffect(() => {
    expensesRef.current = expenses;
  }, [expenses]);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  useEffect(() => {
    partnerPairRef.current = partnerPairState;
  }, [partnerPairState]);

  const [captureVisible, setCaptureVisible] = useState(false);
  const [captureItem, setCaptureItem] = useState(null);
  const [captureType, setCaptureType] = useState('NOTE');
  const [detailItemId, setDetailItemId] = useState(null);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [transferModal, setTransferModal] = useState({
    visible: false,
    fromId: 'CASH',
    toId: ALKANSYA_GOAL_ID
  });

  // Optional Cloud Account & Sync State
  const [accountUser, setAccountUser] = useState(null);
  const [accountModalVisible, setAccountModalVisible] = useState(false);
  const [accountSyncStatus, setAccountSyncStatus] = useState('idle');
  const [accountLastSyncedAt, setAccountLastSyncedAt] = useState(null);
  const [accountSyncError, setAccountSyncError] = useState(null);
  const [accountMissingTable, setAccountMissingTable] = useState(false);
  const [accountPendingConflict, setAccountPendingConflict] = useState(null);
  const accountHydratingRef = useRef(false);

  const [pinModal, setPinModal] = useState({
    visible: false,
    mode: 'verify',
    title: '',
    subtitle: '',
    onSuccess: null,
    fullScreen: false
  });

  const [toastText, setToastText] = useState(null);
  const [toastUndo, setToastUndo] = useState(null);
  const toastFade = useRef(new Animated.Value(0)).current;
  const toastTimeoutRef = useRef(null);
  const clipboardTimerRef = useRef(null);
  const appStateRef = useRef(AppState.currentState);

  const showToast = useCallback(
    (msg, opts = null) => {
      if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
      setToastText(msg);
      const hasUndo = Boolean(opts && typeof opts.onUndo === 'function');
      setToastUndo(
        hasUndo
          ? { label: opts.undoLabel || 'UNDO', onUndo: opts.onUndo }
          : null
      );
      Animated.timing(toastFade, {
        toValue: 1,
        duration: 150,
        useNativeDriver: true
      }).start();

      toastTimeoutRef.current = setTimeout(() => {
        Animated.timing(toastFade, {
          toValue: 0,
          duration: 200,
          useNativeDriver: true
        }).start(() => {
          setToastText(null);
          setToastUndo(null);
        });
      }, hasUndo ? opts.durationMs || 4500 : 2200);
    },
    [toastFade]
  );

  // AppState Privacy Curtain & Auto-Lock on Background
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      const prev = appStateRef.current;
      appStateRef.current = nextState;

      const modalBusy = captureVisible || settingsVisible || pinModal.visible;

      if (nextState === 'inactive' || nextState === 'background') {
        if (pinCode && settings.autoLockOnBackground && !modalBusy) {
          setPrivacyShield(true);
        }
      } else if (nextState === 'active') {
        setPrivacyShield(false);
        if (
          (prev === 'background' || prev === 'inactive') &&
          pinCode &&
          settings.autoLockOnBackground &&
          !modalBusy
        ) {
          setSessionUnlocked(false);
          if (settings.lockOnAppOpen) {
            setIsAppLocked(true);
          }
        }
      }
    });

    return () => sub.remove();
  }, [
    pinCode,
    settings.autoLockOnBackground,
    settings.lockOnAppOpen,
    captureVisible,
    settingsVisible,
    pinModal.visible,
    setIsAppLocked
  ]);

  const filteredList = useMemo(() => {
    return filterItems(items, {
      query: searchQuery,
      category: activeSection
    });
  }, [items, searchQuery, activeSection]);

  const vaultTotalPages = Math.max(1, Math.ceil(filteredList.length / VAULT_PAGE_SIZE));
  const safeVaultPage = Math.min(vaultPage, vaultTotalPages);

  useEffect(() => {
    setVaultPage(1);
  }, [activeSection, searchQuery]);

  useEffect(() => {
    if (vaultPage > vaultTotalPages) {
      setVaultPage(vaultTotalPages);
    }
  }, [vaultPage, vaultTotalPages]);

  const paginatedVaultList = useMemo(() => {
    const start = (safeVaultPage - 1) * VAULT_PAGE_SIZE;
    return filteredList.slice(start, start + VAULT_PAGE_SIZE);
  }, [filteredList, safeVaultPage]);

  const stats = useMemo(() => computeStats(items), [items]);
  const expenseStats = useMemo(() => computeExpenseStats(expenses), [expenses]);
  const savingsStats = useMemo(
    () => computeOverallSavingsStats(savingsGoals, savingsEntries),
    [savingsGoals, savingsEntries]
  );

  // Handle incoming deep links:
  // secondbrain://savings?room=SBV-XXXXXX | ?sync=SBV1_... | secondbrain://partner?pair=PAIR-XXXXXX
  useEffect(() => {
    const handleIncomingUrl = (url) => {
      if (!url) return;
      const pairCode = extractPairCode(url);
      if (pairCode) {
        setActiveSection('PARTNER');
        setIncomingPairCode(pairCode);
        return;
      }
      const roomCode = extractRoomCode(url);
      const legacyToken = extractSavingsTokenString(url);
      if (roomCode || legacyToken) {
        setActiveSection('SAVINGS');
        setIncomingSavingsSync(roomCode || legacyToken);
      }
    };

    Linking.getInitialURL()
      .then((url) => handleIncomingUrl(url))
      .catch(() => {});

    const sub = Linking.addEventListener('url', (event) => {
      handleIncomingUrl(event?.url);
    });
    return () => sub.remove();
  }, []);

  const activeDetailItem = useMemo(
    () => (detailItemId ? items.find((i) => i.id === detailItemId) || null : null),
    [detailItemId, items]
  );

  const handleSelectSection = useCallback((sectionId) => {
    setSearchQuery('');
    setActiveSection(sectionId);
  }, []);

  const handleSaveItem = useCallback(
    async (savedItem) => {
      setItems((prev) => {
        const idx = prev.findIndex((i) => i.id === savedItem.id);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = savedItem;
          return next;
        }
        return [savedItem, ...prev];
      });
      await upsertVaultItem(savedItem);
      setCaptureVisible(false);
      setCaptureItem(null);
      showToast(savedItem.title ? `Saved "${savedItem.title}"` : 'Item saved');
    },
    [setItems, showToast]
  );

  const handleDeleteItem = useCallback(
    async (id) => {
      const target = items.find((i) => i.id === id);
      if (target) {
        if (target.audioUri) deleteMediaFile(target.audioUri);
        (target.attachments || []).forEach((uri) => deleteMediaFile(uri));
      }
      setItems((prev) => prev.filter((i) => i.id !== id));
      if (detailItemId === id) setDetailItemId(null);
      await deleteVaultItemById(id);
      showToast('Item deleted');
    },
    [items, detailItemId, setItems, showToast]
  );

  const handleTogglePin = useCallback(
    async (id) => {
      let updatedItem = null;
      setItems((prev) =>
        prev.map((i) => {
          if (i.id !== id) return i;
          updatedItem = { ...i, isPinned: !i.isPinned };
          return updatedItem;
        })
      );
      if (updatedItem) {
        await upsertVaultItem(updatedItem);
      }
    },
    [setItems]
  );

  const handleToggleTask = useCallback(
    async (itemId, taskId) => {
      let updatedItem = null;
      setItems((prev) =>
        prev.map((item) => {
          if (item.id !== itemId) return item;
          const nextChecklist = (item.checklist || []).map((t) =>
            t.id === taskId ? { ...t, done: !t.done } : t
          );
          updatedItem = {
            ...item,
            checklist: nextChecklist,
            updatedAt: new Date().toISOString()
          };
          return updatedItem;
        })
      );
      if (updatedItem) {
        await upsertVaultItem(updatedItem);
      }
    },
    [setItems]
  );

  const handleAddExpense = useCallback(
    async (entry) => {
      let isEdit = false;
      setExpenses((prev) => {
        const idx = prev.findIndex((e) => e.id === entry.id);
        if (idx >= 0) {
          isEdit = true;
          const next = [...prev];
          next[idx] = entry;
          return next;
        }
        return [entry, ...prev];
      });
      await addExpenseEntry(entry);
      showToast(
        isEdit
          ? `Updated "${entry.title}" (₱${entry.amount})`
          : entry.kind === 'CASH_IN'
          ? `Added ₱${entry.amount} cash`
          : `Deducted ₱${entry.amount} (${entry.title})`
      );
    },
    [setExpenses, showToast]
  );

  const handleDeleteExpense = useCallback(
    async (id) => {
      setExpenses((prev) => prev.filter((e) => e.id !== id));
      await deleteExpenseEntryById(id);
      showToast('Record removed');
    },
    [setExpenses, showToast]
  );

  const handleClearExpenses = useCallback(async () => {
    setExpenses([]);
    await clearAllExpenses();
    showToast('Expenses reset');
  }, [setExpenses, showToast]);

  const handleSaveDebt = useCallback(
    async (savedDebt) => {
      setDebts((prev) => {
        const idx = prev.findIndex((d) => d.id === savedDebt.id);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = savedDebt;
          return next;
        }
        return [savedDebt, ...prev];
      });
      await upsertDebt(savedDebt);
      showToast(`Saved utang record (${savedDebt.personName})`);
    },
    [setDebts, showToast]
  );

  const handleDeleteDebt = useCallback(
    async (debtId) => {
      setDebts((prev) => prev.filter((d) => d.id !== debtId));
      await deleteDebtById(debtId);
      showToast('Utang record removed');
    },
    [setDebts, showToast]
  );

  const handleRecordDebtPayment = useCallback(
    async ({ debt, amount, note = '', syncToCash = true }) => {
      if (!debt || !amount || amount <= 0) return;
      const ts = new Date().toISOString();
      const nextPaid = Math.min(
        Number(debt.totalAmount) || 0,
        Math.round(((Number(debt.paidAmount) || 0) + amount) * 100) / 100
      );
      const isNowSettled = nextPaid >= (Number(debt.totalAmount) || 0) - 0.005;
      const paymentRec = {
        id: makeId('pay'),
        amount,
        note,
        createdAt: ts
      };
      const updatedDebt = {
        ...debt,
        paidAmount: nextPaid,
        isSettled: isNowSettled,
        payments: [paymentRec, ...(debt.payments || [])],
        updatedAt: ts
      };

      setDebts((prev) => prev.map((d) => (d.id === updatedDebt.id ? updatedDebt : d)));
      await upsertDebt(updatedDebt);

      if (syncToCash) {
        const isOwedToMe = debt.direction !== 'I_OWE';
        const expEntry = {
          id: makeId('exp'),
          kind: isOwedToMe ? 'CASH_IN' : 'EXPENSE',
          amount,
          title: isOwedToMe
            ? `Utang paid: ${debt.personName}`
            : `Paid utang: ${debt.personName}`,
          category: isOwedToMe ? 'Utang Paid' : 'Other',
          createdAt: ts
        };
        setExpenses((prev) => [expEntry, ...prev]);
        await addExpenseEntry(expEntry);
      }

      showToast(
        isNowSettled
          ? `Settled ${debt.personName}${syncToCash ? ' & updated Cash!' : '!'}`
          : `Logged ₱${amount} payment (${debt.personName})`
      );
    },
    [setDebts, setExpenses, showToast]
  );

  const handleUpdateBudgetLimits = useCallback(
    async ({ dailyBudgetLimit, monthlyBudgetLimit }) => {
      const next = {
        ...settings,
        dailyBudgetLimit: Number(dailyBudgetLimit) || 0,
        monthlyBudgetLimit: Number(monthlyBudgetLimit) || 0
      };
      setSettings(next);
      await saveVaultSettings(next);
      showToast('Budget limits updated');
    },
    [settings, setSettings, showToast]
  );

  const handleSaveQuickPresets = useCallback(
    async (nextPresets) => {
      const next = {
        ...settings,
        quickLogPresets: Array.isArray(nextPresets) ? nextPresets : DEFAULT_QUICK_PRESETS
      };
      setSettings(next);
      await saveVaultSettings(next);
    },
    [settings, setSettings]
  );

  const handleQuickLog = useCallback(
    async ({ preset, amount, title }) => {
      const val = Math.round((Number(amount) || 0) * 100) / 100;
      if (!preset || val <= 0) return;
      const ts = new Date().toISOString();

      if (preset.kind === 'ALKANSYA') {
        const entry = {
          id: makeId('se'),
          goalId: ALKANSYA_GOAL_ID,
          kind: 'DEPOSIT',
          amount: val,
          byRole: 'OWNER',
          byName: 'Me',
          note: title || preset.label || 'Alkansya',
          createdAt: ts
        };
        setSavingsEntries((prev) => [entry, ...prev]);
        await addSavingsEntry(entry);
        showToast(`Saved ₱${val.toLocaleString()} to Alkansya`, {
          onUndo: async () => {
            setSavingsEntries((prev) => prev.filter((e) => e.id !== entry.id));
            await deleteSavingsEntryById(entry.id);
            showToast('Alkansya entry undone');
          }
        });
        return;
      }

      const kind = preset.kind === 'CASH_IN' ? 'CASH_IN' : 'EXPENSE';
      const expEntry = {
        id: makeId('exp'),
        kind,
        amount: val,
        title: title || preset.label || (kind === 'CASH_IN' ? 'Cash Added' : 'Expense'),
        category: kind === 'CASH_IN' ? 'Cash In' : preset.category || 'Other',
        createdAt: ts
      };
      setExpenses((prev) => [expEntry, ...prev]);
      await addExpenseEntry(expEntry);
      showToast(
        kind === 'CASH_IN'
          ? `Added +₱${val.toLocaleString()} (${expEntry.title})`
          : `Logged ${expEntry.title} -₱${val.toLocaleString()}`,
        {
          onUndo: async () => {
            setExpenses((prev) => prev.filter((e) => e.id !== expEntry.id));
            await deleteExpenseEntryById(expEntry.id);
            showToast('Entry undone');
          }
        }
      );
    },
    [setExpenses, setSavingsEntries, showToast]
  );

  // ============================================================================
  // OPTIONAL ACCOUNT & CLOUD VAULT SYNC (Claims local data safely on sign-up!)
  // ============================================================================
  const buildCurrentLocalSnapshot = useCallback(
    () =>
      buildCloudSnapshotPayload({
        items,
        expenses,
        events,
        savingsGoals,
        savingsEntries,
        debts,
        settings,
        companionState,
        acknowledgedAlerts
      }),
    [
      items,
      expenses,
      events,
      savingsGoals,
      savingsEntries,
      debts,
      settings,
      companionState,
      acknowledgedAlerts
    ]
  );

  const localAccountCounts = useMemo(
    () =>
      countSnapshotRecords({
        items,
        expenses,
        events,
        savingsGoals,
        savingsEntries,
        debts
      }),
    [items, expenses, events, savingsGoals, savingsEntries, debts]
  );

  const applySnapshotToLocal = useCallback(
    async (snap) => {
      if (!snap || typeof snap !== 'object') return;
      accountHydratingRef.current = true;
      try {
        const nextItems = Array.isArray(snap.items) ? snap.items : [];
        const nextExpenses = Array.isArray(snap.expenses) ? snap.expenses : [];
        const nextEvents = Array.isArray(snap.events) ? snap.events : [];
        const nextGoals = Array.isArray(snap.savingsGoals) ? snap.savingsGoals : [];
        const nextEntries = Array.isArray(snap.savingsEntries) ? snap.savingsEntries : [];
        const nextDebts = Array.isArray(snap.debts) ? snap.debts : [];

        setItems(nextItems);
        setExpenses(nextExpenses);
        setEvents(nextEvents);
        setSavingsGoals(nextGoals);
        setSavingsEntries(nextEntries);
        setDebts(nextDebts);

        await replaceAllVaultItems(nextItems);
        await replaceAllExpenses(nextExpenses);
        await replaceAllVaultEvents(nextEvents);
        await replaceAllSavings(nextGoals, nextEntries);
        await replaceAllDebts(nextDebts);

        if (snap.settings && typeof snap.settings === 'object') {
          const mergedSettings = { ...settings, ...snap.settings };
          setSettings(mergedSettings);
          await saveVaultSettings(mergedSettings);
        }
        if (snap.companionState && typeof snap.companionState === 'object') {
          const mergedComp = { ...DEFAULT_COMPANION_STATE, ...snap.companionState };
          setCompanionState(mergedComp);
          await saveCompanionState(mergedComp);
        }
        if (snap.acknowledgedAlerts && typeof snap.acknowledgedAlerts === 'object') {
          setAcknowledgedAlerts(snap.acknowledgedAlerts);
          await saveAcknowledgedAlerts(snap.acknowledgedAlerts);
        }
      } finally {
        setTimeout(() => {
          accountHydratingRef.current = false;
        }, 600);
      }
    },
    [
      settings,
      setItems,
      setExpenses,
      setEvents,
      setSavingsGoals,
      setSavingsEntries,
      setDebts,
      setSettings,
      setCompanionState,
      setAcknowledgedAlerts
    ]
  );

  const uploadCurrentAccountSnapshot = useCallback(
    async (userOverride = null, payloadOverride = null, showFeedback = false) => {
      const activeUser = userOverride || accountUser;
      if (!activeUser?.id) return { ok: false };
      setAccountSyncStatus('syncing');
      setAccountSyncError(null);

      const payload = payloadOverride || buildCurrentLocalSnapshot();
      const res = await uploadCloudVaultSnapshot(activeUser, payload);
      if (res.ok) {
        setAccountSyncStatus('synced');
        setAccountLastSyncedAt(res.updatedAt);
        setAccountMissingTable(false);
        if (showFeedback) showToast('Cloud backup synced!');
      } else {
        setAccountMissingTable(Boolean(res.missingTable));
        setAccountSyncStatus(res.missingTable ? 'error' : 'offline');
        setAccountSyncError(res.error || 'Could not sync right now');
        if (showFeedback) showToast(res.error || 'Sync failed — saved locally');
      }
      return res;
    },
    [accountUser, buildCurrentLocalSnapshot, showToast]
  );

  // Restore saved Supabase account session on app start
  useEffect(() => {
    let active = true;
    getCurrentAccountSession().then((u) => {
      if (active && u) {
        setAccountUser(u);
      }
    });
    const unsub = onAccountAuthChange((u) => {
      if (active) setAccountUser(u);
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  // Debounced auto-sync whenever signed-in user modifies local vault data
  useEffect(() => {
    if (!isLoaded || !accountUser?.id || accountPendingConflict || accountHydratingRef.current) {
      return;
    }
    const timer = setTimeout(() => {
      uploadCurrentAccountSnapshot(accountUser, null, false);
    }, 1800);
    return () => clearTimeout(timer);
  }, [
    isLoaded,
    accountUser?.id,
    accountPendingConflict,
    items,
    expenses,
    events,
    savingsGoals,
    savingsEntries,
    debts,
    settings,
    companionState,
    acknowledgedAlerts
  ]);

  const handleAccountSignUp = useCallback(
    async ({ email, password, displayName }) => {
      const res = await signUpAccount(email, password, displayName);
      if (!res.ok) return res;
      const newUser = res.user;
      setAccountUser(newUser);

      const localSnap = buildCurrentLocalSnapshot();
      const counts = countSnapshotRecords(localSnap);
      const upRes = await uploadCurrentAccountSnapshot(newUser, localSnap, false);

      if (upRes.ok) {
        showToast(
          counts.total > 0
            ? `Account created! Saved ${counts.total} existing records.`
            : 'Account created! Starting fresh & ready to sync.'
        );
      } else if (upRes.missingTable) {
        showToast('Account created! Run 1-time SQL in Supabase to enable sync.');
      }
      return { ok: true };
    },
    [buildCurrentLocalSnapshot, uploadCurrentAccountSnapshot, showToast]
  );

  const handleAccountSignIn = useCallback(
    async ({ email, password }) => {
      const res = await signInAccount(email, password);
      if (!res.ok) return res;
      const signedUser = res.user;
      setAccountUser(signedUser);

      const cloudRes = await fetchCloudVaultSnapshot(signedUser.id);
      if (!cloudRes.ok) {
        setAccountMissingTable(Boolean(cloudRes.missingTable));
        setAccountSyncStatus(cloudRes.missingTable ? 'error' : 'offline');
        setAccountSyncError(cloudRes.error || null);
        showToast('Signed in! (Cloud table setup needed for sync)');
        return { ok: true };
      }

      const localSnap = buildCurrentLocalSnapshot();
      const localHas = hasMeaningfulSnapshotData(localSnap);
      const cloudHas = hasMeaningfulSnapshotData(cloudRes.snapshot);

      if (cloudHas && !localHas) {
        await applySnapshotToLocal(cloudRes.snapshot);
        setAccountSyncStatus('synced');
        setAccountLastSyncedAt(cloudRes.updatedAt);
        const c = countSnapshotRecords(cloudRes.snapshot);
        showToast(`Signed in! Restored ${c.total} records from cloud.`);
        setAccountModalVisible(false);
      } else if (localHas && !cloudHas) {
        await uploadCurrentAccountSnapshot(signedUser, localSnap, false);
        const c = countSnapshotRecords(localSnap);
        showToast(`Signed in! Backed up ${c.total} phone records to cloud.`);
        setAccountModalVisible(false);
      } else if (localHas && cloudHas) {
        setAccountPendingConflict({
          user: signedUser,
          localCounts: countSnapshotRecords(localSnap),
          cloudCounts: countSnapshotRecords(cloudRes.snapshot),
          cloudSnapshot: cloudRes.snapshot,
          cloudUpdatedAt: cloudRes.updatedAt
        });
      } else {
        setAccountSyncStatus('synced');
        setAccountLastSyncedAt(cloudRes.updatedAt || new Date().toISOString());
        showToast(`Signed in as ${signedUser.displayName}`);
        setAccountModalVisible(false);
      }
      return { ok: true };
    },
    [buildCurrentLocalSnapshot, applySnapshotToLocal, uploadCurrentAccountSnapshot, showToast]
  );

  const handleResolveAccountConflict = useCallback(
    async (choice) => {
      if (!accountPendingConflict) return;
      const { user: conflictUser, cloudSnapshot, cloudUpdatedAt } = accountPendingConflict;
      const localSnap = buildCurrentLocalSnapshot();
      setAccountPendingConflict(null);

      if (choice === 'MERGE') {
        const merged = mergeVaultSnapshots(localSnap, cloudSnapshot);
        await applySnapshotToLocal(merged);
        const payload = buildCloudSnapshotPayload(merged);
        await uploadCurrentAccountSnapshot(conflictUser, payload, false);
        const c = countSnapshotRecords(merged);
        showToast(`Merged safely! ${c.total} total records synced.`);
      } else if (choice === 'CLOUD') {
        await applySnapshotToLocal(cloudSnapshot);
        setAccountSyncStatus('synced');
        setAccountLastSyncedAt(cloudUpdatedAt);
        showToast('Restored cloud backup onto this phone.');
      } else if (choice === 'LOCAL') {
        await uploadCurrentAccountSnapshot(conflictUser, localSnap, false);
        showToast('Kept this phone data and updated cloud.');
      }
      setAccountModalVisible(false);
    },
    [
      accountPendingConflict,
      buildCurrentLocalSnapshot,
      applySnapshotToLocal,
      uploadCurrentAccountSnapshot,
      showToast
    ]
  );

  const handleRestoreFromCloud = useCallback(async () => {
    if (!accountUser?.id) return;
    setAccountSyncStatus('syncing');
    const res = await fetchCloudVaultSnapshot(accountUser.id);
    if (!res.ok) {
      setAccountSyncStatus('error');
      setAccountSyncError(res.error || 'Could not download cloud backup');
      showToast(res.error || 'Restore failed');
      return;
    }
    if (!hasMeaningfulSnapshotData(res.snapshot)) {
      setAccountSyncStatus('synced');
      showToast('No saved records found in cloud yet');
      return;
    }
    await applySnapshotToLocal(res.snapshot);
    setAccountSyncStatus('synced');
    setAccountLastSyncedAt(res.updatedAt);
    const c = countSnapshotRecords(res.snapshot);
    showToast(`Restored ${c.total} records from cloud!`);
  }, [accountUser, applySnapshotToLocal, showToast]);

  const handleAccountSignOut = useCallback(
    async ({ clearLocal = false } = {}) => {
      if (accountUser?.id) {
        await uploadCurrentAccountSnapshot(accountUser, null, false);
      }
      await signOutAccount();
      setAccountUser(null);
      setAccountSyncStatus('idle');
      setAccountLastSyncedAt(null);
      setAccountSyncError(null);
      setAccountMissingTable(false);
      setAccountPendingConflict(null);

      if (clearLocal) {
        accountHydratingRef.current = true;
        setItems([]);
        setExpenses([]);
        setEvents([]);
        setSavingsGoals([]);
        setSavingsEntries([]);
        setDebts([]);
        setAcknowledgedAlerts({});
        setCompanionState(DEFAULT_COMPANION_STATE);
        await replaceAllVaultItems([]);
        await clearAllExpenses();
        await clearAllVaultEvents();
        await clearAllSavings();
        await clearAllDebts();
        await saveAcknowledgedAlerts({});
        await saveCompanionState(DEFAULT_COMPANION_STATE);
        clearAllMediaFiles();
        setTimeout(() => {
          accountHydratingRef.current = false;
        }, 400);
        showToast('Signed out & cleared phone data (ready for fresh start)');
      } else {
        showToast('Signed out (your data remains safely on this phone)');
      }
      setAccountModalVisible(false);
    },
    [
      accountUser,
      uploadCurrentAccountSnapshot,
      setItems,
      setExpenses,
      setEvents,
      setSavingsGoals,
      setSavingsEntries,
      setDebts,
      setAcknowledgedAlerts,
      setCompanionState,
      showToast
    ]
  );

  const syncCloudSavingsNow = useCallback(
    async (showFeedback = false) => {
      const currentGoals = savingsGoalsRef.current || [];
      const currentEntries = savingsEntriesRef.current || [];
      const hasShared = currentGoals.some((g) => g && g.mode === 'TOGETHER' && g.roomCode);
      if (!hasShared) return;

      setCloudSyncStatus('syncing');
      const res = await syncAllSharedGoalsFromCloud(currentGoals, currentEntries);
      if (!res.ok) {
        setCloudSyncStatus('offline');
        if (showFeedback) showToast('Offline — will auto-sync when connected');
        return;
      }

      if (res.updatedGoals.length > 0) {
        const updatedMap = new Map(res.updatedGoals.map((g) => [g.id, g]));
        setSavingsGoals((prev) => prev.map((g) => updatedMap.get(g.id) || g));
        for (const g of res.updatedGoals) {
          await upsertSavingsGoal(g);
        }
      }

      const syncedGoalIds = Object.keys(res.goalEntriesMap || {});
      if (syncedGoalIds.length > 0) {
        const syncedSet = new Set(syncedGoalIds);
        setSavingsEntries((prev) => {
          const kept = prev.filter((e) => !syncedSet.has(e.goalId));
          const fresh = syncedGoalIds.flatMap((gid) => res.goalEntriesMap[gid] || []);
          return [...fresh, ...kept].sort((a, b) =>
            (b.createdAt || '').localeCompare(a.createdAt || '')
          );
        });
        for (const gid of syncedGoalIds) {
          await replaceEntriesForGoal(gid, res.goalEntriesMap[gid] || []);
        }
      }

      setCloudSyncStatus('live');
      if (showFeedback) showToast('Save Together synced!');
    },
    [setSavingsGoals, setSavingsEntries, showToast]
  );

  // Sync shared goals on load, on entering Savings, and on app foreground
  const sharedGoalIdsKey = useMemo(
    () =>
      savingsGoals
        .filter((g) => g && g.mode === 'TOGETHER' && g.roomCode)
        .map((g) => g.id)
        .sort()
        .join(','),
    [savingsGoals]
  );

  useEffect(() => {
    if (!isLoaded || !sharedGoalIdsKey) return;
    syncCloudSavingsNow(false);
  }, [isLoaded, sharedGoalIdsKey, activeSection === 'SAVINGS', syncCloudSavingsNow]);

  useEffect(() => {
    if (!isLoaded || !sharedGoalIdsKey) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') syncCloudSavingsNow(false);
    });
    return () => sub.remove();
  }, [isLoaded, sharedGoalIdsKey, syncCloudSavingsNow]);

  // Live Supabase Realtime listener for Save Together goals
  useEffect(() => {
    if (!isLoaded || !sharedGoalIdsKey) {
      setCloudSyncStatus('idle');
      return;
    }
    const goalIds = sharedGoalIdsKey.split(',').filter(Boolean);
    const unsubscribe = subscribeToSharedGoals(goalIds, {
      onStatusChange: (status) => {
        if (status === 'SUBSCRIBED') setCloudSyncStatus('live');
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setCloudSyncStatus('offline');
        }
      },
      onEntryUpsert: async (incomingEntry) => {
        let isNew = false;
        setSavingsEntries((prev) => {
          const exists = prev.some((e) => e.id === incomingEntry.id);
          if (exists) {
            return prev.map((e) => (e.id === incomingEntry.id ? incomingEntry : e));
          }
          isNew = true;
          return [incomingEntry, ...prev].sort((a, b) =>
            (b.createdAt || '').localeCompare(a.createdAt || '')
          );
        });
        await addSavingsEntry(incomingEntry);
        if (isNew) {
          const g = (savingsGoalsRef.current || []).find((x) => x.id === incomingEntry.goalId);
          if (g && incomingEntry.byRole !== g.myRole) {
            hapticNotify('success');
            showToast(
              `${incomingEntry.byName || 'Partner'} ${
                incomingEntry.kind === 'WITHDRAW' ? 'withdrew' : 'saved'
              } ₱${incomingEntry.amount} (${g.title})`
            );
          }
        }
      },
      onEntryDelete: async (deletedEntryId) => {
        setSavingsEntries((prev) => prev.filter((e) => e.id !== deletedEntryId));
        await deleteSavingsEntryById(deletedEntryId);
      },
      onGoalUpdate: async (cloudRow) => {
        const local = (savingsGoalsRef.current || []).find((g) => g.id === cloudRow.id);
        if (!local) return;
        const merged = cloudRowToGoal(cloudRow, local.myRole || 'OWNER');
        setSavingsGoals((prev) => prev.map((g) => (g.id === merged.id ? merged : g)));
        await upsertSavingsGoal(merged);
      }
    });
    return unsubscribe;
  }, [isLoaded, sharedGoalIdsKey, setSavingsEntries, setSavingsGoals, showToast]);

  const handleSaveSavingsGoal = useCallback(
    async (savedGoal) => {
      const normalized =
        savedGoal.mode === 'TOGETHER'
          ? { ...savedGoal, roomCode: savedGoal.roomCode || generateRoomCode() }
          : savedGoal;

      setSavingsGoals((prev) => {
        const idx = prev.findIndex((g) => g.id === normalized.id);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = normalized;
          return next;
        }
        return [normalized, ...prev];
      });
      await upsertSavingsGoal(normalized);

      if (normalized.mode === 'TOGETHER') {
        const res = await pushGoalAndEntriesToCloud(normalized, savingsEntriesRef.current || []);
        if (res.ok) {
          setCloudSyncStatus('live');
          showToast(`Saved & synced! Code: ${normalized.roomCode}`);
        } else {
          setCloudSyncStatus('offline');
          showToast(`Saved locally (${normalized.roomCode} will sync online)`);
        }
      } else {
        showToast(`Saved goal "${normalized.title}"`);
      }
    },
    [setSavingsGoals, showToast]
  );

  const handleDeleteSavingsGoal = useCallback(
    async (goalId) => {
      const target = (savingsGoalsRef.current || []).find((g) => g.id === goalId);
      setSavingsGoals((prev) => prev.filter((g) => g.id !== goalId));
      setSavingsEntries((prev) => prev.filter((e) => e.goalId !== goalId));
      await deleteSavingsGoalById(goalId);
      if (target?.mode === 'TOGETHER' && target.myRole === 'OWNER') {
        await deleteSharedGoalFromCloud(goalId);
      }
      showToast(
        target?.mode === 'TOGETHER' && target.myRole === 'PARTNER'
          ? 'Left shared savings goal'
          : 'Savings goal deleted'
      );
    },
    [setSavingsGoals, setSavingsEntries, showToast]
  );

  const handleAddSavingsEntry = useCallback(
    async (entry, goal) => {
      let isEdit = false;
      setSavingsEntries((prev) => {
        const idx = prev.findIndex((e) => e.id === entry.id);
        if (idx >= 0) {
          isEdit = true;
          const next = [...prev];
          next[idx] = entry;
          return next;
        }
        return [entry, ...prev];
      });
      await addSavingsEntry(entry);
      if (goal) {
        const updatedGoal = { ...goal, updatedAt: new Date().toISOString() };
        delete updatedGoal.stats;
        setSavingsGoals((prev) =>
          prev.map((g) => (g.id === updatedGoal.id ? updatedGoal : g))
        );
        await upsertSavingsGoal(updatedGoal);

        if (updatedGoal.mode === 'TOGETHER') {
          const res = await pushSharedEntryToCloud(entry);
          if (!res.ok) setCloudSyncStatus('offline');
        }
      }
      showToast(
        isEdit
          ? `Updated savings entry (₱${entry.amount})`
          : entry.kind === 'WITHDRAW'
          ? `Withdrew ₱${entry.amount}${goal ? ` from ${goal.title}` : ' from Alkansya'}`
          : `Saved ₱${entry.amount} to ${goal?.title || 'Alkansya'}!`
      );
    },
    [setSavingsEntries, setSavingsGoals, showToast]
  );

  const handleDeleteSavingsEntry = useCallback(
    async (entryId) => {
      const targetEntry = (savingsEntriesRef.current || []).find((e) => e.id === entryId);
      const parentGoal = targetEntry
        ? (savingsGoalsRef.current || []).find((g) => g.id === targetEntry.goalId)
        : null;

      setSavingsEntries((prev) => prev.filter((e) => e.id !== entryId));
      await deleteSavingsEntryById(entryId);
      if (parentGoal?.mode === 'TOGETHER') {
        await deleteSharedEntryFromCloud(entryId);
      }
      showToast('Savings entry removed');
    },
    [setSavingsEntries, showToast]
  );

  const handleJoinCloudSavingsGoal = useCallback(
    async (cloudGoal, cloudEntries = []) => {
      if (!cloudGoal?.id) return;
      const existing = (savingsGoalsRef.current || []).find((g) => g.id === cloudGoal.id);
      const joinedGoal = {
        ...cloudGoal,
        mode: 'TOGETHER',
        myRole: existing?.myRole || 'PARTNER'
      };

      setSavingsGoals((prev) => {
        const idx = prev.findIndex((g) => g.id === joinedGoal.id);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = joinedGoal;
          return next;
        }
        return [joinedGoal, ...prev];
      });
      setSavingsEntries((prev) => {
        const others = prev.filter((e) => e.goalId !== joinedGoal.id);
        return [...cloudEntries, ...others].sort((a, b) =>
          (b.createdAt || '').localeCompare(a.createdAt || '')
        );
      });

      await upsertSavingsGoal(joinedGoal);
      await replaceEntriesForGoal(joinedGoal.id, cloudEntries);
      setCloudSyncStatus('live');
      showToast(`Joined "${joinedGoal.title}" — Live Sync Active!`);
    },
    [setSavingsGoals, setSavingsEntries, showToast]
  );

  const handleExecuteTransfer = useCallback(
    async ({ fromId, toId, fromLabel, toLabel, amount, note = '' }) => {
      if (!amount || amount <= 0 || fromId === toId) return;
      const ts = new Date().toISOString();

      // 1. Deduct / Withdraw from source
      if (fromId === 'CASH') {
        const expEntry = {
          id: makeId('exp'),
          kind: 'EXPENSE',
          amount,
          title: note || `Transfer → ${toLabel}`,
          category: 'Savings Transfer',
          createdAt: ts
        };
        setExpenses((prev) => [expEntry, ...prev]);
        await addExpenseEntry(expEntry);
      } else {
        const sourceGoal =
          fromId === ALKANSYA_GOAL_ID
            ? null
            : (savingsGoalsRef.current || []).find((g) => g.id === fromId) || null;
        const byRole = sourceGoal?.mode === 'TOGETHER' ? sourceGoal.myRole || 'OWNER' : 'OWNER';
        const byName =
          sourceGoal?.mode === 'TOGETHER'
            ? byRole === 'PARTNER'
              ? sourceGoal.partnerName || 'Partner'
              : sourceGoal.ownerName || 'Me'
            : 'Me';

        const withdrawEntry = {
          id: makeId(fromId === ALKANSYA_GOAL_ID ? 'alk' : 'se'),
          goalId: fromId,
          kind: 'WITHDRAW',
          amount,
          byRole,
          byName,
          note: note || `Transfer → ${toLabel}`,
          createdAt: ts
        };
        setSavingsEntries((prev) => [withdrawEntry, ...prev]);
        await addSavingsEntry(withdrawEntry);
        if (sourceGoal?.mode === 'TOGETHER') {
          await pushSharedEntryToCloud(withdrawEntry);
        }
      }

      // 2. Credit / Deposit into destination
      if (toId === 'CASH') {
        const cashInEntry = {
          id: makeId('exp'),
          kind: 'CASH_IN',
          amount,
          title: note || `Transfer ← ${fromLabel}`,
          category: 'Savings Transfer',
          createdAt: ts
        };
        setExpenses((prev) => [cashInEntry, ...prev]);
        await addExpenseEntry(cashInEntry);
      } else {
        const destGoal =
          toId === ALKANSYA_GOAL_ID
            ? null
            : (savingsGoalsRef.current || []).find((g) => g.id === toId) || null;
        const byRole = destGoal?.mode === 'TOGETHER' ? destGoal.myRole || 'OWNER' : 'OWNER';
        const byName =
          destGoal?.mode === 'TOGETHER'
            ? byRole === 'PARTNER'
              ? destGoal.partnerName || 'Partner'
              : destGoal.ownerName || 'Me'
            : 'Me';

        const depositEntry = {
          id: makeId(toId === ALKANSYA_GOAL_ID ? 'alk' : 'se'),
          goalId: toId,
          kind: 'DEPOSIT',
          amount,
          byRole,
          byName,
          note: note || `Transfer ← ${fromLabel}`,
          createdAt: ts
        };
        setSavingsEntries((prev) => [depositEntry, ...prev]);
        await addSavingsEntry(depositEntry);
        if (destGoal) {
          const updatedGoal = { ...destGoal, updatedAt: ts };
          setSavingsGoals((prev) =>
            prev.map((g) => (g.id === updatedGoal.id ? updatedGoal : g))
          );
          await upsertSavingsGoal(updatedGoal);
          if (destGoal.mode === 'TOGETHER') {
            await pushSharedEntryToCloud(depositEntry);
          }
        }
      }

      showToast(`Moved ₱${amount}: ${fromLabel} → ${toLabel}`);
    },
    [setExpenses, setSavingsEntries, setSavingsGoals, showToast]
  );

  // ==================== PARTNER FINANCE HELPER (OPTIONAL) ====================
  const uploadHostSnapshotNow = useCallback(async () => {
    const pair = partnerPairRef.current;
    if (!pair || pair.role !== 'HOST' || !pair.pairCode) return;
    const snap = buildFinanceSnapshot({
      expenses: expensesRef.current || [],
      savingsGoals: savingsGoalsRef.current || [],
      savingsEntries: savingsEntriesRef.current || [],
      settings: settingsRef.current || {}
    });
    await uploadHostFinanceSnapshot(pair.pairCode, snap);
  }, []);

  const applyIncomingHostAction = useCallback(
    async (action) => {
      const pair = partnerPairRef.current;
      if (!pair || pair.role !== 'HOST' || !action?.id) return;
      if (action.status === 'APPLIED' || appliedActionIdsRef.current.has(action.id)) return;
      appliedActionIdsRef.current.add(action.id);

      const p = action.payload || {};
      const ts = action.created_at || new Date().toISOString();

      if (action.action_type === 'ADD_EXPENSE' && pair.allowExpenses !== false) {
        const expEntry = {
          id: `pa_exp_${action.id}`,
          kind: p.kind === 'CASH_IN' ? 'CASH_IN' : 'EXPENSE',
          amount: Number(p.amount) || 0,
          title: p.title || (p.kind === 'CASH_IN' ? 'Cash added by partner' : 'Expense'),
          category: p.category || (p.kind === 'CASH_IN' ? 'Cash' : 'Other'),
          createdAt: p.createdAt || ts
        };
        setExpenses((prev) =>
          prev.some((e) => e.id === expEntry.id) ? prev : [expEntry, ...prev]
        );
        await addExpenseEntry(expEntry);
      } else if (action.action_type === 'SET_BUDGET' && pair.allowBudget !== false) {
        const nextSettings = {
          ...(settingsRef.current || {}),
          dailyBudgetLimit: Number(p.dailyBudgetLimit) || 0,
          monthlyBudgetLimit: Number(p.monthlyBudgetLimit) || 0
        };
        setSettings(nextSettings);
        await saveVaultSettings(nextSettings);
      } else if (action.action_type === 'ALKANSYA_TX' && pair.allowSavings !== false) {
        const alkEntry = {
          id: `pa_alk_${action.id}`,
          goalId: ALKANSYA_GOAL_ID,
          kind: p.kind === 'WITHDRAW' ? 'WITHDRAW' : 'DEPOSIT',
          amount: Number(p.amount) || 0,
          byRole: 'OWNER',
          byName: action.by_name || 'Partner',
          note: p.note || `Added by ${action.by_name || 'Partner'}`,
          createdAt: ts
        };
        setSavingsEntries((prev) =>
          prev.some((e) => e.id === alkEntry.id) ? prev : [alkEntry, ...prev]
        );
        await addSavingsEntry(alkEntry);
      } else if (action.action_type === 'ADD_GOAL' && pair.allowSavings !== false) {
        const newGoal = {
          id: `pa_goal_${action.id}`,
          roomCode: null,
          title: p.title || 'Savings Goal',
          targetAmount: Number(p.targetAmount) || 0,
          targetDate: null,
          category: p.category || 'Wishlist',
          mode: 'SOLO',
          myRole: 'OWNER',
          ownerName: pair.hostName || 'Me',
          partnerName: action.by_name || 'Partner',
          note: `Created by ${action.by_name || 'Partner'}`,
          createdAt: ts,
          updatedAt: ts
        };
        setSavingsGoals((prev) =>
          prev.some((g) => g.id === newGoal.id) ? prev : [newGoal, ...prev]
        );
        await upsertSavingsGoal(newGoal);
      } else if (action.action_type === 'GOAL_TX' && pair.allowSavings !== false && p.goalId) {
        const goalEntry = {
          id: `pa_se_${action.id}`,
          goalId: p.goalId,
          kind: p.kind === 'WITHDRAW' ? 'WITHDRAW' : 'DEPOSIT',
          amount: Number(p.amount) || 0,
          byRole: 'OWNER',
          byName: action.by_name || 'Partner',
          note: p.note || `Added by ${action.by_name || 'Partner'}`,
          createdAt: ts
        };
        setSavingsEntries((prev) =>
          prev.some((e) => e.id === goalEntry.id) ? prev : [goalEntry, ...prev]
        );
        await addSavingsEntry(goalEntry);
        const matchedGoal = (savingsGoalsRef.current || []).find((g) => g.id === p.goalId);
        if (matchedGoal?.mode === 'TOGETHER') {
          await pushSharedEntryToCloud(goalEntry);
        }
      }

      await markPartnerActionApplied(action.id);
      setPartnerActions((prev) => {
        const appliedObj = { ...action, status: 'APPLIED', applied_at: new Date().toISOString() };
        const exists = prev.some((a) => a.id === action.id);
        return exists ? prev.map((a) => (a.id === action.id ? appliedObj : a)) : [appliedObj, ...prev];
      });
      hapticNotify('success');
      showToast(describePartnerAction(action));
    },
    [setExpenses, setSettings, setSavingsEntries, setSavingsGoals, showToast]
  );

  const refreshPartnerSync = useCallback(async () => {
    const pair = partnerPairRef.current;
    if (!pair?.pairCode) return;

    const pRes = await fetchPairingByCode(pair.pairCode);
    if (!pRes.ok) {
      if (pair.role === 'HELPER' && pRes.error?.includes('No active Partner Pair')) {
        setPartnerPairState(null);
        setRemotePairing(null);
        setPartnerActions([]);
        await savePartnerPairState(null);
        showToast('Partner revoked pairing access');
      } else {
        setPartnerSyncStatus('offline');
      }
      return;
    }

    setRemotePairing(pRes.pairing);
    if (pair.role === 'HOST') {
      const pendingRes = await fetchPendingActionsForHost(pair.pairCode);
      if (pendingRes.ok && pendingRes.actions.length > 0) {
        for (const act of pendingRes.actions) {
          await applyIncomingHostAction(act);
        }
      }
      await uploadHostSnapshotNow();
    }

    const actRes = await fetchRecentActions(pair.pairCode, 40);
    if (actRes.ok) setPartnerActions(actRes.actions);
    setPartnerSyncStatus('live');
  }, [applyIncomingHostAction, uploadHostSnapshotNow, setPartnerPairState, showToast]);

  // Auto-upload Host finance snapshot whenever finance data changes
  useEffect(() => {
    if (!isLoaded || !partnerPairState || partnerPairState.role !== 'HOST') return;
    const t = setTimeout(() => {
      uploadHostSnapshotNow();
    }, 550);
    return () => clearTimeout(t);
  }, [
    isLoaded,
    partnerPairState,
    expenses,
    savingsGoals,
    savingsEntries,
    settings.dailyBudgetLimit,
    settings.monthlyBudgetLimit,
    uploadHostSnapshotNow
  ]);

  // Realtime + Foreground sync for Partner Pair (Host or Helper)
  useEffect(() => {
    if (!isLoaded || !partnerPairState?.pairCode) {
      setPartnerSyncStatus('idle');
      setRemotePairing(null);
      setPartnerActions([]);
      return;
    }

    refreshPartnerSync();

    const appSub = AppState.addEventListener('change', (st) => {
      if (st === 'active') refreshPartnerSync();
    });

    const unsub =
      partnerPairState.role === 'HOST'
        ? subscribeAsHost(partnerPairState.pairCode, {
            onNewAction: (act) => applyIncomingHostAction(act),
            onPairingUpdate: (row) => setRemotePairing(row),
            onStatusChange: (status) => {
              if (status === 'SUBSCRIBED') setPartnerSyncStatus('live');
              else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                setPartnerSyncStatus('offline');
              }
            }
          })
        : subscribeAsHelper(partnerPairState.pairCode, {
            onPairingUpdate: (row) => setRemotePairing(row),
            onPairingRevoked: async () => {
              setPartnerPairState(null);
              setRemotePairing(null);
              setPartnerActions([]);
              await savePartnerPairState(null);
              showToast('Partner revoked pairing access');
            },
            onActionUpdate: (act) => {
              setPartnerActions((prev) => {
                const exists = prev.some((a) => a.id === act.id);
                return exists ? prev.map((a) => (a.id === act.id ? act : a)) : [act, ...prev];
              });
            },
            onStatusChange: (status) => {
              if (status === 'SUBSCRIBED') setPartnerSyncStatus('live');
              else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                setPartnerSyncStatus('offline');
              }
            }
          });

    return () => {
      appSub.remove();
      unsub();
    };
  }, [
    isLoaded,
    partnerPairState?.pairCode,
    partnerPairState?.role,
    refreshPartnerSync,
    applyIncomingHostAction,
    setPartnerPairState,
    showToast
  ]);

  const handleCreateHostPairing = useCallback(
    async ({ hostName, allowExpenses, allowBudget, allowSavings }) => {
      const snapshot = buildFinanceSnapshot({
        expenses: expensesRef.current || [],
        savingsGoals: savingsGoalsRef.current || [],
        savingsEntries: savingsEntriesRef.current || [],
        settings: settingsRef.current || {}
      });
      const res = await createPartnerPairing({
        hostName,
        allowExpenses,
        allowBudget,
        allowSavings,
        snapshot
      });
      if (!res.ok) return res;

      const nextPair = {
        role: 'HOST',
        pairCode: res.pairing.pair_code,
        hostName: res.pairing.host_name,
        helperName: '',
        allowExpenses,
        allowBudget,
        allowSavings
      };
      setPartnerPairState(nextPair);
      setRemotePairing(res.pairing);
      await savePartnerPairState(nextPair);
      showToast(`Pair Code ready: ${nextPair.pairCode}`);
      return { ok: true };
    },
    [setPartnerPairState, showToast]
  );

  const handleUpdateHostPermissions = useCallback(
    async ({ allowExpenses, allowBudget, allowSavings }) => {
      const pair = partnerPairRef.current;
      if (!pair || pair.role !== 'HOST') return;
      const nextPair = { ...pair, allowExpenses, allowBudget, allowSavings };
      setPartnerPairState(nextPair);
      await savePartnerPairState(nextPair);
      const res = await updatePartnerPairingPermissions(pair.pairCode, {
        allowExpenses,
        allowBudget,
        allowSavings
      });
      if (res.ok && res.pairing) setRemotePairing(res.pairing);
      showToast('Partner permissions updated');
    },
    [setPartnerPairState, showToast]
  );

  const handleRevokeHostPairing = useCallback(async () => {
    const pair = partnerPairRef.current;
    if (pair?.pairCode) {
      await revokePartnerPairing(pair.pairCode);
    }
    setPartnerPairState(null);
    setRemotePairing(null);
    setPartnerActions([]);
    await savePartnerPairState(null);
    showToast('Partner access revoked');
  }, [setPartnerPairState, showToast]);

  const handleJoinAsHelper = useCallback(
    async ({ pairCode, helperName }) => {
      const res = await fetchPairingByCode(pairCode);
      if (!res.ok) return res;

      const reg = await registerHelperOnPairing(res.pairing.pair_code, helperName);
      const finalRow = reg.ok && reg.pairing ? reg.pairing : res.pairing;

      const nextPair = {
        role: 'HELPER',
        pairCode: finalRow.pair_code,
        hostName: finalRow.host_name,
        helperName: helperName || 'Partner'
      };
      setPartnerPairState(nextPair);
      setRemotePairing(finalRow);
      await savePartnerPairState(nextPair);
      showToast(`Paired with ${finalRow.host_name}!`);
      return { ok: true };
    },
    [setPartnerPairState, showToast]
  );

  const handleDisconnectHelper = useCallback(async () => {
    setPartnerPairState(null);
    setRemotePairing(null);
    setPartnerActions([]);
    await savePartnerPairState(null);
    showToast('Disconnected from partner');
  }, [setPartnerPairState, showToast]);

  const handleSendRemotePartnerAction = useCallback(
    async (actionType, payload) => {
      const pair = partnerPairRef.current;
      if (!pair || pair.role !== 'HELPER' || !pair.pairCode) {
        return { ok: false, error: 'Not paired as helper.' };
      }
      const res = await sendPartnerAction({
        pairCode: pair.pairCode,
        actionType,
        payload,
        byName: pair.helperName || 'Partner'
      });
      if (res.ok && res.action) {
        setPartnerActions((prev) => [res.action, ...prev]);
        showToast(`Sent to ${remotePairing?.host_name || pair.hostName || 'partner'}!`);
      }
      return res;
    },
    [remotePairing, showToast]
  );

  const handleMergeSharedSavingsGoal = useCallback(
    async (mergeInfo) => {
      if (!mergeInfo?.mergedGoal) return;
      const { isNewGoal, mergedGoal, newEntries, newEntriesCount } = mergeInfo;
      setSavingsGoals((prev) => {
        const idx = prev.findIndex((g) => g.id === mergedGoal.id);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = mergedGoal;
          return next;
        }
        return [mergedGoal, ...prev];
      });
      if (Array.isArray(newEntries) && newEntries.length > 0) {
        setSavingsEntries((prev) => {
          const existingIds = new Set(prev.map((e) => e.id));
          const fresh = newEntries.filter((e) => !existingIds.has(e.id));
          return [...fresh, ...prev];
        });
      }
      await upsertSavingsGoal(mergedGoal);
      await addSavingsEntriesBatch(newEntries);
      showToast(
        isNewGoal
          ? `Joined "${mergedGoal.title}"!`
          : newEntriesCount > 0
          ? `Synced +${newEntriesCount} new ${newEntriesCount === 1 ? 'entry' : 'entries'}!`
          : `"${mergedGoal.title}" is already up to date`
      );
    },
    [setSavingsGoals, setSavingsEntries, showToast]
  );

  // Keep OS notifications & hourly repeats synced whenever events, alerts, or ack state changes
  useEffect(() => {
    if (!isLoaded) return;
    syncEventNotifications(
      events,
      settings.notificationsEnabled !== false,
      acknowledgedAlerts
    );
  }, [isLoaded, events, settings.notificationsEnabled, acknowledgedAlerts]);

  const handleAcknowledgeAlert = useCallback(
    async (ackKeyOrList, eventTitle = '') => {
      const keys = Array.isArray(ackKeyOrList) ? ackKeyOrList : [ackKeyOrList];
      const valid = keys.filter(Boolean);
      if (valid.length === 0) return;

      const nextMap = { ...acknowledgedAlerts };
      valid.forEach((k) => {
        nextMap[k] = true;
      });
      setAcknowledgedAlerts(nextMap);
      await saveAcknowledgedAlerts(nextMap);
      await dismissTrayNotifications();
      hapticNotify('success');
      showToast(
        eventTitle
          ? `Alarm stopped for "${eventTitle}"`
          : 'Hourly reminder alarm stopped'
      );
    },
    [acknowledgedAlerts, setAcknowledgedAlerts, showToast]
  );

  // Stop hourly alarm automatically when user taps the OS notification to open the app
  const lastNotifResponse = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!isLoaded || !lastNotifResponse) return;
    const data = lastNotifResponse?.notification?.request?.content?.data;
    if (data?.section === 'CALENDAR') {
      setActiveSection('CALENDAR');
      const keysToStop = [];
      if (data.ackKey) keysToStop.push(data.ackKey);
      if (data.eventId) {
        const matchedEv = events.find((e) => e.id === data.eventId);
        const todayAck = matchedEv ? getActiveAlertKeyForToday(matchedEv) : null;
        if (todayAck) keysToStop.push(todayAck);
        if (keysToStop.length > 0) {
          handleAcknowledgeAlert(keysToStop, matchedEv?.title || '');
        }
      }
      Notifications.clearLastNotificationResponseAsync?.().catch(() => {});
    }
  }, [isLoaded, lastNotifResponse, events, handleAcknowledgeAlert]);

  // Startup chime/alert if an event is Today or Tomorrow
  const startupAlertShownRef = useRef(false);
  useEffect(() => {
    if (!isLoaded || startupAlertShownRef.current || events.length === 0) return;
    startupAlertShownRef.current = true;
    const dueNow = events
      .map((ev) => ({ ev, st: computeEventStats(ev) }))
      .filter((x) => x.st.daysUntil === 0 || x.st.daysUntil === 1)
      .sort((a, b) => a.st.daysUntil - b.st.daysUntil);
    if (dueNow.length > 0 && settings.notificationsEnabled !== false) {
      hapticNotify('success');
      const first = dueNow[0];
      showToast(
        `${first.st.daysUntil === 0 ? 'Today' : 'Tomorrow'}: ${first.ev.title}!`
      );
    }
  }, [isLoaded, events, settings.notificationsEnabled, showToast]);

  const handleSaveEvent = useCallback(
    async (savedEv) => {
      setEvents((prev) => {
        const idx = prev.findIndex((x) => x.id === savedEv.id);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = savedEv;
          return next;
        }
        return [savedEv, ...prev];
      });
      await upsertVaultEvent(savedEv);
      // Reset any prior today acknowledgement on save so updated times/dates alert cleanly
      const todayKey = new Date().toISOString().slice(0, 10);
      const localKey = `${savedEv.id}|${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(new Date().getDate()).padStart(2, '0')}`;
      if (acknowledgedAlerts[localKey] || acknowledgedAlerts[`${savedEv.id}|${todayKey}`]) {
        const nextAck = { ...acknowledgedAlerts };
        delete nextAck[localKey];
        delete nextAck[`${savedEv.id}|${todayKey}`];
        setAcknowledgedAlerts(nextAck);
        await saveAcknowledgedAlerts(nextAck);
      }
      showToast(`Saved "${savedEv.title}"`);
    },
    [setEvents, acknowledgedAlerts, showToast]
  );

  const handleDeleteEvent = useCallback(
    async (id) => {
      setEvents((prev) => prev.filter((e) => e.id !== id));
      await deleteVaultEventById(id);
      showToast('Calendar date removed');
    },
    [setEvents, showToast]
  );

  const handleToggleNotifications = useCallback(
    async (enabled) => {
      const next = { ...settings, notificationsEnabled: enabled };
      setSettings(next);
      await saveVaultSettings(next);
      showToast(enabled ? 'Calendar alerts enabled' : 'Calendar alerts muted');
    },
    [settings, setSettings, showToast]
  );

  const handleCopy = useCallback(
    async (text, label = 'Copied', isSecret = false) => {
      if (!text) return;
      try {
        await Clipboard.setStringAsync(String(text));
        hapticTap('light');
        if (isSecret && settings.autoClearClipboard) {
          if (clipboardTimerRef.current) clearTimeout(clipboardTimerRef.current);
          clipboardTimerRef.current = setTimeout(() => {
            Clipboard.setStringAsync('').catch(() => {});
          }, 30000);
          showToast(`${label} copied (clears in 30s)`);
        } else {
          showToast(`${label} copied`);
        }
      } catch (e) {
        showToast('Copy failed');
      }
    },
    [settings.autoClearClipboard, showToast]
  );

  const handleShareItem = useCallback(async (item) => {
    const message = formatShareText(item);
    if (!message) return;
    hapticTap('light');
    try {
      await Share.share({
        title: item.title || 'SecondBrain Vault',
        message
      });
    } catch (e) {}
  }, []);

  const requestUnlock = useCallback(
    (actionCallback) => {
      if (!pinCode || sessionUnlocked) {
        actionCallback && actionCallback();
        return;
      }
      setPinModal({
        visible: true,
        mode: 'verify',
        title: 'Master PIN',
        subtitle: 'Enter passcode to access protected item',
        fullScreen: false,
        onSuccess: () => {
          setPinModal((p) => ({ ...p, visible: false }));
          setSessionUnlocked(true);
          showToast('Unlocked');
          actionCallback && actionCallback();
        }
      });
    },
    [pinCode, sessionUnlocked, showToast]
  );

  const toggleSessionLock = () => {
    hapticTap('light');
    if (!pinCode) {
      promptSetPin();
      return;
    }
    if (sessionUnlocked) {
      setSessionUnlocked(false);
      showToast('Locked');
    } else {
      setPinModal({
        visible: true,
        mode: 'verify',
        title: 'Unlock Session',
        subtitle: 'Enter PIN to unlock passwords & locked notes',
        fullScreen: false,
        onSuccess: () => {
          setPinModal((p) => ({ ...p, visible: false }));
          setSessionUnlocked(true);
          showToast('Unlocked');
        }
      });
    }
  };

  const promptSetPin = () => {
    setSettingsVisible(false);
    setPinModal({
      visible: true,
      mode: 'set',
      title: 'Create Passcode',
      subtitle: 'Protects passwords, private photos, and locked notes',
      fullScreen: false,
      onSuccess: async (newPin) => {
        setPinCode(newPin);
        await saveVaultPin(newPin);
        setPinModal((p) => ({ ...p, visible: false }));
        setSessionUnlocked(true);
        showToast('Passcode saved securely');
      }
    });
  };

  const promptRemovePin = () => {
    setSettingsVisible(false);
    setPinModal({
      visible: true,
      mode: 'verify',
      title: 'Remove Passcode',
      subtitle: 'Enter current PIN to confirm',
      fullScreen: false,
      onSuccess: async () => {
        setPinCode(null);
        await saveVaultPin(null);
        const nextSettings = {
          ...settings,
          lockOnAppOpen: false,
          autoLockOnBackground: false
        };
        setSettings(nextSettings);
        await saveVaultSettings(nextSettings);
        setSessionUnlocked(false);
        setPinModal((p) => ({ ...p, visible: false }));
        showToast('Passcode removed');
      }
    });
  };

  const handleUpdateSettings = async (nextSettings) => {
    setSettings(nextSettings);
    await saveVaultSettings(nextSettings);
  };

  const handleRestoreBackup = async (
    restoredItems,
    restoredExpenses = [],
    restoredEvents = [],
    restoredSavingsGoals = [],
    restoredSavingsEntries = [],
    restoredDebts = []
  ) => {
    setItems(restoredItems);
    await replaceAllVaultItems(restoredItems);
    if (Array.isArray(restoredExpenses)) {
      setExpenses(restoredExpenses);
      await replaceAllExpenses(restoredExpenses);
    }
    if (Array.isArray(restoredEvents)) {
      setEvents(restoredEvents);
      await replaceAllVaultEvents(restoredEvents);
    }
    if (Array.isArray(restoredSavingsGoals)) {
      const safeEntries = Array.isArray(restoredSavingsEntries) ? restoredSavingsEntries : [];
      setSavingsGoals(restoredSavingsGoals);
      setSavingsEntries(safeEntries);
      await replaceAllSavings(restoredSavingsGoals, safeEntries);
    }
    if (Array.isArray(restoredDebts)) {
      setDebts(restoredDebts);
      await replaceAllDebts(restoredDebts);
    }
  };

  const handleClearAllItems = async () => {
    setItems([]);
    setExpenses([]);
    setEvents([]);
    setSavingsGoals([]);
    setSavingsEntries([]);
    setDebts([]);
    setAcknowledgedAlerts({});
    setCompanionState(DEFAULT_COMPANION_STATE);
    setDetailItemId(null);
    clearAllMediaFiles();
    await replaceAllVaultItems([]);
    await clearAllExpenses();
    await clearAllVaultEvents();
    await clearAllSavings();
    await clearAllDebts();
    await saveCompanionState(DEFAULT_COMPANION_STATE);
  };

  const updateCompanionMeta = useCallback(
    async (buildPatch) => {
      const base = { ...DEFAULT_COMPANION_STATE, ...(companionState || {}) };
      const patch = buildPatch(base);
      if (!patch) return null;
      const next = { ...base, ...patch };
      setCompanionState(next);
      await saveCompanionState(next);
      return next;
    },
    [companionState, setCompanionState]
  );

  const handleNurtureCompanion = useCallback(async () => {
    const todayKey = toLocalDateKey(new Date());
    const yesterdayKey = addDaysToDateKey(todayKey, -1);
    const next = await updateCompanionMeta((base) => {
      if (base.lastCheckInKey === todayKey) return null;
      const prevStreak = base.lastCheckInKey === yesterdayKey ? base.streak || 0 : 0;
      const nextStreak = prevStreak + 1;
      return {
        lastCheckInKey: todayKey,
        streak: nextStreak,
        bestStreak: Math.max(base.bestStreak || 0, nextStreak),
        checkInCount: (base.checkInCount || 0) + 1,
        bonusXp: (base.bonusXp || 0) + 30
      };
    });
    if (next) showToast(`Nurtured! +30 XP • ${next.streak}d Streak`);
  }, [updateCompanionMeta, showToast]);

  const handleClaimDailyClear = useCallback(async () => {
    const todayKey = toLocalDateKey(new Date());
    const next = await updateCompanionMeta((base) => {
      if (base.lastDailyClearKey === todayKey) return null;
      return {
        lastDailyClearKey: todayKey,
        bonusXp: (base.bonusXp || 0) + 40
      };
    });
    if (next) showToast('3/3 Daily Clear! +40 XP');
  }, [updateCompanionMeta, showToast]);

  const handleCompleteFocusSession = useCallback(
    async (minutes = 15) => {
      const todayKey = toLocalDateKey(new Date());
      await updateCompanionMeta((base) => ({
        focusMinutesTotal: (base.focusMinutesTotal || 0) + Number(minutes || 0),
        focusSessionsCount: (base.focusSessionsCount || 0) + 1,
        lastFocusDateKey: todayKey,
        bonusXp: (base.bonusXp || 0) + 25
      }));
      showToast(`Focus complete! +25 XP`);
    },
    [updateCompanionMeta, showToast]
  );

  const handleQuizSolved = useCallback(async () => {
    await updateCompanionMeta((base) => ({
      quizSolvedCount: (base.quizSolvedCount || 0) + 1,
      bonusXp: (base.bonusXp || 0) + 15
    }));
    showToast('Correct! +15 XP');
  }, [updateCompanionMeta, showToast]);

  const handleChangeCompanionForm = useCallback(
    async (form) => {
      await updateCompanionMeta(() => ({
        form: form === 'TREE' ? 'TREE' : 'ORB'
      }));
    },
    [updateCompanionMeta]
  );

  const companionProgress = useMemo(
    () =>
      computeCompanionProgress({
        items,
        expenses,
        events,
        savingsGoals,
        savingsEntries,
        hasPin: Boolean(pinCode),
        companionState
      }),
    [items, expenses, events, savingsGoals, savingsEntries, pinCode, companionState]
  );

  const openQuickCapture = (type = 'NOTE') => {
    hapticTap('medium');
    setCaptureItem(null);
    setCaptureType(type);
    setCaptureVisible(true);
  };

  const openEdit = (item) => {
    setCaptureItem(item);
    setCaptureType(item.type);
    setCaptureVisible(true);
  };

  const handleFabPress = () => {
    if (activeSection === 'EXPENSES') {
      hapticTap('medium');
      setExpenseModalTrigger('EXPENSE');
      return;
    }
    if (activeSection === 'SAVINGS') {
      hapticTap('medium');
      setSavingsModalTrigger('SOLO');
      return;
    }
    if (activeSection === 'CALENDAR') {
      hapticTap('medium');
      setCalendarModalTrigger('ANNIVERSARY');
      return;
    }
    if (activeSection === 'COMPANION') {
      if (!companionProgress.checkedInToday) {
        hapticNotify('success');
        handleNurtureCompanion();
        return;
      }
      openQuickCapture('NOTE');
      return;
    }
    const defaultType =
      activeSection !== 'HOME' &&
      activeSection !== 'ANALYTICS' &&
      activeSection !== 'PINNED'
        ? activeSection
        : 'NOTE';
    openQuickCapture(defaultType);
  };

  const activeTodayAlarmsCount = useMemo(() => {
    if (settings.notificationsEnabled === false) return 0;
    const now = new Date();
    return events.reduce((count, ev) => {
      const ackKey = getActiveAlertKeyForToday(ev, now);
      if (ackKey && !acknowledgedAlerts[ackKey]) return count + 1;
      return count;
    }, 0);
  }, [events, acknowledgedAlerts, settings.notificationsEnabled]);

  const activeSectionMeta =
    VAULT_SECTIONS.find((s) => s.id === activeSection) || VAULT_SECTIONS[0];
  const isItemSection =
    activeSection !== 'HOME' &&
    activeSection !== 'EXPENSES' &&
    activeSection !== 'SAVINGS' &&
    activeSection !== 'PARTNER' &&
    activeSection !== 'ANALYTICS' &&
    activeSection !== 'CALENDAR' &&
    activeSection !== 'COMPANION';

  if (!isLoaded) {
    return (
      <View style={styles.loadingContainer}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <Text style={styles.loadingText}>Opening Vault...</Text>
      </View>
    );
  }

  if (isAppLocked && pinCode) {
    return (
      <SafeAreaView
        edges={['top', 'bottom', 'left', 'right']}
        style={styles.appLockedContainer}
      >
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <PinLockModal
          visible={true}
          mode="verify"
          correctPin={pinCode}
          biometricEnabled={Boolean(settings.biometricEnabled)}
          title="Vault Locked"
          subtitle="Enter passcode to continue"
          fullScreen={true}
          onSuccess={() => {
            setIsAppLocked(false);
            setSessionUnlocked(true);
            showToast('Unlocked');
          }}
          onCancel={() => {}}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      edges={['top', 'bottom', 'left', 'right']}
      style={styles.safeArea}
    >
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            SecondBrain
          </Text>
          {pinCode ? (
            <TouchableOpacity
              onPress={toggleSessionLock}
              hitSlop={8}
              style={styles.lockStatusPill}
            >
              <Feather
                name={sessionUnlocked ? 'unlock' : 'lock'}
                size={12}
                color={colors.textSecondary}
              />
            </TouchableOpacity>
          ) : null}
        </View>

        <View style={styles.headerRight}>
          <SectionDropdown
            activeSection={activeSection}
            onSelectSection={handleSelectSection}
            stats={stats}
            expenseBalance={expenseStats.balance}
            savingsTotal={savingsStats.totalSaved}
            partnerPairedLabel={
              partnerPairState
                ? partnerPairState.role === 'HOST'
                  ? 'Host'
                  : 'Paired'
                : 'Optional'
            }
            eventCount={events.length}
            companionLevel={companionProgress.level}
            compact={true}
          />

          {activeTodayAlarmsCount > 0 && (
            <TouchableOpacity
              style={styles.alarmBellBtn}
              onPress={() => {
                hapticTap('light');
                handleSelectSection('CALENDAR');
              }}
              activeOpacity={0.7}
              hitSlop={8}
            >
              <Feather name="bell" size={15} color={colors.warning} />
              <View style={styles.alarmBellDot} />
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={styles.settingsBtn}
            onPress={() => {
              hapticTap('light');
              setSettingsVisible(true);
            }}
            activeOpacity={0.7}
            hitSlop={8}
          >
            <Feather name="settings" size={16} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Main Content Area (sits cleanly above docked bottom bar) */}
      <View style={styles.mainContent}>
        {/* HOME SECTION */}
      {activeSection === 'HOME' && (
        <HomeSection
          items={items}
          expenses={expenses}
          events={events}
          debts={debts}
          savingsGoals={savingsGoals}
          savingsEntries={savingsEntries}
          savingsStats={savingsStats}
          dailyBudgetLimit={Number(settings.dailyBudgetLimit) || 0}
          monthlyBudgetLimit={Number(settings.monthlyBudgetLimit) || 0}
          quickLogPresets={settings.quickLogPresets || DEFAULT_QUICK_PRESETS}
          onQuickLog={handleQuickLog}
          onSaveQuickPresets={handleSaveQuickPresets}
          accountUser={accountUser}
          accountSyncStatus={accountSyncStatus}
          onOpenAccount={() => setAccountModalVisible(true)}
          acknowledgedAlerts={acknowledgedAlerts}
          onAcknowledgeAlert={handleAcknowledgeAlert}
          stats={stats}
          expenseStats={expenseStats}
          companionProgress={companionProgress}
          hasPin={Boolean(pinCode)}
          sessionUnlocked={sessionUnlocked}
          onSelectSection={handleSelectSection}
          onOpenSettings={() => setSettingsVisible(true)}
          onRequestUnlock={requestUnlock}
          onOpenDetail={(it) => setDetailItemId(it.id)}
          onToggleTask={handleToggleTask}
          onTogglePin={handleTogglePin}
          onEdit={openEdit}
          onDelete={handleDeleteItem}
          onCopy={handleCopy}
          onShare={handleShareItem}
        />
      )}

      {/* EXPENSES SECTION */}
      {activeSection === 'EXPENSES' && (
        <ExpensesSection
          expenses={expenses}
          debts={debts}
          savingsStats={savingsStats}
          dailyBudgetLimit={Number(settings.dailyBudgetLimit) || 0}
          monthlyBudgetLimit={Number(settings.monthlyBudgetLimit) || 0}
          quickLogPresets={settings.quickLogPresets || DEFAULT_QUICK_PRESETS}
          onQuickLog={handleQuickLog}
          onSaveQuickPresets={handleSaveQuickPresets}
          onUpdateBudgetLimits={handleUpdateBudgetLimits}
          onOpenTransfer={(fromId = 'CASH', toId = ALKANSYA_GOAL_ID) =>
            setTransferModal({ visible: true, fromId, toId })
          }
          onAddEntry={handleAddExpense}
          onDeleteEntry={handleDeleteExpense}
          onClearAll={handleClearExpenses}
          onSaveDebt={handleSaveDebt}
          onDeleteDebt={handleDeleteDebt}
          onRecordDebtPayment={handleRecordDebtPayment}
          externalModalTrigger={expenseModalTrigger}
          onExternalTriggerHandled={() => setExpenseModalTrigger(null)}
        />
      )}

      {/* SAVINGS & SAVE TOGETHER SECTION */}
      {activeSection === 'SAVINGS' && (
        <SavingsSection
          goals={savingsGoals}
          entries={savingsEntries}
          cloudSyncStatus={cloudSyncStatus}
          onManualSync={() => syncCloudSavingsNow(true)}
          onOpenTransfer={(fromId = 'CASH', toId = ALKANSYA_GOAL_ID) =>
            setTransferModal({ visible: true, fromId, toId })
          }
          onSaveGoal={handleSaveSavingsGoal}
          onDeleteGoal={handleDeleteSavingsGoal}
          onAddEntry={handleAddSavingsEntry}
          onDeleteEntry={handleDeleteSavingsEntry}
          onJoinCloudGoal={handleJoinCloudSavingsGoal}
          onMergeSharedGoal={handleMergeSharedSavingsGoal}
          externalAddTrigger={savingsModalTrigger}
          onExternalTriggerHandled={() => setSavingsModalTrigger(null)}
          incomingSyncToken={incomingSavingsSync}
          onIncomingSyncHandled={() => setIncomingSavingsSync(null)}
          onShowToast={showToast}
        />
      )}

      {/* PARTNER FINANCE HELPER SECTION (OPTIONAL) */}
      {activeSection === 'PARTNER' && (
        <PartnerSection
          pairState={partnerPairState}
          remotePairing={remotePairing}
          recentActions={partnerActions}
          syncStatus={partnerSyncStatus}
          incomingPairCode={incomingPairCode}
          onIncomingPairHandled={() => setIncomingPairCode(null)}
          onCreateHostPairing={handleCreateHostPairing}
          onUpdateHostPermissions={handleUpdateHostPermissions}
          onRevokeHostPairing={handleRevokeHostPairing}
          onJoinAsHelper={handleJoinAsHelper}
          onDisconnectHelper={handleDisconnectHelper}
          onSendRemoteAction={handleSendRemotePartnerAction}
          onRefreshPartner={refreshPartnerSync}
          onShowToast={showToast}
        />
      )}

      {/* ANALYTICS SECTION */}
      {activeSection === 'ANALYTICS' && (
        <AnalyticsSection
          items={items}
          expenses={expenses}
          events={events}
          savingsGoals={savingsGoals}
          savingsEntries={savingsEntries}
          debts={debts}
          monthlyBudgetLimit={Number(settings.monthlyBudgetLimit) || 0}
          stats={stats}
          onSelectSection={handleSelectSection}
          onShowToast={showToast}
        />
      )}

      {/* CALENDAR & MILESTONES SECTION */}
      {activeSection === 'CALENDAR' && (
        <CalendarSection
          events={events}
          acknowledgedAlerts={acknowledgedAlerts}
          onAcknowledgeAlert={handleAcknowledgeAlert}
          onSaveEvent={handleSaveEvent}
          onDeleteEvent={handleDeleteEvent}
          notificationsEnabled={settings.notificationsEnabled !== false}
          onToggleNotifications={handleToggleNotifications}
          externalAddTrigger={calendarModalTrigger}
          onExternalTriggerHandled={() => setCalendarModalTrigger(null)}
          onShowToast={showToast}
        />
      )}

      {/* MONOCHROME COMPANION / VAULT TREE */}
      {activeSection === 'COMPANION' && (
        <CompanionSection
          items={items}
          expenses={expenses}
          events={events}
          savingsGoals={savingsGoals}
          savingsEntries={savingsEntries}
          hasPin={Boolean(pinCode)}
          companionState={companionState}
          onNurtureDaily={handleNurtureCompanion}
          onClaimDailyClear={handleClaimDailyClear}
          onCompleteFocusSession={handleCompleteFocusSession}
          onQuizSolved={handleQuizSolved}
          onToggleTask={handleToggleTask}
          onChangeForm={handleChangeCompanionForm}
          onSelectSection={handleSelectSection}
        />
      )}

      {/* VAULT ITEM SECTIONS */}
      {isItemSection && (
        <>
          <View style={styles.searchContainer}>
            <View style={styles.searchInputWrapper}>
              <Feather
                name="search"
                size={15}
                color={colors.textMuted}
                style={{ marginRight: 8 }}
              />
              <TextInput
                style={styles.searchInput}
                placeholder={`Search ${activeSectionMeta.label.toLowerCase()}...`}
                placeholderTextColor={colors.textMuted}
                value={searchQuery}
                onChangeText={setSearchQuery}
                returnKeyType="search"
              />
              {searchQuery.length > 0 && (
                <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={8}>
                  <Feather name="x" size={15} color={colors.textMuted} />
                </TouchableOpacity>
              )}
            </View>
          </View>

          <FlatList
            ref={vaultListRef}
            data={paginatedVaultList}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => (
              <VaultItemCard
                item={item}
                hasPin={Boolean(pinCode)}
                sessionUnlocked={sessionUnlocked}
                onRequestUnlock={requestUnlock}
                onOpenDetail={(it) => setDetailItemId(it.id)}
                onToggleTask={handleToggleTask}
                onTogglePin={handleTogglePin}
                onEdit={openEdit}
                onDelete={handleDeleteItem}
                onCopy={handleCopy}
                onShare={handleShareItem}
              />
            )}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            ListFooterComponent={
              <PaginationBar
                currentPage={safeVaultPage}
                totalItems={filteredList.length}
                pageSize={VAULT_PAGE_SIZE}
                itemLabel={activeSectionMeta.label.toLowerCase()}
                onPageChange={(nextPage) => {
                  setVaultPage(nextPage);
                  vaultListRef.current?.scrollToOffset?.({ offset: 0, animated: true });
                }}
              />
            }
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <View style={styles.emptyIconBox}>
                  <Feather
                    name={searchQuery ? 'search' : activeSectionMeta.icon}
                    size={22}
                    color={colors.textMuted}
                  />
                </View>
                <Text style={styles.emptyTitle}>
                  {searchQuery
                    ? 'No matching results'
                    : `No ${activeSectionMeta.label.toLowerCase()} yet`}
                </Text>
                <Text style={styles.emptySub}>
                  {searchQuery
                    ? 'Try a different search term.'
                    : activeSection === 'PINNED'
                    ? 'Bookmark any item to pin it here for quick access.'
                    : `Tap + below to create your first ${activeSectionMeta.label.toLowerCase()} entry.`}
                </Text>

                {!searchQuery && activeSection !== 'PINNED' && (
                  <TouchableOpacity
                    style={styles.emptyAddBtn}
                    onPress={() => openQuickCapture(activeSection)}
                    activeOpacity={0.8}
                  >
                    <Feather name="plus" size={14} color={colors.textPrimary} />
                    <Text style={styles.emptyAddBtnText}>
                      Add {activeSectionMeta.label}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            }
          />
        </>
      )}
      </View>

      {/* Docked One-Handed Bottom Bar (customizable 4 slots in Settings) */}
      <View style={styles.bottomBar}>
        {(() => {
          const configuredIds = Array.isArray(settings.bottomTabs)
            ? settings.bottomTabs.filter((id) => VAULT_SECTIONS.some((s) => s.id === id))
            : [];
          const tabIds =
            configuredIds.length === 4 ? configuredIds : DEFAULT_BOTTOM_TABS;
          const resolvedTabs = tabIds.map((id) => {
            const meta = VAULT_SECTIONS.find((s) => s.id === id) || VAULT_SECTIONS[0];
            return {
              id: meta.id,
              label: meta.label,
              icon: meta.icon,
              showDot: meta.id === 'CALENDAR' && activeTodayAlarmsCount > 0
            };
          });
          return [resolvedTabs[0], resolvedTabs[1], null, resolvedTabs[2], resolvedTabs[3]];
        })().map((tab) => {
          if (!tab) {
            return (
              <TouchableOpacity
                key="add-center"
                style={styles.bottomAddBtn}
                onPress={handleFabPress}
                activeOpacity={0.85}
              >
                <Feather name="plus" size={20} color={colors.solidBtnText} />
              </TouchableOpacity>
            );
          }
          const isActive = activeSection === tab.id;
          return (
            <TouchableOpacity
              key={tab.id}
              style={styles.bottomTab}
              onPress={() => {
                hapticTap('light');
                handleSelectSection(tab.id);
              }}
              activeOpacity={0.7}
            >
              <View style={[styles.bottomTabIconWrap, isActive && styles.bottomTabIconWrapActive]}>
                <Feather
                  name={tab.icon}
                  size={17}
                  color={isActive ? colors.textPrimary : colors.textMuted}
                />
                {tab.showDot && <View style={styles.bottomTabDot} />}
              </View>
              <Text
                style={[
                  styles.bottomTabLabel,
                  isActive && styles.bottomTabLabelActive
                ]}
              >
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Toast (with optional 1-tap UNDO action) */}
      {toastText && (
        <Animated.View style={[styles.toastContainer, { opacity: toastFade }]}>
          <Text style={styles.toastText} numberOfLines={1}>
            {toastText}
          </Text>
          {toastUndo && (
            <TouchableOpacity
              style={styles.toastUndoBtn}
              onPress={() => {
                hapticTap('medium');
                const fn = toastUndo.onUndo;
                if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
                setToastText(null);
                setToastUndo(null);
                fn && fn();
              }}
              hitSlop={8}
            >
              <Text style={styles.toastUndoText}>{toastUndo.label}</Text>
            </TouchableOpacity>
          )}
        </Animated.View>
      )}

      {/* Privacy Curtain Overlay */}
      {privacyShield && (
        <View style={styles.privacyCurtain}>
          <Feather name="shield" size={32} color={colors.textPrimary} />
          <Text style={styles.privacyCurtainText}>SecondBrain Vault</Text>
        </View>
      )}

      {/* Full-Screen Item Detail Modal */}
      <ItemDetailModal
        visible={Boolean(activeDetailItem)}
        item={activeDetailItem}
        hasPin={Boolean(pinCode)}
        sessionUnlocked={sessionUnlocked}
        onClose={() => setDetailItemId(null)}
        onEdit={openEdit}
        onDelete={handleDeleteItem}
        onTogglePin={handleTogglePin}
        onToggleTask={handleToggleTask}
        onRequestUnlock={requestUnlock}
        onCopy={handleCopy}
        onShare={handleShareItem}
      />

      {/* Quick Capture / Edit Modal */}
      <QuickCaptureModal
        visible={captureVisible}
        initialItem={captureItem}
        initialType={captureType}
        hasPin={Boolean(pinCode)}
        onSave={handleSaveItem}
        onClose={() => {
          setCaptureVisible(false);
          setCaptureItem(null);
        }}
      />

      {/* PIN Modal */}
      <PinLockModal
        visible={pinModal.visible}
        mode={pinModal.mode}
        correctPin={pinCode}
        biometricEnabled={Boolean(settings.biometricEnabled)}
        title={pinModal.title}
        subtitle={pinModal.subtitle}
        fullScreen={pinModal.fullScreen}
        onSuccess={pinModal.onSuccess}
        onCancel={() => setPinModal((p) => ({ ...p, visible: false }))}
      />

      {/* 1-Tap Transfer Money Modal */}
      <TransferMoneyModal
        visible={transferModal.visible}
        initialFrom={transferModal.fromId}
        initialTo={transferModal.toId}
        cashBalance={expenseStats.balance}
        alkansyaBalance={savingsStats.alkansyaSaved}
        goals={savingsGoals}
        savingsEntries={savingsEntries}
        onTransfer={handleExecuteTransfer}
        onClose={() => setTransferModal((m) => ({ ...m, visible: false }))}
      />

      {/* Settings Modal */}
      <SettingsModal
        visible={settingsVisible}
        onClose={() => setSettingsVisible(false)}
        pinCode={pinCode}
        settings={settings}
        accountUser={accountUser}
        accountSyncStatus={accountSyncStatus}
        onOpenAccount={() => {
          setSettingsVisible(false);
          setTimeout(() => setAccountModalVisible(true), 120);
        }}
        onUpdateSettings={handleUpdateSettings}
        onRequestSetPin={promptSetPin}
        onRequestRemovePin={promptRemovePin}
        items={items}
        expenses={expenses}
        events={events}
        savingsGoals={savingsGoals}
        savingsEntries={savingsEntries}
        debts={debts}
        onRestoreBackup={handleRestoreBackup}
        onClearAllItems={handleClearAllItems}
        onShowToast={showToast}
      />

      {/* Optional Account & Cloud Sync Modal */}
      <AccountModal
        visible={accountModalVisible}
        onClose={() => setAccountModalVisible(false)}
        accountUser={accountUser}
        syncStatus={accountSyncStatus}
        lastSyncedAt={accountLastSyncedAt}
        syncError={accountSyncError}
        missingTable={accountMissingTable}
        localCounts={localAccountCounts}
        pendingConflict={accountPendingConflict}
        onSignUp={handleAccountSignUp}
        onSignIn={handleAccountSignIn}
        onResolveConflict={handleResolveAccountConflict}
        onManualSync={() => uploadCurrentAccountSnapshot(accountUser, null, true)}
        onRestoreFromCloud={handleRestoreFromCloud}
        onSignOut={handleAccountSignOut}
        onShowToast={showToast}
      />
    </SafeAreaView>
  );
}

const makeStyles = (colors) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.background
    },
    loadingContainer: {
      flex: 1,
      backgroundColor: colors.background,
      alignItems: 'center',
      justifyContent: 'center'
    },
    loadingText: {
      fontSize: 14,
      color: colors.textMuted
    },
    appLockedContainer: {
      flex: 1,
      backgroundColor: colors.background
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      paddingTop: 10,
      paddingBottom: 10,
      gap: 8,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border
    },
    headerLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      flexShrink: 1
    },
    headerTitle: {
      fontSize: 20,
      fontWeight: '800',
      color: colors.textPrimary,
      letterSpacing: -0.5
    },
    lockStatusPill: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      width: 28,
      height: 28,
      borderRadius: 14
    },
    mainContent: {
      flex: 1
    },
    headerRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8
    },
    alarmBellBtn: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.warning,
      alignItems: 'center',
      justifyContent: 'center'
    },
    alarmBellDot: {
      position: 'absolute',
      top: 7,
      right: 8,
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: colors.warning
    },
    settingsBtn: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center'
    },
    searchContainer: {
      paddingHorizontal: 20,
      paddingTop: 2,
      paddingBottom: 8
    },
    searchInputWrapper: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: Platform.OS === 'ios' ? 10 : 8
    },
    searchInput: {
      flex: 1,
      color: colors.textPrimary,
      fontSize: 14
    },
    listContent: {
      paddingHorizontal: 20,
      paddingTop: 4,
      paddingBottom: 28
    },
    emptyContainer: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 64,
      paddingHorizontal: 24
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
      marginBottom: 14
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
      marginBottom: 20,
      maxWidth: 270
    },
    emptyAddBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.borderHover,
      borderRadius: 9,
      paddingHorizontal: 16,
      paddingVertical: 9
    },
    emptyAddBtnText: {
      color: colors.textPrimary,
      fontSize: 13,
      fontWeight: '600'
    },
    bottomBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-around',
      backgroundColor: colors.surface,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      paddingTop: 8,
      paddingBottom: 8,
      paddingHorizontal: 10
    },
    bottomTab: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 3,
      paddingVertical: 2
    },
    bottomTabIconWrap: {
      paddingHorizontal: 14,
      paddingVertical: 5,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center'
    },
    bottomTabIconWrapActive: {
      backgroundColor: colors.activeTabBg
    },
    bottomTabLabel: {
      fontSize: 10.5,
      fontWeight: '600',
      color: colors.textMuted
    },
    bottomTabLabelActive: {
      color: colors.textPrimary,
      fontWeight: '700'
    },
    bottomTabDot: {
      position: 'absolute',
      top: 3,
      right: 10,
      width: 7,
      height: 7,
      borderRadius: 3.5,
      backgroundColor: colors.warning,
      borderWidth: 1.5,
      borderColor: colors.surface
    },
    bottomAddBtn: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: colors.solidBtnBg,
      alignItems: 'center',
      justifyContent: 'center',
      marginHorizontal: 6,
      elevation: 3,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.22,
      shadowRadius: 4
    },
    toastContainer: {
      position: 'absolute',
      bottom: Platform.OS === 'ios' ? 92 : 84,
      alignSelf: 'center',
      maxWidth: '90%',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.borderHover,
      borderRadius: 18,
      paddingHorizontal: 14,
      paddingVertical: 8
    },
    toastText: {
      color: colors.textPrimary,
      fontSize: 12,
      fontWeight: '600',
      flexShrink: 1
    },
    toastUndoBtn: {
      backgroundColor: colors.solidBtnBg,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 10
    },
    toastUndoText: {
      color: colors.solidBtnText,
      fontSize: 10.5,
      fontWeight: '800',
      letterSpacing: 0.6
    },
    privacyCurtain: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: colors.background,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 12,
      zIndex: 999
    },
    privacyCurtainText: {
      color: colors.textPrimary,
      fontSize: 16,
      fontWeight: '700',
      letterSpacing: 0.5
    }
  });
