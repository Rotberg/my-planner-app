import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import { deleteRows, insertRows, Row, selectRows, updateRows } from './localDb';

export type RecipeInput = {
  name: string;
  /** How many people the amounts are for. */
  serves: number;
  minutes: number | null;
  /** One per line, as typed. Read with parseIngredients. */
  ingredients: string;
  /** One step per line, as typed. Read with parseSteps. */
  method: string;
};

export type Recipe = Row & RecipeInput;

export const MAX_SERVES = 50;

/** 90 → "1 hr 30 min". */
export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours > 0 ? `${hours} hr` : null, rest > 0 ? `${rest} min` : null].filter(Boolean).join(' ');
}

export function useRecipes() {
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [loaded, setLoaded] = useState(false);
  /** The last load failed; the screen shows an error instead of looking empty. */
  const [loadError, setLoadError] = useState(false);

  const reload = useCallback(async () => {
    try {
      setRecipes(await selectRows<Recipe>('recipes', { orderBy: 'name' }));
      setLoadError(false);
    } catch (e) {
      console.error('Failed to load recipes:', e);
      setLoadError(true);
    } finally {
      setLoaded(true);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload])
  );

  /** Runs a write and reloads. Resolves to false (after alerting) if it failed. */
  const run = useCallback(
    async (task: () => Promise<unknown>): Promise<boolean> => {
      try {
        await task();
        return true;
      } catch (e) {
        console.error('Recipe save failed:', e);
        Alert.alert('Could not save', 'Your change was not saved. Your device storage may be full.');
        return false;
      } finally {
        await reload();
      }
    },
    [reload]
  );

  const addRecipe = useCallback((input: RecipeInput) => run(() => insertRows<Recipe>('recipes', [input])), [run]);
  const updateRecipe = useCallback(
    (id: string, input: RecipeInput) => run(() => updateRows('recipes', (r) => r.id === id, () => input)),
    [run]
  );
  const deleteRecipe = useCallback((id: string) => run(() => deleteRows('recipes', (r) => r.id === id)), [run]);

  return { recipes, loaded, loadError, reload, addRecipe, updateRecipe, deleteRecipe };
}
