import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { NotionBlockRenderer } from '@/components/notion/NotionBlockRenderer';
import { NotionDatabaseView } from '@/components/notion/NotionDatabaseView';
import { AppHeader, Card, Chip, EmptyState, LoadingView, PrimaryButton, SearchInput } from '@/components/ui';
import { notionRepo } from '@/db/repositories/notionRepo';
import { notionApiClient } from '@/services/notion/notionApiClient';
import { richTextToPlain } from '@/services/notion/notionMapper';
import { useTheme } from '@/theme/ThemeProvider';
import type {
  NotionBlockNode,
  NotionConnection,
  NotionDataSourceSummary,
  NotionPageSummary,
} from '@/types/notion';
import { confirmAction, showNotice } from '@/utils/confirmDialog';
import { openExternalUrl } from '@/utils/externalLinks';

export default function NotionWorkspaceScreen() {
  const { colors, gujaratiFontBold } = useTheme();
  const { width } = useWindowDimensions();
  const isDockedSidebar = width >= 700;
  const sidebarWidth = width >= 1024 ? 300 : 250;

  const [connections, setConnections] = useState<NotionConnection[]>([]);
  const [activeConnId, setActiveConnId] = useState<string>('');
  const [sidebarOverride, setSidebarOverride] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [discovering, setDiscovering] = useState(false);

  const [pages, setPages] = useState<NotionPageSummary[]>([]);
  const [dataSources, setDataSources] = useState<NotionDataSourceSummary[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [favoritePageIds, setFavoritePageIds] = useState<string[]>([]);
  const [recentPages, setRecentPages] = useState<NotionPageSummary[]>([]);

  const [selectedKind, setSelectedKind] = useState<'page' | 'data_source' | null>(null);
  const [activePage, setActivePage] = useState<NotionPageSummary | null>(null);
  const [activeBlocks, setActiveBlocks] = useState<NotionBlockNode[]>([]);
  const [activeDataSource, setActiveDataSource] = useState<NotionDataSourceSummary | null>(null);
  const [activeDbRows, setActiveDbRows] = useState<NotionPageSummary[]>([]);
  const [breadcrumbs, setBreadcrumbs] = useState<{ id: string; title: string; kind: 'page' | 'data_source' }[]>([]);
  const [loadingContent, setLoadingContent] = useState(false);

  // Page & Block Editor Modals
  const [appendModal, setAppendModal] = useState(false);
  const [appendType, setAppendType] = useState<'paragraph' | 'heading_2' | 'to_do' | 'callout' | 'bulleted_list_item'>('paragraph');
  const [appendText, setAppendText] = useState('');
  const [editBlock, setEditBlock] = useState<NotionBlockNode | null>(null);
  const [editBlockText, setEditBlockText] = useState('');
  const [createPageModal, setCreatePageModal] = useState(false);
  const [newPageTitle, setNewPageTitle] = useState('');
  const [newPageBody, setNewPageBody] = useState('');

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    try {
      const remote = await notionApiClient.listConnections(true).catch(async () => ({
        connections: await notionRepo.listConnections(),
        workspaces: await notionRepo.listWorkspaces(),
      }));
      const activeList = remote.connections.filter((c) => c.status === 'active');
      setConnections(activeList);
      const targetConnId = activeList[0]?.id || '';
      setActiveConnId((prev) => prev || targetConnId);

      if (targetConnId) {
        const disc = await notionApiClient.discover(targetConnId).catch(() => null);
        if (disc) {
          setPages(disc.pages);
          setDataSources(disc.dataSources);
          if (disc.pages[0] && !selectedKind) {
            setSelectedKind('page');
            setActivePage(disc.pages[0]);
            setBreadcrumbs([{ id: disc.pages[0].id, title: disc.pages[0].title, kind: 'page' }]);
            const detail = await notionApiClient.getPageWithBlocks(targetConnId, disc.pages[0].id).catch(() => null);
            if (detail) setActiveBlocks(detail.blocks);
          }
        }
      }
    } finally {
      setLoading(false);
    }
  }, [selectedKind]);

  useEffect(() => {
    void Promise.resolve().then(loadWorkspace);
  }, [loadWorkspace]);

  const sidebarOpen =
    sidebarOverride !== null ? sidebarOverride : isDockedSidebar || !selectedKind;
  const setSidebarOpen = (next: boolean | ((curr: boolean) => boolean)) => {
    setSidebarOverride((prev) => {
      const resolvedCurrent = prev !== null ? prev : isDockedSidebar || !selectedKind;
      return typeof next === 'function' ? next(resolvedCurrent) : next;
    });
  };

  const handleRefreshDiscovery = async (connId = activeConnId) => {
    if (!connId) return;
    setDiscovering(true);
    try {
      const disc = await notionApiClient.discover(connId, searchQuery.trim() || undefined);
      setPages(disc.pages);
      setDataSources(disc.dataSources);
    } catch (err) {
      showNotice('Discovery Failed', err instanceof Error ? err.message : 'Unable to discover Notion workspace.');
    } finally {
      setDiscovering(false);
    }
  };

  const openPage = async (pageId: string, pushCrumb?: { id: string; title: string }) => {
    if (!activeConnId) return;
    setLoadingContent(true);
    setSelectedKind('page');
    if (!isDockedSidebar) setSidebarOpen(false);
    try {
      const res = await notionApiClient.getPageWithBlocks(activeConnId, pageId);
      setActivePage(res.page);
      setActiveBlocks(res.blocks);
      setRecentPages((prev) => [res.page, ...prev.filter((p) => p.id !== res.page.id)].slice(0, 8));
      setBreadcrumbs((prev) => {
        if (!pushCrumb) return [{ id: res.page.id, title: res.page.title, kind: 'page' }];
        const idx = prev.findIndex((b) => b.id === res.page.id);
        return idx >= 0 ? prev.slice(0, idx + 1) : [...prev, { id: res.page.id, title: res.page.title, kind: 'page' }];
      });
    } catch (err) {
      showNotice('Load Page Failed', err instanceof Error ? err.message : 'Unable to load Notion page.');
    } finally {
      setLoadingContent(false);
    }
  };

  const openDataSource = async (dsId: string, title?: string) => {
    if (!activeConnId) return;
    setLoadingContent(true);
    setSelectedKind('data_source');
    if (!isDockedSidebar) setSidebarOpen(false);
    try {
      const res = await notionApiClient.queryDataSource({
        connectionId: activeConnId,
        dataSourceId: dsId,
        fetchAll: true,
      });
      setActiveDataSource(res.dataSource);
      setActiveDbRows(res.rows);
      setBreadcrumbs([{ id: res.dataSource.id, title: res.dataSource.title || title || 'Database', kind: 'data_source' }]);
    } catch (err) {
      showNotice('Load Database Failed', err instanceof Error ? err.message : 'Unable to query Notion database.');
    } finally {
      setLoadingContent(false);
    }
  };

  const handleToggleTodo = async (block: NotionBlockNode, nextChecked: boolean) => {
    if (!activeConnId || !activePage) return;
    try {
      await notionApiClient.updateBlock(activeConnId, block.id, {
        to_do: { checked: nextChecked },
      });
      await openPage(activePage.id, { id: activePage.id, title: activePage.title });
    } catch (err) {
      showNotice('Update Failed', err instanceof Error ? err.message : 'Unable to update to-do block.');
    }
  };

  const handleSaveBlockEdit = async () => {
    if (!activeConnId || !editBlock || !activePage) return;
    try {
      const payloadKey = editBlock.type;
      await notionApiClient.updateBlock(activeConnId, editBlock.id, {
        [payloadKey]: {
          rich_text: [{ type: 'text', text: { content: editBlockText } }],
        },
      });
      setEditBlock(null);
      await openPage(activePage.id, { id: activePage.id, title: activePage.title });
    } catch (err) {
      showNotice('Edit Block Failed', err instanceof Error ? err.message : 'Block edit unsupported by Notion API.');
    }
  };

  const handleAppendBlock = async () => {
    if (!activeConnId || !activePage || !appendText.trim()) return;
    const content = appendText.trim();
    const blockObj: Record<string, unknown> =
      appendType === 'to_do'
        ? { object: 'block', type: 'to_do', to_do: { checked: false, rich_text: [{ type: 'text', text: { content } }] } }
        : appendType === 'callout'
          ? {
              object: 'block',
              type: 'callout',
              callout: { icon: { type: 'emoji', emoji: '🎵' }, rich_text: [{ type: 'text', text: { content } }] },
            }
          : {
              object: 'block',
              type: appendType,
              [appendType]: { rich_text: [{ type: 'text', text: { content } }] },
            };

    try {
      await notionApiClient.appendBlocks(activeConnId, activePage.id, [blockObj]);
      setAppendModal(false);
      setAppendText('');
      await openPage(activePage.id, { id: activePage.id, title: activePage.title });
    } catch (err) {
      showNotice('Append Failed', err instanceof Error ? err.message : 'Unable to append block.');
    }
  };

  const handleCreatePage = async () => {
    if (!activeConnId || !newPageTitle.trim()) return;
    const isDbParent = selectedKind === 'data_source' && activeDataSource;
    const parentType = isDbParent ? 'data_source_id' : 'page_id';
    const parentId = isDbParent ? activeDataSource!.id : activePage?.id || pages[0]?.id;
    if (!parentId) {
      showNotice('Parent Required', 'Open or discover at least one Notion page or database first.');
      return;
    }

    const titlePropKey = isDbParent
      ? Object.values(activeDataSource!.properties).find((p) => p.type === 'title')?.name || 'Name'
      : 'title';

    try {
      const created = await notionApiClient.createPage({
        connectionId: activeConnId,
        parentType,
        parentId,
        properties: {
          [titlePropKey]: { title: [{ type: 'text', text: { content: newPageTitle.trim() } }] },
        },
        children: newPageBody.trim()
          ? [{ object: 'block', type: 'paragraph', paragraph: { rich_text: [{ type: 'text', text: { content: newPageBody.trim() } }] } }]
          : [],
      });
      setCreatePageModal(false);
      setNewPageTitle('');
      setNewPageBody('');
      await handleRefreshDiscovery(activeConnId);
      await openPage(created.page.id);
    } catch (err) {
      showNotice('Create Page Failed', err instanceof Error ? err.message : 'Unable to create Notion page.');
    }
  };

  const handleArchiveActivePage = async () => {
    if (!activeConnId || !activePage) return;
    const ok = await confirmAction({
      title: 'Archive Notion Page?',
      message: `Move "${activePage.title}" to Notion Trash? You can restore it in Notion anytime.`,
      confirmLabel: 'Archive Page',
      destructive: true,
    });
    if (!ok) return;
    await notionApiClient.updatePage({ connectionId: activeConnId, pageId: activePage.id, inTrash: true });
    showNotice('Archived', `"${activePage.title}" moved to Notion Trash.`);
    await handleRefreshDiscovery(activeConnId);
  };

  const filteredPages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return q ? pages.filter((p) => p.title.toLowerCase().includes(q)) : pages;
  }, [pages, searchQuery]);

  const filteredDatabases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return q ? dataSources.filter((d) => d.title.toLowerCase().includes(q)) : dataSources;
  }, [dataSources, searchQuery]);

  const renderSidebar = () => (
    <View
      style={[
        isDockedSidebar
          ? [styles.sidebarDesktop, { width: sidebarWidth }]
          : styles.sidebarDrawer,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <View style={styles.sidebarTopRow}>
        <Text style={[styles.sideLabel, { color: colors.primary, marginBottom: 0 }]}>
          WORKSPACE NAVIGATION
        </Text>
        <Pressable
          onPress={() => setSidebarOpen(false)}
          style={[styles.closeSideBtn, { backgroundColor: colors.surfaceMuted }]}
          accessibilityLabel="Close Workspace Sidebar"
        >
          <Ionicons name="close" size={16} color={colors.text} />
        </Pressable>
      </View>

      {/* Workspace Selector */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 40, marginBottom: 8 }}>
        {connections.map((c) => (
          <Chip
            key={c.id}
            label={c.workspaceName}
            selected={activeConnId === c.id}
            onPress={() => {
              setActiveConnId(c.id);
              void handleRefreshDiscovery(c.id);
            }}
          />
        ))}
      </ScrollView>

      <SearchInput
        value={searchQuery}
        onChangeText={setSearchQuery}
        placeholder="Search Notion pages & DBs..."
        onSubmitEditing={() => void handleRefreshDiscovery()}
      />

      <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
        <PrimaryButton
          title={discovering ? 'Syncing...' : 'Refresh'}
          icon="refresh"
          variant="outline"
          disabled={discovering}
          onPress={() => void handleRefreshDiscovery()}
          style={{ flex: 1 }}
        />
        <PrimaryButton
          title="Import"
          icon="download-outline"
          variant="secondary"
          onPress={() => router.push('/settings/integrations/notion/import' as never)}
          style={{ flex: 1 }}
        />
      </View>

      <ScrollView style={{ flex: 1, marginTop: 10 }} showsVerticalScrollIndicator={false}>
        {favoritePageIds.length > 0 ? (
          <View style={{ marginBottom: 12 }}>
            <Text style={[styles.sideLabel, { color: colors.primary }]}>FAVORITES</Text>
            {pages
              .filter((p) => favoritePageIds.includes(p.id))
              .map((p) => (
                <Pressable key={`fav_${p.id}`} onPress={() => void openPage(p.id)} style={styles.treeItem}>
                  <Ionicons name="star" size={14} color={colors.gold} />
                  <Text numberOfLines={1} style={{ color: colors.text, fontSize: 13, flex: 1 }}>
                    {p.title}
                  </Text>
                </Pressable>
              ))}
          </View>
        ) : null}

        {recentPages.length > 0 ? (
          <View style={{ marginBottom: 12 }}>
            <Text style={[styles.sideLabel, { color: colors.textMuted }]}>RECENT</Text>
            {recentPages.slice(0, 4).map((p) => (
              <Pressable key={`rec_${p.id}`} onPress={() => void openPage(p.id)} style={styles.treeItem}>
                <Ionicons name="time-outline" size={14} color={colors.textMuted} />
                <Text numberOfLines={1} style={{ color: colors.textSecondary, fontSize: 12, flex: 1 }}>
                  {p.title}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        <Text style={[styles.sideLabel, { color: colors.textMuted }]}>
          DATABASES ({filteredDatabases.length})
        </Text>
        {filteredDatabases.map((ds) => (
          <Pressable
            key={ds.id}
            onPress={() => void openDataSource(ds.id, ds.title)}
            style={[
              styles.treeItem,
              selectedKind === 'data_source' && activeDataSource?.id === ds.id
                ? { backgroundColor: `${colors.primary}18` }
                : null,
            ]}
          >
            <Ionicons name="grid-outline" size={15} color={colors.primary} />
            <Text numberOfLines={1} style={{ color: colors.text, fontSize: 13, fontWeight: '600', flex: 1 }}>
              {ds.icon ? `${ds.icon} ` : ''}{ds.title}
            </Text>
          </Pressable>
        ))}

        <Text style={[styles.sideLabel, { color: colors.textMuted, marginTop: 12 }]}>
          PAGES TREE ({filteredPages.length})
        </Text>
        {filteredPages.map((p) => {
          const indent = p.parentType === 'workspace' ? 0 : 12;
          return (
            <Pressable
              key={p.id}
              onPress={() => void openPage(p.id)}
              style={[
                styles.treeItem,
                { paddingLeft: 8 + indent },
                selectedKind === 'page' && activePage?.id === p.id
                  ? { backgroundColor: `${colors.primary}18` }
                  : null,
              ]}
            >
              <Ionicons name="document-text-outline" size={15} color={colors.textSecondary} />
              <Text numberOfLines={1} style={{ color: colors.text, fontSize: 13, flex: 1 }}>
                {p.icon ? `${p.icon} ` : ''}{p.title}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
        <AppHeader title="Notion Workspace" showBack />
        <LoadingView label="Loading Notion workspace..." />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
      <AppHeader
        title="Notion Workspace"
        subtitle={
          connections.find((c) => c.id === activeConnId)?.workspaceName || 'Connect workspace to browse'
        }
        showBack
        rightAction={
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {connections.length > 0 ? (
              <Pressable
                onPress={() => setSidebarOpen((v) => !v)}
                style={[styles.hdrBtn, { backgroundColor: colors.surfaceMuted }]}
                accessibilityLabel="Toggle Workspace Sidebar"
              >
                <Ionicons name={sidebarOpen ? 'menu-outline' : 'menu'} size={20} color={colors.primary} />
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => router.push('/settings/integrations/notion' as never)}
              style={[styles.hdrBtn, { backgroundColor: colors.surfaceMuted }]}
              accessibilityLabel="Notion Integration Settings"
            >
              <Ionicons name="settings-outline" size={19} color={colors.text} />
            </Pressable>
          </View>
        }
      />

      {connections.length === 0 ? (
        <ScrollView contentContainerStyle={{ padding: 20 }}>
          <EmptyState
            icon="albums-outline"
            title="No Notion Workspace Connected"
            message="Connect your Notion workspace securely via OAuth 2.0 or an Internal Integration Token in Settings -> Integrations -> Notion."
            actionTitle="Connect Notion Workspace"
            onAction={() => router.push('/settings/integrations/notion' as never)}
          />
        </ScrollView>
      ) : (
        <View style={{ flex: 1, flexDirection: 'row' }}>
          {isDockedSidebar && sidebarOpen ? renderSidebar() : null}

          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 14, paddingBottom: 48, gap: 12 }}>
            {/* Breadcrumb & Toolbar */}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 180 }}>
                <Pressable
                  onPress={() => setSidebarOpen((v) => !v)}
                  style={[
                    styles.sidebarTogglePill,
                    {
                      backgroundColor: sidebarOpen ? `${colors.primary}20` : colors.surface,
                      borderColor: colors.primary,
                    },
                  ]}
                  accessibilityLabel="Browse Workspace Sidebar"
                >
                  <Ionicons name="albums-outline" size={15} color={colors.primary} />
                  <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '800' }}>
                    Pages ({pages.length + dataSources.length})
                  </Text>
                </Pressable>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    {breadcrumbs.map((b, i) => (
                      <React.Fragment key={b.id}>
                        {i > 0 ? <Ionicons name="chevron-forward" size={13} color={colors.textMuted} /> : null}
                        <Pressable
                          onPress={() =>
                            b.kind === 'page'
                              ? void openPage(b.id, b)
                              : void openDataSource(b.id, b.title)
                          }
                        >
                          <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '700' }}>
                            {b.title}
                          </Text>
                        </Pressable>
                      </React.Fragment>
                    ))}
                  </View>
                </ScrollView>
              </View>

              <View style={{ flexDirection: 'row', gap: 6 }}>
                <PrimaryButton title="New Page" icon="add" onPress={() => setCreatePageModal(true)} />
                <PrimaryButton
                  title="Sync"
                  icon="sync"
                  variant="outline"
                  onPress={() => router.push('/settings/integrations/notion/sync' as never)}
                />
              </View>
            </View>

            {loadingContent ? <LoadingView label="Loading content from Notion..." /> : null}

            {!loadingContent && selectedKind === 'data_source' && activeDataSource ? (
              <NotionDatabaseView
                dataSource={activeDataSource}
                rows={activeDbRows}
                onOpenRow={(row) => void openPage(row.id, { id: row.id, title: row.title })}
                onCreateEntry={() => setCreatePageModal(true)}
              />
            ) : null}

            {!loadingContent && selectedKind === 'page' && activePage ? (
              <Card>
                <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.text, fontWeight: '800', fontSize: 22, fontFamily: gujaratiFontBold }}>
                      {activePage.icon ? `${activePage.icon} ` : ''}{activePage.title}
                    </Text>
                    <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 4 }}>
                      Last edited: {activePage.lastEditedTime?.slice(0, 16).replace('T', ' ') || 'Recent'}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    <Pressable
                      onPress={() =>
                        setFavoritePageIds((prev) =>
                          prev.includes(activePage.id)
                            ? prev.filter((x) => x !== activePage.id)
                            : [...prev, activePage.id]
                        )
                      }
                      style={[styles.hdrBtn, { backgroundColor: colors.surfaceMuted }]}
                    >
                      <Ionicons
                        name={favoritePageIds.includes(activePage.id) ? 'star' : 'star-outline'}
                        size={18}
                        color={colors.gold}
                      />
                    </Pressable>
                    <Pressable
                      onPress={() => activePage.url && void openExternalUrl(activePage.url)}
                      style={[styles.hdrBtn, { backgroundColor: colors.surfaceMuted }]}
                      accessibilityLabel="Open in Notion App"
                    >
                      <Ionicons name="open-outline" size={18} color={colors.primary} />
                    </Pressable>
                    <Pressable
                      onPress={() => void handleArchiveActivePage()}
                      style={[styles.hdrBtn, { backgroundColor: `${colors.danger}18` }]}
                      accessibilityLabel="Archive Page"
                    >
                      <Ionicons name="archive-outline" size={18} color={colors.danger} />
                    </Pressable>
                  </View>
                </View>

                <View style={{ height: 1, backgroundColor: colors.border, marginVertical: 12 }} />

                <NotionBlockRenderer
                  blocks={activeBlocks}
                  pageUrl={activePage.url}
                  onToggleTodo={(b, next) => void handleToggleTodo(b, next)}
                  onOpenChildPage={(id, title) => void openPage(id, { id, title })}
                  onOpenChildDatabase={(id, title) => void openDataSource(id, title)}
                  onEditBlock={(b) => {
                    setEditBlock(b);
                    setEditBlockText(richTextToPlain(b.richText));
                  }}
                />

                <View style={{ flexDirection: 'row', gap: 8, marginTop: 18, flexWrap: 'wrap' }}>
                  <PrimaryButton
                    title="Append Block"
                    icon="add-circle-outline"
                    onPress={() => setAppendModal(true)}
                  />
                  {activePage.url ? (
                    <PrimaryButton
                      title="Open in Notion"
                      icon="open-outline"
                      variant="outline"
                      onPress={() => void openExternalUrl(activePage.url)}
                    />
                  ) : null}
                </View>
              </Card>
            ) : null}

            {!loadingContent && !activePage && !activeDataSource ? (
              <EmptyState
                icon="document-text-outline"
                title="Select a Page or Database"
                message="Use the sidebar to browse your Notion page tree, query multi-source databases, create pages, or edit blocks."
              />
            ) : null}
          </ScrollView>
        </View>
      )}

      {/* Append Block Modal */}
      <Modal visible={appendModal} transparent animationType="fade" onRequestClose={() => setAppendModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.dialog, { backgroundColor: colors.surface }]}>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 17 }}>Append Notion Block</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {(['paragraph', 'heading_2', 'to_do', 'bulleted_list_item', 'callout'] as const).map((t) => (
                <Chip key={t} label={t.replace('_', ' ')} selected={appendType === t} onPress={() => setAppendType(t)} />
              ))}
            </ScrollView>
            <TextInput
              value={appendText}
              onChangeText={setAppendText}
              placeholder="Write Gujarati, Hindi, or English text..."
              placeholderTextColor={colors.textMuted}
              multiline
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted, minHeight: 90 }]}
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <PrimaryButton title="Cancel" variant="outline" onPress={() => setAppendModal(false)} style={{ flex: 1 }} />
              <PrimaryButton title="Append" onPress={() => void handleAppendBlock()} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>

      {/* Mobile Slide-Over Workspace Drawer */}
      <Modal
        visible={!isDockedSidebar && sidebarOpen && connections.length > 0}
        transparent
        animationType="fade"
        onRequestClose={() => setSidebarOpen(false)}
      >
        <View style={styles.drawerOverlay}>
          <SafeAreaView
            edges={['top', 'bottom']}
            style={[styles.drawerPanel, { backgroundColor: colors.surface, borderRightColor: colors.border }]}
          >
            {renderSidebar()}
          </SafeAreaView>
          <Pressable
            style={styles.drawerBackdrop}
            onPress={() => setSidebarOpen(false)}
            accessibilityLabel="Dismiss sidebar"
          />
        </View>
      </Modal>

      {/* Edit Block Modal */}
      <Modal visible={Boolean(editBlock)} transparent animationType="fade" onRequestClose={() => setEditBlock(null)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.dialog, { backgroundColor: colors.surface }]}>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 17 }}>
              Edit {editBlock?.type.replace('_', ' ')}
            </Text>
            <TextInput
              value={editBlockText}
              onChangeText={setEditBlockText}
              multiline
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted, minHeight: 90 }]}
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <PrimaryButton title="Cancel" variant="outline" onPress={() => setEditBlock(null)} style={{ flex: 1 }} />
              <PrimaryButton title="Save Block" onPress={() => void handleSaveBlockEdit()} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>

      {/* Create Page Modal */}
      <Modal visible={createPageModal} transparent animationType="fade" onRequestClose={() => setCreatePageModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.dialog, { backgroundColor: colors.surface }]}>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 17 }}>
              {selectedKind === 'data_source' && activeDataSource
                ? `New Row in "${activeDataSource.title}"`
                : 'New Subpage in Notion'}
            </Text>
            <TextInput
              value={newPageTitle}
              onChangeText={setNewPageTitle}
              placeholder="Title..."
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
            />
            <TextInput
              value={newPageBody}
              onChangeText={setNewPageBody}
              placeholder="Initial paragraph / lyrics (optional)..."
              placeholderTextColor={colors.textMuted}
              multiline
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted, minHeight: 80 }]}
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <PrimaryButton title="Cancel" variant="outline" onPress={() => setCreatePageModal(false)} style={{ flex: 1 }} />
              <PrimaryButton title="Create in Notion" onPress={() => void handleCreatePage()} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  hdrBtn: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  sidebarDesktop: { width: 300, borderRightWidth: 1, padding: 12 },
  sidebarDrawer: { flex: 1, padding: 12 },
  sidebarTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  closeSideBtn: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  sidebarTogglePill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, borderWidth: 1 },
  drawerOverlay: { flex: 1, flexDirection: 'row', backgroundColor: 'rgba(0,0,0,0.52)' },
  drawerPanel: { width: '82%', maxWidth: 330, height: '100%', borderRightWidth: 1 },
  drawerBackdrop: { flex: 1 },
  sideLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 0.7, marginBottom: 4 },
  treeItem: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 7, paddingHorizontal: 8, borderRadius: 8 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  dialog: { width: '100%', maxWidth: 420, borderRadius: 16, padding: 18, gap: 12 },
  input: { borderWidth: 1, borderRadius: 10, padding: 10, fontSize: 15 },
});
