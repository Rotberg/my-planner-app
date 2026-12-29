/**
 * Reads recipe ingredient lines ("500g beef mince", "½ tsp salt") so they can
 * be scaled to a number of servings and added to the shopping list. Pure
 * functions only; the user's original text is what gets stored.
 */

export type Ingredient = {
  /** The line as typed, without any bullet. */
  text: string;
  /** Null when the line has no amount, e.g. "Salt". */
  amount: number | null;
  /** Upper end of a range such as "2-3 carrots". */
  amountTo: number | null;
  /** Canonical unit ("g", "tbsp", "tin"), or null for plain counts. */
  unit: string | null;
  /** Everything after the amount and unit. */
  rest: string;
  /** A sub-heading such as "For the sauce:", not something to buy. */
  heading: boolean;
};

/** What goes on the shopping list for one ingredient. */
export type Need = { name: string; amount: number | null; unit: string | null };

// ─── Units ───────────────────────────────────────────────────────────────────

const UNIT_ALIASES: Record<string, string[]> = {
  g: ['g', 'gram', 'grams', 'gm', 'gms'],
  kg: ['kg', 'kgs', 'kilo', 'kilos', 'kilogram', 'kilograms'],
  ml: ['ml', 'mls', 'millilitre', 'millilitres', 'milliliter', 'milliliters'],
  l: ['l', 'litre', 'litres', 'liter', 'liters'],
  oz: ['oz', 'ounce', 'ounces'],
  lb: ['lb', 'lbs', 'pound', 'pounds'],
  tsp: ['tsp', 'tsps', 'teaspoon', 'teaspoons'],
  tbsp: ['tbsp', 'tbsps', 'tbs', 'tablespoon', 'tablespoons'],
  cup: ['cup', 'cups'],
  pint: ['pint', 'pints'],
  tin: ['tin', 'tins'],
  can: ['can', 'cans'],
  jar: ['jar', 'jars'],
  pack: ['pack', 'packs', 'packet', 'packets'],
  bag: ['bag', 'bags'],
  clove: ['clove', 'cloves'],
  slice: ['slice', 'slices'],
  bunch: ['bunch', 'bunches'],
  handful: ['handful', 'handfuls'],
  pinch: ['pinch', 'pinches'],
};
const UNITS = new Map(
  Object.entries(UNIT_ALIASES).flatMap(([unit, names]) => names.map((n) => [n, unit] as const))
);

/** Every unit the app knows, in its canonical form. */
export const UNIT_NAMES = Object.keys(UNIT_ALIASES);

/** Units that are abbreviations, so they never take a plural "s". */
const ABBREVIATED = new Set(['g', 'kg', 'ml', 'l', 'oz', 'lb', 'tsp', 'tbsp']);
/** Things you can only buy whole. Plain counts (no unit) are treated the same. */
const WHOLE_UNITS = new Set(['tin', 'can', 'jar', 'pack', 'bag', 'bunch']);
/** Units that convert into each other, so 500 g and 1 kg can be added up. */
const METRIC: Record<string, { base: string; big: string; factor: number }> = {
  g: { base: 'g', big: 'kg', factor: 1 },
  kg: { base: 'g', big: 'kg', factor: 1000 },
  ml: { base: 'ml', big: 'l', factor: 1 },
  l: { base: 'ml', big: 'l', factor: 1000 },
};

function unitLabel(unit: string, amount: number) {
  if (ABBREVIATED.has(unit) || !UNIT_ALIASES[unit] || amount <= 1) return unit;
  return unit === 'bunch' || unit === 'pinch' ? `${unit}es` : `${unit}s`;
}

// ─── Parsing ─────────────────────────────────────────────────────────────────

const FRACTIONS: Record<string, number> = {
  '¼': 1 / 4, '½': 1 / 2, '¾': 3 / 4, '⅓': 1 / 3, '⅔': 2 / 3,
  '⅛': 1 / 8, '⅜': 3 / 8, '⅝': 5 / 8, '⅞': 7 / 8, '⅕': 1 / 5,
};
const FRAC = `[${Object.keys(FRACTIONS).join('')}]`;
const NUM = `(?:\\d+\\s+\\d+/\\d+|\\d+/\\d+|\\d+\\s*${FRAC}|${FRAC}|\\d+(?:\\.\\d+)?)`;
const AMOUNT = new RegExp(`^(${NUM})(?:\\s*(?:-|–|—|\\bto\\b)\\s*(${NUM}))?`);
// The imperial half of "500g/1lb 2oz mince" or "250ml/9fl oz stock".
const DUAL_MEASURE = new RegExp(`^/\\s*${NUM}\\s*(?:fl\\s*oz|[a-z]+)(?:\\s+${NUM}\\s*oz)?(?=\\s)`, 'i');
// "400g tin tomatoes" is one tin, not 400 g of something called "tin tomatoes".
const SIZED_CONTAINER = /^\d+(?:\.\d+)?\s*(?:g|kg|ml|l)\s+(?:tins?|cans?|jars?|packs?|packets?|bags?|cartons?|bottles?)\b/i;

function toNumber(text: string): number {
  return text
    .replace(new RegExp(FRAC, 'g'), (f) => ` ${FRACTIONS[f]}`)
    .trim()
    .split(/\s+/)
    .reduce((sum, part) => {
      const [top, bottom] = part.split('/').map(Number);
      return sum + (bottom === undefined ? top : top / bottom);
    }, 0);
}

export function parseIngredient(line: string): Ingredient {
  const text = line.replace(/^\s*[-–•*·▢□☐]\s*/, '').replace(/⁄/g, '/').replace(/\s+/g, ' ').trim();
  const plain: Ingredient = { text, amount: null, amountTo: null, unit: null, rest: text, heading: false };
  if (text.endsWith(':')) return { ...plain, heading: true };
  if (SIZED_CONTAINER.test(text)) return { ...plain, amount: 1 };

  // "a pinch of salt" counts as 1; "1,000 g" as 1000.
  const article = /^an?\s+([a-z]+)\b/i.exec(text);
  const input = (
    article && UNITS.has(article[1].toLowerCase()) ? text.replace(/^an?\s+/i, '1 ') : text
  ).replace(/^(\d{1,3}),(\d{3})(?!\d)/, '$1$2');

  const match = AMOUNT.exec(input);
  if (!match) return plain;
  const amount = toNumber(match[1]);
  const amountTo = match[2] ? toNumber(match[2]) : null;
  if (!Number.isFinite(amount) || amount <= 0 || (amountTo != null && !Number.isFinite(amountTo))) return plain;

  let rest = input.slice(match[0].length);
  // "2 x 400g tins": the size stays in the name, and 2 is what scales.
  const times = /^\s*[x×]\s*(?=[\d\s])/i.exec(rest);
  if (times) return { ...plain, amount, amountTo, rest: rest.slice(times[0].length).trim() };

  const word = /^\s*([a-z]+)\.?(?=[\s/,(]|$)/i.exec(rest);
  let unit = word ? UNITS.get(word[1].toLowerCase()) ?? null : null;
  if (unit) {
    const after = rest.slice(word![0].length).replace(DUAL_MEASURE, '').trim();
    // "4 cloves" on its own means the spice, so the word is the name.
    if (after) rest = after;
    else unit = null;
  } else if (!/^\s/.test(rest)) {
    // "7up", "5% fat yoghurt", "2-inch piece": the number isn't an amount.
    return plain;
  }
  rest = rest.trim().replace(/^(?:of|an?)\s+/i, '');
  return rest ? { ...plain, amount, amountTo, unit, rest } : plain;
}

export function parseIngredients(text: string): Ingredient[] {
  return text.split(/\r?\n/).map(parseIngredient).filter((i) => i.text !== '');
}

/** Method text as steps, without any numbering the user typed or pasted. */
export function parseSteps(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/^(?:step\s*\d+\s*[:.)-]?|\d+[.)])\s+/i, ''))
    .filter((l) => l !== '' && !/^step\s*\d+[:.]?$/i.test(l));
}

// ─── Scaling ─────────────────────────────────────────────────────────────────

const round = (n: number, places = 2) => Number(n.toFixed(places));

function formatAmount(amount: number, unit: string | null): string {
  if (unit && METRIC[unit]) return String(amount >= 10 ? Math.round(amount) : round(amount));
  const whole = Math.floor(amount + 0.02);
  const part = amount - whole;
  if (part < 0.02) return String(Math.max(whole, round(amount)));
  const nice = Object.entries(FRACTIONS).find(([, value]) => Math.abs(value - part) < 0.02);
  return nice ? `${whole || ''}${nice[0]}` : String(round(amount, 1) || round(amount));
}

/** The ingredient line for `scale` times the recipe. Unscaled lines are shown as typed. */
export function scaledText(ingredient: Ingredient, scale: number): string {
  const { amount, amountTo, unit, rest, text } = ingredient;
  if (amount == null || scale === 1) return text;
  const low = formatAmount(amount * scale, unit);
  const high = amountTo == null ? '' : `–${formatAmount(amountTo * scale, unit)}`;
  // A size in the name needs the "×", or it reads "2 400g tins".
  const label = unit ? ` ${unitLabel(unit, (amountTo ?? amount) * scale)}` : /^\d/.test(rest) ? ' ×' : '';
  return `${low}${high}${label} ${rest}`;
}

// ─── Shopping list ───────────────────────────────────────────────────────────

const PREPARATION =
  /^(?:\w+ly\s+)?(?:\w+ed|beaten|cut|torn|at|to|for|plus|or|into|in|and|optional|skin|juice|zest|leaves|stalks?)\b/i;

/** The bit you'd write on a shopping list: "2 onions, finely chopped" → "Onions". */
export function shoppingName(rest: string): string {
  const parts = rest.replace(/\s*\([^)]*\)/g, '').split(/\s*,\s*/);
  // Cut at the first comma followed by preparation, not in "boneless, skinless chicken".
  const cut = parts.findIndex((p, i) => i > 0 && PREPARATION.test(p));
  const name = (cut > 0 ? parts.slice(0, cut) : parts)
    .join(', ')
    .replace(/\s+(?:to taste|to serve|to garnish|for serving|optional)$/i, '')
    .replace(/^an?\s+(?!little|few|couple)/i, '')
    .trim()
    .slice(0, 80)
    .trim();
  const result = name || rest.slice(0, 80).trim();
  return result.charAt(0).toUpperCase() + result.slice(1);
}

export function toNeed(ingredient: Ingredient, scale: number): Need {
  const amount = ingredient.amountTo ?? ingredient.amount;
  return {
    name: shoppingName(ingredient.rest),
    amount: amount == null ? null : amount * scale,
    unit: ingredient.unit,
  };
}

/** Matches names regardless of case and simple plurals ("Tomato" and "tomatoes"). */
export function nameKey(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/oes$/, 'o')
    .replace(/ies$/, 'y')
    .replace(/([^s])s$/, '$1');
}

/** Adds two amounts, or returns null if their units can't be combined. */
function combine(
  a: { amount: number; unit: string | null },
  b: { amount: number; unit: string | null }
): { amount: number; unit: string | null } | null {
  if (a.unit === b.unit) return { amount: a.amount + b.amount, unit: a.unit };
  const ma = a.unit ? METRIC[a.unit] : undefined;
  const mb = b.unit ? METRIC[b.unit] : undefined;
  if (!ma || !mb || ma.base !== mb.base) return null;
  return { amount: a.amount * ma.factor + b.amount * mb.factor, unit: ma.base };
}

function formatQuantity(amount: number, unit: string | null): string {
  // Half an onion still means buying one.
  if (!unit || WHOLE_UNITS.has(unit)) amount = Math.ceil(round(amount));
  const metric = unit ? METRIC[unit] : undefined;
  if (metric && metric.factor === 1 && amount >= 1000) {
    return `${round(amount / 1000)} ${metric.big}`;
  }
  const value = metric?.factor === 1 && amount >= 10 ? Math.round(amount) : Math.max(round(amount), 0.01);
  return unit ? `${value} ${unitLabel(unit, value)}` : String(value);
}

/** Shopping quantities: a number with an optional unit ("2", "1.5", "500 g"). */
export const QUANTITY_PATTERN = /^(\d+(?:\.\d+)?)\s*([a-z]*)$/i;

function parseQuantity(quantity: string) {
  const match = QUANTITY_PATTERN.exec(quantity.trim());
  if (!match) return null;
  const word = match[2].toLowerCase();
  return { amount: Number(match[1]), unit: word ? UNITS.get(word) ?? word : null };
}

/** A quantity while it's being edited: the amount as typed, and the chosen unit. */
export type QuantityDraft = { amount: string; unit: string | null };

export const EMPTY_QUANTITY: QuantityDraft = { amount: '', unit: null };

/** "400 g" → 400 and g. Anything that isn't a quantity is kept as the amount. */
export function splitQuantity(quantity: string): QuantityDraft {
  const parsed = parseQuantity(quantity);
  return parsed ? { amount: String(parsed.amount), unit: parsed.unit } : { amount: quantity, unit: null };
}

/**
 * The reverse of splitQuantity. A unit typed with the amount ("400g") wins over
 * the chosen one. A unit with no amount gives just the unit, which
 * QUANTITY_PATTERN rejects.
 */
export function joinQuantity({ amount, unit }: QuantityDraft): string {
  const typed = parseQuantity(amount);
  if (!typed) return amount.trim() || (unit ?? '');
  const finalUnit = typed.unit ?? unit;
  return finalUnit ? `${typed.amount} ${unitLabel(finalUnit, typed.amount)}` : String(typed.amount);
}

/**
 * One line of an imported .txt or .csv list, or null if it has no name. Reads
 * "Sweetcorn, 400g", "Sweetcorn, 400, g", "400g sweetcorn" and "Sweetcorn 400g".
 * Without a comma, a number only counts as a quantity when it has a known unit,
 * so names like "7 Up" are left alone.
 */
export function parseImportLine(line: string): { name: string; quantity: string } | null {
  const [name, quantity = '', unit = ''] = line.split(',').map((p) => p.trim());
  if (!name) return null;
  if (quantity) {
    const draft = splitQuantity(quantity);
    return { name, quantity: joinQuantity({ ...draft, unit: draft.unit ?? UNITS.get(unit.toLowerCase()) ?? null }) };
  }

  const trailing = /^(.*[^\s:–—-])[\s:–—-]+(\d+(?:\.\d+)?\s*([a-z]+))$/i.exec(name);
  if (trailing && UNITS.has(trailing[3].toLowerCase())) {
    return { name: trailing[1], quantity: joinQuantity({ amount: trailing[2], unit: null }) };
  }
  const leading = parseIngredient(name);
  if (leading.unit && leading.amount != null) {
    const need = toNeed(leading, 1);
    return { name: need.name, quantity: formatQuantity(need.amount!, need.unit) };
  }
  return { name, quantity: '' };
}

/**
 * Adds what a recipe needs to a shopping list. Anything already on the list
 * and not ticked off has its quantity topped up; if the units can't be added
 * together (2 onions and 100 g of onions) it goes on as its own row.
 */
export function addNeedsToList<T extends { name: string; quantity: string; checked: boolean }>(
  list: T[],
  needs: Need[],
  create: (name: string, quantity: string) => T
): { list: T[]; added: T[]; updated: number } {
  // Total up repeats within the recipe first, so rounding up happens once.
  const totals: Need[] = [];
  for (const need of needs) {
    const key = nameKey(need.name);
    const index = totals.findIndex((t) => {
      if (nameKey(t.name) !== key) return false;
      return t.amount == null || need.amount == null || combine(t as Amount, need as Amount) != null;
    });
    if (index < 0) {
      totals.push({ ...need });
    } else if (need.amount != null) {
      const total = totals[index];
      totals[index] =
        total.amount == null ? { ...need, name: total.name } : { name: total.name, ...combine(total as Amount, need as Amount)! };
    }
  }

  const next = [...list];
  const added: T[] = [];
  const touched = new Set<number>();
  for (const { name, amount, unit } of totals) {
    const key = nameKey(name);
    const matches = next
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => !item.checked && nameKey(item.name) === key);
    if (amount == null) {
      if (matches.length === 0) push(name, '');
      continue;
    }
    const target = matches
      .map(({ item, index }) => {
        if (item.quantity.trim() === '') return { index, sum: { amount, unit } };
        const current = parseQuantity(item.quantity);
        return { index, sum: current && combine(current, { amount, unit }) };
      })
      .find((m) => m.sum != null);
    if (target) {
      next[target.index] = { ...next[target.index], quantity: formatQuantity(target.sum!.amount, target.sum!.unit) };
      if (target.index < list.length) touched.add(target.index);
    } else {
      push(name, formatQuantity(amount, unit));
    }
  }
  return { list: next, added, updated: touched.size };

  function push(name: string, quantity: string) {
    const item = create(name, quantity);
    next.push(item);
    added.push(item);
  }
}

type Amount = { amount: number; unit: string | null };
