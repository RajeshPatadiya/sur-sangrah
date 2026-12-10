import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ADMIN_THEME, AdminDashboardShell } from '@/components/admin/AdminDashboardShell';
import { trashRepo, type TrashEntityType, type TrashItem } from '@/db/repositories/trashRepo';
import { cloudApi, type AdminCloudRecordItem } from '@/services/cloudApi';
import { useAppStore } from '@/stores/useAppStore';
import { confirmAction, confirmPermanentDelete } from '@/utils/confirmDialog';
import { formatRelativeDate } from '@/utils/format';

const FILTERS: [TrashEntityType | 'all', string][] = [
  ['all', 'All'],
  ['bhajan', 'Bhajans'],
  ['saakhi_item', 'Saakhi'],
  ['pdf_book', 'PDF Books'],
  ['music_track', 'Music'],
  ['poster', 'Posters'],
  ['poster_asset', 'Poster Assets'],
  ['event_booking', 'Events'],
  ['raag', 'Raags'],
  ['taal_kit_item', 'Taal Kit'],
];

export default function AdminMasterTrashScreen() {
  const dataRevision = useAppStore((s) => s.dataRevision);
  const bumpRevision = useAppStore((s) => s.bumpRevision);

  const [tab, setTab] = useState<'local' | 'cloud'>('local');
  const [filter, setFilter] = useState<TrashEntityType | 'all'>('all');
  const [localItems, setLocalItems] = useState<TrashItem[]>([]);
  const [cloudItems, setCloudItems] = useState<AdminCloudRecordItem[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [loc, cld] = await Promise.all([
      trashRepo.listAll(filter, { includeAllUsers: true }),
      cloudApi.adminListRecords({ deletedOnly: true }).catch(() => ({ ok: false, records: [] })),
    ]);
    setLocalItems(loc);
    setCloudItems(cld.records || []);
  }, [filter]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load, dataRevision]);

  const handleRestoreLocal = async (item: TrashItem) => {
    const ok = await confirmAction({
      title: 'Restore Item?',
      message: `Restore "${item.title}" (${item.moduleLabel}) back to active database?`,
      confirmLabel: 'Restore',
    });
    if (!ok) return;
    setBusyId(item.id);
    try {
      await trashRepo.restoreItem(item.entityType, item.id);
      bumpRevision();
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteLocal = async (item: TrashItem) => {
    const ok = await confirmPermanentDelete(item.title);
    if (!ok) return;
    setBusyId(item.id);
    try {
      await trashRepo.permanentlyDeleteItem(item.entityType, item.id);
      bumpRevision();
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const handleEmptyLocal = async () => {
    if (localItems.length === 0) return;
    const ok = await confirmAction({
      title: 'Empty Master Trash Bin?',
      message: `Permanently delete ALL ${localItems.length} trashed items across all users and modules?`,
      confirmLabel: 'Delete All Forever',
      destructive: true,
    });
    if (!ok) return;
    await trashRepo.emptyAll();
    bumpRevision();
    await load();
  };

  const handleRestoreCloud = async (rec: AdminCloudRecordItem) => {
    const ok = await confirmAction({
      title: 'Restore Cloud D1 Record?',
      message: `Restore "${rec.entityType} (${rec.entityId})" in Central Cloudflare D1?`,
      confirmLabel: 'Restore',
    });
    if (!ok) return;
    await cloudApi.adminRestoreRecord(rec.entityType, rec.entityId);
    Alert.alert('Restored in Cloud D1', `${rec.entityId} is active again.`);
    await load();
  };

  const handleDeleteCloud = async (rec: AdminCloudRecordItem) => {
    const ok = await confirmPermanentDelete(`${rec.entityType}:${rec.entityId}`);
    if (!ok) return;
    await cloudApi.adminDeleteRecord(rec.entityType, rec.entityId);
    await load();
  };

  return (
    <AdminDashboardShell
      activeKey="trash"
      title="Admin Master Trash Bin"
      subtitle="Global trash recovery & permanent deletion across all users and Central Cloud D1"
      onRefresh={load}
    >
      <View style={styles.card}>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <Pressable
            onPress={() => setTab('local')}
            style={[styles.chip, tab === 'local' && styles.chipActive]}
          >
            <Text style={[styles.chipText, tab === 'local' && { color: '#FFF' }]}>
              App & Device Trash ({localItems.length})
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setTab('cloud')}
            style={[styles.chip, tab === 'cloud' && styles.chipActive]}
          >
            <Text style={[styles.chipText, tab === 'cloud' && { color: '#FFF' }]}>
              Central Cloud D1 Trash ({cloudItems.length})
            </Text>
          </Pressable>
          {tab === 'local' && localItems.length > 0 ? (
            <Pressable onPress={() => void handleEmptyLocal()} style={styles.dangerBtn}>
              <Ionicons name="trash" size={14} color={ADMIN_THEME.danger} />
              <Text style={{ color: ADMIN_THEME.danger, fontWeight: '800', fontSize: 12 }}>Empty Trash</Text>
            </Pressable>
          ) : null}
        </View>

        {tab === 'local' ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }}>
            {FILTERS.map(([key, label]) => (
              <Pressable
                key={key}
                onPress={() => setFilter(key)}
                style={[styles.chip, filter === key && styles.chipActive]}
              >
                <Text style={[styles.chipText, filter === key && { color: '#FFF' }]}>{label}</Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
      </View>

      {tab === 'local' ? (
        localItems.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.emptyTitle}>Local Master Trash Bin Is Empty</Text>
            <Text style={styles.hint}>Items soft-deleted anywhere in the app appear here for Admin recovery or permanent removal.</Text>
          </View>
        ) : (
          localItems.map((item) => (
            <View key={`${item.entityType}:${item.id}`} style={styles.card}>
              <Text style={{ color: ADMIN_THEME.accent, fontSize: 11, fontWeight: '800' }}>
                {item.moduleLabel.toUpperCase()} • {item.ownerUserId ? `Owner: ${item.ownerUserId}` : 'Master Content'}
              </Text>
              <Text style={{ color: ADMIN_THEME.textPrimary, fontWeight: '800', fontSize: 15, marginTop: 2 }}>
                {item.title}
              </Text>
              <Text style={{ color: ADMIN_THEME.textSecondary, fontSize: 12, marginTop: 2 }}>
                Deleted {formatRelativeDate(item.deletedAt)}
              </Text>
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
                <Pressable
                  onPress={() => void handleRestoreLocal(item)}
                  disabled={busyId === item.id}
                  style={styles.restoreBtn}
                >
                  <Ionicons name="refresh" size={14} color={ADMIN_THEME.emerald} />
                  <Text style={{ color: ADMIN_THEME.emerald, fontWeight: '800', fontSize: 12 }}>Restore</Text>
                </Pressable>
                <Pressable
                  onPress={() => void handleDeleteLocal(item)}
                  disabled={busyId === item.id}
                  style={styles.dangerBtn}
                >
                  <Ionicons name="trash" size={14} color={ADMIN_THEME.danger} />
                  <Text style={{ color: ADMIN_THEME.danger, fontWeight: '800', fontSize: 12 }}>Delete Forever</Text>
                </Pressable>
              </View>
            </View>
          ))
        )
      ) : cloudItems.length === 0 ? (
        <View style={styles.card}>
          <Text style={styles.emptyTitle}>Central Cloud D1 Trash Is Empty</Text>
          <Text style={styles.hint}>Soft-deleted synced cloud records will appear here.</Text>
        </View>
      ) : (
        cloudItems.map((rec) => {
          const title = String(rec.payload?.title || rec.payload?.name || rec.entityId);
          return (
            <View key={`${rec.entityType}:${rec.entityId}`} style={styles.card}>
              <Text style={{ color: ADMIN_THEME.accent, fontSize: 11, fontWeight: '800' }}>
                {rec.entityType.toUpperCase()} • Owner: {rec.updatedByUserId || 'Admin'}
              </Text>
              <Text style={{ color: ADMIN_THEME.textPrimary, fontWeight: '800', fontSize: 15, marginTop: 2 }}>
                {title}
              </Text>
              <Text style={{ color: ADMIN_THEME.textSecondary, fontSize: 12, marginTop: 2 }}>
                ID: {rec.entityId} • Deleted: {rec.deletedAt || rec.updatedAt}
              </Text>
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
                <Pressable onPress={() => void handleRestoreCloud(rec)} style={styles.restoreBtn}>
                  <Ionicons name="cloud-upload-outline" size={14} color={ADMIN_THEME.emerald} />
                  <Text style={{ color: ADMIN_THEME.emerald, fontWeight: '800', fontSize: 12 }}>Restore in Cloud</Text>
                </Pressable>
                <Pressable onPress={() => void handleDeleteCloud(rec)} style={styles.dangerBtn}>
                  <Ionicons name="trash" size={14} color={ADMIN_THEME.danger} />
                  <Text style={{ color: ADMIN_THEME.danger, fontWeight: '800', fontSize: 12 }}>Erase from D1</Text>
                </Pressable>
              </View>
            </View>
          );
        })
      )}
    </AdminDashboardShell>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: ADMIN_THEME.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
    padding: 14,
    marginBottom: 12,
  },
  emptyTitle: { fontSize: 15, fontWeight: '800', color: ADMIN_THEME.textPrimary, marginBottom: 4 },
  hint: { fontSize: 12, color: ADMIN_THEME.textSecondary },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
    backgroundColor: '#F8FAFC',
    marginRight: 8,
  },
  chipActive: { backgroundColor: ADMIN_THEME.accent, borderColor: ADMIN_THEME.accent },
  chipText: { fontSize: 12, fontWeight: '700', color: ADMIN_THEME.textSecondary },
  restoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9,
    backgroundColor: '#ECFDF5',
  },
  dangerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9,
    backgroundColor: '#FEF2F2',
  },
});
