import React from 'react';
import { AdminDashboardShell } from '@/components/admin/AdminDashboardShell';
import { NotionSyncSettingsContent } from '@/components/notion/NotionSyncSettingsContent';

export default function AdminNotionSyncSettingsScreen() {
  return (
    <AdminDashboardShell
      activeKey="integrations"
      title="Master Notion 2-Way Sync"
      subtitle="Schedule Sync, Queue & Conflict Policies for Master Catalog"
    >
      <NotionSyncSettingsContent mode="admin" />
    </AdminDashboardShell>
  );
}
