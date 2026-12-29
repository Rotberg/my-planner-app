import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useTimeFormat } from '../../utils/tasks';
import { useTheme } from '../../utils/theme';
import { loadApiKey } from '../../utils/voice/apiKey';
import {
  buildInstructions,
  buildRequest,
  FUNCTION_TOOLS,
  planCalls,
  runSteps,
  Step,
  StepResult,
  takeSnapshot,
  Undo,
} from '../../utils/voice/commands';
import { askOpenAI, ChatMessage, OpenAIError } from '../../utils/voice/openai';
import { listen, Listening } from '../../utils/voice/speech';
import { IconSymbol } from '../ui/icon-symbol';
import ApiKeyForm from './ApiKeyForm';

type Phase =
  | { name: 'key'; error: string | null }
  | { name: 'ready'; error: string | null }
  | { name: 'listening' }
  | { name: 'thinking' }
  | { name: 'confirm'; steps: Step[]; message: string }
  | { name: 'done'; results: StepResult[]; undo: Undo | null; message: string }
  | { name: 'undone' };

const RESULT_MARK = { done: '✓', unchanged: '–', failed: '✗' } as const;
const RESULT_NOTE = { done: '', unchanged: ' (nothing to change)', failed: ' (couldn’t be saved)' } as const;

/**
 * Floating microphone button and the sheet it opens. Listens for a command, has
 * OpenAI turn it into actions, and runs them. Anything that deletes is
 * confirmed first, and everything can be undone.
 */
export default function VoiceButton() {
  const theme = useTheme();
  const { is24Hour } = useTimeFormat();
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>({ name: 'ready', error: null });
  const [text, setText] = useState('');
  const [apiKey, setApiKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const listening = useRef<Listening | null>(null);
  const request = useRef<AbortController | null>(null);
  // Goes up whenever what's in progress is abandoned, so late answers are ignored.
  const turn = useRef(0);
  // The last question and answer, so a reply to "Which one?" makes sense.
  const conversation = useRef<ChatMessage[]>([]);

  function abandon() {
    turn.current += 1;
    listening.current?.cancel();
    listening.current = null;
    request.current?.abort();
    request.current = null;
  }

  useEffect(() => {
    return () => {
      listening.current?.cancel();
      request.current?.abort();
    };
  }, []);

  async function openSheet() {
    abandon();
    conversation.current = [];
    const current = turn.current;
    setText('');
    setPhase({ name: 'ready', error: null });
    setOpen(true);
    let key: string | null = null;
    try {
      key = await loadApiKey();
    } catch (e) {
      console.error('Could not read the API key:', e);
    }
    if (turn.current !== current) return;
    setApiKey(key);
    if (key) startListening(key);
    else setPhase({ name: 'key', error: null });
  }

  function close() {
    abandon();
    setOpen(false);
  }

  async function startListening(key: string) {
    abandon();
    const current = turn.current;
    setText('');
    setPhase({ name: 'listening' });
    const session = listen((heard) => {
      if (turn.current === current) setText(heard);
    });
    listening.current = session;
    const result = await session.done;
    if (turn.current !== current) return;
    listening.current = null;
    if (result.status === 'heard') submit(result.text, key);
    else setPhase({ name: 'ready', error: result.status === 'error' ? result.message : null });
  }

  async function submit(command: string, key: string) {
    const said = command.trim();
    if (!said) return;
    abandon();
    const current = turn.current;
    const controller = new AbortController();
    request.current = controller;
    setText(said);
    setPhase({ name: 'thinking' });
    try {
      const snapshot = await takeSnapshot();
      const answer = await askOpenAI({
        apiKey: key,
        instructions: buildInstructions(),
        input: [...conversation.current, buildRequest(said, snapshot)],
        tools: FUNCTION_TOOLS,
        signal: controller.signal,
      });
      if (turn.current !== current) return;

      const { steps, problems } = planCalls(answer.calls, snapshot, is24Hour);
      const message = [...problems, answer.message].filter(Boolean).join('\n');
      conversation.current =
        steps.length === 0 && message
          ? [
              { role: 'user', content: said },
              { role: 'assistant', content: message },
            ]
          : [];
      if (steps.some((s) => s.destructive)) setPhase({ name: 'confirm', steps, message });
      else await run(steps, message || (steps.length === 0 ? 'I didn’t understand that. Try saying it another way.' : ''));
    } catch (e) {
      if (turn.current !== current) return;
      if (e instanceof OpenAIError && e.badKey) {
        setPhase({ name: 'key', error: e.message });
        return;
      }
      if (!(e instanceof OpenAIError)) console.error('Voice command failed:', e);
      setPhase({ name: 'ready', error: e instanceof OpenAIError ? e.message : 'Something went wrong. Please try again.' });
    }
  }

  async function run(steps: Step[], message: string) {
    // Ignore a second tap while saving, or everything would be done twice.
    if (busy) return;
    const current = turn.current;
    setBusy(true);
    try {
      const { results, undo } = await runSteps(steps);
      if (turn.current !== current) return;
      setText('');
      setPhase({ name: 'done', results, undo, message });
    } finally {
      setBusy(false);
    }
  }

  async function undoAll(undo: Undo) {
    if (busy) return;
    const current = turn.current;
    setBusy(true);
    try {
      await undo();
      if (turn.current === current) setPhase({ name: 'undone' });
    } catch (e) {
      console.error('Could not undo:', e);
      if (turn.current === current) {
        setPhase((p) => (p.name === 'done' ? { ...p, message: 'That couldn’t be undone. Please try again.' } : p));
      }
    } finally {
      setBusy(false);
    }
  }

  const canType = phase.name === 'ready' || phase.name === 'done' || phase.name === 'undone';
  const bodyClass = 'text-[15px] text-stone-700 dark:text-stone-200';

  return (
    <>
      <TouchableOpacity
        className="absolute bg-teal-600 rounded-full items-center justify-center"
        style={{ right: 16, bottom: 16, width: 56, height: 56, elevation: 4, boxShadow: '0 2px 6px rgba(0,0,0,0.25)' }}
        onPress={openSheet}
        accessibilityRole="button"
        accessibilityLabel="Voice command"
      >
        <IconSymbol name="mic.fill" size={26} color="#ffffff" />
      </TouchableOpacity>

      <Modal visible={open} animationType="slide" transparent onRequestClose={close}>
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
          <Pressable className="flex-1 justify-end" style={{ backgroundColor: theme.modalBackdrop }} onPress={close}>
            <Pressable className="bg-white dark:bg-stone-800 rounded-t-[20px]" style={{ maxHeight: '90%' }} onPress={() => {}}>
              <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 36 }} keyboardShouldPersistTaps="handled">
                <View className="flex-row items-center justify-between mb-4">
                  <Text className="text-xl font-bold text-stone-800 dark:text-stone-100">
                    {phase.name === 'key' ? 'Set Up Voice Commands' : 'Voice Command'}
                  </Text>
                  <TouchableOpacity onPress={close} hitSlop={10}>
                    <Text className="text-sm font-semibold text-stone-500 dark:text-stone-400">Close</Text>
                  </TouchableOpacity>
                </View>

                {phase.name === 'key' && (
                  <ApiKeyForm
                    error={phase.error}
                    hasKey={apiKey != null}
                    onSaved={(key) => {
                      setApiKey(key);
                      startListening(key);
                    }}
                    onRemoved={() => {
                      setApiKey(null);
                      setPhase({ name: 'key', error: null });
                    }}
                  />
                )}

                {phase.name === 'listening' && (
                  <>
                    <Text className="text-sm font-semibold text-teal-700 dark:text-teal-400 mb-2">Listening…</Text>
                    <Text className={`${bodyClass} mb-4`} style={{ minHeight: 44 }}>
                      {text || 'Try “Add milk and 400 grams of sweetcorn”, or “Dentist tomorrow at 3”.'}
                    </Text>
                    <PrimaryButton label="Done Talking" onPress={() => listening.current?.stop()} />
                    <SecondaryButton
                      label="Type Instead"
                      onPress={() => {
                        abandon();
                        setPhase({ name: 'ready', error: null });
                      }}
                    />
                  </>
                )}

                {phase.name === 'thinking' && (
                  <>
                    <Text className={`${bodyClass} mb-4`}>“{text}”</Text>
                    <View className="flex-row items-center justify-center py-3" style={{ gap: 10 }}>
                      <ActivityIndicator color={theme.tint} />
                      <Text className="text-sm text-stone-500 dark:text-stone-400">Working it out…</Text>
                    </View>
                    <SecondaryButton
                      label="Cancel"
                      onPress={() => {
                        abandon();
                        setPhase({ name: 'ready', error: null });
                      }}
                    />
                  </>
                )}

                {phase.name === 'confirm' && (
                  <>
                    <Text className="text-sm font-semibold text-stone-500 dark:text-stone-400 mb-2">Go ahead with this?</Text>
                    {phase.steps.map((step, i) => (
                      <Text
                        key={i}
                        className={`text-[15px] mb-1.5 ${
                          step.destructive ? 'text-rose-600 dark:text-rose-400' : 'text-stone-700 dark:text-stone-200'
                        }`}
                      >
                        • {step.label}
                      </Text>
                    ))}
                    {phase.message ? <Text className={`${bodyClass} mt-1.5`}>{phase.message}</Text> : null}
                    <View className="h-3" />
                    <PrimaryButton label="Go Ahead" disabled={busy} onPress={() => run(phase.steps, phase.message)} />
                    <SecondaryButton
                      label="Cancel"
                      onPress={() => {
                        if (!busy) setPhase({ name: 'ready', error: null });
                      }}
                    />
                  </>
                )}

                {phase.name === 'done' && (
                  <View className="mb-4" accessibilityLiveRegion="polite">
                    {phase.results.map((result, i) => (
                      <Text
                        key={i}
                        className={`text-[15px] mb-1.5 ${
                          result.status === 'failed' ? 'text-rose-600 dark:text-rose-400' : 'text-stone-700 dark:text-stone-200'
                        }`}
                      >
                        {RESULT_MARK[result.status]} {result.label}
                        {RESULT_NOTE[result.status]}
                      </Text>
                    ))}
                    {phase.message ? <Text className={bodyClass}>{phase.message}</Text> : null}
                    {phase.undo ? (
                      <TouchableOpacity
                        className="self-start mt-1 py-1.5"
                        hitSlop={8}
                        disabled={busy}
                        onPress={() => undoAll(phase.undo!)}
                      >
                        <Text className="text-sm font-semibold text-rose-600">Undo</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                )}

                {phase.name === 'undone' && <Text className={`${bodyClass} mb-4`}>Undone. Everything is back as it was.</Text>}

                {phase.name === 'ready' && phase.error ? (
                  <Text className="text-[15px] text-rose-600 dark:text-rose-400 mb-4" accessibilityLiveRegion="polite">
                    {phase.error}
                  </Text>
                ) : null}

                {canType && apiKey ? (
                  <>
                    <TextInput
                      className="border border-stone-200 dark:border-stone-700 rounded-lg px-3 py-2.5 text-[15px] text-stone-800 dark:text-stone-100 mb-3"
                      style={{ minHeight: 64, textAlignVertical: 'top' }}
                      placeholder="Type a command, or tap Speak"
                      placeholderTextColor={theme.placeholder}
                      value={text}
                      onChangeText={setText}
                      multiline
                      maxLength={1000}
                      accessibilityLabel="Command"
                    />
                    {text.trim() ? (
                      <PrimaryButton label="Send" disabled={busy} onPress={() => submit(text, apiKey)} />
                    ) : (
                      <PrimaryButton label="Speak" disabled={busy} onPress={() => startListening(apiKey)} />
                    )}
                    <SecondaryButton label="API Key" onPress={() => setPhase({ name: 'key', error: null })} />
                  </>
                ) : null}
              </ScrollView>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

function PrimaryButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <TouchableOpacity
      className="bg-teal-600 rounded-lg py-3 items-center"
      style={disabled ? { opacity: 0.6 } : null}
      disabled={disabled}
      onPress={onPress}
      accessibilityRole="button"
    >
      <Text className="text-white text-[15px] font-bold">{label}</Text>
    </TouchableOpacity>
  );
}

function SecondaryButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <TouchableOpacity className="mt-2 py-2.5 items-center" onPress={onPress} accessibilityRole="button">
      <Text className="text-stone-500 dark:text-stone-400 text-sm font-semibold">{label}</Text>
    </TouchableOpacity>
  );
}
