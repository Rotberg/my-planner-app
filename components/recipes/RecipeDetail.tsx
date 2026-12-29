import { useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, Pressable, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { Need, parseIngredients, parseSteps, scaledText, toNeed } from '../../utils/ingredients';
import { MAX_SERVES } from '../../utils/recipeLimits';
import { formatMinutes, Recipe } from '../../utils/recipes';

type Props = {
  recipe: Recipe;
  onBack: () => void;
  onEdit: () => void;
  onAddToList: (needs: Need[]) => void;
};

/** One recipe, with adjustable servings and ingredients that can go on the shopping list. */
export default function RecipeDetail({ recipe, onBack, onEdit, onAddToList }: Props) {
  const [serves, setServes] = useState(recipe.serves);
  // Lines the user already has, by position. Everything is needed to begin with.
  const [skipped, setSkipped] = useState<Set<number>>(new Set());
  const ingredients = useMemo(() => parseIngredients(recipe.ingredients), [recipe.ingredients]);
  const steps = useMemo(() => parseSteps(recipe.method), [recipe.method]);

  useEffect(() => {
    // Positions mean nothing once the ingredients have been edited.
    setSkipped(new Set());
  }, [recipe.ingredients]);

  // Only while this tab is showing, or it would catch back presses on other tabs.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        onBack();
        return true;
      });
      return () => sub.remove();
    }, [onBack])
  );

  const scale = serves / recipe.serves;
  const needed = ingredients.filter((ing, i) => !ing.heading && !skipped.has(i));

  function toggle(index: number) {
    setSkipped((prev) => {
      const next = new Set(prev);
      if (!next.delete(index)) next.add(index);
      return next;
    });
  }

  const cardClass = 'bg-white dark:bg-stone-800 rounded-xl p-4 mb-3 shadow-sm';
  const headingClass = 'text-[15px] font-bold text-stone-800 dark:text-stone-100';

  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 }}>
      <View className="flex-row items-center justify-between mb-3">
        <TouchableOpacity hitSlop={10} onPress={onBack}>
          <Text className="text-sm font-semibold text-teal-700 dark:text-teal-400">‹ All recipes</Text>
        </TouchableOpacity>
        <TouchableOpacity hitSlop={10} onPress={onEdit}>
          <Text className="text-sm font-semibold text-teal-700 dark:text-teal-400">Edit</Text>
        </TouchableOpacity>
      </View>

      <Text className="text-2xl font-bold text-stone-800 dark:text-stone-100">{recipe.name}</Text>
      {recipe.minutes ? (
        <Text className="text-sm text-stone-500 dark:text-stone-400 mt-0.5">{formatMinutes(recipe.minutes)}</Text>
      ) : null}

      <View className={`${cardClass} mt-3`}>
        <View className="flex-row items-center justify-between mb-1">
          <Text className={headingClass}>Ingredients</Text>
          <View className="flex-row items-center" style={{ gap: 10 }}>
            <Stepper label="−" name="Fewer servings" disabled={serves <= 1} onPress={() => setServes((s) => s - 1)} />
            <Text className="text-sm font-semibold text-stone-700 dark:text-stone-200">Serves {serves}</Text>
            <Stepper
              label="+"
              name="More servings"
              disabled={serves >= MAX_SERVES}
              onPress={() => setServes((s) => s + 1)}
            />
          </View>
        </View>
        <Text className="text-[11px] text-stone-400 dark:text-stone-500 mb-2">Untick anything you already have.</Text>

        {ingredients.map((ing, i) => {
          if (ing.heading) {
            return (
              <Text key={i} className="text-[13px] font-semibold text-stone-500 dark:text-stone-400 mt-3 mb-1">
                {ing.text}
              </Text>
            );
          }
          const checked = !skipped.has(i);
          return (
            <Pressable
              key={i}
              className="flex-row items-center py-2"
              onPress={() => toggle(i)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked }}
            >
              <View className="w-[22px] h-[22px] rounded-[6px] border-2 border-teal-600 mr-3 items-center justify-center">
                {checked && <View className="w-[11px] h-[11px] rounded-[3px] bg-teal-600" />}
              </View>
              <Text
                className={`flex-1 text-[15px] ${
                  checked ? 'text-stone-800 dark:text-stone-100' : 'text-stone-400 dark:text-stone-500'
                }`}
              >
                {scaledText(ing, scale)}
              </Text>
            </Pressable>
          );
        })}

        <TouchableOpacity
          className="bg-teal-600 rounded-lg py-3 items-center mt-3"
          style={needed.length === 0 ? { opacity: 0.4 } : null}
          disabled={needed.length === 0}
          onPress={() => onAddToList(needed.map((ing) => toNeed(ing, scale)))}
        >
          <Text className="text-white text-[15px] font-bold">
            {needed.length === 0 ? 'Nothing to add' : `Add ${needed.length} to Shopping List`}
          </Text>
        </TouchableOpacity>
      </View>

      {steps.length > 0 && (
        <View className={cardClass}>
          <Text className={`${headingClass} mb-2`}>Method</Text>
          {steps.map((step, i) => (
            <View key={i} className="flex-row py-1.5">
              <Text className="w-7 text-[15px] font-bold text-teal-700 dark:text-teal-400">{i + 1}</Text>
              <Text className="flex-1 text-[15px] leading-6 text-stone-700 dark:text-stone-200">{step}</Text>
            </View>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

function Stepper({ label, name, disabled, onPress }: { label: string; name: string; disabled: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity
      className="w-8 h-8 rounded-full bg-stone-100 dark:bg-stone-700 items-center justify-center"
      style={disabled ? { opacity: 0.4 } : null}
      disabled={disabled}
      hitSlop={6}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={name}
    >
      <Text className="text-base font-bold text-stone-700 dark:text-stone-200">{label}</Text>
    </TouchableOpacity>
  );
}
