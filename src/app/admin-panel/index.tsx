import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { ADMIN_THEME, AdminDashboardShell } from '@/components/admin/AdminDashboardShell';
import { LATEST_SCHEMA_VERSION } from '@/db/migrations';
import {
  cloudApi,
  pushAllLocalMasterDataToCloud,
  type AdminMasterStatsResponse,
} from '@/services/cloudApi';
import { syncEngine } from '@/services/syncEngine';
import { useAppStore } from '@/stores/useAppStore';
import { applyCentralGlobalSettings } from '@/stores/useAuthStore';
import type { AccessPackage, CloudGlobalSettings, CloudUser } from '@/types/models';
import { confirmAction } from '@/utils/confirmDialog';

export default function AdminPanelOverviewScreen() {
  const { width } = useWindowDimensions();
  const cols = width >= 760 ? 4 : 2;
  const kpiW = cols === 4 ? '23.8%' : '48.2%';
  const bumpRevision = useAppStore((s) => s.bumpRevision);
  const settings = useAppStore((s) => s.settings);

  const [users, setUsers] = useState<CloudUser[]>([]);
  const [packages, setPackages] = useState<AccessPackage[]>([]);
  const [stats, setStats] = useState<AdminMasterStatsResponse | null>(null);
  const [globalCfg, setGlobalCfg] = useState<CloudGlobalSettings | null>(null);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [uRes, pRes, st, boot] = await Promise.all([
        cloudApi.adminListUsers('all'),
        cloudApi.adminListPackages(),
        cloudApi.adminGetMasterStats(),
        cloudApi.bootstrap(),
      ]);
      setUsers(uRes.users);
      setPackages(pRes.packages);
      setStats(st);
      if (boot.globalSettings) setGlobalCfg(boot.globalSettings);
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Unable to fetch cloud overview');
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const pendingUsers = users.filter((u) => u.status === 'pending').length;
  const totalActiveCloud = stats?.recordCounts?.reduce((acc, r) => acc + r.active_count, 0) ?? 0;

  return (
    <AdminDashboardShell
      title="Admin Dashboard Overview"
      subtitle={`Schema v${LATEST_SCHEMA_VERSION} • ${globalCfg?.defaultStorageMode || settings?.structuredDatabaseBackend || 'central_cloud'}`}
      onRefresh={load}
      busyMsg={busyMsg}
      statusBanner={banner}
    >
      {/* KPI Stat Cards */}
      <View style={styles.kpiGrid}>
        <Pressable onPress={() => router.push('/admin-panel/users' as never)} style={[styles.kpiCard, { width: kpiW }]}>
          <View style={[styles.kpiIcon, { backgroundColor: ADMIN_THEME.accentSoft }]}>
            <Ionicons name="people" size={18} color={ADMIN_THEME.accent} />
          </View>
          <Text style={styles.kpiVal}>{users.length}</Text>
          <Text style={styles.kpiLbl}>Cloud Users</Text>
          {pendingUsers > 0 ? <Text style={styles.kpiHint}>{pendingUsers} pending</Text> : null}
        </Pressable>

        <Pressable onPress={() => router.push('/admin-panel/packages' as never)} style={[styles.kpiCard, { width: kpiW }]}>
          <View style={[styles.kpiIcon, { backgroundColor: ADMIN_THEME.emeraldSoft }]}>
            <Ionicons name="layers" size={18} color={ADMIN_THEME.emerald} />
          </View>
          <Text style={styles.kpiVal}>{packages.length}</Text>
          <Text style={styles.kpiLbl}>Access Packages</Text>
          <Text style={styles.kpiHint}>RBAC active</Text>
        </Pressable>

        <Pressable onPress={() => router.push('/admin-panel/developer' as never)} style={[styles.kpiCard, { width: kpiW }]}>
          <View style={[styles.kpiIcon, { backgroundColor: ADMIN_THEME.amberSoft }]}>
            <Ionicons name="server" size={18} color={ADMIN_THEME.amber} />
          </View>
          <Text style={styles.kpiVal}>{totalActiveCloud}</Text>
          <Text style={styles.kpiLbl}>Central Records</Text>
          <Text style={styles.kpiHint}>Cloudflare D1</Text>
        </Pressable>

        <Pressable onPress={() => router.push('/admin-panel/theme' as never)} style={[styles.kpiCard, { width: kpiW }]}>
          <View style={[styles.kpiIcon, { backgroundColor: '#EDE9FE' }]}>
            <Ionicons name="color-palette" size={18} color="#7C3AED" />
          </View>
          <Text style={styles.kpiVal}>{(globalCfg?.defaultThemeMode || 'system').toUpperCase()}</Text>
          <Text style={styles.kpiLbl}>App Theme</Text>
          <Text style={styles.kpiHint}>{globalCfg?.defaultAccentColor || 'saffron'}</Text>
        </Pressable>
      </View>

      {/* Quick Control Shortcuts */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Admin Control Modules (/admin-panel/...)</Text>
        <View style={styles.moduleGrid}>
          {[
            { label: 'App Theme Studio', desc: 'Customize Light & Dark hex colors & fonts globally', route: '/admin-panel/theme', icon: 'color-palette-outline' as const, color: '#7C3AED' },
            { label: 'Developer Options', desc: 'Migrations, seeders, data sources, integrations & logs', route: '/admin-panel/developer', icon: 'code-slash-outline' as const, color: '#2563EB' },
            { label: 'Users & Packages', desc: 'Approve users, override DRM/download/export rights', route: '/admin-panel/users', icon: 'people-outline' as const, color: '#059669' },
            { label: 'Poster Drive Assets', desc: 'Manage & sync Clip Art / Calligraphy in Drive', route: '/admin-panel/poster-assets', icon: 'images-outline' as const, color: '#EA580C' },
          ].map((m) => (
            <Pressable
              key={m.route}
              onPress={() => router.push(m.route as never)}
              style={[styles.moduleTile, width >= 640 ? { width: '48.8%' } : { width: '100%' }]}
            >
              <View style={[styles.kpiIcon, { backgroundColor: `${m.color}18` }]}>
                <Ionicons name={m.icon} size={18} color={m.color} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.tileTitle}>{m.label}</Text>
                <Text style={styles.tileSub}>{m.desc}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={ADMIN_THEME.textMuted} />
            </Pressable>
          ))}
        </View>
      </View>

      {/* Master Cloud Actions */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Master Synchronization & Cloud Recovery</Text>
        <Text style={styles.cardSub}>
          Keep all Android, iOS & Web devices aligned with your Central Database and Google Drive.
        </Text>
        <View style={styles.btnRow}>
          <Pressable
            onPress={async () => {
              setBusyMsg('Uploading all local master data to Central Cloud...');
              try {
                const res = await pushAllLocalMasterDataToCloud();
                await load();
                bumpRevision();
                setBanner(`Uploaded ${res.totalPushed} central records to Cloudflare D1.`);
              } catch (err) {
                Alert.alert('Push Error', err instanceof Error ? err.message : 'Upload failed');
              } finally {
                setBusyMsg(null);
              }
            }}
            style={[styles.actionBtn, { backgroundColor: ADMIN_THEME.accent }]}
          >
            <Ionicons name="cloud-upload-outline" size={16} color="#FFFFFF" />
            <Text style={styles.actionBtnTxt}>Push Local → Cloud</Text>
          </Pressable>

          <Pressable
            onPress={async () => {
              setBusyMsg('Running bidirectional cloud & Drive sync...');
              try {
                const res = await syncEngine.runSyncNow({ bypassNetworkCheck: true });
                await load();
                bumpRevision();
                setBanner(`Sync done: ${res.uploadedCount} pushed, ${res.downloadedCount} pulled.`);
              } catch (err) {
                Alert.alert('Sync Failed', err instanceof Error ? err.message : 'Sync failed');
              } finally {
                setBusyMsg(null);
              }
            }}
            style={[styles.actionBtn, { backgroundColor: ADMIN_THEME.emerald }]}
          >
            <Ionicons name="sync-outline" size={16} color="#FFFFFF" />
            <Text style={styles.actionBtnTxt}>Sync Both Ways</Text>
          </Pressable>

          <Pressable
            onPress={async () => {
              const ok = await confirmAction({
                title: 'Reset Central Cloud Database?',
                message: 'Clears synced records in Cloudflare D1 and resets global settings while preserving your Admin login.',
                confirmLabel: 'Reset Database',
                destructive: true,
              });
              if (!ok) return;
              setBusyMsg('Resetting Cloudflare D1 database...');
              try {
                const res = await cloudApi.adminResetDatabase(false);
                setGlobalCfg(res.globalSettings);
                await applyCentralGlobalSettings(res.globalSettings);
                await load();
                setBanner('Central D1 database reset to clean defaults.');
              } catch (err) {
                Alert.alert('Reset Error', err instanceof Error ? err.message : 'Reset failed');
              } finally {
                setBusyMsg(null);
              }
            }}
            style={[styles.actionBtn, { backgroundColor: ADMIN_THEME.danger }]}
          >
            <Ionicons name="trash-bin-outline" size={16} color="#FFFFFF" />
            <Text style={styles.actionBtnTxt}>Fresh D1 Reset</Text>
          </Pressable>
        </View>
      </View>
    </AdminDashboardShell>
  );
}

const styles = StyleSheet.create({
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  kpiCard: {
    backgroundColor: ADMIN_THEME.cardBg,
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
    borderRadius: 14,
    padding: 14,
  },
  kpiIcon: {
    width: 34,
    height: 34,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  kpiVal: { color: ADMIN_THEME.textPrimary, fontSize: 20, fontWeight: '900' },
  kpiLbl: { color: ADMIN_THEME.textSecondary, fontSize: 12, fontWeight: '600', marginTop: 1 },
  kpiHint: { color: ADMIN_THEME.accent, fontSize: 10.5, fontWeight: '700', marginTop: 3 },
  card: {
    backgroundColor: ADMIN_THEME.cardBg,
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
    borderRadius: 14,
    padding: 14,
  },
  cardTitle: { color: ADMIN_THEME.textPrimary, fontSize: 15, fontWeight: '800' },
  cardSub: { color: ADMIN_THEME.textSecondary, fontSize: 12, marginTop: 3 },
  moduleGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 12 },
  moduleTile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
    backgroundColor: '#F8FAFC',
  },
  tileTitle: { color: ADMIN_THEME.textPrimary, fontSize: 13.5, fontWeight: '800' },
  tileSub: { color: ADMIN_THEME.textSecondary, fontSize: 11, marginTop: 2 },
  btnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 10,
  },
  actionBtnTxt: { color: '#FFFFFF', fontWeight: '700', fontSize: 12.5 },
});
