import { parseIngredients } from './ingredients';
import { MAX_NAME_LENGTH, MAX_SERVES } from './recipeLimits';
import type { RecipeInput } from './recipes';

/**
 * Reads recipes from a text file. Recipes are separated by a line of "=":
 *
 *   NAME
 *   Tomato soup
 *   SERVES: 4
 *   MINUTES: 30
 *   INGREDIENTS
 *   2 tins chopped tomatoes
 *   METHOD
 *   Heat everything together.
 *
 * MINUTES and METHOD can be left out. A value can follow its label on the same
 * line or go on the next one. Pure functions only.
 */

export type RecipeFile = {
  recipes: RecipeInput[];
  /** One message per recipe that couldn't be read, for showing to the user. */
  problems: string[];
};

type Field = 'name' | 'serves' | 'minutes' | 'ingredients' | 'method';

const SEPARATOR = /^\s*={3,}\s*$/;
const VALUE_LABEL = /^(name|serves|minutes)\s*(?::\s*(.*))?$/i;
// Nothing may follow these, so a step like "Method: fry" stays a step.
const BLOCK_LABEL = /^(ingredients|method)\s*:?$/i;

/** Matches recipe names regardless of case and spacing. */
export const recipeKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();

function readFields(lines: string[]): Record<Field, string> {
  const found: Partial<Record<Field, string[]>> = {};
  let current: Field | null = null;
  for (const raw of lines) {
    const line = raw.trim();
    const block = BLOCK_LABEL.exec(line);
    // Once the ingredients start, "Serves 4" and the like are just text.
    const value = found.ingredients ? null : VALUE_LABEL.exec(line);
    const label = (block ?? value)?.[1].toLowerCase() as Field | undefined;
    if (label && !found[label]) {
      current = label;
      found[label] = value?.[2] ? [value[2]] : [];
    } else if (current && line) {
      found[current]!.push(line);
    }
  }
  const text = (field: Field) => (found[field] ?? []).join('\n').trim();
  return {
    name: text('name'),
    serves: text('serves'),
    minutes: text('minutes'),
    ingredients: text('ingredients'),
    method: text('method'),
  };
}

export function parseRecipeFile(text: string): RecipeFile {
  const chunks: string[][] = [[]];
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    if (SEPARATOR.test(line)) chunks.push([]);
    else chunks[chunks.length - 1].push(line);
  }

  const recipes: RecipeInput[] = [];
  const problems: string[] = [];
  chunks
    .filter((lines) => lines.some((l) => l.trim() !== ''))
    .forEach((lines, index) => {
      const fields = readFields(lines);
      const serves = Number(fields.serves);
      const minutes = fields.minutes === '' ? null : Number(fields.minutes);
      // The same limits as the recipe form.
      const problem = !fields.name
        ? 'no name'
        : fields.name.length > MAX_NAME_LENGTH
          ? `name is longer than ${MAX_NAME_LENGTH} characters`
          : !Number.isInteger(serves) || serves < 1 || serves > MAX_SERVES
            ? `servings must be from 1 to ${MAX_SERVES}`
            : minutes != null && (!Number.isInteger(minutes) || minutes < 1)
              ? 'minutes must be a whole number'
              : parseIngredients(fields.ingredients).every((i) => i.heading)
                ? 'no ingredients'
                : null;
      if (problem) {
        problems.push(`${fields.name.slice(0, 40) || `Recipe ${index + 1}`}: ${problem}`);
      } else {
        recipes.push({ name: fields.name, serves, minutes, ingredients: fields.ingredients, method: fields.method });
      }
    });
  return { recipes, problems };
}
