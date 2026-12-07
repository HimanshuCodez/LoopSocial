import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import * as Crypto from 'expo-crypto';
import { Mic, Square } from 'lucide-react-native';
import { useApp } from '../providers/AppProvider';
import { fileSize } from '../lib/media';
import { enqueue } from '../lib/outbox';
import { IconButton, T, useTask } from './ui';
export function VoiceRecorder({
  conversation,
  disabled,
}: {
  conversation: string;
  disabled: boolean;
}) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder, 250);
  const { colors } = useApp();
  const { run, busy } = useTask();
  const [hasRecording, setHasRecording] = useState(false);
  useEffect(() => {
    const listener = AppState.addEventListener('change', (status) => {
      if (status !== 'active') void recorder.stop().catch(() => {});
    });
    return () => {
      listener.remove();
      void recorder.stop().catch(() => {});
      void setAudioModeAsync({ allowsRecording: false });
    };
  }, [recorder]);
  useEffect(() => {
    if (state.isRecording && state.durationMillis >= 59000) void recorder.stop();
  }, [state.durationMillis, state.isRecording, recorder]);
  const toggle = () =>
    void run(async () => {
      if (hasRecording) {
        const duration = Math.min(Math.round(state.durationMillis), 60000);
        if (state.isRecording) await recorder.stop();
        if (!recorder.uri || duration < 250)
          throw new Error('Record a slightly longer voice note.');
        const uri = recorder.uri;
        await setAudioModeAsync({ allowsRecording: false });
        await enqueue({
          conversation,
          kind: 'voice',
          body: '',
          media: {
            id: Crypto.randomUUID(),
            uri,
            bytes: await fileSize(uri),
            mime: 'audio/mp4',
            duration,
          },
        });
        setHasRecording(false);
      } else {
        const permission = await AudioModule.requestRecordingPermissionsAsync();
        if (!permission.granted) throw new Error('Allow microphone access to record a voice note.');
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        await recorder.prepareToRecordAsync();
        recorder.record();
        setHasRecording(true);
      }
    });
  return (
    <>
      <IconButton
        label={hasRecording ? 'Send voice note' : 'Record voice note'}
        onPress={() => {
          if (!disabled && !busy) toggle();
        }}
      >
        {hasRecording ? (
          <Square color={colors.danger} size={20} />
        ) : (
          <Mic color={colors.text} size={21} />
        )}
      </IconButton>
      {hasRecording && <T size={10}>{Math.round(state.durationMillis / 1000)}s</T>}
    </>
  );
}
