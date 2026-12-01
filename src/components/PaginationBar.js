// ============================================================================
// src/components/PaginationBar.js — Monochrome Minimalist Pagination Controls
// ============================================================================

import React, { useMemo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../theme/colors';
import { hapticTap } from '../utils/helpers';

function buildPageWindow(currentPage, totalPages) {
  if (totalPages <= 5) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages = [1];
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(totalPages - 1, currentPage + 1);

  if (start > 2) pages.push('ellipsis-left');
  for (let p = start; p <= end; p++) pages.push(p);
  if (end < totalPages - 1) pages.push('ellipsis-right');
  pages.push(totalPages);
  return pages;
}

export default function PaginationBar({
  currentPage = 1,
  totalItems = 0,
  pageSize = 10,
  onPageChange,
  itemLabel = 'items',
  compact = false
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const totalPages = Math.max(1, Math.ceil(totalItems / Math.max(1, pageSize)));
  if (totalPages <= 1) return null;

  const safePage = Math.max(1, Math.min(currentPage, totalPages));
  const startItem = (safePage - 1) * pageSize + 1;
  const endItem = Math.min(totalItems, safePage * pageSize);
  const pageTokens = buildPageWindow(safePage, totalPages);

  function goTo(page) {
    const clamped = Math.max(1, Math.min(page, totalPages));
    if (clamped === safePage) return;
    hapticTap('light');
    onPageChange && onPageChange(clamped);
  }

  return (
    <View style={[styles.wrap, compact && styles.wrapCompact]}>
      <View style={styles.metaRow}>
        <Text style={styles.metaText}>
          Showing {startItem}–{endItem} of {totalItems} {itemLabel}
        </Text>
        <Text style={styles.pageText}>
          Page {safePage}/{totalPages}
        </Text>
      </View>

      <View style={styles.controlsRow}>
        <TouchableOpacity
          style={[styles.navBtn, safePage <= 1 && styles.navBtnDisabled]}
          onPress={() => goTo(safePage - 1)}
          disabled={safePage <= 1}
          activeOpacity={0.75}
          hitSlop={6}
        >
          <Feather
            name="chevron-left"
            size={14}
            color={safePage <= 1 ? colors.textMuted : colors.textPrimary}
          />
          {!compact && (
            <Text style={[styles.navBtnText, safePage <= 1 && styles.navBtnTextDisabled]}>
              Prev
            </Text>
          )}
        </TouchableOpacity>

        <View style={styles.pagesRow}>
          {pageTokens.map((tok) => {
            if (typeof tok !== 'number') {
              return (
                <Text key={tok} style={styles.ellipsis}>
                  …
                </Text>
              );
            }
            const active = tok === safePage;
            return (
              <TouchableOpacity
                key={tok}
                style={[styles.pagePill, active && styles.pagePillActive]}
                onPress={() => goTo(tok)}
                activeOpacity={0.75}
                hitSlop={4}
              >
                <Text style={[styles.pagePillText, active && styles.pagePillTextActive]}>
                  {tok}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <TouchableOpacity
          style={[styles.navBtn, safePage >= totalPages && styles.navBtnDisabled]}
          onPress={() => goTo(safePage + 1)}
          disabled={safePage >= totalPages}
          activeOpacity={0.75}
          hitSlop={6}
        >
          {!compact && (
            <Text
              style={[styles.navBtnText, safePage >= totalPages && styles.navBtnTextDisabled]}
            >
              Next
            </Text>
          )}
          <Feather
            name="chevron-right"
            size={14}
            color={safePage >= totalPages ? colors.textMuted : colors.textPrimary}
          />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const makeStyles = (colors) =>
  StyleSheet.create({
    wrap: {
      marginTop: 12,
      marginBottom: 6,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 14,
      paddingHorizontal: 12,
      paddingVertical: 11,
      gap: 10
    },
    wrapCompact: {
      marginTop: 10,
      marginBottom: 0,
      backgroundColor: colors.surfaceElevated,
      borderRadius: 10,
      paddingHorizontal: 10,
      paddingVertical: 9,
      gap: 8
    },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between'
    },
    metaText: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.textMuted,
      fontVariant: ['tabular-nums']
    },
    pageText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.textSecondary,
      fontVariant: ['tabular-nums']
    },
    controlsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 6
    },
    navBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 3,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 8,
      paddingHorizontal: 10,
      paddingVertical: 6,
      minWidth: 34
    },
    navBtnDisabled: {
      opacity: 0.4
    },
    navBtnText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textPrimary
    },
    navBtnTextDisabled: {
      color: colors.textMuted
    },
    pagesRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
      flex: 1
    },
    pagePill: {
      minWidth: 28,
      height: 28,
      paddingHorizontal: 7,
      borderRadius: 7,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border
    },
    pagePillActive: {
      backgroundColor: colors.solidBtnBg,
      borderColor: colors.solidBtnBg
    },
    pagePillText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
      fontVariant: ['tabular-nums']
    },
    pagePillTextActive: {
      color: colors.solidBtnText,
      fontWeight: '800'
    },
    ellipsis: {
      fontSize: 12,
      color: colors.textMuted,
      paddingHorizontal: 2
    }
  });
