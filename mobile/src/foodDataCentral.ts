import { supabase } from "./supabase";

export type FoodSearchResult = {
  fdcId: number;
  description: string;
  dataType: string;
  brandOwner?: string | null;
  caloriesPer100g?: number | null;
};

export type FoodNutrient = { id: number; name: string; unit: string; amount: number };
export type FoodDetail = FoodSearchResult & {
  basisAmount: number;
  servingAmount: number;
  servingUnit: string;
  nutrients: FoodNutrient[];
};

async function invokeFoodSearch<T>(body: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error("Connect a Supabase project to search the USDA food database.");
  const { data, error } = await supabase.functions.invoke("food-search", { body });
  if (error) throw new Error(error.message || "Food lookup failed.");
  if (data?.error) throw new Error(String(data.error));
  return data as T;
}

export function searchFoods(query: string) {
  return invokeFoodSearch<FoodSearchResult[]>({ action: "search", query });
}

export function getFoodDetail(fdcId: number) {
  return invokeFoodSearch<FoodDetail>({ action: "detail", fdcId });
}

export function getFoodNutrient(food: FoodDetail, nutrientId: number, fallbackName: string) {
  return food.nutrients.find((item) => item.id === nutrientId)?.amount
    ?? food.nutrients.find((item) => item.name.toLowerCase() === fallbackName.toLowerCase())?.amount
    ?? 0;
}

export function scaleNutrients(food: FoodDetail, servings: number): Record<string, number> {
  const scale = Math.max(0, servings) * (food.servingAmount / food.basisAmount);
  return Object.fromEntries(food.nutrients.map((item) => [item.name + " (" + item.unit + ")", Math.round(item.amount * scale * 100) / 100]));
}
