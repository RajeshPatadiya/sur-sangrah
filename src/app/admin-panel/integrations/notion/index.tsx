import React from 'react';
import { AdminDashboardShell } from '@/components/admin/AdminDashboardShell';
import { NotionHubContent } from '@/components/notion/NotionHubContent';

export default function AdminNotionIntegrationHubScreen() {
  return (
    <AdminDashboardShell
      activeKey="integrations"
      title="Master Notion Integration"
      subtitle="Connect & Sync Shared Master Notion Workspaces (/admin-panel/integrations/notion)"
    >
      <NotionHubContent mode="admin" />
    </AdminDashboardShell>
  );
}
