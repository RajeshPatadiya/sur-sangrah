import React from 'react';
import { AdminDashboardShell } from '@/components/admin/AdminDashboardShell';
import { DriveSyncCenterContent } from '@/components/DriveSyncCenterContent';
import { describeStorageMode } from '@/services/storageBackends/backendRegistry';
import { useAppStore } from '@/stores/useAppStore';

export default function AdminPanelDriveScreen() {
  const settings = useAppStore((s) => s.settings);

  return (
    <AdminDashboardShell
      activeKey="drive"
      title="Google Drive Storage & Sync Engine"
      subtitle={`Master Drive Folder Hierarchy • ${describeStorageMode(settings)}`}
    >
      <DriveSyncCenterContent mode="admin" />
    </AdminDashboardShell>
  );
}
