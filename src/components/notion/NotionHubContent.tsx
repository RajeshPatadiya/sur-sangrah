import React, { useCallback, useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { router, useLocalSearchParams } from 'expo-router';
import { Card, PrimaryButton, SectionTitle } from '@/components/ui';
import { notionRepo } from '@/db/repositories/notionRepo';
import { notionApiClient, type NotionCapabilities } from '@/services/notion/notionApiClient';
import { useTheme } from '@/theme/ThemeProvider';
import type { NotionConnection, NotionWorkspace } from '@/types/notion';
import { confirmAction, showNotice } from '@/utils/confirmDialog';
import { formatRelativeDate } from '@/utils/format';

interface NotionHubContentProps {
  mode: 'admin' | 'user';
}

export function NotionHubContent({ mode }: NotionHubContentProps) {
  const { colors } = useTheme();
  const isAdminMaster = mode === 'admin';
  const scope = isAdminMaster ? 'master' : 'personal';
  const basePath = isAdminMaster ? '/admin-panel/integrations/notion' : '/settings/integrations/notion';

  const params = useLocalSearchParams<{
    notion_connected?: string;
    workspace_name?: string;
    notion_error?: string;
  }>();

  const [capabilities, setCapabilities] = useState<NotionCapabilities | null>(null);
  const [connections, setConnections] = useState<NotionConnection[]>([]);
  const [workspaces, setWorkspaces] = useState<NotionWorkspace[]>([]);
  const [internalToken, setInternalToken] = useState('');
  const [workspaceOverride, setWorkspaceOverride] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const load = useCallback(async () => {
    const [caps, localConns, localWs] = await Promise.all([
      notionApiClient.getCapabilities().catch(() => null),
      notionRepo.listConnections(scope),
      notionRepo.listWorkspaces(),
    ]);
    setCapabilities(caps);
    setConnections(localConns);
    const localIds = new Set(localConns.map((c) => c.id));
    setWorkspaces(localWs.filter((w) => localIds.has(w.connectionId)));

    const remote = await notionApiClient.listConnections(true, scope).catch(() => null);
    if (remote) {
      setConnections(remote.connections);
      setWorkspaces(remote.workspaces);
    }
  }, [scope]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  useEffect(() => {
    if (params.notion_connected === '1') {
      void Promise.resolve().then(() => {
        setStatusBanner({
          tone: 'success',
          text: `Connected Notion workspace "${params.workspace_name || 'Notion'}" securely via backend OAuth 2.0.`,
        });
        void load();
      });
    } else if (params.notion_error) {
      void Promise.resolve().then(() => {
        setStatusBanner({ tone: 'error', text: params.notion_error! });
      });
    }
  }, [params.notion_connected, params.notion_error, params.workspace_name, load]);

  const handleConnectOAuth = async () => {
    setConnecting(true);
    try {
      const returnUrl =
        Platform.OS === 'web' && typeof window !== 'undefined'
          ? `${window.location.origin}${basePath}`
          : Linking.createURL(basePath.replace(/^\//, ''));
      const res = await notionApiClient.getOAuthStartUrl(returnUrl, scope);
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.location.assign(res.authUrl);
      } else {
        await WebBrowser.openAuthSessionAsync(res.authUrl, returnUrl);
        await load();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start Notion OAuth flow.';
      setStatusBanner({ tone: 'error', text: msg });
      showNotice('Notion OAuth', msg);
    } finally {
      setConnecting(false);
    }
  };

  const handleConnectInternal = async () => {
    if (!internalToken.trim()) {
      showNotice('Token Required', 'Paste a valid Notion Internal Integration Secret (ntn_... / secret_...).');
      return;
    }
    setConnecting(true);
    try {
      const res = await notionApiClient.connectInternalToken(
        internalToken.trim(),
        workspaceOverride.trim() || undefined,
        scope
      );
      setInternalToken('');
      setWorkspaceOverride('');
      setStatusBanner({
        tone: 'success',
        text: `Connected "${res.connection.workspaceName}" (${isAdminMaster ? 'Master Admin Sync' : 'Personal Workspace'}). Token encrypted in Worker D1 and never stored on this device.`,
      });
      await load();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Internal token validation failed.';
      setStatusBanner({ tone: 'error', text: msg });
      showNotice('Connection Failed', msg);
    } finally {
      setConnecting(false);
    }
  };

  const handleTest = async (connId: string) => {
    try {
      await notionApiClient.testConnection(connId);
      showNotice('Connection Healthy', 'Notion API token is active and responding normally.');
      await load();
    } catch (err) {
      showNotice('Connection Error', err instanceof Error ? err.message : 'Unable to reach Notion.');
    }
  };

  const handleDisconnect = async (conn: NotionConnection) => {
    const ok = await confirmAction({
      title: `Disconnect "${conn.workspaceName}"?`,
      message: 'This revokes backend access only. Your Notion pages and your Sur Sangrah records remain untouched.',
      confirmLabel: 'Disconnect',
      destructive: true,
    });
    if (!ok) return;
    await notionApiClient.disconnectConnection(conn.id);
    await load();
    showNotice('Disconnected', `"${conn.workspaceName}" disconnected cleanly.`);
  };

  return (
    <View style={{ gap: 10 }}>
      <Card
        style={{
          backgroundColor: isAdminMaster ? '#EEF2FF' : `${colors.primary}12`,
          borderColor: isAdminMaster ? '#6366F1' : colors.primary,
          borderWidth: 1,
        }}
      >
        <Text style={{ color: isAdminMaster ? '#3730A3' : colors.primary, fontWeight: '800', fontSize: 13 }}>
          {isAdminMaster
            ? 'ADMIN MASTER NOTION SYNC (GLOBAL CATALOG)'
            : 'PERSONAL NOTION WORKSPACE (ISOLATED ACCOUNT)'}
        </Text>
        <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4, lineHeight: 17 }}>
          {isAdminMaster
            ? `API ${capabilities?.apiVersion || '2025-09-03'} • Master workspaces connected here feed Sur Sangrah's shared catalog via /admin-panel/integrations/notion. End-users connect and use their own private Notion workspaces separately.`
            : `API ${capabilities?.apiVersion || '2025-09-03'} • Connect your own Notion workspace to browse pages and import/sync bhajans directly into your personal Sur Sangrah storage.`}
        </Text>
      </Card>

      {statusBanner ? (
        <Card
          style={{
            backgroundColor: statusBanner.tone === 'success' ? `${colors.success}16` : `${colors.danger}16`,
            borderColor: statusBanner.tone === 'success' ? colors.success : colors.danger,
            borderWidth: 1,
          }}
        >
          <Text style={{ color: statusBanner.tone === 'success' ? colors.success : colors.danger, fontWeight: '700', fontSize: 13 }}>
            {statusBanner.text}
          </Text>
        </Card>
      ) : null}

      {/* Navigation Modules */}
      <SectionTitle title={isAdminMaster ? 'Master Notion Admin Tools' : 'Notion Ecosystem Tools'} />
      <Card
        onPress={() =>
          router.push((isAdminMaster ? '/admin-panel/integrations/notion/workspace' : '/notion') as never)
        }
        style={{ borderColor: colors.primary, borderWidth: 1.3 }}
      >
        <View style={styles.row}>
          <Ionicons name="albums" size={24} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 15 }}>
              {isAdminMaster ? 'Open Master Notion Workspace Browser' : 'Open Personal Notion Workspace'}
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
              Browse pages, multi-source databases, edit blocks & inspect content
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.primary} />
        </View>
      </Card>
      <Card onPress={() => router.push(`${basePath}/import` as never)}>
        <View style={styles.row}>
          <Ionicons name="cloud-download" size={22} color={colors.saffron} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15 }}>
              {isAdminMaster ? 'Master Import Center & Category Mapping' : 'Import Center & Category Mapping'}
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
              {isAdminMaster
                ? 'Pull updated Notion master data into shared Sur Sangrah catalog'
                : 'Discover Notion content, map categories, preview, pause/resume & retry'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </View>
      </Card>
      <Card onPress={() => router.push(`${basePath}/sync` as never)}>
        <View style={styles.row}>
          <Ionicons name="sync-circle" size={23} color={colors.success} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15 }}>
              {isAdminMaster ? 'Master Two-Way Sync Settings & Conflicts' : 'Two-Way Sync Settings & Conflicts'}
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
              Notion ↔ Sur Sangrah ↔ Drive ↔ Local SQLite, queue & conflict resolution
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </View>
      </Card>
      {!isAdminMaster ? (
        <Card onPress={() => router.push('/settings/backup' as never)}>
          <View style={styles.row}>
            <Ionicons name="archive" size={22} color={colors.indigo} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15 }}>Backup & Migration Engine</Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                Full/Notion/Incremental JSON backups, attachment manifest & seeders
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </View>
        </Card>
      ) : null}

      {/* Connect Workspace */}
      <SectionTitle title={isAdminMaster ? 'Connect Master Notion Workspace' : 'Connect Notion Workspace'} />
      <Card>
        <Text style={{ color: colors.text, fontWeight: '800', fontSize: 15 }}>
          Option A: Notion OAuth 2.0 (Workspace Consent)
        </Text>
        <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4, lineHeight: 18 }}>
          Tokens are exchanged server-side on Cloudflare Worker and encrypted with AES-256-GCM in D1. Redirect URI:{' '}
          {capabilities?.redirectUri || '/api/notion/oauth/callback'}
        </Text>
        <PrimaryButton
          title={connecting ? 'Opening Notion...' : 'Connect Workspace with Notion OAuth'}
          icon="link-outline"
          disabled={connecting}
          onPress={() => void handleConnectOAuth()}
          style={{ marginTop: 10 }}
        />
        {capabilities && !capabilities.oauthConfigured ? (
          <Text style={{ color: colors.warning, fontSize: 11, marginTop: 6 }}>
            Set NOTION_CLIENT_ID and NOTION_CLIENT_SECRET on Cloudflare Worker to enable 1-click public OAuth, or use Internal Integration Token below.
          </Text>
        ) : null}
      </Card>

      <Card>
        <Text style={{ color: colors.text, fontWeight: '800', fontSize: 15 }}>
          Option B: Internal Integration Token ({isAdminMaster ? 'Master Private Notion' : 'Private Setup'})
        </Text>
        <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4, lineHeight: 18 }}>
          Token is validated on the Worker and never saved in AsyncStorage, localStorage, or app bundles.
        </Text>
        <TextInput
          value={internalToken}
          onChangeText={setInternalToken}
          placeholder="ntn_... or secret_..."
          placeholderTextColor={colors.textMuted}
          secureTextEntry
          autoCapitalize="none"
          style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted, marginTop: 10 }]}
        />
        <TextInput
          value={workspaceOverride}
          onChangeText={setWorkspaceOverride}
          placeholder={isAdminMaster ? 'Master Catalog Label (optional)' : 'Workspace Label (optional)'}
          placeholderTextColor={colors.textMuted}
          style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted, marginTop: 8 }]}
        />
        <PrimaryButton
          title={connecting ? 'Verifying on Backend...' : 'Verify & Connect Private Token'}
          icon="shield-checkmark-outline"
          variant="secondary"
          disabled={connecting || !internalToken.trim()}
          onPress={() => void handleConnectInternal()}
          style={{ marginTop: 10 }}
        />
      </Card>

      {/* Active Connections */}
      <SectionTitle title={`Connected ${isAdminMaster ? 'Master' : 'Personal'} Workspaces (${connections.length})`} />
      {connections.length === 0 ? (
        <Card>
          <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
            {isAdminMaster
              ? 'No Master Admin Notion workspace connected yet.'
              : 'No personal Notion workspace connected yet.'}
          </Text>
        </Card>
      ) : (
        connections.map((c) => {
          const ws = workspaces.find((w) => w.connectionId === c.id);
          return (
            <Card key={c.id}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontWeight: '800', fontSize: 15 }}>
                    {c.workspaceName} ({c.authType.toUpperCase()})
                  </Text>
                  <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
                    Owner: {c.ownerLabel} • Status: {c.status} • Validated: {formatRelativeDate(c.lastValidatedAt)}
                  </Text>
                  {ws ? (
                    <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>
                      Discovered: {ws.pageCount} pages • {ws.databaseCount} databases • API {ws.apiVersion}
                    </Text>
                  ) : null}
                </View>
              </View>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                <PrimaryButton title="Test" icon="pulse" variant="outline" onPress={() => void handleTest(c.id)} style={{ flex: 1 }} />
                <PrimaryButton title="Disconnect" icon="unlink" variant="danger" onPress={() => void handleDisconnect(c)} style={{ flex: 1 }} />
              </View>
            </Card>
          );
        })
      )}

      {/* Local Cache & Mapping Controls */}
      <SectionTitle title="Cache & Mapping Controls" />
      <Card>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <PrimaryButton
            title="Clear Local Notion Cache"
            icon="trash-outline"
            variant="outline"
            onPress={async () => {
              await notionRepo.clearLocalCacheAndMappings({ removeMappings: false });
              await load();
              showNotice('Cache Cleared', 'Local workspace cache and logs cleared. Mappings & Sur Sangrah data preserved.');
            }}
            style={{ flex: 1 }}
          />
          <PrimaryButton
            title="Remove Mappings Safely"
            icon="git-branch-outline"
            variant="danger"
            onPress={async () => {
              const ok = await confirmAction({
                title: 'Remove Notion Mappings?',
                message: 'Clears local ID mappings without deleting your Bhajans, Books, or Notion pages.',
                confirmLabel: 'Remove Mappings',
                destructive: true,
              });
              if (!ok) return;
              await notionRepo.clearLocalCacheAndMappings({ removeMappings: true });
              showNotice('Mappings Removed', 'All local Notion-to-Sur-Sangrah mappings cleared safely.');
            }}
            style={{ flex: 1 }}
          />
        </View>
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  input: { borderWidth: 1, borderRadius: 10, padding: 10, fontSize: 15 },
});
