import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  Alert, Image, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, SafeAreaView, Share,
  ScrollView, StyleSheet, Text, TextInput, View,
} from "react-native";
import { useTrainingData } from "./src/useTrainingData";
import { VideoView, useVideoPlayer } from "expo-video";
import { isSupabaseConfigured, supabase, Storage } from "./src/supabase";
import { getLegalCopy } from "../src/lib/legalCopy";
import { safeUserError } from "../src/lib/safeUserError";
import type { Entry, EntryKind, ExerciseLog, ExerciseSet, NewEntry } from "./src/types";
import { getFoodDetail, getFoodNutrient, scaleNutrients, searchFoods, type FoodDetail, type FoodSearchResult } from "./src/foodDataCentral";
import { getExerciseDemo, searchExerciseDemos, type ExerciseDemo, type ExerciseSearchResult } from "./src/exerciseData";

type Section = "Today" | "Training" | "Nutrition" | "Progress" | "Exercises" | "Routines";
const kinds: EntryKind[] = ["Strength", "Run", "Ride", "Walk", "Meal"];
const kindEmoji: Record<EntryKind, string> = {
  Run: "🏃", Ride: "🚴", Walk: "🚶", Strength: "🏋️", Meal: "🥗",
};

function localDateKey(date = new Date()) {
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 10);
}
function displayDate(date: string) {
  return new Date(date + "T12:00:00").toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" });
}
function minutesLabel(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return rest + " min";
  return rest ? hours + "h " + rest + "m" : hours + "h";
}
function n(value: string) { return Math.max(0, Number(value) || 0); }

type RoutineExercise = { exerciseId: string; name: string; target: string | null; equipment: string | null; plannedSets: number; plannedReps: number };
type TrainingRoutine = { id: string; name: string; split: string; exercises: RoutineExercise[] };
type ExerciseSetDraft = { weight: string; reps: string };
type WorkoutExerciseDraft = { exerciseId: string; name: string; target: string | null; equipment: string | null; sets: ExerciseSetDraft[] };
type ExerciseSession = { entry: Entry; exercise: ExerciseLog };
type FoodShortcut = { id: string; name: string; calories: number; protein: number; carbs: number; fat: number; favorite: boolean; source: "usda" | "custom" };

function getExerciseProgress(entries: Entry[], exerciseId: string | null) {
  const sessions: ExerciseSession[] = exerciseId ? entries.flatMap((entry) => (entry.exerciseLogs ?? [])
    .filter((exercise) => exercise.exerciseId === exerciseId && exercise.sets.some((set) => set.reps > 0))
    .map((exercise) => ({ entry, exercise })))
    .sort((a, b) => (b.entry.date + b.entry.time).localeCompare(a.entry.date + a.entry.time)) : [];
  const sets = sessions.flatMap(({ entry, exercise }) => exercise.sets
    .filter((set) => set.reps > 0)
    .map((set) => ({ date: entry.date, title: entry.title, weightKg: set.weightKg, reps: set.reps })));
  const pointsByDate = new Map<string, number>();
  for (const set of sets) pointsByDate.set(set.date, Math.max(pointsByDate.get(set.date) ?? 0, set.weightKg));
  const cutoffDate = new Date(); cutoffDate.setDate(cutoffDate.getDate() - 84);
  const cutoff = cutoffDate.toISOString().slice(0, 10);
  const points = [...pointsByDate.entries()].filter(([date]) => date >= cutoff).map(([date, bestWeightKg]) => ({ date, bestWeightKg })).sort((a, b) => a.date.localeCompare(b.date));
  return {
    sessions, sets, points,
    bestWeightKg: sets.reduce((best, set) => Math.max(best, set.weightKg), 0),
    estimatedOneRepMaxKg: sets.reduce((best, set) => Math.max(best, set.weightKg > 0 ? set.weightKg * (1 + set.reps / 30) : 0), 0),
  };
}


function RoutineScreen({ userId, onStart }: { userId: string | null; onStart: (routine: TrainingRoutine) => void }) {
  const [routines, setRoutines] = useState<TrainingRoutine[]>([]);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [split, setSplit] = useState("Custom");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ExerciseSearchResult[]>([]);
  const [draft, setDraft] = useState<RoutineExercise[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [ready, setReady] = useState(false);
  const splits = ["Custom", "Push / Pull / Legs", "Upper / Lower", "Full Body", "Full Body Every Other Day", "Full Body x3"];
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        if (userId && supabase) {
          const { data, error } = await supabase.from("training_routines").select("id,name,split,exercises").order("updated_at", { ascending: false });
          if (error) throw error;
          if (active) { setRoutines((data ?? []).map(row => ({ id:row.id as string,name:row.name as string,split:row.split as string,exercises:row.exercises as RoutineExercise[] }))); setReady(true); }
        } else {
          const saved = await Storage.getItem("glowingPalmTree.routines.v1");
          if (active) { setRoutines(saved ? JSON.parse(saved) as TrainingRoutine[] : []); setReady(true); }
        }
      } catch (error) { if (active) { setReady(true); Alert.alert("Routines unavailable", safeUserError(error, "Could not load routines.")); } }
    };
    void load();
    return () => { active = false; };
  }, [userId]);
  useEffect(() => {
    if (userId || !ready) return;
    void Storage.setItem("glowingPalmTree.routines.v1", JSON.stringify(routines)).catch(() => undefined);
  }, [routines, userId, ready]);
  useEffect(() => {
    const term = query.trim();
    if (!editing || term.length < 2) { setResults([]); setLoading(false); return; }
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      try { const found = await searchExerciseDemos(term); if (active) setResults(found); }
      catch { if (active) setResults([]); }
      finally { if (active) setLoading(false); }
    }, 350);
    return () => { active = false; clearTimeout(timer); };
  }, [query, editing]);
  async function save() {
    if (name.trim().length < 2 || !draft.length) return;
    setSaving(true);
    try {
      let routine: TrainingRoutine = { id:String(Date.now()),name:name.trim(),split,exercises:draft };
      if (userId && supabase) {
        const { data, error } = await supabase.from("training_routines").insert({ user_id:userId,name:routine.name,split:routine.split,exercises:routine.exercises }).select("id,name,split,exercises").single();
        if (error) throw error;
        routine = { id:data.id as string,name:data.name as string,split:data.split as string,exercises:data.exercises as RoutineExercise[] };
      }
      setRoutines(current => [routine,...current]); setEditing(false); setName(""); setDraft([]);
    } catch (error) { Alert.alert("Could not save routine", safeUserError(error, "Please try again.")); }
    finally { setSaving(false); }
  }
  async function remove(routine: TrainingRoutine) {
    try {
      if (userId && supabase) { const { error } = await supabase.from("training_routines").delete().eq("id",routine.id); if (error) throw error; }
      setRoutines(current => current.filter(item => item.id !== routine.id));
    } catch (error) { Alert.alert("Could not delete routine", safeUserError(error, "Please try again.")); }
  }
  return <View style={styles.card}>
    <View style={styles.cardHeader}><View><Text style={styles.kicker}>BUILD YOUR TRAINING SPLIT</Text><Text style={styles.cardTitle}>Routines</Text></View><Pressable onPress={()=>{setName("");setSplit("Custom");setDraft([]);setQuery("");setEditing(true);}}><Text style={styles.link}>＋ Create</Text></Pressable></View>
    <Text style={styles.helper}>Save your go-to workouts, then log the sets you complete.</Text>
    {editing && <View style={styles.routineBuilder}>
      <Text style={styles.fieldLabel}>ROUTINE NAME</Text><TextInput style={styles.input} value={name} onChangeText={setName} placeholder="e.g. Push A" maxLength={80}/>
      <Text style={styles.fieldLabel}>SPLIT</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.exerciseFilterScroll}>{splits.map(item=><Pressable key={item} style={[styles.exerciseFilterChip,split===item&&styles.exerciseFilterChipActive]} onPress={()=>{setSplit(item);if(!name.trim()&&item!=="Custom")setName(item);}}><Text style={styles.exerciseFilterText}>{item}</Text></Pressable>)}</ScrollView>
      <Text style={styles.fieldLabel}>FIND EXERCISES</Text><TextInput style={styles.input} value={query} onChangeText={setQuery} placeholder="Search exercises" autoCapitalize="none"/>
      {loading&&<Text style={styles.foodResultMeta}>Searching exercises…</Text>}
      {results.slice(0,8).map(item=>{const added=draft.some(x=>x.exerciseId===item.id);return <View key={item.id} style={styles.foodResult}><View style={styles.foodResultCopy}><Text style={styles.foodResultTitle}>{item.name}</Text><Text style={styles.foodResultMeta}>{[(item.primaryMuscles??[]).join(", ")||item.target,item.equipment].filter(Boolean).join(" · ")}</Text></View><Pressable disabled={added} onPress={()=>setDraft(current=>[...current,{exerciseId:item.id,name:item.name,target:(item.primaryMuscles??[]).join(", ")||item.target||null,equipment:item.equipment??null,plannedSets:3,plannedReps:8}])}><Text style={styles.link}>{added?"Added":"+ Add"}</Text></Pressable></View>})}
      <Text style={styles.fieldLabel}>WORKOUT PLAN · {draft.length} EXERCISES · {draft.reduce((sum,item)=>sum+item.plannedSets,0)} SETS</Text>
      {draft.map((item,index)=><View key={item.exerciseId} style={styles.routinePlanRow}><View style={styles.foodResultCopy}><Text style={styles.foodResultTitle}>{index+1}. {item.name}</Text><Text style={styles.foodResultMeta}>{[item.target,item.equipment].filter(Boolean).join(" · ")}</Text></View><TextInput style={styles.routineNumberInput} value={String(item.plannedSets)} keyboardType="number-pad" onChangeText={value=>setDraft(current=>current.map(x=>x.exerciseId===item.exerciseId?{...x,plannedSets:Math.max(1,Math.min(12,Number(value)||1))}:x))}/><TextInput style={styles.routineNumberInput} value={String(item.plannedReps)} keyboardType="number-pad" onChangeText={value=>setDraft(current=>current.map(x=>x.exerciseId===item.exerciseId?{...x,plannedReps:Math.max(1,Math.min(100,Number(value)||1))}:x))}/><Pressable onPress={()=>setDraft(current=>current.filter(x=>x.exerciseId!==item.exerciseId))}><Text style={styles.link}>×</Text></Pressable></View>)}
      <View style={styles.routineActions}><Pressable onPress={()=>setEditing(false)}><Text style={styles.link}>Cancel</Text></Pressable><Pressable style={styles.foodSearchButton} disabled={saving||name.trim().length<2||!draft.length} onPress={()=>void save()}><Text style={styles.foodSearchButtonText}>{saving?"Saving…":"Save routine"}</Text></Pressable></View>
    </View>}
    {routines.map(routine=><View key={routine.id} style={styles.routineCard}><View style={styles.cardHeader}><View><Text style={styles.kicker}>{routine.split.toUpperCase()}</Text><Text style={styles.foodResultTitle}>{routine.name}</Text></View><Pressable onPress={()=>void remove(routine)}><Text style={styles.deleteText}>×</Text></Pressable></View><Text style={styles.foodResultMeta}>{routine.exercises.length} exercises · {routine.exercises.reduce((sum,item)=>sum+item.plannedSets,0)} planned sets</Text>{routine.exercises.slice(0,4).map(item=><Text key={item.exerciseId} style={styles.foodResultMeta}>{item.name} · {item.plannedSets} × {item.plannedReps}</Text>)}<Pressable style={styles.foodSearchButton} onPress={()=>onStart(routine)}><Text style={styles.foodSearchButtonText}>Start workout</Text></Pressable></View>)}
    {!routines.length&&!editing&&<View style={styles.empty}><Text style={styles.emptyTitle}>No routines saved yet</Text><Text style={styles.emptyText}>Create a Push/Pull/Legs, Upper/Lower, Full Body, or custom workout plan.</Text></View>}
  </View>;
}

export default function App() {
  const { entries, user, loadingEntries, message, setMessage, localEntriesCount, signIn, signUp, signOut, addEntry, importLocalEntries, deleteEntry, clearLocalEntries } = useTrainingData();
  const [section, setSection] = useState<Section>("Today");
  const [date, setDate] = useState(localDateKey());
  const [showForm, setShowForm] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const [accountMode, setAccountMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [accountUsername, setAccountUsername] = useState("");
  const [accountSubmitting, setAccountSubmitting] = useState(false);
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const legal = getLegalCopy("en");
  const [profileUsername, setProfileUsername] = useState("");
  const [profileAvatarUrl, setProfileAvatarUrl] = useState("");
  const [mfaCheckedUserId, setMfaCheckedUserId] = useState<string | null>(null);
  const [mfaGateRequired, setMfaGateRequired] = useState(false);
  const [mfaGateCode, setMfaGateCode] = useState("");
  const [mfaGateBusy, setMfaGateBusy] = useState(false);
  const [mfaGateMessage, setMfaGateMessage] = useState("");
  const [mfaCheckRetry, setMfaCheckRetry] = useState(0);
  const [mfaFactors, setMfaFactors] = useState<Array<{id:string;friendlyName:string}>>([]);
  const [mfaEnrollment, setMfaEnrollment] = useState<{id:string;secret:string} | null>(null);
  const [mfaSetupCode, setMfaSetupCode] = useState("");
  const [mfaSetupBusy, setMfaSetupBusy] = useState(false);
  const [mfaSetupMessage, setMfaSetupMessage] = useState("");
  const [exportingData, setExportingData] = useState(false);
  const [accountDataMessage, setAccountDataMessage] = useState("");
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [formError, setFormError] = useState("");
  const [kind, setKind] = useState<EntryKind>("Strength");
  const [title, setTitle] = useState("");
  const [detail, setDetail] = useState("");
  const [time, setTime] = useState("12:00");
  const [duration, setDuration] = useState("");
  const [distance, setDistance] = useState("");
  const [calories, setCalories] = useState("");
  const [protein, setProtein] = useState("");
  const [carbs, setCarbs] = useState("");
  const [fat, setFat] = useState("");
  const [exercises, setExercises] = useState("");
  const [exerciseQuery, setExerciseQuery] = useState("");
  const [exerciseResults, setExerciseResults] = useState<ExerciseSearchResult[]>([]);
  const [exerciseLoading, setExerciseLoading] = useState(false);
  const [activeExerciseDemo, setActiveExerciseDemo] = useState<ExerciseDemo | null>(null);
  const [workoutExercises, setWorkoutExercises] = useState<WorkoutExerciseDraft[]>([]);
  const [restTimerSeconds, setRestTimerSeconds] = useState(0);
  const [exerciseEquipmentFilter, setExerciseEquipmentFilter] = useState("All equipment");
  const [exerciseMuscleFilter, setExerciseMuscleFilter] = useState("All muscles");
  const [exerciseDetailTab, setExerciseDetailTab] = useState<"Statistics" | "History" | "How to">("How to");
  const exerciseSearchRequest = useRef(0);
  const [foodQuery, setFoodQuery] = useState("");
  const [foodResults, setFoodResults] = useState<FoodSearchResult[]>([]);
  const [foodSearchLoading, setFoodSearchLoading] = useState(false);
  const [selectedFood, setSelectedFood] = useState<FoodDetail | null>(null);
  const [foodServings, setFoodServings] = useState("1");
  const [foodShortcuts, setFoodShortcuts] = useState<FoodShortcut[]>([]);
  const [foodShortcutsOwnerId, setFoodShortcutsOwnerId] = useState<string>("local");
  const foodSearchRequest = useRef(0);

  useEffect(() => {
    if (restTimerSeconds <= 0) return;
    const timer = setTimeout(() => setRestTimerSeconds((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => clearTimeout(timer);
  }, [restTimerSeconds]);

  useEffect(() => {
    const libraryOpen = (section === "Exercises" || section === "Routines") && !showForm;
    if ((!libraryOpen && (!showForm || kind !== "Strength")) || activeExerciseDemo) return;
    const query = exerciseQuery.trim();
    if (query.length < 2) { setExerciseResults([]); setExerciseLoading(false); return; }
    const timer = setTimeout(() => { void searchExerciseLibrary(query); }, 350);
    return () => { clearTimeout(timer); exerciseSearchRequest.current += 1; };
  }, [exerciseQuery, showForm, kind, activeExerciseDemo, section]);

  useEffect(() => {
    if (!showForm || kind !== "Meal" || selectedFood) return;
    const query = foodQuery.trim();
    if (query.length < 2) { setFoodResults([]); setFoodSearchLoading(false); return; }
    const timer = setTimeout(() => { void searchFoodDatabase(query); }, 350);
    return () => { clearTimeout(timer); foodSearchRequest.current += 1; };
  }, [foodQuery, showForm, kind, selectedFood]);

  useEffect(() => {
    let active = true;
    if (!user || !supabase) {
      setFoodShortcutsOwnerId("local");
      void Storage.getItem("glowingPalmTree.foodShortcuts.v1").then((saved) => {
        if (active) setFoodShortcuts(saved ? JSON.parse(saved) as FoodShortcut[] : []);
      }).catch(() => undefined);
      return () => { active = false; };
    }
    const client = supabase;
    const cacheKey = "glowingPalmTree.foodShortcuts.v1." + user.id;
    setFoodShortcutsOwnerId("");
    void Storage.getItem(cacheKey).then(async (saved) => {
      if (!active) return;
      const cached = saved ? JSON.parse(saved) as FoodShortcut[] : [];
      setFoodShortcuts(cached);
      const { data, error } = await client.from("saved_food_shortcuts").select("id,name,calories,protein,carbs,fat,favorite,source").eq("user_id", user.id).order("updated_at", { ascending: false });
      if (!active) return;
      if (error) { setFoodShortcutsOwnerId(user.id); setMessage("Saved foods could not sync. Apply the saved foods migration in Supabase."); return; }
      const cloud = (data ?? []).map((item) => ({ id: item.id as string, name: item.name as string, calories: Number(item.calories), protein: Number(item.protein), carbs: Number(item.carbs), fat: Number(item.fat), favorite: Boolean(item.favorite), source: item.source as FoodShortcut["source"] }));
      const merged = [...cached, ...cloud].reduce<FoodShortcut[]>((items, item) => { const index = items.findIndex((savedItem) => savedItem.id === item.id); if (index >= 0) items[index] = item; else items.push(item); return items; }, []).slice(0,40);
      setFoodShortcuts(merged); setFoodShortcutsOwnerId(user.id);
    }).catch(() => { if (active) setFoodShortcutsOwnerId(user.id); });
    return () => { active = false; };
  }, [user?.id]);

  useEffect(() => {
    if (user) {
      if (!supabase || foodShortcutsOwnerId !== user.id) return;
      void Storage.setItem("glowingPalmTree.foodShortcuts.v1." + user.id, JSON.stringify(foodShortcuts)).catch(() => undefined);
      if (foodShortcuts.length) void supabase.from("saved_food_shortcuts").upsert(foodShortcuts.map((item) => ({ user_id: user.id, ...item, updated_at: new Date().toISOString() })), { onConflict: "user_id,id" }).then(({ error }) => {
        if (error) setMessage("Saved foods could not sync. Please try again.");
      });
      return;
    }
    if (foodShortcutsOwnerId !== "local") return;
    void Storage.setItem("glowingPalmTree.foodShortcuts.v1", JSON.stringify(foodShortcuts)).catch(() => undefined);
  }, [foodShortcuts, foodShortcutsOwnerId, user?.id]);

  const displayedUsername = profileUsername || user?.email?.split("@")[0] || "Athlete";

  useEffect(() => {
    if (!user || !supabase) { setMfaCheckedUserId(null); setMfaGateRequired(false); setMfaGateMessage(""); return; }
    let active = true;
    setMfaGateMessage("");
    void supabase.auth.mfa.getAuthenticatorAssuranceLevel().then(({ data, error }) => {
      if (!active) return;
      if (error) { setMfaGateMessage("Could not verify sign-in security. Check your connection and retry."); return; }
      setMfaGateRequired(data.nextLevel === "aal2" && data.currentLevel !== "aal2");
      setMfaCheckedUserId(user.id);
    });
    return () => { active = false; };
  }, [user?.id, mfaCheckRetry]);

  useEffect(() => {
    let active = true;
    const client = supabase;
    if (!user || !client) { setProfileUsername(""); setProfileAvatarUrl(""); return () => { active = false; }; }
    void client.auth.getUser().then(async ({ data }) => {
      const current = data.user ?? user;
      const storedName = current.user_metadata?.username;
      if (active) setProfileUsername(typeof storedName === "string" ? storedName : current.email?.split("@")[0] ?? "Athlete");
      const avatarPath = current.user_metadata?.avatar_path;
      if (typeof avatarPath !== "string" || !avatarPath) { if (active) setProfileAvatarUrl(""); return; }
      const { data: signed, error } = await client.storage.from("avatars").createSignedUrl(avatarPath, 86400);
      if (active) setProfileAvatarUrl(error ? "" : signed.signedUrl);
    });
    return () => { active = false; };
  }, [user?.id]);

  const dayEntries = entries.filter((entry) => entry.date === date);
  const workouts = dayEntries.filter((entry) => entry.type !== "Meal");
  const meals = dayEntries.filter((entry) => entry.type === "Meal");
  const micronutrientTotals = meals.reduce<Record<string, number>>((result, entry) => { for (const [name, value] of Object.entries(entry.nutrientData ?? {})) { if (!/^(energy|protein|carbohydrate, by difference|total lipid \\(fat\\))/i.test(name)) result[name] = (result[name] ?? 0) + value; } return result; }, {});
  const totals = {
    minutes: workouts.reduce((sum, entry) => sum + entry.durationMinutes, 0),
    calories: meals.reduce((sum, entry) => sum + entry.calories, 0),
    protein: meals.reduce((sum, entry) => sum + entry.protein, 0),
    carbs: meals.reduce((sum, entry) => sum + entry.carbs, 0),
    fat: meals.reduce((sum, entry) => sum + entry.fat, 0),
  };

  const visibleEntries = useMemo(() => {
    let list = section === "Training" ? entries.filter((entry) => entry.type !== "Meal")
      : section === "Nutrition" ? entries.filter((entry) => entry.type === "Meal")
      : dayEntries;
    if (section === "Today" || section === "Nutrition") list = list.filter((entry) => entry.date === date);
    return [...list].sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
  }, [entries, section, date, dayEntries]);

  const lastSevenDays = Array.from({ length: 7 }, (_, index) => {
    const current = new Date(date + "T12:00:00");
    current.setDate(current.getDate() - (6 - index));
    const key = localDateKey(current);
    return {
      key,
      label: current.toLocaleDateString(undefined, { weekday: "narrow" }),
      minutes: entries.filter((entry) => entry.date === key && entry.type !== "Meal")
        .reduce((sum, entry) => sum + entry.durationMinutes, 0),
    };
  });
  const maxMinutes = Math.max(30, ...lastSevenDays.map((day) => day.minutes));
  const exerciseProgress = getExerciseProgress(entries, activeExerciseDemo?.id ?? null);
  const exerciseChartMax = Math.max(1, ...exerciseProgress.points.map((point) => point.bestWeightKg));

  function openForm(next: EntryKind = section === "Nutrition" ? "Meal" : "Strength") {
    setKind(next);
    setTitle("");
    setDetail("");
    setTime(new Date().toTimeString().slice(0, 5));
    setDuration("");
    setDistance("");
    setCalories("");
    setProtein("");
    setCarbs("");
    setFat("");
    setExercises("");
    setFoodQuery(""); setFoodResults([]); setSelectedFood(null); setFoodServings("1"); setFoodSearchLoading(false); setExerciseQuery(""); setExerciseResults([]); setExerciseLoading(false); setActiveExerciseDemo(null); setWorkoutExercises([]);
    setFormError("");
    setRestTimerSeconds(0);
    setShowForm(true);
  }

  async function searchExerciseLibrary(searchTerm = exerciseQuery) {
    const query = searchTerm.trim();
    if (query.length < 2) { setExerciseResults([]); setExerciseLoading(false); return; }
    const requestId = ++exerciseSearchRequest.current;
    setExerciseLoading(true); setExerciseResults([]); setFormError("");
    try {
      const results = await searchExerciseDemos(query);
      if (requestId === exerciseSearchRequest.current) setExerciseResults(results);
    } catch (error) {
      if (requestId === exerciseSearchRequest.current) setFormError(safeUserError(error, "Exercise search failed."));
    } finally {
      if (requestId === exerciseSearchRequest.current) setExerciseLoading(false);
    }
  }

  async function showExerciseDemo(exercise: ExerciseSearchResult) {
    exerciseSearchRequest.current += 1;
    setExerciseLoading(true); setFormError("");
    try {
      setActiveExerciseDemo(await getExerciseDemo(exercise.id));
    } catch (error) {
      setFormError(safeUserError(error, "Could not load the exercise demonstration."));
    } finally {
      setExerciseLoading(false);
    }
  }

  function addExerciseToWorkout() {
    if (!activeExerciseDemo || workoutExercises.some((item) => item.exerciseId === activeExerciseDemo.id)) return;
    const next = [...workoutExercises, {
      exerciseId: activeExerciseDemo.id, name: activeExerciseDemo.name,
      target: activeExerciseDemo.primaryMuscles.join(", ") || activeExerciseDemo.target || null,
      equipment: activeExerciseDemo.equipment ?? null,
      sets: [{ weight: "", reps: "" }],
    }];
    setWorkoutExercises(next);
    setExercises(String(next.length));
  }

  function startWorkoutWithExercise() {
    if (!activeExerciseDemo) return;
    const demo = activeExerciseDemo;
    openForm("Strength");
    setTitle("Strength training");
    setWorkoutExercises([{ exerciseId: demo.id, name: demo.name, target: demo.primaryMuscles.join(", ") || demo.target || null, equipment: demo.equipment ?? null, sets: [{ weight: "", reps: "" }] }]);
    setExercises("1");
  }

  function removeExerciseFromWorkout(exerciseId: string) {
    const next = workoutExercises.filter((item) => item.exerciseId !== exerciseId);
    setWorkoutExercises(next);
    setExercises(String(next.length));
  }

  function updateWorkoutSet(exerciseId: string, setIndex: number, field: keyof ExerciseSetDraft, value: string) {
    setWorkoutExercises((current) => current.map((item) => item.exerciseId === exerciseId
      ? { ...item, sets: item.sets.map((set, index) => index === setIndex ? { ...set, [field]: value } : set) }
      : item));
  }

  function addWorkoutSet(exerciseId: string) {
    setWorkoutExercises((current) => current.map((item) => item.exerciseId === exerciseId ? { ...item, sets: [...item.sets, { weight: "", reps: "" }] } : item));
  }

  function removeWorkoutSet(exerciseId: string, setIndex: number) {
    setWorkoutExercises((current) => current.map((item) => item.exerciseId === exerciseId && item.sets.length > 1
      ? { ...item, sets: item.sets.filter((_, index) => index !== setIndex) }
      : item));
  }

  async function searchFoodDatabase(searchTerm = foodQuery) {
    const query = searchTerm.trim();
    if (query.length < 2) { setFoodResults([]); setFoodSearchLoading(false); return; }
    const requestId = ++foodSearchRequest.current;
    setFoodSearchLoading(true); setFormError("");
    try {
      const results = await searchFoods(query);
      if (requestId === foodSearchRequest.current) setFoodResults(results);
    } catch (error) {
      if (requestId === foodSearchRequest.current) setFormError(safeUserError(error, "Food search failed."));
    } finally {
      if (requestId === foodSearchRequest.current) setFoodSearchLoading(false);
    }
  }

  async function chooseFood(food: FoodSearchResult) {
    setFoodSearchLoading(true); setFormError("");
    try {
      const item = await getFoodDetail(food.fdcId);
      setSelectedFood(item); setFoodServings("1"); setFoodResults([]); setTitle(item.description);
      const macro = (id: number, fallback: string) => Math.round(getFoodNutrient(item, id, fallback) * item.servingAmount / item.basisAmount * 10) / 10;
      const shortcut: FoodShortcut = { id: "usda-" + item.fdcId, name: item.description, calories: Math.round(macro(1008, "Energy")), protein: macro(1003, "Protein"), carbs: macro(1005, "Carbohydrate, by difference"), fat: macro(1004, "Total lipid (fat)"), favorite: foodShortcuts.some((saved) => saved.id === "usda-" + item.fdcId && saved.favorite), source: "usda" };
      setFoodShortcuts((items) => [shortcut, ...items.filter((saved) => saved.id !== shortcut.id)].slice(0,40));
      setCalories(String(Math.round(macro(1008, "Energy"))));
      setProtein(String(macro(1003, "Protein")));
      setCarbs(String(macro(1005, "Carbohydrate, by difference")));
      setFat(String(macro(1004, "Total lipid (fat)")));
    } catch (error) { setFormError(safeUserError(error, "Could not load food nutrients.")); }
    finally { setFoodSearchLoading(false); }
  }

  function applyFoodShortcut(food: FoodShortcut) {
    setTitle(food.name); setCalories(String(food.calories)); setProtein(String(food.protein));
    setCarbs(String(food.carbs)); setFat(String(food.fat)); setSelectedFood(null); setFoodQuery(""); setFoodResults([]);
  }

  function toggleFoodFavorite(food: FoodShortcut) {
    setFoodShortcuts((items) => items.map((item) => item.id === food.id ? { ...item, favorite: !item.favorite } : item));
  }

  function saveCurrentMealShortcut() {
    const name = title.trim();
    if (name.length < 2) return;
    const item: FoodShortcut = { id: "meal-" + encodeURIComponent(name.toLocaleLowerCase()), name, calories: n(calories), protein: n(protein), carbs: n(carbs), fat: n(fat), favorite: true, source: "custom" };
    setFoodShortcuts((items) => [item, ...items.filter((saved) => saved.id !== item.id)].slice(0,40));
    setMessage("Meal saved to favourites.");
  }

  function changeFoodServings(value: string) {
    setFoodServings(value);
    if (!selectedFood) return;
    const servings = Math.max(0, Number(value) || 0);
    const macro = (id: number, fallback: string) => Math.round(getFoodNutrient(selectedFood, id, fallback) * selectedFood.servingAmount / selectedFood.basisAmount * servings * 10) / 10;
    setCalories(String(Math.round(macro(1008, "Energy"))));
    setProtein(String(macro(1003, "Protein")));
    setCarbs(String(macro(1005, "Carbohydrate, by difference")));
    setFat(String(macro(1004, "Total lipid (fat)")));
  }

  async function saveEntry() {
    if (!title.trim()) {
      setFormError("Add a name for this entry.");
      return;
    }
    const entry: NewEntry = {
      type: kind,
      title: title.trim(),
      date,
      time: time || "12:00",
      detail: [detail.trim(), workoutExercises.length ? "Exercises: " + workoutExercises.map((item) => item.name).join(", ") : ""].filter(Boolean).join(" · "),
      durationMinutes: kind === "Meal" ? 0 : n(duration),
      distanceKm: (kind === "Run" || kind === "Ride" || kind === "Walk") ? n(distance) : 0,
      calories: kind === "Meal" ? n(calories) : 0,
      protein: kind === "Meal" ? n(protein) : 0,
      carbs: kind === "Meal" ? n(carbs) : 0,
      fat: kind === "Meal" ? n(fat) : 0,
      exercises: kind === "Strength" ? n(exercises) : 0,
      nutrientData: kind === "Meal" && selectedFood ? scaleNutrients(selectedFood, n(foodServings)) : {},
      foodSource: kind === "Meal" && selectedFood ? "USDA FoodData Central" : undefined,
      foodFdcId: kind === "Meal" && selectedFood ? selectedFood.fdcId : undefined,
      exerciseLogs: kind === "Strength" ? workoutExercises.map((item) => ({ exerciseId: item.exerciseId, name: item.name, target: item.target, equipment: item.equipment, sets: item.sets.filter((set) => n(set.reps) > 0).map((set) => ({ weightKg: n(set.weight), reps: Math.round(n(set.reps)) })) })) : [],
    };
    try {
      await addEntry(entry);
      setShowForm(false);
      setSection(kind === "Meal" ? "Nutrition" : "Today");
    } catch (error) {
      setFormError(safeUserError(error, "The entry could not be saved."));
    }
  }

  function removeEntry(entry: Entry) {
    Alert.alert("Delete entry?", "This will remove “" + entry.title + "” from your log.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => { void deleteEntry(entry.id).catch(() => Alert.alert("Could not delete entry", "Please try again.")); } },
    ]);
  }

  async function submitAccount() {
    if (accountSubmitting) return;
    if (!email.trim() || !password) { setMessage("Enter your email and password."); return; }
    if (accountMode === "signup" && password.length < 12) { setMessage("Use a password with at least 12 characters."); return; }
    if (accountMode === "signup" && (accountUsername.trim().length < 2 || accountUsername.trim().length > 24)) { setMessage("Choose a username between 2 and 24 characters."); return; }
    if (accountMode === "signup" && (!ageConfirmed || !termsAccepted)) { setMessage("Confirm your age and accept the privacy and community terms to create an account."); return; }
    setAccountSubmitting(true);
    setMessage(accountMode === "signin" ? "Signing in…" : "Creating account…");
    try {
      const ok = accountMode === "signin"
        ? await signIn(email.trim(), password)
        : await signUp(email.trim(), password, accountUsername.trim());
      if (ok && accountMode === "signin") setShowAccount(false);
    } catch (error) {
      setMessage(safeUserError(error, "The account request failed. Check your connection and try again."));
    } finally {
      setAccountSubmitting(false);
    }
  }

  useEffect(() => {
    if (!showAccount || !user || !supabase) { setMfaFactors([]); return; }
    void supabase.auth.mfa.listFactors().then(({ data, error }) => {
      if (!error) setMfaFactors(data.totp.filter((factor) => factor.status === "verified").map((factor) => ({ id: factor.id, friendlyName: factor.friendly_name ?? "Authenticator app" })));
      else setMfaSetupMessage("Could not load two-step sign-in settings. Please try again.");
    });
  }, [showAccount, user?.id]);

  async function startMfaEnrollment() {
    if (!supabase) return;
    setMfaSetupBusy(true); setMfaSetupMessage("");
    try {
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "Glowing Palm Tree" });
      if (error) throw error;
      setMfaEnrollment({ id: data.id, secret: data.totp.secret });
      setMfaSetupCode("");
    } catch { setMfaSetupMessage("Could not start two-step sign-in setup. Please try again."); }
    finally { setMfaSetupBusy(false); }
  }

  async function verifyMfaEnrollment() {
    if (!supabase || !mfaEnrollment || !/^\\d{6,8}$/.test(mfaSetupCode.trim())) return;
    setMfaSetupBusy(true); setMfaSetupMessage("");
    try {
      const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({ factorId: mfaEnrollment.id });
      if (challengeError) throw challengeError;
      const { error } = await supabase.auth.mfa.verify({ factorId: mfaEnrollment.id, challengeId: challenge.id, code: mfaSetupCode.trim() });
      if (error) throw error;
      setMfaEnrollment(null); setMfaSetupCode(""); setMfaSetupMessage("Two-step sign-in is enabled.");
      setMfaCheckedUserId(user?.id ?? null);
      const { data } = await supabase.auth.mfa.listFactors();
      if (data) setMfaFactors(data.totp.filter((factor) => factor.status === "verified").map((factor) => ({ id: factor.id, friendlyName: factor.friendly_name ?? "Authenticator app" })));
    } catch { setMfaSetupMessage("That code could not be verified. Check your authenticator and try again."); }
    finally { setMfaSetupBusy(false); }
  }

  async function removeMfaFactor(factorId: string) {
    if (!supabase) return;
    setMfaSetupBusy(true); setMfaSetupMessage("");
    try {
      const { error } = await supabase.auth.mfa.unenroll({ factorId });
      if (error) throw error;
      setMfaFactors((factors) => factors.filter((factor) => factor.id !== factorId));
      setMfaSetupMessage("Two-step sign-in was removed.");
      await supabase.auth.refreshSession();
      setMfaCheckedUserId(user?.id ?? null);
    } catch { setMfaSetupMessage("Could not remove two-step sign-in. Verify your authenticator and try again."); }
    finally { setMfaSetupBusy(false); }
  }

  async function verifyMfaSignIn() {
    if (!supabase || !/^\\d{6,8}$/.test(mfaGateCode.trim())) return;
    setMfaGateBusy(true); setMfaGateMessage("");
    try {
      const { data: factors, error: factorsError } = await supabase.auth.mfa.listFactors();
      if (factorsError) throw factorsError;
      const factor = factors.totp.find((item) => item.status === "verified");
      if (!factor) throw new Error("No verified authenticator.");
      const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({ factorId: factor.id });
      if (challengeError) throw challengeError;
      const { error } = await supabase.auth.mfa.verify({ factorId: factor.id, challengeId: challenge.id, code: mfaGateCode.trim() });
      if (error) throw error;
      setMfaGateRequired(false); setMfaGateCode(""); setMfaCheckedUserId(user?.id ?? null);
    } catch { setMfaGateMessage("That code could not be verified. Check your authenticator and try again."); }
    finally { setMfaGateBusy(false); }
  }

  async function exportAccountData() {
    setExportingData(true); setAccountDataMessage("");
    try {
      const result = {
        exportedAt: new Date().toISOString(),
        profile: { username: displayedUsername, email: user?.email ?? null },
        trainingEntries: entries,
        savedFoods: foodShortcuts,
      };
      const shareResult = await Share.share({
        title: "Glowing Palm Tree data export",
        message: JSON.stringify(result, null, 2),
      });
      setAccountDataMessage(shareResult.action === Share.dismissedAction ? "Export cancelled." : "Your data is ready to save or share.");
    } catch (error) {
      setAccountDataMessage(safeUserError(error, "Could not export your data."));
    } finally { setExportingData(false); }
  }

  async function deleteAccountAndData() {
    if (!supabase || !user || deleteConfirmText !== "DELETE" || deletingAccount) return;
    setDeletingAccount(true); setAccountDataMessage("");
    try {
      const { error } = await supabase.functions.invoke("account-delete", { body: { confirm: true } });
      if (error) throw error;
      await clearLocalEntries();
      await Promise.all([
        Storage.removeItem("glowingPalmTree.routines.v1"),
        Storage.removeItem("glowingPalmTree.foodShortcuts.v1"),
        Storage.removeItem("glowingPalmTree.foodShortcuts.v1." + user.id),
      ]);
      setShowAccount(false);
      await signOut();
    } catch (error) {
      setAccountDataMessage(safeUserError(error, "Could not delete the account. Please try again."));
      setDeleteConfirmOpen(false); setDeleteConfirmText("");
    } finally { setDeletingAccount(false); }
  }

  async function importLocalData() {
    try {
      await importLocalEntries();
    } catch (error) {
      setMessage(safeUserError(error, "Could not import local entries."));
    }
  }

  function moveDate(days: number) {
    const next = new Date(date + "T12:00:00");
    next.setDate(next.getDate() + days);
    setDate(localDateKey(next));
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.screen}>
        <View style={styles.header}>
          <View style={styles.brandGroup}>
            <Image source={require("./assets/icon.png")} style={styles.brandIcon} accessibilityLabel="Glowing Palm Tree icon" />
            <View>
              <Text style={styles.brand}>Glowing Palm Tree</Text>
              <Text style={styles.headerDate}>{displayDate(date)}</Text>
            </View>
          </View>
          <Pressable style={styles.accountPill} onPress={() => setShowAccount(true)}>
            <Text style={styles.accountPillText}>{user ? "Synced" : "Account"}</Text>
          </Pressable>
        </View>

        <View style={styles.dateBar}>
          <Pressable style={styles.dateArrow} onPress={() => moveDate(-1)}><Text style={styles.arrowText}>‹</Text></Pressable>
          <Text style={styles.dateLabel}>{displayDate(date)}</Text>
          <Pressable style={styles.dateArrow} onPress={() => moveDate(1)}><Text style={styles.arrowText}>›</Text></Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.welcome}>
            <View>
              <Text style={styles.kicker}>{section.toUpperCase()}</Text>
              <Text style={styles.title}>{section === "Today" ? "Your day, in motion." : section === "Training" ? "Training history" : section === "Nutrition" ? "Nutrition log" : section === "Routines" ? "Your workout routines" : "Your progress"}</Text>
            </View>
            <Pressable style={styles.addButton} onPress={() => openForm()}><Text style={styles.addButtonText}>＋ Log</Text></Pressable>
          </View>

          {section !== "Progress" && section !== "Exercises" && section !== "Routines" && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.statsRow}>
            <Stat label="TRAINING" value={minutesLabel(totals.minutes)} sub={workouts.length + " workouts"} color="#e1f1e5" />
            <Stat label="ENERGY IN" value={totals.calories.toLocaleString() + " kcal"} sub={meals.length + " meals"} color="#fff0e3" />
            <Stat label="PROTEIN" value={totals.protein + " g"} sub={totals.carbs + " g carbs · " + totals.fat + " g fat"} color="#eeeafb" />
          </ScrollView>}

          {section === "Routines" ? (
            <RoutineScreen userId={user?.id ?? null} onStart={(routine) => { openForm("Strength"); setTitle(routine.name); setExercises(String(routine.exercises.length)); setWorkoutExercises(routine.exercises.map(item => ({ exerciseId:item.exerciseId,name:item.name,target:item.target,equipment:item.equipment,sets:Array.from({length:item.plannedSets},()=>({weight:"",reps:String(item.plannedReps)})) }))); }} />
          ) : section === "Exercises" ? (
            <View style={styles.exerciseLibrary}>
              <Text style={styles.kicker}>MOVEMENT LIBRARY</Text><Text style={styles.cardTitle}>Find an exercise</Text><Text style={styles.helper}>Watch a demonstration and review the movement cues.</Text>
              <View style={styles.exerciseLibraryPanel}>
                <View style={styles.foodSearchRow}><TextInput style={[styles.input, styles.foodSearchInput]} value={exerciseQuery} onChangeText={(value) => { setExerciseQuery(value); setActiveExerciseDemo(null); }} placeholder="Search exercises" placeholderTextColor="#a1aaa4" autoCapitalize="none" /></View>
                {!!exerciseResults.length && <><Text style={styles.fieldLabel}>EQUIPMENT FILTER</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.exerciseFilterScroll}>{["All equipment",...Array.from(new Set(exerciseResults.map(item=>item.equipment).filter((value): value is string=>Boolean(value))))].map(value=><Pressable key={value} onPress={()=>setExerciseEquipmentFilter(value)} style={[styles.exerciseFilterChip,exerciseEquipmentFilter===value&&styles.exerciseFilterChipActive]}><Text style={styles.exerciseFilterText}>{value}</Text></Pressable>)}</ScrollView><Text style={styles.fieldLabel}>MUSCLE FILTER</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.exerciseFilterScroll}>{["All muscles",...Array.from(new Set(exerciseResults.map(item=>item.target).filter((value): value is string=>Boolean(value))))].map(value=><Pressable key={value} onPress={()=>setExerciseMuscleFilter(value)} style={[styles.exerciseFilterChip,exerciseMuscleFilter===value&&styles.exerciseFilterChipActive]}><Text style={styles.exerciseFilterText}>{value}</Text></Pressable>)}</ScrollView></>}
                {exerciseQuery.trim().length >= 2 && <Text style={styles.foodResultMeta}>{exerciseLoading ? "Searching exercises…" : exerciseResults.length ? "Tap an exercise to view its demo." : "No matches found. Try another name."}</Text>}
                {exerciseResults.filter(item=>(exerciseEquipmentFilter==="All equipment"||item.equipment===exerciseEquipmentFilter)&&(exerciseMuscleFilter==="All muscles"||item.target===exerciseMuscleFilter)).map(item=><Pressable key={item.id} style={styles.foodResult} onPress={()=>void showExerciseDemo(item)}><View style={styles.exerciseMobileThumb}>{item.thumbnail ? <Image source={{uri:item.thumbnail}} style={styles.exerciseThumbImage}/> : <Text style={styles.exerciseThumbFallback}>🏋️</Text>}</View><View style={styles.foodResultCopy}><Text style={styles.foodResultTitle}>{item.name}</Text><Text style={styles.foodResultMeta}>{[(item.primaryMuscles??[]).join(", ")||item.target,item.equipment].filter(Boolean).join(" · ")}</Text></View><Text style={styles.link}>View</Text></Pressable>)}
              </View>
              {activeExerciseDemo && <View style={styles.exerciseLibraryDetail}><Text style={styles.kicker}>EXERCISE DETAILS</Text><Text style={styles.exerciseLibraryTitle}>{activeExerciseDemo.name}</Text><Text style={styles.foodResultMeta}>{[activeExerciseDemo.equipment,activeExerciseDemo.target,activeExerciseDemo.difficulty].filter(Boolean).join(" · ")}</Text>
                {activeExerciseDemo.media.mp4 ? <ExerciseDemoVideo key={activeExerciseDemo.id} uri={activeExerciseDemo.media.mp4}/> : <Text style={styles.foodResultMeta}>A video is not available for this exercise.</Text>}
                <View style={styles.exerciseDetailTabs}>{(["Statistics","History","How to"] as const).map(tab=><Pressable key={tab} onPress={()=>setExerciseDetailTab(tab)} style={[styles.exerciseDetailTab,exerciseDetailTab===tab&&styles.exerciseDetailTabActive]}><Text style={[styles.exerciseFilterText,exerciseDetailTab===tab&&styles.exerciseDetailTabTextActive]}>{tab}</Text></Pressable>)}</View>
                {exerciseDetailTab==="How to" ? <View style={styles.exerciseInstructions}>{activeExerciseDemo.instructions.length ? activeExerciseDemo.instructions.map((step,index)=><Text key={index} style={styles.foodResultMeta}>{index+1}. {step}</Text>) : <Text style={styles.foodResultMeta}>No instructions are available yet.</Text>}{activeExerciseDemo.tips.length>0&&<Text style={styles.exerciseDemoTip}>{activeExerciseDemo.tips.join(" ")}</Text>}</View> : exerciseDetailTab==="Statistics" ? <View style={styles.exerciseInstructions}>{exerciseProgress.sets.length ? <><View style={styles.exerciseStatGrid}><View style={styles.exerciseStatCard}><Text style={styles.exerciseStatLabel}>BEST WEIGHT</Text><Text style={styles.exerciseStatValue}>{exerciseProgress.bestWeightKg ? exerciseProgress.bestWeightKg + " kg" : "Bodyweight"}</Text></View><View style={styles.exerciseStatCard}><Text style={styles.exerciseStatLabel}>EST. 1RM</Text><Text style={styles.exerciseStatValue}>{exerciseProgress.estimatedOneRepMaxKg ? exerciseProgress.estimatedOneRepMaxKg.toFixed(1) + " kg" : "—"}</Text></View><View style={styles.exerciseStatCard}><Text style={styles.exerciseStatLabel}>SETS</Text><Text style={styles.exerciseStatValue}>{exerciseProgress.sets.length}</Text></View></View><Text style={styles.foodResultTitle}>BEST WEIGHT BY SESSION</Text><View style={styles.exerciseWeightChart}>{exerciseProgress.points.slice(-12).map(point=><View key={point.date} style={styles.exerciseWeightColumn}><Text style={styles.exerciseWeightValue}>{point.bestWeightKg || "BW"}</Text><View style={styles.exerciseWeightTrack}><View style={[styles.exerciseWeightFill,{height:Math.max(8,point.bestWeightKg/exerciseChartMax*100)+"%"}]}/></View><Text style={styles.exerciseWeightDate}>{point.date.slice(5)}</Text></View>)}</View></> : <View style={styles.empty}><Text style={styles.emptyTitle}>No set data yet</Text><Text style={styles.emptyText}>Log this exercise with weight and reps to start your statistics.</Text></View>}</View> : <View style={styles.exerciseInstructions}>{exerciseProgress.sessions.length ? exerciseProgress.sessions.map(({entry,exercise})=>{const best=exercise.sets.filter(set=>set.reps>0).reduce((top,set)=>!top||set.weightKg>top.weightKg?set:top,null as ExerciseSet|null);return <View key={entry.id+exercise.exerciseId} style={styles.exerciseHistoryRow}><View style={styles.exerciseHistoryCopy}><Text style={styles.foodResultTitle}>{new Date(entry.date+"T12:00:00").toLocaleDateString(undefined,{day:"numeric",month:"short",year:"numeric"})}</Text><Text style={styles.foodResultMeta}>{entry.title}</Text></View><Text style={styles.exerciseHistoryBest}>{best ? best.weightKg ? best.weightKg+" kg × "+best.reps : "Bodyweight × "+best.reps : "—"}</Text><Text style={styles.foodResultMeta}>{exercise.sets.filter(set=>set.reps>0).length} sets</Text></View>}) : <View style={styles.empty}><Text style={styles.emptyTitle}>No exercise history yet</Text><Text style={styles.emptyText}>Logged sets for this exercise will appear here.</Text></View>}</View>}
              </View>}
              {!activeExerciseDemo && !exerciseQuery && <Text style={styles.emptyText}>Search the library to browse exercise demonstrations.</Text>}
            </View>
          ) : section === "Progress" ? (
            <View style={styles.card}>
              <Text style={styles.kicker}>LAST 7 DAYS</Text>
              <Text style={styles.cardTitle}>Training time</Text>
              <View style={styles.chart}>
                {lastSevenDays.map((day) => <View style={styles.chartColumn} key={day.key}>
                  <Text style={styles.chartValue}>{day.minutes ? minutesLabel(day.minutes) : ""}</Text>
                  <View style={styles.chartTrack}><View style={[styles.chartFill, { height: Math.max(day.minutes ? 8 : 0, day.minutes / maxMinutes * 100) + "%" }]} /></View>
                  <Text style={styles.chartLabel}>{day.label}</Text>
                </View>)}
              </View>
              <Text style={styles.helper}>Log workouts to build your personal training history.</Text>
            </View>
          ) : (
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <View><Text style={styles.kicker}>{section === "Nutrition" ? "MEALS" : section === "Training" ? "WORKOUTS" : "YOUR TIMELINE"}</Text><Text style={styles.cardTitle}>{section === "Today" ? "Today’s log" : section === "Training" ? "Training history" : "Food log"}</Text></View>
                {section === "Today" && <Pressable onPress={() => setSection("Training")}><Text style={styles.link}>History ›</Text></Pressable>}
              </View>
              {loadingEntries ? <Text style={styles.emptyText}>Loading your log…</Text> : visibleEntries.length === 0 ? (
                <View style={styles.empty}>
                  <Text style={styles.emptyEmoji}>✦</Text>
                  <Text style={styles.emptyTitle}>Nothing logged yet</Text>
                  <Text style={styles.emptyText}>Add a workout or meal to start building your log.</Text>
                  <Pressable onPress={() => openForm(section === "Nutrition" ? "Meal" : "Strength")}><Text style={styles.link}>＋ Add your first entry</Text></Pressable>
                </View>
              ) : visibleEntries.map((entry) => (
                <View style={styles.entryRow} key={entry.id}>
                  <View style={styles.entryIcon}><Text style={styles.entryEmoji}>{kindEmoji[entry.type]}</Text></View>
                  <View style={styles.entryCopy}>
                    <View style={styles.entryTitleRow}><Text style={styles.entryTitle} numberOfLines={1}>{entry.title}</Text><Text style={styles.entryType}>{entry.type}</Text></View>
                    <Text style={styles.entryDetail} numberOfLines={2}>{entry.detail || [
                      entry.durationMinutes ? minutesLabel(entry.durationMinutes) : "",
                      entry.distanceKm ? entry.distanceKm + " km" : "",
                      entry.calories ? entry.calories + " kcal" : "",
                      entry.exercises ? entry.exercises + " exercises" : "",
                    ].filter(Boolean).join(" · ") || "Logged"}{section === "Training" ? " · " + displayDate(entry.date) : ""}</Text>
                    {entry.foodSource && <Text style={styles.foodResultMeta}>USDA FoodData Central · {Object.entries(entry.nutrientData ?? {}).filter(([name]) => !/^(energy|protein|carbohydrate, by difference|total lipid \(fat\))/i.test(name)).slice(0, 5).map(([name,value]) => name.split(" (")[0] + " " + value).join(" · ")}</Text>}
                  </View>
                  <Pressable style={styles.deleteButton} onPress={() => removeEntry(entry)}><Text style={styles.deleteText}>×</Text></Pressable>
                </View>
              ))}
              <Pressable style={styles.inlineAdd} onPress={() => openForm(section === "Nutrition" ? "Meal" : "Strength")}><Text style={styles.link}>＋ Add entry</Text></Pressable>
            </View>
          )}

          {section !== "Training" && section !== "Progress" && <View style={styles.card}>
            <View style={styles.cardHeader}><View><Text style={styles.kicker}>FUEL & RECOVER</Text><Text style={styles.cardTitle}>Nutrition</Text></View><Text style={styles.foodTotal}>{totals.calories.toLocaleString()} kcal</Text></View>
            <Macro label="Protein" value={totals.protein} color="#62a77b" />
            <Macro label="Carbs" value={totals.carbs} color="#e1a15e" />
            <Macro label="Fat" value={totals.fat} color="#8b7bbb" />
            {!!Object.keys(micronutrientTotals).length && <View style={styles.microTotals}><Text style={styles.foodResultTitle}>Micronutrient totals</Text>{Object.entries(micronutrientTotals).sort(([a],[b]) => a.localeCompare(b)).map(([name,value]) => <Text key={name} style={styles.foodResultMeta}>{name}: {Math.round(value * 100) / 100}</Text>)}</View>}
            <Pressable style={styles.inlineAdd} onPress={() => openForm("Meal")}><Text style={styles.link}>＋ Log food</Text></Pressable>
          </View>}
          <Text style={styles.syncNote}>{message || (user ? "Synced to your account" : "Saved on this phone · sign in to sync with PC")}</Text>
        </ScrollView>

        <View style={styles.tabBar}>
          {(["Today", "Training", "Routines", "Exercises", "Nutrition", "Progress"] as Section[]).map((tab) => <Pressable key={tab} style={styles.tab} onPress={() => setSection(tab)}>
            <Text style={[styles.tabIcon, section === tab && styles.tabActive]}>{tab === "Today" ? "◫" : tab === "Training" ? "⌁" : tab === "Exercises" ? "🏋" : tab === "Routines" ? "▤" : tab === "Nutrition" ? "◉" : "▥"}</Text>
            <Text style={[styles.tabText, section === tab && styles.tabActive]}>{tab}</Text>
          </Pressable>)}
        </View>
      </View>

      <Modal visible={showForm} transparent animationType="slide" onRequestClose={() => setShowForm(false)}>
        <KeyboardAvoidingView style={styles.modalShade} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}><View><Text style={styles.kicker}>QUICK LOG</Text><Text style={styles.modalTitle}>Add to your day</Text></View><Pressable onPress={() => setShowForm(false)}><Text style={styles.close}>×</Text></Pressable></View>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <Text style={styles.fieldLabel}>TYPE</Text>
              <View style={styles.kindList}>{kinds.map((item) => <Pressable key={item} onPress={() => setKind(item)} style={[styles.kindChip, kind === item && styles.kindChipActive]}><Text style={styles.kindEmoji}>{kindEmoji[item]}</Text><Text style={[styles.kindText, kind === item && styles.kindTextActive]}>{item}</Text></Pressable>)}</View>
              <Field label="NAME" value={title} onChangeText={setTitle} placeholder={kind === "Meal" ? "Breakfast" : "Workout name"} />
              <Field label="TIME" value={time} onChangeText={setTime} placeholder="12:00" />
              {kind !== "Meal" && <>
                <Field label="DURATION (MINUTES)" value={duration} onChangeText={setDuration} placeholder="45" keyboardType="numeric" />
                {["Run", "Ride", "Walk"].includes(kind) ? <Field label="DISTANCE (KM)" value={distance} onChangeText={setDistance} placeholder="5.0" keyboardType="decimal-pad" /> : <Field label="EXERCISES" value={exercises} onChangeText={setExercises} placeholder="6" keyboardType="numeric" />}
              </>}
              {kind === "Strength" && <View style={styles.exerciseDemoPicker}>
                <Text style={styles.fieldLabel}>EXERCISE DEMONSTRATIONS</Text>
                <TextInput style={styles.input} value={exerciseQuery} onChangeText={(value) => { setExerciseQuery(value); setActiveExerciseDemo(null); }} placeholder="Search exercises, e.g. bench press" placeholderTextColor="#a1aaa4" autoCapitalize="none" />
                {exerciseQuery.trim().length >= 2 && <Text style={styles.foodResultMeta}>{exerciseLoading ? "Loading exercise…" : exerciseResults.length ? "Choose an exercise to view its demonstration." : "No matches found. Try another name."}</Text>}
                {exerciseResults.map((item) => <Pressable key={item.id} style={styles.foodResult} onPress={() => void showExerciseDemo(item)}><View style={styles.foodResultCopy}><Text style={styles.foodResultTitle}>{item.name}</Text><Text style={styles.foodResultMeta}>{[item.target, item.equipment, item.difficulty].filter(Boolean).join(" · ")}</Text></View><Text style={styles.link}>View</Text></Pressable>)}
                {activeExerciseDemo && <View style={styles.exerciseDemoDetail}>
                  <Text style={styles.foodResultTitle}>{activeExerciseDemo.name}</Text>
                  <Text style={styles.foodResultMeta}>{[activeExerciseDemo.target, activeExerciseDemo.equipment, activeExerciseDemo.difficulty].filter(Boolean).join(" · ")}</Text>
                  {activeExerciseDemo.media.mp4 ? <ExerciseDemoVideo key={activeExerciseDemo.id} uri={activeExerciseDemo.media.mp4} /> : <Text style={styles.foodResultMeta}>A video is not available for this exercise.</Text>}
                  {activeExerciseDemo.instructions.map((step, index) => <Text key={index} style={styles.foodResultMeta}>{index + 1}. {step}</Text>)}
                  {activeExerciseDemo.tips.length > 0 && <Text style={styles.exerciseDemoTip}>{activeExerciseDemo.tips.join(" ")}</Text>}
                  <Pressable style={styles.foodSearchButton} onPress={startWorkoutWithExercise}><Text style={styles.foodSearchButtonText}>Log this exercise</Text></Pressable>
                </View>}
                {!!workoutExercises.length && <View style={styles.exerciseWorkoutList}><Text style={styles.foodResultTitle}>IN THIS WORKOUT</Text>{workoutExercises.map(item=><View key={item.exerciseId} style={styles.workoutExerciseCard}><View style={styles.exerciseWorkoutRow}><Text style={styles.foodResultTitle}>{item.name}</Text><Pressable onPress={()=>removeExerciseFromWorkout(item.exerciseId)}><Text style={styles.link}>Remove</Text></Pressable></View><View style={styles.workoutSetHeader}><Text style={styles.workoutSetHeaderText}>SET</Text><Text style={styles.workoutSetHeaderText}>WEIGHT (KG)</Text><Text style={styles.workoutSetHeaderText}>REPS</Text></View>{item.sets.map((set,index)=><View key={index} style={styles.workoutSetRow}><Text style={styles.workoutSetNumber}>{index+1}</Text><TextInput style={styles.workoutSetInput} value={set.weight} onChangeText={value=>updateWorkoutSet(item.exerciseId,index,"weight",value)} placeholder="0" placeholderTextColor="#a1aaa4" keyboardType="decimal-pad"/><TextInput style={styles.workoutSetInput} value={set.reps} onChangeText={value=>updateWorkoutSet(item.exerciseId,index,"reps",value)} placeholder="8" placeholderTextColor="#a1aaa4" keyboardType="number-pad"/><Pressable onPress={()=>removeWorkoutSet(item.exerciseId,index)} disabled={item.sets.length===1}><Text style={styles.removeWorkoutSet}>×</Text></Pressable></View>)}<Pressable style={styles.addWorkoutSet} onPress={()=>addWorkoutSet(item.exerciseId)}><Text style={styles.link}>＋ Add set</Text></Pressable><Pressable style={styles.addWorkoutSet} onPress={()=>setRestTimerSeconds(90)} accessibilityRole="button" accessibilityLabel="Start a 90 second rest timer"><Text style={styles.link}>Start 90-second rest</Text></Pressable></View>)}</View>}
                {restTimerSeconds > 0 && <View style={styles.mfaMobilePanel} accessibilityLiveRegion="polite"><Text style={styles.noticeTitle}>Rest timer · {Math.floor(restTimerSeconds / 60)}:{String(restTimerSeconds % 60).padStart(2, "0")}</Text><Pressable style={styles.signOutButton} onPress={() => setRestTimerSeconds(0)}><Text style={styles.signOutText}>Stop timer</Text></Pressable></View>}
                {restTimerSeconds === 0 && kind === "Strength" && workoutExercises.length > 0 && <Text style={styles.foodResultMeta} accessibilityLiveRegion="polite">Rest timer ready</Text>}
                <Text style={styles.foodAttribution}>Demonstrations and instructions by WorkoutX.</Text>
              </View>}
              {kind === "Meal" && <View style={styles.foodPicker}>
                {!!foodShortcuts.filter((food) => food.favorite).length && <View style={styles.foodShortcutGroup}><Text style={styles.fieldLabel}>FAVOURITES</Text>{foodShortcuts.filter((food) => food.favorite).slice(0,5).map((food) => <View key={food.id} style={styles.foodShortcutRow}><Pressable style={styles.foodShortcutButton} onPress={() => applyFoodShortcut(food)}><Text style={styles.foodResultTitle}>{food.name}</Text><Text style={styles.foodResultMeta}>{food.calories} kcal</Text></Pressable><Pressable onPress={() => toggleFoodFavorite(food)} accessibilityLabel="Remove from favourites"><Text style={styles.favoriteStar}>★</Text></Pressable></View>)}</View>}
                {!!foodShortcuts.length && <View style={styles.foodShortcutGroup}><Text style={styles.fieldLabel}>RECENT FOODS</Text>{foodShortcuts.slice(0,4).map((food) => <View key={food.id} style={styles.foodShortcutRow}><Pressable style={styles.foodShortcutButton} onPress={() => applyFoodShortcut(food)}><Text style={styles.foodResultTitle}>{food.name}</Text><Text style={styles.foodResultMeta}>{food.calories} kcal</Text></Pressable><Pressable onPress={() => toggleFoodFavorite(food)} accessibilityLabel={food.favorite ? "Remove from favourites" : "Add to favourites"}><Text style={styles.favoriteStar}>{food.favorite ? "★" : "☆"}</Text></Pressable></View>)}</View>}
                <Text style={styles.fieldLabel}>SEARCH USDA FOODDATA CENTRAL</Text>
                <View style={styles.foodSearchRow}>
                  <TextInput style={[styles.input, styles.foodSearchInput]} value={foodQuery} onChangeText={setFoodQuery} placeholder="Start typing, e.g. oats" placeholderTextColor="#a1aaa4" onSubmitEditing={() => void searchFoodDatabase()} autoCapitalize="none" />
                </View>
                {!selectedFood && foodQuery.trim().length >= 2 && <Text style={styles.foodResultMeta}>{foodSearchLoading ? "Searching USDA foods…" : foodResults.length ? "Tap a food to fill in its nutrition." : "No matches yet. Try another spelling."}</Text>}
                {foodResults.map((food) => <Pressable key={food.fdcId} style={styles.foodResult} onPress={() => void chooseFood(food)}><View style={styles.foodResultCopy}><Text style={styles.foodResultTitle}>{food.description}</Text><Text style={styles.foodResultMeta}>{food.dataType}{food.brandOwner ? " · " + food.brandOwner : ""}</Text></View><Text style={styles.foodCalories}>{food.caloriesPer100g == null ? "—" : Math.round(food.caloriesPer100g)} kcal/100 g</Text></Pressable>)}
                {selectedFood && <View style={styles.foodSelected}><Text style={styles.foodResultTitle}>{selectedFood.description}</Text><Text style={styles.foodResultMeta}>USDA {selectedFood.dataType} · serving {selectedFood.servingAmount} {selectedFood.servingUnit}</Text><Field label="SERVINGS" value={foodServings} onChangeText={changeFoodServings} placeholder="1" keyboardType="decimal-pad" /><Text style={styles.foodResultMeta}>Available micronutrients for this serving</Text>{Object.entries(scaleNutrients(selectedFood, n(foodServings))).filter(([name]) => !/^(energy|protein|carbohydrate, by difference|total lipid \\(fat\\))/i.test(name)).slice(0, 8).map(([name,value]) => <Text key={name} style={styles.foodResultMeta}>{name}: {value}</Text>)}</View>}
                <Text style={styles.foodAttribution}>Food composition data from USDA FoodData Central.</Text>
              </View>}
              {kind === "Meal" && <>
                <Pressable style={styles.signOutButton} disabled={title.trim().length < 2} onPress={saveCurrentMealShortcut}><Text style={styles.signOutText}>Save this meal for later</Text></Pressable>
                <Field label="CALORIES (KCAL)" value={calories} onChangeText={setCalories} placeholder="450" keyboardType="numeric" />
                <View style={styles.nutrientRow}>
                  <Field label="PROTEIN (G)" value={protein} onChangeText={setProtein} placeholder="25" keyboardType="decimal-pad" />
                  <Field label="CARBS (G)" value={carbs} onChangeText={setCarbs} placeholder="40" keyboardType="decimal-pad" />
                  <Field label="FAT (G)" value={fat} onChangeText={setFat} placeholder="15" keyboardType="decimal-pad" />
                </View>
              </>}
              <Field label="NOTES (OPTIONAL)" value={detail} onChangeText={setDetail} placeholder="Add useful details" multiline />
              {!!formError && <Text style={styles.errorText}>{formError}</Text>}
              <Pressable style={styles.saveButton} onPress={() => void saveEntry()}><Text style={styles.saveText}>Save entry</Text></Pressable>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={showAccount} transparent animationType="fade" onRequestClose={() => setShowAccount(false)}>
        <View style={styles.modalShade}><View style={styles.accountCard}>
          <View style={styles.modalHeader}><View><Text style={styles.kicker}>PHONE + PC</Text><Text style={styles.modalTitle}>Account & sync</Text></View><Pressable onPress={() => setShowAccount(false)} accessibilityLabel="Close account settings"><Text style={styles.close}>×</Text></Pressable></View>
          <ScrollView style={{ maxHeight: "82%" }} keyboardShouldPersistTaps="handled">
          {!isSupabaseConfigured ? <View style={styles.notice}><Text style={styles.noticeTitle}>Local mode is active</Text><Text style={styles.noticeText}>Entries save on this phone. Add your Supabase project settings to enable shared accounts and sync.</Text></View>
          : user ? <View style={styles.notice}><View style={styles.profileRow}>{profileAvatarUrl ? <Image source={{ uri: profileAvatarUrl }} style={styles.profileImage} /> : <View style={styles.profileFallback}><Text style={styles.profileFallbackText}>{displayedUsername.slice(0, 1).toUpperCase()}</Text></View>}<View><Text style={styles.noticeTitle}>{displayedUsername}</Text><Text style={styles.noticeText}>Synced account</Text></View></View><Text style={styles.noticeText}>Local phone entries stay here until you import them.</Text>{!!message && <Text style={styles.errorText}>{message}</Text>}{localEntriesCount > 0 && <Pressable style={styles.signOutButton} onPress={() => void importLocalData()}><Text style={styles.signOutText}>Import {localEntriesCount} local entr{localEntriesCount === 1 ? "y" : "ies"}</Text></Pressable>}<View style={styles.mfaMobilePanel}><Text style={styles.noticeTitle}>Two-step sign-in</Text><Text style={styles.noticeText}>Protect this account with an authenticator app. This is enforced on your phone and PC after setup.</Text>{!mfaFactors.length && !mfaEnrollment && <Pressable style={styles.signOutButton} disabled={mfaSetupBusy} onPress={() => void startMfaEnrollment()}><Text style={styles.signOutText}>{mfaSetupBusy ? "Setting up…" : "Set up authenticator"}</Text></Pressable>}{mfaFactors.map((factor) => <View key={factor.id} style={styles.mfaMobileRow}><Text style={styles.noticeText}>{factor.friendlyName} · Enabled</Text><Pressable style={styles.signOutButton} disabled={mfaSetupBusy} onPress={() => void removeMfaFactor(factor.id)}><Text style={styles.signOutText}>Remove</Text></Pressable></View>)}{mfaEnrollment && <View style={styles.mfaMobilePanel}><Text style={styles.noticeText}>In your authenticator app, choose manual setup and enter this key:</Text><Text selectable style={styles.mfaSecret}>{mfaEnrollment.secret}</Text><TextInput style={styles.input} keyboardType="number-pad" textContentType="oneTimeCode" value={mfaSetupCode} onChangeText={(value) => setMfaSetupCode(value.replace(/\\D/g, "").slice(0,8))} placeholder="Authenticator code" /><Pressable style={styles.saveButton} disabled={mfaSetupBusy || mfaSetupCode.length < 6} onPress={() => void verifyMfaEnrollment()}><Text style={styles.saveText}>{mfaSetupBusy ? "Verifying…" : "Verify and enable"}</Text></Pressable><Pressable style={styles.signOutButton} disabled={mfaSetupBusy} onPress={() => {setMfaEnrollment(null);setMfaSetupCode("");}}><Text style={styles.signOutText}>Cancel setup</Text></Pressable></View>}{!!mfaSetupMessage && <Text style={styles.errorText}>{mfaSetupMessage}</Text>}</View>
            <View style={styles.mfaMobilePanel}><Text style={styles.noticeTitle}>Your data</Text><Text style={styles.noticeText}>Export a copy of your training log and saved foods, or permanently delete your account and synced data.</Text><Pressable style={styles.signOutButton} disabled={exportingData} onPress={() => void exportAccountData()}><Text style={styles.signOutText}>{exportingData ? "Preparing export…" : "Export my data"}</Text></Pressable>{!!accountDataMessage && <Text style={styles.errorText} accessibilityRole="alert">{accountDataMessage}</Text>}</View>
            <View style={styles.mfaMobilePanel}><Text style={styles.noticeTitle}>Delete account</Text>{!deleteConfirmOpen ? <Pressable style={styles.signOutButton} onPress={() => {setDeleteConfirmOpen(true);setDeleteConfirmText("");setAccountDataMessage("");}}><Text style={styles.signOutText}>Start account deletion</Text></Pressable> : <><Text style={styles.noticeText}>This permanently deletes your account and synced data. Type DELETE to confirm.</Text><TextInput style={styles.input} value={deleteConfirmText} onChangeText={setDeleteConfirmText} autoCapitalize="characters" autoCorrect={false} placeholder="Type DELETE" accessibilityLabel="Type DELETE to confirm account deletion" /><Pressable style={styles.saveButton} disabled={deleteConfirmText !== "DELETE" || deletingAccount} onPress={() => void deleteAccountAndData()}><Text style={styles.saveText}>{deletingAccount ? "Deleting…" : "Permanently delete"}</Text></Pressable><Pressable style={styles.signOutButton} disabled={deletingAccount} onPress={() => {setDeleteConfirmOpen(false);setDeleteConfirmText("");}}><Text style={styles.signOutText}>Cancel</Text></Pressable></>}</View>
            <Pressable style={styles.signOutButton} onPress={() => void signOut()}><Text style={styles.signOutText}>Sign out</Text></Pressable></View>
          : <View>
            <View style={styles.modeTabs}><Pressable onPress={() => setAccountMode("signin")} style={[styles.modeTab, accountMode === "signin" && styles.modeSelected]}><Text style={styles.modeText}>Sign in</Text></Pressable><Pressable onPress={() => setAccountMode("signup")} style={[styles.modeTab, accountMode === "signup" && styles.modeSelected]}><Text style={styles.modeText}>Create account</Text></Pressable></View>
            <Field label="EMAIL" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" />
            <Field label="PASSWORD" value={password} onChangeText={setPassword} placeholder="At least 8 characters" secureTextEntry />
            {accountMode === "signup" && <><Field label="USERNAME" value={accountUsername} onChangeText={setAccountUsername} placeholder="Choose a username" autoCapitalize="none" /><Text style={styles.helper}>You can add a profile picture later; it’s optional.</Text><Pressable style={styles.consentRow} accessibilityRole="checkbox" accessibilityState={{ checked: ageConfirmed }} onPress={() => setAgeConfirmed((value) => !value)}><Text style={styles.consentMark}>{ageConfirmed ? "✓" : "○"}</Text><Text style={styles.helper}>{legal.ageCheck}</Text></Pressable><Pressable style={styles.consentRow} accessibilityRole="checkbox" accessibilityState={{ checked: termsAccepted }} onPress={() => setTermsAccepted((value) => !value)}><Text style={styles.consentMark}>{termsAccepted ? "✓" : "○"}</Text><Text style={styles.helper}>{legal.termsCheck}</Text></Pressable></>}
            {!!message && <Text style={styles.errorText}>{message}</Text>}
            <Text style={styles.helper}>Use the same account on your phone and PC.</Text>
            <Pressable style={[styles.saveButton, accountSubmitting && { opacity: 0.7 }]} disabled={accountSubmitting} onPress={() => void submitAccount()}><Text style={styles.saveText}>{accountSubmitting ? (accountMode === "signin" ? "Signing in…" : "Creating account…") : accountMode === "signin" ? "Sign in" : "Create account"}</Text></Pressable>
          </View>}
          <View style={styles.legalPanel}>
            <Text style={styles.noticeTitle}>{legal.privacy} · {legal.terms}</Text>
            {legal.privacySections.map((item) => <View key={item.heading} style={styles.legalSection}><Text style={styles.legalHeading}>{item.heading}</Text><Text style={styles.noticeText}>{item.body}</Text></View>)}
            {legal.termsSections.map((item) => <View key={item.heading} style={styles.legalSection}><Text style={styles.legalHeading}>{item.heading}</Text><Text style={styles.noticeText}>{item.body}</Text></View>)}
            <Pressable onPress={() => void Linking.openURL("mailto:vitorandrade0926@gmail.com?subject=Glowing%20Palm%20Tree%20privacy%20or%20account%20question")} accessibilityRole="link"><Text style={styles.legalLink}>{legal.support}: vitorandrade0926@gmail.com</Text></Pressable>
            {user && <Pressable onPress={() => void Linking.openURL("mailto:vitorandrade0926@gmail.com?subject=Account%20and%20data%20deletion%20request")} accessibilityRole="link"><Text style={styles.legalLink}>{legal.deleteRequest}</Text></Pressable>}
            <Text style={styles.noticeText}>{legal.healthNote}</Text>
          </View>
          </ScrollView>
        </View></View>
      </Modal>
      <Modal visible={!!user && (mfaCheckedUserId !== user.id || mfaGateRequired || !!mfaGateMessage)} transparent animationType="fade" onRequestClose={() => void signOut()}>
        <View style={styles.modalShade}><View style={styles.accountCard}>
          <Text style={styles.kicker}>ACCOUNT SECURITY</Text>
          <Text style={styles.modalTitle}>{mfaGateRequired ? "Verify it’s you" : "Checking account security…"}</Text>
          {mfaGateRequired ? <><Text style={styles.helper}>Enter the code from your authenticator app to continue.</Text><TextInput style={styles.input} keyboardType="number-pad" textContentType="oneTimeCode" value={mfaGateCode} onChangeText={(value) => setMfaGateCode(value.replace(/\\D/g, "").slice(0,8))} placeholder="Authenticator code" /><Pressable style={styles.saveButton} disabled={mfaGateBusy || mfaGateCode.length < 6} onPress={() => void verifyMfaSignIn()}><Text style={styles.saveText}>{mfaGateBusy ? "Verifying…" : "Verify and continue"}</Text></Pressable></> : <Text style={styles.helper}>Checking your sign-in security before loading account data.</Text>}
          {!!mfaGateMessage && <View><Text style={styles.errorText}>{mfaGateMessage}</Text><Pressable onPress={() => {setMfaCheckedUserId(null);setMfaGateMessage("");setMfaCheckRetry((value) => value + 1);}}><Text style={styles.legalLink}>Retry security check</Text></Pressable></View>}
          <Pressable style={styles.signOutButton} onPress={() => void signOut()}><Text style={styles.signOutText}>Sign out</Text></Pressable>
        </View></View>
      </Modal>
    </SafeAreaView>
  );
}

function ExerciseDemoVideo({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = true;
    instance.muted = true;
    instance.play();
  });
  return <VideoView style={styles.exerciseVideo} player={player} nativeControls contentFit="contain" />;
}

function Stat({ label, value, sub, color }: { label: string; value: string; sub: string; color: string }) {
  return <View style={styles.statCard}><View style={[styles.statIcon, { backgroundColor: color }]}><Text>•</Text></View><Text style={styles.statLabel}>{label}</Text><Text style={styles.statValue}>{value}</Text><Text style={styles.statSub}>{sub}</Text></View>;
}
function Macro({ label, value, color }: { label: string; value: number; color: string }) {
  return <View style={styles.macroRow}><Text style={styles.macroLabel}>{label}</Text><Text style={styles.macroValue}>{value} g</Text><View style={styles.macroTrack}><View style={[styles.macroFill, { width: Math.min(value, 100) + "%", backgroundColor: color }]} /></View></View>;
}
function Field(props: { label: string; value: string; onChangeText: (value: string) => void; placeholder?: string; keyboardType?: "default" | "numeric" | "decimal-pad" | "email-address"; autoCapitalize?: "none" | "sentences"; secureTextEntry?: boolean; multiline?: boolean }) {
  return <View style={styles.field}><Text style={styles.fieldLabel}>{props.label}</Text><TextInput
    style={[styles.input, props.multiline && styles.multiline]}
    value={props.value} onChangeText={props.onChangeText} placeholder={props.placeholder}
    placeholderTextColor="#a1aaa4" keyboardType={props.keyboardType ?? "default"}
    autoCapitalize={props.autoCapitalize} secureTextEntry={props.secureTextEntry}
    multiline={props.multiline} textAlignVertical={props.multiline ? "top" : "center"}
  /></View>;
}

const styles = StyleSheet.create({
  routineBuilder: { marginTop: 16, paddingTop: 14, borderTopWidth: 1, borderTopColor: "#edf0eb", gap: 9 },
  routinePlanRow: { flexDirection: "row", alignItems: "center", gap: 7, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#eff1ed" },
  routineNumberInput: { width: 42, height: 38, borderWidth: 1, borderColor: "#e5e9e3", borderRadius: 8, textAlign: "center", color: "#34443e", backgroundColor: "#fff" },
  routineActions: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 12 },
  routineCard: { marginTop: 12, padding: 14, borderWidth: 1, borderColor: "#e8ede7", borderRadius: 12, gap: 7, backgroundColor: "#fbfcfa" },

  safe: { flex: 1, backgroundColor: "#f5f4ef" },
  screen: { flex: 1, backgroundColor: "#f5f4ef" },
  header: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 15, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  brandGroup: { flexDirection: "row", alignItems: "center", gap: 9 },
  brandIcon: { width: 34, height: 34, borderRadius: 9 },
  brand: { fontSize: 17, fontWeight: "800", color: "#183d35", letterSpacing: -0.3 },
  brandDot: { color: "#64b887" },
  headerDate: { fontSize: 11, color: "#85918b", marginTop: 3 },
  accountPill: { paddingHorizontal: 13, paddingVertical: 9, backgroundColor: "#e5f1e7", borderRadius: 18 },
  accountPillText: { color: "#39754f", fontSize: 11, fontWeight: "700" },
  dateBar: { backgroundColor: "#fff", borderTopWidth: 1, borderBottomWidth: 1, borderColor: "#eceee8", flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, height: 45 },
  dateArrow: { height: 32, width: 32, alignItems: "center", justifyContent: "center" },
  arrowText: { fontSize: 26, lineHeight: 28, color: "#718078" },
  dateLabel: { fontSize: 12, fontWeight: "600", color: "#4b5e53" },
  content: { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 20, gap: 14 },
  welcome: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 1 },
  kicker: { fontSize: 9, fontWeight: "800", letterSpacing: 1.1, color: "#89938e", marginBottom: 5 },
  title: { fontSize: 21, fontWeight: "800", color: "#233c34", letterSpacing: -0.5 },
  addButton: { backgroundColor: "#287451", borderRadius: 10, paddingHorizontal: 13, paddingVertical: 10 },
  addButtonText: { color: "#fff", fontSize: 12, fontWeight: "700" },
  statsRow: { gap: 10, paddingRight: 8 },
  statCard: { width: 145, minHeight: 120, backgroundColor: "#fff", borderRadius: 13, padding: 14, borderWidth: 1, borderColor: "#edeee9" },
  statIcon: { width: 25, height: 25, borderRadius: 8, justifyContent: "center", alignItems: "center", marginBottom: 8 },
  statLabel: { fontSize: 8, color: "#89938e", letterSpacing: 0.8, fontWeight: "800" },
  statValue: { fontSize: 19, color: "#263a33", fontWeight: "800", marginTop: 7 },
  statSub: { fontSize: 9, color: "#849089", marginTop: 3 },
  card: { backgroundColor: "#fff", borderRadius: 14, padding: 17, borderWidth: 1, borderColor: "#edeee9" },
  cardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 10 },
  cardTitle: { fontSize: 16, fontWeight: "800", color: "#253c34" },
  link: { fontSize: 11, fontWeight: "700", color: "#498064" },
  entryRow: { minHeight: 63, flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderBottomColor: "#f0f1ed", gap: 10 },
  entryIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: "#eff5ef", justifyContent: "center", alignItems: "center" },
  entryEmoji: { fontSize: 16 },
  entryCopy: { flex: 1 },
  entryTitleRow: { flexDirection: "row", alignItems: "center", gap: 7 },
  entryTitle: { fontSize: 12, fontWeight: "700", color: "#34443e", flexShrink: 1 },
  entryType: { fontSize: 8, color: "#7f8983", backgroundColor: "#f4f5f2", paddingHorizontal: 6, paddingVertical: 3, borderRadius: 5 },
  entryDetail: { fontSize: 9, color: "#89938d", marginTop: 4 },
  deleteButton: { width: 28, height: 34, alignItems: "center", justifyContent: "center" },
  deleteText: { color: "#9aa39d", fontSize: 22 },
  inlineAdd: { alignItems: "center", paddingTop: 13 },
  empty: { alignItems: "center", paddingVertical: 28, gap: 7 },
  emptyEmoji: { fontSize: 22, color: "#63a880" },
  emptyTitle: { fontSize: 13, fontWeight: "700", color: "#394b43" },
  emptyText: { color: "#8a958e", fontSize: 10, lineHeight: 15, textAlign: "center" },
  foodTotal: { color: "#498064", fontSize: 12, fontWeight: "700" },
  foodShortcutGroup: { gap: 6, marginBottom: 8 }, foodShortcutRow: { flexDirection: "row", alignItems: "center", gap: 8, padding: 8, borderWidth: 1, borderColor: "#e1e6e0", borderRadius: 9 }, foodShortcutButton: { flex: 1, gap: 3 }, favoriteStar: { color: "#a47719", fontSize: 20, paddingHorizontal: 8 },
  foodPicker: { marginBottom: 10, padding: 11, backgroundColor: "#f7f9f6", borderRadius: 10 },
  exerciseLibrary: { gap: 8, padding: 14, backgroundColor: "#fff", borderRadius: 14, borderWidth: 1, borderColor: "#edeee9" },
  exerciseMobileThumb: { width: 40, height: 40, borderRadius: 8, backgroundColor: "#eaf3eb", alignItems: "center", justifyContent: "center", overflow: "hidden" }, exerciseThumbImage: { width: "100%", height: "100%" }, exerciseThumbFallback: { fontSize: 17 },
  exerciseStatGrid: { flexDirection: "row", gap: 6, marginBottom: 8 }, exerciseStatCard: { flex: 1, minHeight: 65, padding: 8, backgroundColor: "#f6f8f5", borderRadius: 8, borderWidth: 1, borderColor: "#e8eee8" }, exerciseStatLabel: { fontSize: 7, color: "#85918b", fontWeight: "800" }, exerciseStatValue: { fontSize: 11, color: "#2d4d3d", fontWeight: "800", marginTop: 7 },
  exerciseWeightChart: { height: 140, flexDirection: "row", alignItems: "flex-end", gap: 7, paddingTop: 10, borderBottomWidth: 1, borderBottomColor: "#e8eee8" }, exerciseWeightColumn: { flex: 1, height: "100%", alignItems: "center", justifyContent: "flex-end", gap: 5 }, exerciseWeightValue: { fontSize: 7, color: "#829087" }, exerciseWeightTrack: { height: "76%", width: "58%", justifyContent: "flex-end", backgroundColor: "#f0f3ef", borderRadius: 5, overflow: "hidden" }, exerciseWeightFill: { width: "100%", backgroundColor: "#69b98a", borderRadius: 5 }, exerciseWeightDate: { fontSize: 7, color: "#829087" },
  exerciseHistoryRow: { flexDirection: "row", alignItems: "center", gap: 7, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: "#edf0ea" }, exerciseHistoryCopy: { flex: 1 }, exerciseHistoryBest: { color: "#39754f", fontSize: 9, fontWeight: "700" },
  workoutExerciseCard: { padding: 9, borderWidth: 1, borderColor: "#e8eee8", borderRadius: 9, backgroundColor: "#fff", gap: 5 }, workoutSetHeader: { flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 7 }, workoutSetHeaderText: { flex: 1, fontSize: 7, color: "#89938e", fontWeight: "800" }, workoutSetRow: { flexDirection: "row", alignItems: "center", gap: 7 }, workoutSetNumber: { width: 18, fontSize: 9, color: "#718078" }, workoutSetInput: { flex: 1, minWidth: 0, height: 34, borderWidth: 1, borderColor: "#e1e6e0", borderRadius: 6, paddingHorizontal: 7, color: "#34443e", fontSize: 10 }, removeWorkoutSet: { width: 18, fontSize: 17, color: "#478260", textAlign: "center" }, addWorkoutSet: { alignSelf: "flex-start", paddingVertical: 5 },
  exerciseLibraryPanel: { marginTop: 9, padding: 10, backgroundColor: "#f7f9f6", borderRadius: 10, gap: 6 },
  exerciseLibraryDetail: { marginTop: 12, padding: 13, backgroundColor: "#fff", borderRadius: 12, borderWidth: 1, borderColor: "#edeee9", gap: 8 },
  exerciseLibraryTitle: { fontSize: 18, fontWeight: "800", color: "#253c34" },
  exerciseFilterScroll: { gap: 6, paddingBottom: 5 }, exerciseFilterChip: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: 14, backgroundColor: "#edf0eb" }, exerciseFilterChipActive: { backgroundColor: "#dcefe1" }, exerciseFilterText: { fontSize: 9, color: "#68756e" },
  exerciseDetailTabs: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: "#e7ebe5", gap: 5 }, exerciseDetailTab: { paddingVertical: 8, paddingHorizontal: 9, borderBottomWidth: 2, borderBottomColor: "transparent" }, exerciseDetailTabActive: { borderBottomColor: "#287451" }, exerciseDetailTabTextActive: { color: "#287451", fontWeight: "700" }, exerciseInstructions: { gap: 8, paddingVertical: 8 },
  exerciseDemoPicker: { marginBottom: 10, padding: 11, backgroundColor: "#f7f9f6", borderRadius: 10, gap: 7 },
  exerciseDemoDetail: { marginTop: 6, paddingTop: 9, borderTopWidth: 1, borderTopColor: "#e7ebe5", gap: 7 },
  exerciseVideo: { width: "100%", height: 220, backgroundColor: "#17241f", borderRadius: 8 },
  exerciseDemoTip: { color: "#526159", fontSize: 10, lineHeight: 15 },
  exerciseWorkoutList: { marginTop: 7, gap: 7 },
  exerciseWorkoutRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  foodSearchRow: { flexDirection: "row", gap: 7, alignItems: "center", marginBottom: 7 },
  foodSearchInput: { flex: 1 },
  foodSearchButton: { backgroundColor: "#287451", borderRadius: 8, paddingHorizontal: 12, height: 40, justifyContent: "center" },
  foodSearchButtonText: { color: "#fff", fontSize: 10, fontWeight: "700" },
  foodResult: { paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: "#e7ebe5", flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  foodResultCopy: { flex: 1 },
  foodCalories: { color: "#347a52", fontSize: 9, fontWeight: "700" },
  foodResultTitle: { color: "#34443e", fontSize: 11, fontWeight: "700" },
  foodResultMeta: { color: "#7f8a84", fontSize: 9, marginTop: 4, lineHeight: 14 },
  foodSelected: { paddingTop: 8 },
  foodAttribution: { color: "#89938e", fontSize: 8, marginTop: 7 },
  microTotals: { marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: "#edf0ea", gap: 3 },
  macroRow: { flexDirection: "row", alignItems: "center", marginTop: 12, gap: 9 },
  macroLabel: { width: 57, color: "#74817a", fontSize: 10 },
  macroValue: { width: 40, color: "#485950", fontSize: 10, fontWeight: "700" },
  macroTrack: { flex: 1, height: 5, borderRadius: 5, backgroundColor: "#eff1ed", overflow: "hidden" },
  macroFill: { height: "100%", borderRadius: 5 },
  chart: { height: 190, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-around", gap: 7, marginTop: 18, marginBottom: 12 },
  chartColumn: { flex: 1, height: "100%", alignItems: "center", justifyContent: "flex-end", gap: 6 },
  chartValue: { height: 12, fontSize: 8, color: "#88948d" },
  chartTrack: { height: "78%", width: "68%", backgroundColor: "#f1f4ef", borderRadius: 7, justifyContent: "flex-end", overflow: "hidden" },
  chartFill: { width: "100%", backgroundColor: "#69b98a", borderRadius: 7 },
  chartLabel: { fontSize: 9, color: "#88948d" },
  helper: { fontSize: 10, color: "#8a958e", lineHeight: 15, marginTop: 9 },
  syncNote: { fontSize: 9, color: "#99a19c", textAlign: "center", marginTop: 0 },
  tabBar: { minHeight: 62, paddingBottom: Platform.OS === "ios" ? 4 : 7, backgroundColor: "#fff", borderTopWidth: 1, borderColor: "#e7eae4", flexDirection: "row", justifyContent: "space-around", alignItems: "center" },
  tab: { alignItems: "center", justifyContent: "center", minWidth: 55, gap: 3 },
  tabIcon: { fontSize: 16, color: "#8b9690" },
  tabText: { fontSize: 9, color: "#8b9690", fontWeight: "600" },
  tabActive: { color: "#347a52" },
  modalShade: { flex: 1, backgroundColor: "#17241f77", justifyContent: "flex-end" },
  modalCard: { maxHeight: "92%", backgroundColor: "#fff", borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 20, paddingTop: 20, paddingBottom: 28 },
  accountCard: { backgroundColor: "#fff", marginHorizontal: 20, borderRadius: 18, padding: 20 },
  modalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 14 },
  modalTitle: { fontSize: 20, fontWeight: "800", color: "#253c34" },
  close: { fontSize: 28, color: "#89938e", paddingHorizontal: 5 },
  field: { marginBottom: 12, flex: 1 },
  fieldLabel: { fontSize: 9, fontWeight: "800", letterSpacing: 0.7, color: "#75827a", marginBottom: 6 },
  input: { minHeight: 42, borderWidth: 1, borderColor: "#e1e6e0", borderRadius: 9, paddingHorizontal: 11, fontSize: 12, color: "#34443e", backgroundColor: "#fff" },
  multiline: { minHeight: 72, paddingTop: 10 },
  kindList: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginBottom: 13 },
  kindChip: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 9, paddingVertical: 8, borderRadius: 9, backgroundColor: "#f3f5f1", borderWidth: 1, borderColor: "#f3f5f1" },
  kindChipActive: { backgroundColor: "#e7f3e9", borderColor: "#bbdcc3" },
  kindEmoji: { fontSize: 12 },
  kindText: { color: "#67756d", fontSize: 9, fontWeight: "600" },
  kindTextActive: { color: "#347a52" },
  nutrientRow: { flexDirection: "row", gap: 8 },
  saveButton: { height: 45, borderRadius: 10, backgroundColor: "#287451", alignItems: "center", justifyContent: "center", marginTop: 5 },
  saveText: { color: "#fff", fontSize: 12, fontWeight: "700" },
  errorText: { color: "#a2473e", fontSize: 10, marginBottom: 10 },
  notice: { padding: 14, backgroundColor: "#f5f8f4", borderRadius: 10, gap: 8 },
  profileRow: { flexDirection: "row", alignItems: "center", gap: 11 },
  profileImage: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#e5eee6" },
  profileFallback: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#d9eade", alignItems: "center", justifyContent: "center" },
  profileFallbackText: { color: "#347a52", fontWeight: "800", fontSize: 15 },
  noticeTitle: { fontSize: 13, fontWeight: "800", color: "#2c4739" },
  noticeText: { fontSize: 11, lineHeight: 17, color: "#4f6257" },
  signOutButton: { alignSelf: "flex-start", marginTop: 3, paddingVertical: 8, paddingHorizontal: 12, borderWidth: 1, borderColor: "#e1e6e0", borderRadius: 8 },
  signOutText: { fontSize: 11, color: "#53645b", fontWeight: "700" },
  consentRow: { flexDirection: "row", alignItems: "flex-start", gap: 8, marginTop: 8 }, consentMark: { fontSize: 18, color: "#287451", width: 22 },
  legalPanel: { marginTop: 18, padding: 13, borderWidth: 1, borderColor: "#e1e6e0", borderRadius: 10, gap: 7 }, legalSection: { borderTopWidth: 1, borderTopColor: "#e4e9e3", paddingTop: 9, marginTop: 5, gap: 4 }, legalHeading: { color: "#34443e", fontSize: 11, fontWeight: "800" }, legalLink: { color: "#287451", fontSize: 11, fontWeight: "700", paddingVertical: 8 },
  mfaMobilePanel: { marginTop: 12, padding: 12, borderWidth: 1, borderColor: "#e1e6e0", borderRadius: 10, gap: 8 }, mfaMobileRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }, mfaSecret: { color: "#34443e", fontSize: 13, fontWeight: "800", letterSpacing: 1.2, padding: 10, backgroundColor: "#f5f8f4", borderRadius: 8 },
  modeTabs: { flexDirection: "row", padding: 3, backgroundColor: "#f1f3ef", borderRadius: 9, marginBottom: 14 },
  modeTab: { flex: 1, height: 34, alignItems: "center", justifyContent: "center", borderRadius: 7 },
  modeSelected: { backgroundColor: "#fff" },
  modeText: { color: "#4b5e53", fontSize: 10, fontWeight: "700" },
});