import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * The user's own OpenAI key, kept in the phone's secure storage (Keychain or
 * Keystore). Never build a key into the app: anyone with the app could read it.
 */

const KEY = 'openai_api_key';

// Browsers have no secure storage, so on web the key only lasts until reload.
let webKey: string | null = null;

export async function loadApiKey(): Promise<string | null> {
  if (Platform.OS === 'web') return webKey;
  return SecureStore.getItemAsync(KEY);
}

export async function saveApiKey(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    webKey = key;
    return;
  }
  await SecureStore.setItemAsync(KEY, key, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function removeApiKey(): Promise<void> {
  webKey = null;
  if (Platform.OS !== 'web') await SecureStore.deleteItemAsync(KEY);
}
