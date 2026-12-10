import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Modal, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { ADMIN_THEME, AdminDashboardShell } from '@/components/admin/AdminDashboardShell';
import { Chip, PrimaryButton } from '@/components/ui';
import { buildAllModulesMap, MODULE_CATALOG, PAID_PLAN_DEFAULT_HIGHLIGHTS } from '@/config/accessControl';
import { categoryRepo } from '@/db/repositories/categoryRepo';
import { cloudApi } from '@/services/cloudApi';
import { useAuthStore } from '@/stores/useAuthStore';
import type { AccessPackage, AppModuleKey, Category } from '@/types/models';
import { confirmAction } from '@/utils/confirmDialog';

export default function AdminPanelPackagesScreen() {
  const refreshSession = useAuthStore((s) => s.refreshSession);
  const [packages, setPackages] = useState<AccessPackage[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const [pkgModal, setPkgModal] = useState(false);
  const [editingPkgId, setEditingPkgId] = useState<string | null>(null);
  const [pkgName, setPkgName] = useState('');
  const [pkgDesc, setPkgDesc] = useState('');
  const [pkgModules, setPkgModules] = useState<Record<AppModuleKey, boolean>>(buildAllModulesMap(true));
  const [pkgAllCategories, setPkgAllCategories] = useState(true);
  const [pkgCategoryIds, setPkgCategoryIds] = useState<string[]>([]);
  const [pkgIsFreePlan, setPkgIsFreePlan] = useState(false);
  const [pkgMaxLocalItems, setPkgMaxLocalItems] = useState('');
  const [pkgHighlightsText, setPkgHighlightsText] = useState('');
  const [pkgCaps, setPkgCaps] = useState({
    canCreateEdit: true,
    canDelete: false,
    canExport: false,
    canDownloadMedia: false,
    canViewDrmContent: true,
    canViewMasterData: true,
    canEditMasterData: false,
    canUseAi: true,
    canUsePremiumTheme: true,
    canUseCloudSync: true,
    canUseCustomStorage: false,
  });

  const load = useCallback(async () => {
    try {
      const [pRes, cats] = await Promise.all([
        cloudApi.adminListPackages(),
        categoryRepo.listCategories(),
      ]);
      setPackages(pRes.packages);
      setCategories(cats);
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Unable to load packages');
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const openEditor = (pkg?: AccessPackage) => {
    if (pkg) {
      setEditingPkgId(pkg.id);
      setPkgName(pkg.name);
      setPkgDesc(pkg.description);
      const merged = buildAllModulesMap(false);
      for (const k of Object.keys(merged) as AppModuleKey[]) {
        merged[k] = pkg.modules[k] === true;
      }
      setPkgModules(merged);
      setPkgAllCategories(pkg.allowedCategoryIds === 'all');
      setPkgCategoryIds(Array.isArray(pkg.allowedCategoryIds) ? pkg.allowedCategoryIds : []);
      setPkgIsFreePlan(Boolean(pkg.isFreePlan || pkg.id === 'pkg_free'));
      setPkgMaxLocalItems(pkg.maxLocalItems != null ? String(pkg.maxLocalItems) : '');
      setPkgHighlightsText((pkg.featureHighlights || []).join('\n'));
      setPkgCaps({
        ...pkg.capabilities,
        canUseAi: Boolean(pkg.capabilities.canUseAi),
        canUsePremiumTheme: pkg.capabilities.canUsePremiumTheme !== false,
        canUseCloudSync: pkg.capabilities.canUseCloudSync !== false,
        canUseCustomStorage: Boolean(pkg.capabilities.canUseCustomStorage),
      });
    } else {
      setEditingPkgId(null);
      setPkgName('');
      setPkgDesc('');
      setPkgModules(buildAllModulesMap(false));
      setPkgAllCategories(true);
      setPkgCategoryIds([]);
      setPkgIsFreePlan(false);
      setPkgMaxLocalItems('');
      setPkgHighlightsText(PAID_PLAN_DEFAULT_HIGHLIGHTS.join('\n'));
      setPkgCaps({
        canCreateEdit: true,
        canDelete: false,
        canExport: false,
        canDownloadMedia: false,
        canViewDrmContent: true,
        canViewMasterData: true,
        canEditMasterData: false,
        canUseAi: true,
        canUsePremiumTheme: true,
        canUseCloudSync: true,
        canUseCustomStorage: false,
      });
    }
    setPkgModal(true);
  };

  const handleSavePackage = async () => {
    if (!pkgName.trim()) {
      Alert.alert('Required', 'Enter a package name.');
      return;
    }
    setBusyMsg('Saving access package...');
    try {
      const parsedLimit = pkgMaxLocalItems.trim() ? Number(pkgMaxLocalItems.trim()) : null;
      const payload: Partial<AccessPackage> = {
        name: pkgName.trim(),
        description: pkgDesc.trim(),
        modules: pkgModules,
        allowedCategoryIds: pkgAllCategories ? 'all' : pkgCategoryIds,
        capabilities: pkgCaps,
        isFreePlan: pkgIsFreePlan,
        maxLocalItems: Number.isFinite(parsedLimit as number) ? parsedLimit : null,
        featureHighlights: pkgHighlightsText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
      };
      if (editingPkgId) await cloudApi.adminUpdatePackage(editingPkgId, payload);
      else await cloudApi.adminCreatePackage(payload);
      setPkgModal(false);
      await load();
      await refreshSession();
      setBanner(`Saved package "${pkgName.trim()}".`);
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Save failed');
    } finally {
      setBusyMsg(null);
    }
  };

  return (
    <AdminDashboardShell
      activeKey="packages"
      title="SaaS Access Packages & Plans (RBAC)"
      subtitle="Manage Free Mode limits, Paid Plans, AI/Theme/Cloud Sync locks & module permissions"
      onRefresh={load}
      busyMsg={busyMsg}
      statusBanner={banner}
    >
      <PrimaryButton title="+ Create New Access Package" icon="add-circle-outline" onPress={() => openEditor()} />

      {packages.map((pkg) => {
        const enabledModules = MODULE_CATALOG.filter((m) => pkg.modules[m.key] === true);
        return (
          <View key={pkg.id} style={styles.card}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.pkgName}>{pkg.name}</Text>
                <Text style={styles.pkgDesc}>{pkg.description || 'Custom access tier'}</Text>
              </View>
              <Chip label="Edit" selected onPress={() => openEditor(pkg)} />
            </View>
            <Text style={styles.metaText}>
              {enabledModules.length}/{MODULE_CATALOG.length} Modules • Categories:{' '}
              {pkg.allowedCategoryIds === 'all' ? 'All' : `${pkg.allowedCategoryIds.length} selected`}
            </Text>
            <Text style={styles.capsText}>
              Edit: {pkg.capabilities.canCreateEdit ? 'Yes' : 'No'} • Delete: {pkg.capabilities.canDelete ? 'Yes' : 'No'} • Export: {pkg.capabilities.canExport ? 'Yes' : 'No'} • Download DRM: {pkg.capabilities.canDownloadMedia ? 'Yes' : 'No'}
            </Text>
            {!pkg.isSystem ? (
              <View style={{ flexDirection: 'row', marginTop: 8 }}>
                <Chip
                  label="Delete Package"
                  color="#DC2626"
                  onPress={async () => {
                    const ok = await confirmAction({
                      title: 'Delete Access Package?',
                      message: `Users assigned "${pkg.name}" will revert to Reader.`,
                      confirmLabel: 'Delete',
                      destructive: true,
                    });
                    if (ok) {
                      await cloudApi.adminDeletePackage(pkg.id);
                      await load();
                    }
                  }}
                />
              </View>
            ) : null}
          </View>
        );
      })}

      <Modal visible={pkgModal} transparent animationType="slide" onRequestClose={() => setPkgModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalBox, { maxHeight: '88%' }]}>
            <Text style={styles.modalTitle}>{editingPkgId ? 'Edit Access Package' : 'Create Access Package'}</Text>
            <ScrollView showsVerticalScrollIndicator={false}>
              <TextInput value={pkgName} onChangeText={setPkgName} placeholder="Package Name" style={styles.input} />
              <TextInput value={pkgDesc} onChangeText={setPkgDesc} placeholder="Description" style={styles.input} />

              <Text style={styles.secLbl}>Allowed Modules & Menus</Text>
              {MODULE_CATALOG.map((m) => (
                <View key={m.key} style={styles.switchRow}>
                  <Text style={styles.switchLbl}>{m.label}</Text>
                  <Switch
                    value={pkgModules[m.key] === true}
                    onValueChange={(val) => setPkgModules((prev) => ({ ...prev, [m.key]: val }))}
                  />
                </View>
              ))}

              <Text style={styles.secLbl}>Category Access Scope</Text>
              <View style={styles.switchRow}>
                <Text style={styles.switchLbl}>Allow All Categories</Text>
                <Switch value={pkgAllCategories} onValueChange={setPkgAllCategories} />
              </View>
              {!pkgAllCategories ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                  {categories.map((cat) => {
                    const selected = pkgCategoryIds.includes(cat.id);
                    return (
                      <Chip
                        key={cat.id}
                        label={cat.name}
                        selected={selected}
                        onPress={() =>
                          setPkgCategoryIds((prev) =>
                            selected ? prev.filter((x) => x !== cat.id) : [...prev, cat.id]
                          )
                        }
                      />
                    );
                  })}
                </View>
              ) : null}

              <Text style={styles.secLbl}>SaaS Tier, AI, Theme & Storage Capabilities</Text>
              <View style={styles.switchRow}>
                <Text style={styles.switchLbl}>Mark as Free Plan Tier (Student / Basic Local)</Text>
                <Switch value={pkgIsFreePlan} onValueChange={setPkgIsFreePlan} />
              </View>
              <TextInput
                value={pkgMaxLocalItems}
                onChangeText={setPkgMaxLocalItems}
                keyboardType="number-pad"
                placeholder="Max Free Local Items (blank = unlimited)"
                style={styles.input}
              />
              {(
                [
                  ['canCreateEdit', 'Allow Create / Edit Own Content'],
                  ['canDelete', 'Allow Delete / Trash Own Content'],
                  ['canExport', 'Allow Global Export / Cloud Share'],
                  ['canDownloadMedia', 'Allow Offline Download (Audio/PDF/Taal Kit)'],
                  ['canViewDrmContent', 'Allow Stream DRM Protected Content'],
                  ['canViewMasterData', 'Allow View Master Data'],
                  ['canEditMasterData', 'Allow Edit Master Data'],
                  ['canUseAi', 'Unlock AI Studio, Pitch & AI Poster (Paid)'],
                  ['canUsePremiumTheme', 'Unlock Premium App Themes (Paid)'],
                  ['canUseCloudSync', 'Unlock Cloud D1 / Drive / Notion Sync (Paid)'],
                  ['canUseCustomStorage', 'Allow Personal Custom Storage Settings'],
                ] as [keyof typeof pkgCaps, string][]
              ).map(([k, label]) => (
                <View key={k} style={styles.switchRow}>
                  <Text style={styles.switchLbl}>{label}</Text>
                  <Switch value={Boolean(pkgCaps[k])} onValueChange={(v) => setPkgCaps((p) => ({ ...p, [k]: v }))} />
                </View>
              ))}

              <Text style={styles.secLbl}>Feature Bullet Points (One Per Line)</Text>
              <TextInput
                value={pkgHighlightsText}
                onChangeText={setPkgHighlightsText}
                multiline
                placeholder="One feature highlight per line..."
                style={[styles.input, { minHeight: 90, textAlignVertical: 'top' }]}
              />
            </ScrollView>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
              <PrimaryButton title="Cancel" variant="outline" style={{ flex: 1 }} onPress={() => setPkgModal(false)} />
              <PrimaryButton title="Save Package" style={{ flex: 1 }} onPress={handleSavePackage} />
            </View>
          </View>
        </View>
      </Modal>
    </AdminDashboardShell>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: ADMIN_THEME.cardBg,
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
    borderRadius: 14,
    padding: 14,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  pkgName: { color: ADMIN_THEME.textPrimary, fontWeight: '800', fontSize: 15 },
  pkgDesc: { color: ADMIN_THEME.textSecondary, fontSize: 12, marginTop: 2 },
  metaText: { color: ADMIN_THEME.accent, fontSize: 11.5, fontWeight: '700', marginTop: 8 },
  capsText: { color: ADMIN_THEME.textMuted, fontSize: 11, marginTop: 2 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.6)', justifyContent: 'center', alignItems: 'center', padding: 18 },
  modalBox: { width: '100%', maxWidth: 480, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 18 },
  modalTitle: { color: ADMIN_THEME.textPrimary, fontSize: 17, fontWeight: '800', marginBottom: 8 },
  secLbl: { color: ADMIN_THEME.textPrimary, fontSize: 13, fontWeight: '800', marginTop: 14, marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginTop: 8,
    color: ADMIN_THEME.textPrimary,
  },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6 },
  switchLbl: { color: ADMIN_THEME.textPrimary, fontSize: 13, flex: 1 },
});
