import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { AppHeader, Card, Chip, EmptyState, PrimaryButton, SectionTitle } from '@/components/ui';
import { categoryRepo } from '@/db/repositories/categoryRepo';
import { notionRepo } from '@/db/repositories/notionRepo';
import { notionApiClient } from '@/services/notion/notionApiClient';
import {
  notionImportEngine,
  type NotionImportProgress,
} from '@/services/notion/notionImportEngine';
import { detectNotionSourceEntityType } from '@/services/notion/notionMapper';
import { useAppStore } from '@/stores/useAppStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { Category } from '@/types/models';
import type {
  NotionCategoryMapping,
  NotionConnection,
  NotionDataSourceSummary,
  NotionImportPreview,
  NotionPageSummary,
  NotionSyncEntityKind,
} from '@/types/notion';
import { showNotice } from '@/utils/confirmDialog';

const ENTITY_KINDS: { value: NotionSyncEntityKind; label: string }[] = [
  { value: 'bhajan', label: 'Bhajan' },
  { value: 'pdf_book', label: 'PDF Book' },
  { value: 'music_track', label: 'Music Track' },
  { value: 'raag', label: 'Raag' },
  { value: 'performance_list', label: 'Setlist' },
  { value: 'event_booking', label: 'Event' },
];

interface NotionImportCenterContentProps {
  mode: 'admin' | 'user';
}

export function NotionImportCenterContent({ mode }: NotionImportCenterContentProps) {
  const { colors, gujaratiFontBold } = useTheme();
  const bumpRevision = useAppStore((s) => s.bumpRevision);
  const isAdminMaster = mode === 'admin';
  const scope = isAdminMaster ? 'master' : 'personal';
  const hubPath = isAdminMaster ? '/admin-panel/integrations/notion' : '/settings/integrations/notion';

  const [connections, setConnections] = useState<NotionConnection[]>([]);
  const [activeConnId, setActiveConnId] = useState('');
  const [discovering, setDiscovering] = useState(false);
  const [pages, setPages] = useState<NotionPageSummary[]>([]);
  const [dataSources, setDataSources] = useState<NotionDataSourceSummary[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [catMappings, setCatMappings] = useState<NotionCategoryMapping[]>([]);

  const [selectedPageIds, setSelectedPageIds] = useState<Record<string, boolean>>({});
  const [selectedDbIds, setSelectedDbIds] = useState<Record<string, boolean>>({});
  const [selectedSurCatIds, setSelectedSurCatIds] = useState<Record<string, boolean>>({});
  const [overrides, setOverrides] = useState<
    Record<string, { targetCategoryId: string | null; targetEntityType: NotionSyncEntityKind }>
  >({});

  const [previewModal, setPreviewModal] = useState(false);
  const [previewData, setPreviewData] = useState<NotionImportPreview | null>(null);
  const [resolvedBatch, setResolvedBatch] = useState<
    {
      page: NotionPageSummary;
      targetEntityType: NotionSyncEntityKind;
      targetCategoryId: string | null;
      notionDatabaseId: string | null;
      notionDataSourceId: string | null;
    }[]
  >([]);
  const [progress, setProgress] = useState<NotionImportProgress>(() => notionImportEngine.getProgress());

  const loadBase = useCallback(async () => {
    const [conns, cats, cMaps] = await Promise.all([
      notionRepo.listConnections(scope),
      categoryRepo.listCategories(),
      notionRepo.listCategoryMappings(),
    ]);
    const active = conns.filter((c) => c.status === 'active');
    setConnections(active);
    if (active[0]?.id && !activeConnId) setActiveConnId(active[0].id);
    setCategories(cats);
    setCatMappings(cMaps);
  }, [activeConnId, scope]);

  useEffect(() => {
    void Promise.resolve().then(loadBase);
    return notionImportEngine.subscribe(setProgress);
  }, [loadBase]);

  const handleDiscover = async (connId = activeConnId) => {
    const conn = connections.find((c) => c.id === connId);
    if (!conn) {
      showNotice('Connect Workspace', `Connect your ${isAdminMaster ? 'Master ' : ''}Notion workspace first.`);
      return;
    }
    setDiscovering(true);
    try {
      const disc = await notionApiClient.discover(conn.id);
      setPages(disc.pages);
      setDataSources(disc.dataSources);
      const suggested = await notionImportEngine.autoSuggestCategoryMappings(
        conn.id,
        conn.workspaceId,
        disc.pages,
        disc.dataSources
      );
      setCatMappings(suggested);
    } catch (err) {
      showNotice('Discovery Failed', err instanceof Error ? err.message : 'Unable to discover content.');
    } finally {
      setDiscovering(false);
    }
  };

  const handleSaveCategoryMapping = async (
    sourceId: string,
    sourceType: 'page' | 'data_source',
    sourceName: string,
    cat: Category,
    entityType: NotionSyncEntityKind
  ) => {
    const conn = connections.find((c) => c.id === activeConnId);
    if (!conn) return;
    await notionRepo.upsertCategoryMapping({
      connectionId: conn.id,
      workspaceId: conn.workspaceId,
      notionSourceId: sourceId,
      notionSourceType: sourceType,
      notionSourceName: sourceName,
      surCategoryId: cat.id,
      surCategoryName: cat.name,
      targetEntityType: entityType,
      autoImportChildren: true,
      syncEnabled: true,
    });
    setOverrides((prev) => ({
      ...prev,
      [sourceId]: { targetCategoryId: cat.id, targetEntityType: entityType },
    }));
    setCatMappings(await notionRepo.listCategoryMappings());
  };

  const handlePreview = async () => {
    if (!activeConnId) return;
    const pickedPages = pages.filter((p) => selectedPageIds[p.id]);
    const pickedDbs = dataSources.filter((d) => selectedDbIds[d.id]);
    if (pickedPages.length === 0 && pickedDbs.length === 0) {
      showNotice('Nothing Selected', 'Select at least one Notion page or database to preview import.');
      return;
    }
    try {
      const res = await notionImportEngine.buildPreview({
        connectionId: activeConnId,
        selectedPages: pickedPages,
        selectedDataSources: pickedDbs,
        categoryOverrides: overrides,
      });
      setPreviewData(res.preview);
      setResolvedBatch(res.resolvedRecords);
      setPreviewModal(true);
    } catch (err) {
      showNotice('Preview Failed', err instanceof Error ? err.message : 'Unable to build import preview.');
    }
  };

  const handleStartImport = async () => {
    const conn = connections.find((c) => c.id === activeConnId);
    if (!conn || resolvedBatch.length === 0) return;
    setPreviewModal(false);

    for (const ds of dataSources.filter((d) => selectedDbIds[d.id])) {
      const ov = overrides[ds.id];
      const mapped = catMappings.find((m) => m.notionSourceId === ds.id);
      await notionRepo.upsertDatabaseMapping({
        connectionId: conn.id,
        workspaceId: conn.workspaceId,
        notionDatabaseId: ds.databaseId,
        notionDataSourceId: ds.id,
        title: ds.title,
        notionUrl: ds.url,
        targetEntityType: ov?.targetEntityType ?? mapped?.targetEntityType ?? detectNotionSourceEntityType(ds.title, ds.properties),
        targetCategoryId: ov?.targetCategoryId ?? mapped?.surCategoryId ?? null,
        propertyMapJson: JSON.stringify(ds.properties),
        enabled: true,
        lastSyncedAt: new Date().toISOString(),
      });
    }

    await notionImportEngine.startImport({
      connectionId: conn.id,
      workspaceId: conn.workspaceId,
      importAsMasterData: isAdminMaster,
      items: resolvedBatch,
    });
    bumpRevision();
  };

  const selectedCount = useMemo(
    () =>
      Object.values(selectedPageIds).filter(Boolean).length +
      Object.values(selectedDbIds).filter(Boolean).length,
    [selectedPageIds, selectedDbIds]
  );

  const totalDiscovered = pages.length + dataSources.length;
  const allDbsSelected = dataSources.length > 0 && dataSources.every((d) => Boolean(selectedDbIds[d.id]));
  const allPagesSelected = pages.length > 0 && pages.every((p) => Boolean(selectedPageIds[p.id]));
  const allDiscoveredSelected =
    totalDiscovered > 0 &&
    (dataSources.length === 0 || allDbsSelected) &&
    (pages.length === 0 || allPagesSelected);
  const allCategoriesSelected =
    categories.length > 0 && categories.every((c) => Boolean(selectedSurCatIds[c.id]));

  const toggleSelectAllDiscovered = () => {
    if (allDiscoveredSelected) {
      setSelectedPageIds({});
      setSelectedDbIds({});
      return;
    }
    const nextPages: Record<string, boolean> = {};
    for (const p of pages) nextPages[p.id] = true;
    const nextDbs: Record<string, boolean> = {};
    for (const d of dataSources) nextDbs[d.id] = true;
    setSelectedPageIds(nextPages);
    setSelectedDbIds(nextDbs);
  };

  const toggleSelectAllDbs = () => {
    if (allDbsSelected) {
      setSelectedDbIds({});
      return;
    }
    const next: Record<string, boolean> = {};
    for (const d of dataSources) next[d.id] = true;
    setSelectedDbIds(next);
  };

  const toggleSelectAllPages = () => {
    if (allPagesSelected) {
      setSelectedPageIds({});
      return;
    }
    const next: Record<string, boolean> = {};
    for (const p of pages) next[p.id] = true;
    setSelectedPageIds(next);
  };

  const toggleSelectAllCategories = () => {
    if (allCategoriesSelected) {
      setSelectedSurCatIds({});
      return;
    }
    const next: Record<string, boolean> = {};
    for (const c of categories) next[c.id] = true;
    setSelectedSurCatIds(next);
  };

  const pct =
    progress.total > 0 ? Math.min(100, Math.round((progress.processed / progress.total) * 100)) : 0;

  return (
    <View style={{ gap: 10 }}>
      {connections.length === 0 ? (
        <EmptyState
          icon="cloud-offline-outline"
          title={isAdminMaster ? 'No Master Notion Workspace Connected' : 'No Personal Notion Workspace Connected'}
          message={
            isAdminMaster
              ? 'Connect a Master Notion workspace in /admin-panel/integrations/notion first.'
              : 'Connect your Notion workspace first in Settings -> Integrations -> Notion.'
          }
          actionTitle={isAdminMaster ? 'Connect Master Notion' : 'Connect Notion Workspace'}
          onAction={() => router.push(hubPath as never)}
        />
      ) : (
        <>
          <Card>
            <Text style={{ color: colors.text, fontWeight: '700', marginBottom: 4 }}>
              {isAdminMaster
                ? 'Master Catalog Import (Shared Across Sur Sangrah)'
                : 'Personal Import (Added to Your Private Library)'}
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 11.5, marginBottom: 8 }}>
              {isAdminMaster
                ? 'Imported records are saved as shared Master Data accessible to users per their SaaS package.'
                : 'Imported records are isolated to your personal account space.'}
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
              {connections.map((c) => (
                <Chip
                  key={c.id}
                  label={c.workspaceName}
                  selected={activeConnId === c.id}
                  onPress={() => setActiveConnId(c.id)}
                />
              ))}
            </ScrollView>
            <PrimaryButton
              title={discovering ? 'Discovering Pages & Databases...' : 'Discover Accessible Content'}
              icon="search"
              disabled={discovering}
              onPress={() => void handleDiscover()}
            />
            {pages.length + dataSources.length > 0 ? (
              <View style={{ marginTop: 10, gap: 8 }}>
                <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '700' }}>
                  Total Discovered: {totalDiscovered} ({dataSources.length} Databases • {pages.length} Pages)
                </Text>
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                  <PrimaryButton
                    title={
                      allDiscoveredSelected
                        ? `Deselect All (${totalDiscovered})`
                        : `Select All (${totalDiscovered})`
                    }
                    icon={allDiscoveredSelected ? 'checkbox' : 'square-outline'}
                    variant={allDiscoveredSelected ? 'secondary' : 'outline'}
                    onPress={toggleSelectAllDiscovered}
                    style={{ flex: 1 }}
                  />
                  {selectedCount > 0 && !allDiscoveredSelected ? (
                    <PrimaryButton
                      title="Clear"
                      icon="close-circle-outline"
                      variant="outline"
                      onPress={() => {
                        setSelectedPageIds({});
                        setSelectedDbIds({});
                      }}
                    />
                  ) : null}
                </View>
              </View>
            ) : null}
          </Card>

          {/* Import Job Progress & Controls */}
          {progress.status !== 'idle' ? (
            <Card>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                <Text style={{ color: colors.primary, fontWeight: '800', fontSize: 13 }}>
                  IMPORT STATUS: {progress.status.toUpperCase()}
                </Text>
                <Text style={{ color: colors.textSecondary, fontWeight: '800', fontSize: 12 }}>{pct}%</Text>
              </View>
              <View style={{ height: 10, borderRadius: 999, backgroundColor: colors.surfaceMuted, overflow: 'hidden' }}>
                <View style={{ width: `${pct}%`, height: '100%', backgroundColor: colors.primary }} />
              </View>
              <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 6 }}>
                Processed: {progress.processed}/{progress.total} • Created: {progress.created} • Skipped: {progress.skipped} • Failed: {progress.failed}
              </Text>
              {progress.currentTitle ? (
                <Text numberOfLines={1} style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>
                  Processing: {progress.currentTitle}
                </Text>
              ) : null}
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                {progress.status === 'running' ? (
                  <PrimaryButton title="Pause" icon="pause" variant="outline" onPress={() => notionImportEngine.pauseImport()} />
                ) : null}
                {progress.status === 'paused' ? (
                  <PrimaryButton title="Resume" icon="play" onPress={() => void notionImportEngine.resumeImport()} />
                ) : null}
                {progress.status === 'running' || progress.status === 'paused' ? (
                  <PrimaryButton title="Cancel" icon="close" variant="danger" onPress={() => notionImportEngine.cancelImport()} />
                ) : null}
                {progress.errors.length > 0 ? (
                  <PrimaryButton title={`Retry Failed (${progress.errors.length})`} icon="refresh" variant="secondary" onPress={() => void notionImportEngine.retryFailed()} />
                ) : null}
              </View>
              {progress.errors.map((e) => (
                <Text key={e.notionId} style={{ color: colors.danger, fontSize: 11, marginTop: 4 }}>
                  • {e.title}: {e.error}
                </Text>
              ))}
            </Card>
          ) : null}

          {/* Sur Sangrah Real Categories Filter */}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <SectionTitle title={`Target Sur Sangrah Categories (${categories.length})`} />
            {categories.length > 0 ? (
              <Pressable onPress={toggleSelectAllCategories} style={{ paddingVertical: 4, paddingHorizontal: 8 }}>
                <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 12 }}>
                  {allCategoriesSelected ? 'Clear All' : 'Select All'}
                </Text>
              </Pressable>
            ) : null}
          </View>
          <Card>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {categories.map((c) => (
                <Chip
                  key={c.id}
                  label={`${c.name} (${c.kind})`}
                  selected={Boolean(selectedSurCatIds[c.id])}
                  onPress={() =>
                    setSelectedSurCatIds((prev) => ({ ...prev, [c.id]: !prev[c.id] }))
                  }
                />
              ))}
            </ScrollView>
          </Card>

          {/* Select Databases & Map Categories */}
          {dataSources.length > 0 ? (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <SectionTitle title={`Notion Databases / Data Sources (${dataSources.length})`} />
                <Pressable onPress={toggleSelectAllDbs} style={{ paddingVertical: 4, paddingHorizontal: 8 }}>
                  <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 12 }}>
                    {allDbsSelected ? 'Deselect All DBs' : `Select All DBs (${dataSources.length})`}
                  </Text>
                </Pressable>
              </View>
              {dataSources.map((ds) => {
                const checked = Boolean(selectedDbIds[ds.id]);
                const existingMap = catMappings.find((m) => m.notionSourceId === ds.id);
                const currentEntity =
                  overrides[ds.id]?.targetEntityType ??
                  existingMap?.targetEntityType ??
                  detectNotionSourceEntityType(ds.title, ds.properties);
                const currentCatId =
                  overrides[ds.id]?.targetCategoryId ?? existingMap?.surCategoryId ?? categories[0]?.id ?? null;

                return (
                  <Card key={ds.id}>
                    <Pressable
                      onPress={() => setSelectedDbIds((p) => ({ ...p, [ds.id]: !p[ds.id] }))}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
                    >
                      <Ionicons
                        name={checked ? 'checkbox' : 'square-outline'}
                        size={22}
                        color={checked ? colors.primary : colors.textMuted}
                      />
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15, fontFamily: gujaratiFontBold }}>
                          {ds.icon ? `${ds.icon} ` : ''}{ds.title}
                        </Text>
                        <Text style={{ color: colors.textSecondary, fontSize: 11 }}>
                          Map to: {currentEntity} • Category: {categories.find((c) => c.id === currentCatId)?.name || 'Unmapped'}
                        </Text>
                      </View>
                    </Pressable>

                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
                      {ENTITY_KINDS.map((ek) => (
                        <Chip
                          key={ek.value}
                          label={ek.label}
                          selected={currentEntity === ek.value}
                          onPress={() => {
                            const cat = categories.find((c) => c.id === currentCatId) || categories[0];
                            if (cat) {
                              void handleSaveCategoryMapping(ds.id, 'data_source', ds.title, cat, ek.value);
                            }
                          }}
                        />
                      ))}
                    </ScrollView>

                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 4 }}>
                      {categories.map((cat) => (
                        <Chip
                          key={cat.id}
                          label={cat.name}
                          selected={currentCatId === cat.id}
                          onPress={() =>
                            void handleSaveCategoryMapping(ds.id, 'data_source', ds.title, cat, currentEntity)
                          }
                        />
                      ))}
                    </ScrollView>
                  </Card>
                );
              })}
            </>
          ) : null}

          {/* Select Individual Pages */}
          {pages.length > 0 ? (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <SectionTitle title={`Notion Pages (${pages.length})`} />
                <Pressable onPress={toggleSelectAllPages} style={{ paddingVertical: 4, paddingHorizontal: 8 }}>
                  <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 12 }}>
                    {allPagesSelected ? 'Deselect All Pages' : `Select All Pages (${pages.length})`}
                  </Text>
                </Pressable>
              </View>
              {pages.map((p) => {
                const checked = Boolean(selectedPageIds[p.id]);
                const existingMap = catMappings.find((m) => m.notionSourceId === p.id);
                const currentCatId =
                  overrides[p.id]?.targetCategoryId ?? existingMap?.surCategoryId ?? null;

                return (
                  <Card key={p.id}>
                    <Pressable
                      onPress={() => setSelectedPageIds((prev) => ({ ...prev, [p.id]: !prev[p.id] }))}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
                    >
                      <Ionicons
                        name={checked ? 'checkbox' : 'square-outline'}
                        size={22}
                        color={checked ? colors.primary : colors.textMuted}
                      />
                      <View style={{ flex: 1 }}>
                        <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '700', fontSize: 14, fontFamily: gujaratiFontBold }}>
                          {p.icon ? `${p.icon} ` : ''}{p.title}
                        </Text>
                        <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                          {p.parentType} • Mapped Category: {categories.find((c) => c.id === currentCatId)?.name || 'Auto / Bhajans'}
                        </Text>
                      </View>
                    </Pressable>
                  </Card>
                );
              })}
            </>
          ) : null}

          <PrimaryButton
            title={`Preview Import (${selectedCount} Selected)`}
            icon="eye-outline"
            disabled={selectedCount === 0}
            onPress={() => void handlePreview()}
            style={{ marginTop: 8 }}
          />
        </>
      )}

      {/* Import Preview Modal */}
      <Modal visible={previewModal} animationType="slide" onRequestClose={() => setPreviewModal(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
          <AppHeader
            title="Import Preview"
            subtitle={`${previewData?.totalSelected ?? 0} total records (${isAdminMaster ? 'Master Data' : 'Personal'})`}
            rightAction={
              <Pressable onPress={() => setPreviewModal(false)}>
                <Ionicons name="close" size={24} color={colors.text} />
              </Pressable>
            }
          />
          <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
            {previewData ? (
              <>
                <Card>
                  <Text style={{ color: colors.text, fontWeight: '800', fontSize: 15 }}>
                    New: {previewData.newRecordsCount} • Existing Mapped (Preserved): {previewData.existingMappedCount} • Conflicts: {previewData.conflictCount}
                  </Text>
                  <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4 }}>
                    Existing Sur Sangrah records are never overwritten automatically during import.
                  </Text>
                </Card>
                {previewData.items.map((it) => (
                  <Card key={it.notionId}>
                    <Text style={{ color: colors.text, fontWeight: '700' }}>{it.title}</Text>
                    <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                      Target: {it.targetEntityType} • Status: {it.status.toUpperCase()}
                    </Text>
                  </Card>
                ))}
                <PrimaryButton
                  title={isAdminMaster ? 'Start Master Safe Import' : 'Start Safe Import'}
                  icon="cloud-download"
                  onPress={() => void handleStartImport()}
                />
              </>
            ) : null}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </View>
  );
}
