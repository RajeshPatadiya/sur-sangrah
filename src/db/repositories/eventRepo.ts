import { getDatabase } from '@/db/client';
import { enqueueSyncOperation } from '@/db/repositories/syncHelper';
import { cancelEventReminder, scheduleEventReminder } from '@/services/notificationService';
import type { EventBooking, EventBookingStatus } from '@/types/models';
import { generateUUID, nowIso } from '@/utils/id';
import { canUserDeleteRecord } from '@/services/planEntitlements';
import { getActiveEffectivePermissions, getActiveUser, getActiveUserId } from '@/utils/activeUserContext';

interface EventRow {
  id: string;
  title: string;
  category: string;
  event_date: string;
  event_time: string;
  end_time: string;
  venue: string;
  address: string;
  organizer_name: string;
  organizer_phone: string;
  scale_sur: string;
  linked_performance_list_id: string | null;
  honorarium_amount: string;
  advance_amount: string;
  status: EventBookingStatus;
  reminder_enabled: number;
  reminder_minutes_before: number;
  notification_id: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  version: number;
  sync_status: EventBooking['syncStatus'];
  cloud_file_id: string | null;
  cloud_revision: string | null;
  checksum: string | null;
  owner_user_id?: string | null;
}

function mapEvent(r: EventRow): EventBooking {
  return {
    id: r.id,
    title: r.title,
    category: r.category,
    eventDate: r.event_date,
    eventTime: r.event_time,
    endTime: r.end_time,
    venue: r.venue,
    address: r.address,
    organizerName: r.organizer_name,
    organizerPhone: r.organizer_phone,
    scaleSur: r.scale_sur,
    linkedPerformanceListId: r.linked_performance_list_id,
    honorariumAmount: r.honorarium_amount,
    advanceAmount: r.advance_amount,
    status: r.status,
    reminderEnabled: Boolean(r.reminder_enabled),
    reminderMinutesBefore: r.reminder_minutes_before,
    notificationId: r.notification_id,
    notes: r.notes,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    deletedAt: r.deleted_at,
    version: r.version,
    syncStatus: r.sync_status,
    cloudFileId: r.cloud_file_id,
    cloudRevision: r.cloud_revision,
    checksum: r.checksum,
    ownerUserId: r.owner_user_id ?? null,
  };
}

export function formatLocalYmd(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDaysUntilEvent(eventDateYmd: string, refDate: Date = new Date()): number {
  const [y, m, d] = eventDateYmd.split('-').map(Number);
  if (!y || !m || !d) return 9999;
  const targetUtc = Date.UTC(y, m - 1, d);
  const todayUtc = Date.UTC(refDate.getFullYear(), refDate.getMonth(), refDate.getDate());
  return Math.round((targetUtc - todayUtc) / 86_400_000);
}

export function describeDaysUntilEvent(eventDateYmd: string, refDate: Date = new Date()): {
  days: number;
  label: string;
  isUrgent: boolean;
} {
  const days = getDaysUntilEvent(eventDateYmd, refDate);
  if (days < 0) return { days, label: `${Math.abs(days)}d ago`, isUrgent: false };
  if (days === 0) return { days, label: 'TODAY', isUrgent: true };
  if (days === 1) return { days, label: 'TOMORROW', isUrgent: true };
  if (days <= 3) return { days, label: `IN ${days} DAYS`, isUrgent: true };
  if (days <= 7) return { days, label: `In ${days} days`, isUrgent: true };
  return { days, label: `In ${days} days`, isUrgent: false };
}

export interface EventUpsertInput {
  id?: string;
  title: string;
  category?: string;
  eventDate: string;
  eventTime?: string;
  endTime?: string;
  venue?: string;
  address?: string;
  organizerName?: string;
  organizerPhone?: string;
  scaleSur?: string;
  linkedPerformanceListId?: string | null;
  honorariumAmount?: string;
  advanceAmount?: string;
  status?: EventBookingStatus;
  reminderEnabled?: boolean;
  reminderMinutesBefore?: number;
  notes?: string;
  ownerUserId?: string | null;
}

export interface UpcomingHighlightSummary {
  nextEvent: EventBooking | null;
  upcomingEvents: EventBooking[];
  urgentCount: number;
}

export const eventRepo = {
  async list(options?: {
    status?: EventBookingStatus | 'all' | 'upcoming';
    search?: string;
    monthPrefix?: string; // YYYY-MM
    eventDate?: string; // YYYY-MM-DD
  }): Promise<EventBooking[]> {
    const db = await getDatabase();
    const clauses = ['deleted_at IS NULL'];
    const params: (string | number)[] = [];
    const todayYmd = formatLocalYmd();

    if (options?.status === 'upcoming') {
      clauses.push(`status IN ('booked', 'confirmed') AND event_date >= ?`);
      params.push(todayYmd);
    } else if (options?.status && options.status !== 'all') {
      clauses.push('status = ?');
      params.push(options.status);
    }

    if (options?.monthPrefix) {
      clauses.push('event_date LIKE ?');
      params.push(`${options.monthPrefix}%`);
    }

    if (options?.eventDate) {
      clauses.push('event_date = ?');
      params.push(options.eventDate);
    }

    if (options?.search?.trim()) {
      const q = `%${options.search.trim()}%`;
      clauses.push('(title LIKE ? OR venue LIKE ? OR organizer_name LIKE ? OR category LIKE ? OR notes LIKE ?)');
      params.push(q, q, q, q, q);
    }

    const rows = await db.getAllAsync<EventRow>(
      `SELECT * FROM event_bookings WHERE ${clauses.join(' AND ')} ORDER BY event_date ASC, event_time ASC`,
      params
    );
    return rows.map(mapEvent);
  },

  async getById(id: string): Promise<EventBooking | null> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<EventRow>(
      'SELECT * FROM event_bookings WHERE id = ? AND deleted_at IS NULL',
      [id]
    );
    return row ? mapEvent(row) : null;
  },

  async getUpcomingHighlight(withinDays = 30): Promise<UpcomingHighlightSummary> {
    const db = await getDatabase();
    const todayYmd = formatLocalYmd();
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() + withinDays);
    const cutoffYmd = formatLocalYmd(cutoff);

    const rows = await db.getAllAsync<EventRow>(
      `SELECT * FROM event_bookings
       WHERE deleted_at IS NULL
         AND status IN ('booked', 'confirmed')
         AND event_date >= ?
         AND event_date <= ?
       ORDER BY event_date ASC, event_time ASC`,
      [todayYmd, cutoffYmd]
    );

    const upcomingEvents = rows.map(mapEvent);
    const urgentCount = upcomingEvents.filter((ev) => describeDaysUntilEvent(ev.eventDate).isUrgent).length;
    return {
      nextEvent: upcomingEvents[0] ?? null,
      upcomingEvents,
      urgentCount,
    };
  },

  async save(input: EventUpsertInput): Promise<EventBooking> {
    const db = await getDatabase();
    const ts = nowIso();
    const existing = input.id ? await this.getById(input.id) : null;
    const id = existing?.id || input.id || generateUUID();

    if (existing?.notificationId) {
      await cancelEventReminder(existing.notificationId);
    }

    const status = input.status ?? existing?.status ?? 'booked';
    const reminderEnabled = input.reminderEnabled ?? existing?.reminderEnabled ?? true;
    const reminderMinutesBefore = input.reminderMinutesBefore ?? existing?.reminderMinutesBefore ?? 1440;
    const eventDate = input.eventDate.trim() || formatLocalYmd();
    const eventTime = (input.eventTime ?? existing?.eventTime ?? '20:00').trim() || '20:00';
    const venue = (input.venue ?? existing?.venue ?? '').trim();

    let notificationId: string | null = null;
    if (reminderEnabled && (status === 'booked' || status === 'confirmed')) {
      notificationId = await scheduleEventReminder({
        title: input.title.trim(),
        eventDate,
        eventTime,
        venue,
        reminderMinutesBefore,
      });
    }

    if (existing) {
      await db.runAsync(
        `UPDATE event_bookings SET
          title = ?, category = ?, event_date = ?, event_time = ?, end_time = ?,
          venue = ?, address = ?, organizer_name = ?, organizer_phone = ?, scale_sur = ?,
          linked_performance_list_id = ?, honorarium_amount = ?, advance_amount = ?,
          status = ?, reminder_enabled = ?, reminder_minutes_before = ?, notification_id = ?,
          notes = ?, updated_at = ?, version = version + 1, sync_status = 'pending'
         WHERE id = ?`,
        [
          input.title.trim(),
          input.category ?? existing.category,
          eventDate,
          eventTime,
          input.endTime ?? existing.endTime,
          venue,
          input.address ?? existing.address,
          input.organizerName ?? existing.organizerName,
          input.organizerPhone ?? existing.organizerPhone,
          input.scaleSur ?? existing.scaleSur,
          input.linkedPerformanceListId === undefined
            ? existing.linkedPerformanceListId
            : input.linkedPerformanceListId,
          input.honorariumAmount ?? existing.honorariumAmount,
          input.advanceAmount ?? existing.advanceAmount,
          status,
          reminderEnabled ? 1 : 0,
          reminderMinutesBefore,
          notificationId,
          input.notes ?? existing.notes,
          ts,
          id,
        ]
      );
    } else {
      const ownerUserId = input.ownerUserId !== undefined ? input.ownerUserId : getActiveUserId();
      await db.runAsync(
        `INSERT INTO event_bookings (
          id, title, category, event_date, event_time, end_time,
          venue, address, organizer_name, organizer_phone, scale_sur,
          linked_performance_list_id, honorarium_amount, advance_amount,
          status, reminder_enabled, reminder_minutes_before, notification_id,
          notes, created_at, updated_at, deleted_at, version, sync_status, owner_user_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 1, 'pending', ?)`,
        [
          id,
          input.title.trim(),
          input.category ?? 'Santvani',
          eventDate,
          eventTime,
          input.endTime ?? '',
          venue,
          input.address ?? '',
          input.organizerName ?? '',
          input.organizerPhone ?? '',
          input.scaleSur ?? '',
          input.linkedPerformanceListId ?? null,
          input.honorariumAmount ?? '',
          input.advanceAmount ?? '',
          status,
          reminderEnabled ? 1 : 0,
          reminderMinutesBefore,
          notificationId,
          input.notes ?? '',
          ts,
          ts,
          ownerUserId,
        ]
      );
    }

    const saved = (await this.getById(id))!;
    const checksum = await enqueueSyncOperation({
      entityType: 'event_booking',
      entityId: saved.id,
      operationType: existing ? 'UPDATE' : 'CREATE',
      payload: saved,
      targetFolderKey: 'database.performanceLists',
    });
    await db.runAsync('UPDATE event_bookings SET checksum = ? WHERE id = ?', [checksum, saved.id]);
    return { ...saved, checksum };
  },

  async softDelete(id: string): Promise<void> {
    const db = await getDatabase();
    const existing = await this.getById(id);
    if (
      existing &&
      !canUserDeleteRecord(getActiveUser(), existing.ownerUserId, getActiveEffectivePermissions())
    ) {
      throw new Error('You can only delete event bookings that you created.');
    }
    if (existing?.notificationId) {
      await cancelEventReminder(existing.notificationId);
    }
    const ts = nowIso();
    await db.runAsync(
      `UPDATE event_bookings SET deleted_at = ?, notification_id = NULL, updated_at = ?, version = version + 1, sync_status = 'pending' WHERE id = ?`,
      [ts, ts, id]
    );
    await enqueueSyncOperation({
      entityType: 'event_booking',
      entityId: id,
      operationType: 'DELETE',
      payload: { id, deletedAt: ts },
      targetFolderKey: 'database.performanceLists',
    });
  },
};
