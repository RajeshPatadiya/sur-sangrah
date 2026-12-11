import React from 'react';
import { AdminDashboardShell } from '@/components/admin/AdminDashboardShell';
import { NotionImportCenterContent } from '@/components/notion/NotionImportCenterContent';

export default function AdminNotionImportCenterScreen() {
  return (
    <AdminDashboardShell
      activeKey="integrations"
      title="Master Notion Import Center"
      subtitle="Pull Notion Databases & Pages into Shared Master Catalog"
    >
      <NotionImportCenterContent mode="admin" />
    </AdminDashboardShell>
  );
}
