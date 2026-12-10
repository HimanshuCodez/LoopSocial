import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system/legacy';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';
import { backendKey, backendUrl, rpc, supabase } from './supabase';
import { invokeBackend } from './backend';
import { validateMedia } from './domain';
import type { Media, PickedMedia } from '../types';

export async function pickMedia(
  camera = false,
  multiple = false,
  purpose: 'media' | 'avatar' = 'media',
): Promise<PickedMedia[]> {
  if (camera) {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted)
      throw new Error('Allow camera access in your device settings to capture a moment.');
  }
  const options: ImagePicker.ImagePickerOptions = {
    allowsEditing: purpose === 'avatar',
    aspect: purpose === 'avatar' ? [1, 1] : undefined,
    mediaTypes: purpose === 'avatar' ? ['images'] : ['images', 'videos'],
    allowsMultipleSelection: purpose !== 'avatar' && multiple && !camera,
    selectionLimit: 10,
    quality: 0.85,
    videoMaxDuration: 60,
  };
  const result = camera
    ? await ImagePicker.launchCameraAsync(options)
    : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled) return [];
  return Promise.all(
    result.assets.map(async (asset) => {
      let uri = asset.uri;
      let width = asset.width;
      let height = asset.height;
      let mime = asset.mimeType || (asset.type === 'video' ? 'video/mp4' : 'image/jpeg');
      if (asset.type !== 'video') {
        const context = ImageManipulator.manipulate(uri);
        const maxWidth = purpose === 'avatar' ? 1024 : 2048;
        if (asset.width > maxWidth) context.resize({ width: maxWidth });
        const rendered = await context.renderAsync();
        const image = await rendered.saveAsync({ compress: 0.85, format: SaveFormat.JPEG });
        uri = image.uri;
        width = image.width;
        height = image.height;
        mime = 'image/jpeg';
      }
      const bytes =
        Platform.OS === 'web' ? (await (await fetch(uri)).blob()).size : await fileSize(uri);
      const duration = asset.duration ? Math.round(asset.duration) : null;
      validateMedia(mime, bytes, duration);
      return { id: Crypto.randomUUID(), uri, mime, bytes, duration, width, height };
    }),
  );
}
export async function fileSize(uri: string): Promise<number> {
  const info = await FileSystem.getInfoAsync(uri);
  if (!info.exists || info.isDirectory)
    throw new Error('The selected file is unavailable. Choose it again.');
  return info.size;
}
export async function persistAttachment(media: PickedMedia, user: string): Promise<PickedMedia> {
  if (Platform.OS === 'web') return media;
  const dir = `${FileSystem.documentDirectory}outbox/${user}/`;
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  const uri = `${dir}${media.id}`;
  if (!(await FileSystem.getInfoAsync(uri)).exists)
    await FileSystem.copyAsync({ from: media.uri, to: uri });
  return { ...media, uri };
}
export async function removeAttachment(media?: PickedMedia) {
  if (
    media &&
    Platform.OS !== 'web' &&
    media.uri.startsWith(`${FileSystem.documentDirectory}outbox/`)
  )
    await FileSystem.deleteAsync(media.uri, { idempotent: true });
}
export async function uploadMedia(
  item: PickedMedia,
  scope: Media['scope'],
  conversation?: string,
  onProgress?: (percent: number) => void,
) {
  validateMedia(item.mime, item.bytes, item.duration);
  const slot = await rpc<Media>('reserve_media', {
    p_id: item.id,
    p_scope: scope,
    p_mime: item.mime,
    p_bytes: item.bytes,
    p_duration: item.duration,
    p_conversation: conversation ?? null,
  });
  if (slot.verified) {
    onProgress?.(100);
    return slot.id;
  }
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) throw new Error('Please sign in again.');
  const url = `${backendUrl}/storage/v1/object/media/${slot.path}`;
  const headers = {
    Authorization: `Bearer ${session.access_token}`,
    apikey: backendKey,
    'Content-Type': item.mime,
  };
  if (Platform.OS === 'web') {
    const blob = await (await fetch(item.uri)).blob();
    const response = await fetch(url, { method: 'POST', headers, body: blob });
    if (!response.ok && response.status !== 409 && response.status !== 400)
      throw new Error('Upload failed. Please retry.');
  } else {
    const task = FileSystem.createUploadTask(
      url,
      item.uri,
      { httpMethod: 'POST', uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT, headers },
      (event) => {
        onProgress?.(
          Math.round((event.totalBytesSent / Math.max(event.totalBytesExpectedToSend, 1)) * 95),
        );
      },
    );
    const result = await task.uploadAsync();
    // Duplicate object responses are safe: finalization verifies the previously uploaded bytes.
    if (!result || (result.status >= 300 && result.status !== 409 && result.status !== 400))
      throw new Error('Upload failed. Please retry.');
  }
  await invokeBackend('media', { action: 'finalize', id: slot.id });
  onProgress?.(100);
  return slot.id;
}
export async function signedMedia(id: string): Promise<string> {
  const data = await invokeBackend<{ url: string }>('media', { action: 'sign', id });
  if (!data?.url) throw new Error('This media is no longer available.');
  return data.url;
}
