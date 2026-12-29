import React, { useEffect, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { parseIngredients } from '../../utils/ingredients';
import { MAX_NAME_LENGTH, MAX_SERVES } from '../../utils/recipeLimits';
import { Recipe, RecipeInput } from '../../utils/recipes';
import { useTheme } from '../../utils/theme';

type Props = {
  visible: boolean;
  /** Recipe being edited, or null to add a new one. */
  recipe: Recipe | null;
  onSubmit: (input: RecipeInput) => Promise<void>;
  onDelete: () => void;
  onClose: () => void;
};

type Fields = { name: string; serves: string; minutes: string; ingredients: string; method: string };

const toFields = (recipe: Recipe | null): Fields => ({
  name: recipe?.name ?? '',
  serves: String(recipe?.serves ?? 4),
  minutes: recipe?.minutes ? String(recipe.minutes) : '',
  ingredients: recipe?.ingredients ?? '',
  method: recipe?.method ?? '',
});

/** Add/edit sheet for a recipe. */
export default function RecipeForm({ visible, recipe, onSubmit, onDelete, onClose }: Props) {
  const theme = useTheme();
  const [fields, setFields] = useState<Fields>(toFields(null));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible) setFields(toFields(recipe));
  }, [visible, recipe]);

  const set = (key: keyof Fields) => (value: string) => setFields((f) => ({ ...f, [key]: value }));
  const count = parseIngredients(fields.ingredients).filter((i) => !i.heading).length;

  async function submit() {
    const name = fields.name.trim();
    const serves = Number(fields.serves.trim());
    const minutes = fields.minutes.trim() === '' ? null : Number(fields.minutes.trim());
    if (!name) {
      Alert.alert('Missing name', 'What is this recipe called?');
      return;
    }
    if (!Number.isInteger(serves) || serves < 1 || serves > MAX_SERVES) {
      Alert.alert('Check servings', `Enter how many people it serves, from 1 to ${MAX_SERVES}.`);
      return;
    }
    if (minutes != null && (!Number.isInteger(minutes) || minutes < 1)) {
      Alert.alert('Check the time', 'Enter whole minutes, like 45, or leave it empty.');
      return;
    }
    if (count === 0) {
      Alert.alert('No ingredients', 'Add at least one ingredient.');
      return;
    }
    // Ignore a second tap while saving, or the recipe would be added twice.
    if (saving) return;
    setSaving(true);
    try {
      await onSubmit({ name, serves, minutes, ingredients: fields.ingredients.trim(), method: fields.method.trim() });
    } finally {
      setSaving(false);
    }
  }

  /** A recipe is a lot to retype, so a stray tap outside the sheet asks first. */
  function close() {
    if (JSON.stringify(fields) === JSON.stringify(toFields(recipe))) {
      onClose();
      return;
    }
    Alert.alert('Discard changes?', 'What you’ve typed won’t be saved.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: onClose },
    ]);
  }

  function confirmDelete() {
    Alert.alert('Delete recipe', `Permanently delete “${recipe?.name}”?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: onDelete },
    ]);
  }

  const inputClass =
    'border border-stone-200 dark:border-stone-700 rounded-lg px-3 py-2.5 text-[15px] text-stone-800 dark:text-stone-100';
  const labelClass = 'text-xs font-semibold text-stone-500 dark:text-stone-400 mb-1.5';

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={close}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <Pressable className="flex-1 justify-end" style={{ backgroundColor: theme.modalBackdrop }} onPress={close}>
          <Pressable className="bg-white dark:bg-stone-800 rounded-t-[20px]" style={{ maxHeight: '90%' }} onPress={() => {}}>
            <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 36 }} keyboardShouldPersistTaps="handled">
              <View className="flex-row items-center justify-between mb-4">
                <Text className="text-xl font-bold text-stone-800 dark:text-stone-100">
                  {recipe ? 'Edit Recipe' : 'New Recipe'}
                </Text>
                <TouchableOpacity onPress={close} hitSlop={10}>
                  <Text className="text-sm font-semibold text-stone-500 dark:text-stone-400">Cancel</Text>
                </TouchableOpacity>
              </View>

              <TextInput
                className={`${inputClass} mb-3`}
                placeholder="e.g. Spaghetti Bolognese"
                placeholderTextColor={theme.placeholder}
                value={fields.name}
                onChangeText={set('name')}
                maxLength={MAX_NAME_LENGTH}
                autoFocus={!recipe}
              />

              <View className="flex-row mb-3" style={{ gap: 12 }}>
                <View className="flex-1">
                  <Text className={labelClass}>Serves</Text>
                  <TextInput
                    className={inputClass}
                    value={fields.serves}
                    onChangeText={set('serves')}
                    keyboardType="number-pad"
                    accessibilityLabel="Serves"
                  />
                </View>
                <View className="flex-1">
                  <Text className={labelClass}>Minutes (optional)</Text>
                  <TextInput
                    className={inputClass}
                    placeholder="e.g. 45"
                    placeholderTextColor={theme.placeholder}
                    value={fields.minutes}
                    onChangeText={set('minutes')}
                    keyboardType="number-pad"
                    accessibilityLabel="Minutes"
                  />
                </View>
              </View>

              <Text className={labelClass}>Ingredients{count > 0 ? ` (${count})` : ''}</Text>
              <TextInput
                className={inputClass}
                style={{ minHeight: 130, textAlignVertical: 'top' }}
                placeholder={'500g beef mince\n2 onions, chopped\n2 tbsp olive oil\nSalt'}
                placeholderTextColor={theme.placeholder}
                value={fields.ingredients}
                onChangeText={set('ingredients')}
                multiline
                scrollEnabled={false}
                accessibilityLabel="Ingredients"
              />
              <Text className="text-[11px] text-stone-400 dark:text-stone-500 mt-1 mb-3">
                One per line, amount first. You can paste a whole list. End a line with “:” to make it a heading.
              </Text>

              <Text className={labelClass}>Method (optional)</Text>
              <TextInput
                className={`${inputClass} mb-4`}
                style={{ minHeight: 110, textAlignVertical: 'top' }}
                placeholder="One step per line"
                placeholderTextColor={theme.placeholder}
                value={fields.method}
                onChangeText={set('method')}
                multiline
                scrollEnabled={false}
                accessibilityLabel="Method"
              />

              <TouchableOpacity
                className="bg-teal-600 rounded-lg py-3 items-center"
                style={saving ? { opacity: 0.6 } : null}
                disabled={saving}
                onPress={submit}
              >
                <Text className="text-white text-[15px] font-bold">{recipe ? 'Save Changes' : 'Add Recipe'}</Text>
              </TouchableOpacity>
              {recipe ? (
                <TouchableOpacity className="mt-3 py-2.5 items-center" onPress={confirmDelete}>
                  <Text className="text-rose-600 text-sm font-semibold">Delete Recipe</Text>
                </TouchableOpacity>
              ) : null}
            </ScrollView>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}
