import { Alert, Platform } from 'react-native';

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

/**
 * Cross-platform confirmation dialog (works on iOS, Android, and Web).
 * Always resolves to `true` only when the user explicitly confirms.
 */
export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  const {
    title,
    message,
    confirmLabel = 'Confirm',
    cancelLabel = 'Cancel',
    destructive = false,
  } = options;

  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
      return Promise.resolve(window.confirm(`${title}\n\n${message}`));
    }
    return Promise.resolve(false);
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (val: boolean) => {
      if (!settled) {
        settled = true;
        resolve(val);
      }
    };

    Alert.alert(
      title,
      message,
      [
        { text: cancelLabel, style: 'cancel', onPress: () => finish(false) },
        {
          text: confirmLabel,
          style: destructive ? 'destructive' : 'default',
          onPress: () => finish(true),
        },
      ],
      { cancelable: true, onDismiss: () => finish(false) }
    );
  });
}

export function confirmMoveToTrash(itemLabel: string): Promise<boolean> {
  return confirmAction({
    title: 'Move to Master Trash Bin?',
    message: `"${itemLabel}" will be moved to the Master Trash Bin. You can restore it anytime or delete it permanently from there.`,
    confirmLabel: 'Move to Trash',
    cancelLabel: 'Cancel',
    destructive: true,
  });
}

export function confirmPermanentDelete(itemLabel: string): Promise<boolean> {
  return confirmAction({
    title: 'Delete Permanently?',
    message: `"${itemLabel}" and any local offline copy will be permanently erased and cannot be undone.`,
    confirmLabel: 'Delete Forever',
    cancelLabel: 'Cancel',
    destructive: true,
  });
}

export function showNotice(title: string, message: string): void {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && typeof window.alert === 'function') {
      window.alert(`${title}\n\n${message}`);
    }
    return;
  }
  Alert.alert(title, message);
}
