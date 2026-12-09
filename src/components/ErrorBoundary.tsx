import React from 'react';
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import {
  type CrashReportEntry,
  formatCrashReportText,
  recordCrashReport,
  subscribeFatalCrash,
} from '@/services/crashLogger';

interface State {
  hasError: boolean;
  entry: CrashReportEntry | null;
  copiedNotice: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  private unsubscribeFatal: (() => void) | null = null;

  state: State = { hasError: false, entry: null, copiedNotice: '' };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return {
      hasError: true,
      entry: recordCrashReport({
        error,
        source: 'react_render',
        isFatal: true,
      }),
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    SplashScreen.hideAsync().catch(() => undefined);
    const recorded = recordCrashReport({
      error,
      source: 'react_render',
      isFatal: true,
      componentStack: info?.componentStack ?? undefined,
    });
    this.setState({ hasError: true, entry: recorded });
  }

  componentDidMount(): void {
    this.unsubscribeFatal = subscribeFatalCrash((entry) => {
      SplashScreen.hideAsync().catch(() => undefined);
      this.setState({ hasError: true, entry });
    });
  }

  componentWillUnmount(): void {
    this.unsubscribeFatal?.();
    this.unsubscribeFatal = null;
  }

  private handleCopyOrShare = async () => {
    if (!this.state.entry) return;
    const report = formatCrashReportText(this.state.entry);
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(report);
        this.setState({ copiedNotice: 'Full stack trace copied to clipboard.' });
        return;
      } catch {
        // Fallback to Share below
      }
    }
    try {
      await Share.share({
        title: 'Sur Sangrah Crash Stack Report',
        message: report,
      });
    } catch {
      Alert.alert('Stack Trace', report.slice(0, 1400));
    }
  };

  render() {
    if (this.state.hasError && this.state.entry) {
      const { entry, copiedNotice } = this.state;
      const reportText = formatCrashReportText(entry);
      return (
        <View style={styles.container}>
          <View style={styles.headerBox}>
            <Text style={styles.badge}>APP DIAGNOSTIC RECOVERY</Text>
            <Text style={styles.title}>
              {entry.name}: {entry.message || 'An unexpected error occurred.'}
            </Text>
            <Text style={styles.meta}>
              {entry.device.os.toUpperCase()} {entry.device.osVersion} • {entry.device.screen} •{' '}
              {entry.device.formFactor === 'desktop'
                ? 'Desktop'
                : entry.device.isTablet
                  ? 'Tablet'
                  : 'Phone'}{' '}
              • v{entry.device.appVersion}
            </Text>
          </View>

          <ScrollView style={styles.stackScroll} contentContainerStyle={{ padding: 12 }}>
            <Text selectable style={styles.stackText}>
              {reportText}
            </Text>
          </ScrollView>

          {copiedNotice ? <Text style={styles.notice}>{copiedNotice}</Text> : null}

          <View style={styles.actionsRow}>
            <Pressable style={styles.secondaryBtn} onPress={this.handleCopyOrShare}>
              <Text style={styles.secondaryBtnText}>
                {Platform.OS === 'web' ? 'Copy Full Stack' : 'Share / Copy Stack'}
              </Text>
            </Pressable>
            <Pressable
              style={styles.button}
              onPress={() => this.setState({ hasError: false, entry: null, copiedNotice: '' })}
            >
              <Text style={styles.buttonText}>Retry Launch</Text>
            </Pressable>
          </View>
        </View>
      );
    }
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingTop: 52,
    paddingBottom: 28,
    paddingHorizontal: 16,
    backgroundColor: '#0F0D24',
  },
  headerBox: {
    marginBottom: 12,
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(239,68,68,0.2)',
    color: '#FCA5A5',
    borderColor: 'rgba(239,68,68,0.5)',
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    fontSize: 10,
    fontWeight: '800',
    marginBottom: 8,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: '#FDE68A',
    marginBottom: 4,
  },
  meta: {
    fontSize: 11,
    color: '#94A3B8',
    fontWeight: '600',
  },
  stackScroll: {
    flex: 1,
    backgroundColor: '#070614',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#312E81',
    marginBottom: 12,
  },
  stackText: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 11,
    lineHeight: 16,
    color: '#E2E8F0',
  },
  notice: {
    color: '#6EE7B7',
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 8,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  button: {
    flex: 1,
    backgroundColor: '#F59E0B',
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
  },
  buttonText: {
    color: '#1E1B4B',
    fontWeight: '800',
    fontSize: 14,
  },
  secondaryBtn: {
    flex: 1,
    backgroundColor: '#1E1B4B',
    borderWidth: 1,
    borderColor: '#6366F1',
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
  },
  secondaryBtnText: {
    color: '#E0E7FF',
    fontWeight: '700',
    fontSize: 14,
  },
});
