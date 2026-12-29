import * as DocumentPicker from 'expo-document-picker';
import React, { useState } from 'react';
import { Alert, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Need, parseIngredients } from '../../utils/ingredients';
import { parseRecipeFile } from '../../utils/recipeImport';
import { formatMinutes, Recipe, RecipeInput, useRecipes } from '../../utils/recipes';
import { useTheme } from '../../utils/theme';
import RecipeDetail from './RecipeDetail';
import RecipeForm from './RecipeForm';

type Props = {
  onAddToList: (needs: Need[]) => void;
};

function summary(recipe: Recipe) {
  const count = parseIngredients(recipe.ingredients).filter((i) => !i.heading).length;
  return [
    `Serves ${recipe.serves}`,
    recipe.minutes ? formatMinutes(recipe.minutes) : null,
    `${count} ingredient${count !== 1 ? 's' : ''}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** The Recipes section of the Shopping tab: a searchable list, or one open recipe. */
export default function RecipesView({ onAddToList }: Props) {
  const theme = useTheme();
  const { recipes, loaded, loadError, reload, addRecipe, importRecipes, updateRecipe, deleteRecipe } = useRecipes();
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Recipe | null>(null);

  const open = recipes.find((r) => r.id === openId) ?? null;
  const q = query.trim().toLowerCase();
  const shown = q
    ? recipes.filter((r) => r.name.toLowerCase().includes(q) || r.ingredients.toLowerCase().includes(q))
    : recipes;

  function openForm(recipe: Recipe | null) {
    setEditing(recipe);
    setFormOpen(true);
  }

  async function submit(input: RecipeInput) {
    // Keep the form open if the save failed (the hook has already alerted).
    const ok = editing ? await updateRecipe(editing.id, input) : await addRecipe(input);
    if (ok) setFormOpen(false);
  }

  async function importFromFile() {
    let text: string;
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['text/plain', '*/*'],
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;
      text = await (await fetch(result.assets[0].uri)).text();
    } catch (e) {
      console.error('Failed to read recipe file:', e);
      Alert.alert('Import failed', 'Could not read the file. Make sure it is a .txt file.');
      return;
    }

    const { recipes: found, problems } = parseRecipeFile(text);
    // The hook has already alerted if saving failed.
    const added = found.length > 0 ? await importRecipes(found) : 0;
    if (added == null) return;
    const skipped = found.length - added;
    Alert.alert(
      added > 0 || skipped > 0 ? 'Import complete' : 'No recipes imported',
      [
        `Added ${added} recipe${added !== 1 ? 's' : ''}.`,
        skipped > 0 ? `Skipped ${skipped} you already have.` : null,
        problems.length > 0 ? `Couldn’t read ${problems.length}:\n${problems.slice(0, 5).join('\n')}` : null,
      ]
        .filter(Boolean)
        .join('\n')
    );
  }

  async function remove() {
    if (editing && (await deleteRecipe(editing.id))) {
      setFormOpen(false);
      setOpenId(null);
    }
  }

  return (
    <>
      {open ? (
        // Keyed on servings too, so editing them resets the stepper.
        <RecipeDetail
          key={`${open.id}|${open.serves}`}
          recipe={open}
          onBack={() => setOpenId(null)}
          onEdit={() => openForm(open)}
          onAddToList={onAddToList}
        />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 }}
          keyboardShouldPersistTaps="handled"
        >
          {loadError ? (
            <View className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950">
              <Text className="text-sm font-semibold text-rose-800 dark:text-rose-200 mb-3">
                Your recipes couldn’t be loaded. Nothing has been lost.
              </Text>
              <TouchableOpacity className="self-start bg-rose-600 rounded-lg px-4 py-2" onPress={reload}>
                <Text className="text-white text-sm font-bold">Try again</Text>
              </TouchableOpacity>
            </View>
          ) : loaded ? (
            <>
              <TouchableOpacity
                className="bg-teal-600 rounded-lg py-3 items-center mb-3"
                onPress={() => openForm(null)}
              >
                <Text className="text-white text-[15px] font-bold">+ New Recipe</Text>
              </TouchableOpacity>
              <TouchableOpacity
                className="border border-stone-200 dark:border-stone-700 rounded-lg py-2.5 items-center mb-3"
                onPress={importFromFile}
              >
                <Text className="text-sm font-semibold text-stone-500 dark:text-stone-400">Import .txt</Text>
              </TouchableOpacity>

              {recipes.length > 0 && (
                <TextInput
                  className="border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 rounded-lg px-3 py-2.5 mb-3 text-[15px] text-stone-800 dark:text-stone-100"
                  placeholder="Search by name or ingredient…"
                  placeholderTextColor={theme.placeholder}
                  value={query}
                  onChangeText={setQuery}
                />
              )}

              {shown.map((recipe) => (
                <TouchableOpacity
                  key={recipe.id}
                  className="flex-row items-center bg-white dark:bg-stone-800 rounded-xl p-4 mb-3 shadow-sm"
                  onPress={() => setOpenId(recipe.id)}
                >
                  <View className="flex-1">
                    <Text className="text-[15px] font-semibold text-stone-800 dark:text-stone-100">{recipe.name}</Text>
                    <Text className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">{summary(recipe)}</Text>
                  </View>
                  <Text className="text-stone-400 dark:text-stone-500 text-lg ml-2">›</Text>
                </TouchableOpacity>
              ))}

              {shown.length === 0 && (
                <Text className="text-center text-stone-400 dark:text-stone-500 mt-6 text-sm">
                  {recipes.length === 0
                    ? 'No recipes yet. Add one, then send its ingredients to your shopping list.'
                    : 'No recipes match your search.'}
                </Text>
              )}
            </>
          ) : null}
        </ScrollView>
      )}

      <RecipeForm
        visible={formOpen}
        recipe={editing}
        onSubmit={submit}
        onDelete={remove}
        onClose={() => setFormOpen(false)}
      />
    </>
  );
}
