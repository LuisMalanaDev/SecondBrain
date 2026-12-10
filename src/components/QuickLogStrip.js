// ============================================================================
// src/components/QuickLogStrip.js
// Customizable Quick-Log Presets (Flexible Amount Input + Optional Default)
// Tapping a flexible preset (e.g. Pamasahe, Food) opens a 1-second numeric
// keypad so the user types how much they spent right then. Users can also
// add/edit/delete presets or optionally save a default amount for 1-tap logs.
// ============================================================================

import React, { useState, useMemo, useRef, useEffect } from 'react';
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
  Pressable,
  Alert
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/colors';
import { formatPeso, makeId, hapticTap, hapticNotify } from '../utils/helpers';

export const DEFAULT_QUICK_PRESETS = [
  {
    id: 'qp_pamasahe',
    label: 'Pamasahe',
    kind: 'EXPENSE',
    category: 'Transpo',
    defaultAmount: null,
    icon: 'navigation'
  },
  {
    id: 'qp_food',
    label: 'Food',
    kind: 'EXPENSE',
    category: 'Food',
    defaultAmount: null,
    icon: 'coffee'
  },
  {
    id: 'qp_bills',
    label: 'Bills',
    kind: 'EXPENSE',
    category: 'Bills',
    defaultAmount: null,
    icon: 'file-text'
  },
  {
    id: 'qp_load',
    label: 'Load',
    kind: 'EXPENSE',
    category: 'Load',
    defaultAmount: null,
    icon: 'smartphone'
  },
  {
    id: 'qp_shopping',
    label: 'Shopping',
    kind: 'EXPENSE',
    category: 'Shopping',
    defaultAmount: null,
    icon: 'shopping-bag'
  },
  {
    id: 'qp_alkansya',
    label: 'Alkansya',
    kind: 'ALKANSYA',
    category: 'Alkansya',
    defaultAmount: null,
    icon: 'archive'
  }
];

const PRESET_CATEGORIES = ['Transpo', 'Food', 'Bills', 'Load', 'Shopping', 'Other'];
const PRESET_ICONS = [
  'navigation',
  'coffee',
  'shopping-bag',
  'file-text',
  'smartphone',
  'archive',
  'heart',
  'zap',
  'plus-circle'
];
const QUICK_BUMP_CHIPS = [10, 20, 50, 100, 200, 500];

export default function QuickLogStrip({
  presets = DEFAULT_QUICK_PRESETS,
  onQuickLog,
  onSavePresets,
  title = 'QUICK LOG'
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const list = Array.isArray(presets) && presets.length > 0 ? presets : DEFAULT_QUICK_PRESETS;

  // Ultra-fast Amount Prompt Modal (when preset has no fixed amount or user long-presses)
  const [promptPreset, setPromptPreset] = useState(null);
  const [promptAmount, setPromptAmount] = useState('');
  const [promptNote, setPromptNote] = useState('');
  const [saveAsDefault, setSaveAsDefault] = useState(false);
  const [promptError, setPromptError] = useState('');
  const amountInputRef = useRef(null);

  // Add / Edit Preset Manager Modal
  const [manageOpen, setManageOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [formLabel, setFormLabel] = useState('');
  const [formKind, setFormKind] = useState('EXPENSE'); // 'EXPENSE' | 'CASH_IN' | 'ALKANSYA'
  const [formCategory, setFormCategory] = useState('Food');
  const [formDefaultAmt, setFormDefaultAmt] = useState('');
  const [formIcon, setFormIcon] = useState('coffee');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (promptPreset) {
      const t = setTimeout(() => {
        amountInputRef.current?.focus?.();
      }, 120);
      return () => clearTimeout(t);
    }
  }, [promptPreset]);

  function cleanMoney(raw) {
    const cleaned = String(raw || '').replace(/[^0-9.]/g, '');
    const parts = cleaned.split('.');
    return parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : cleaned;
  }

  function handlePresetPress(preset) {
    const fixedAmt = Number(preset.defaultAmount);
    if (fixedAmt > 0) {
      hapticTap('medium');
      onQuickLog &&
        onQuickLog({
          preset,
          amount: fixedAmt,
          title: preset.label
        });
      return;
    }

    // Flexible preset: immediately pop the fast numeric amount keypad!
    hapticTap('light');
    setPromptPreset(preset);
    setPromptAmount('');
    setPromptNote('');
    setSaveAsDefault(false);
    setPromptError('');
  }

  function handlePresetLongPress(preset) {
    hapticTap('medium');
    setPromptPreset(preset);
    setPromptAmount(preset.defaultAmount ? String(preset.defaultAmount) : '');
    setPromptNote('');
    setSaveAsDefault(Boolean(preset.defaultAmount));
    setPromptError('');
  }

  function handleConfirmQuickPrompt() {
    if (!promptPreset) return;
    const val = parseFloat(promptAmount);
    if (isNaN(val) || val <= 0) {
      setPromptError('Enter how much to log.');
      hapticNotify('error');
      return;
    }
    const rounded = Math.round(val * 100) / 100;
    const finalTitle = promptNote.trim()
      ? `${promptPreset.label} — ${promptNote.trim()}`
      : promptPreset.label;

    // Optionally persist default amount if user checked "Save as 1-tap default"
    if (saveAsDefault && onSavePresets) {
      const next = list.map((p) =>
        p.id === promptPreset.id ? { ...p, defaultAmount: rounded } : p
      );
      onSavePresets(next);
    } else if (!saveAsDefault && promptPreset.defaultAmount && onSavePresets) {
      // If user unchecked saved default via long-press, return to ask-each-time mode
      const next = list.map((p) =>
        p.id === promptPreset.id ? { ...p, defaultAmount: null } : p
      );
      onSavePresets(next);
    }

    hapticNotify('success');
    onQuickLog &&
      onQuickLog({
        preset: promptPreset,
        amount: rounded,
        title: finalTitle
      });
    setPromptPreset(null);
  }

  function openAddForm() {
    hapticTap('light');
    setEditingId('__NEW__');
    setFormLabel('');
    setFormKind('EXPENSE');
    setFormCategory('Food');
    setFormDefaultAmt('');
    setFormIcon('coffee');
    setFormError('');
    setManageOpen(true);
  }

  function openEditForm(preset) {
    hapticTap('light');
    setEditingId(preset.id);
    setFormLabel(preset.label || '');
    setFormKind(preset.kind || 'EXPENSE');
    setFormCategory(preset.category || 'Food');
    setFormDefaultAmt(preset.defaultAmount ? String(preset.defaultAmount) : '');
    setFormIcon(preset.icon || 'zap');
    setFormError('');
  }

  function handleSaveForm() {
    const cleanLabel = formLabel.trim();
    if (!cleanLabel) {
      setFormError('Give your preset a short name (e.g. Pamasahe, Lunch).');
      hapticNotify('error');
      return;
    }
    let parsedAmt = null;
    if (formDefaultAmt.trim()) {
      const v = parseFloat(formDefaultAmt);
      if (isNaN(v) || v <= 0) {
        setFormError('Default amount must be greater than 0, or leave blank.');
        hapticNotify('error');
        return;
      }
      parsedAmt = Math.round(v * 100) / 100;
    }

    const entry = {
      id: editingId && editingId !== '__NEW__' ? editingId : makeId('qp'),
      label: cleanLabel.slice(0, 24),
      kind: formKind,
      category:
        formKind === 'ALKANSYA'
          ? 'Alkansya'
          : formKind === 'CASH_IN'
          ? 'Cash In'
          : formCategory,
      defaultAmount: parsedAmt,
      icon: formIcon
    };

    const next =
      editingId && editingId !== '__NEW__'
        ? list.map((p) => (p.id === editingId ? entry : p))
        : [...list, entry];

    onSavePresets && onSavePresets(next);
    hapticNotify('success');
    setEditingId(null);
  }

  function handleDeletePreset(preset) {
    Alert.alert('Remove Preset?', `Remove "${preset.label}" from Quick Log?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          const next = list.filter((p) => p.id !== preset.id);
          onSavePresets && onSavePresets(next.length > 0 ? next : DEFAULT_QUICK_PRESETS);
          if (editingId === preset.id) setEditingId(null);
        }
      }
    ]);
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.headerRow}>
        <View style={styles.titleRow}>
          <Feather name="zap" size={12} color={colors.textSecondary} />
          <Text style={styles.heading}>{title}</Text>
          <Text style={styles.subHint}>Tap to enter amount</Text>
        </View>
        <TouchableOpacity
          style={styles.manageBtn}
          onPress={() => {
            hapticTap('light');
            setEditingId(null);
            setManageOpen(true);
          }}
          hitSlop={8}
        >
          <Feather name="sliders" size={11} color={colors.textSecondary} />
          <Text style={styles.manageBtnText}>Customize</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.pillRow}
        keyboardShouldPersistTaps="handled"
      >
        {list.map((preset) => {
          const hasFixed = Number(preset.defaultAmount) > 0;
          const isAlkansya = preset.kind === 'ALKANSYA';
          const isCashIn = preset.kind === 'CASH_IN';
          return (
            <TouchableOpacity
              key={preset.id}
              style={[
                styles.presetPill,
                isAlkansya && styles.presetPillAccent,
                isCashIn && styles.presetPillSuccess
              ]}
              onPress={() => handlePresetPress(preset)}
              onLongPress={() => handlePresetLongPress(preset)}
              activeOpacity={0.75}
            >
              <Feather
                name={preset.icon || 'zap'}
                size={12}
                color={
                  isCashIn || isAlkansya ? colors.success : colors.textSecondary
                }
              />
              <Text style={styles.presetLabel}>{preset.label}</Text>
              {hasFixed && (
                <Text
                  style={[
                    styles.presetAmt,
                    (isCashIn || isAlkansya) && { color: colors.success }
                  ]}
                >
                  {formatPeso(preset.defaultAmount)}
                </Text>
              )}
            </TouchableOpacity>
          );
        })}

        <TouchableOpacity
          style={styles.addPill}
          onPress={openAddForm}
          activeOpacity={0.75}
        >
          <Feather name="plus" size={13} color={colors.textSecondary} />
          <Text style={styles.addPillText}>Add</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* ================================================================ */}
      {/* ULTRA-FAST AMOUNT INPUT POPOVER (User types exact amount!)       */}
      {/* ================================================================ */}
      <Modal
        visible={Boolean(promptPreset)}
        transparent
        animationType="fade"
        onRequestClose={() => setPromptPreset(null)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBackdrop}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setPromptPreset(null)}
          />
          {promptPreset && (
            <View
              style={[
                styles.promptCard,
                { paddingBottom: Math.max(20, insets.bottom + 14) }
              ]}
            >
              <View style={styles.promptHeader}>
                <View style={styles.promptTitleWrap}>
                  <View style={styles.promptIconBox}>
                    <Feather
                      name={promptPreset.icon || 'zap'}
                      size={14}
                      color={colors.textPrimary}
                    />
                  </View>
                  <View>
                    <Text style={styles.promptTitle}>{promptPreset.label}</Text>
                    <Text style={styles.promptSub}>
                      {promptPreset.kind === 'ALKANSYA'
                        ? 'Save to Alkansya piggy bank'
                        : promptPreset.kind === 'CASH_IN'
                        ? 'Add Cash on Hand'
                        : `${promptPreset.category || 'Expense'} • Deducts from Cash`}
                    </Text>
                  </View>
                </View>

                <TouchableOpacity onPress={() => setPromptPreset(null)} hitSlop={8}>
                  <Feather name="x" size={18} color={colors.textMuted} />
                </TouchableOpacity>
              </View>

              {/* Big Numeric Amount Input */}
              <View style={styles.amountInputWrap}>
                <Text style={styles.pesoSign}>₱</Text>
                <TextInput
                  ref={amountInputRef}
                  style={styles.amountInput}
                  placeholder="0"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="decimal-pad"
                  value={promptAmount}
                  onChangeText={(t) => {
                    setPromptAmount(cleanMoney(t));
                    if (promptError) setPromptError('');
                  }}
                  onSubmitEditing={handleConfirmQuickPrompt}
                  returnKeyType="done"
                />
              </View>

              {/* Helper Amount Chips (tap to add or fill fast, completely optional!) */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.bumpRow}
                keyboardShouldPersistTaps="handled"
              >
                {QUICK_BUMP_CHIPS.map((amt) => (
                  <TouchableOpacity
                    key={amt}
                    style={styles.bumpChip}
                    onPress={() => {
                      hapticTap('light');
                      const cur = parseFloat(promptAmount) || 0;
                      setPromptAmount(String(Math.round((cur + amt) * 100) / 100));
                      if (promptError) setPromptError('');
                    }}
                    activeOpacity={0.75}
                  >
                    <Text style={styles.bumpChipText}>+{amt}</Text>
                  </TouchableOpacity>
                ))}
                {promptAmount.length > 0 && (
                  <TouchableOpacity
                    style={[styles.bumpChip, { borderColor: colors.borderHover }]}
                    onPress={() => setPromptAmount('')}
                  >
                    <Text style={styles.bumpChipText}>Clear</Text>
                  </TouchableOpacity>
                )}
              </ScrollView>

              {/* Optional Short Note */}
              <TextInput
                style={styles.noteInput}
                placeholder="Optional note (e.g. jeep to SM, lunch)..."
                placeholderTextColor={colors.textMuted}
                value={promptNote}
                onChangeText={setPromptNote}
                maxLength={50}
              />

              {/* Optional Toggle: Save as 1-tap default amount */}
              <TouchableOpacity
                style={styles.defaultCheckRow}
                onPress={() => {
                  hapticTap('light');
                  setSaveAsDefault((v) => !v);
                }}
                activeOpacity={0.75}
              >
                <View
                  style={[
                    styles.checkBox,
                    saveAsDefault && styles.checkBoxActive
                  ]}
                >
                  {saveAsDefault && (
                    <Feather name="check" size={11} color={colors.solidBtnText} />
                  )}
                </View>
                <Text style={styles.defaultCheckText}>
                  Remember this amount as 1-tap default for "{promptPreset.label}"
                </Text>
              </TouchableOpacity>

              {promptError ? (
                <Text style={styles.errorText}>{promptError}</Text>
              ) : null}

              <TouchableOpacity
                style={styles.logBtn}
                onPress={handleConfirmQuickPrompt}
                activeOpacity={0.85}
              >
                <Feather name="check" size={15} color={colors.solidBtnText} />
                <Text style={styles.logBtnText}>
                  {promptPreset.kind === 'ALKANSYA'
                    ? 'Save to Alkansya'
                    : promptPreset.kind === 'CASH_IN'
                    ? 'Add Cash'
                    : 'Log Expense'}
                  {parseFloat(promptAmount) > 0
                    ? ` ${formatPeso(parseFloat(promptAmount))}`
                    : ''}
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </KeyboardAvoidingView>
      </Modal>

      {/* ================================================================ */}
      {/* CUSTOMIZE / ADD / EDIT PRESETS MODAL                             */}
      {/* ================================================================ */}
      <Modal
        visible={manageOpen}
        transparent
        animationType="slide"
        onRequestClose={() => {
          setEditingId(null);
          setManageOpen(false);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBackdrop}
        >
          <View
            style={[
              styles.manageCard,
              { paddingBottom: Math.max(20, insets.bottom + 14) }
            ]}
          >
            <View style={styles.promptHeader}>
              <Text style={styles.promptTitle}>
                {editingId
                  ? editingId === '__NEW__'
                    ? 'New Quick-Log Preset'
                    : 'Edit Preset'
                  : 'Customize Quick Log'}
              </Text>
              <TouchableOpacity
                onPress={() => {
                  if (editingId) setEditingId(null);
                  else setManageOpen(false);
                }}
                hitSlop={8}
              >
                <Feather name="x" size={18} color={colors.textMuted} />
              </TouchableOpacity>
            </View>

            {editingId ? (
              <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                <Text style={styles.fieldLabel}>PRESET NAME</Text>
                <TextInput
                  style={styles.noteInput}
                  placeholder="e.g. Pamasahe, Lunch, Coffee, Grab..."
                  placeholderTextColor={colors.textMuted}
                  value={formLabel}
                  onChangeText={(t) => {
                    setFormLabel(t);
                    if (formError) setFormError('');
                  }}
                  maxLength={24}
                />

                <Text style={styles.fieldLabel}>ACTION TYPE</Text>
                <View style={styles.kindRow}>
                  {[
                    { id: 'EXPENSE', label: 'Expense' },
                    { id: 'ALKANSYA', label: 'Alkansya' },
                    { id: 'CASH_IN', label: 'Cash In' }
                  ].map((k) => {
                    const active = formKind === k.id;
                    return (
                      <TouchableOpacity
                        key={k.id}
                        style={[styles.kindBtn, active && styles.kindBtnActive]}
                        onPress={() => {
                          hapticTap('light');
                          setFormKind(k.id);
                        }}
                      >
                        <Text
                          style={[styles.kindBtnText, active && styles.kindBtnTextActive]}
                        >
                          {k.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {formKind === 'EXPENSE' && (
                  <>
                    <Text style={styles.fieldLabel}>CATEGORY</Text>
                    <View style={styles.catGrid}>
                      {PRESET_CATEGORIES.map((cat) => {
                        const active = formCategory === cat;
                        return (
                          <TouchableOpacity
                            key={cat}
                            style={[styles.catChip, active && styles.catChipActive]}
                            onPress={() => {
                              hapticTap('light');
                              setFormCategory(cat);
                            }}
                          >
                            <Text
                              style={[styles.catChipText, active && styles.catChipTextActive]}
                            >
                              {cat}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </>
                )}

                <Text style={styles.fieldLabel}>
                  DEFAULT AMOUNT (OPTIONAL — LEAVE BLANK TO ASK EACH TIME)
                </Text>
                <TextInput
                  style={styles.noteInput}
                  placeholder="Blank = ask me how much every tap"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="decimal-pad"
                  value={formDefaultAmt}
                  onChangeText={(t) => setFormDefaultAmt(cleanMoney(t))}
                />

                <Text style={styles.fieldLabel}>ICON</Text>
                <View style={styles.iconGrid}>
                  {PRESET_ICONS.map((ic) => {
                    const active = formIcon === ic;
                    return (
                      <TouchableOpacity
                        key={ic}
                        style={[styles.iconChoice, active && styles.iconChoiceActive]}
                        onPress={() => {
                          hapticTap('light');
                          setFormIcon(ic);
                        }}
                      >
                        <Feather
                          name={ic}
                          size={15}
                          color={active ? colors.solidBtnText : colors.textSecondary}
                        />
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {formError ? <Text style={styles.errorText}>{formError}</Text> : null}

                <View style={styles.formActions}>
                  <TouchableOpacity
                    style={styles.cancelBtn}
                    onPress={() => setEditingId(null)}
                  >
                    <Text style={styles.cancelBtnText}>Back</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.logBtn, { flex: 1 }]} onPress={handleSaveForm}>
                    <Text style={styles.logBtnText}>Save Preset</Text>
                  </TouchableOpacity>
                </View>
              </ScrollView>
            ) : (
              <>
                <Text style={styles.manageSub}>
                  Leave Default Amount blank to type the price each tap, or set one for instant 1-tap logging. Long-press any pill anytime to edit its amount.
                </Text>
                <ScrollView
                  showsVerticalScrollIndicator={false}
                  style={{ maxHeight: 330 }}
                >
                  {list.map((p) => (
                    <View key={p.id} style={styles.manageRow}>
                      <View style={styles.manageRowLeft}>
                        <View style={styles.promptIconBox}>
                          <Feather name={p.icon || 'zap'} size={13} color={colors.textPrimary} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.manageRowTitle}>{p.label}</Text>
                          <Text style={styles.manageRowMeta}>
                            {p.kind === 'ALKANSYA'
                              ? 'Alkansya'
                              : p.kind === 'CASH_IN'
                              ? 'Cash In'
                              : p.category}{' '}
                            •{' '}
                            {Number(p.defaultAmount) > 0
                              ? `1-tap ${formatPeso(p.defaultAmount)}`
                              : 'Ask amount each time'}
                          </Text>
                        </View>
                      </View>

                      <View style={styles.manageRowActions}>
                        <TouchableOpacity
                          style={styles.smallIconBtn}
                          onPress={() => openEditForm(p)}
                          hitSlop={6}
                        >
                          <Feather name="edit-2" size={13} color={colors.textSecondary} />
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.smallIconBtn}
                          onPress={() => handleDeletePreset(p)}
                          hitSlop={6}
                        >
                          <Feather name="trash-2" size={13} color={colors.danger} />
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))}
                </ScrollView>

                <View style={styles.formActions}>
                  <TouchableOpacity
                    style={styles.cancelBtn}
                    onPress={() => {
                      hapticTap('light');
                      onSavePresets && onSavePresets(DEFAULT_QUICK_PRESETS);
                    }}
                  >
                    <Text style={styles.cancelBtnText}>Reset</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.logBtn, { flex: 1 }]}
                    onPress={openAddForm}
                  >
                    <Feather name="plus" size={15} color={colors.solidBtnText} />
                    <Text style={styles.logBtnText}>Add Preset</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const makeStyles = (colors) =>
  StyleSheet.create({
    wrap: {
      marginBottom: 14
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 8
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6
    },
    heading: {
      fontSize: 10.5,
      fontWeight: '800',
      letterSpacing: 1.1,
      color: colors.textMuted
    },
    subHint: {
      fontSize: 10,
      color: colors.textMuted,
      opacity: 0.75
    },
    manageBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 8,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border
    },
    manageBtnText: {
      fontSize: 10.5,
      fontWeight: '700',
      color: colors.textSecondary
    },
    pillRow: {
      gap: 8,
      paddingRight: 8
    },
    presetPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderHover,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 9
    },
    presetPillAccent: {
      borderColor: colors.borderHover
    },
    presetPillSuccess: {
      borderColor: colors.borderHover
    },
    presetLabel: {
      fontSize: 12.5,
      fontWeight: '700',
      color: colors.textPrimary
    },
    presetAmt: {
      fontSize: 11.5,
      fontWeight: '800',
      color: colors.textSecondary
    },
    addPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: colors.borderHover,
      borderRadius: 12,
      paddingHorizontal: 11,
      paddingVertical: 9
    },
    addPillText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textSecondary
    },
    modalBackdrop: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.72)',
      justifyContent: 'flex-end'
    },
    promptCard: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: 22,
      borderTopRightRadius: 22,
      borderTopWidth: 1,
      borderColor: colors.borderHover,
      paddingHorizontal: 18,
      paddingTop: 18
    },
    manageCard: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: 22,
      borderTopRightRadius: 22,
      borderTopWidth: 1,
      borderColor: colors.borderHover,
      paddingHorizontal: 18,
      paddingTop: 18,
      maxHeight: '86%'
    },
    promptHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 14
    },
    promptTitleWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10
    },
    promptIconBox: {
      width: 32,
      height: 32,
      borderRadius: 10,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center'
    },
    promptTitle: {
      fontSize: 16,
      fontWeight: '800',
      color: colors.textPrimary
    },
    promptSub: {
      fontSize: 11.5,
      color: colors.textMuted,
      marginTop: 1
    },
    amountInputWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.borderHover,
      borderRadius: 14,
      paddingHorizontal: 14,
      paddingVertical: 10,
      marginBottom: 10
    },
    pesoSign: {
      fontSize: 22,
      fontWeight: '800',
      color: colors.textMuted,
      marginRight: 6
    },
    amountInput: {
      flex: 1,
      fontSize: 26,
      fontWeight: '800',
      color: colors.textPrimary,
      paddingVertical: 0
    },
    bumpRow: {
      gap: 6,
      marginBottom: 12
    },
    bumpChip: {
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 9,
      paddingHorizontal: 11,
      paddingVertical: 6
    },
    bumpChipText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textPrimary
    },
    noteInput: {
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 13,
      color: colors.textPrimary,
      marginBottom: 12
    },
    defaultCheckRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginBottom: 12
    },
    checkBox: {
      width: 18,
      height: 18,
      borderRadius: 5,
      borderWidth: 1.5,
      borderColor: colors.borderHover,
      alignItems: 'center',
      justifyContent: 'center'
    },
    checkBoxActive: {
      backgroundColor: colors.solidBtnBg,
      borderColor: colors.solidBtnBg
    },
    defaultCheckText: {
      flex: 1,
      fontSize: 11.5,
      color: colors.textSecondary
    },
    errorText: {
      color: colors.danger,
      fontSize: 12,
      fontWeight: '600',
      marginBottom: 10
    },
    logBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: colors.solidBtnBg,
      borderRadius: 12,
      paddingVertical: 13
    },
    logBtnText: {
      fontSize: 13.5,
      fontWeight: '800',
      color: colors.solidBtnText
    },
    fieldLabel: {
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 0.9,
      color: colors.textMuted,
      marginBottom: 6
    },
    kindRow: {
      flexDirection: 'row',
      gap: 8,
      marginBottom: 12
    },
    kindBtn: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: 9,
      borderRadius: 10,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border
    },
    kindBtnActive: {
      backgroundColor: colors.solidBtnBg,
      borderColor: colors.solidBtnBg
    },
    kindBtnText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textSecondary
    },
    kindBtnTextActive: {
      color: colors.solidBtnText
    },
    catGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
      marginBottom: 12
    },
    catChip: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 9,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border
    },
    catChipActive: {
      backgroundColor: colors.solidBtnBg,
      borderColor: colors.solidBtnBg
    },
    catChipText: {
      fontSize: 11.5,
      fontWeight: '700',
      color: colors.textSecondary
    },
    catChipTextActive: {
      color: colors.solidBtnText
    },
    iconGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginBottom: 14
    },
    iconChoice: {
      width: 36,
      height: 36,
      borderRadius: 10,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center'
    },
    iconChoiceActive: {
      backgroundColor: colors.solidBtnBg,
      borderColor: colors.solidBtnBg
    },
    formActions: {
      flexDirection: 'row',
      gap: 10,
      marginTop: 12
    },
    cancelBtn: {
      paddingHorizontal: 16,
      paddingVertical: 13,
      borderRadius: 12,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center'
    },
    cancelBtnText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.textSecondary
    },
    manageSub: {
      fontSize: 11.5,
      color: colors.textMuted,
      lineHeight: 16,
      marginBottom: 12
    },
    manageRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      padding: 10,
      marginBottom: 8
    },
    manageRowLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      flex: 1,
      paddingRight: 8
    },
    manageRowTitle: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.textPrimary
    },
    manageRowMeta: {
      fontSize: 11,
      color: colors.textMuted,
      marginTop: 1
    },
    manageRowActions: {
      flexDirection: 'row',
      gap: 6
    },
    smallIconBtn: {
      width: 30,
      height: 30,
      borderRadius: 8,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center'
    }
  });
