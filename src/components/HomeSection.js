// ============================================================================
// src/components/HomeSection.js — App Guide + Instant Global Search
// ============================================================================

import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Platform,
  LayoutAnimation,
  UIManager
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../theme/colors';
import PulseDot from './PulseDot';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}
import {
  formatPeso,
  formatDate,
  filterItems,
  computeEventStats,
  formatEventDateLabel,
  getActiveAlertKeyForToday,
  hapticTap
} from '../utils/helpers';
import VaultItemCard from './VaultItemCard';
import PaginationBar from './PaginationBar';
import SafeToSpendCard from './SafeToSpendCard';
import QuickLogStrip from './QuickLogStrip';
import { computeSavingsGoalStats } from '../utils/savingsSync';

const SEARCH_PAGE_SIZE = 8;

const FEATURE_GUIDE = [
  {
    id: 'CALENDAR',
    title: 'Calendar & Milestones',
    icon: 'calendar',
    summary:
      'Save birthdays, monthsaries (e.g. every 28th), anniversaries, and important dates with live age/duration tracking and reminder alerts.'
  },
  {
    id: 'COMPANION',
    title: 'Vault Tree & Focus Orb',
    icon: 'aperture',
    summary:
      'A calm monochrome companion powered by every section you use — check in daily for streaks and bonus Celebration XP on special dates.'
  },
  {
    id: 'EXPENSES',
    title: 'Expenses & Cash',
    icon: 'credit-card',
    summary:
      'Add your current cash on hand (e.g. ₱2,000) and log daily spending like ₱20 pamasahe with automatic deduction and date tracking.'
  },
  {
    id: 'SAVINGS',
    title: 'Savings (Alkansya & Goals)',
    icon: 'target',
    summary:
      'Keep an offline Alkansya piggy bank separate from buying Goals — plus optional Save Together with automatic real-time partner sync via a short invite code.'
  },
  {
    id: 'PARTNER',
    title: 'Partner Finance Helper (Optional)',
    icon: 'users',
    summary:
      'Optionally pair with your partner so they can help log your Expenses, Budget Limits & Savings remotely — while Notes, Passwords & Photos stay 100% private.'
  },
  {
    id: 'ANALYTICS',
    title: 'Spending Analytics',
    icon: 'bar-chart-2',
    summary:
      'Visual breakdown of your cash flow, daily spending trends, top categories, and vault usage across 7 days, 30 days, or any picked date.'
  },
  {
    id: 'NOTE',
    title: 'Notes & Private Photos',
    icon: 'file-text',
    summary:
      'Write personal notes or store sensitive ID photos and receipts privately, with 1-tap sharing to Messenger/Viber.'
  },
  {
    id: 'VOICE',
    title: 'Offline Voice Memos',
    icon: 'mic',
    summary:
      'Record quick voice notes in one tap whenever typing is inconvenient, stored offline directly on your phone.'
  },
  {
    id: 'PASSWORD',
    title: 'Password Vault',
    icon: 'lock',
    summary:
      'Keep logins masked behind your hardware-backed 4-digit PIN & biometrics, with a built-in password generator.'
  },
  {
    id: 'CHECKLIST',
    title: 'Tasks & Checklists',
    icon: 'check-square',
    summary:
      'Track daily errands, grocery runs, or goals with live progress bars and 1-tap list sharing.'
  },
  {
    id: 'LINK',
    title: 'Saved Links',
    icon: 'link-2',
    summary:
      'Save Facebook videos, TikToks, YouTube tutorials, or articles to watch and read later — plus 1-tap sharing.'
  },
  {
    id: 'PINNED',
    title: 'Pinned',
    icon: 'bookmark',
    summary:
      'Quick access to all items you bookmarked across Notes, Passwords, Tasks, Voice, and Links.'
  }
];

export default function HomeSection({
  items = [],
  expenses = [],
  events = [],
  debts = [],
  savingsGoals = [],
  savingsEntries = [],
  savingsStats = { totalSaved: 0, goalCount: 0 },
  dailyBudgetLimit = 0,
  monthlyBudgetLimit = 0,
  quickLogPresets,
  onQuickLog,
  onSaveQuickPresets,
  accountUser = null,
  accountSyncStatus = 'idle',
  onOpenAccount,
  acknowledgedAlerts = {},
  onAcknowledgeAlert,
  stats,
  expenseStats,
  companionProgress,
  hasPin,
  sessionUnlocked,
  onSelectSection,
  onOpenSettings,
  onRequestUnlock,
  onOpenDetail,
  onToggleTask,
  onTogglePin,
  onEdit,
  onDelete,
  onCopy,
  onShare
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [globalQuery, setGlobalQuery] = useState('');
  const [searchPage, setSearchPage] = useState(1);
  const scrollRef = useRef(null);
  const [welcomeExpanded, setWelcomeExpanded] = useState(
    () => items.length + expenses.length + events.length === 0
  );

  const matchingItems = useMemo(() => {
    if (!globalQuery.trim()) return [];
    return filterItems(items, { query: globalQuery, category: 'HOME' });
  }, [items, globalQuery]);

  const matchingExpenses = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    if (!q) return [];
    return expenses.filter((e) => {
      const hay = `${e.title} ${e.category}`.toLowerCase();
      return q.split(/\s+/).every((w) => hay.includes(w));
    });
  }, [expenses, globalQuery]);

  const matchingEvents = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    if (!q) return [];
    return events.filter((ev) => {
      const hay = `${ev.title} ${ev.type} ${ev.note || ''} ${formatEventDateLabel(ev)}`.toLowerCase();
      return q.split(/\s+/).every((w) => hay.includes(w));
    });
  }, [events, globalQuery]);

  const matchingSavings = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    if (!q) return [];
    return savingsGoals.filter((g) => {
      const hay = `${g.title} ${g.category || ''} ${g.ownerName || ''} ${g.partnerName || ''} ${g.note || ''}`.toLowerCase();
      return q.split(/\s+/).every((w) => hay.includes(w));
    });
  }, [savingsGoals, globalQuery]);

  const combinedSearchResults = useMemo(() => {
    return [
      ...matchingEvents.map((ev) => ({ kind: 'EVENT', key: `ev_${ev.id}`, data: ev })),
      ...matchingSavings.map((sg) => ({ kind: 'SAVING', key: `sg_${sg.id}`, data: sg })),
      ...matchingItems.map((it) => ({ kind: 'ITEM', key: `it_${it.id}`, data: it })),
      ...matchingExpenses.map((ex) => ({ kind: 'EXPENSE', key: `ex_${ex.id}`, data: ex }))
    ];
  }, [matchingEvents, matchingSavings, matchingItems, matchingExpenses]);

  const searchTotalPages = Math.max(
    1,
    Math.ceil(combinedSearchResults.length / SEARCH_PAGE_SIZE)
  );
  const safeSearchPage = Math.min(searchPage, searchTotalPages);

  useEffect(() => {
    setSearchPage(1);
  }, [globalQuery]);

  useEffect(() => {
    if (searchPage > searchTotalPages) setSearchPage(searchTotalPages);
  }, [searchPage, searchTotalPages]);

  const paginatedSearchSlice = useMemo(() => {
    const start = (safeSearchPage - 1) * SEARCH_PAGE_SIZE;
    return combinedSearchResults.slice(start, start + SEARCH_PAGE_SIZE);
  }, [combinedSearchResults, safeSearchPage]);

  const pageEvents = useMemo(
    () => paginatedSearchSlice.filter((r) => r.kind === 'EVENT').map((r) => r.data),
    [paginatedSearchSlice]
  );
  const pageSavings = useMemo(
    () => paginatedSearchSlice.filter((r) => r.kind === 'SAVING').map((r) => r.data),
    [paginatedSearchSlice]
  );
  const pageItems = useMemo(
    () => paginatedSearchSlice.filter((r) => r.kind === 'ITEM').map((r) => r.data),
    [paginatedSearchSlice]
  );
  const pageExpenses = useMemo(
    () => paginatedSearchSlice.filter((r) => r.kind === 'EXPENSE').map((r) => r.data),
    [paginatedSearchSlice]
  );

  const upcomingEvents = useMemo(() => {
    return events
      .map((ev) => ({ ...ev, evStats: computeEventStats(ev) }))
      .filter((ev) => ev.evStats.daysUntil !== null && ev.evStats.daysUntil <= 7)
      .sort((a, b) => a.evStats.daysUntil - b.evStats.daysUntil);
  }, [events]);

  const nextAnyEvent = useMemo(() => {
    const withDays = events
      .map((ev) => ({ ...ev, evStats: computeEventStats(ev) }))
      .filter((ev) => ev.evStats.daysUntil !== null)
      .sort((a, b) => a.evStats.daysUntil - b.evStats.daysUntil);
    return withDays[0] || null;
  }, [events]);

  const taskStats = useMemo(() => {
    const lists = items.filter((i) => i.type === 'CHECKLIST');
    let totalTasks = 0;
    let doneTasks = 0;
    for (const l of lists) {
      const ch = l.checklist || [];
      totalTasks += ch.length;
      doneTasks += ch.filter((c) => c.done).length;
    }
    return { lists: lists.length, totalTasks, doneTasks, openTasks: totalTasks - doneTasks };
  }, [items]);

  function getCountLabel(id) {
    if (id === 'CALENDAR') return `${events.length || 0}`;
    if (id === 'COMPANION') return companionProgress ? `Lv ${companionProgress.level}` : 'Lv 1';
    if (id === 'EXPENSES') return formatPeso(expenseStats.balance);
    if (id === 'SAVINGS') return formatPeso(savingsStats?.totalSaved || 0);
    if (id === 'ANALYTICS') return formatPeso(expenseStats.totalSpent);
    if (id === 'NOTE') return `${stats.notes || 0}`;
    if (id === 'VOICE') return `${stats.voiceMemos || 0}`;
    if (id === 'PASSWORD') return `${stats.passwords || 0}`;
    if (id === 'CHECKLIST') return `${stats.checklists || 0}`;
    if (id === 'LINK') return `${stats.links || 0}`;
    if (id === 'PINNED') return `${stats.pinned || 0}`;
    return '';
  }

  const isSearching = globalQuery.trim().length > 0;

  function toggleWelcome() {
    hapticTap('light');
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setWelcomeExpanded((v) => !v);
  }

  return (
    <View style={styles.container}>
      {/* Global Search Bar */}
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
            placeholder="Global search (notes, passwords, links, expenses)..."
            placeholderTextColor={colors.textMuted}
            value={globalQuery}
            onChangeText={setGlobalQuery}
            returnKeyType="search"
          />
          {isSearching && (
            <TouchableOpacity onPress={() => setGlobalQuery('')} hitSlop={8}>
              <Feather name="x" size={15} color={colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {isSearching ? (
          <>
            <View style={styles.resultsHeader}>
              <Text style={styles.sectionHeading}>
                GLOBAL RESULTS ({combinedSearchResults.length})
              </Text>
              <TouchableOpacity onPress={() => setGlobalQuery('')}>
                <Text style={styles.clearLink}>Clear</Text>
              </TouchableOpacity>
            </View>

            {combinedSearchResults.length === 0 ? (
              <View style={styles.noResultsBox}>
                <Feather name="search" size={22} color={colors.textMuted} />
                <Text style={styles.noResultsTitle}>Nothing matched "{globalQuery}"</Text>
                <Text style={styles.noResultsSub}>
                  Try another keyword across your notes, links, tasks, passwords, calendar, or expenses.
                </Text>
              </View>
            ) : (
              <>
                {pageEvents.length > 0 && (
                  <View style={{ marginBottom: 8 }}>
                    <Text style={styles.sectionHeading}>MATCHING CALENDAR DATES</Text>
                    {pageEvents.map((ev) => {
                      const st = computeEventStats(ev);
                      return (
                        <TouchableOpacity
                          key={ev.id}
                          style={styles.expResultRow}
                          onPress={() => onSelectSection('CALENDAR')}
                          activeOpacity={0.75}
                        >
                          <View style={styles.expIconBox}>
                            <Feather name="calendar" size={14} color={colors.textSecondary} />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.expTitle}>{ev.title}</Text>
                            <Text style={styles.expMeta}>
                              {formatEventDateLabel(ev)} • {st.primaryHeadline}
                            </Text>
                          </View>
                          {st.countdownLabel ? (
                            <Text style={styles.expAmount}>{st.countdownLabel}</Text>
                          ) : null}
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}
                {pageSavings.length > 0 && (
                  <View style={{ marginBottom: 8 }}>
                    <Text style={styles.sectionHeading}>MATCHING SAVINGS GOALS</Text>
                    {pageSavings.map((goal) => {
                      const st = computeSavingsGoalStats(goal, savingsEntries);
                      return (
                        <TouchableOpacity
                          key={goal.id}
                          style={styles.expResultRow}
                          onPress={() => onSelectSection('SAVINGS')}
                          activeOpacity={0.75}
                        >
                          <View style={styles.expIconBox}>
                            <Feather
                              name={goal.mode === 'TOGETHER' ? 'users' : 'target'}
                              size={14}
                              color={colors.textSecondary}
                            />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.expTitle}>{goal.title}</Text>
                            <Text style={styles.expMeta}>
                              {goal.mode === 'TOGETHER' ? 'Save Together' : 'Solo'} • {st.progressPct}% of {formatPeso(goal.targetAmount)}
                            </Text>
                          </View>
                          <Text style={[styles.expAmount, { color: colors.success }]}>
                            {formatPeso(st.savedAmount)}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}
                {pageItems.map((item) => (
                  <VaultItemCard
                    key={item.id}
                    item={item}
                    hasPin={hasPin}
                    sessionUnlocked={sessionUnlocked}
                    onRequestUnlock={onRequestUnlock}
                    onOpenDetail={onOpenDetail}
                    onToggleTask={onToggleTask}
                    onTogglePin={onTogglePin}
                    onEdit={onEdit}
                    onDelete={onDelete}
                    onCopy={onCopy}
                    onShare={onShare}
                  />
                ))}

                {pageExpenses.length > 0 && (
                  <View style={{ marginTop: 6 }}>
                    <Text style={styles.sectionHeading}>MATCHING EXPENSES & CASH</Text>
                    {pageExpenses.map((exp) => {
                      const isCashIn = exp.kind === 'CASH_IN';
                      return (
                        <TouchableOpacity
                          key={exp.id}
                          style={styles.expResultRow}
                          onPress={() => onSelectSection('EXPENSES')}
                          activeOpacity={0.75}
                        >
                          <View style={styles.expIconBox}>
                            <Feather
                              name={isCashIn ? 'arrow-down-left' : 'arrow-up-right'}
                              size={14}
                              color={isCashIn ? colors.success : colors.textSecondary}
                            />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.expTitle}>{exp.title}</Text>
                            <Text style={styles.expMeta}>
                              {exp.category ? `${exp.category} • ` : ''}
                              {formatDate(exp.createdAt)}
                            </Text>
                          </View>
                          <Text
                            style={[
                              styles.expAmount,
                              isCashIn && { color: colors.success }
                            ]}
                          >
                            {isCashIn ? '+' : '-'}
                            {formatPeso(exp.amount)}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}

                <PaginationBar
                  currentPage={safeSearchPage}
                  totalItems={combinedSearchResults.length}
                  pageSize={SEARCH_PAGE_SIZE}
                  itemLabel="results"
                  onPageChange={(nextPage) => {
                    setSearchPage(nextPage);
                    scrollRef.current?.scrollTo?.({ y: 0, animated: true });
                  }}
                />
              </>
            )}
          </>
        ) : (
          <>
            {welcomeExpanded ? (
              <View style={styles.heroCard}>
                <View style={styles.heroHeaderRow}>
                  <View style={styles.heroTag}>
                    <Feather name="shield" size={11} color={colors.textSecondary} />
                    <Text style={styles.heroTagText}>100% OFFLINE • STANDALONE</Text>
                  </View>

                  <TouchableOpacity
                    style={styles.heroToggleBtn}
                    onPress={toggleWelcome}
                    hitSlop={8}
                  >
                    <Text style={styles.heroToggleText}>Hide</Text>
                    <Feather name="chevron-up" size={12} color={colors.textMuted} />
                  </TouchableOpacity>
                </View>

                <Text style={styles.heroTitle}>Welcome to SecondBrain Vault</Text>
                <Text style={styles.heroBody}>
                  Your private personal space on your phone — built so you never have to
                  message yourself links, notes, or reminders again. Everything stays offline
                  in local device storage with zero cloud tracking.
                </Text>
              </View>
            ) : (
              <TouchableOpacity
                style={styles.heroCompactBar}
                onPress={toggleWelcome}
                activeOpacity={0.75}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <PulseDot color={colors.success} size={6} active={true} />
                  <Text style={styles.heroTagText}>100% OFFLINE VAULT</Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Text style={styles.heroToggleText}>About</Text>
                  <Feather name="chevron-down" size={13} color={colors.textMuted} />
                </View>
              </TouchableOpacity>
            )}

            {upcomingEvents.length > 0 && (() => {
              const first = upcomingEvents[0];
              const ackKey = getActiveAlertKeyForToday(first);
              const isAlarmActive = Boolean(ackKey && !acknowledgedAlerts[ackKey]);
              return (
                <TouchableOpacity
                  style={[
                    styles.snapshotCard,
                    {
                      marginBottom: 14,
                      backgroundColor: isAlarmActive ? colors.warningTint : colors.surface,
                      borderColor: isAlarmActive ? colors.warningBorder : colors.borderHover
                    }
                  ]}
                  onPress={() => {
                    hapticTap('light');
                    onSelectSection('CALENDAR');
                  }}
                  activeOpacity={0.75}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                    {isAlarmActive && (
                      <PulseDot color={colors.warning} size={6} active={true} />
                    )}
                    <Text style={[styles.snapshotLabel, { color: colors.warning, marginBottom: 0 }]}>
                      UPCOMING MILESTONE ({first.evStats.countdownLabel})
                    </Text>
                  </View>
                  <Text style={styles.snapshotValue} numberOfLines={1}>
                    {first.title}
                  </Text>
                  <Text style={styles.snapshotHint}>
                    {first.evStats.primaryHeadline}
                    {isAlarmActive
                      ? ' · Hourly alarm active'
                      : upcomingEvents.length > 1
                      ? ` · +${upcomingEvents.length - 1} more soon ›`
                      : ' · Open Calendar ›'}
                  </Text>
                  {isAlarmActive && onAcknowledgeAlert && (
                    <TouchableOpacity
                      style={{
                        marginTop: 10,
                        backgroundColor: colors.solidBtnBg,
                        paddingVertical: 8,
                        borderRadius: 8,
                        alignItems: 'center'
                      }}
                      onPress={() => {
                        hapticTap('medium');
                        onAcknowledgeAlert(ackKey, first.title);
                      }}
                    >
                      <Text style={{ color: colors.solidBtnText, fontSize: 12, fontWeight: '800' }}>
                        Got It — Stop Hourly Alarm ✓
                      </Text>
                    </TouchableOpacity>
                  )}
                </TouchableOpacity>
              );
            })()}

            {/* Optional Cloud Account Sync Bar */}
            {onOpenAccount && (
              <TouchableOpacity
                style={styles.heroCompactBar}
                onPress={() => {
                  hapticTap('light');
                  onOpenAccount();
                }}
                activeOpacity={0.75}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                  <PulseDot
                    color={
                      accountUser
                        ? accountSyncStatus === 'synced'
                          ? colors.success
                          : accountSyncStatus === 'syncing'
                          ? colors.warning
                          : colors.textMuted
                        : colors.textMuted
                    }
                    size={6}
                    active={Boolean(accountUser && accountSyncStatus === 'synced')}
                  />
                  <Text style={styles.heroTagText} numberOfLines={1}>
                    {accountUser
                      ? `${accountUser.displayName || accountUser.email} • ${
                          accountSyncStatus === 'synced'
                            ? 'CLOUD SYNCED'
                            : accountSyncStatus === 'syncing'
                            ? 'SYNCING...'
                            : 'CLOUD ACCOUNT'
                        }`
                      : 'OPTIONAL: SAVE DATA TO ACCOUNT'}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Text style={styles.heroToggleText}>
                    {accountUser ? 'Manage' : 'Sign In'}
                  </Text>
                  <Feather name="chevron-right" size={13} color={colors.textMuted} />
                </View>
              </TouchableOpacity>
            )}

            {/* Minimal Net Worth & Daily Safe-to-Spend Summary */}
            <SafeToSpendCard
              expenses={expenses}
              expenseStats={expenseStats}
              savingsStats={savingsStats}
              debts={debts}
              dailyBudgetLimit={dailyBudgetLimit}
              monthlyBudgetLimit={monthlyBudgetLimit}
              onSelectSection={onSelectSection}
            />

            {/* Flexible Quick-Log Presets (Tap to enter your exact amount!) */}
            {onQuickLog && (
              <QuickLogStrip
                presets={quickLogPresets}
                onQuickLog={onQuickLog}
                onSavePresets={onSaveQuickPresets}
              />
            )}

            <View style={styles.snapshotGrid}>
              <View style={styles.snapshotRow}>
                <TouchableOpacity
                  style={styles.snapshotCard}
                  onPress={() => {
                    hapticTap('light');
                    onSelectSection('EXPENSES');
                  }}
                  activeOpacity={0.75}
                >
                  <Text style={styles.snapshotLabel}>CASH ON HAND</Text>
                  <Text
                    style={[
                      styles.snapshotValue,
                      expenseStats.balance < 0 && { color: colors.danger }
                    ]}
                    numberOfLines={1}
                  >
                    {formatPeso(expenseStats.balance)}
                  </Text>
                  <Text style={styles.snapshotHint}>Open Expenses ›</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.snapshotCard}
                  onPress={() => {
                    hapticTap('light');
                    onSelectSection('CALENDAR');
                  }}
                  activeOpacity={0.75}
                >
                  <Text style={styles.snapshotLabel}>NEXT MILESTONE</Text>
                  <Text style={styles.snapshotValue} numberOfLines={1}>
                    {nextAnyEvent ? nextAnyEvent.evStats.countdownLabel : `${events.length} Dates`}
                  </Text>
                  <Text style={styles.snapshotHint} numberOfLines={1}>
                    {nextAnyEvent ? nextAnyEvent.title : 'Add Birthday / Date ›'}
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.snapshotRow}>
                <TouchableOpacity
                  style={styles.snapshotCard}
                  onPress={() => {
                    hapticTap('light');
                    onSelectSection('CHECKLIST');
                  }}
                  activeOpacity={0.75}
                >
                  <Text style={styles.snapshotLabel}>OPEN TASKS</Text>
                  <Text style={styles.snapshotValue} numberOfLines={1}>
                    {taskStats.totalTasks > 0
                      ? `${taskStats.doneTasks}/${taskStats.totalTasks} Done`
                      : `${taskStats.lists} Lists`}
                  </Text>
                  {taskStats.totalTasks > 0 && (
                    <View style={styles.miniProgressTrack}>
                      <View
                        style={[
                          styles.miniProgressFill,
                          {
                            width: `${Math.round(
                              (taskStats.doneTasks / Math.max(1, taskStats.totalTasks)) * 100
                            )}%`
                          }
                        ]}
                      />
                    </View>
                  )}
                  <Text style={styles.snapshotHint} numberOfLines={1}>
                    {taskStats.openTasks > 0
                      ? `${taskStats.openTasks} remaining ›`
                      : 'Open Tasks ›'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.snapshotCard}
                  onPress={() => {
                    hapticTap('light');
                    onOpenSettings();
                  }}
                  activeOpacity={0.75}
                >
                  <Text style={styles.snapshotLabel}>VAULT STATUS</Text>
                  <Text style={styles.snapshotValue}>{stats.total} Saved</Text>
                  <Text style={styles.snapshotHint}>
                    {hasPin ? 'PIN Protected ›' : 'Set 4-Digit PIN ›'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            <Text style={styles.sectionHeading}>WHAT THIS APP CAN DO</Text>

            <View style={styles.guideList}>
              {FEATURE_GUIDE.map((item, idx) => (
                <TouchableOpacity
                  key={item.id}
                  style={[styles.guideRow, idx > 0 && styles.guideRowBorder]}
                  onPress={() => {
                    hapticTap('light');
                    onSelectSection(item.id);
                  }}
                  activeOpacity={0.7}
                >
                  <View style={styles.guideIconBox}>
                    <Feather name={item.icon} size={16} color={colors.textPrimary} />
                  </View>

                  <View style={{ flex: 1 }}>
                    <View style={styles.guideTitleRow}>
                      <Text style={styles.guideTitle}>{item.title}</Text>
                      <Text style={styles.guideCount}>{getCountLabel(item.id)}</Text>
                    </View>
                    <Text style={styles.guideSummary}>{item.summary}</Text>
                  </View>

                  <Feather name="chevron-right" size={16} color={colors.textMuted} />
                </TouchableOpacity>
              ))}
            </View>

            <View style={styles.footerNote}>
              <Feather name="database" size={13} color={colors.textMuted} />
              <Text style={styles.footerNoteText}>
                Saved locally via SQLite & SecureStore. Use Global Search above or the
                Sections dropdown to jump anywhere.
              </Text>
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const makeStyles = (colors) =>
  StyleSheet.create({
    container: {
      flex: 1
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
      fontSize: 13.5
    },
    scroll: {
      flex: 1
    },
    content: {
      paddingHorizontal: 20,
      paddingTop: 4,
      paddingBottom: 28
    },
    resultsHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 8
    },
    clearLink: {
      fontSize: 12,
      color: colors.textSecondary,
      fontWeight: '600',
      marginBottom: 10
    },
    noResultsBox: {
      alignItems: 'center',
      paddingVertical: 50,
      paddingHorizontal: 20,
      gap: 8
    },
    noResultsTitle: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.textPrimary
    },
    noResultsSub: {
      fontSize: 12.5,
      color: colors.textMuted,
      textAlign: 'center',
      lineHeight: 18
    },
    expResultRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      padding: 12,
      marginBottom: 8,
      gap: 10
    },
    expIconBox: {
      width: 32,
      height: 32,
      borderRadius: 8,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center'
    },
    expTitle: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.textPrimary
    },
    expMeta: {
      fontSize: 11,
      color: colors.textMuted
    },
    expAmount: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.textPrimary
    },
    heroCard: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 16,
      padding: 18,
      marginBottom: 14
    },
    heroHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 12
    },
    heroCompactBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 11,
      paddingHorizontal: 12,
      paddingVertical: 9,
      marginBottom: 12
    },
    heroToggleBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3
    },
    heroToggleText: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.textMuted
    },
    heroTag: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: 5,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 6,
      paddingHorizontal: 8,
      paddingVertical: 3
    },
    heroTagText: {
      fontSize: 10,
      fontWeight: '700',
      color: colors.textSecondary,
      letterSpacing: 0.7
    },
    heroTitle: {
      fontSize: 20,
      fontWeight: '800',
      color: colors.textPrimary,
      letterSpacing: -0.3,
      marginBottom: 8
    },
    heroBody: {
      fontSize: 13.5,
      color: colors.textSecondary,
      lineHeight: 20
    },
    snapshotGrid: {
      gap: 10,
      marginBottom: 20
    },
    snapshotRow: {
      flexDirection: 'row',
      gap: 10
    },
    snapshotCard: {
      flex: 1,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 14,
      padding: 13
    },
    snapshotLabel: {
      fontSize: 10,
      fontWeight: '700',
      color: colors.textMuted,
      letterSpacing: 0.7,
      marginBottom: 5
    },
    snapshotValue: {
      fontSize: 18,
      fontWeight: '800',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
      letterSpacing: -0.3,
      marginBottom: 4
    },
    miniProgressTrack: {
      height: 3,
      backgroundColor: colors.surfaceSubtle,
      borderRadius: 1.5,
      overflow: 'hidden',
      marginTop: 2,
      marginBottom: 5
    },
    miniProgressFill: {
      height: '100%',
      backgroundColor: colors.textPrimary,
      borderRadius: 1.5
    },
    snapshotHint: {
      fontSize: 11,
      color: colors.textSecondary,
      fontWeight: '600'
    },
    sectionHeading: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.textMuted,
      letterSpacing: 0.8,
      marginBottom: 10
    },
    guideList: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 16,
      overflow: 'hidden',
      marginBottom: 18
    },
    guideRow: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: 14,
      gap: 12
    },
    guideRowBorder: {
      borderTopWidth: 1,
      borderTopColor: colors.border
    },
    guideIconBox: {
      width: 36,
      height: 36,
      borderRadius: 10,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
      alignSelf: 'flex-start',
      marginTop: 2
    },
    guideTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 3
    },
    guideTitle: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.textPrimary
    },
    guideCount: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textMuted
    },
    guideSummary: {
      fontSize: 12.5,
      color: colors.textSecondary,
      lineHeight: 18
    },
    footerNote: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 6
    },
    footerNoteText: {
      flex: 1,
      fontSize: 11.5,
      color: colors.textMuted,
      lineHeight: 16
    }
  });
