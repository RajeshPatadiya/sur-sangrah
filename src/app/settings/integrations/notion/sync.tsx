import React, { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AppHeader, Card, Chip, PrimaryButton, SectionTitle } from '@/components/ui';
import { categoryRepo } from '@/db/repositories/categoryRepo';
import { notionRepo } from '@/db/repositories/notionRepo';
import { notionSyncEngine, type NotionSyncRunSummary } from '@/services/notion/notionSyncEngine';
import { useAppStore } from '@/stores/useAppStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { Category } from '@/types/models';
import type {
  NotionConflict,
  NotionConflictPolicy,
  NotionConnection,
  NotionDatabaseMapping,
  NotionDeleteBehavior,
  NotionSyncConfig,
  NotionSyncDirection,
  NotionSyncLog,
  NotionSyncQueueItem,
} from '@/types/notion';
import { showNotice } from '@/utils/confirmDialog';
import { formatRelativeDate } from '@/utils/format';

const DIRECTIONS: { id: NotionSyncDirection; label: string }[] = [
  { id: 'two_way', label: 'Two-Way (Sur Sangrah ↔ Notion)' },
  { id: 'notion_to_sur', label: 'Import (Notion → Sur Sangrah)' },
  { id: 'sur_to_notion', label: 'Export (Sur Sangrah → Notion)' },
  { id: 'drive_to_notion', label: 'Google Drive ↔ Notion' },
  { id: 'local_to_notion', label: 'Local Storage ↔ Notion' },
];

const CONFLICT_POLICIES: { id: NotionConflictPolicy; label: string }[] = [
  { id: 'manual', label: 'Ask / Manual Review' },
  { id: 'prefer_notion', label: 'Prefer Notion' },
  { id: 'prefer_sur_sangrah', label: 'Prefer Sur Sangrah' },
  { id: 'keep_both', label: 'Keep Both Copies' },
];

const DELETE_POLICIES: { id: NotionDeleteBehavior; label: string }[] = [
  { id: 'preserve', label: 'Preserve Safely' },
  { id: 'trash_local_only', label: 'Move Local to Trash Only' },
  { id: 'archive_remote_and_trash_local', label: 'Archive Remote + Trash Local' },
];

export default function NotionSyncSettingsScreen() {
  const { colors } = useTheme();
  const bumpRevision = useAppStore((s) => s.bumpRevision);

  const [config, setConfig] = useState<NotionSyncConfig | null>(null);
  const [connections, setConnections] = useState<NotionConnection[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [dbMappings, setDbMappings] = useState<NotionDatabaseMapping[]>([]);
  const [queue, setQueue] = useState<NotionSyncQueueItem[]>([]);
  const [conflicts, setConflicts] = useState<NotionConflict[]>([]);
  const [logs, setLogs] = useState<NotionSyncLog[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [lastSummary, setLastSummary] = useState<NotionSyncRunSummary | null>(null);
  const [activeConflict, setActiveConflict] = useState<NotionConflict | null>(null);

  const load = useCallback(async () => {
    const [cfg, conns, cats, dbs, q, confs, lgs] = await Promise.all([
      notionRepo.getSyncConfig(),
      notionRepo.listConnections(),
      categoryRepo.listCategories(),
      notionRepo.listDatabaseMappings(),
      notionRepo.listQueueItems(),
      notionRepo.listConflicts('open'),
      notionRepo.listSyncLogs(40),
    ]);
    setConfig(cfg);
    setConnections(conns);
    setCategories(cats);
    setDbMappings(dbs);
    setQueue(q);
    setConflicts(confs);
    setLogs(lgs);
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const patchConfig = async (patch: Partial<NotionSyncConfig>) => {
    const next = await notionRepo.updateSyncConfig(patch);
    setConfig(next);
  };

  const handleRunSync = async () => {
    setSyncing(true);
    try {
      const res = await notionSyncEngine.runSyncNow();
      setLastSummary(res);
      if (!res.executed && res.reason) {
        showNotice('Sync Notice', res.reason);
      } else {
        showNotice(
          'Notion Sync Complete',
          `Pulled: ${res.pulledCount}\nPushed: ${res.pushedCount}\nConflicts: ${res.conflictCount}\nFailed: ${res.failedCount}`
        );
      }
      bumpRevision();
      await load();
    } catch (err) {
      showNotice('Sync Failed', err instanceof Error ? err.message : 'Unable to sync with Notion.');
    } finally {
      setSyncing(false);
    }
  };

  if (!config) return null;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
      <AppHeader title="Notion Sync Settings" subtitle="Two-Way Sync & Conflicts" showBack />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 10 }}>
        <Card>
          <View style={styles.switchRow}>
            <Text style={{ color: colors.text, fontWeight: '700' }}>Enable Notion Synchronization</Text>
            <Switch value={config.enabled} onValueChange={(v) => void patchConfig({ enabled: v })} />
          </View>
          <View style={styles.switchRow}>
            <Text style={{ color: colors.text }}>Automatic Background Sync</Text>
            <Switch value={config.autoSyncEnabled} onValueChange={(v) => void patchConfig({ autoSyncEnabled: v })} />
          </View>
          <View style={styles.switchRow}>
            <Text style={{ color: colors.text }}>Sync Only Changed Records</Text>
            <Switch value={config.syncOnlyChanged} onValueChange={(v) => void patchConfig({ syncOnlyChanged: v })} />
          </View>
          <View style={styles.switchRow}>
            <Text style={{ color: colors.text }}>Sync Attachments & Links</Text>
            <Switch value={config.syncAttachments} onValueChange={(v) => void patchConfig({ syncAttachments: v })} />
          </View>
          <View style={styles.switchRow}>
            <Text style={{ color: colors.text }}>Bridge Google Drive ↔ Notion</Text>
            <Switch value={config.bridgeDriveAndNotion} onValueChange={(v) => void patchConfig({ bridgeDriveAndNotion: v })} />
          </View>

          <PrimaryButton
            title={syncing ? 'Synchronizing with Notion...' : 'Run Notion Sync Now'}
            icon="sync"
            disabled={syncing}
            onPress={() => void handleRunSync()}
            style={{ marginTop: 10 }}
          />
          {lastSummary ? (
            <Text style={{ color: lastSummary.failedCount > 0 ? colors.danger : colors.success, fontSize: 12, marginTop: 8, fontWeight: '700' }}>
              Last Run ({lastSummary.direction}): Pulled {lastSummary.pulledCount} • Pushed {lastSummary.pushedCount} • Conflicts {lastSummary.conflictCount} • Queue {lastSummary.queueProcessedCount}
            </Text>
          ) : null}
        </Card>

        <SectionTitle title="Workspace, Direction & Frequency" />
        <Card>
          <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700', marginBottom: 6 }}>Connected Workspace</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
            {connections.map((c) => (
              <Chip
                key={c.id}
                label={c.workspaceName}
                selected={config.connectionId === c.id}
                onPress={() => void patchConfig({ connectionId: c.id, workspaceId: c.workspaceId })}
              />
            ))}
          </ScrollView>

          <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700', marginBottom: 6 }}>Sync Direction Mode</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
            {DIRECTIONS.map((d) => (
              <Chip
                key={d.id}
                label={d.label}
                selected={config.direction === d.id}
                onPress={() => void patchConfig({ direction: d.id })}
              />
            ))}
          </View>

          <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700', marginBottom: 6 }}>Sync Frequency</Text>
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
            {[15, 30, 60, 240, 720].map((mins) => (
              <Chip
                key={mins}
                label={mins >= 60 ? `${mins / 60}h` : `${mins}m`}
                selected={config.syncFrequencyMinutes === mins}
                onPress={() => void patchConfig({ syncFrequencyMinutes: mins })}
              />
            ))}
          </View>
        </Card>

        <SectionTitle title="Conflict & Delete Policies" />
        <Card>
          <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700', marginBottom: 6 }}>Conflict Resolution Policy</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
            {CONFLICT_POLICIES.map((p) => (
              <Chip
                key={p.id}
                label={p.label}
                selected={config.conflictPolicy === p.id}
                onPress={() => void patchConfig({ conflictPolicy: p.id })}
              />
            ))}
          </View>

          <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700', marginBottom: 6 }}>Delete / Archive Behavior</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {DELETE_POLICIES.map((d) => (
              <Chip
                key={d.id}
                label={d.label}
                selected={config.deleteBehavior === d.id}
                onPress={() => void patchConfig({ deleteBehavior: d.id })}
              />
            ))}
          </View>
        </Card>

        <SectionTitle title="Category & Database Scope Filters" />
        <Card>
          <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700', marginBottom: 6 }}>
            Categories (leave empty to include all)
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
            {categories.map((cat) => {
              const sel = config.selectedCategoryIds.includes(cat.id);
              return (
                <Chip
                  key={cat.id}
                  label={cat.name}
                  selected={sel}
                  onPress={() =>
                    void patchConfig({
                      selectedCategoryIds: sel
                        ? config.selectedCategoryIds.filter((x) => x !== cat.id)
                        : [...config.selectedCategoryIds, cat.id],
                    })
                  }
                />
              );
            })}
          </ScrollView>

          <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700', marginBottom: 6 }}>
            Mapped Notion Databases ({dbMappings.length})
          </Text>
          {dbMappings.length === 0 ? (
            <Text style={{ color: colors.textMuted, fontSize: 12 }}>
              Import a Notion database via Import Center to map it for automatic sync.
            </Text>
          ) : (
            dbMappings.map((dbm) => {
              const sel = config.selectedDatabaseIds.includes(dbm.notionDataSourceId);
              return (
                <Chip
                  key={dbm.id}
                  label={`${dbm.title} (${dbm.targetEntityType})`}
                  selected={sel}
                  onPress={() =>
                    void patchConfig({
                      selectedDatabaseIds: sel
                        ? config.selectedDatabaseIds.filter((x) => x !== dbm.notionDataSourceId)
                        : [...config.selectedDatabaseIds, dbm.notionDataSourceId],
                    })
                  }
                />
              );
            })
          )}
        </Card>

        {/* Conflicts */}
        {conflicts.length > 0 ? (
          <>
            <SectionTitle title={`Open Conflicts (${conflicts.length})`} />
            {conflicts.map((c) => (
              <Card key={c.id} onPress={() => setActiveConflict(c)}>
                <Text style={{ color: colors.warning, fontWeight: '800', fontSize: 11 }}>CONFLICT DETECTED</Text>
                <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15 }}>{c.title}</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                  Local: {formatRelativeDate(c.localUpdatedAt)} • Notion: {formatRelativeDate(c.notionUpdatedAt)}
                </Text>
              </Card>
            ))}
          </>
        ) : null}

        {/* Offline Sync Queue */}
        <SectionTitle title={`Offline Notion Queue (${queue.length})`} />
        <Card>
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: queue.length > 0 ? 8 : 0 }}>
            <PrimaryButton
              title="Retry Failed Queue"
              icon="refresh"
              variant="outline"
              onPress={async () => {
                const n = await notionRepo.retryFailedQueueItems();
                await load();
                if (n > 0) void handleRunSync();
              }}
              style={{ flex: 1 }}
            />
          </View>
          {queue.length === 0 ? (
            <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 6 }}>
              No queued offline Notion changes.
            </Text>
          ) : (
            queue.map((q) => (
              <View key={q.id} style={{ paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }}>
                <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>
                  {q.operationType} • {q.surEntityType} ({q.status.toUpperCase()})
                </Text>
                {q.lastError ? <Text style={{ color: colors.danger, fontSize: 11 }}>{q.lastError}</Text> : null}
              </View>
            ))
          )}
        </Card>

        {/* Sync History & Failed Logs */}
        <SectionTitle title={`Sync History & Reports (${logs.length})`} />
        <Card>
          {logs.length === 0 ? (
            <Text style={{ color: colors.textMuted, fontSize: 12 }}>No Notion sync activity logged yet.</Text>
          ) : (
            logs.slice(0, 20).map((l) => (
              <View key={l.id} style={{ paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }}>
                <Text style={{ color: l.status === 'failed' ? colors.danger : l.status === 'conflict' ? colors.warning : colors.text, fontWeight: '600', fontSize: 12 }}>
                  [{l.direction}] {l.message}
                </Text>
                <Text style={{ color: colors.textMuted, fontSize: 10 }}>{formatRelativeDate(l.createdAt)}</Text>
              </View>
            ))
          )}
        </Card>
      </ScrollView>

      {/* Conflict Resolution Modal */}
      <Modal visible={Boolean(activeConflict)} animationType="slide" onRequestClose={() => setActiveConflict(null)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
          <AppHeader
            title="Resolve Notion Conflict"
            rightAction={
              <Pressable onPress={() => setActiveConflict(null)}>
                <Ionicons name="close" size={24} color={colors.text} />
              </Pressable>
            }
          />
          {activeConflict ? (
            <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
              <Text style={{ color: colors.text, fontWeight: '800', fontSize: 18 }}>{activeConflict.title}</Text>
              <Card>
                <Text style={{ color: colors.primary, fontWeight: '700' }}>LOCAL SUR SANGRAH VERSION</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4 }} numberOfLines={8}>
                  {activeConflict.localSnapshotJson}
                </Text>
              </Card>
              <Card>
                <Text style={{ color: colors.indigo, fontWeight: '700' }}>NOTION WORKSPACE VERSION</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4 }} numberOfLines={8}>
                  {activeConflict.notionSnapshotJson}
                </Text>
              </Card>
              <PrimaryButton
                title="Keep Sur Sangrah Local Version"
                onPress={async () => {
                  await notionSyncEngine.resolveConflict(activeConflict, 'keep_local');
                  setActiveConflict(null);
                  await load();
                }}
              />
              <PrimaryButton
                title="Keep Notion Version"
                variant="secondary"
                onPress={async () => {
                  await notionSyncEngine.resolveConflict(activeConflict, 'keep_notion');
                  setActiveConflict(null);
                  bumpRevision();
                  await load();
                }}
              />
              <PrimaryButton
                title="Save Both Versions"
                variant="outline"
                onPress={async () => {
                  await notionSyncEngine.resolveConflict(activeConflict, 'save_both');
                  setActiveConflict(null);
                  bumpRevision();
                  await load();
                }}
              />
            </ScrollView>
          ) : null}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6 },
});
