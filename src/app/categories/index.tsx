import React, { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AppHeader, Card, Chip, PrimaryButton } from '@/components/ui';
import { categoryRepo } from '@/db/repositories/categoryRepo';
import { useAppStore } from '@/stores/useAppStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { Category } from '@/types/models';

export default function CategoriesManagerScreen() {
  const { colors, gujaratiFontBold } = useTheme();
  const bumpRevision = useAppStore((s) => s.bumpRevision);
  const [categories, setCategories] = useState<Category[]>([]);
  const [kind, setKind] = useState<Category['kind']>('bhajan');
  const [name, setName] = useState('');
  const [gujName, setGujName] = useState('');

  const load = useCallback(async () => {
    setCategories(await categoryRepo.listCategories(kind));
  }, [kind]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const handleAdd = async () => {
    if (!name.trim()) return;
    await categoryRepo.createCategory({
      name: name.trim(),
      gujaratiName: gujName.trim() || name.trim(),
      kind,
    });
    setName('');
    setGujName('');
    bumpRevision();
    load();
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <AppHeader title="Categories Manager" subtitle="Create unlimited custom categories" showBack />
      <View style={{ padding: 14, gap: 10 }}>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {(['bhajan', 'performance', 'pdf', 'music'] as const).map((k) => (
            <Chip key={k} label={k.toUpperCase()} selected={kind === k} onPress={() => setKind(k)} />
          ))}
        </View>
        <Card>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Category Name (English)"
            placeholderTextColor={colors.textMuted}
            style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
          />
          <TextInput
            value={gujName}
            onChangeText={setGujName}
            placeholder="Gujarati Name (ગુજરાતી નામ)"
            placeholderTextColor={colors.textMuted}
            style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted, marginTop: 8 }]}
          />
          <PrimaryButton title="Add Category" icon="add" onPress={handleAdd} style={{ marginTop: 10 }} />
        </Card>
      </View>
      <FlatList
        data={categories}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 40 }}
        renderItem={({ item }) => (
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View>
                <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15, fontFamily: gujaratiFontBold }}>
                  {item.gujaratiName || item.name}
                </Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{item.name}</Text>
              </View>
              {!item.isDefault ? (
                <Pressable
                  onPress={() =>
                    Alert.alert('Delete Category', `Remove "${item.name}"?`, [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Delete',
                        style: 'destructive',
                        onPress: async () => {
                          await categoryRepo.deleteCategory(item.id);
                          load();
                        },
                      },
                    ])
                  }
                >
                  <Ionicons name="trash-outline" size={19} color={colors.danger} />
                </Pressable>
              ) : (
                <Text style={{ color: colors.textMuted, fontSize: 11 }}>Default</Text>
              )}
            </View>
          </Card>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  input: { borderWidth: 1, borderRadius: 10, padding: 10, fontSize: 15 },
});
