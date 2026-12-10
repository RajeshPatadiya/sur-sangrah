import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { ADMIN_THEME, AdminDashboardShell } from '@/components/admin/AdminDashboardShell';
import { Chip, PrimaryButton } from '@/components/ui';
import { computePlanExpiryIso, isUserPlanExpired, PLAN_DURATIONS } from '@/config/accessControl';
import { cloudApi } from '@/services/cloudApi';
import { useAuthStore } from '@/stores/useAuthStore';
import type { AccessPackage, CloudUser, PlanDurationId } from '@/types/models';
import { confirmAction } from '@/utils/confirmDialog';

export default function AdminPanelUsersScreen() {
  const refreshSession = useAuthStore((s) => s.refreshSession);
  const [users, setUsers] = useState<CloudUser[]>([]);
  const [packages, setPackages] = useState<AccessPackage[]>([]);
  const [userFilter, setUserFilter] = useState<'all' | 'pending' | 'approved' | 'suspended'>('all');
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const [assigningUser, setAssigningUser] = useState<CloudUser | null>(null);
  const [selectedPlanDuration, setSelectedPlanDuration] = useState<PlanDurationId>('1_year');
  const [overrideUser, setOverrideUser] = useState<CloudUser | null>(null);
  const [overrideDownloadMedia, setOverrideDownloadMedia] = useState(false);
  const [overrideExport, setOverrideExport] = useState(false);
  const [overrideTaalKit, setOverrideTaalKit] = useState(false);
  const [overrideViewDrm, setOverrideViewDrm] = useState(true);
  const [overrideCustomStorage, setOverrideCustomStorage] = useState(false);

  const [newUserModal, setNewUserModal] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<'user' | 'admin'>('user');
  const [newUserPkgId, setNewUserPkgId] = useState('pkg_free');
  const [newUserDuration, setNewUserDuration] = useState<PlanDurationId>('1_year');

  const load = useCallback(async () => {
    try {
      const [uRes, pRes] = await Promise.all([
        cloudApi.adminListUsers('all'),
        cloudApi.adminListPackages(),
      ]);
      setUsers(uRes.users);
      setPackages(pRes.packages);
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Unable to load users');
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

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
        planDuration: newUserRole === 'admin' ? 'lifetime' : newUserDuration,
      });
      setNewUserModal(false);
      setNewUsername('');
      setNewEmail('');
      setNewDisplayName('');
      setNewPassword('');
      await load();
      setBanner('User created and approved.');
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Could not create user');
    } finally {
      setBusyMsg(null);
    }
  };

  const pendingCount = users.filter((u) => u.status === 'pending').length;
  const filtered = users.filter((u) => (userFilter === 'all' ? true : u.status === userFilter));

  return (
    <AdminDashboardShell
      activeKey="users"
      title="Users, SaaS Plans & Billing Durations"
      subtitle={`${users.length} accounts (${pendingCount} pending) • Assign 1 Mo – Lifetime plans`}
      onRefresh={load}
      busyMsg={busyMsg}
      statusBanner={banner}
    >
      <View style={styles.toolbarRow}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <Chip label="All" selected={userFilter === 'all'} onPress={() => setUserFilter('all')} />
            <Chip label={`Pending (${pendingCount})`} selected={userFilter === 'pending'} onPress={() => setUserFilter('pending')} color="#D97706" />
            <Chip label="Approved" selected={userFilter === 'approved'} onPress={() => setUserFilter('approved')} color="#059669" />
            <Chip label="Suspended" selected={userFilter === 'suspended'} onPress={() => setUserFilter('suspended')} color="#DC2626" />
          </View>
        </ScrollView>
        <Chip label="+ Add User" selected color={ADMIN_THEME.accent} onPress={() => setNewUserModal(true)} />
      </View>

      {filtered.map((u) => (
        <View key={u.id} style={styles.card}>
          <View style={styles.userHeader}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={styles.userName}>
                {u.displayName} (@{u.username})
              </Text>
              <Text numberOfLines={1} style={styles.userEmail}>{u.email}</Text>
              <Text style={styles.userMeta}>
                Role: {u.role.toUpperCase()} • Plan: {u.packageName || u.packageId || 'Free'}
                {u.planDuration ? ` • ${PLAN_DURATIONS.find((d) => d.id === u.planDuration)?.shortLabel || u.planDuration}` : ''}
                {u.planExpiresAt && u.planDuration !== 'lifetime'
                  ? ` (Exp: ${u.planExpiresAt.slice(0, 10)}${isUserPlanExpired(u) ? ' EXPIRED -> FREE' : ''})`
                  : ''}
                {u.allowCustomStorage ? ' • Own Storage OK' : ''}
              </Text>
            </View>
            <View
              style={[
                styles.statusBadge,
                {
                  backgroundColor:
                    u.status === 'approved'
                      ? ADMIN_THEME.emeraldSoft
                      : u.status === 'pending'
                        ? ADMIN_THEME.amberSoft
                        : ADMIN_THEME.dangerSoft,
                },
              ]}
            >
              <Text
                style={{
                  fontSize: 10,
                  fontWeight: '800',
                  color:
                    u.status === 'approved'
                      ? ADMIN_THEME.emerald
                      : u.status === 'pending'
                        ? ADMIN_THEME.amber
                        : ADMIN_THEME.danger,
                }}
              >
                {u.status.toUpperCase()}
              </Text>
            </View>
          </View>

          <View style={styles.actionsWrap}>
            {u.status !== 'approved' ? (
              <Chip
                label="Approve"
                color="#059669"
                onPress={async () => {
                  await cloudApi.adminUpdateUser(u.id, { status: 'approved' });
                  await load();
                  setBanner(`Approved @${u.username}.`);
                }}
              />
            ) : null}
            {u.role !== 'admin' && u.status !== 'rejected' ? (
              <Chip
                label="Reject"
                color="#DC2626"
                onPress={async () => {
                  await cloudApi.adminUpdateUser(u.id, { status: 'rejected' });
                  await load();
                }}
              />
            ) : null}
            {u.role !== 'admin' && u.status === 'approved' ? (
              <Chip
                label="Suspend"
                color="#D97706"
                onPress={async () => {
                  await cloudApi.adminUpdateUser(u.id, { status: 'suspended' });
                  await load();
                }}
              />
            ) : null}
            <Chip
              label="Assign Plan & Duration"
              selected
              onPress={() => {
                setSelectedPlanDuration(u.planDuration || '1_year');
                setAssigningUser(u);
              }}
            />
            <Chip
              label="Overrides"
              color="#7C3AED"
              onPress={() => {
                let parsed: {
                  modules?: Record<string, boolean>;
                  capabilities?: Record<string, boolean>;
                } = {};
                try {
                  parsed = u.customPermissionsJson ? JSON.parse(u.customPermissionsJson) : {};
                } catch {
                  parsed = {};
                }
                setOverrideDownloadMedia(Boolean(parsed.capabilities?.canDownloadMedia));
                setOverrideExport(Boolean(parsed.capabilities?.canExport));
                setOverrideTaalKit(Boolean(parsed.modules?.taal_kit));
                setOverrideViewDrm(parsed.capabilities?.canViewDrmContent !== false);
                setOverrideCustomStorage(Boolean(u.allowCustomStorage));
                setOverrideUser(u);
              }}
            />
            {u.role !== 'admin' ? (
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
                    await load();
                  }
                }}
              />
            ) : null}
          </View>
        </View>
      ))}

      {/* Assign Package Modal */}
      <Modal visible={Boolean(assigningUser)} transparent animationType="fade" onRequestClose={() => setAssigningUser(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalBox}>
            <Text style={styles.modalTitle}>Assign Plan & Duration: @{assigningUser?.username}</Text>
            <Text style={{ color: ADMIN_THEME.textSecondary, fontSize: 11.5, marginTop: 6, marginBottom: 4 }}>
              1. Choose Billing Duration ({PLAN_DURATIONS.find((d) => d.id === selectedPlanDuration)?.label}):
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 40, marginBottom: 8 }}>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {PLAN_DURATIONS.map((d) => (
                  <Chip
                    key={d.id}
                    label={d.shortLabel}
                    selected={selectedPlanDuration === d.id}
                    onPress={() => setSelectedPlanDuration(d.id)}
                  />
                ))}
              </View>
            </ScrollView>
            <Text style={{ color: ADMIN_THEME.textSecondary, fontSize: 11.5, marginBottom: 4 }}>
              2. Tap Package to Assign (Expiry auto-computed: {computePlanExpiryIso(selectedPlanDuration)?.slice(0, 10) || 'Lifetime'}):
            </Text>
            <ScrollView style={{ maxHeight: 260, marginBottom: 12 }}>
              {packages.map((p) => (
                <Pressable
                  key={p.id}
                  onPress={async () => {
                    if (!assigningUser) return;
                    const startsAt = new Date().toISOString();
                    await cloudApi.adminUpdateUser(assigningUser.id, {
                      packageId: p.id,
                      planDuration: p.isFreePlan || p.id === 'pkg_free' ? 'lifetime' : selectedPlanDuration,
                      planStartsAt: startsAt,
                      planExpiresAt:
                        p.isFreePlan || p.id === 'pkg_free'
                          ? null
                          : computePlanExpiryIso(selectedPlanDuration, startsAt),
                    });
                    setAssigningUser(null);
                    await load();
                    await refreshSession();
                    setBanner(`Assigned ${p.name} to @${assigningUser.username}.`);
                  }}
                  style={[
                    styles.pkgOption,
                    assigningUser?.packageId === p.id && { borderColor: ADMIN_THEME.accent, backgroundColor: ADMIN_THEME.accentSoft },
                  ]}
                >
                  <Text style={{ color: ADMIN_THEME.textPrimary, fontWeight: '700' }}>{p.name}</Text>
                  <Text style={{ color: ADMIN_THEME.textSecondary, fontSize: 11 }}>{p.description}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <PrimaryButton title="Close" variant="outline" onPress={() => setAssigningUser(null)} />
          </View>
        </View>
      </Modal>

      {/* Individual Overrides Modal */}
      <Modal visible={Boolean(overrideUser)} transparent animationType="fade" onRequestClose={() => setOverrideUser(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalBox}>
            <Text style={styles.modalTitle}>User Overrides: @{overrideUser?.username}</Text>
            <View style={styles.switchRow}>
              <Text style={styles.switchLbl}>Allow Media Offline Download</Text>
              <Switch value={overrideDownloadMedia} onValueChange={setOverrideDownloadMedia} />
            </View>
            <View style={styles.switchRow}>
              <Text style={styles.switchLbl}>Allow Export / Share Files</Text>
              <Switch value={overrideExport} onValueChange={setOverrideExport} />
            </View>
            <View style={styles.switchRow}>
              <Text style={styles.switchLbl}>Allow Taal Kit Module</Text>
              <Switch value={overrideTaalKit} onValueChange={setOverrideTaalKit} />
            </View>
            <View style={styles.switchRow}>
              <Text style={styles.switchLbl}>Allow View DRM Content</Text>
              <Switch value={overrideViewDrm} onValueChange={setOverrideViewDrm} />
            </View>
            <View style={styles.switchRow}>
              <Text style={styles.switchLbl}>Allow Own Storage Architecture Override</Text>
              <Switch value={overrideCustomStorage} onValueChange={setOverrideCustomStorage} />
            </View>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              <PrimaryButton title="Cancel" variant="outline" style={{ flex: 1 }} onPress={() => setOverrideUser(null)} />
              <PrimaryButton
                title="Save"
                style={{ flex: 1 }}
                onPress={async () => {
                  if (!overrideUser) return;
                  await cloudApi.adminUpdateUser(overrideUser.id, {
                    allowCustomStorage: overrideCustomStorage,
                    customPermissionsJson: JSON.stringify({
                      modules: { taal_kit: overrideTaalKit },
                      capabilities: {
                        canDownloadMedia: overrideDownloadMedia,
                        canExport: overrideExport,
                        canViewDrmContent: overrideViewDrm,
                        canUseCustomStorage: overrideCustomStorage,
                      },
                    }),
                  });
                  setOverrideUser(null);
                  await load();
                  await refreshSession();
                }}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* Create User Modal */}
      <Modal visible={newUserModal} transparent animationType="fade" onRequestClose={() => setNewUserModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalBox}>
            <Text style={styles.modalTitle}>Create User Account</Text>
            <TextInput value={newUsername} onChangeText={setNewUsername} placeholder="Username" autoCapitalize="none" style={styles.input} />
            <TextInput value={newEmail} onChangeText={setNewEmail} placeholder="Email" autoCapitalize="none" keyboardType="email-address" style={styles.input} />
            <TextInput value={newDisplayName} onChangeText={setNewDisplayName} placeholder="Display Name" style={styles.input} />
            <TextInput value={newPassword} onChangeText={setNewPassword} placeholder="Password (6+ chars)" secureTextEntry style={styles.input} />
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
              <Chip label="User" selected={newUserRole === 'user'} onPress={() => setNewUserRole('user')} />
              <Chip label="Admin" selected={newUserRole === 'admin'} onPress={() => setNewUserRole('admin')} />
            </View>
            {newUserRole === 'user' ? (
              <>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
                  {packages.map((p) => (
                    <Chip key={p.id} label={p.name} selected={newUserPkgId === p.id} onPress={() => setNewUserPkgId(p.id)} />
                  ))}
                </ScrollView>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
                  {PLAN_DURATIONS.map((d) => (
                    <Chip
                      key={d.id}
                      label={d.shortLabel}
                      selected={newUserDuration === d.id}
                      onPress={() => setNewUserDuration(d.id)}
                    />
                  ))}
                </ScrollView>
              </>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              <PrimaryButton title="Cancel" variant="outline" style={{ flex: 1 }} onPress={() => setNewUserModal(false)} />
              <PrimaryButton title="Create" style={{ flex: 1 }} onPress={handleCreateUser} />
            </View>
          </View>
        </View>
      </Modal>
    </AdminDashboardShell>
  );
}

const styles = StyleSheet.create({
  toolbarRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  card: {
    backgroundColor: ADMIN_THEME.cardBg,
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
    borderRadius: 14,
    padding: 14,
  },
  userHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 },
  userName: { color: ADMIN_THEME.textPrimary, fontWeight: '800', fontSize: 14.5 },
  userEmail: { color: ADMIN_THEME.textSecondary, fontSize: 12, marginTop: 2 },
  userMeta: { color: ADMIN_THEME.accent, fontSize: 11, fontWeight: '700', marginTop: 3 },
  statusBadge: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999 },
  actionsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.6)', justifyContent: 'center', alignItems: 'center', padding: 18 },
  modalBox: { width: '100%', maxWidth: 440, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 18 },
  modalTitle: { color: ADMIN_THEME.textPrimary, fontSize: 17, fontWeight: '800', marginBottom: 8 },
  pkgOption: { borderWidth: 1, borderColor: ADMIN_THEME.cardBorder, borderRadius: 10, padding: 10, marginBottom: 8 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 },
  switchLbl: { color: ADMIN_THEME.textPrimary, fontSize: 13, fontWeight: '600', flex: 1 },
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
});
