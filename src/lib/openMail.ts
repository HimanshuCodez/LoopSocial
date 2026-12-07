import { Platform } from 'react-native';
import * as Linking from 'expo-linking';
import { startActivityAsync } from 'expo-intent-launcher';

export async function openGmail() {
  try {
    if (Platform.OS === 'android') {
      await startActivityAsync('android.intent.action.MAIN', {
        category: 'android.intent.category.APP_EMAIL',
        packageName: 'com.google.android.gm',
      });
      return;
    }
    if (Platform.OS === 'ios') {
      await Linking.openURL('googlegmail://');
      return;
    }
  } catch {
    /* Gmail is optional; its web inbox is available without the app. */
  }
  await Linking.openURL('https://mail.google.com/mail/u/0/#inbox');
}
