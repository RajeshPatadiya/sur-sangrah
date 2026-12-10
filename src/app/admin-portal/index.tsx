import React from 'react';
import { Redirect } from 'expo-router';

export default function LegacyAdminPortalRedirect() {
  return <Redirect href={'/admin-panel' as never} />;
}
