import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { newId, quarantineKey } from './localDb';
import { revertRows } from './revert';

/**
 * The current shopping list, shared by the Shopping tab and voice commands.
 * Every change runs one at a time and starts from what's in storage, so changes
 * from different places can't overwrite each other.
 */

const STORAGE_KEY = 'shopping';

export const CATEGORIES = [
  'Fresh Food',
  'Frozen Food',
  'Bakery',
  'Drinks',
  'Household',
  'Other',
] as const;
export type Category = (typeof CATEGORIES)[number];
export const DEFAULT_CATEGORY: Category = 'Other';

export function normalizeCategory(value: string | null | undefined): Category {
  return (CATEGORIES as readonly string[]).includes(value ?? '')
    ? (value as Category)
    : DEFAULT_CATEGORY;
}

export type ShoppingItem = {
  id: string;
  name: string;
  quantity: string;
  checked: boolean;
  favorited: boolean;
  category: Category;
};

export function newShoppingItem(fields: Pick<ShoppingItem, 'name'> & Partial<ShoppingItem>): ShoppingItem {
  return { id: newId(), quantity: '', checked: false, favorited: false, category: DEFAULT_CATEGORY, ...fields };
}

let queue: Promise<unknown> = Promise.resolve();
const listeners = new Set<(items: ShoppingItem[]) => void>();

function enqueue<T>(op: () => Promise<T>): Promise<T> {
  const run = queue.catch(() => {}).then(op);
  queue = run;
  return run;
}

/** Read errors throw, so a failed read is never mistaken for an empty list. */
async function read(): Promise<ShoppingItem[]> {
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  if (raw == null) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.map((i: ShoppingItem) => ({ ...i, category: normalizeCategory(i.category) }));
    }
  } catch {
    // fall through
  }
  await quarantineKey(STORAGE_KEY, 'shopping list', raw);
  return [];
}

export function loadShoppingList(): Promise<ShoppingItem[]> {
  return enqueue(read);
}

export type ShoppingChange = { before: ShoppingItem[]; after: ShoppingItem[] };

/** Saves a change and updates the screen. Throws, changing nothing, if it can't be saved. */
export function changeShoppingList(fn: (current: ShoppingItem[]) => ShoppingItem[]): Promise<ShoppingChange> {
  return enqueue(async () => {
    const before = await read();
    const after = fn(before);
    if (after !== before) {
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(after));
      listeners.forEach((listener) => listener(after));
    }
    return { before, after };
  });
}

export function undoShoppingChange({ before, after }: ShoppingChange): Promise<ShoppingChange> {
  return changeShoppingList((current) => revertRows(current, before, after));
}

/** The list as it is on screen, kept up to date with changes made anywhere. */
export function useShoppingList(): ShoppingItem[] {
  const [items, setItems] = useState<ShoppingItem[]>([]);
  useEffect(() => {
    listeners.add(setItems);
    loadShoppingList()
      .then(setItems)
      .catch((e) => console.error('Failed to load the shopping list:', e));
    return () => {
      listeners.delete(setItems);
    };
  }, []);
  return items;
}
