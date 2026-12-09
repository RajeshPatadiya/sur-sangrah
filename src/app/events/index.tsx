import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { AiSuggestionsStrip } from '@/components/AiSuggestionsStrip';
import { AppHeader, Card, Chip, EmptyState, PrimaryButton, SearchInput, SectionTitle } from '@/components/ui';
import {
  describeDaysUntilEvent,
  eventRepo,
  formatLocalYmd,
  type UpcomingHighlightSummary,
} from '@/db/repositories/eventRepo';
import { performanceRepo } from '@/db/repositories/performanceRepo';
import { getGujaratiPanchangForYmd } from '@/services/gujaratiPanchang';
import { useAppStore } from '@/stores/useAppStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { EventBooking, EventBookingStatus, PerformanceList } from '@/types/models';
import { confirmMoveToTrash } from '@/utils/confirmDialog';

const EVENT_CATEGORIES = [
  'Santvani',
  'Bhajan Sandhya',
  'Garba / Dandiya',
  'Lokgeet',
  'Katha / Satsang',
  'Classical',
  'Private Event',
];

const STATUS_OPTIONS: { key: EventBookingStatus; label: string; color: string }[] = [
  { key: 'booked', label: 'Booked', color: '#D97706' },
  { key: 'confirmed', label: 'Confirmed', color: '#059669' },
  { key: 'completed', label: 'Completed', color: '#475569' },
  { key: 'cancelled', label: 'Cancelled', color: '#DC2626' },
];

const REMINDER_LEADS: { mins: number; label: string }[] = [
  { mins: 60, label: '1h before' },
  { mins: 180, label: '3h before' },
  { mins: 1440, label: '1 day before' },
  { mins: 4320, label: '3 days before' },
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export default function EventsCalendarScreen() {
  const { colors, gujaratiFontBold } = useTheme();
  const dataRevision = useAppStore((s) => s.dataRevision);
  const bumpRevision = useAppStore((s) => s.bumpRevision);

  const today = useMemo(() => new Date(), []);
  const todayYmd = useMemo(() => formatLocalYmd(today), [today]);

  const [calYear, setCalYear] = useState(today.getFullYear());
  const [calMonth, setCalMonth] = useState(today.getMonth()); // 0..11
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<'upcoming' | 'selected' | 'booked' | 'confirmed' | 'completed' | 'all'>('upcoming');
  const [search, setSearch] = useState('');

  const [monthEvents, setMonthEvents] = useState<EventBooking[]>([]);
  const [visibleEvents, setVisibleEvents] = useState<EventBooking[]>([]);
  const [highlight, setHighlight] = useState<UpcomingHighlightSummary | null>(null);
  const [perfLists, setPerfLists] = useState<PerformanceList[]>([]);

  // Modal Form State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Santvani');
  const [eventDate, setEventDate] = useState(todayYmd);
  const [eventTime, setEventTime] = useState('20:30');
  const [endTime, setEndTime] = useState('');
  const [venue, setVenue] = useState('');
  const [address, setAddress] = useState('');
  const [organizerName, setOrganizerName] = useState('');
  const [organizerPhone, setOrganizerPhone] = useState('');
  const [scaleSur, setScaleSur] = useState('');
  const [honorariumAmount, setHonorariumAmount] = useState('');
  const [advanceAmount, setAdvanceAmount] = useState('');
  const [status, setStatus] = useState<EventBookingStatus>('booked');
  const [linkedPerfId, setLinkedPerfId] = useState<string | null>(null);
  const [reminderEnabled, setReminderEnabled] = useState(true);
  const [reminderMinutesBefore, setReminderMinutesBefore] = useState(1440);
  const [notes, setNotes] = useState('');

  const monthPrefix = `${calYear}-${String(calMonth + 1).padStart(2, '0')}`;

  const load = useCallback(async () => {
    const listQuery =
      filterMode === 'selected' && selectedDate
        ? eventRepo.list({ eventDate: selectedDate, search })
        : filterMode === 'upcoming'
          ? eventRepo.list({ status: 'upcoming', search })
          : eventRepo.list({ status: filterMode === 'selected' ? 'all' : filterMode, search });

    const [mEvs, vEvs, hi, pls] = await Promise.all([
      eventRepo.list({ monthPrefix }),
      listQuery,
      eventRepo.getUpcomingHighlight(30),
      performanceRepo.listLists(),
    ]);
    setMonthEvents(mEvs);
    setVisibleEvents(vEvs);
    setHighlight(hi);
    setPerfLists(pls);
  }, [monthPrefix, filterMode, selectedDate, search]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load, dataRevision]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(calYear, calMonth, 1).getDay();
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const cells: { key: string; day: number | null; ymd: string | null }[] = [];
    for (let i = 0; i < firstDay; i++) {
      cells.push({ key: `pad-start-${i}`, day: null, ymd: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const ymd = `${monthPrefix}-${String(d).padStart(2, '0')}`;
      cells.push({ key: ymd, day: d, ymd });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ key: `pad-end-${cells.length}`, day: null, ymd: null });
    }
    return cells;
  }, [calYear, calMonth, monthPrefix]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, EventBooking[]>();
    for (const ev of monthEvents) {
      const arr = map.get(ev.eventDate) || [];
      arr.push(ev);
      map.set(ev.eventDate, arr);
    }
    return map;
  }, [monthEvents]);

  const shiftMonth = (delta: -1 | 1) => {
    const next = new Date(calYear, calMonth + delta, 1);
    setCalYear(next.getFullYear());
    setCalMonth(next.getMonth());
  };

  const openNewModal = (prefillDate?: string) => {
    setEditingId(undefined);
    setTitle('');
    setCategory('Santvani');
    setEventDate(prefillDate || selectedDate || todayYmd);
    setEventTime('20:30');
    setEndTime('');
    setVenue('');
    setAddress('');
    setOrganizerName('');
    setOrganizerPhone('');
    setScaleSur('');
    setHonorariumAmount('');
    setAdvanceAmount('');
    setStatus('booked');
    setLinkedPerfId(null);
    setReminderEnabled(true);
    setReminderMinutesBefore(1440);
    setNotes('');
    setModalOpen(true);
  };

  const openEditModal = (ev: EventBooking) => {
    setEditingId(ev.id);
    setTitle(ev.title);
    setCategory(ev.category);
    setEventDate(ev.eventDate);
    setEventTime(ev.eventTime);
    setEndTime(ev.endTime);
    setVenue(ev.venue);
    setAddress(ev.address);
    setOrganizerName(ev.organizerName);
    setOrganizerPhone(ev.organizerPhone);
    setScaleSur(ev.scaleSur);
    setHonorariumAmount(ev.honorariumAmount);
    setAdvanceAmount(ev.advanceAmount);
    setStatus(ev.status);
    setLinkedPerfId(ev.linkedPerformanceListId);
    setReminderEnabled(ev.reminderEnabled);
    setReminderMinutesBefore(ev.reminderMinutesBefore);
    setNotes(ev.notes);
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!title.trim()) {
      Alert.alert('Program Title Required', 'Enter a program or event title.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(eventDate.trim())) {
      Alert.alert('Invalid Date', 'Use YYYY-MM-DD format (e.g. 2026-12-15).');
      return;
    }

    await eventRepo.save({
      id: editingId,
      title: title.trim(),
      category,
      eventDate: eventDate.trim(),
      eventTime: eventTime.trim() || '20:30',
      endTime: endTime.trim(),
      venue: venue.trim(),
      address: address.trim(),
      organizerName: organizerName.trim(),
      organizerPhone: organizerPhone.trim(),
      scaleSur: scaleSur.trim(),
      linkedPerformanceListId: linkedPerfId,
      honorariumAmount: honorariumAmount.trim(),
      advanceAmount: advanceAmount.trim(),
      status,
      reminderEnabled,
      reminderMinutesBefore,
      notes: notes.trim(),
    });
    setModalOpen(false);
    bumpRevision();
    await load();
  };

  const handleDelete = async (ev: EventBooking) => {
    const ok = await confirmMoveToTrash(ev.title);
    if (!ok) return;
    await eventRepo.softDelete(ev.id);
    bumpRevision();
    await load();
  };

  const nextEv = highlight?.nextEvent ?? null;
  const nextCountdown = nextEv ? describeDaysUntilEvent(nextEv.eventDate, today) : null;

  const activePanchang = useMemo(
    () => getGujaratiPanchangForYmd(selectedDate || todayYmd),
    [selectedDate, todayYmd]
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <AppHeader
        title="Programs & Events"
        subtitle="Bookings • Gujarati Panchang • Alerts"
        showBack
        rightAction={
          <Pressable
            onPress={() => openNewModal()}
            style={[styles.addBtn, { backgroundColor: colors.primary }]}
            accessibilityLabel="Add Event Booking"
          >
            <Ionicons name="add" size={22} color="#FFFFFF" />
          </Pressable>
        }
      />

      <FlatList
        data={visibleEvents}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 14, paddingBottom: 60 }}
        ListHeaderComponent={
          <View style={{ marginBottom: 10 }}>
            {/* Early Upcoming Program Highlight */}
            {nextEv && nextCountdown ? (
              <LinearGradient
                colors={nextCountdown.isUrgent ? ['#7F1D1D', '#B45309'] : ['#1E1B4B', '#4338CA']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.highlightBanner}
              >
                <View style={styles.highlightTopRow}>
                  <View style={styles.urgentPill}>
                    <Ionicons name="notifications" size={13} color="#1E1B4B" />
                    <Text style={styles.urgentPillText}>
                      NEXT PROGRAM • {nextCountdown.label}
                    </Text>
                  </View>
                  {highlight && highlight.urgentCount > 1 ? (
                    <Text style={styles.moreUrgentText}>+{highlight.urgentCount - 1} soon</Text>
                  ) : null}
                </View>

                <Text style={[styles.highlightTitle, { fontFamily: gujaratiFontBold }]}>
                  {nextEv.title}
                </Text>
                <Text style={styles.highlightMeta}>
                  {nextEv.eventDate} • {nextEv.eventTime}
                  {nextEv.venue ? ` • ${nextEv.venue}` : ''}
                </Text>
                {nextEv.organizerName ? (
                  <Text style={styles.highlightSub}>
                    Organizer: {nextEv.organizerName}
                    {nextEv.organizerPhone ? ` (${nextEv.organizerPhone})` : ''}
                  </Text>
                ) : null}

                <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                  <Pressable onPress={() => openEditModal(nextEv)} style={styles.bannerBtnLight}>
                    <Ionicons name="create-outline" size={14} color="#1E1B4B" />
                    <Text style={styles.bannerBtnLightText}>View / Edit</Text>
                  </Pressable>
                  {nextEv.linkedPerformanceListId ? (
                    <Pressable
                      onPress={() =>
                        router.push(`/performance/live/${nextEv.linkedPerformanceListId}` as never)
                      }
                      style={styles.bannerBtnGlass}
                    >
                      <Ionicons name="mic" size={14} color="#FFFFFF" />
                      <Text style={styles.bannerBtnGlassText}>Stage Setlist</Text>
                    </Pressable>
                  ) : null}
                </View>
              </LinearGradient>
            ) : null}

            {/* Interactive Monthly Calendar */}
            <Card style={{ marginTop: 10 }}>
              <View style={styles.calHeader}>
                <Pressable onPress={() => shiftMonth(-1)} style={styles.calNavBtn}>
                  <Ionicons name="chevron-back" size={18} color={colors.text} />
                </Pressable>
                <Pressable
                  onPress={() => {
                    setCalYear(today.getFullYear());
                    setCalMonth(today.getMonth());
                    setSelectedDate(todayYmd);
                    setFilterMode('selected');
                  }}
                >
                  <Text style={{ color: colors.text, fontWeight: '800', fontSize: 15 }}>
                    {MONTH_NAMES[calMonth]} {calYear}
                  </Text>
                </Pressable>
                <Pressable onPress={() => shiftMonth(1)} style={styles.calNavBtn}>
                  <Ionicons name="chevron-forward" size={18} color={colors.text} />
                </Pressable>
              </View>

              <View style={styles.weekRow}>
                {WEEKDAYS.map((wd) => (
                  <Text key={wd} style={[styles.weekCell, { color: colors.textMuted }]}>
                    {wd}
                  </Text>
                ))}
              </View>

              <View style={styles.calGrid}>
                {calendarCells.map((cell) => {
                  if (!cell.day || !cell.ymd) {
                    return <View key={cell.key} style={styles.dayCell} />;
                  }
                  const dayEvents = eventsByDate.get(cell.ymd) || [];
                  const panchang = getGujaratiPanchangForYmd(cell.ymd);
                  const isToday = cell.ymd === todayYmd;
                  const isSelected = filterMode === 'selected' && selectedDate === cell.ymd;
                  const hasUrgent = dayEvents.some(
                    (ev) =>
                      (ev.status === 'booked' || ev.status === 'confirmed') &&
                      describeDaysUntilEvent(ev.eventDate, today).isUrgent
                  );
                  const dotColor = hasUrgent
                    ? '#DC2626'
                    : dayEvents.some((e) => e.status === 'confirmed')
                      ? '#059669'
                      : dayEvents.length > 0
                        ? colors.primary
                        : 'transparent';

                  return (
                    <Pressable
                      key={cell.key}
                      onPress={() => {
                        setSelectedDate(cell.ymd);
                        setFilterMode('selected');
                      }}
                      style={[
                        styles.dayCell,
                        isToday && !isSelected
                          ? { borderWidth: 1.5, borderColor: colors.primary }
                          : null,
                        panchang.festivals.length > 0 && !isSelected
                          ? { backgroundColor: `${colors.saffron}14` }
                          : null,
                        isSelected ? { backgroundColor: colors.indigo } : null,
                      ]}
                    >
                      <Text
                        style={{
                          color: isSelected ? '#FFFFFF' : hasUrgent ? '#DC2626' : colors.text,
                          fontWeight: isToday || dayEvents.length > 0 ? '800' : '600',
                          fontSize: 13,
                        }}
                      >
                        {cell.day}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={{
                          fontSize: 8.5,
                          color: isSelected ? '#FDE68A' : panchang.festivals.length > 0 ? colors.saffron : colors.textMuted,
                          fontWeight: panchang.festivals.length > 0 ? '800' : '500',
                          fontFamily: gujaratiFontBold,
                        }}
                      >
                        {panchang.shortBadge}
                      </Text>
                      {dayEvents.length > 0 || panchang.festivals.length > 0 ? (
                        <View style={{ flexDirection: 'row', gap: 3, marginTop: 1 }}>
                          {dayEvents.length > 0 ? (
                            <View style={[styles.eventDot, { backgroundColor: isSelected ? '#FCD34D' : dotColor }]} />
                          ) : null}
                          {panchang.festivals.length > 0 ? (
                            <View style={[styles.eventDot, { backgroundColor: isSelected ? '#FFFFFF' : '#F59E0B' }]} />
                          ) : null}
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>

              {/* Active Date Gujarati Hindu Panchang Card */}
              <View style={[styles.panchangBox, { backgroundColor: `${colors.primary}10`, borderColor: `${colors.primary}30` }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '900' }}>
                    ગુજરાતી પંચાંગ • {activePanchang.ymd}
                  </Text>
                  <Text style={{ color: colors.textMuted, fontSize: 11, fontWeight: '700' }}>
                    {activePanchang.nakshatraGuj} ({activePanchang.nakshatraEn})
                  </Text>
                </View>
                <Text style={{ color: colors.text, fontSize: 13, fontWeight: '700', marginTop: 3, fontFamily: gujaratiFontBold }}>
                  {activePanchang.fullGujaratiLabel}
                </Text>
                <Text style={{ color: colors.textSecondary, fontSize: 11, marginTop: 2 }}>
                  {activePanchang.fullEnglishLabel}
                </Text>
                {activePanchang.festivals.length > 0 ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                    {activePanchang.festivals.map((fest) => (
                      <View key={fest} style={[styles.festBadge, { backgroundColor: '#F59E0B22' }]}>
                        <Text style={{ color: '#B45309', fontSize: 11, fontWeight: '800', fontFamily: gujaratiFontBold }}>
                          🪔 {fest}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>

              {filterMode === 'selected' && selectedDate ? (
                <View style={styles.selectedBar}>
                  <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '600' }}>
                    Selected: {selectedDate}
                  </Text>
                  <PrimaryButton
                    title={`Book on ${selectedDate}`}
                    icon="add-circle"
                    onPress={() => openNewModal(selectedDate)}
                  />
                </View>
              ) : null}
            </Card>

            <View style={{ marginTop: 10, gap: 8 }}>
              <SearchInput value={search} onChangeText={setSearch} placeholder="Search events, venues, organizers..." />
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {(
                  [
                    ['upcoming', 'Upcoming'],
                    ['selected', selectedDate ? `Date (${selectedDate.slice(5)})` : 'By Date'],
                    ['booked', 'Booked'],
                    ['confirmed', 'Confirmed'],
                    ['completed', 'Completed'],
                    ['all', 'All'],
                  ] as const
                ).map(([k, lbl]) => (
                  <Chip key={k} label={lbl} selected={filterMode === k} onPress={() => setFilterMode(k)} />
                ))}
              </ScrollView>
            </View>

            <SectionTitle
              title={`Program Bookings (${visibleEvents.length})`}
              actionLabel="+ New Booking"
              onAction={() => openNewModal()}
            />
            <AiSuggestionsStrip module="events" compact />
          </View>
        }
        ListEmptyComponent={
          <EmptyState
            icon="calendar-outline"
            title="No Program Bookings Here"
            message="Track upcoming Santvani, Bhajan Sandhya, and concert bookings with automatic reminders and stage setlist links."
            actionTitle="Add Program Booking"
            onAction={() => openNewModal()}
          />
        }
        renderItem={({ item }) => {
          const countdown = describeDaysUntilEvent(item.eventDate, today);
          const statusMeta = STATUS_OPTIONS.find((s) => s.key === item.status) ?? STATUS_OPTIONS[0];
          const isActive = item.status === 'booked' || item.status === 'confirmed';
          const evPanchang = getGujaratiPanchangForYmd(item.eventDate);

          return (
            <Card
              onPress={() => openEditModal(item)}
              style={
                isActive && countdown.isUrgent
                  ? { borderColor: '#DC2626', borderWidth: 1.5 }
                  : undefined
              }
            >
              <View style={styles.cardTop}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap', flex: 1 }}>
                  <View style={[styles.statusBadge, { backgroundColor: `${statusMeta.color}1A` }]}>
                    <Text style={{ color: statusMeta.color, fontSize: 11, fontWeight: '800' }}>
                      {statusMeta.label.toUpperCase()}
                    </Text>
                  </View>
                  {isActive ? (
                    <View
                      style={[
                        styles.statusBadge,
                        { backgroundColor: countdown.isUrgent ? '#DC2626' : colors.surfaceMuted },
                      ]}
                    >
                      <Text
                        style={{
                          color: countdown.isUrgent ? '#FFFFFF' : colors.textSecondary,
                          fontSize: 11,
                          fontWeight: '800',
                        }}
                      >
                        {countdown.label}
                      </Text>
                    </View>
                  ) : null}
                  <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '700' }}>
                    {item.category}
                  </Text>
                </View>

                <Pressable onPress={() => void handleDelete(item)} style={{ padding: 4 }}>
                  <Ionicons name="trash-outline" size={18} color={colors.danger} />
                </Pressable>
              </View>

              <Text style={[styles.cardTitle, { color: colors.text, fontFamily: gujaratiFontBold }]}>
                {item.title}
              </Text>
              <Text style={{ color: colors.textSecondary, fontSize: 13, marginTop: 3 }}>
                📅 {item.eventDate} • ⏰ {item.eventTime}
                {item.endTime ? ` – ${item.endTime}` : ''}
              </Text>
              <Text style={{ color: colors.saffron, fontSize: 11, fontWeight: '700', marginTop: 2, fontFamily: gujaratiFontBold }}>
                🪔 {evPanchang.fullGujaratiLabel}
                {evPanchang.festivals.length > 0 ? ` • ${evPanchang.festivals[0]}` : ''}
              </Text>
              {item.venue ? (
                <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
                  📍 {item.venue}{item.address ? `, ${item.address}` : ''}
                </Text>
              ) : null}
              {item.organizerName || item.advanceAmount || item.honorariumAmount ? (
                <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 3 }}>
                  {item.organizerName ? `Organizer: ${item.organizerName}` : ''}
                  {item.organizerPhone ? ` (${item.organizerPhone})` : ''}
                  {item.honorariumAmount ? ` • Fee: ${item.honorariumAmount}` : ''}
                  {item.advanceAmount ? ` • Adv: ${item.advanceAmount}` : ''}
                </Text>
              ) : null}

              <View style={styles.cardFooter}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Ionicons
                    name={item.reminderEnabled ? 'notifications' : 'notifications-off-outline'}
                    size={14}
                    color={item.reminderEnabled ? colors.primary : colors.textMuted}
                  />
                  <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                    {item.reminderEnabled
                      ? REMINDER_LEADS.find((l) => l.mins === item.reminderMinutesBefore)?.label || 'Reminder on'
                      : 'Reminder off'}
                  </Text>
                </View>

                {item.linkedPerformanceListId ? (
                  <Pressable
                    onPress={() => router.push(`/performance/live/${item.linkedPerformanceListId}` as never)}
                    style={[styles.stageLinkBtn, { backgroundColor: colors.indigo }]}
                  >
                    <Ionicons name="mic" size={12} color="#FCD34D" />
                    <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>Open Stage List</Text>
                  </Pressable>
                ) : null}
              </View>
            </Card>
          );
        }}
      />

      {/* Add / Edit Event Booking Modal */}
      <Modal visible={modalOpen} animationType="slide" onRequestClose={() => setModalOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
          <AppHeader
            title={editingId ? 'Edit Program Booking' : 'New Program Booking'}
            rightAction={
              <Pressable onPress={() => setModalOpen(false)} style={{ padding: 6 }}>
                <Ionicons name="close" size={24} color={colors.text} />
              </Pressable>
            }
          />
          <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 10 }}>
            <Text style={styles.lbl}>Program / Event Title *</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="e.g. ભવ્ય સંતવાણી મહોત્સવ"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
            />

            <Text style={styles.lbl}>Category</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {EVENT_CATEGORIES.map((c) => (
                <Chip key={c} label={c} selected={category === c} onPress={() => setCategory(c)} />
              ))}
            </ScrollView>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.lbl}>Event Date (YYYY-MM-DD) *</Text>
                <TextInput
                  value={eventDate}
                  onChangeText={setEventDate}
                  placeholder="2026-12-15"
                  placeholderTextColor={colors.textMuted}
                  style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.lbl}>Start Time (24h)</Text>
                <TextInput
                  value={eventTime}
                  onChangeText={setEventTime}
                  placeholder="20:30"
                  placeholderTextColor={colors.textMuted}
                  style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
                />
              </View>
            </View>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.lbl}>Venue</Text>
                <TextInput
                  value={venue}
                  onChangeText={setVenue}
                  placeholder="Mandir / Auditorium"
                  placeholderTextColor={colors.textMuted}
                  style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.lbl}>Scale / Sur</Text>
                <TextInput
                  value={scaleSur}
                  onChangeText={setScaleSur}
                  placeholder="Kali 1 (C#)"
                  placeholderTextColor={colors.textMuted}
                  style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
                />
              </View>
            </View>

            <Text style={styles.lbl}>Address / City</Text>
            <TextInput
              value={address}
              onChangeText={setAddress}
              placeholder="City or full address"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
            />

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.lbl}>Organizer Name</Text>
                <TextInput
                  value={organizerName}
                  onChangeText={setOrganizerName}
                  placeholder="Contact person"
                  placeholderTextColor={colors.textMuted}
                  style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.lbl}>Organizer Phone</Text>
                <TextInput
                  value={organizerPhone}
                  onChangeText={setOrganizerPhone}
                  keyboardType="phone-pad"
                  placeholder="+91..."
                  placeholderTextColor={colors.textMuted}
                  style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
                />
              </View>
            </View>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.lbl}>Total Fee / Dakshina</Text>
                <TextInput
                  value={honorariumAmount}
                  onChangeText={setHonorariumAmount}
                  placeholder="Optional"
                  placeholderTextColor={colors.textMuted}
                  style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.lbl}>Advance Received</Text>
                <TextInput
                  value={advanceAmount}
                  onChangeText={setAdvanceAmount}
                  placeholder="Optional"
                  placeholderTextColor={colors.textMuted}
                  style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
                />
              </View>
            </View>

            <Text style={styles.lbl}>Booking Status</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {STATUS_OPTIONS.map((s) => (
                <Chip
                  key={s.key}
                  label={s.label}
                  selected={status === s.key}
                  color={s.color}
                  onPress={() => setStatus(s.key)}
                />
              ))}
            </ScrollView>

            {perfLists.length > 0 ? (
              <>
                <Text style={styles.lbl}>Link Performance List (Setlist)</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <Chip label="None" selected={linkedPerfId === null} onPress={() => setLinkedPerfId(null)} />
                  {perfLists.map((pl) => (
                    <Chip
                      key={pl.id}
                      label={pl.title}
                      selected={linkedPerfId === pl.id}
                      onPress={() => setLinkedPerfId(pl.id)}
                    />
                  ))}
                </ScrollView>
              </>
            ) : null}

            <Card>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ color: colors.text, fontWeight: '700' }}>Schedule Early Reminder</Text>
                <Switch value={reminderEnabled} onValueChange={setReminderEnabled} />
              </View>
              {reminderEnabled ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }}>
                  {REMINDER_LEADS.map((lead) => (
                    <Chip
                      key={lead.mins}
                      label={lead.label}
                      selected={reminderMinutesBefore === lead.mins}
                      onPress={() => setReminderMinutesBefore(lead.mins)}
                    />
                  ))}
                </ScrollView>
              ) : null}
            </Card>

            <Text style={styles.lbl}>Notes / Sound Setup</Text>
            <TextInput
              value={notes}
              onChangeText={setNotes}
              placeholder="Musicians, sound system, travel notes..."
              placeholderTextColor={colors.textMuted}
              multiline
              style={[
                styles.input,
                { minHeight: 80, textAlignVertical: 'top', color: colors.text, borderColor: colors.border, backgroundColor: colors.surface },
              ]}
            />

            <PrimaryButton title={editingId ? 'Save Changes' : 'Save Program Booking'} icon="checkmark-circle" onPress={handleSave} />
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  addBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  highlightBanner: { borderRadius: 16, padding: 14 },
  highlightTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  urgentPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FCD34D',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 12,
  },
  urgentPillText: { color: '#1E1B4B', fontSize: 10, fontWeight: '900', letterSpacing: 0.4 },
  moreUrgentText: { color: '#FDE68A', fontSize: 11, fontWeight: '700' },
  highlightTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '800', marginTop: 8 },
  highlightMeta: { color: '#FDE68A', fontSize: 12, marginTop: 3, fontWeight: '600' },
  highlightSub: { color: 'rgba(255,255,255,0.85)', fontSize: 12, marginTop: 2 },
  bannerBtnLight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 14,
  },
  bannerBtnLightText: { color: '#1E1B4B', fontSize: 12, fontWeight: '700' },
  bannerBtnGlass: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.18)',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 14,
  },
  bannerBtnGlassText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  calHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  calNavBtn: { padding: 6 },
  weekRow: { flexDirection: 'row', marginBottom: 4 },
  weekCell: { width: '14.28%', textAlign: 'center', fontSize: 11, fontWeight: '700' },
  calGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCell: {
    width: '14.28%',
    minHeight: 50,
    paddingVertical: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    marginVertical: 1,
  },
  panchangBox: {
    marginTop: 10,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  festBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  eventDot: { width: 5, height: 5, borderRadius: 3, marginTop: 1 },
  selectedBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(148,163,184,0.35)',
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8 },
  cardTitle: { fontSize: 16, fontWeight: '800' },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(148,163,184,0.25)',
  },
  stageLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  lbl: { fontSize: 12, fontWeight: '700', color: '#64748B', textTransform: 'uppercase' },
  input: { borderWidth: 1, borderRadius: 10, padding: 10, fontSize: 15 },
});
