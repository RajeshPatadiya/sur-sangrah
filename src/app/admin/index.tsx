import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { router } from 'expo-router';
import { AppHeader, Card, Chip, PrimaryButton, SectionTitle } from '@/components/ui';
import { buildAllModulesMap, MODULE_CATALOG } from '@/config/accessControl';
import { categoryRepo } from '@/db/repositories/categoryRepo';
import { posterAssetRepo } from '@/db/repositories/posterAssetRepo';
import { raagRepo } from '@/db/repositories/raagRepo';
import { syncRepo } from '@/db/repositories/syncRepo';
import {
  cloudApi,
  pushAllLocalMasterDataToCloud,
  type AdminCloudRecordItem,
  type AdminMasterStatsResponse,
} from '@/services/cloudApi';
import { syncEngine } from '@/services/syncEngine';
import { useAppStore } from '@/stores/useAppStore';
import { applyCentralGlobalSettings, useAuthStore } from '@/stores/useAuthStore';
import { useTheme } from '@/theme/ThemeProvider';
import type {
  AccentPalette,
  AccessPackage,
  AppModuleKey,
  Category,
  CloudGlobalSettings,
  CloudUser,
  GujaratiFontFamily,
  PosterAsset,
  PosterAssetCategory,
  Prahar,
  Raag,
  StorageArchitecturePreset,
  ThemeMode,
} from '@/types/models';
import { confirmAction, confirmMoveToTrash } from '@/utils/confirmDialog';
import { formatBytes } from '@/utils/format';
import { copyPickedFileToAppStorage } from '@/utils/platformFile';

type AdminTab = 'users' | 'packages' | 'settings' | 'raags' | 'poster_assets' | 'master';

export default function AdminControlPanelScreen() {
  const { colors } = useTheme();
  const bumpRevision = useAppStore((s) => s.bumpRevision);
  const currentUser = useAuthStore((s) => s.user);
  const refreshSession = useAuthStore((s) => s.refreshSession);

  const [tab, setTab] = useState<AdminTab>('users');
  const [loading, setLoading] = useState(true);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const [users, setUsers] = useState<CloudUser[]>([]);
  const [userFilter, setUserFilter] = useState<'all' | 'pending' | 'approved' | 'suspended'>('all');
  const [packages, setPackages] = useState<AccessPackage[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [globalForm, setGlobalForm] = useState<CloudGlobalSettings | null>(null);
  const [masterStats, setMasterStats] = useState<AdminMasterStatsResponse | null>(null);
  const [cloudRecords, setCloudRecords] = useState<AdminCloudRecordItem[]>([]);
  const [selectedEntityFilter, setSelectedEntityFilter] = useState<string>('bhajan');
  const [adminRaags, setAdminRaags] = useState<Raag[]>([]);
  const [adminPrahars, setAdminPrahars] = useState<Prahar[]>([]);
  const [raagSearch, setRaagSearch] = useState('');
  const [raagPraharFilter, setRaagPraharFilter] = useState('All');
  const [editingRaag, setEditingRaag] = useState<Partial<Raag> | null>(null);

  // Poster Studio Google Drive Assets manager
  const [posterAssets, setPosterAssets] = useState<PosterAsset[]>([]);
  const [assetFilter, setAssetFilter] = useState<'all' | PosterAssetCategory>('all');
  const [newAssetName, setNewAssetName] = useState('');
  const [newAssetCategory, setNewAssetCategory] = useState<PosterAssetCategory>('clipart');

  // Assign Package modal
  const [assigningUser, setAssigningUser] = useState<CloudUser | null>(null);
  // Individual User Permission Overrides modal
  const [overrideUser, setOverrideUser] = useState<CloudUser | null>(null);
  const [overrideDownloadMedia, setOverrideDownloadMedia] = useState<boolean>(false);
  const [overrideExport, setOverrideExport] = useState<boolean>(false);
  const [overrideTaalKit, setOverrideTaalKit] = useState<boolean>(false);
  const [overrideViewDrm, setOverrideViewDrm] = useState<boolean>(true);

  // Create User modal
  const [newUserModal, setNewUserModal] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<'user' | 'admin'>('user');
  const [newUserPkgId, setNewUserPkgId] = useState('pkg_reader');

  // Create/Edit Package modal
  const [pkgModal, setPkgModal] = useState(false);
  const [editingPkgId, setEditingPkgId] = useState<string | null>(null);
  const [pkgName, setPkgName] = useState('');
  const [pkgDesc, setPkgDesc] = useState('');
  const [pkgModules, setPkgModules] = useState<Record<AppModuleKey, boolean>>(buildAllModulesMap(true));
  const [pkgAllCategories, setPkgAllCategories] = useState(true);
  const [pkgCategoryIds, setPkgCategoryIds] = useState<string[]>([]);
  const [pkgCaps, setPkgCaps] = useState({
    canCreateEdit: true,
    canDelete: false,
    canExport: true,
    canDownloadMedia: false,
    canViewDrmContent: true,
    canViewMasterData: true,
    canEditMasterData: false,
  });

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    try {
      const [uRes, pRes, boot, stats, cats, rList, prList, pAssets] = await Promise.all([
        cloudApi.adminListUsers('all'),
        cloudApi.adminListPackages(),
        cloudApi.bootstrap(),
        cloudApi.adminGetMasterStats(),
        categoryRepo.listCategories(),
        raagRepo.listRaags(),
        raagRepo.listPrahars(),
        posterAssetRepo.listAssets(),
      ]);
      setUsers(uRes.users);
      setPackages(pRes.packages);
      if (boot.globalSettings) setGlobalForm(boot.globalSettings);
      setMasterStats(stats);
      setCategories(cats);
      setAdminRaags(rList);
      setAdminPrahars(prList);
      setPosterAssets(pAssets);
      const recRes = await cloudApi.adminListRecords(selectedEntityFilter);
      setCloudRecords(recRes.records);
      setStatusBanner(null);
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'Unable to load admin cloud data.');
    } finally {
      setLoading(false);
    }
  }, [selectedEntityFilter]);

  useEffect(() => {
    void Promise.resolve().then(loadAdminData);
  }, [loadAdminData]);

  const openPackageEditor = (pkg?: AccessPackage) => {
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
      setPkgCaps({ ...pkg.capabilities });
    } else {
      setEditingPkgId(null);
      setPkgName('');
      setPkgDesc('');
      setPkgModules(buildAllModulesMap(false));
      setPkgAllCategories(true);
      setPkgCategoryIds([]);
      setPkgCaps({
        canCreateEdit: true,
        canDelete: false,
        canExport: false,
        canDownloadMedia: false,
        canViewDrmContent: true,
        canViewMasterData: true,
        canEditMasterData: false,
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
      const payload: Partial<AccessPackage> = {
        name: pkgName.trim(),
        description: pkgDesc.trim(),
        modules: pkgModules,
        allowedCategoryIds: pkgAllCategories ? 'all' : pkgCategoryIds,
        capabilities: pkgCaps,
      };
      if (editingPkgId) {
        await cloudApi.adminUpdatePackage(editingPkgId, payload);
      } else {
        await cloudApi.adminCreatePackage(payload);
      }
      setPkgModal(false);
      await loadAdminData();
      await refreshSession();
      setStatusBanner('Access package saved.');
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Failed to save package');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleCreateUser = async () => {
    if (!newUsername.trim() || !newEmail.trim() || newPassword.length < 6) {
      Alert.alert('Validation', 'Enter username, email, and a password of 6+ characters.');
      return;
    }
    setBusyMsg('Creating user...');
    try {
      await cloudApi.adminCreateUser({
        username: newUsername.trim(),
        email: newEmail.trim(),
        displayName: newDisplayName.trim() || newUsername.trim(),
        password: newPassword,
        role: newUserRole,
        status: 'approved',
        packageId: newUserRole === 'admin' ? 'pkg_full' : newUserPkgId,
      });
      setNewUserModal(false);
      setNewUsername('');
      setNewEmail('');
      setNewDisplayName('');
      setNewPassword('');
      await loadAdminData();
      setStatusBanner('User created and approved.');
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Could not create user');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleSaveGlobalSettings = async () => {
    if (!globalForm) return;
    setBusyMsg('Publishing common configuration to cloud...');
    try {
      const res = await cloudApi.adminUpdateGlobalSettings(globalForm);
      setGlobalForm(res.globalSettings);
      await applyCentralGlobalSettings(res.globalSettings);
      await refreshSession();
      setStatusBanner('Common app settings saved centrally for Android, iOS & Web.');
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Failed to save global settings');
    } finally {
      setBusyMsg(null);
    }
  };

  const handlePushMasterData = async () => {
    setBusyMsg('Uploading local master data to Central Cloud...');
    try {
      const res = await pushAllLocalMasterDataToCloud();
      await loadAdminData();
      bumpRevision();
      setStatusBanner(`Uploaded ${res.totalPushed} central records to Cloudflare D1.`);
    } catch (err) {
      Alert.alert('Sync Failed', err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setBusyMsg(null);
    }
  };

  const handlePullSync = async () => {
    setBusyMsg('Syncing central records down to this device...');
    try {
      const res = await syncEngine.runSyncNow({ bypassNetworkCheck: true });
      await loadAdminData();
      bumpRevision();
      setStatusBanner(`Synced: ${res.uploadedCount} pushed, ${res.downloadedCount} pulled.`);
    } catch (err) {
      Alert.alert('Sync Failed', err instanceof Error ? err.message : 'Sync failed');
    } finally {
      setBusyMsg(null);
    }
  };

  const filteredUsers = users.filter((u) =>
    userFilter === 'all' ? true : u.status === userFilter
  );
  const pendingCount = users.filter((u) => u.status === 'pending').length;

  const inputStyle = [
    styles.input,
    { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted },
  ];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
      <AppHeader
        title="Admin Control Panel"
        subtitle={`Signed in as @${currentUser?.username || 'admin'} • Central D1 Cloud`}
        showBack
        rightAction={
          <Pressable onPress={() => loadAdminData()} style={styles.iconAction}>
            <Ionicons name="refresh" size={20} color={colors.primary} />
          </Pressable>
        }
      />

      {/* Top Admin Tabs */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabStrip}>
        <Chip
          label={`Users${pendingCount > 0 ? ` (${pendingCount} Pending)` : ''}`}
          selected={tab === 'users'}
          onPress={() => setTab('users')}
        />
        <Chip label={`Packages (${packages.length})`} selected={tab === 'packages'} onPress={() => setTab('packages')} />
        <Chip label="Common Config" selected={tab === 'settings'} onPress={() => setTab('settings')} />
        <Chip label={`Raags & Prahars (${adminRaags.length})`} selected={tab === 'raags'} onPress={() => setTab('raags')} />
        <Chip label={`Poster Assets (${posterAssets.length})`} selected={tab === 'poster_assets'} onPress={() => setTab('poster_assets')} />
        <Chip label="Master Data" selected={tab === 'master'} onPress={() => setTab('master')} />
      </ScrollView>

      {busyMsg ? (
        <View style={[styles.statusStrip, { backgroundColor: `${colors.primary}15` }]}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '700' }}>{busyMsg}</Text>
        </View>
      ) : statusBanner ? (
        <View style={[styles.statusStrip, { backgroundColor: `${colors.primary}15` }]}>
          <Text style={{ color: colors.text, fontSize: 12, flex: 1 }}>{statusBanner}</Text>
        </View>
      ) : null}

      {loading && users.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 48 }}>
          {/* USERS & APPROVALS */}
          {tab === 'users' && (
            <>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <Chip label="All" selected={userFilter === 'all'} onPress={() => setUserFilter('all')} />
                  <Chip label={`Pending (${pendingCount})`} selected={userFilter === 'pending'} onPress={() => setUserFilter('pending')} color="#D97706" />
                  <Chip label="Approved" selected={userFilter === 'approved'} onPress={() => setUserFilter('approved')} color="#059669" />
                  <Chip label="Suspended" selected={userFilter === 'suspended'} onPress={() => setUserFilter('suspended')} color="#DC2626" />
                </ScrollView>
                <PrimaryButton title="+ User" onPress={() => setNewUserModal(true)} style={{ paddingVertical: 8, paddingHorizontal: 12 }} />
              </View>

              {filteredUsers.map((u) => {
                const statusColor =
                  u.status === 'approved'
                    ? '#059669'
                    : u.status === 'pending'
                      ? '#D97706'
                      : '#DC2626';
                return (
                  <Card key={u.id}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: colors.text, fontWeight: '800', fontSize: 15 }}>
                          {u.displayName} (@{u.username})
                        </Text>
                        <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{u.email}</Text>
                        <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '700', marginTop: 4 }}>
                          Package: {u.role === 'admin' ? 'Administrator (Full)' : u.packageName || u.packageId || 'None'}
                        </Text>
                        {u.notes ? (
                          <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>
                            Note: {u.notes}
                          </Text>
                        ) : null}
                      </View>
                      <View style={{ alignItems: 'flex-end', gap: 4 }}>
                        <View style={[styles.pill, { backgroundColor: `${statusColor}20` }]}>
                          <Text style={{ color: statusColor, fontSize: 11, fontWeight: '800' }}>
                            {u.status.toUpperCase()}
                          </Text>
                        </View>
                        <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '700' }}>
                          {u.role.toUpperCase()}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.actionRow}>
                      {u.status !== 'approved' ? (
                        <Chip
                          label="Approve"
                          selected
                          color="#059669"
                          onPress={async () => {
                            await cloudApi.adminUpdateUser(u.id, { status: 'approved' });
                            await loadAdminData();
                          }}
                        />
                      ) : null}
                      {u.status === 'pending' ? (
                        <Chip
                          label="Reject"
                          color="#DC2626"
                          onPress={async () => {
                            await cloudApi.adminUpdateUser(u.id, { status: 'rejected' });
                            await loadAdminData();
                          }}
                        />
                      ) : null}
                      {u.status === 'approved' && u.id !== currentUser?.id ? (
                        <Chip
                          label="Suspend"
                          color="#DC2626"
                          onPress={async () => {
                            await cloudApi.adminUpdateUser(u.id, { status: 'suspended' });
                            await loadAdminData();
                          }}
                        />
                      ) : null}
                      <Chip
                        label="Assign Package"
                        onPress={() => setAssigningUser(u)}
                      />
                      {u.role !== 'admin' ? (
                        <Chip
                          label="User Overrides"
                          onPress={() => {
                            let parsed: {
                              capabilities?: Record<string, boolean>;
                              modules?: Record<string, boolean>;
                            } = {};
                            try {
                              if (u.customPermissionsJson) parsed = JSON.parse(u.customPermissionsJson);
                            } catch {}
                            const basePkg = packages.find((p) => p.id === u.packageId);
                            setOverrideDownloadMedia(
                              parsed.capabilities?.canDownloadMedia ?? basePkg?.capabilities.canDownloadMedia ?? false
                            );
                            setOverrideExport(
                              parsed.capabilities?.canExport ?? basePkg?.capabilities.canExport ?? false
                            );
                            setOverrideViewDrm(
                              parsed.capabilities?.canViewDrmContent ?? basePkg?.capabilities.canViewDrmContent ?? true
                            );
                            setOverrideTaalKit(
                              parsed.modules?.taal_kit ?? basePkg?.modules.taal_kit ?? false
                            );
                            setOverrideUser(u);
                          }}
                        />
                      ) : null}
                      {u.id !== currentUser?.id ? (
                        <Chip
                          label={u.role === 'admin' ? 'Make User' : 'Make Admin'}
                          onPress={async () => {
                            await cloudApi.adminUpdateUser(u.id, {
                              role: u.role === 'admin' ? 'user' : 'admin',
                            });
                            await loadAdminData();
                          }}
                        />
                      ) : null}
                      {u.id !== currentUser?.id ? (
                        <Chip
                          label="Delete"
                          color="#DC2626"
                          onPress={async () => {
                            const ok = await confirmAction({
                              title: 'Delete Cloud User?',
                              message: `Remove @${u.username} permanently?`,
                              confirmLabel: 'Delete',
                              destructive: true,
                            });
                            if (ok) {
                              await cloudApi.adminDeleteUser(u.id);
                              await loadAdminData();
                            }
                          }}
                        />
                      ) : null}
                    </View>
                  </Card>
                );
              })}
            </>
          )}

          {/* ACCESS PACKAGES */}
          {tab === 'packages' && (
            <>
              <SectionTitle
                title="Master Access Packages"
                actionLabel="+ Create Package"
                onAction={() => openPackageEditor()}
              />
              {packages.map((pkg) => {
                const enabledModules = MODULE_CATALOG.filter((m) => pkg.modules[m.key] === true);
                return (
                  <Card key={pkg.id}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: colors.text, fontWeight: '800', fontSize: 15 }}>
                          {pkg.name}
                        </Text>
                        <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
                          {pkg.description || 'Custom access package'}
                        </Text>
                      </View>
                      <Chip label="Edit" selected onPress={() => openPackageEditor(pkg)} />
                    </View>

                    <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '700', marginTop: 8 }}>
                      {enabledModules.length}/{MODULE_CATALOG.length} Modules • Categories:{' '}
                      {pkg.allowedCategoryIds === 'all'
                        ? 'All'
                        : `${pkg.allowedCategoryIds.length} selected`}
                    </Text>
                    <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>
                      Edit: {pkg.capabilities.canCreateEdit ? 'Yes' : 'No'} • Delete:{' '}
                      {pkg.capabilities.canDelete ? 'Yes' : 'No'} • Export:{' '}
                      {pkg.capabilities.canExport ? 'Yes' : 'No'} • Download DRM:{' '}
                      {pkg.capabilities.canDownloadMedia ? 'Yes' : 'No'}
                    </Text>
                    {!pkg.isSystem ? (
                      <View style={{ flexDirection: 'row', marginTop: 8 }}>
                        <Chip
                          label="Delete Package"
                          color="#DC2626"
                          onPress={async () => {
                            const ok = await confirmAction({
                              title: 'Delete Access Package?',
                              message: `Users on "${pkg.name}" will fall back to Reader.`,
                              confirmLabel: 'Delete',
                              destructive: true,
                            });
                            if (ok) {
                              await cloudApi.adminDeletePackage(pkg.id);
                              await loadAdminData();
                            }
                          }}
                        />
                      </View>
                    ) : null}
                  </Card>
                );
              })}
            </>
          )}

          {/* COMMON APP SETTINGS */}
          {tab === 'settings' && globalForm && (
            <>
              <SectionTitle title="Central App Settings (Web / Android / iOS)" />
              <Card>
                <Text style={[styles.lbl, { color: colors.textSecondary }]}>Application Display Name</Text>
                <TextInput
                  style={inputStyle}
                  value={globalForm.appName}
                  onChangeText={(v) => setGlobalForm({ ...globalForm, appName: v })}
                />

                <Text style={[styles.lbl, { color: colors.textSecondary }]}>Announcement Banner (Optional)</Text>
                <TextInput
                  style={inputStyle}
                  value={globalForm.announcementBanner}
                  onChangeText={(v) => setGlobalForm({ ...globalForm, announcementBanner: v })}
                  placeholder="Shown to all signed-in users across devices"
                  placeholderTextColor={colors.textMuted}
                />

                <Text style={[styles.lbl, { color: colors.textSecondary }]}>Default Theme Mode</Text>
                <View style={styles.chipWrap}>
                  {(['system', 'light', 'dark'] as ThemeMode[]).map((m) => (
                    <Chip
                      key={m}
                      label={m}
                      selected={globalForm.defaultThemeMode === m}
                      onPress={() => setGlobalForm({ ...globalForm, defaultThemeMode: m })}
                    />
                  ))}
                </View>

                <Text style={[styles.lbl, { color: colors.textSecondary }]}>Default Accent Color</Text>
                <View style={styles.chipWrap}>
                  {(['saffron', 'indigo', 'crimson', 'teal'] as AccentPalette[]).map((c) => (
                    <Chip
                      key={c}
                      label={c}
                      selected={globalForm.defaultAccentColor === c}
                      onPress={() => setGlobalForm({ ...globalForm, defaultAccentColor: c })}
                    />
                  ))}
                </View>

                <Text style={[styles.lbl, { color: colors.textSecondary }]}>Default Gujarati Font</Text>
                <View style={styles.chipWrap}>
                  {(['noto_sans', 'noto_serif', 'system'] as GujaratiFontFamily[]).map((f) => (
                    <Chip
                      key={f}
                      label={f}
                      selected={globalForm.defaultGujaratiFont === f}
                      onPress={() => setGlobalForm({ ...globalForm, defaultGujaratiFont: f })}
                    />
                  ))}
                </View>

                <Text style={[styles.lbl, { color: colors.textSecondary }]}>Default Central Storage Mode</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 6 }}>
                  {(
                    [
                      ['central_cloud_only', 'Central Cloud D1'],
                      ['google_drive_plus_central_cloud', 'Drive + Central D1'],
                      ['google_drive_only', 'Google Drive'],
                      ['individual_local', 'Local Only'],
                    ] as [StorageArchitecturePreset, string][]
                  ).map(([id, lbl]) => (
                    <Chip
                      key={id}
                      label={lbl}
                      selected={globalForm.defaultStorageMode === id}
                      onPress={() => setGlobalForm({ ...globalForm, defaultStorageMode: id })}
                    />
                  ))}
                </ScrollView>

                <Text style={[styles.lbl, { color: colors.textSecondary }]}>Default Package for New Users</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 6 }}>
                  {packages.map((p) => (
                    <Chip
                      key={p.id}
                      label={p.name}
                      selected={globalForm.defaultPackageId === p.id}
                      onPress={() => setGlobalForm({ ...globalForm, defaultPackageId: p.id })}
                    />
                  ))}
                </ScrollView>

                <View style={styles.switchRow}>
                  <Text style={{ color: colors.text, fontWeight: '600', flex: 1 }}>Allow User Self-Registration</Text>
                  <Switch
                    value={globalForm.allowSelfRegistration}
                    onValueChange={(v) => setGlobalForm({ ...globalForm, allowSelfRegistration: v })}
                  />
                </View>
                <View style={styles.switchRow}>
                  <Text style={{ color: colors.text, fontWeight: '600', flex: 1 }}>Require Admin Approval</Text>
                  <Switch
                    value={globalForm.requireAdminApproval}
                    onValueChange={(v) => setGlobalForm({ ...globalForm, requireAdminApproval: v })}
                  />
                </View>
                <View style={styles.switchRow}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={{ color: colors.text, fontWeight: '600' }}>
                      Allow Admin Login in End-User App
                    </Text>
                    <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                      When enabled, Admin can sign in inside the normal user app with full unrestricted access; when disabled, Admin signs in via /admin-portal.
                    </Text>
                  </View>
                  <Switch
                    value={globalForm.allowAdminSelfLogin !== false}
                    onValueChange={(v) => setGlobalForm({ ...globalForm, allowAdminSelfLogin: v })}
                  />
                </View>
                <View style={styles.switchRow}>
                  <Text style={{ color: colors.danger, fontWeight: '700', flex: 1 }}>Maintenance Mode (Admin Only)</Text>
                  <Switch
                    value={globalForm.maintenanceMode}
                    onValueChange={(v) => setGlobalForm({ ...globalForm, maintenanceMode: v })}
                  />
                </View>

                <PrimaryButton
                  title="Save & Publish Common Settings"
                  icon="cloud-upload"
                  onPress={handleSaveGlobalSettings}
                  style={{ marginTop: 14 }}
                />
                <PrimaryButton
                  title="Open Dedicated Admin Portal (/admin-portal)"
                  icon="shield-checkmark-outline"
                  variant="outline"
                  onPress={() => router.push('/admin-portal' as never)}
                  style={{ marginTop: 8 }}
                />
              </Card>
            </>
          )}

          {/* RAAG & PRAHAR MASTER MANAGEMENT */}
          {tab === 'raags' && (
            <>
              <SectionTitle title="8-Prahar Time Schedule" />
              <Card>
                {adminPrahars.map((p, idx) => (
                  <View key={p.id} style={[styles.statLine, { alignItems: 'center', gap: 8 }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>
                        {p.indexNumber}. {p.gujaratiName}
                      </Text>
                      <Text style={{ color: colors.textMuted, fontSize: 11 }}>{p.name}</Text>
                    </View>
                    <TextInput
                      value={p.startTime24}
                      onChangeText={(v) =>
                        setAdminPrahars((prev) => prev.map((x, i) => (i === idx ? { ...x, startTime24: v } : x)))
                      }
                      style={[...inputStyle, { width: 72, textAlign: 'center', paddingVertical: 5 }]}
                    />
                    <Text style={{ color: colors.textMuted }}>–</Text>
                    <TextInput
                      value={p.endTime24}
                      onChangeText={(v) =>
                        setAdminPrahars((prev) => prev.map((x, i) => (i === idx ? { ...x, endTime24: v } : x)))
                      }
                      style={[...inputStyle, { width: 72, textAlign: 'center', paddingVertical: 5 }]}
                    />
                  </View>
                ))}
                <PrimaryButton
                  title="Save Prahar Timetable & Queue Sync"
                  icon="time-outline"
                  onPress={async () => {
                    setBusyMsg('Updating Prahar timetable...');
                    try {
                      for (const p of adminPrahars) {
                        await raagRepo.updatePraharSchedule(p.id, {
                          startTime24: p.startTime24,
                          endTime24: p.endTime24,
                          name: p.name,
                        });
                      }
                      bumpRevision();
                      setStatusBanner('Prahar schedule saved locally and queued for sync.');
                    } finally {
                      setBusyMsg(null);
                    }
                  }}
                  style={{ marginTop: 10 }}
                />
              </Card>

              <SectionTitle
                title={`Classical & Santvani Raags (${adminRaags.length})`}
                actionLabel="+ Add Raag"
                onAction={() =>
                  setEditingRaag({
                    name: '',
                    gujaratiName: '',
                    hindiName: '',
                    thaat: 'Kalyan',
                    jaati: 'Sampurna-Sampurna',
                    vadi: 'Ga (G)',
                    samvadi: 'Ni (N)',
                    aaroh: "S R G M P D N S'",
                    avaroh: "S' N D P M G R S",
                    pakad: '',
                    singingTime: '18:00 - 21:00',
                    praharId: adminPrahars[4]?.id || 'prahar-5',
                    praharName: adminPrahars[4]?.name || 'Pratham Prahar (Night)',
                    moodRasa: 'Devotional',
                  })
                }
              />
              <TextInput
                value={raagSearch}
                onChangeText={setRaagSearch}
                placeholder="Search Raag name, Gujarati, Thaat..."
                placeholderTextColor={colors.textMuted}
                style={[...inputStyle, { marginBottom: 8 }]}
              />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
                <Chip
                  label="All Prahars"
                  selected={raagPraharFilter === 'All'}
                  onPress={() => setRaagPraharFilter('All')}
                />
                {adminPrahars.map((p) => (
                  <Chip
                    key={p.id}
                    label={`${p.indexNumber}. ${p.timeOfDayLabel}`}
                    selected={raagPraharFilter === p.id}
                    onPress={() => setRaagPraharFilter(p.id)}
                  />
                ))}
              </ScrollView>

              {adminRaags
                .filter((r) => {
                  if (raagPraharFilter !== 'All' && r.praharId !== raagPraharFilter) return false;
                  if (raagSearch.trim()) {
                    const q = raagSearch.trim().toLowerCase();
                    return (
                      r.name.toLowerCase().includes(q) ||
                      r.gujaratiName.toLowerCase().includes(q) ||
                      r.thaat.toLowerCase().includes(q)
                    );
                  }
                  return true;
                })
                .map((r) => (
                  <Card key={r.id}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: colors.text, fontWeight: '800', fontSize: 15 }}>
                          {r.name} {r.gujaratiName ? `(${r.gujaratiName})` : ''}
                        </Text>
                        <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
                          Thaat: {r.thaat} • {r.praharName} ({r.singingTime})
                        </Text>
                        <Text numberOfLines={1} style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>
                          Aaroh: {r.aaroh} • Vadi: {r.vadi}
                        </Text>
                      </View>
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        <Chip label="Edit" selected onPress={() => setEditingRaag(r)} />
                        <Chip
                          label="Trash"
                          color="#DC2626"
                          onPress={async () => {
                            const ok = await confirmMoveToTrash(r.name);
                            if (!ok) return;
                            await raagRepo.softDeleteRaag(r.id);
                            bumpRevision();
                            await loadAdminData();
                          }}
                        />
                      </View>
                    </View>
                  </Card>
                ))}
            </>
          )}

          {/* MASTER DATA */}
          {tab === 'master' && (
            <>
              <Card>
                <Text style={{ color: colors.text, fontWeight: '800', fontSize: 15 }}>
                  Central Cloud Master Data Sync
                </Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4 }}>
                  Push your current local Categories, Bhajans, Raags, Prahars, Events, Music & Performance Lists to Cloudflare D1 so Android, iOS & Web share one master library.
                </Text>
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                  <PrimaryButton
                    title="Push Local -> Cloud"
                    icon="cloud-upload-outline"
                    onPress={handlePushMasterData}
                    style={{ flex: 1 }}
                  />
                  <PrimaryButton
                    title="Sync Both Ways"
                    icon="sync"
                    variant="outline"
                    onPress={handlePullSync}
                    style={{ flex: 1 }}
                  />
                </View>
                <PrimaryButton
                  title="Reset to Fresh Central Database"
                  icon="refresh-circle-outline"
                  variant="danger"
                  onPress={async () => {
                    const ok = await confirmAction({
                      title: 'Reset Central Cloud Database?',
                      message:
                        'This clears all synced records in Cloudflare D1 and resets global settings to defaults while keeping your Admin account intact.',
                      confirmLabel: 'Reset Database',
                      destructive: true,
                    });
                    if (!ok) return;
                    setBusyMsg('Resetting central database...');
                    try {
                      const res = await cloudApi.adminResetDatabase(false);
                      setGlobalForm(res.globalSettings);
                      await applyCentralGlobalSettings(res.globalSettings);
                      await loadAdminData();
                      setStatusBanner('Central D1 database reset cleanly to fresh defaults.');
                    } catch (err) {
                      Alert.alert('Reset Failed', err instanceof Error ? err.message : 'Unable to reset.');
                    } finally {
                      setBusyMsg(null);
                    }
                  }}
                  style={{ marginTop: 10 }}
                />
              </Card>

              <SectionTitle title="Central Database Counts" />
              <Card>
                {masterStats?.recordCounts?.length ? (
                  masterStats.recordCounts.map((rc) => (
                    <View key={rc.entity_type} style={styles.statLine}>
                      <Text style={{ color: colors.text, fontWeight: '700' }}>{rc.entity_type}</Text>
                      <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                        {rc.active_count} active • {rc.trashed_count} trashed
                      </Text>
                    </View>
                  ))
                ) : (
                  <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                    No records in Central Cloud yet. Tap &ldquo;Push Local -&gt; Cloud&rdquo; above to seed D1.
                  </Text>
                )}
              </Card>

              <SectionTitle title="Inspect Central Records" />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
                {['bhajan', 'category', 'raag', 'taal_kit_item', 'event_booking', 'performance_list', 'pdf_book', 'music_track'].map(
                  (et) => (
                    <Chip
                      key={et}
                      label={et}
                      selected={selectedEntityFilter === et}
                      onPress={() => setSelectedEntityFilter(et)}
                    />
                  )
                )}
              </ScrollView>
              {cloudRecords.map((rec) => {
                const title = String(rec.payload.title || rec.payload.name || rec.entityId);
                return (
                  <Card key={`${rec.entityType}:${rec.entityId}`}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                      <View style={{ flex: 1 }}>
                        <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '700' }}>
                          {title}
                        </Text>
                        <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                          {rec.entityId} • {rec.isDeleted ? 'TRASHED' : 'ACTIVE'} • {rec.updatedAt.slice(0, 10)}
                        </Text>
                      </View>
                      <Chip
                        label="Remove"
                        color="#DC2626"
                        onPress={async () => {
                          const ok = await confirmAction({
                            title: 'Delete Central Record?',
                            message: `Permanently delete "${title}" from Cloudflare D1?`,
                            confirmLabel: 'Delete',
                            destructive: true,
                          });
                          if (ok) {
                            await cloudApi.adminDeleteRecord(rec.entityType, rec.entityId);
                            await loadAdminData();
                          }
                        }}
                      />
                    </View>
                  </Card>
                );
              })}
            </>
          )}

          {/* POSTER STUDIO GOOGLE DRIVE ASSETS */}
          {tab === 'poster_assets' && (
            <>
              <Card>
                <Text style={{ color: colors.text, fontWeight: '800', fontSize: 15 }}>
                  Poster Studio Drive Assets (Posters/Poster Assets)
                </Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4 }}>
                  Upload PNG, JPG, WebP or SVG Clip Art, Social Badges, Calligraphy titles, Backgrounds & Frames. They sync automatically to Google Drive (`Sur Sangrah/Posters/Poster Assets`) and appear directly inside Poster Studio for authorized users.
                </Text>

                <TextInput
                  value={newAssetName}
                  onChangeText={setNewAssetName}
                  placeholder="Asset display name (optional — defaults to filename)"
                  placeholderTextColor={colors.textMuted}
                  style={[...inputStyle, { marginTop: 10 }]}
                />

                <Text style={{ color: colors.textSecondary, fontSize: 11, fontWeight: '700', marginTop: 10, marginBottom: 6 }}>
                  Category Folder Tag
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
                  {(
                    [
                      ['clipart', 'Clip Art'],
                      ['social', 'Social & Icons'],
                      ['calligraphy', 'Calligraphy'],
                      ['background', 'Backgrounds'],
                      ['frame', 'Frames'],
                    ] as [PosterAssetCategory, string][]
                  ).map(([catKey, label]) => (
                    <Chip
                      key={catKey}
                      label={label}
                      selected={newAssetCategory === catKey}
                      onPress={() => setNewAssetCategory(catKey)}
                    />
                  ))}
                </ScrollView>

                <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
                  <PrimaryButton
                    title="Upload Asset to Drive"
                    icon="cloud-upload-outline"
                    style={{ flex: 1, minWidth: 160 }}
                    onPress={async () => {
                      const picked = await DocumentPicker.getDocumentAsync({
                        type: ['image/*', 'image/svg+xml'],
                        copyToCacheDirectory: true,
                      });
                      if (picked.canceled || !picked.assets[0]) return;
                      const file = picked.assets[0];
                      setBusyMsg(`Uploading "${file.name}" to Poster Assets...`);
                      try {
                        const resolvedMime =
                          file.mimeType || (file.name.endsWith('.svg') ? 'image/svg+xml' : 'image/png');
                        const stored = await copyPickedFileToAppStorage(
                          'poster_assets',
                          file.name,
                          file.uri,
                          file.size || undefined,
                          resolvedMime
                        );
                        await posterAssetRepo.createAsset({
                          name: newAssetName.trim() || file.name.replace(/\.[^/.]+$/, ''),
                          assetCategory: newAssetCategory,
                          mimeType: resolvedMime,
                          fileName: file.name,
                          fileSizeBytes: stored.size || file.size || 0,
                          localPath: stored.uri,
                          tags: [newAssetCategory, 'admin-upload'],
                        });
                        setNewAssetName('');
                        if (await syncRepo.getDriveAccount()) {
                          await syncEngine.runSyncNow({ bypassNetworkCheck: true }).catch(() => undefined);
                        }
                        await loadAdminData();
                        bumpRevision();
                        setStatusBanner(`Added "${file.name}" to Poster Studio (${newAssetCategory}).`);
                      } catch (err) {
                        Alert.alert('Upload Failed', err instanceof Error ? err.message : 'Unable to upload asset');
                      } finally {
                        setBusyMsg(null);
                      }
                    }}
                  />
                  <PrimaryButton
                    title="Sync Drive Assets"
                    icon="sync-outline"
                    variant="outline"
                    style={{ flex: 1, minWidth: 140 }}
                    onPress={async () => {
                      if (!(await syncRepo.getDriveAccount())) {
                        Alert.alert('Connect Google Drive', 'Connect Google Drive in Cloud Storage & Sync first.');
                        return;
                      }
                      setBusyMsg('Syncing Posters/Poster Assets from Google Drive...');
                      try {
                        const res = await syncEngine.runSyncNow({ bypassNetworkCheck: true });
                        await loadAdminData();
                        bumpRevision();
                        setStatusBanner(`Drive sync complete (${res.downloadedCount} pulled, ${res.uploadedCount} uploaded).`);
                      } catch (err) {
                        Alert.alert('Sync Failed', err instanceof Error ? err.message : 'Sync failed');
                      } finally {
                        setBusyMsg(null);
                      }
                    }}
                  />
                </View>
              </Card>

              <SectionTitle title={`Catalog Assets (${posterAssets.length})`} />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
                {(
                  [
                    ['all', 'All'],
                    ['clipart', 'Clip Art'],
                    ['social', 'Social'],
                    ['calligraphy', 'Calligraphy'],
                    ['background', 'Backgrounds'],
                    ['frame', 'Frames'],
                  ] as ['all' | PosterAssetCategory, string][]
                ).map(([k, lbl]) => (
                  <Chip key={k} label={lbl} selected={assetFilter === k} onPress={() => setAssetFilter(k)} />
                ))}
              </ScrollView>

              {posterAssets
                .filter((a) => assetFilter === 'all' || a.assetCategory === assetFilter)
                .map((asset) => (
                  <Card key={asset.id}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '700', fontSize: 14 }}>
                          {asset.name}
                        </Text>
                        <Text style={{ color: colors.textSecondary, fontSize: 11, marginTop: 2 }}>
                          {asset.assetCategory.toUpperCase()} • {asset.fileName} • {formatBytes(asset.fileSizeBytes)}
                        </Text>
                        <Text style={{ color: asset.cloudFileId ? '#059669' : colors.textMuted, fontSize: 11, marginTop: 2 }}>
                          {asset.cloudFileId ? 'Synced in Google Drive' : asset.svgMarkup ? 'Built-in Offline Vector' : `Status: ${asset.syncStatus}`}
                        </Text>
                      </View>
                      <Chip
                        label="Trash"
                        color="#DC2626"
                        onPress={async () => {
                          const ok = await confirmMoveToTrash(asset.name);
                          if (!ok) return;
                          await posterAssetRepo.softDelete(asset.id);
                          bumpRevision();
                          await loadAdminData();
                          setStatusBanner(`Moved "${asset.name}" to Master Trash.`);
                        }}
                      />
                    </View>
                  </Card>
                ))}
            </>
          )}
        </ScrollView>
      )}

      {/* Assign Package Modal */}
      <Modal visible={Boolean(assigningUser)} transparent animationType="fade" onRequestClose={() => setAssigningUser(null)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>
              Assign Access Package: @{assigningUser?.username}
            </Text>
            <ScrollView style={{ maxHeight: 320, marginVertical: 12 }}>
              {packages.map((p) => (
                <Pressable
                  key={p.id}
                  onPress={async () => {
                    if (!assigningUser) return;
                    await cloudApi.adminUpdateUser(assigningUser.id, { packageId: p.id });
                    setAssigningUser(null);
                    await loadAdminData();
                  }}
                  style={[
                    styles.pkgOption,
                    {
                      borderColor: assigningUser?.packageId === p.id ? colors.primary : colors.border,
                      backgroundColor:
                        assigningUser?.packageId === p.id ? `${colors.primary}12` : colors.surfaceMuted,
                    },
                  ]}
                >
                  <Text style={{ color: colors.text, fontWeight: '700' }}>{p.name}</Text>
                  <Text style={{ color: colors.textSecondary, fontSize: 11 }}>{p.description}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <PrimaryButton title="Close" variant="outline" onPress={() => setAssigningUser(null)} />
          </View>
        </View>
      </Modal>

      {/* Create User Modal */}
      <Modal visible={newUserModal} transparent animationType="slide" onRequestClose={() => setNewUserModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16, marginBottom: 10 }}>
              Create Approved User
            </Text>
            <TextInput style={inputStyle} placeholder="Display Name" placeholderTextColor={colors.textMuted} value={newDisplayName} onChangeText={setNewDisplayName} />
            <TextInput style={[...inputStyle, { marginTop: 8 }]} placeholder="Username" placeholderTextColor={colors.textMuted} autoCapitalize="none" value={newUsername} onChangeText={setNewUsername} />
            <TextInput style={[...inputStyle, { marginTop: 8 }]} placeholder="Email" placeholderTextColor={colors.textMuted} autoCapitalize="none" value={newEmail} onChangeText={setNewEmail} />
            <TextInput style={[...inputStyle, { marginTop: 8 }]} placeholder="Password (6+ chars)" placeholderTextColor={colors.textMuted} secureTextEntry value={newPassword} onChangeText={setNewPassword} />
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
              <Chip label="User" selected={newUserRole === 'user'} onPress={() => setNewUserRole('user')} />
              <Chip label="Admin" selected={newUserRole === 'admin'} onPress={() => setNewUserRole('admin')} />
            </View>
            {newUserRole === 'user' ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
                {packages.map((p) => (
                  <Chip key={p.id} label={p.name} selected={newUserPkgId === p.id} onPress={() => setNewUserPkgId(p.id)} />
                ))}
              </ScrollView>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              <PrimaryButton title="Cancel" variant="outline" onPress={() => setNewUserModal(false)} style={{ flex: 1 }} />
              <PrimaryButton title="Create User" onPress={handleCreateUser} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>

      {/* Individual User Access Override Modal */}
      <Modal visible={Boolean(overrideUser)} transparent animationType="fade" onRequestClose={() => setOverrideUser(null)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>
              Individual Access Override: @{overrideUser?.username}
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4 }}>
              Grant or restrict DRM downloads, exports, and Taal Kit for this individual user.
            </Text>
            <View style={{ marginVertical: 12 }}>
              <View style={styles.switchRow}>
                <Text style={{ color: colors.text, flex: 1 }}>Allow Downloading DRM MP3/MP4/PDF</Text>
                <Switch value={overrideDownloadMedia} onValueChange={setOverrideDownloadMedia} />
              </View>
              <View style={styles.switchRow}>
                <Text style={{ color: colors.text, flex: 1 }}>Allow Export / Save Files</Text>
                <Switch value={overrideExport} onValueChange={setOverrideExport} />
              </View>
              <View style={styles.switchRow}>
                <Text style={{ color: colors.text, flex: 1 }}>Allow In-App DRM Stream / View</Text>
                <Switch value={overrideViewDrm} onValueChange={setOverrideViewDrm} />
              </View>
              <View style={styles.switchRow}>
                <Text style={{ color: colors.text, flex: 1 }}>Allow Taal Kit Module</Text>
                <Switch value={overrideTaalKit} onValueChange={setOverrideTaalKit} />
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <PrimaryButton
                title="Clear Override"
                variant="outline"
                onPress={async () => {
                  if (!overrideUser) return;
                  await cloudApi.adminUpdateUser(overrideUser.id, { customPermissionsJson: null });
                  setOverrideUser(null);
                  await loadAdminData();
                }}
                style={{ flex: 1 }}
              />
              <PrimaryButton
                title="Save Override"
                onPress={async () => {
                  if (!overrideUser) return;
                  await cloudApi.adminUpdateUser(overrideUser.id, {
                    customPermissionsJson: JSON.stringify({
                      modules: { taal_kit: overrideTaalKit },
                      capabilities: {
                        canDownloadMedia: overrideDownloadMedia,
                        canExport: overrideExport,
                        canViewDrmContent: overrideViewDrm,
                      },
                    }),
                  });
                  setOverrideUser(null);
                  await loadAdminData();
                }}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* Create/Edit Package Modal */}
      <Modal visible={pkgModal} transparent animationType="slide" onRequestClose={() => setPkgModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalBox, { backgroundColor: colors.surface, borderColor: colors.border, maxHeight: '88%' }]}>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>
              {editingPkgId ? 'Edit Access Package' : 'Create Access Package'}
            </Text>
            <ScrollView style={{ marginVertical: 10 }}>
              <TextInput style={inputStyle} placeholder="Package Name" placeholderTextColor={colors.textMuted} value={pkgName} onChangeText={setPkgName} />
              <TextInput style={[...inputStyle, { marginTop: 8 }]} placeholder="Description" placeholderTextColor={colors.textMuted} value={pkgDesc} onChangeText={setPkgDesc} />

              <Text style={[styles.lbl, { color: colors.primary, marginTop: 12 }]}>DATA CAPABILITIES</Text>
              {(
                [
                  ['canCreateEdit', 'Allow Create & Edit'],
                  ['canDelete', 'Allow Delete / Move to Trash'],
                  ['canExport', 'Allow Exports & Backups'],
                  ['canDownloadMedia', 'Allow Downloading DRM Media (MP3/MP4/PDF)'],
                  ['canViewDrmContent', 'Allow In-App DRM Stream/Read'],
                  ['canViewMasterData', 'Allow Viewing Master Data'],
                  ['canEditMasterData', 'Allow Editing Shared Master Data / Taal Kit'],
                ] as const
              ).map(([k, label]) => (
                <View key={k} style={styles.switchRow}>
                  <Text style={{ color: colors.text, fontSize: 13, flex: 1 }}>{label}</Text>
                  <Switch
                    value={pkgCaps[k]}
                    onValueChange={(v) => setPkgCaps((prev) => ({ ...prev, [k]: v }))}
                  />
                </View>
              ))}

              <Text style={[styles.lbl, { color: colors.primary, marginTop: 12 }]}>CATEGORY DATA ACCESS</Text>
              <View style={styles.switchRow}>
                <Text style={{ color: colors.text, fontSize: 13, flex: 1 }}>Allow All Categories</Text>
                <Switch value={pkgAllCategories} onValueChange={setPkgAllCategories} />
              </View>
              {!pkgAllCategories ? (
                <View style={styles.chipWrap}>
                  {categories.map((cat) => {
                    const selected = pkgCategoryIds.includes(cat.id);
                    return (
                      <Chip
                        key={cat.id}
                        label={cat.name}
                        selected={selected}
                        onPress={() =>
                          setPkgCategoryIds((prev) =>
                            selected ? prev.filter((id) => id !== cat.id) : [...prev, cat.id]
                          )
                        }
                      />
                    );
                  })}
                </View>
              ) : null}

              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 }}>
                <Text style={[styles.lbl, { color: colors.primary }]}>ALLOWED MODULES & MENUS</Text>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <Chip label="All" onPress={() => setPkgModules(buildAllModulesMap(true))} />
                  <Chip label="None" onPress={() => setPkgModules(buildAllModulesMap(false))} />
                </View>
              </View>
              {MODULE_CATALOG.map((m) => (
                <View key={m.key} style={styles.switchRow}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={{ color: colors.text, fontSize: 13, fontWeight: '600' }}>{m.label}</Text>
                    <Text style={{ color: colors.textMuted, fontSize: 11 }}>{m.description}</Text>
                  </View>
                  <Switch
                    value={pkgModules[m.key] === true}
                    onValueChange={(v) => setPkgModules((prev) => ({ ...prev, [m.key]: v }))}
                  />
                </View>
              ))}
            </ScrollView>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <PrimaryButton title="Cancel" variant="outline" onPress={() => setPkgModal(false)} style={{ flex: 1 }} />
              <PrimaryButton title="Save Package" onPress={handleSavePackage} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>

      {/* Create / Edit Raag Modal */}
      <Modal visible={Boolean(editingRaag)} transparent animationType="slide" onRequestClose={() => setEditingRaag(null)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalBox, { backgroundColor: colors.surface, borderColor: colors.border, maxHeight: '90%' }]}>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16, marginBottom: 8 }}>
              {editingRaag?.id ? `Edit Raag: ${editingRaag.name}` : 'Create Master Raag'}
            </Text>
            {editingRaag ? (
              <ScrollView style={{ marginBottom: 10 }}>
                <TextInput
                  style={inputStyle}
                  placeholder="Raag Name (English) *"
                  placeholderTextColor={colors.textMuted}
                  value={editingRaag.name || ''}
                  onChangeText={(v) => setEditingRaag({ ...editingRaag, name: v })}
                />
                <TextInput
                  style={[...inputStyle, { marginTop: 8 }]}
                  placeholder="Gujarati Name (e.g. યમન)"
                  placeholderTextColor={colors.textMuted}
                  value={editingRaag.gujaratiName || ''}
                  onChangeText={(v) => setEditingRaag({ ...editingRaag, gujaratiName: v })}
                />
                <TextInput
                  style={[...inputStyle, { marginTop: 8 }]}
                  placeholder="Thaat (e.g. Kalyan, Bhairav, Kafi)"
                  placeholderTextColor={colors.textMuted}
                  value={editingRaag.thaat || ''}
                  onChangeText={(v) => setEditingRaag({ ...editingRaag, thaat: v })}
                />
                <Text style={[styles.lbl, { color: colors.textSecondary }]}>Assign Prahar</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  {adminPrahars.map((p) => (
                    <Chip
                      key={p.id}
                      label={`${p.indexNumber}. ${p.timeOfDayLabel}`}
                      selected={editingRaag.praharId === p.id}
                      onPress={() =>
                        setEditingRaag({
                          ...editingRaag,
                          praharId: p.id,
                          praharName: p.name,
                          singingTime: `${p.startTime24} - ${p.endTime24}`,
                        })
                      }
                    />
                  ))}
                </ScrollView>
                <TextInput
                  style={[...inputStyle, { marginTop: 8 }]}
                  placeholder="Singing Time Window (e.g. 18:00 - 21:00)"
                  placeholderTextColor={colors.textMuted}
                  value={editingRaag.singingTime || ''}
                  onChangeText={(v) => setEditingRaag({ ...editingRaag, singingTime: v })}
                />
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                  <TextInput
                    style={[...inputStyle, { flex: 1 }]}
                    placeholder="Vadi (e.g. Ga)"
                    placeholderTextColor={colors.textMuted}
                    value={editingRaag.vadi || ''}
                    onChangeText={(v) => setEditingRaag({ ...editingRaag, vadi: v })}
                  />
                  <TextInput
                    style={[...inputStyle, { flex: 1 }]}
                    placeholder="Samvadi (e.g. Ni)"
                    placeholderTextColor={colors.textMuted}
                    value={editingRaag.samvadi || ''}
                    onChangeText={(v) => setEditingRaag({ ...editingRaag, samvadi: v })}
                  />
                </View>
                <TextInput
                  style={[...inputStyle, { marginTop: 8 }]}
                  placeholder="Aaroh (S R G M# D N S')"
                  placeholderTextColor={colors.textMuted}
                  value={editingRaag.aaroh || ''}
                  onChangeText={(v) => setEditingRaag({ ...editingRaag, aaroh: v })}
                />
                <TextInput
                  style={[...inputStyle, { marginTop: 8 }]}
                  placeholder="Avaroh (S' N D P M# G R S)"
                  placeholderTextColor={colors.textMuted}
                  value={editingRaag.avaroh || ''}
                  onChangeText={(v) => setEditingRaag({ ...editingRaag, avaroh: v })}
                />
                <TextInput
                  style={[...inputStyle, { marginTop: 8 }]}
                  placeholder="Pakad & Notes"
                  placeholderTextColor={colors.textMuted}
                  value={editingRaag.pakad || ''}
                  onChangeText={(v) => setEditingRaag({ ...editingRaag, pakad: v })}
                />
                <TextInput
                  style={[...inputStyle, { marginTop: 8 }]}
                  placeholder="Mood / Rasa"
                  placeholderTextColor={colors.textMuted}
                  value={editingRaag.moodRasa || ''}
                  onChangeText={(v) => setEditingRaag({ ...editingRaag, moodRasa: v })}
                />
              </ScrollView>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <PrimaryButton title="Cancel" variant="outline" onPress={() => setEditingRaag(null)} style={{ flex: 1 }} />
              <PrimaryButton
                title="Save Raag"
                onPress={async () => {
                  if (!editingRaag?.name?.trim()) {
                    Alert.alert('Required', 'Enter a Raag name.');
                    return;
                  }
                  await raagRepo.createOrUpdateRaag({
                    ...editingRaag,
                    name: editingRaag.name.trim(),
                  });
                  setEditingRaag(null);
                  bumpRevision();
                  await loadAdminData();
                }}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  tabStrip: { paddingHorizontal: 14, paddingVertical: 8, maxHeight: 54 },
  statusStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 14,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  iconAction: { padding: 8 },
  pill: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  lbl: { fontSize: 12, fontWeight: '700', marginTop: 10, marginBottom: 4 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  statLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#CBD5E144',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
  },
  modalBox: {
    width: '100%',
    maxWidth: 500,
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
  },
  pkgOption: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    marginBottom: 8,
  },
});
