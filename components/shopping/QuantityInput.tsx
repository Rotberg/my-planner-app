import React from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { QuantityDraft } from '../../utils/ingredients';
import { useTheme } from '../../utils/theme';

const UNIT_CHOICES = ['g', 'kg', 'ml', 'l', 'pack', 'tin', 'jar', 'bag', 'bunch'];

type Props = {
  value: QuantityDraft;
  onChange: (value: QuantityDraft) => void;
  onSubmitEditing?: () => void;
};

/** An optional amount with a choice of units, so "400 g" can be entered from the number pad. */
export default function QuantityInput({ value, onChange, onSubmitEditing }: Props) {
  const theme = useTheme();
  const { amount, unit } = value;
  // Recipes and imported lists can use units that aren't offered here.
  const units = unit && !UNIT_CHOICES.includes(unit) ? [...UNIT_CHOICES, unit] : UNIT_CHOICES;

  return (
    <View className="mb-3">
      <TextInput
        className="border border-stone-200 dark:border-stone-700 rounded-lg px-3 py-2.5 text-[15px] text-stone-800 dark:text-stone-100 mb-2"
        placeholder="Quantity (optional, e.g. 2 or 400)…"
        placeholderTextColor={theme.placeholder}
        value={amount}
        onChangeText={(text) => onChange({ amount: text, unit })}
        // Imported quantities can be words, which the number pad can't edit.
        keyboardType={/[a-z]/i.test(amount) ? 'default' : 'decimal-pad'}
        returnKeyType="done"
        onSubmitEditing={onSubmitEditing}
      />
      <Text className="text-xs font-semibold text-stone-500 dark:text-stone-400 mb-1.5">Unit</Text>
      <View className="flex-row flex-wrap" style={{ gap: 6 }}>
        {[null, ...units].map((choice) => {
          const selected = unit === choice;
          return (
            <TouchableOpacity
              key={choice ?? 'none'}
              className="rounded-full px-3 py-1 border"
              style={
                selected ? { backgroundColor: '#0d9488', borderColor: '#0d9488' } : { borderColor: theme.border }
              }
              onPress={() => onChange({ amount, unit: choice })}
              accessibilityRole="button"
              accessibilityState={{ selected }}
            >
              <Text
                className={`text-xs font-semibold ${selected ? 'text-white' : 'text-stone-500 dark:text-stone-400'}`}
              >
                {choice ?? 'No unit'}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}
