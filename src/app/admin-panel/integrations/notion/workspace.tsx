import React from 'react';
import { AdminDashboardShell } from '@/components/admin/AdminDashboardShell';
import { NotionWorkspaceBrowser } from '@/components/notion/NotionWorkspaceBrowser';

export default function AdminNotionWorkspaceScreen() {
  return (
    <AdminDashboardShell
      activeKey="integrations"
      title="Master Notion Workspace"
      subtitle="Browse & Edit Admin Master Notion Pages & Databases"
    >
      <NotionWorkspaceBrowser mode="admin" />
    </AdminDashboardShell>
  );
}
