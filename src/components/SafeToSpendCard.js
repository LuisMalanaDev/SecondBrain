// ============================================================================
// src/components/SafeToSpendCard.js
// Minimal Monochrome Net Worth & Daily Safe-to-Spend Summary Card
// Connects Cash on Hand, Alkansya, Savings Goals, Utang & Budget Limits
// ============================================================================

import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
  LayoutAnimation,
  UIManager
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../theme/colors';
import { formatPeso, toLocalDateKey, hapticTap } from '../utils/helpers';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

export default function SafeToSpendCard({
  expenses = [],
  expenseStats,
  savingsStats,
  debts = [],
  dailyBudgetLimit = 0,
  monthlyBudgetLimit = 0,
  compact = false,
  onSelectSection,
  onOpenBudgetSettings
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [masked, setMasked] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const metrics = useMemo(() => {
    const now = new Date();
    const todayKey = toLocalDateKey(now);
    const monthPrefix = todayKey.slice(0, 7);
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const daysLeft = Math.max(1, daysInMonth - now.getDate() + 1);

    let todaySpend = 0;
    let monthSpend = 0;
    for (const e of expenses) {
      if (!e || e.kind === 'CASH_IN') continue;
      const dk = toLocalDateKey(e.createdAt);
      const amt = Number(e.amount) || 0;
      if (dk === todayKey) todaySpend += amt;
      if (dk.startsWith(monthPrefix)) monthSpend += amt;
    }

    let owedToMe = 0;
    let iOwe = 0;
    for (const d of debts) {
      if (!d || d.isSettled) continue;
      const rem = Math.max(0, (Number(d.totalAmount) || 0) - (Number(d.paidAmount) || 0));
      if (rem <= 0) continue;
      if (d.direction === 'I_OWE') iOwe += rem;
      else owedToMe += rem;
    }

    const cash = Number(expenseStats?.balance || 0);
    const alkansya = Number(savingsStats?.alkansyaSaved || 0);
    const goalsSaved = Math.max(0, Number(savingsStats?.totalSaved || 0) - alkansya);
    const netWorth = Math.round((cash + alkansya + goalsSaved + owedToMe - iOwe) * 100) / 100;
    const liquidAfterDebt = Math.round((cash - iOwe) * 100) / 100;

    let safeToday = 0;
    let safeSource = 'liquid';
    let safeHint = '';
    let isOverBudget = false;

    if (dailyBudgetLimit > 0) {
      const remToday = dailyBudgetLimit - todaySpend;
      safeToday = Math.max(0, Math.round(remToday * 100) / 100);
      isOverBudget = remToday < 0;
      safeSource = 'daily';
      safeHint = isOverBudget
        ? `Over daily limit by ${formatPeso(Math.abs(remToday))}`
        : `Spent ${formatPeso(todaySpend)} of ${formatPeso(dailyBudgetLimit)} today`;
    } else if (monthlyBudgetLimit > 0) {
      const remMonth = monthlyBudgetLimit - monthSpend;
      const pace = remMonth / daysLeft;
      safeToday = Math.max(0, Math.round(pace * 100) / 100);
      isOverBudget = remMonth < 0;
      safeSource = 'monthly';
      safeHint = isOverBudget
        ? `Over monthly limit by ${formatPeso(Math.abs(remMonth))}`
        : `${formatPeso(Math.max(0, remMonth))} left • ${daysLeft}d left in month`;
    } else {
      const pace = Math.max(0, liquidAfterDebt) / daysLeft;
      safeToday = Math.round(pace * 100) / 100;
      isOverBudget = liquidAfterDebt < 0;
      safeSource = 'liquid';
      safeHint =
        iOwe > 0
          ? `Cash minus Utang ÷ ${daysLeft}d left`
          : `Cash pace ÷ ${daysLeft}d left in month`;
    }

    return {
      cash,
      alkansya,
      goalsSaved,
      owedToMe,
      iOwe,
      netWorth,
      todaySpend,
      monthSpend,
      daysLeft,
      safeToday,
      safeSource,
      safeHint,
      isOverBudget
    };
  }, [expenses, expenseStats, savingsStats, debts, dailyBudgetLimit, monthlyBudgetLimit]);

  const money = (val) => (masked ? '₱••••' : formatPeso(val));

  function toggleExpand() {
    hapticTap('light');
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpanded((v) => !v);
  }

  if (compact) {
    return (
      <View style={styles.compactCard}>
        <View style={styles.compactLeft}>
          <View style={styles.compactLabelRow}>
            <Feather
              name={metrics.isOverBudget ? 'alert-circle' : 'shield'}
              size={11}
              color={metrics.isOverBudget ? colors.danger : colors.success}
            />
            <Text style={styles.compactLabel}>SAFE TODAY</Text>
          </View>
          <Text
            style={[styles.compactValue, metrics.isOverBudget && { color: colors.danger }]}
            numberOfLines={1}
          >
            {money(metrics.safeToday)}
          </Text>
          <Text style={styles.compactSub} numberOfLines={1}>
            {masked ? 'Amounts hidden' : metrics.safeHint}
          </Text>
        </View>

        <View style={styles.compactDivider} />

        <View style={styles.compactRight}>
          <View style={styles.compactRightTop}>
            <Text style={styles.compactLabel}>NET WORTH</Text>
            <TouchableOpacity
              onPress={() => {
                hapticTap('light');
                setMasked((m) => !m);
              }}
              hitSlop={8}
            >
              <Feather
                name={masked ? 'eye-off' : 'eye'}
                size={13}
                color={colors.textMuted}
              />
            </TouchableOpacity>
          </View>
          <Text
            style={[styles.compactNetValue, metrics.netWorth < 0 && { color: colors.danger }]}
            numberOfLines={1}
          >
            {money(metrics.netWorth)}
          </Text>
          <Text style={styles.compactSub} numberOfLines={1}>
            {metrics.iOwe > 0
              ? `Incl. -${money(metrics.iOwe)} utang`
              : `Cash + Savings${metrics.owedToMe > 0 ? ' + Owed' : ''}`}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.card}>
      <View style={styles.topRow}>
        <View style={styles.badgeRow}>
          <Feather
            name={metrics.isOverBudget ? 'alert-circle' : 'compass'}
            size={12}
            color={metrics.isOverBudget ? colors.danger : colors.textSecondary}
          />
          <Text style={styles.cardTag}>SAFE TO SPEND TODAY</Text>
        </View>

        <View style={styles.topActions}>
          <TouchableOpacity
            style={styles.iconPill}
            onPress={() => {
              hapticTap('light');
              setMasked((m) => !m);
            }}
            hitSlop={6}
          >
            <Feather
              name={masked ? 'eye-off' : 'eye'}
              size={13}
              color={colors.textSecondary}
            />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.expandPill}
            onPress={toggleExpand}
            activeOpacity={0.75}
            hitSlop={6}
          >
            <Text style={styles.expandPillText}>{expanded ? 'Hide' : 'Breakdown'}</Text>
            <Feather
              name={expanded ? 'chevron-up' : 'chevron-down'}
              size={12}
              color={colors.textMuted}
            />
          </TouchableOpacity>
        </View>
      </View>

      {/* Main Split: Safe-to-Spend Today vs True Net Worth */}
      <View style={styles.heroRow}>
        <View style={styles.heroCol}>
          <Text
            style={[
              styles.safeValue,
              metrics.isOverBudget && { color: colors.danger }
            ]}
            numberOfLines={1}
          >
            {money(metrics.safeToday)}
          </Text>
          <Text style={styles.heroHint} numberOfLines={1}>
            {masked ? 'Tap eye icon to reveal' : metrics.safeHint}
          </Text>
        </View>

        <View style={styles.heroDivider} />

        <TouchableOpacity
          style={styles.heroColRight}
          onPress={toggleExpand}
          activeOpacity={0.75}
        >
          <Text style={styles.netLabel}>NET WORTH</Text>
          <Text
            style={[
              styles.netValue,
              metrics.netWorth < 0 && { color: colors.danger }
            ]}
            numberOfLines={1}
          >
            {money(metrics.netWorth)}
          </Text>
          <Text style={styles.heroHint} numberOfLines={1}>
            Today spent: {money(metrics.todaySpend)}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Expandable 5-Bucket Net Worth Breakdown */}
      {expanded && (
        <View style={styles.breakdownBox}>
          <View style={styles.breakdownGrid}>
            <TouchableOpacity
              style={styles.bucketPill}
              onPress={() => {
                hapticTap('light');
                onSelectSection && onSelectSection('EXPENSES');
              }}
              activeOpacity={0.75}
            >
              <Text style={styles.bucketLabel}>CASH ON HAND</Text>
              <Text style={styles.bucketVal}>{money(metrics.cash)}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.bucketPill}
              onPress={() => {
                hapticTap('light');
                onSelectSection && onSelectSection('SAVINGS');
              }}
              activeOpacity={0.75}
            >
              <Text style={styles.bucketLabel}>ALKANSYA</Text>
              <Text style={styles.bucketVal}>{money(metrics.alkansya)}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.bucketPill}
              onPress={() => {
                hapticTap('light');
                onSelectSection && onSelectSection('SAVINGS');
              }}
              activeOpacity={0.75}
            >
              <Text style={styles.bucketLabel}>GOALS SAVED</Text>
              <Text style={styles.bucketVal}>{money(metrics.goalsSaved)}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.bucketPill}
              onPress={() => {
                hapticTap('light');
                onSelectSection && onSelectSection('EXPENSES');
              }}
              activeOpacity={0.75}
            >
              <Text style={styles.bucketLabel}>OWES ME</Text>
              <Text style={[styles.bucketVal, metrics.owedToMe > 0 && { color: colors.success }]}>
                +{money(metrics.owedToMe)}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.bucketPill}
              onPress={() => {
                hapticTap('light');
                onSelectSection && onSelectSection('EXPENSES');
              }}
              activeOpacity={0.75}
            >
              <Text style={styles.bucketLabel}>I OWE (UTANG)</Text>
              <Text style={[styles.bucketVal, metrics.iOwe > 0 && { color: colors.danger }]}>
                -{money(metrics.iOwe)}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.bucketPill, styles.bucketActionPill]}
              onPress={() => {
                hapticTap('light');
                if (onOpenBudgetSettings) onOpenBudgetSettings();
                else if (onSelectSection) onSelectSection('EXPENSES');
              }}
              activeOpacity={0.75}
            >
              <Feather name="sliders" size={12} color={colors.textPrimary} />
              <Text style={styles.bucketActionText}>
                {dailyBudgetLimit > 0 || monthlyBudgetLimit > 0 ? 'Edit Budget' : 'Set Limit'}
              </Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.formulaNote}>
            Net Worth = Cash + Alkansya + Goals + Owes Me − I Owe
          </Text>
        </View>
      )}
    </View>
  );
}

const makeStyles = (colors) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderHover,
      borderRadius: 16,
      padding: 14,
      marginBottom: 14
    },
    topRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 10
    },
    badgeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6
    },
    cardTag: {
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 1.1,
      color: colors.textMuted
    },
    topActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6
    },
    iconPill: {
      width: 28,
      height: 26,
      borderRadius: 8,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center'
    },
    expandPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 4
    },
    expandPillText: {
      fontSize: 10.5,
      fontWeight: '700',
      color: colors.textSecondary
    },
    heroRow: {
      flexDirection: 'row',
      alignItems: 'center'
    },
    heroCol: {
      flex: 1.15,
      paddingRight: 10
    },
    heroColRight: {
      flex: 1,
      paddingLeft: 12
    },
    heroDivider: {
      width: 1,
      height: 44,
      backgroundColor: colors.border
    },
    safeValue: {
      fontSize: 22,
      fontWeight: '800',
      color: colors.textPrimary,
      letterSpacing: -0.6
    },
    netLabel: {
      fontSize: 9.5,
      fontWeight: '800',
      letterSpacing: 1,
      color: colors.textMuted,
      marginBottom: 2
    },
    netValue: {
      fontSize: 16,
      fontWeight: '800',
      color: colors.textPrimary,
      letterSpacing: -0.3
    },
    heroHint: {
      fontSize: 11,
      color: colors.textMuted,
      marginTop: 3
    },
    breakdownBox: {
      marginTop: 12,
      paddingTop: 12,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border
    },
    breakdownGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8
    },
    bucketPill: {
      width: '48%',
      flexGrow: 1,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 10,
      paddingHorizontal: 10,
      paddingVertical: 8
    },
    bucketLabel: {
      fontSize: 9.5,
      fontWeight: '700',
      letterSpacing: 0.8,
      color: colors.textMuted,
      marginBottom: 2
    },
    bucketVal: {
      fontSize: 13.5,
      fontWeight: '800',
      color: colors.textPrimary
    },
    bucketActionPill: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      borderStyle: 'dashed',
      borderColor: colors.borderHover
    },
    bucketActionText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textPrimary
    },
    formulaNote: {
      marginTop: 8,
      fontSize: 10,
      color: colors.textMuted,
      textAlign: 'center'
    },
    // Compact variant for Expenses screen
    compactCard: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 14,
      paddingHorizontal: 14,
      paddingVertical: 11,
      marginBottom: 12
    },
    compactLeft: {
      flex: 1.15,
      paddingRight: 10
    },
    compactRight: {
      flex: 1,
      paddingLeft: 12
    },
    compactRightTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 2
    },
    compactDivider: {
      width: 1,
      height: 36,
      backgroundColor: colors.border
    },
    compactLabelRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      marginBottom: 2
    },
    compactLabel: {
      fontSize: 9.5,
      fontWeight: '800',
      letterSpacing: 0.9,
      color: colors.textMuted
    },
    compactValue: {
      fontSize: 17,
      fontWeight: '800',
      color: colors.textPrimary,
      letterSpacing: -0.4
    },
    compactNetValue: {
      fontSize: 15,
      fontWeight: '800',
      color: colors.textPrimary,
      letterSpacing: -0.3
    },
    compactSub: {
      fontSize: 10.5,
      color: colors.textMuted,
      marginTop: 2
    }
  });
