import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import {
  getContextualAiSuggestions,
  type AiContextModule,
  type AiModuleSuggestionReport,
} from '@/services/aiSuggestionService';
import { audioPlayerService } from '@/services/audioPlayerService';
import { parseAdminDeveloperConfig } from '@/db/repositories/settingsRepo';
import { getUserPlanSummary } from '@/services/planEntitlements';
import { useAppStore } from '@/stores/useAppStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { useTheme } from '@/theme/ThemeProvider';

export function AiSuggestionsStrip({
  module,
  scaleSurFilter,
  raagFilter,
  compact = false,
}: {
  module: AiContextModule;
  scaleSurFilter?: string;
  raagFilter?: string;
  compact?: boolean;
}) {
  const { colors, gujaratiFontBold } = useTheme();
  const dataRevision = useAppStore((s) => s.dataRevision);
  const settings = useAppStore((s) => s.settings);
  const authUser = useAuthStore((s) => s.user);
  const authPkg = useAuthStore((s) => s.accessPackage);
  const authPerms = useAuthStore((s) => s.effectivePermissions);
  const authGlobal = useAuthStore((s) => s.globalSettings);
  const planSummary = getUserPlanSummary(authUser, authPkg, authPerms, authGlobal);
  const devCfg = parseAdminDeveloperConfig(settings?.developerConfigJson);
  const aiAllowed = planSummary.canUseAi && devCfg.featureFlags.enableAiPitchFinder !== false;

  const [report, setReport] = useState<AiModuleSuggestionReport | null>(null);
  const [expanded, setExpanded] = useState(!compact);
  const [askingAi, setAskingAi] = useState(false);

  const load = useCallback(
    async (askOpenAi = false) => {
      if (askOpenAi) setAskingAi(true);
      try {
        const res = await getContextualAiSuggestions({
          module,
          scaleSurFilter,
          raagFilter,
          askOpenAi,
        });
        setReport(res);
      } finally {
        setAskingAi(false);
      }
    },
    [module, scaleSurFilter, raagFilter]
  );

  useEffect(() => {
    if (!aiAllowed) return;
    void Promise.resolve().then(() => load(false));
  }, [load, dataRevision, aiAllowed]);

  if (!devCfg.featureFlags.enableAiPitchFinder) return null;

  if (!planSummary.canUseAi) {
    return (
      <Pressable
        onPress={() => router.push('/settings/plan' as never)}
        style={[styles.wrap, { backgroundColor: `${colors.primary}10`, borderColor: `${colors.primary}35` }]}
      >
        <View style={styles.hdr}>
          <Ionicons name="sparkles" size={16} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '800', fontSize: 12 }}>
              AI Prahar Bhajan & Pitch Picks
            </Text>
            <Text numberOfLines={1} style={{ color: colors.textSecondary, fontSize: 11 }}>
              Premium Feature • Tap to view Paid SaaS Plan benefits
            </Text>
          </View>
          <View style={[styles.pillBtn, { backgroundColor: colors.primary }]}>
            <Ionicons name="lock-closed" size={11} color="#FFFFFF" />
            <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '800' }}>Upgrade</Text>
          </View>
        </View>
      </Pressable>
    );
  }

  if (!report) return null;

  return (
    <View style={[styles.wrap, { backgroundColor: `${colors.indigo}12`, borderColor: `${colors.indigo}30` }]}>
      <View style={styles.hdr}>
        <Pressable onPress={() => setExpanded((v) => !v)} style={styles.hdrLeft}>
          <Ionicons name="sparkles" size={16} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '800', fontSize: 13 }}>
              {report.headline}
            </Text>
            <Text numberOfLines={1} style={{ color: colors.textSecondary, fontSize: 11, fontFamily: gujaratiFontBold }}>
              {report.rationale}
            </Text>
          </View>
        </Pressable>

        <View style={styles.actions}>
          <Pressable
            onPress={() => void load(true)}
            style={[styles.pillBtn, { backgroundColor: `${colors.primary}20` }]}
            accessibilityLabel="Refresh AI Suggestion"
          >
            {askingAi ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Ionicons name="sparkles-outline" size={14} color={colors.primary} />
            )}
          </Pressable>
          <Pressable
            onPress={() => router.push('/ai-studio' as never)}
            style={[styles.pillBtn, { backgroundColor: colors.indigo }]}
            accessibilityLabel="Open AI Pitch & Song Studio"
          >
            <Ionicons name="mic-outline" size={13} color="#FCD34D" />
            <Text style={{ color: '#FCD34D', fontSize: 11, fontWeight: '800' }}>AI Listen</Text>
          </Pressable>
          <Pressable onPress={() => setExpanded((v) => !v)} style={{ padding: 4 }}>
            <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textMuted} />
          </Pressable>
        </View>
      </View>

      {expanded ? (
        <View style={{ marginTop: 8, gap: 6 }}>
          {report.aiNote ? (
            <Text style={[styles.aiNote, { color: colors.text, backgroundColor: colors.surface }]}>
              {report.aiNote}
            </Text>
          ) : null}

          {report.recommendedBhajans.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {report.recommendedBhajans.slice(0, 6).map(({ item, reason }) => (
                <Pressable
                  key={item.id}
                  onPress={() => router.push(`/bhajan/${item.id}` as never)}
                  style={[styles.sugCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
                >
                  <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '700', fontSize: 12, fontFamily: gujaratiFontBold }}>
                    {item.title}
                  </Text>
                  <Text numberOfLines={1} style={{ color: colors.primary, fontSize: 10, fontWeight: '700', marginTop: 2 }}>
                    {reason}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}

          {module === 'music' && report.recommendedTracks.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {report.recommendedTracks.slice(0, 5).map(({ item, reason }) => (
                <Pressable
                  key={item.id}
                  onPress={() => void audioPlayerService.playTrack(item)}
                  style={[styles.sugCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
                >
                  <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '700', fontSize: 12 }}>
                    ▶ {item.title}
                  </Text>
                  <Text numberOfLines={1} style={{ color: '#0F766E', fontSize: 10, fontWeight: '700', marginTop: 2 }}>
                    {reason}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 10,
  },
  hdr: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  hdrLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 999,
  },
  aiNote: { fontSize: 12, lineHeight: 17, padding: 8, borderRadius: 8 },
  sugCard: {
    width: 175,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginRight: 8,
  },
});
