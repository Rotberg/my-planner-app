import React, { useState } from 'react';
import { Linking, Platform, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../utils/theme';
import { removeApiKey, saveApiKey } from '../../utils/voice/apiKey';

type Props = {
  /** Shown above the form, e.g. when OpenAI rejected the last key. */
  error: string | null;
  hasKey: boolean;
  onSaved: (key: string) => void;
  onRemoved: () => void;
};

/** Asks for the user's own OpenAI API key. */
export default function ApiKeyForm({ error, hasKey, onSaved, onRemoved }: Props) {
  const theme = useTheme();
  const [value, setValue] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  async function save() {
    const key = value.trim();
    // Anything else can't be sent in a request, so it can't be a key.
    if (!/^[\x21-\x7e]{20,}$/.test(key)) {
      setProblem('That doesn’t look like an API key. Copy the whole key and paste it here.');
      return;
    }
    try {
      await saveApiKey(key);
    } catch (e) {
      console.error('Could not save the API key:', e);
      setProblem('The key could not be saved on this phone. Please try again.');
      return;
    }
    onSaved(key);
  }

  async function remove() {
    try {
      await removeApiKey();
    } catch (e) {
      console.error('Could not remove the API key:', e);
      setProblem('The key could not be removed. Please try again.');
      return;
    }
    onRemoved();
  }

  const message = problem ?? error;

  return (
    <View>
      <Text className="text-sm text-stone-600 dark:text-stone-300 mb-2">
        Voice commands use OpenAI, billed to your own OpenAI account. A ChatGPT subscription doesn’t include this.
      </Text>
      <Text className="text-sm text-stone-600 dark:text-stone-300 mb-3">
        Each command sends OpenAI what you said, with your task names and dates and your shopping list. Notes, money and
        health data are never sent.
      </Text>
      {message ? (
        <Text className="text-sm text-rose-600 dark:text-rose-400 mb-3" accessibilityLiveRegion="polite">
          {message}
        </Text>
      ) : null}
      <TextInput
        className="border border-stone-200 dark:border-stone-700 rounded-lg px-3 py-2.5 text-[15px] text-stone-800 dark:text-stone-100 mb-1.5"
        placeholder="Paste your OpenAI API key"
        placeholderTextColor={theme.placeholder}
        value={value}
        onChangeText={(text) => {
          setValue(text);
          setProblem(null);
        }}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
        returnKeyType="done"
        onSubmitEditing={save}
        accessibilityLabel="OpenAI API key"
      />
      <Text className="text-[11px] text-stone-500 dark:text-stone-400 mb-3">
        {Platform.OS === 'web'
          ? 'In a browser, the key is forgotten when you reload the page.'
          : 'Kept in this phone’s secure storage and only sent to OpenAI.'}
      </Text>
      <TouchableOpacity className="bg-teal-600 rounded-lg py-3 items-center" onPress={save}>
        <Text className="text-white text-[15px] font-bold">Save Key</Text>
      </TouchableOpacity>
      <TouchableOpacity
        className="mt-2 py-2.5 items-center"
        onPress={() => Linking.openURL('https://platform.openai.com/api-keys')}
      >
        <Text className="text-teal-700 dark:text-teal-400 text-sm font-semibold">Get a key from OpenAI</Text>
      </TouchableOpacity>
      {hasKey ? (
        <TouchableOpacity className="py-2.5 items-center" onPress={remove}>
          <Text className="text-rose-600 text-sm font-semibold">Remove Saved Key</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}
