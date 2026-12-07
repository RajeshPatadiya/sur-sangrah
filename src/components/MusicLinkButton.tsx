import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { bhajanRepo } from '@/db/repositories/bhajanRepo';
import { musicRepo } from '@/db/repositories/musicRepo';
import { audioPlayerService } from '@/services/audioPlayerService';
import { useAppStore } from '@/stores/useAppStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { MusicTrack } from '@/types/models';
import { AudioPickerModal } from './AudioPickerModal';

export function MusicLinkButton({
  bhajanId,
  musicTrackId,
  onAssigned,
  size = 20,
}: {
  bhajanId: string;
  musicTrackId: string | null;
  onAssigned?: (track: MusicTrack) => void;
  size?: number;
}) {
  const { colors } = useTheme();
  const bumpRevision = useAppStore((s) => s.bumpRevision);
  const [pickerVisible, setPickerVisible] = useState(false);

  const isLinked = Boolean(musicTrackId);

  const handlePress = async () => {
    if (musicTrackId) {
      const track = await musicRepo.getTrackById(musicTrackId);
      if (track) {
        await audioPlayerService.playTrack(track);
        return;
      }
    }

    Alert.alert(
      'Assign Music Track',
      'No music is assigned to this Bhajan. Do you want to select music from your Master Music Library?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Yes, Select Music',
          onPress: () => setPickerVisible(true),
        },
      ]
    );
  };

  const handleSelectTrack = async (track: MusicTrack) => {
    await bhajanRepo.linkMusicTrack(bhajanId, track.id);
    bumpRevision();
    onAssigned?.(track);
  };

  return (
    <>
      <Pressable
        onPress={handlePress}
        onLongPress={() => setPickerVisible(true)}
        style={[
          styles.iconCircle,
          {
            backgroundColor: isLinked ? colors.badgeBg : colors.surfaceMuted,
            borderColor: isLinked ? colors.primary : colors.border,
          },
        ]}
        accessibilityLabel={isLinked ? 'Play linked music track' : 'Assign music track'}
      >
        <Ionicons
          name={isLinked ? 'musical-notes' : 'musical-notes-outline'}
          size={size}
          color={isLinked ? colors.primary : colors.textMuted}
        />
      </Pressable>

      <AudioPickerModal
        visible={pickerVisible}
        selectedTrackId={musicTrackId}
        onClose={() => setPickerVisible(false)}
        onSelectTrack={handleSelectTrack}
      />
    </>
  );
}

const styles = StyleSheet.create({
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
