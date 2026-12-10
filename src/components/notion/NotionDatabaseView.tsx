import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Card, Chip, PrimaryButton } from '@/components/ui';
import { extractPropertyString } from '@/services/notion/notionMapper';
import { useTheme } from '@/theme/ThemeProvider';
import type {
  NotionDatabaseViewMode,
  NotionDataSourceSummary,
  NotionPageSummary,
} from '@/types/notion';
import { openExternalUrl } from '@/utils/externalLinks';

const ALL_VIEWS: { id: NotionDatabaseViewMode; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'table', label: 'Table', icon: 'grid-outline' },
  { id: 'board', label: 'Board', icon: 'albums-outline' },
  { id: 'list', label: 'List', icon: 'list-outline' },
  { id: 'gallery', label: 'Gallery', icon: 'images-outline' },
  { id: 'calendar', label: 'Calendar', icon: 'calendar-outline' },
  { id: 'timeline', label: 'Timeline', icon: 'git-commit-outline' },
];

export function NotionDatabaseView({
  dataSource,
  rows,
  onOpenRow,
  onCreateEntry,
}: {
  dataSource: NotionDataSourceSummary;
  rows: NotionPageSummary[];
  onOpenRow: (row: NotionPageSummary) => void;
  onCreateEntry?: () => void;
}) {
  const { colors, gujaratiFontBold } = useTheme();
  const [viewMode, setViewMode] = useState<NotionDatabaseViewMode>('table');

  const propEntries = useMemo(() => Object.values(dataSource.properties || {}), [dataSource.properties]);
  const nonTitleProps = useMemo(
    () => propEntries.filter((p) => p.type !== 'title').slice(0, 6),
    [propEntries]
  );

  const boardProp = useMemo(
    () => propEntries.find((p) => p.type === 'status' || p.type === 'select'),
    [propEntries]
  );
  const dateProp = useMemo(() => propEntries.find((p) => p.type === 'date'), [propEntries]);

  const boardGroups = useMemo(() => {
    const groups = new Map<string, NotionPageSummary[]>();
    const groupKeyName = boardProp?.name;
    for (const row of rows) {
      const val = groupKeyName
        ? extractPropertyString(row.properties || {}, [groupKeyName]) || 'Uncategorized'
        : 'All Items';
      const arr = groups.get(val) ?? [];
      arr.push(row);
      groups.set(val, arr);
    }
    return Array.from(groups.entries());
  }, [rows, boardProp]);

  const datedRows = useMemo(() => {
    return rows
      .map((r) => ({
        row: r,
        dateStr: dateProp
          ? extractPropertyString(r.properties || {}, [dateProp.name])
          : r.createdTime.slice(0, 10),
      }))
      .sort((a, b) => a.dateStr.localeCompare(b.dateStr));
  }, [rows, dateProp]);

  return (
    <View style={{ gap: 10 }}>
      {/* Database Header & Actions */}
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 17, fontFamily: gujaratiFontBold }}>
              {dataSource.icon ? `${dataSource.icon} ` : ''}{dataSource.title}
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
              {rows.length} record(s) • API 2025-09-03 Data Source
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {onCreateEntry ? (
              <PrimaryButton title="New Row" icon="add" onPress={onCreateEntry} />
            ) : null}
            {dataSource.url ? (
              <PrimaryButton
                title="Open in Notion"
                icon="open-outline"
                variant="outline"
                onPress={() => void openExternalUrl(dataSource.url)}
              />
            ) : null}
          </View>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }}>
          {ALL_VIEWS.map((v) => (
            <Chip
              key={v.id}
              label={v.label}
              selected={viewMode === v.id}
              onPress={() => setViewMode(v.id)}
            />
          ))}
        </ScrollView>

        {dataSource.apiLimitations.length > 0 ? (
          <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 6, lineHeight: 16 }}>
            API Note: {dataSource.apiLimitations[0]}
          </Text>
        ) : null}
      </Card>

      {/* Views */}
      {rows.length === 0 ? (
        <Card>
          <Text style={{ color: colors.textSecondary, textAlign: 'center', paddingVertical: 14 }}>
            This Notion database has no accessible rows yet.
          </Text>
        </Card>
      ) : null}

      {rows.length > 0 && viewMode === 'table' ? (
        <ScrollView horizontal showsHorizontalScrollIndicator>
          <View style={[styles.tableWrap, { borderColor: colors.border, backgroundColor: colors.surface }]}>
            <View style={[styles.tableHeader, { backgroundColor: colors.surfaceMuted, borderBottomColor: colors.border }]}>
              <Text style={[styles.cellTitle, { color: colors.text }]}>Title</Text>
              {nonTitleProps.map((p) => (
                <Text key={p.id} style={[styles.cellCol, { color: colors.textSecondary }]}>
                  {p.name}
                </Text>
              ))}
            </View>
            {rows.map((r) => (
              <Pressable
                key={r.id}
                onPress={() => onOpenRow(r)}
                style={[styles.tableRow, { borderBottomColor: colors.border }]}
              >
                <Text numberOfLines={1} style={[styles.cellTitle, { color: colors.primary, fontWeight: '700' }]}>
                  {r.icon ? `${r.icon} ` : ''}{r.title}
                </Text>
                {nonTitleProps.map((p) => (
                  <Text key={p.id} numberOfLines={1} style={[styles.cellCol, { color: colors.text }]}>
                    {extractPropertyString(r.properties || {}, [p.name]) || '—'}
                  </Text>
                ))}
              </Pressable>
            ))}
          </View>
        </ScrollView>
      ) : null}

      {rows.length > 0 && viewMode === 'board' ? (
        <ScrollView horizontal showsHorizontalScrollIndicator>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {boardGroups.map(([lane, items]) => (
              <View
                key={lane}
                style={[styles.boardLane, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}
              >
                <Text style={{ color: colors.text, fontWeight: '800', fontSize: 13, marginBottom: 8 }}>
                  {lane} ({items.length})
                </Text>
                {items.map((item) => (
                  <Card key={item.id} onPress={() => onOpenRow(item)} style={{ marginBottom: 8 }}>
                    <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>
                      {item.icon ? `${item.icon} ` : ''}{item.title}
                    </Text>
                    {nonTitleProps.slice(0, 2).map((p) => {
                      const val = extractPropertyString(item.properties || {}, [p.name]);
                      return val ? (
                        <Text key={p.id} style={{ color: colors.textSecondary, fontSize: 11, marginTop: 2 }}>
                          {p.name}: {val}
                        </Text>
                      ) : null;
                    })}
                  </Card>
                ))}
              </View>
            ))}
          </View>
        </ScrollView>
      ) : null}

      {rows.length > 0 && viewMode === 'list' ? (
        <View>
          {rows.map((r) => (
            <Card key={r.id} onPress={() => onOpenRow(r)}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15, fontFamily: gujaratiFontBold }}>
                    {r.icon ? `${r.icon} ` : ''}{r.title}
                  </Text>
                  <Text numberOfLines={1} style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
                    {nonTitleProps
                      .map((p) => extractPropertyString(r.properties || {}, [p.name]))
                      .filter(Boolean)
                      .slice(0, 3)
                      .join(' • ') || r.lastEditedTime.slice(0, 10)}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </View>
            </Card>
          ))}
        </View>
      ) : null}

      {rows.length > 0 && viewMode === 'gallery' ? (
        <View style={styles.galleryGrid}>
          {rows.map((r) => (
            <Card key={r.id} onPress={() => onOpenRow(r)} style={styles.galleryCard}>
              <View style={[styles.galleryCover, { backgroundColor: `${colors.primary}18` }]}>
                <Text style={{ fontSize: 28 }}>{r.icon || '📄'}</Text>
              </View>
              <Text numberOfLines={2} style={{ color: colors.text, fontWeight: '700', fontSize: 14, marginTop: 8 }}>
                {r.title}
              </Text>
              <Text numberOfLines={1} style={{ color: colors.textMuted, fontSize: 11, marginTop: 4 }}>
                {r.lastEditedTime.slice(0, 10)}
              </Text>
            </Card>
          ))}
        </View>
      ) : null}

      {rows.length > 0 && viewMode === 'calendar' ? (
        <Card>
          <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 12, marginBottom: 8 }}>
            Calendar View ({dateProp ? `by "${dateProp.name}"` : 'by Last Edited Date'})
          </Text>
          {datedRows.map(({ row, dateStr }) => (
            <Pressable
              key={row.id}
              onPress={() => onOpenRow(row)}
              style={[styles.calendarRow, { borderBottomColor: colors.border }]}
            >
              <View style={[styles.datePill, { backgroundColor: `${colors.primary}18` }]}>
                <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '800' }}>
                  {dateStr.slice(0, 10) || 'No Date'}
                </Text>
              </View>
              <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '700', flex: 1 }}>
                {row.title}
              </Text>
              <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
            </Pressable>
          ))}
        </Card>
      ) : null}

      {rows.length > 0 && viewMode === 'timeline' ? (
        <Card>
          <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 12, marginBottom: 8 }}>
            Timeline View ({dateProp ? `by "${dateProp.name}"` : 'Chronological Order'})
          </Text>
          {datedRows.map(({ row, dateStr }, idx) => (
            <Pressable
              key={row.id}
              onPress={() => onOpenRow(row)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 }}
            >
              <View style={{ width: 78 }}>
                <Text style={{ color: colors.textMuted, fontSize: 11, fontWeight: '700' }}>
                  {dateStr.slice(0, 10) || 'TBD'}
                </Text>
              </View>
              <View
                style={{
                  flex: 1,
                  paddingHorizontal: 10,
                  paddingVertical: 7,
                  borderRadius: 8,
                  marginLeft: (idx % 3) * 14,
                  backgroundColor: `${colors.primary}20`,
                  borderLeftWidth: 3,
                  borderLeftColor: colors.primary,
                }}
              >
                <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>
                  {row.title}
                </Text>
              </View>
            </Pressable>
          ))}
        </Card>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tableWrap: { borderWidth: 1, borderRadius: 12, overflow: 'hidden', minWidth: 520 },
  tableHeader: { flexDirection: 'row', padding: 10, borderBottomWidth: 1 },
  tableRow: { flexDirection: 'row', padding: 10, borderBottomWidth: StyleSheet.hairlineWidth, alignItems: 'center' },
  cellTitle: { width: 190, fontSize: 13, fontWeight: '700', paddingRight: 8 },
  cellCol: { width: 130, fontSize: 12, paddingRight: 8 },
  boardLane: { width: 230, borderRadius: 12, borderWidth: 1, padding: 10 },
  galleryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  galleryCard: { width: '48%', minWidth: 155, flexGrow: 1 },
  galleryCover: { height: 74, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  calendarRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, borderBottomWidth: StyleSheet.hairlineWidth },
  datePill: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
});
