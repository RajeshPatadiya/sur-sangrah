import React, { useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useTheme } from '@/theme/ThemeProvider';
import type { NotionBlockNode, NotionRichText } from '@/types/notion';
import { openExternalUrl } from '@/utils/externalLinks';

const NOTION_COLOR_MAP: Record<string, string> = {
  gray: '#6B7280',
  brown: '#92400E',
  orange: '#EA580C',
  yellow: '#CA8A04',
  green: '#16A34A',
  blue: '#2563EB',
  purple: '#7C3AED',
  pink: '#DB2777',
  red: '#DC2626',
};

function resolveNotionColor(colorName: string | undefined, defaultColor: string): string {
  if (!colorName || colorName === 'default') return defaultColor;
  const base = colorName.replace(/_background$/, '');
  return NOTION_COLOR_MAP[base] || defaultColor;
}

export function RichTextRuns({
  items,
  baseSize = 15,
  baseColor,
}: {
  items?: NotionRichText[];
  baseSize?: number;
  baseColor?: string;
}) {
  const { colors, gujaratiFontRegular } = useTheme();
  const fallbackColor = baseColor || colors.text;

  if (!items || items.length === 0) {
    return <Text style={{ color: fallbackColor, fontSize: baseSize }}>{' '}</Text>;
  }

  return (
    <Text style={{ color: fallbackColor, fontSize: baseSize, lineHeight: baseSize * 1.48, fontFamily: gujaratiFontRegular }}>
      {items.map((run, idx) => {
        const ann = run.annotations || {};
        const color = ann.color?.endsWith('_background')
          ? fallbackColor
          : resolveNotionColor(ann.color, fallbackColor);
        const bgColor = ann.color?.endsWith('_background')
          ? `${resolveNotionColor(ann.color, '#F59E0B')}28`
          : ann.code
            ? colors.surfaceMuted
            : undefined;
        const textDecorationLine = [
          ann.underline ? 'underline' : '',
          ann.strikethrough ? 'line-through' : '',
        ]
          .filter(Boolean)
          .join(' ') as 'underline' | 'line-through' | 'underline line-through' | undefined;

        return (
          <Text
            key={idx}
            onPress={run.href ? () => void openExternalUrl(run.href!) : undefined}
            style={{
              color: run.href ? colors.primary : color,
              backgroundColor: bgColor,
              fontWeight: ann.bold ? '700' : '400',
              fontStyle: ann.italic ? 'italic' : 'normal',
              fontFamily: ann.code
                ? Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' })
                : gujaratiFontRegular,
              textDecorationLine: run.href ? 'underline' : textDecorationLine,
            }}
          >
            {run.plain_text}
          </Text>
        );
      })}
    </Text>
  );
}

interface NotionBlockRendererProps {
  blocks: NotionBlockNode[];
  pageUrl?: string;
  depth?: number;
  onToggleTodo?: (block: NotionBlockNode, nextChecked: boolean) => void;
  onOpenChildPage?: (blockId: string, title: string) => void;
  onOpenChildDatabase?: (databaseId: string, title: string) => void;
  onEditBlock?: (block: NotionBlockNode) => void;
}

const EDITABLE_BLOCK_TYPES = new Set([
  'paragraph',
  'heading_1',
  'heading_2',
  'heading_3',
  'bulleted_list_item',
  'numbered_list_item',
  'to_do',
  'toggle',
  'quote',
  'callout',
]);

export function NotionBlockRenderer({
  blocks,
  pageUrl,
  depth = 0,
  onToggleTodo,
  onOpenChildPage,
  onOpenChildDatabase,
  onEditBlock,
}: NotionBlockRendererProps) {
  const { colors, gujaratiFontBold } = useTheme();
  const [expandedToggles, setExpandedToggles] = useState<Record<string, boolean>>({});

  const numberedIndices = useMemo(() => {
    const out: number[] = [];
    let counter = 0;
    for (const b of blocks) {
      if (b.type === 'numbered_list_item') {
        counter += 1;
        out.push(counter);
      } else {
        counter = 0;
        out.push(0);
      }
    }
    return out;
  }, [blocks]);

  return (
    <View style={{ gap: 6, marginLeft: depth > 0 ? 16 : 0 }}>
      {blocks.map((block, bIdx) => {
        const currentNumber = numberedIndices[bIdx] ?? 0;
        const canEdit = Boolean(onEditBlock && EDITABLE_BLOCK_TYPES.has(block.type));
        const isToggleOpen = expandedToggles[block.id] ?? true;

        const wrapWithEdit = (content: React.ReactNode) => (
          <View key={block.id} style={styles.blockRow}>
            <View style={{ flex: 1 }}>{content}</View>
            {canEdit ? (
              <Pressable
                onPress={() => onEditBlock!(block)}
                style={styles.editIconBtn}
                accessibilityLabel={`Edit ${block.type} block`}
              >
                <Ionicons name="create-outline" size={15} color={colors.textMuted} />
              </Pressable>
            ) : null}
          </View>
        );

        switch (block.type) {
          case 'heading_1':
            return wrapWithEdit(
              <View style={{ marginTop: 10, marginBottom: 2 }}>
                <Text style={{ color: colors.text, fontSize: 22, fontWeight: '800', fontFamily: gujaratiFontBold }}>
                  <RichTextRuns items={block.richText} baseSize={22} />
                </Text>
              </View>
            );

          case 'heading_2':
            return wrapWithEdit(
              <View style={{ marginTop: 8, marginBottom: 2 }}>
                <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700', fontFamily: gujaratiFontBold }}>
                  <RichTextRuns items={block.richText} baseSize={18} />
                </Text>
              </View>
            );

          case 'heading_3':
            return wrapWithEdit(
              <View style={{ marginTop: 6 }}>
                <Text style={{ color: colors.text, fontSize: 16, fontWeight: '700', fontFamily: gujaratiFontBold }}>
                  <RichTextRuns items={block.richText} baseSize={16} />
                </Text>
              </View>
            );

          case 'paragraph':
            return wrapWithEdit(
              <View>
                <RichTextRuns items={block.richText} baseSize={15} />
                {block.children && block.children.length > 0 ? (
                  <NotionBlockRenderer
                    blocks={block.children}
                    pageUrl={pageUrl}
                    depth={depth + 1}
                    onToggleTodo={onToggleTodo}
                    onOpenChildPage={onOpenChildPage}
                    onOpenChildDatabase={onOpenChildDatabase}
                    onEditBlock={onEditBlock}
                  />
                ) : null}
              </View>
            );

          case 'bulleted_list_item':
            return wrapWithEdit(
              <View>
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
                  <Text style={{ color: colors.primary, fontSize: 16, lineHeight: 22 }}>•</Text>
                  <View style={{ flex: 1 }}>
                    <RichTextRuns items={block.richText} baseSize={15} />
                  </View>
                </View>
                {block.children && block.children.length > 0 ? (
                  <NotionBlockRenderer
                    blocks={block.children}
                    pageUrl={pageUrl}
                    depth={depth + 1}
                    onToggleTodo={onToggleTodo}
                    onOpenChildPage={onOpenChildPage}
                    onOpenChildDatabase={onOpenChildDatabase}
                    onEditBlock={onEditBlock}
                  />
                ) : null}
              </View>
            );

          case 'numbered_list_item':
            return wrapWithEdit(
              <View>
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
                  <Text style={{ color: colors.primary, fontSize: 14, fontWeight: '700', lineHeight: 22 }}>
                    {currentNumber}.
                  </Text>
                  <View style={{ flex: 1 }}>
                    <RichTextRuns items={block.richText} baseSize={15} />
                  </View>
                </View>
                {block.children && block.children.length > 0 ? (
                  <NotionBlockRenderer
                    blocks={block.children}
                    pageUrl={pageUrl}
                    depth={depth + 1}
                    onToggleTodo={onToggleTodo}
                    onOpenChildPage={onOpenChildPage}
                    onOpenChildDatabase={onOpenChildDatabase}
                    onEditBlock={onEditBlock}
                  />
                ) : null}
              </View>
            );

          case 'to_do':
            return wrapWithEdit(
              <View>
                <Pressable
                  onPress={() => onToggleTodo?.(block, !block.checked)}
                  style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}
                >
                  <Ionicons
                    name={block.checked ? 'checkbox' : 'square-outline'}
                    size={20}
                    color={block.checked ? colors.success : colors.textMuted}
                    style={{ marginTop: 1 }}
                  />
                  <View style={{ flex: 1, opacity: block.checked ? 0.65 : 1 }}>
                    <RichTextRuns items={block.richText} baseSize={15} />
                  </View>
                </Pressable>
                {block.children && block.children.length > 0 ? (
                  <NotionBlockRenderer
                    blocks={block.children}
                    pageUrl={pageUrl}
                    depth={depth + 1}
                    onToggleTodo={onToggleTodo}
                    onOpenChildPage={onOpenChildPage}
                    onOpenChildDatabase={onOpenChildDatabase}
                    onEditBlock={onEditBlock}
                  />
                ) : null}
              </View>
            );

          case 'toggle':
            return wrapWithEdit(
              <View>
                <Pressable
                  onPress={() => setExpandedToggles((prev) => ({ ...prev, [block.id]: !isToggleOpen }))}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 2 }}
                >
                  <Ionicons
                    name={isToggleOpen ? 'caret-down' : 'caret-forward'}
                    size={16}
                    color={colors.primary}
                  />
                  <View style={{ flex: 1 }}>
                    <RichTextRuns items={block.richText} baseSize={15} />
                  </View>
                </Pressable>
                {isToggleOpen && block.children && block.children.length > 0 ? (
                  <NotionBlockRenderer
                    blocks={block.children}
                    pageUrl={pageUrl}
                    depth={depth + 1}
                    onToggleTodo={onToggleTodo}
                    onOpenChildPage={onOpenChildPage}
                    onOpenChildDatabase={onOpenChildDatabase}
                    onEditBlock={onEditBlock}
                  />
                ) : null}
              </View>
            );

          case 'quote':
            return wrapWithEdit(
              <View style={[styles.quoteBox, { borderLeftColor: colors.primary, backgroundColor: colors.surfaceMuted }]}>
                <RichTextRuns items={block.richText} baseSize={15} />
              </View>
            );

          case 'callout':
            return wrapWithEdit(
              <View style={[styles.calloutBox, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
                <Text style={{ fontSize: 18 }}>{block.iconEmoji || '💡'}</Text>
                <View style={{ flex: 1 }}>
                  <RichTextRuns items={block.richText} baseSize={14} />
                  {block.children && block.children.length > 0 ? (
                    <NotionBlockRenderer
                      blocks={block.children}
                      pageUrl={pageUrl}
                      depth={depth + 1}
                      onToggleTodo={onToggleTodo}
                      onOpenChildPage={onOpenChildPage}
                      onOpenChildDatabase={onOpenChildDatabase}
                      onEditBlock={onEditBlock}
                    />
                  ) : null}
                </View>
              </View>
            );

          case 'code':
            return (
              <View key={block.id} style={[styles.codeBox, { backgroundColor: '#111827', borderColor: colors.border }]}>
                <Text style={{ color: '#9CA3AF', fontSize: 10, fontWeight: '700', marginBottom: 4 }}>
                  {(block.language || 'code').toUpperCase()}
                </Text>
                <RichTextRuns items={block.richText} baseSize={13} baseColor="#F9FAFB" />
              </View>
            );

          case 'equation':
            return (
              <View key={block.id} style={[styles.calloutBox, { backgroundColor: colors.surfaceMuted, borderColor: colors.border, justifyContent: 'center' }]}>
                <Text style={{ color: colors.text, fontSize: 15, fontStyle: 'italic' }}>
                  {block.expression || 'Formula'}
                </Text>
              </View>
            );

          case 'divider':
            return <View key={block.id} style={{ height: 1, backgroundColor: colors.border, marginVertical: 6 }} />;

          case 'table':
            return (
              <View key={block.id} style={[styles.tableBox, { borderColor: colors.border }]}>
                {block.children?.map((row, rIdx) => (
                  <View
                    key={row.id || rIdx}
                    style={{
                      flexDirection: 'row',
                      backgroundColor: block.hasColumnHeader && rIdx === 0 ? colors.surfaceMuted : colors.surface,
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: colors.border,
                    }}
                  >
                    {(row.cells || []).map((cell, cIdx) => (
                      <View key={cIdx} style={{ flex: 1, padding: 8, borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: colors.border }}>
                        <RichTextRuns items={cell} baseSize={13} />
                      </View>
                    ))}
                  </View>
                ))}
              </View>
            );

          case 'image':
            return (
              <View key={block.id} style={{ marginVertical: 6, gap: 4 }}>
                {block.url ? (
                  <Image
                    source={{ uri: block.url }}
                    style={{ width: '100%', height: 210, borderRadius: 12, backgroundColor: colors.surfaceMuted }}
                    contentFit="contain"
                  />
                ) : null}
                {block.caption && block.caption.length > 0 ? (
                  <RichTextRuns items={block.caption} baseSize={12} baseColor={colors.textSecondary} />
                ) : null}
              </View>
            );

          case 'file':
          case 'pdf':
          case 'audio':
          case 'video':
          case 'bookmark':
          case 'embed':
            return (
              <Pressable
                key={block.id}
                onPress={() => block.url && void openExternalUrl(block.url)}
                style={[styles.linkCard, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}
              >
                <Ionicons
                  name={
                    block.type === 'pdf'
                      ? 'document-text'
                      : block.type === 'audio'
                        ? 'musical-note'
                        : block.type === 'video'
                          ? 'videocam'
                          : block.type === 'bookmark'
                            ? 'bookmark'
                            : 'attach'
                  }
                  size={20}
                  color={colors.primary}
                />
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>
                    {block.fileName || block.url || `${block.type.toUpperCase()} Attachment`}
                  </Text>
                  <Text numberOfLines={1} style={{ color: colors.textMuted, fontSize: 11 }}>
                    {block.url || 'Tap to open in Notion / browser'}
                  </Text>
                </View>
                <Ionicons name="open-outline" size={16} color={colors.primary} />
              </Pressable>
            );

          case 'child_page':
            return (
              <Pressable
                key={block.id}
                onPress={() => onOpenChildPage?.(block.id, block.title || 'Subpage')}
                style={[styles.linkCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <Ionicons name="document-outline" size={19} color={colors.primary} />
                <Text style={{ color: colors.text, fontWeight: '700', flex: 1 }}>
                  {block.title || 'Subpage'}
                </Text>
                <Ionicons name="chevron-forward" size={17} color={colors.textMuted} />
              </Pressable>
            );

          case 'child_database':
            return (
              <Pressable
                key={block.id}
                onPress={() => onOpenChildDatabase?.(block.id, block.title || 'Database')}
                style={[styles.linkCard, { backgroundColor: colors.surface, borderColor: colors.primary }]}
              >
                <Ionicons name="grid-outline" size={19} color={colors.primary} />
                <Text style={{ color: colors.text, fontWeight: '700', flex: 1 }}>
                  {block.title || 'Child Database'}
                </Text>
                <Ionicons name="chevron-forward" size={17} color={colors.primary} />
              </Pressable>
            );

          default:
            return (
              <Pressable
                key={block.id}
                onPress={() => pageUrl && void openExternalUrl(pageUrl)}
                style={[styles.linkCard, { backgroundColor: `${colors.warning}15`, borderColor: `${colors.warning}40` }]}
              >
                <Ionicons name="information-circle-outline" size={18} color={colors.warning} />
                <Text style={{ color: colors.textSecondary, fontSize: 12, flex: 1 }}>
                  Block type &quot;{block.type}&quot; has limited API rendering — tap to view natively in Notion.
                </Text>
                <Ionicons name="open-outline" size={15} color={colors.warning} />
              </Pressable>
            );
        }
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  blockRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  editIconBtn: { padding: 4, marginTop: 2 },
  quoteBox: { borderLeftWidth: 3, paddingLeft: 12, paddingVertical: 8, paddingRight: 10, borderRadius: 6 },
  calloutBox: { flexDirection: 'row', gap: 10, padding: 12, borderRadius: 10, borderWidth: 1, alignItems: 'flex-start' },
  codeBox: { padding: 12, borderRadius: 10, borderWidth: 1 },
  tableBox: { borderWidth: 1, borderRadius: 8, overflow: 'hidden', marginVertical: 4 },
  linkCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 11, borderRadius: 10, borderWidth: 1 },
});
