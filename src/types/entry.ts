export type EntryKind = "Run" | "Ride" | "Walk" | "Strength" | "Meal";

export type ExerciseSet = { weightKg: number; reps: number };
export type ExerciseLog = { exerciseId: string; name: string; target?: string | null; equipment?: string | null; sets: ExerciseSet[] };

export type Entry = {
  id: string;
  type: EntryKind;
  title: string;
  date: string;
  time: string;
  detail: string;
  durationMinutes: number;
  distanceKm: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  exercises: number;
  nutrientData?: Record<string, number>;
  foodSource?: string;
  foodFdcId?: number;
  exerciseLogs?: ExerciseLog[];
};

export type NewEntry = Omit<Entry, "id">;

export type TrainingEntryRow = {
  id: string;
  type: EntryKind;
  title: string;
  entry_date: string;
  entry_time: string | null;
  detail: string;
  duration_minutes: number;
  distance_km: number | string;
  calories: number;
  protein: number | string;
  carbs: number | string;
  fat: number | string;
  exercises: number;
  nutrient_data?: Record<string, number> | null;
  food_source?: string | null;
  food_fdc_id?: number | null;
  exercise_logs?: ExerciseLog[] | null;
};

export function rowToEntry(row: TrainingEntryRow): Entry {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    date: row.entry_date,
    time: row.entry_time?.slice(0, 5) ?? "12:00",
    detail: row.detail ?? "",
    durationMinutes: Number(row.duration_minutes) || 0,
    distanceKm: Number(row.distance_km) || 0,
    calories: Number(row.calories) || 0,
    protein: Number(row.protein) || 0,
    carbs: Number(row.carbs) || 0,
    fat: Number(row.fat) || 0,
    exercises: Number(row.exercises) || 0,
    nutrientData: row.nutrient_data ?? {},
    foodSource: row.food_source ?? undefined,
    foodFdcId: row.food_fdc_id ?? undefined,
    exerciseLogs: row.exercise_logs ?? [],
  };
}

export function entryToRow(entry: NewEntry, userId: string) {
  return {
    user_id: userId,
    type: entry.type,
    title: entry.title,
    entry_date: entry.date,
    entry_time: entry.time || null,
    detail: entry.detail,
    duration_minutes: entry.durationMinutes,
    distance_km: entry.distanceKm,
    calories: entry.calories,
    protein: entry.protein,
    carbs: entry.carbs,
    fat: entry.fat,
    exercises: entry.exercises,
    nutrient_data: entry.nutrientData ?? {},
    food_source: entry.foodSource ?? null,
    food_fdc_id: entry.foodFdcId ?? null,
    exercise_logs: entry.exerciseLogs ?? [],
  };
}