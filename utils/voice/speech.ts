import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

/** Turns speech into text with the phone's own speech recognition. */

type SpeechModule = (typeof import('expo-speech-recognition'))['ExpoSpeechRecognitionModule'];

// Loaded lazily: importing the library throws in builds without its native
// code, such as Expo Go. Commands can still be typed there.
let cached: SpeechModule | null | undefined;
function getModule(): SpeechModule | null {
  if (cached !== undefined) return cached;
  cached = null;
  try {
    if (Platform.OS === 'web' || requireOptionalNativeModule('ExpoSpeechRecognition')) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      cached = (require('expo-speech-recognition') as typeof import('expo-speech-recognition')).ExpoSpeechRecognitionModule;
    }
  } catch (e) {
    console.warn('Speech recognition is not available:', e);
  }
  return cached;
}

export type ListenResult =
  | { status: 'heard'; text: string }
  | { status: 'cancelled' }
  | { status: 'error'; message: string };

export type Listening = {
  /** Stops listening and uses what was heard so far. */
  stop: () => void;
  /** Stops listening and throws away what was heard. */
  cancel: () => void;
  done: Promise<ListenResult>;
};

const ERRORS: Record<string, string> = {
  'not-allowed': 'Voice commands need the microphone. Allow it in your phone’s settings, or type your command.',
  'service-not-allowed': 'Speech recognition is turned off on this phone. You can type your command instead.',
  'language-not-supported': 'Speech recognition doesn’t support your phone’s language. You can type your command instead.',
  network: 'Speech recognition needs an internet connection. Check it and try again.',
  'no-speech': 'I didn’t hear anything. Try again.',
  'speech-timeout': 'I didn’t hear anything. Try again.',
  busy: 'The microphone is busy. Try again in a moment.',
};
const UNAVAILABLE = 'Speech recognition isn’t available here. You can type your command instead.';

/** The phone's language, such as "en-GB". */
function deviceLanguage(): string {
  try {
    // Drop extensions such as "-u-hc-h23", which recognisers don't accept.
    return Intl.DateTimeFormat().resolvedOptions().locale.replace(/-u-.*$/, '') || 'en-GB';
  } catch {
    return 'en-GB';
  }
}

/** Listens until the speaker pauses. `onText` gets the words as they're heard. */
export function listen(onText: (text: string) => void): Listening {
  const speech = getModule();
  let started = false;
  let cancelled = false;

  async function run(): Promise<ListenResult> {
    if (!speech || !speech.isRecognitionAvailable()) return { status: 'error', message: UNAVAILABLE };
    const permission = await speech.requestPermissionsAsync();
    // The sheet may have been closed while the permission prompt was showing.
    if (cancelled) return { status: 'cancelled' };
    if (!permission.granted) return { status: 'error', message: ERRORS['not-allowed'] };

    return new Promise<ListenResult>((resolve) => {
      let text = '';
      let error: string | null = null;
      const subscriptions = [
        speech.addListener('result', (event) => {
          // The last result can be empty; keep the words already heard.
          const heard = event.results[0]?.transcript?.trim();
          if (!heard || cancelled) return;
          text = heard;
          onText(heard);
        }),
        speech.addListener('error', (event) => {
          error = event.error;
        }),
        // Always the last event, including after an error.
        speech.addListener('end', () => {
          subscriptions.forEach((s) => s.remove());
          if (cancelled) resolve({ status: 'cancelled' });
          else if (text) resolve({ status: 'heard', text });
          else resolve({ status: 'error', message: ERRORS[error ?? 'no-speech'] ?? 'That didn’t work. Try again.' });
        }),
      ];
      try {
        started = true;
        speech.start({ lang: deviceLanguage(), interimResults: true, maxAlternatives: 1, continuous: false });
      } catch (e) {
        console.warn('Could not start speech recognition:', e);
        subscriptions.forEach((s) => s.remove());
        resolve({ status: 'error', message: UNAVAILABLE });
      }
    });
  }

  return {
    stop: () => {
      if (started) speech?.stop();
    },
    cancel: () => {
      cancelled = true;
      if (started) speech?.abort();
    },
    done: run().catch((e): ListenResult => {
      console.warn('Speech recognition failed:', e);
      return { status: 'error', message: UNAVAILABLE };
    }),
  };
}
