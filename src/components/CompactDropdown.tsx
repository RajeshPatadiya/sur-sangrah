import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/theme/ThemeProvider';

export interface DropdownOption<T extends string = string> {
  value: T;
  label: string;
  subtitle?: string;
  icon?: keyof typeof Ionicons.glyphMap;
}

interface CompactDropdownProps<T extends string = string> {
  label?: string;
  modalTitle?: string;
  valueLabel?: string;
  selectedValue: T;
  options: DropdownOption<T>[];
  onSelect: (val: T) => void;
  compact?: boolean;
  fullWidth?: boolean;
}

export function CompactDropdown<T extends string = string>({
  label,
  modalTitle,
  valueLabel,
  selectedValue,
  options,
  onSelect,
  compact = true,
  fullWidth = false,
}: CompactDropdownProps<T>) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);

  const selected = options.find((o) => o.value === selectedValue);
  const displayValue = valueLabel || selected?.label || 'Select';

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        style={({ pressed }) => [
          styles.trigger,
          compact && styles.triggerCompact,
          fullWidth && { width: '100%' },
          {
            backgroundColor: colors.surfaceMuted,
            borderColor: colors.border,
            opacity: pressed ? 0.85 : 1,
          },
        ]}
      >
        {selected?.icon ? (
          <Ionicons name={selected.icon} size={compact ? 13 : 15} color={colors.primary} />
        ) : null}
        <View style={{ flex: 1, minWidth: 0 }}>
          {label ? (
            <Text numberOfLines={1} style={[styles.prefixLabel, { color: colors.textMuted }]}>
              {label}
            </Text>
          ) : null}
          <Text numberOfLines={1} style={[styles.valueText, { color: colors.text, fontSize: compact ? 12 : 13 }]}>
            {displayValue}
          </Text>
        </View>
        <Ionicons name="chevron-down" size={14} color={colors.textSecondary} />
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable
            onPress={() => {}}
            style={[
              styles.sheet,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={[styles.sheetHeader, { borderBottomColor: colors.border }]}>
              <Text style={[styles.sheetTitle, { color: colors.text }]}>
                {modalTitle || label || 'Choose Option'}
              </Text>
              <Pressable onPress={() => setOpen(false)} style={styles.closeBtn}>
                <Ionicons name="close" size={20} color={colors.textSecondary} />
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: 340 }} contentContainerStyle={{ paddingVertical: 6 }}>
              {options.map((opt) => {
                const isSelected = opt.value === selectedValue;
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => {
                      onSelect(opt.value);
                      setOpen(false);
                    }}
                    style={[
                      styles.optionRow,
                      {
                        backgroundColor: isSelected ? `${colors.primary}16` : 'transparent',
                        borderColor: isSelected ? colors.primary : 'transparent',
                      },
                    ]}
                  >
                    {opt.icon ? (
                      <Ionicons
                        name={opt.icon}
                        size={18}
                        color={isSelected ? colors.primary : colors.textSecondary}
                      />
                    ) : null}
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text
                        numberOfLines={1}
                        style={{
                          color: isSelected ? colors.primary : colors.text,
                          fontWeight: isSelected ? '800' : '600',
                          fontSize: 13.5,
                        }}
                      >
                        {opt.label}
                      </Text>
                      {opt.subtitle ? (
                        <Text numberOfLines={2} style={{ color: colors.textMuted, fontSize: 11, marginTop: 1 }}>
                          {opt.subtitle}
                        </Text>
                      ) : null}
                    </View>
                    {isSelected ? (
                      <Ionicons name="checkmark-circle" size={18} color={colors.primary} />
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    minWidth: 0,
  },
  triggerCompact: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 9,
  },
  prefixLabel: {
    fontSize: 9.5,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  valueText: {
    fontWeight: '700',
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.58)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  sheet: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: 1,
  },
  sheetTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  closeBtn: {
    padding: 4,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 8,
    marginVertical: 2,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
  },
});
