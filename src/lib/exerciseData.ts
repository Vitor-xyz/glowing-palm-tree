import { supabase } from "./supabase";

export type ExerciseSearchResult = {
  id: string;
  name: string;
  model?: string | null;
  bodyPart?: string | null;
  target?: string | null;
  equipment?: string | null;
  difficulty?: string | null;
  thumbnail?: string | null;
  primaryMuscles?: string[];
  secondaryMuscles?: string[];
};

export type ExerciseDemo = ExerciseSearchResult & {
  instructions: string[];
  tips: string[];
  primaryMuscles: string[];
  media: { mp4: string | null; poster: string | null; expiresAt: string | null };
};

async function invokeExerciseSearch<T>(body: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error("Connect a Supabase project to load exercise demonstrations.");
  const { data, error } = await supabase.functions.invoke("exercise-search", { body });
  if (error) throw new Error(error.message || "Exercise lookup failed.");
  if (data?.error) throw new Error(String(data.error));
  return data as T;
}

export function searchExerciseDemos(query: string) {
  return invokeExerciseSearch<ExerciseSearchResult[]>({ action: "search", query });
}

export function getExerciseDemo(id: string) {
  return invokeExerciseSearch<ExerciseDemo>({ action: "detail", id });
}
