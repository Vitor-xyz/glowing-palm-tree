import { useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from "react";
import {
  Activity, BarChart3, Bike, Check, ChevronDown, ChevronRight,
  CircleHelp, Dumbbell, Footprints, Flame, LayoutDashboard, Plus,
  Search, Settings, Trash2, Utensils, Users, X
} from "lucide-react";
import { useTrainingData } from "./hooks/useTrainingData";
import { isSupabaseConfigured, supabase } from "./lib/supabase";
import { safeUserError } from "./lib/safeUserError";
import { getLegalCopy } from "./lib/legalCopy";
import type { Entry, EntryKind, ExerciseLog, ExerciseSet } from "./types/entry";
import { getFoodDetail, getFoodNutrient, scaleNutrients, searchFoods, type FoodDetail, type FoodSearchResult } from "./lib/foodDataCentral";
import { getExerciseDemo, searchExerciseDemos, type ExerciseDemo, type ExerciseSearchResult } from "./lib/exerciseData";
import { Community } from "./components/Community";
import { languageLocales, languageOptions, translate, type Language } from "./lib/i18n";

type Section = "Today" | "Training" | "Nutrition" | "Progress" | "Exercises" | "Routines" | "Community";
const brandIconUrl = import.meta.env.BASE_URL + "glowing-palm-tree-icon.png";
const iconFor: Record<EntryKind, typeof Activity> = {
  Run: Footprints, Ride: Bike, Walk: Activity, Strength: Dumbbell, Meal: Utensils,
};

function localDateKey(date = new Date()) {
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

function minutesLabel(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return rest + " min";
  return rest ? hours + "h " + rest + "m" : hours + "h";
}


type RoutineExercise = { exerciseId: string; name: string; target: string | null; equipment: string | null; plannedSets: number; plannedReps: number };
type TrainingRoutine = { id: string; name: string; split: string; exercises: RoutineExercise[] };
type ExerciseSetDraft = { weight: string; reps: string };
type WorkoutExerciseDraft = { exerciseId: string; name: string; target: string | null; equipment: string | null; sets: ExerciseSetDraft[] };
type ExerciseSession = { entry: Entry; exercise: ExerciseLog };
type NutritionGoals = { calories: number; protein: number; carbs: number; fat: number };
type BlockedCommunityMember = { blocked_id: string; username: string; created_at: string };
type BodyMetric = { id: string; measured_on: string; weight_kg: number; note: string };
type FoodShortcut = { id: string; name: string; calories: number; protein: number; carbs: number; fat: number; favorite: boolean; source: "usda" | "custom" };

function normalizeNutritionGoals(value: unknown): NutritionGoals {
  const source = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const amount = (key: keyof NutritionGoals) => {
    const number = Number(source[key]);
    return Number.isFinite(number) && number > 0 ? Math.min(number, 100000) : 0;
  };
  return { calories: amount("calories"), protein: amount("protein"), carbs: amount("carbs"), fat: amount("fat") };
}

function loadLocalNutritionGoals(): NutritionGoals {
  try { return normalizeNutritionGoals(JSON.parse(localStorage.getItem("glowingPalmTree.nutritionGoals.v1") || "{}")); }
  catch { return { calories: 0, protein: 0, carbs: 0, fat: 0 }; }
}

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

type ProfilePhotoEditorProps = { file: File; onCancel: () => void; onApply: (file: File) => void };

function ProfilePhotoEditor({ file, onCancel, onApply }: ProfilePhotoEditorProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<{ pointerX: number; pointerY: number; panX: number; panY: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => { imageRef.current = image; setReady(true); };
    image.onerror = () => setError("This image could not be opened. Try another photo.");
    image.src = url;
    return () => { URL.revokeObjectURL(url); imageRef.current = null; };
  }, [file]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const image = imageRef.current;
    if (!canvas || !image || !ready) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    const size = canvas.width;
    const radians = rotation * Math.PI / 180;
    const cos = Math.abs(Math.cos(radians));
    const sin = Math.abs(Math.sin(radians));
    const rotatedWidth = image.width * cos + image.height * sin;
    const rotatedHeight = image.width * sin + image.height * cos;
    const scale = Math.max(size / rotatedWidth, size / rotatedHeight) * zoom;
    context.clearRect(0, 0, size, size);
    context.save();
    context.translate(size / 2 + pan.x, size / 2 + pan.y);
    context.rotate(radians);
    context.scale(scale, scale);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(image, -image.width / 2, -image.height / 2);
    context.restore();
  }, [ready, zoom, rotation, pan]);

  function movePhoto(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (!dragRef.current) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const factor = event.currentTarget.width / rect.width;
    setPan({
      x: dragRef.current.panX + (event.clientX - dragRef.current.pointerX) * factor,
      y: dragRef.current.panY + (event.clientY - dragRef.current.pointerY) * factor,
    });
  }

  function applyCrop() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) { setError("Could not prepare this photo. Try another image."); return; }
      onApply(new File([blob], "profile-picture.jpg", { type: "image/jpeg" }));
    }, "image/jpeg", 0.9);
  }

  return <div className="photo-editor-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel(); }}>
    <section className="photo-editor" role="dialog" aria-modal="true" aria-labelledby="photo-editor-title">
      <div className="modal-head"><div><p className="eyebrow">PROFILE PHOTO</p><h2 id="photo-editor-title">Crop your picture</h2></div><button type="button" className="icon-button" onClick={onCancel} aria-label="Close"><X size={18} /></button></div>
      <p className="photo-editor-hint">Drag the photo to position it. The square preview is what your profile will show.</p>
      <div className="photo-crop-frame">
        {!ready && !error && <span>Loading photo…</span>}
        <canvas ref={canvasRef} width={320} height={320} aria-label="Draggable square photo crop preview"
          onPointerDown={(event) => { dragRef.current = { pointerX: event.clientX, pointerY: event.clientY, panX: pan.x, panY: pan.y }; event.currentTarget.setPointerCapture(event.pointerId); }}
          onPointerMove={movePhoto}
          onPointerUp={() => { dragRef.current = null; }}
          onPointerCancel={() => { dragRef.current = null; }} />
      </div>
      <label className="photo-zoom-control">Zoom <input type="range" min="1" max="3" step="0.01" value={zoom} onChange={(event) => setZoom(Number(event.target.value))} /></label>
      <div className="photo-editor-controls">
        <button type="button" className="secondary-button" onClick={() => setRotation((value) => value - 90)}>↶ Rotate left</button>
        <button type="button" className="secondary-button" onClick={() => setRotation((value) => value + 90)}>↷ Rotate right</button>
        <button type="button" className="secondary-button" onClick={() => { setZoom(1); setRotation(0); setPan({ x: 0, y: 0 }); }}>Reset</button>
      </div>
      {error && <p className="form-error">{error}</p>}
      <div className="modal-actions"><button type="button" className="secondary-button" onClick={onCancel}>Cancel</button><button type="button" className="primary-button" disabled={!ready || !!error} onClick={applyCrop}>Use photo</button></div>
    </section>
  </div>;
}

function App() {
  const { entries, user, authReady, loadingEntries, message, setMessage, localEntriesCount, signIn, signUp, signOut, addEntry, importLocalEntries, deleteEntry } = useTrainingData();
  const [section, setSection] = useState<Section>("Today");
  const [theme, setTheme] = useState<"bright" | "dark">(() => { try { return localStorage.getItem("glowingPalmTree.theme") === "dark" ? "dark" : "bright"; } catch { return "bright"; } });
  const [language, setLanguage] = useState<Language>(() => { try { const saved = localStorage.getItem("glowingPalmTree.language"); return languageOptions.some((option) => option.value === saved) ? saved as Language : "en"; } catch { return "en"; } });
  const t = (phrase: string) => translate(language, phrase);
  const legal = getLegalCopy(language);
  const [nutritionGoals, setNutritionGoals] = useState<NutritionGoals>(loadLocalNutritionGoals);
  const [nutritionGoalDraft, setNutritionGoalDraft] = useState({ calories: "", protein: "", carbs: "", fat: "" });
  const [nutritionGoalsEditing, setNutritionGoalsEditing] = useState(false);
  const [nutritionGoalsSaving, setNutritionGoalsSaving] = useState(false);
  const [nutritionGoalsMessage, setNutritionGoalsMessage] = useState("");
  const [selectedDate, setSelectedDate] = useState(localDateKey());
  const [gettingStartedDismissed, setGettingStartedDismissed] = useState(() => { try { return localStorage.getItem("glowingPalmTree.gettingStarted.v1") === "done"; } catch { return false; } });
  const [restSeconds, setRestSeconds] = useState(90);
  const [restRunning, setRestRunning] = useState(false);
  const [foodShortcuts, setFoodShortcuts] = useState<FoodShortcut[]>(() => { try { return JSON.parse(localStorage.getItem("glowingPalmTree.foodShortcuts.v1") || "[]") as FoodShortcut[]; } catch { return []; } });
  const [foodShortcutOwnerId, setFoodShortcutOwnerId] = useState<string>("local");
  const [customFoodName, setCustomFoodName] = useState("");
  const [customFoodMacros, setCustomFoodMacros] = useState({ calories: "", protein: "", carbs: "", fat: "" });
  const [bodyMetrics, setBodyMetrics] = useState<BodyMetric[]>(() => { try { return JSON.parse(localStorage.getItem("glowingPalmTree.bodyMetrics.v1") || "[]") as BodyMetric[]; } catch { return []; } });
  const [bodyWeightDraft, setBodyWeightDraft] = useState("");
  const [bodyMetricSaving, setBodyMetricSaving] = useState(false);
  const [accountActionMessage, setAccountActionMessage] = useState("");
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [exportingData, setExportingData] = useState(false);
  const [mfaFactors, setMfaFactors] = useState<Array<{ id: string; friendlyName: string | null }>>([]);
  const [mfaEnrollment, setMfaEnrollment] = useState<{ id: string; qrCode: string; secret: string } | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [mfaBusy, setMfaBusy] = useState(false);
  const [mfaMessage, setMfaMessage] = useState("");
  const [mfaGateRequired, setMfaGateRequired] = useState(false);
  const [mfaGateCode, setMfaGateCode] = useState("");
  const [mfaGateBusy, setMfaGateBusy] = useState(false);
  const [mfaGateMessage, setMfaGateMessage] = useState("");
  const [mfaCheckedUserId, setMfaCheckedUserId] = useState<string | null>(null);
  const [mfaCheckRetry, setMfaCheckRetry] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [blockedMembers, setBlockedMembers] = useState<BlockedCommunityMember[]>([]);
  const [blockedMembersLoading, setBlockedMembersLoading] = useState(false);
  const [blockedMembersMessage, setBlockedMembersMessage] = useState("");
  const [accountMode, setAccountMode] = useState<"signin" | "signup">("signin");
  const [accountEmail, setAccountEmail] = useState("");
  const [accountPassword, setAccountPassword] = useState("");
  const [accountUsername, setAccountUsername] = useState("");
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [profileUsername, setProfileUsername] = useState("");
  const [profileAvatarUrl, setProfileAvatarUrl] = useState("");
  const [profileFile, setProfileFile] = useState<File | null>(null);
  const [profileEditorFile, setProfileEditorFile] = useState<File | null>(null);
  const [profileFilePreview, setProfileFilePreview] = useState("");
  const [profileMessage, setProfileMessage] = useState("");
  const [profileSaving, setProfileSaving] = useState(false);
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
  const [routines, setRoutines] = useState<TrainingRoutine[]>(() => { try { return JSON.parse(localStorage.getItem("glowingPalmTree.routines.v1") || "[]") as TrainingRoutine[]; } catch { return []; } });
  const [routineName, setRoutineName] = useState("");
  const [routineSplit, setRoutineSplit] = useState("Custom");
  const [routineDraftExercises, setRoutineDraftExercises] = useState<RoutineExercise[]>([]);
  const [routineEditing, setRoutineEditing] = useState(false);
  const [routineSaving, setRoutineSaving] = useState(false);
  const [exerciseEquipmentFilter, setExerciseEquipmentFilter] = useState("All equipment");
  const [exerciseMuscleFilter, setExerciseMuscleFilter] = useState("All muscles");
  const [exerciseDetailTab, setExerciseDetailTab] = useState<"Statistics" | "History" | "How to">("How to");
  const exerciseSearchRequest = useRef(0);
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [foodQuery, setFoodQuery] = useState("");
  const [foodResults, setFoodResults] = useState<FoodSearchResult[]>([]);
  const [foodSearchLoading, setFoodSearchLoading] = useState(false);
  const [selectedFood, setSelectedFood] = useState<FoodDetail | null>(null);
  const [foodServings, setFoodServings] = useState("1");
  const foodSearchRequest = useRef(0);


  useEffect(() => {
    if (!gettingStartedDismissed && entries.length > 0) {
      setGettingStartedDismissed(true);
      try { localStorage.setItem("glowingPalmTree.gettingStarted.v1", "done"); } catch { /* local onboarding preference is optional */ }
    }
  }, [entries.length, gettingStartedDismissed]);

  useEffect(() => {
    const libraryOpen = (section === "Exercises" || section === "Routines") && !showForm;
    if ((!libraryOpen && (!showForm || kind !== "Strength")) || activeExerciseDemo) return;
    const query = exerciseQuery.trim();
    if (query.length < 2) { setExerciseResults([]); setExerciseLoading(false); return; }
    const timer = window.setTimeout(() => { void searchExerciseLibrary(query); }, 350);
    return () => { window.clearTimeout(timer); exerciseSearchRequest.current += 1; };
  }, [exerciseQuery, showForm, kind, activeExerciseDemo, section]);

  useEffect(() => {
    if (!user) return;
    if (!supabase) return;
    let active = true;
    void supabase.from("training_routines").select("id,name,split,exercises").order("updated_at", { ascending: false }).then(({ data, error }) => {
      if (!active) return;
      if (error) { setMessage("Could not load routines. Please try again."); return; }
      setRoutines((data ?? []).map((row) => ({ id: row.id as string, name: row.name as string, split: row.split as string, exercises: row.exercises as RoutineExercise[] })));
    });
    return () => { active = false; };
  }, [user?.id]);

  useEffect(() => {
    if (user) return;
    try { localStorage.setItem("glowingPalmTree.routines.v1", JSON.stringify(routines)); } catch { /* local storage unavailable */ }
  }, [routines, user?.id]);

  useEffect(() => {
    if (!user || !supabase) return;
    let active = true;
    void supabase.from("body_metrics").select("id,measured_on,weight_kg,note").eq("user_id", user.id).order("measured_on", { ascending: false }).limit(90).then(({ data, error }) => {
      if (!active) return;
      if (!error) setBodyMetrics((data ?? []).map((item) => ({ id: item.id as string, measured_on: item.measured_on as string, weight_kg: Number(item.weight_kg), note: String(item.note ?? "") })));
      else setMessage("Could not load body weight history. Please try again.");
    });
    return () => { active = false; };
  }, [user?.id]);

  useEffect(() => {
    if (!showForm || kind !== "Meal" || selectedFood) return;
    const query = foodQuery.trim();
    if (query.length < 2) { setFoodResults([]); setFoodSearchLoading(false); return; }
    const timer = window.setTimeout(() => { void searchFoodDatabase(query); }, 350);
    return () => { window.clearTimeout(timer); foodSearchRequest.current += 1; };
  }, [foodQuery, showForm, kind, selectedFood]);

  const displayedName = profileUsername.trim() || user?.email?.split("@")[0] || "Athlete";

  useEffect(() => { try { localStorage.setItem("glowingPalmTree.theme", theme); } catch { /* local storage unavailable */ } }, [theme]);
  useEffect(() => { try { localStorage.setItem("glowingPalmTree.language", language); } catch { /* local storage unavailable */ } }, [language]);
  useEffect(() => {
    let active = true;
    if (!user || !supabase) {
      setFoodShortcutOwnerId("local");
      try { setFoodShortcuts(JSON.parse(localStorage.getItem("glowingPalmTree.foodShortcuts.v1") || "[]") as FoodShortcut[]); } catch { setFoodShortcuts([]); }
      return () => { active = false; };
    }
    const client = supabase;
    const ownerId = user.id;
    setFoodShortcutOwnerId("");
    const cacheKey = "glowingPalmTree.foodShortcuts.v1." + ownerId;
    let cached: FoodShortcut[] = [];
    let local: FoodShortcut[] = [];
    try { cached = JSON.parse(localStorage.getItem(cacheKey) || "[]") as FoodShortcut[]; } catch { cached = []; }
    try { local = JSON.parse(localStorage.getItem("glowingPalmTree.foodShortcuts.v1") || "[]") as FoodShortcut[]; } catch { local = []; }
    setFoodShortcuts(cached);
    void client.from("saved_food_shortcuts").select("id,name,calories,protein,carbs,fat,favorite,source").eq("user_id", ownerId).order("updated_at", { ascending: false }).then(({ data, error }) => {
      if (!active) return;
      if (error) {
        setFoodShortcuts(cached.length ? cached : local);
        setFoodShortcutOwnerId(ownerId);
        setMessage(safeUserError(error, "Saved foods could not sync. Check your connection and Supabase setup."));
        return;
      }
      const cloud = (data ?? []).map((item) => ({ id: item.id as string, name: item.name as string, calories: Number(item.calories), protein: Number(item.protein), carbs: Number(item.carbs), fat: Number(item.fat), favorite: Boolean(item.favorite), source: item.source as FoodShortcut["source"] }));
      const merged = [...local, ...cloud].reduce<FoodShortcut[]>((items, item) => {
        const previous = items.findIndex((saved) => saved.id === item.id);
        if (previous >= 0) items[previous] = item;
        else items.push(item);
        return items;
      }, []).slice(0, 40);
      setFoodShortcuts(merged);
      setFoodShortcutOwnerId(ownerId);
      try { localStorage.removeItem("glowingPalmTree.foodShortcuts.v1"); } catch { /* local storage unavailable */ }
    });
    return () => { active = false; };
  }, [user?.id]);
  useEffect(() => {
    if (user) {
      if (!supabase || foodShortcutOwnerId !== user.id) return;
      try { localStorage.setItem("glowingPalmTree.foodShortcuts.v1." + user.id, JSON.stringify(foodShortcuts)); } catch { /* local storage unavailable */ }
      if (!foodShortcuts.length) return;
      void supabase.from("saved_food_shortcuts").upsert(foodShortcuts.map((item) => ({ user_id: user.id, ...item, updated_at: new Date().toISOString() })), { onConflict: "user_id,id" }).then(({ error }) => {
        if (error) setMessage(safeUserError(error, "Saved foods could not sync. Check your connection and Supabase setup."));
      });
      return;
    }
    if (foodShortcutOwnerId !== "local") return;
    try { localStorage.setItem("glowingPalmTree.foodShortcuts.v1", JSON.stringify(foodShortcuts)); } catch { /* local storage unavailable */ }
  }, [foodShortcuts, foodShortcutOwnerId, user?.id]);
  useEffect(() => { if (!user) try { localStorage.setItem("glowingPalmTree.bodyMetrics.v1", JSON.stringify(bodyMetrics)); } catch { /* local storage unavailable */ } }, [bodyMetrics, user?.id]);
  useEffect(() => { if (!restRunning) return; const timer = window.setInterval(() => setRestSeconds((seconds) => { if (seconds <= 1) { setRestRunning(false); return 0; } return seconds - 1; }), 1000); return () => window.clearInterval(timer); }, [restRunning]);

  useEffect(() => {
    if (!user || !supabase) { setMfaCheckedUserId(null); setMfaGateRequired(false); setMfaGateMessage(""); return; }
    let active = true;
    setMfaGateMessage("");
    void supabase.auth.mfa.getAuthenticatorAssuranceLevel().then(({ data, error }) => {
      if (!active) return;
      if (error) { setMfaGateMessage(t("Could not verify sign-in security. Check your connection and retry.")); return; }
      setMfaGateRequired(data.nextLevel === "aal2" && data.currentLevel !== "aal2");
      setMfaCheckedUserId(user.id);
    });
    return () => { active = false; };
  }, [user?.id, mfaCheckRetry]);

  useEffect(() => {
    if (!showAccount || !user || !supabase) { setMfaFactors([]); return; }
    void refreshMfaFactors();
  }, [showAccount, user?.id]);

  useEffect(() => {
    if (!showAccount || !user || !supabase) { setBlockedMembers([]); setBlockedMembersMessage(""); return; }
    let active = true;
    setBlockedMembersLoading(true);
    void supabase.from("community_blocks").select("blocked_id,username,created_at").eq("blocker_id", user.id).order("created_at", { ascending: false }).then(({ data, error }) => {
      if (!active) return;
      setBlockedMembersLoading(false);
      if (error) { setBlockedMembersMessage(t("Could not load blocked members.")); return; }
      setBlockedMembers((data ?? []) as BlockedCommunityMember[]);
      setBlockedMembersMessage("");
    });
    return () => { active = false; };
  }, [showAccount, user?.id]);

  useEffect(() => {
    const saved = user?.user_metadata?.nutrition_goals;
    const next = saved ? normalizeNutritionGoals(saved) : loadLocalNutritionGoals();
    setNutritionGoals(next);
    setNutritionGoalDraft({ calories: next.calories ? String(next.calories) : "", protein: next.protein ? String(next.protein) : "", carbs: next.carbs ? String(next.carbs) : "", fat: next.fat ? String(next.fat) : "" });
  }, [user?.id, user?.user_metadata?.nutrition_goals]);

  useEffect(() => {
    let active = true;
    if (!user) { setProfileUsername(""); setProfileAvatarUrl(""); return () => { active = false; }; }
    const storedName = user.user_metadata?.username;
    setProfileUsername(typeof storedName === "string" ? storedName : user.email?.split("@")[0] ?? "Athlete");
    const avatarPath = user.user_metadata?.avatar_path;
    if (!supabase || typeof avatarPath !== "string" || !avatarPath) { setProfileAvatarUrl(""); return () => { active = false; }; }
    void supabase.storage.from("avatars").createSignedUrl(avatarPath, 3600).then(({ data, error }) => {
      if (active) setProfileAvatarUrl(error ? "" : data.signedUrl);
    });
    return () => { active = false; };
  }, [user?.id, user?.user_metadata?.username, user?.user_metadata?.avatar_path]);

  const selectedEntries = useMemo(
    () => entries.filter((entry) => entry.date === selectedDate),
    [entries, selectedDate],
  );
  const workouts = selectedEntries.filter((entry) => entry.type !== "Meal");
  const meals = selectedEntries.filter((entry) => entry.type === "Meal");
  const totalMinutes = workouts.reduce((sum, entry) => sum + entry.durationMinutes, 0);
  const totalCalories = meals.reduce((sum, entry) => sum + entry.calories, 0);
  const totalProtein = meals.reduce((sum, entry) => sum + entry.protein, 0);
  const totalCarbs = meals.reduce((sum, entry) => sum + entry.carbs, 0);
  const totalFat = meals.reduce((sum, entry) => sum + entry.fat, 0);
  const nutritionGoalMetrics = [
    { key: "calories", label: "Calories", unit: "kcal", current: totalCalories },
    { key: "protein", label: "Protein", unit: "g", current: totalProtein },
    { key: "carbs", label: "Carbohydrates", unit: "g", current: totalCarbs },
    { key: "fat", label: "Fat", unit: "g", current: totalFat },
  ] as const;
  const micronutrientTotals = meals.reduce<Record<string, number>>((totals, entry) => { for (const [name, value] of Object.entries(entry.nutrientData ?? {})) { if (!/^(energy|protein|carbohydrate, by difference|total lipid \\(fat\\))/i.test(name)) totals[name] = (totals[name] ?? 0) + value; } return totals; }, {});

  const visibleEntries = useMemo(() => {
    let list = section === "Training" ? entries.filter((entry) => entry.type !== "Meal")
      : section === "Nutrition" ? entries.filter((entry) => entry.type === "Meal")
      : selectedEntries;
    if (section === "Today" || section === "Nutrition") list = list.filter((entry) => entry.date === selectedDate);
    if (search.trim()) list = list.filter((entry) => (entry.title + " " + entry.detail).toLowerCase().includes(search.toLowerCase()));
    return [...list].sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
  }, [entries, section, selectedEntries, selectedDate, search]);

  function openForm(nextKind: EntryKind = "Strength") {
    setKind(nextKind);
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

  async function saveNutritionGoals(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNutritionGoalsSaving(true);
    setNutritionGoalsMessage("");
    const next = normalizeNutritionGoals({
      calories: nutritionGoalDraft.calories,
      protein: nutritionGoalDraft.protein,
      carbs: nutritionGoalDraft.carbs,
      fat: nutritionGoalDraft.fat,
    });
    try {
      if (user) {
        if (!supabase) throw new Error("Account sync is not available.");
        const { error } = await supabase.auth.updateUser({ data: { nutrition_goals: next } });
        if (error) throw new Error(error.message);
      } else {
        localStorage.setItem("glowingPalmTree.nutritionGoals.v1", JSON.stringify(next));
      }
      setNutritionGoals(next);
      setNutritionGoalsEditing(false);
      setNutritionGoalsMessage("Daily nutrition targets saved.");
    } catch (error) {
      setNutritionGoalsMessage(safeUserError(error, "Could not save your nutrition targets."));
    } finally { setNutritionGoalsSaving(false); }
  }

  async function saveRoutine() {
    if (routineName.trim().length < 2 || !routineDraftExercises.length) return;
    setRoutineSaving(true); setFormError("");
    let routine: TrainingRoutine = { id: typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now()), name: routineName.trim(), split: routineSplit, exercises: routineDraftExercises };
    try {
      if (user && supabase) {
        const { data, error } = await supabase.from("training_routines").insert({ user_id: user.id, name: routine.name, split: routine.split, exercises: routine.exercises }).select("id").single();
        if (error) throw new Error(error.message);
        routine = { ...routine, id: data.id as string };
      }
      setRoutines((current) => [routine, ...current]);
      setRoutineEditing(false); setRoutineName(""); setRoutineDraftExercises([]);
      setMessage(user ? "Routine saved to your account" : "Routine saved in this browser");
    } catch (error) { setFormError(safeUserError(error, "Could not save this routine.")); }
    finally { setRoutineSaving(false); }
  }

  async function deleteRoutine(routine: TrainingRoutine) {
    try {
      if (user && supabase) {
        const { error } = await supabase.from("training_routines").delete().eq("id", routine.id);
        if (error) throw new Error(error.message);
      }
      setRoutines((current) => current.filter((item) => item.id !== routine.id));
    } catch (error) { setMessage(safeUserError(error, "Could not delete this routine.")); }
  }

  function startRoutine(routine: TrainingRoutine) {
    openForm("Strength");
    setTitle(routine.name);
    setExercises(String(routine.exercises.length));
    setWorkoutExercises(routine.exercises.map((item) => {
      const previous = [...entries].filter((entry) => entry.type === "Strength" && entry.date < selectedDate)
        .sort((left, right) => (right.date + right.time).localeCompare(left.date + left.time))
        .flatMap((entry) => entry.exerciseLogs ?? []).find((exercise) => exercise.exerciseId === item.exerciseId);
      return {
        exerciseId: item.exerciseId, name: item.name, target: item.target, equipment: item.equipment,
        sets: Array.from({ length: item.plannedSets }, (_, index) => ({
          weight: previous?.sets[index] ? String(previous.sets[index].weightKg) : "",
          reps: previous?.sets[index] ? String(previous.sets[index].reps) : String(item.plannedReps),
        })),
      };
    }));
  }

  function toggleFoodFavorite(food: FoodShortcut) {
    setFoodShortcuts((items) => items.map((item) => item.id === food.id ? { ...item, favorite: !item.favorite } : item));
  }

  function applyFoodShortcut(food: FoodShortcut) {
    setTitle(food.name); setCalories(String(food.calories)); setProtein(String(food.protein));
    setCarbs(String(food.carbs)); setFat(String(food.fat)); setSelectedFood(null);
    setFoodQuery(""); setFoodResults([]);
  }

  function saveCustomFood() {
    if (customFoodName.trim().length < 2) return;
    const item: FoodShortcut = { id: "custom-" + crypto.randomUUID(), name: customFoodName.trim(), calories: Number(customFoodMacros.calories) || 0, protein: Number(customFoodMacros.protein) || 0, carbs: Number(customFoodMacros.carbs) || 0, fat: Number(customFoodMacros.fat) || 0, favorite: true, source: "custom" };
    setFoodShortcuts((items) => [item, ...items.filter((food) => food.id !== item.id)].slice(0, 40));
    setCustomFoodName(""); setCustomFoodMacros({ calories: "", protein: "", carbs: "", fat: "" });
    applyFoodShortcut(item);
  }

  function saveCurrentMealShortcut() {
    const name = title.trim();
    if (name.length < 2) return;
    const id = "meal-" + encodeURIComponent(name.toLocaleLowerCase());
    const item: FoodShortcut = { id, name, calories: Number(calories) || 0, protein: Number(protein) || 0, carbs: Number(carbs) || 0, fat: Number(fat) || 0, favorite: true, source: "custom" };
    setFoodShortcuts((items) => [item, ...items.filter((food) => food.id !== id)].slice(0, 40));
    setMessage(t("Meal saved to favourites."));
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
      const detail = await getFoodDetail(food.fdcId);
      setSelectedFood(detail); setFoodServings("1"); setFoodResults([]);
      setTitle(detail.description);
      const shortcut: FoodShortcut = { id: "usda-" + detail.fdcId, name: detail.description, calories: Math.round(getFoodNutrient(detail, 1008, "Energy") * detail.servingAmount / detail.basisAmount), protein: Math.round(getFoodNutrient(detail, 1003, "Protein") * detail.servingAmount / detail.basisAmount * 10) / 10, carbs: Math.round(getFoodNutrient(detail, 1005, "Carbohydrate, by difference") * detail.servingAmount / detail.basisAmount * 10) / 10, fat: Math.round(getFoodNutrient(detail, 1004, "Total lipid (fat)") * detail.servingAmount / detail.basisAmount * 10) / 10, favorite: foodShortcuts.some((item) => item.id === "usda-" + detail.fdcId && item.favorite), source: "usda" };
      setFoodShortcuts((items) => [shortcut, ...items.filter((item) => item.id !== shortcut.id)].slice(0, 40));
      const macro = (id: number, fallback: string) => Math.round(getFoodNutrient(detail, id, fallback) * detail.servingAmount / detail.basisAmount * 10) / 10;
      setCalories(String(Math.round(macro(1008, "Energy"))));
      setProtein(String(macro(1003, "Protein")));
      setCarbs(String(macro(1005, "Carbohydrate, by difference")));
      setFat(String(macro(1004, "Total lipid (fat)")));
    } catch (error) { setFormError(safeUserError(error, "Could not load food nutrients.")); }
    finally { setFoodSearchLoading(false); }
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

  async function saveEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim()) return;
    const numberValue = (value: string) => Math.max(0, Number(value) || 0);
    try {
      await addEntry({
        type: kind,
        title: title.trim(),
        date: selectedDate,
        time: time || "12:00",
        detail: [detail.trim(), workoutExercises.length ? "Exercises: " + workoutExercises.map((item) => item.name).join(", ") : ""].filter(Boolean).join(" · "),
        durationMinutes: kind === "Meal" ? 0 : numberValue(duration),
        distanceKm: kind === "Run" || kind === "Ride" || kind === "Walk" ? numberValue(distance) : 0,
        calories: kind === "Meal" ? numberValue(calories) : 0,
        protein: kind === "Meal" ? numberValue(protein) : 0,
        carbs: kind === "Meal" ? numberValue(carbs) : 0,
        fat: kind === "Meal" ? numberValue(fat) : 0,
        exercises: kind === "Strength" ? numberValue(exercises) : 0,
        nutrientData: kind === "Meal" && selectedFood ? scaleNutrients(selectedFood, numberValue(foodServings)) : {},
        foodSource: kind === "Meal" && selectedFood ? "USDA FoodData Central" : undefined,
        foodFdcId: kind === "Meal" && selectedFood ? selectedFood.fdcId : undefined,
        exerciseLogs: kind === "Strength" ? workoutExercises.map((item) => ({ exerciseId: item.exerciseId, name: item.name, target: item.target, equipment: item.equipment, sets: item.sets.filter((set) => numberValue(set.reps) > 0).map((set) => ({ weightKg: numberValue(set.weight), reps: Math.round(numberValue(set.reps)) })) })) : [],
      });
      setShowForm(false);
      setSection(kind === "Meal" ? "Nutrition" : "Today");
    } catch (error) {
      setFormError(safeUserError(error, "The entry could not be saved."));
    }
  }

  async function removeEntry(entry: Entry) {
    try {
      await deleteEntry(entry.id);
    } catch (error) {
      setMessage(safeUserError(error, "The entry could not be deleted."));
    }
  }

  useEffect(() => {
    if (!profileFile) { setProfileFilePreview(""); return; }
    const url = URL.createObjectURL(profileFile);
    setProfileFilePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [profileFile]);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !supabase) return;
    const username = profileUsername.trim();
    if (username.length < 2 || username.length > 24) { setProfileMessage("Choose a username between 2 and 24 characters."); return; }
    let avatarPath = typeof user.user_metadata?.avatar_path === "string" ? user.user_metadata.avatar_path : null;
    setProfileSaving(true); setProfileMessage("");
    try {
      if (profileFile) {
        if (!["image/jpeg", "image/png", "image/webp"].includes(profileFile.type)) throw new Error("Choose a JPG, PNG, or WebP image.");
        if (profileFile.size > 5 * 1024 * 1024) throw new Error("The edited photo must be smaller than 5 MB.");
        const nextPath = user.id + "/avatar";
        const { error: uploadError } = await supabase.storage.from("avatars").upload(nextPath, profileFile, { upsert: true, contentType: profileFile.type });
        if (uploadError) throw new Error(uploadError.message);
        avatarPath = nextPath;
      }
      const { error } = await supabase.auth.updateUser({ data: { ...user.user_metadata, username, avatar_path: avatarPath } });
      if (error) throw new Error(error.message);
      setProfileUsername(username); setProfileFile(null);
      if (avatarPath) {
        const { data: signed, error: signedError } = await supabase.storage.from("avatars").createSignedUrl(avatarPath, 3600);
        setProfileAvatarUrl(signedError ? "" : signed.signedUrl);
      } else setProfileAvatarUrl("");
      setProfileMessage("Profile saved.");
    } catch (error) {
      setProfileMessage(safeUserError(error, "Could not save your profile."));
    } finally { setProfileSaving(false); }
  }

  async function submitAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (accountMode === "signup" && accountPassword.length < 12) { setMessage("Use a password with at least 12 characters."); return; }
    const success = accountMode === "signin"
      ? await signIn(accountEmail.trim(), accountPassword)
      : await signUp(accountEmail.trim(), accountPassword, accountUsername.trim());
    if (success && accountMode === "signin") setShowAccount(false);
  }

  async function addBodyMetric(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const weight = Number(bodyWeightDraft);
    if (!Number.isFinite(weight) || weight <= 0 || weight > 1000) return;
    setBodyMetricSaving(true);
    try {
      const metric: BodyMetric = { id: crypto.randomUUID(), measured_on: selectedDate, weight_kg: weight, note: "" };
      if (user && supabase) {
        const { data, error } = await supabase.from("body_metrics").insert({ user_id: user.id, measured_on: selectedDate, weight_kg: weight }).select("id,measured_on,weight_kg,note").single();
        if (error) throw new Error(error.message);
        setBodyMetrics((items) => [{ ...metric, id: data.id as string }, ...items]);
      } else setBodyMetrics((items) => [{ ...metric, id: "local-" + metric.id }, ...items]);
      setBodyWeightDraft("");
    } catch (error) { setMessage(safeUserError(error, "Could not save this measurement.")); }
    finally { setBodyMetricSaving(false); }
  }

  async function refreshMfaFactors() {
    if (!supabase || !user) return;
    const { data, error } = await supabase.auth.mfa.listFactors();
    if (error) { setMfaMessage(t("Could not load two-step sign-in settings.")); return; }
    setMfaFactors(data.totp.filter((factor) => factor.status === "verified").map((factor) => ({ id: factor.id, friendlyName: factor.friendly_name ?? null })));
  }

  async function startMfaEnrollment() {
    if (!supabase) return;
    setMfaBusy(true); setMfaMessage("");
    try {
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "Glowing Palm Tree" });
      if (error) throw error;
      setMfaEnrollment({ id: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret });
      setMfaCode("");
    } catch { setMfaMessage(t("Could not start two-step sign-in setup. Please try again.")); }
    finally { setMfaBusy(false); }
  }

  async function confirmMfaEnrollment() {
    if (!supabase || !mfaEnrollment || !/^\\d{6,8}$/.test(mfaCode.trim())) return;
    setMfaBusy(true); setMfaMessage("");
    try {
      const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({ factorId: mfaEnrollment.id });
      if (challengeError) throw challengeError;
      const { error } = await supabase.auth.mfa.verify({ factorId: mfaEnrollment.id, challengeId: challenge.id, code: mfaCode.trim() });
      if (error) throw error;
      setMfaEnrollment(null); setMfaCode(""); setMfaMessage(t("Two-step sign-in is enabled."));
      await refreshMfaFactors();
      setMfaCheckedUserId(user?.id ?? null);
    } catch { setMfaMessage(t("That code could not be verified. Check your authenticator and try again.")); }
    finally { setMfaBusy(false); }
  }

  async function removeMfaFactor(factorId: string) {
    if (!supabase) return;
    setMfaBusy(true); setMfaMessage("");
    try {
      const { error } = await supabase.auth.mfa.unenroll({ factorId });
      if (error) throw error;
      setMfaFactors((factors) => factors.filter((factor) => factor.id !== factorId));
      setMfaMessage(t("Two-step sign-in was removed."));
      await supabase.auth.refreshSession();
      setMfaCheckedUserId(user?.id ?? null);
    } catch { setMfaMessage(t("Could not remove two-step sign-in. Verify your authenticator and try again.")); }
    finally { setMfaBusy(false); }
  }

  async function verifyMfaSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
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
    } catch { setMfaGateMessage(t("That code could not be verified. Check your authenticator and try again.")); }
    finally { setMfaGateBusy(false); }
  }

  async function exportAccountData() {
    setExportingData(true); setAccountActionMessage("");
    try {
      const result: Record<string, unknown> = {
        exportedAt: new Date().toISOString(), profile: user ? { username: displayedName, email: user.email } : { mode: "local" },
        trainingEntries: entries, routines, nutritionGoals, bodyMetrics, savedFoods: foodShortcuts,
      };
      if (user && supabase) {
        const queries = await Promise.all([
          supabase.from("community_posts").select("id,post_type,body,created_at,status").eq("user_id", user.id),
          supabase.from("community_comments").select("id,post_id,body,created_at").eq("user_id", user.id),
          supabase.from("community_reports").select("id,post_id,comment_id,reason,created_at,status").eq("reporter_id", user.id),
        ]);
        if (queries.some((query) => query.error)) throw new Error("Some community data could not be included. Please try again.");
        result.community = { posts: queries[0].data ?? [], replies: queries[1].data ?? [], reports: queries[2].data ?? [] };
      }
      const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob); const anchor = document.createElement("a");
      anchor.href = url; anchor.download = "glowing-palm-tree-data-" + localDateKey() + ".json"; anchor.click(); URL.revokeObjectURL(url);
      setAccountActionMessage("Your data export has been downloaded.");
    } catch (error) { setAccountActionMessage(safeUserError(error, "Could not export your data.")); }
    finally { setExportingData(false); }
  }

  async function deleteAccountAndData() {
    if (!supabase || !user || deleteConfirmText !== "DELETE") return;
    setDeletingAccount(true); setAccountActionMessage("");
    try {
      const { error } = await supabase.functions.invoke("account-delete", { body: { confirm: true } });
      if (error) throw new Error(error.message || "Account deletion failed.");
      for (const key of ["glowingPalmTree.routines.v1","glowingPalmTree.nutritionGoals.v1","glowingPalmTree.foodShortcuts.v1","glowingPalmTree.foodShortcuts.v1." + user.id,"glowingPalmTree.bodyMetrics.v1","stride.training.entries.v1"]) localStorage.removeItem(key);
      setShowAccount(false); window.location.reload();
    } catch (error) { setAccountActionMessage(safeUserError(error, "Could not delete the account.")); }
    finally { setDeletingAccount(false); }
  }

  async function importLocalData() {
    try {
      await importLocalEntries();
    } catch (error) {
      setMessage(safeUserError(error, "Could not import local entries."));
    }
  }

  function moveDate(days: number) {
    const date = new Date(selectedDate + "T12:00:00");
    date.setDate(date.getDate() + days);
    setSelectedDate(localDateKey(date));
  }

  const recentDays = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(selectedDate + "T12:00:00");
    date.setDate(date.getDate() - (6 - index));
    const key = localDateKey(date);
    return {
      key,
      label: date.toLocaleDateString(undefined, { weekday: "short" }),
      minutes: entries.filter((entry) => entry.date === key && entry.type !== "Meal")
        .reduce((sum, entry) => sum + entry.durationMinutes, 0),
    };
  });
  const maxMinutes = Math.max(30, ...recentDays.map((day) => day.minutes));
  const recentStrengthVolume = recentDays.map((day) => ({
    ...day,
    volume: entries.filter((entry) => entry.date === day.key)
      .reduce((sum, entry) => sum + (entry.exerciseLogs ?? []).reduce((exerciseTotal, exercise) =>
        exerciseTotal + exercise.sets.reduce((setTotal, set) => setTotal + set.weightKg * set.reps, 0), 0), 0),
  }));
  const maxStrengthVolume = Math.max(1, ...recentStrengthVolume.map((day) => day.volume));
  const exerciseProgress = getExerciseProgress(entries, activeExerciseDemo?.id ?? null);
  const exerciseChartMax = Math.max(1, ...exerciseProgress.points.map((point) => point.bestWeightKg));
  const personalRecords = Array.from(entries.flatMap((entry) => (entry.exerciseLogs ?? []).flatMap((exercise) => exercise.sets.filter((set) => set.weightKg > 0).map((set) => ({ id: exercise.exerciseId, name: exercise.name, weight: set.weightKg, reps: set.reps, date: entry.date }))))
    .reduce((records, record) => { const current = records.get(record.id); if (!current || record.weight > current.weight) records.set(record.id, record); return records; }, new Map<string, { id: string; name: string; weight: number; reps: number; date: string }>()).values())
    .sort((left, right) => right.weight - left.weight);
  async function unblockCommunityMember(blockedId: string) {
    if (!user || !supabase) return;
    setBlockedMembersLoading(true);
    setBlockedMembersMessage("");
    const { error } = await supabase.from("community_blocks").delete().eq("blocker_id", user.id).eq("blocked_id", blockedId);
    setBlockedMembersLoading(false);
    if (error) { setBlockedMembersMessage(t("Could not unblock this member.")); return; }
    setBlockedMembers((current) => current.filter((member) => member.blocked_id !== blockedId));
    setBlockedMembersMessage(t("Member unblocked."));
  }

  const sectionTitle: Record<Section, string> = {
    Today: "Your day, in motion.",
    Training: "Training history",
    Nutrition: "Nutrition log",
    Progress: "Your progress",
    Exercises: "Exercise library",
    Routines: "Your workout routines",
    Community: "Community",
  };

  if (user && supabase && (mfaCheckedUserId !== user.id || mfaGateRequired || mfaGateMessage)) {
    return <main className={theme === "dark" ? "mfa-gate theme-dark" : "mfa-gate"}><section className="mfa-gate-card"><p className="eyebrow">{t("ACCOUNT SECURITY")}</p><h1>{mfaGateRequired ? t("Verify it’s you") : t("Checking account security…")}</h1>{mfaGateRequired ? <form onSubmit={(event) => void verifyMfaSignIn(event)}><p>{t("Enter the code from your authenticator app to continue.")}</p><label>{t("Authenticator code")}<input inputMode="numeric" autoComplete="one-time-code" value={mfaGateCode} onChange={(event) => setMfaGateCode(event.target.value.replace(/\\D/g, "").slice(0,8))} /></label><button className="primary-button" disabled={mfaGateBusy || mfaGateCode.trim().length < 6}>{mfaGateBusy ? t("Verifying…") : t("Verify and continue")}</button></form> : <p>{t("Checking your sign-in assurance before loading account data.")}</p>}{mfaGateMessage && <p className="form-error" role="alert">{mfaGateMessage}<button type="button" className="text-button" onClick={() => {setMfaCheckedUserId(null);setMfaGateMessage("");setMfaCheckRetry((value) => value + 1);}}>{t("Retry security check")}</button></p>}<button type="button" className="secondary-button" onClick={() => void signOut()}>{t("Sign out")}</button></section></main>;
  }

  return (
    <div className={theme === "dark" ? "app-shell theme-dark" : "app-shell"}>
      <aside className="sidebar">
        <a className="brand" href="#" onClick={(event) => { event.preventDefault(); setSection("Today"); }}>
          <span className="brand-mark"><img src={brandIconUrl} alt="" /></span>
          <span>Glowing Palm Tree</span>
        </a>
        <div className="workspace-label">{t("YOUR TRAINING")}</div>
        <nav className="nav-list" aria-label={t("Main navigation")}>
          {([
            ["Today", LayoutDashboard], ["Training", Dumbbell], ["Routines", Check], ["Exercises", Dumbbell], ["Nutrition", Utensils], ["Progress", BarChart3], ["Community", Users],
          ] as const).map(([label, Icon]) => (
            <button key={label} className={section === label ? "nav-item active" : "nav-item"} onClick={() => setSection(label)}>
              <Icon size={18} /><span>{t(label)}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button className="nav-item" onClick={() => setShowAccount(true)}><Settings size={18} /><span>{t("Account & sync")}</span></button>
          <button className="nav-item" onClick={() => setShowHelp(true)}><CircleHelp size={18} /><span>{t("Help & support")}</span></button>
          <button className="profile-card profile-button" onClick={() => setShowAccount(true)}>
            <div className="avatar">{profileAvatarUrl ? <img src={profileAvatarUrl} alt={displayedName + " profile"} /> : user ? displayedName.slice(0, 1).toUpperCase() : "JD"}</div>
            <div className="profile-copy"><strong>{user ? displayedName : "Local profile"}</strong><span>{user ? "Synced account" : "Saved on this browser"}</span></div>
            <ChevronDown size={16} className="muted-icon" />
          </button>
        </div>
      </aside>

      <main className="main-panel">
        <header className="topbar">
          <div className="breadcrumbs"><span>My training</span><ChevronRight size={15} /><strong>{section}</strong></div>
          <div className="top-actions">
            {searchOpen && <input className="search-input" autoFocus aria-label="Search entries" placeholder="Search logs" value={search} onChange={(event) => setSearch(event.target.value)} />}
            <button className="icon-button" aria-label="Search" onClick={() => { setSearchOpen((open) => !open); if (searchOpen) setSearch(""); }}><Search size={18} /></button>
            <div className="date-switcher">
              <button className="date-step" onClick={() => moveDate(-1)} aria-label="Previous day"><ChevronRight className="flip" size={15} /></button>
              <input aria-label="Choose date" type="date" value={selectedDate} onChange={(event) => event.target.value && setSelectedDate(event.target.value)} />
              <button className="date-step" onClick={() => moveDate(1)} aria-label="Next day"><ChevronRight size={15} /></button>
            </div>
            <button className="account-button" onClick={() => setShowAccount(true)}>{user ? t("Synced") : t("Set up sync")}</button>
          </div>
        </header>

        <div className="content page-transition" key={section + "-" + language}>
          <section className="welcome-row">
            <div>
              <p className="eyebrow">{new Date(selectedDate + "T12:00:00").toLocaleDateString(languageLocales[language], { weekday: "long", day: "numeric", month: "long" }).toUpperCase()}</p>
              <h1>{t(sectionTitle[section])}</h1>
              {section === "Today" && <p className="subheading">{t("Keep your workouts and nutrition together in one daily log.")}</p>}
            </div>
            {section !== "Community" && <button className="primary-button" onClick={() => openForm(section === "Nutrition" ? "Meal" : "Strength")}><Plus size={18} /> Add an entry</button>}
          </section>

          {section === "Today" && !gettingStartedDismissed && <section className="panel getting-started">
            <div className="panel-heading"><div><p className="eyebrow">{t("WELCOME")}</p><h2>{t("Make this app yours")}</h2><p className="subheading">{t("A few quick steps to start building your training and nutrition history.")}</p></div><button className="icon-button" aria-label={t("Dismiss getting started")} onClick={() => { setGettingStartedDismissed(true); localStorage.setItem("glowingPalmTree.gettingStarted.v1","done"); }}><X size={16}/></button></div>
            <div className="getting-started-actions"><button className="secondary-button" onClick={() => { setSection("Nutrition"); setNutritionGoalsEditing(true); }}>{t("1 · Set nutrition goals")}</button><button className="secondary-button" onClick={() => { setSection("Routines"); setRoutineEditing(true); }}>{t("2 · Create a routine")}</button><button className="primary-button" onClick={() => openForm("Strength")}>{t("3 · Log a workout")}</button><button className="secondary-button" onClick={() => openForm("Meal")}>{t("Log your first meal")}</button></div>
          </section>}

          {section !== "Progress" && section !== "Exercises" && section !== "Community" && <section className="stats-grid" aria-label="Selected day's summary">
            <article className="stat-card">
              <div className="stat-top"><span className="stat-icon mint"><Activity size={18} /></span><span className="stat-label">{t("TRAINING TIME")}</span></div>
              <div className="stat-number number-pop" key={totalMinutes}>{minutesLabel(totalMinutes)}</div>
              <div className="stat-foot"><span className="positive">{workouts.length} workout{workouts.length === 1 ? "" : "s"}</span><span>{selectedDate === localDateKey() ? "today" : "selected day"}</span></div>
            </article>
            <article className="stat-card">
              <div className="stat-top"><span className="stat-icon peach"><Flame size={18} /></span><span className="stat-label">{t("ENERGY IN")}</span></div>
              <div className="stat-number number-pop" key={totalCalories}>{totalCalories.toLocaleString()} <small>kcal</small></div>
              <div className="stat-foot"><span>{meals.length} meal{meals.length === 1 ? "" : "s"} logged</span><span>{t("selected day")}</span></div>
            </article>
            <article className="stat-card">
              <div className="stat-top"><span className="stat-icon lavender"><Dumbbell size={18} /></span><span className="stat-label">{t("NUTRIENTS")}</span></div>
              <div className="stat-number number-pop" key={totalProtein}>{totalProtein} <small>g protein</small></div>
              <div className="stat-foot"><span>{totalCarbs} g carbs</span><span>{totalFat} g fat</span></div>
            </article>
          </section>}

          {section === "Community" ? <Community user={user} username={displayedName} onSignIn={() => setShowAccount(true)} translate={t} /> : section === "Routines" ? (
            <section className="routines-page">
              <div className="panel-heading routines-heading"><div><p className="eyebrow">{t("BUILD YOUR TRAINING SPLIT")}</p><h2>{t("Routines")}</h2><p className="subheading">{t("Save your go-to workouts, then log the sets you complete.")}</p></div><button className="primary-button" onClick={() => { setRoutineName(""); setRoutineSplit("Custom"); setRoutineDraftExercises([]); setExerciseQuery(""); setExerciseResults([]); setActiveExerciseDemo(null); setRoutineEditing(true); }}><Plus size={16}/> Create routine</button></div>
              {routineEditing && <section className="panel routine-builder">
                <div className="routine-builder-top"><div><p className="eyebrow">{t("NEW ROUTINE")}</p><h2>{t("Set up your workout")}</h2></div><button className="icon-button" onClick={() => setRoutineEditing(false)} aria-label="Close routine editor"><X size={17}/></button></div>
                <div className="form-two-col"><label>{t("Routine name")}<input value={routineName} onChange={(event) => setRoutineName(event.target.value)} placeholder="e.g. Push A" maxLength={80}/></label><label>{t("Training split")}<select value={routineSplit} onChange={(event) => { setRoutineSplit(event.target.value); if (!routineName.trim()) setRoutineName(event.target.value === "Custom" ? "" : event.target.value); }}><option value="Custom">{t("Custom")}</option><option value="Push / Pull / Legs">{t("Push / Pull / Legs")}</option><option value="Upper / Lower">{t("Upper / Lower")}</option><option value="Full Body">{t("Full Body")}</option><option value="Full Body Every Other Day">{t("Full Body Every Other Day")}</option><option value="Full Body x3">{t("Full Body x3")}</option></select></label></div>
                <label className="routine-search-label">{t("Find exercises")}<input value={exerciseQuery} onChange={(event) => setExerciseQuery(event.target.value)} placeholder="Search the exercise library" autoComplete="off"/></label>
                {exerciseQuery.trim().length >= 2 && <p className="exercise-demo-status">{exerciseLoading ? "Searching exercises…" : exerciseResults.length ? "Add exercises to this routine." : "No matches found. Try another name."}</p>}
                {!!exerciseResults.length && <div className="routine-search-results">{exerciseResults.slice(0,8).map((item) => { const added = routineDraftExercises.some((exercise) => exercise.exerciseId === item.id); return <div key={item.id} className="routine-search-result"><span className="exercise-result-thumb">{item.thumbnail ? <img src={item.thumbnail} alt="" loading="lazy"/> : <Dumbbell size={17}/>}</span><span className="exercise-result-copy"><strong>{item.name}</strong><small>{[(item.primaryMuscles ?? []).join(", ") || item.target,item.equipment].filter(Boolean).join(" · ")}</small></span><button type="button" className={added ? "routine-add-button added" : "routine-add-button"} disabled={added} onClick={() => setRoutineDraftExercises((current) => [...current,{ exerciseId:item.id,name:item.name,target:(item.primaryMuscles ?? []).join(", ") || item.target || null,equipment:item.equipment ?? null,plannedSets:3,plannedReps:8 }])}>{added ? "Added" : "+ Add"}</button></div>; })}</div>}
                <div className="routine-exercise-list"><div className="routine-exercise-list-head"><div><p className="eyebrow">{t("WORKOUT PLAN")}</p><h3>{routineDraftExercises.length} exercise{routineDraftExercises.length === 1 ? "" : "s"}</h3></div><span>{routineDraftExercises.reduce((sum,item) => sum + item.plannedSets,0)} planned sets</span></div>
                  {routineDraftExercises.map((item,index) => <div className="routine-plan-row" key={item.exerciseId}><div className="routine-order">{String(index+1).padStart(2,"0")}</div><div className="routine-plan-copy"><strong>{item.name}</strong><small>{[item.target,item.equipment].filter(Boolean).join(" · ") || "Exercise"}</small></div><label>{t("Sets")}<input type="number" min="1" max="12" value={item.plannedSets} onChange={(event) => setRoutineDraftExercises((current) => current.map((x) => x.exerciseId === item.exerciseId ? {...x,plannedSets:Math.max(1,Math.min(12,Number(event.target.value)||1))} : x))}/></label><label>{t("Reps")}<input type="number" min="1" max="100" value={item.plannedReps} onChange={(event) => setRoutineDraftExercises((current) => current.map((x) => x.exerciseId === item.exerciseId ? {...x,plannedReps:Math.max(1,Math.min(100,Number(event.target.value)||1))} : x))}/></label><button className="text-button" onClick={() => setRoutineDraftExercises((current) => current.filter((x) => x.exerciseId !== item.exerciseId))}>{t("Remove")}</button></div>)}
                  {!routineDraftExercises.length && <p className="routine-empty">{t("Search above and add exercises to build your routine.")}</p>}
                </div>
                {formError && <p className="form-error">{formError}</p>}<div className="routine-builder-actions"><button className="secondary-button" onClick={() => setRoutineEditing(false)}>Cancel</button><button className="primary-button" disabled={routineSaving || !routineName.trim() || !routineDraftExercises.length} onClick={() => void saveRoutine()}>{routineSaving ? "Saving…" : "Save routine"}</button></div>
              </section>}
              <div className="routine-card-grid">{routines.map((routine) => <article className="panel routine-card" key={routine.id}><div className="routine-card-top"><span className="routine-card-icon"><Dumbbell size={18}/></span><button className="delete-button" aria-label={"Delete " + routine.name} onClick={() => void deleteRoutine(routine)}><Trash2 size={15}/></button></div><p className="eyebrow">{routine.split}</p><h3>{routine.name}</h3><p className="routine-card-meta">{routine.exercises.length} exercises · {routine.exercises.reduce((sum,item) => sum + item.plannedSets,0)} sets</p><div className="routine-card-exercises">{routine.exercises.slice(0,4).map((item) => <span key={item.exerciseId}>{item.name} <small>{item.plannedSets} × {item.plannedReps}</small></span>)}{routine.exercises.length > 4 && <small>+{routine.exercises.length - 4} more</small>}</div><button className="primary-button routine-start-button" onClick={() => startRoutine(routine)}><Dumbbell size={15}/> Start workout</button></article>)}{!routines.length && !routineEditing && <div className="panel routine-empty-state"><span className="routine-card-icon"><Dumbbell size={20}/></span><h3>{t("No routines saved yet")}</h3><p>{t("Create a Push/Pull/Legs, Upper/Lower, Full Body, or custom workout plan.")}</p><button className="secondary-button" onClick={() => {setRoutineName("");setRoutineSplit("Custom");setRoutineDraftExercises([]);setExerciseQuery("");setActiveExerciseDemo(null);setRoutineEditing(true);}}>{t("Create your first routine")}</button></div>}</div>
            </section>
          ) : section === "Exercises" ? (
            <section className="exercise-library">
              <div className="exercise-library-heading"><div><p className="eyebrow">{t("MOVEMENT LIBRARY")}</p><h1>{t("Find an exercise")}</h1><p className="subheading">{t("Watch a demonstration and review the movement cues.")}</p></div></div>
              <div className="exercise-library-layout">
                <section className="panel exercise-focus">
                  {activeExerciseDemo ? <>
                    <p className="eyebrow">{t("EXERCISE DETAILS")}</p><h2>{activeExerciseDemo.name}</h2>
                    <p className="exercise-meta">{[activeExerciseDemo.equipment, activeExerciseDemo.target, activeExerciseDemo.difficulty].filter(Boolean).join(" · ") || "Exercise"}</p>
                    <div className="exercise-muscle-tags">{activeExerciseDemo.primaryMuscles.map((muscle) => <span key={muscle}>{muscle}</span>)}</div>
                    {activeExerciseDemo.media.mp4 ? <video className="exercise-library-video" key={activeExerciseDemo.id} src={activeExerciseDemo.media.mp4} poster={activeExerciseDemo.media.poster ?? undefined} controls loop muted playsInline /> : <div className="exercise-video-empty">{t("No video is available for this exercise.")}</div>}
                    <div className="exercise-detail-tabs">{(["Statistics", "History", "How to"] as const).map((tab) => <button key={tab} className={exerciseDetailTab === tab ? "selected" : ""} onClick={() => setExerciseDetailTab(tab)}>{tab}</button>)}</div>
                    {exerciseDetailTab === "How to" ? <div className="exercise-instructions">{activeExerciseDemo.instructions.length ? <ol>{activeExerciseDemo.instructions.map((step,index)=><li key={index}>{step}</li>)}</ol> : <p>{t("No instructions are available yet.")}</p>}{activeExerciseDemo.tips.length > 0 && <p className="exercise-demo-tip">{activeExerciseDemo.tips.join(" ")}</p>}</div> : exerciseDetailTab === "Statistics" ? <div className="exercise-statistics">{exerciseProgress.sets.length ? <>
                      <div className="exercise-stat-grid"><div><small>{t("BEST WEIGHT")}</small><strong>{exerciseProgress.bestWeightKg ? exerciseProgress.bestWeightKg + " kg" : "Bodyweight"}</strong></div><div><small>{t("EST. 1RM")}</small><strong>{exerciseProgress.estimatedOneRepMaxKg ? exerciseProgress.estimatedOneRepMaxKg.toFixed(1) + " kg" : "—"}</strong></div><div><small>{t("SETS LOGGED")}</small><strong>{exerciseProgress.sets.length}</strong></div></div>
                      <p className="exercise-chart-title">{t("Best weight by session · last 12 weeks")}</p>
                      <div className="exercise-weight-chart">{exerciseProgress.points.slice(-12).map((point) => <div key={point.date} className="exercise-weight-column" title={point.bestWeightKg + " kg · " + point.date}><span>{point.bestWeightKg || "BW"}</span><div><i style={{ height: Math.max(8, point.bestWeightKg / exerciseChartMax * 100) + "%" }} /></div><small>{point.date.slice(5)}</small></div>)}</div>
                    </> : <div className="exercise-empty-history"><strong>{t("No set data yet")}</strong><span>Log this exercise with weight and reps to start your statistics.</span></div>}</div> : <div className="exercise-history-list">{exerciseProgress.sessions.length ? exerciseProgress.sessions.map(({ entry, exercise }) => { const best = exercise.sets.filter((set) => set.reps > 0).reduce((top, set) => !top || set.weightKg > top.weightKg ? set : top, null as ExerciseSet | null); return <div key={entry.id + exercise.exerciseId}><span><strong>{new Date(entry.date + "T12:00:00").toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</strong><small>{entry.title}</small></span><b>{best ? best.weightKg ? best.weightKg + " kg × " + best.reps : "Bodyweight × " + best.reps : "—"}</b><small>{exercise.sets.filter((set) => set.reps > 0).length} sets</small></div>; }) : <div className="exercise-empty-history"><strong>{t("No exercise history yet")}</strong><span>Logged sets for this exercise will appear here.</span></div>}</div>}
                  </> : <div className="exercise-focus-empty"><Dumbbell size={28}/><h2>{t("Select an exercise")}</h2><p>{t("Choose an exercise from the library to see its demonstration and guidance.")}</p></div>}
                </section>
                <aside className="panel exercise-library-panel">
                  <div className="panel-heading"><div><p className="eyebrow">LIBRARY</p><h2>Exercises</h2></div><span className="exercise-count">{exerciseResults.length}</span></div>
                  <label className="exercise-library-search"><Search size={16}/><input value={exerciseQuery} onChange={(event) => { setExerciseQuery(event.target.value); setActiveExerciseDemo(null); }} placeholder="Search exercises" autoComplete="off" /></label>
                  <div className="exercise-filter-row"><select aria-label="Filter by equipment" value={exerciseEquipmentFilter} onChange={(event) => setExerciseEquipmentFilter(event.target.value)}><option>{t("All equipment")}</option>{Array.from(new Set(exerciseResults.map((item) => item.equipment).filter((value): value is string => Boolean(value)))).sort().map((value) => <option key={value}>{value}</option>)}</select><select aria-label="Filter by muscle" value={exerciseMuscleFilter} onChange={(event) => setExerciseMuscleFilter(event.target.value)}><option>{t("All muscles")}</option>{Array.from(new Set(exerciseResults.map((item) => item.target).filter((value): value is string => Boolean(value)))).sort().map((value) => <option key={value}>{value}</option>)}</select></div>
                  {exerciseQuery.trim().length >= 2 && <p className="exercise-demo-status" aria-live="polite">{exerciseLoading ? "Searching exercises…" : exerciseResults.length ? "Select an exercise to view its demo." : "No matches found. Try another name."}</p>}
                  <div className="exercise-library-results">{exerciseResults.filter((item) => (exerciseEquipmentFilter === "All equipment" || item.equipment === exerciseEquipmentFilter) && (exerciseMuscleFilter === "All muscles" || item.target === exerciseMuscleFilter)).map((item) => <button key={item.id} className={activeExerciseDemo?.id === item.id ? "selected" : ""} onClick={() => void showExerciseDemo(item)}><span className="exercise-result-thumb">{item.thumbnail ? <img src={item.thumbnail} alt="" loading="lazy" /> : <Dumbbell size={17}/>}</span><span className="exercise-result-copy"><strong>{item.name}</strong><small>{[(item.primaryMuscles ?? []).join(", ") || item.target, item.equipment].filter(Boolean).join(" · ")}</small></span><ChevronRight size={15}/></button>)}</div>
                  {exerciseLoading && <p className="exercise-demo-status">{t("Loading demonstration…")}</p>}{!exerciseQuery.trim() && <p className="exercise-library-hint">{t("Search by exercise name to browse demonstrations.")}</p>}
                </aside>
              </div>
            </section>
          ) : section === "Progress" ? (
            <section className="panel progress-panel">
              <div className="panel-heading"><div><p className="eyebrow">{t("LAST 7 DAYS")}</p><h2>{t("Training time")}</h2></div></div>
              <div className="chart" role="img" aria-label="Training minutes by day for the seven days before the selected date">
                {recentDays.map((day) => <div className="chart-column" key={day.key}>
                  <span className="chart-value">{day.minutes ? minutesLabel(day.minutes) : "—"}</span>
                  <div className="chart-track"><span style={{ height: Math.max(day.minutes ? 8 : 0, (day.minutes / maxMinutes) * 100) + "%" }} /></div>
                  <span className="chart-label">{day.label}</span>
                </div>)}
              </div>
              <p className="subheading">{t("Log workouts to build your personal training history.")}</p>
              <section className="progress-subsection volume-subsection">
                <div className="progress-subsection-heading"><h3>{t("Weekly lifting volume")}</h3><span>{t("kg × reps")}</span></div>
                <div className="chart volume-chart" role="img" aria-label={t("Lifting volume by day for the selected week")}>
                  {recentStrengthVolume.map((day) => <div className="chart-column" key={day.key}>
                    <span className="chart-value">{day.volume ? Math.round(day.volume).toLocaleString() : "—"}</span>
                    <div className="chart-track"><span style={{ height: Math.max(day.volume ? 8 : 0, day.volume / maxStrengthVolume * 100) + "%" }} /></div>
                    <span className="chart-label">{day.label}</span>
                  </div>)}
                </div>
                {!recentStrengthVolume.some((day) => day.volume > 0) && <p className="subheading">{t("Log weighted sets to see your weekly lifting volume.")}</p>}
              </section>
              <div className="weekly-summary"><div><small>{t("THIS WEEK")}</small><strong>{recentDays.reduce((sum, day) => sum + day.minutes, 0)} min</strong><span>{t("training time")}</span></div><div><small>{t("WORKOUTS")}</small><strong>{recentDays.reduce((sum, day) => sum + entries.filter((entry) => entry.date === day.key && entry.type !== "Meal").length, 0)}</strong><span>{t("sessions logged")}</span></div><div><small>{t("MEALS")}</small><strong>{recentDays.reduce((sum, day) => sum + entries.filter((entry) => entry.date === day.key && entry.type === "Meal").length, 0)}</strong><span>{t("meals logged")}</span></div></div>
              <section className="progress-subsection"><h3>{t("Personal records")}</h3>{personalRecords.length ? <div className="personal-record-grid">{personalRecords.slice(0,6).map((record) => <div key={record.id}><strong>{record.name}</strong><span>{record.weight} kg · {record.reps} reps</span></div>)}</div> : <p className="subheading">{t("Log exercise sets to see your personal records.")}</p>}</section>
              <section className="progress-subsection"><h3>{t("Body weight")}</h3><form className="body-weight-form" onSubmit={(event) => void addBodyMetric(event)}><label>{t("Weight (kg)")}<input type="number" min="0.1" max="1000" step="0.1" value={bodyWeightDraft} onChange={(event) => setBodyWeightDraft(event.target.value)} placeholder="e.g. 72.5" required/></label><button className="primary-button" type="submit" disabled={bodyMetricSaving}>{bodyMetricSaving ? t("Saving…") : t("Log weight")}</button></form>{bodyMetrics.length ? <div className="body-weight-history">{bodyMetrics.slice(0,8).map((metric) => <div key={metric.id}><span>{new Date(metric.measured_on + "T12:00:00").toLocaleDateString(languageLocales[language],{day:"numeric",month:"short"})}</span><strong>{metric.weight_kg} kg</strong></div>)}</div> : <p className="subheading">{t("Add a measurement to start your weight history.")}</p>}{bodyMetrics.length > 1 && <div className="body-weight-chart" role="img" aria-label={t("Body weight trend")}>{bodyMetrics.slice(0,8).reverse().map((metric) => { const weights = bodyMetrics.slice(0,8).map((item) => item.weight_kg); const minWeight = Math.min(...weights); const maxWeight = Math.max(...weights); const range = Math.max(1, maxWeight - minWeight); return <div className="body-weight-chart-column" key={metric.id} title={metric.weight_kg + " kg"}><span>{metric.weight_kg}</span><i style={{ height: Math.max(8, ((metric.weight_kg - minWeight) / range) * 100) + "%" }} /><small>{metric.measured_on.slice(5)}</small></div>; })}</div>}</section>
            </section>
          ) : (
            <div className="dashboard-grid">
              {section === "Nutrition" && <section className="panel nutrition-goals-panel">
                <div className="panel-heading"><div><p className="eyebrow">{t("YOUR DAILY TARGETS")}</p><h2>{t("Nutrition goals")}</h2></div><button className="text-button" onClick={() => { setNutritionGoalDraft({ calories: nutritionGoals.calories ? String(nutritionGoals.calories) : "", protein: nutritionGoals.protein ? String(nutritionGoals.protein) : "", carbs: nutritionGoals.carbs ? String(nutritionGoals.carbs) : "", fat: nutritionGoals.fat ? String(nutritionGoals.fat) : "" }); setNutritionGoalsEditing((editing) => !editing); }}>{nutritionGoalsEditing ? "Close" : Object.values(nutritionGoals).some(Boolean) ? "Edit goals" : "Set daily limits"}</button></div>
                {nutritionGoalsEditing && <form className="nutrition-goals-form" onSubmit={(event) => void saveNutritionGoals(event)}>
                  <label>Calories (kcal)<input type="number" min="0" max="100000" step="50" value={nutritionGoalDraft.calories} onChange={(event) => setNutritionGoalDraft((draft) => ({ ...draft, calories: event.target.value }))} placeholder="e.g. 2200" /></label>
                  <label>Protein (g)<input type="number" min="0" max="10000" step="1" value={nutritionGoalDraft.protein} onChange={(event) => setNutritionGoalDraft((draft) => ({ ...draft, protein: event.target.value }))} placeholder="e.g. 150" /></label>
                  <label>{t("Carbohydrates (g)")}<input type="number" min="0" max="10000" step="1" value={nutritionGoalDraft.carbs} onChange={(event) => setNutritionGoalDraft((draft) => ({ ...draft, carbs: event.target.value }))} placeholder="e.g. 250" /></label>
                  <label>Fat (g)<input type="number" min="0" max="10000" step="1" value={nutritionGoalDraft.fat} onChange={(event) => setNutritionGoalDraft((draft) => ({ ...draft, fat: event.target.value }))} placeholder="e.g. 70" /></label>
                  <div className="nutrition-goals-actions"><button type="button" className="secondary-button" onClick={() => setNutritionGoalsEditing(false)}>Cancel</button><button type="submit" className="primary-button" disabled={nutritionGoalsSaving}>{nutritionGoalsSaving ? "Saving…" : "Save targets"}</button></div>
                </form>}
                <div className="nutrition-goal-grid">{nutritionGoalMetrics.map((metric) => { const goal = nutritionGoals[metric.key]; const remaining = goal - metric.current; const percent = goal ? Math.min(100, metric.current / goal * 100) : 0; return <div className="nutrition-goal-card" key={metric.key}><div className="nutrition-goal-heading"><span>{metric.label}</span><strong>{metric.current.toLocaleString()} <small>{metric.unit}</small>{goal ? " / " + goal.toLocaleString() : ""}</strong></div><div className="nutrition-goal-track"><i style={{ width: percent + "%" }} /></div><small>{goal ? metric.key === "calories" ? remaining >= 0 ? remaining.toLocaleString() + " kcal remaining" : Math.abs(remaining).toLocaleString() + " kcal over limit" : remaining >= 0 ? remaining.toLocaleString() + " " + metric.unit + " to target" : Math.abs(remaining).toLocaleString() + " " + metric.unit + " over target" : "No daily target set"}</small></div>; })}</div>
                {nutritionGoalsMessage && <p className="inline-message" role="status">{nutritionGoalsMessage}</p>}
                <p className="nutrition-goals-note">{t("Targets are personal tracking aids; the app does not restrict food logging when a limit is reached.")}</p>
              </section>}
              <section className="panel activity-panel">
                <div className="panel-heading">
                  <div><p className="eyebrow">{section === "Nutrition" ? "MEALS" : section === "Training" ? "WORKOUTS" : "YOUR TIMELINE"}</p><h2>{section === "Today" ? "Today’s log" : section === "Training" ? "Training history" : "Food log"}</h2></div>
                  <button className="text-button" onClick={() => setSection(section === "Nutrition" ? "Today" : "Training")}>{section === "Today" ? "View history" : "Today"} <ChevronRight size={15} /></button>
                </div>
                <div className="timeline">
                  {loadingEntries ? <div className="empty-state"><strong>{t("Loading your account…")}</strong></div> : visibleEntries.length ? visibleEntries.map((entry) => {
                    const Icon = iconFor[entry.type];
                    return <article className="timeline-item" key={entry.id}>
                      <div className="timeline-time">{section === "Training" ? entry.date.slice(5) : entry.time}</div>
                      <div className={"timeline-icon " + entry.type.toLowerCase()}><Icon size={17} /></div>
                      <div className="timeline-copy">
                        <div className="entry-heading"><strong>{entry.title}</strong><span className="entry-tag">{entry.type}</span></div>
                        {entry.foodSource && <a className="food-source-link" href={"https://fdc.nal.usda.gov/food-details/" + entry.foodFdcId + "/nutrients"} target="_blank" rel="noreferrer">Source: USDA FoodData Central</a>}
                        {!!entry.nutrientData && Object.keys(entry.nutrientData).length > 0 && <details className="micro-details"><summary>Micronutrient details</summary><div>{Object.entries(entry.nutrientData).filter(([name]) => !/^(energy|protein|carbohydrate, by difference|total lipid \(fat\))/i.test(name)).map(([name,value]) => <span key={name}>{name}: {value}</span>)}</div></details>}
                        <p>{entry.detail || [
                          entry.durationMinutes ? minutesLabel(entry.durationMinutes) : "",
                          entry.distanceKm ? entry.distanceKm + " km" : "",
                          entry.calories ? entry.calories + " kcal" : "",
                          entry.exercises ? entry.exercises + " exercises" : "",
                        ].filter(Boolean).join(" · ") || "Logged"}</p>
                      </div>
                      <button className="delete-button" onClick={() => void removeEntry(entry)} aria-label={"Delete " + entry.title}><Trash2 size={15} /></button>
                    </article>;
                  }) : <div className="empty-state"><div className="empty-icon"><Activity size={20} /></div><strong>No entries yet</strong><span>Add a workout or meal to start building your log.</span><button className="text-button" onClick={() => openForm(section === "Nutrition" ? "Meal" : "Strength")}><Plus size={15} /> Add your first entry</button></div>}
                </div>
                {message && <p className="inline-message">{message}</p>}
                {section === "Today" && <button className="add-inline" onClick={() => openForm()}><Plus size={16} /> Add to this day</button>}
              </section>

              {section !== "Training" && <section className="panel nutrition-panel">
                <div className="panel-heading">
                  <div><p className="eyebrow">{t("FUEL & RECOVER")}</p><h2>{t("Nutrition")}</h2></div>
                  <button className="round-arrow" aria-label="Open nutrition" onClick={() => setSection("Nutrition")}><ChevronRight size={17} /></button>
                </div>
                <div className="calorie-row"><div><strong>{totalCalories.toLocaleString()}</strong><span> kcal logged{nutritionGoals.calories ? " / " + nutritionGoals.calories : ""}</span></div><span className="remaining">{meals.length} meal{meals.length === 1 ? "" : "s"}</span></div>
                {nutritionGoals.calories > 0 && <div className="nutrition-bar" role="progressbar" aria-label={t("Calories")} aria-valuenow={Math.min(totalCalories, nutritionGoals.calories)} aria-valuemin={0} aria-valuemax={nutritionGoals.calories}><span style={{ width: Math.min(100, totalCalories / nutritionGoals.calories * 100) + "%" }} /></div>}
                <div className="macro-list">
                  {nutritionGoalMetrics.filter((metric) => metric.key !== "calories").map((metric) => { const goal = nutritionGoals[metric.key]; const percent = goal ? Math.min(100, metric.current / goal * 100) : Math.min(metric.current, 100); const dot = metric.key === "protein" ? "protein" : metric.key === "carbs" ? "carbs" : "fats"; return <div className="macro-line" key={metric.key}><div><span className={"macro-dot " + dot} />{t(metric.label)}</div><strong>{metric.current} <small>g</small></strong><div className="macro-track" role="progressbar" aria-label={t(metric.label)} aria-valuenow={goal ? Math.min(metric.current, goal) : metric.current} aria-valuemin={0} aria-valuemax={goal || 100}><i style={{ width: percent + "%" }} /></div><span className="macro-goal-copy">{goal ? metric.current + " / " + goal + " g" : t("No daily target set")}</span></div>; })}
                </div>
                <button className="nutrition-goal-link" onClick={() => setSection("Nutrition")}>{Object.values(nutritionGoals).some(Boolean) ? t("Edit goals") : t("Set daily limits")} <ChevronRight size={14}/></button>
                {!!Object.keys(micronutrientTotals).length && <details className="micro-totals"><summary>{t("Micronutrient totals")}</summary><div>{Object.entries(micronutrientTotals).sort(([a],[b]) => a.localeCompare(b)).map(([name,value]) => <span key={name}>{name}: {Math.round(value * 100) / 100}</span>)}</div></details>}
                <button className="nutrition-add" onClick={() => openForm("Meal")}><Plus size={15} /> Log food</button>
              </section>}
            </div>
          )}

          <footer className="sync-note"><span className="sync-pulse" /> {message || (user ? "Synced to your account" : "Saved in this browser · sign in to sync across devices")}</footer>
        </div>
      </main>

      {showForm && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowForm(false); }}>
        <form className={"entry-modal entry-form " + (kind === "Strength" ? "strength-session-modal" : "")} onSubmit={(event) => void saveEntry(event)}>
          <div className="modal-head"><div><p className="eyebrow">{t("QUICK LOG")}</p><h2>{t("Add to your day")}</h2></div><button type="button" className="icon-button" onClick={() => setShowForm(false)} aria-label="Close"><X size={18} /></button></div>
          <label>Entry type
            <select value={kind} onChange={(event) => setKind(event.target.value as EntryKind)}>
              <option value="Strength">{t("Strength")}</option><option value="Run">{t("Run")}</option><option value="Ride">{t("Ride")}</option><option value="Walk">{t("Walk")}</option><option value="Meal">{t("Meal")}</option>
            </select>
          </label>
          <label>Name
            <input autoFocus value={title} onChange={(event) => setTitle(event.target.value)} placeholder={kind === "Meal" ? "e.g. Breakfast" : kind === "Strength" ? "e.g. Full body workout" : "e.g. Easy morning run"} required />
          </label>
          <div className="form-two-col">
            <label>{t("Date")}<input type="date" value={selectedDate} onChange={(event) => setSelectedDate(event.target.value)} required /></label>
            <label>{t("Time")}<input type="time" value={time} onChange={(event) => setTime(event.target.value)} /></label>
          </div>
          {kind !== "Meal" && <div className="form-two-col">
            <label>{t("Duration (minutes)")}<input type="number" min="0" step="1" value={duration} onChange={(event) => setDuration(event.target.value)} placeholder="45" /></label>
            {kind === "Run" || kind === "Ride" || kind === "Walk" ? <label>{t("Distance (km)")}<input type="number" min="0" step="0.1" value={distance} onChange={(event) => setDistance(event.target.value)} placeholder="5.0" /></label> : <label>Exercises<input type="number" min="0" step="1" value={exercises} onChange={(event) => setExercises(event.target.value)} placeholder="6" /></label>}
          </div>}
          {kind === "Strength" && <section className="exercise-demo-picker">
            <label className="exercise-demo-label">Exercise demonstrations
              <input value={exerciseQuery} onChange={(event) => { setExerciseQuery(event.target.value); setActiveExerciseDemo(null); }} placeholder="Search exercises, e.g. bench press" autoComplete="off" />
            </label>
            {exerciseQuery.trim().length >= 2 && <p className="exercise-demo-status" aria-live="polite">{exerciseLoading ? "Loading exercise…" : exerciseResults.length ? "Choose an exercise to view its demonstration." : "No matches found. Try another name."}</p>}
            {!!exerciseResults.length && <div className="exercise-demo-results">{exerciseResults.map((item) => <button type="button" key={item.id} onClick={() => void showExerciseDemo(item)}><strong>{item.name}</strong><span>{[item.target, item.equipment, item.difficulty].filter(Boolean).join(" · ")}</span></button>)}</div>}
            {activeExerciseDemo && <div className="exercise-demo-detail">
              <strong>{activeExerciseDemo.name}</strong>
              <span>{[activeExerciseDemo.target, activeExerciseDemo.equipment, activeExerciseDemo.difficulty].filter(Boolean).join(" · ")}</span>
              {activeExerciseDemo.media.mp4 ? <video key={activeExerciseDemo.id} src={activeExerciseDemo.media.mp4} poster={activeExerciseDemo.media.poster ?? undefined} controls loop muted playsInline /> : <p className="exercise-demo-status">A video is not available for this exercise.</p>}
              {!!activeExerciseDemo.instructions.length && <ol>{activeExerciseDemo.instructions.map((step, index) => <li key={index}>{step}</li>)}</ol>}
              {!!activeExerciseDemo.tips.length && <p className="exercise-demo-tip">{activeExerciseDemo.tips.join(" ")}</p>}
              <button type="button" className="secondary-button" onClick={startWorkoutWithExercise}>{t("Log this exercise")}</button>
            </div>}
            {!!workoutExercises.length && <section className="rest-timer" aria-label={t("Rest timer")}><div><strong>{t("Rest timer")}</strong><span>{restSeconds > 0 ? `${Math.floor(restSeconds / 60)}:${String(restSeconds % 60).padStart(2, "0")}` : t("Rest complete")}</span></div><div className="rest-timer-controls"><button type="button" className="secondary-button" onClick={() => { setRestSeconds(60); setRestRunning(false); }}>60s</button><button type="button" className="secondary-button" onClick={() => { setRestSeconds(90); setRestRunning(false); }}>90s</button><button type="button" className="secondary-button" onClick={() => { setRestSeconds(120); setRestRunning(false); }}>120s</button><button type="button" className="primary-button" onClick={() => setRestRunning((running) => !running)}>{restRunning ? t("Pause") : restSeconds === 0 ? t("Start again") : t("Start rest")}</button></div></section>}{!!workoutExercises.length && <div className="exercise-workout-list"><strong>{t("In this workout")}</strong>{workoutExercises.map((item) => <div className="workout-exercise-card" key={item.exerciseId}><div className="workout-exercise-heading"><span>{item.name}</span><button type="button" aria-label={"Remove " + item.name} onClick={() => removeExerciseFromWorkout(item.exerciseId)}>{t("Remove")}</button></div><div className="workout-set-heading"><span>{t("SET")}</span><span>{t("WEIGHT (KG)")}</span><span>{t("REPS")}</span></div>{item.sets.map((set,index)=><div className="workout-set-row" key={index}><span>{index + 1}</span><input aria-label={item.name + " set " + (index + 1) + " weight in kilograms"} type="number" min="0" step="0.5" value={set.weight} onChange={(event) => updateWorkoutSet(item.exerciseId,index,"weight",event.target.value)} placeholder="0" /><input aria-label={item.name + " set " + (index + 1) + " reps"} type="number" min="1" step="1" value={set.reps} onChange={(event) => updateWorkoutSet(item.exerciseId,index,"reps",event.target.value)} placeholder="8" /><button type="button" className="remove-set-button" onClick={() => removeWorkoutSet(item.exerciseId,index)} disabled={item.sets.length === 1} aria-label={"Remove set " + (index + 1)}>×</button></div>)}<button type="button" className="add-set-button" onClick={() => addWorkoutSet(item.exerciseId)}>{t("＋ Add set")}</button></div>)}</div>}
            <p className="exercise-demo-attribution">Demonstrations and instructions by <a href="https://workoutxapp.com/" target="_blank" rel="noreferrer">WorkoutX</a>.</p>
          </section>}
          {kind === "Meal" && <section className="food-picker">
            <div className="food-shortcut-groups">
              {!!foodShortcuts.filter((food) => food.favorite).length && <section><strong>{t("Favourites")}</strong><div>{foodShortcuts.filter((food) => food.favorite).slice(0,6).map((food) => <div className="food-shortcut-card" key={food.id}><button type="button" className="food-shortcut" onClick={() => applyFoodShortcut(food)}>{food.name}<span>{food.calories} kcal</span></button><button type="button" className="food-favorite-toggle" aria-label={t("Remove from favourites")} onClick={() => toggleFoodFavorite(food)}>★</button></div>)}</div></section>}
              {!!foodShortcuts.length && <section><strong>{t("Recent foods")}</strong><div>{foodShortcuts.slice(0,5).map((food) => <div className="food-shortcut-card" key={food.id}><button type="button" className="food-shortcut" onClick={() => applyFoodShortcut(food)}>{food.name}<span>{food.calories} kcal</span></button><button type="button" className="food-favorite-toggle" aria-label={food.favorite ? t("Remove from favourites") : t("Add to favourites")} onClick={() => toggleFoodFavorite(food)}>{food.favorite ? "★" : "☆"}</button></div>)}</div></section>}
            </div>
            <details className="custom-food-builder"><summary>{t("Create a custom food")}</summary><div className="form-two-col"><label>{t("Food name")}<input value={customFoodName} onChange={(event) => setCustomFoodName(event.target.value)} placeholder="e.g. Homemade smoothie" maxLength={100}/></label><label>{t("Calories")}<input type="number" min="0" value={customFoodMacros.calories} onChange={(event) => setCustomFoodMacros((v) => ({...v,calories:event.target.value}))}/></label><label>Protein (g)<input type="number" min="0" step="0.1" value={customFoodMacros.protein} onChange={(event) => setCustomFoodMacros((v) => ({...v,protein:event.target.value}))}/></label><label>Carbs (g)<input type="number" min="0" step="0.1" value={customFoodMacros.carbs} onChange={(event) => setCustomFoodMacros((v) => ({...v,carbs:event.target.value}))}/></label><label>Fat (g)<input type="number" min="0" step="0.1" value={customFoodMacros.fat} onChange={(event) => setCustomFoodMacros((v) => ({...v,fat:event.target.value}))}/></label></div><button type="button" className="secondary-button" disabled={customFoodName.trim().length<2} onClick={saveCustomFood}>Save and log custom food</button></details>
            <div className="food-search-label">Find a food in USDA FoodData Central
              <div className="food-search-row"><input value={foodQuery} onChange={(event) => setFoodQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void searchFoodDatabase(); } }} placeholder="Start typing, e.g. oats" aria-label="Search USDA foods" autoComplete="off" /></div>
            </div>
            {!selectedFood && foodQuery.trim().length >= 2 && <p className="food-search-status" aria-live="polite">{foodSearchLoading ? "Searching USDA foods…" : foodResults.length ? "Tap a food to fill in its nutrition." : "No matches yet. Try another spelling."}</p>}
            {!!foodResults.length && <div className="food-results">{foodResults.map((food) => <button type="button" key={food.fdcId} onClick={() => void chooseFood(food)}><span className="food-result-copy"><strong>{food.description}</strong><span>{food.dataType}{food.brandOwner ? " · " + food.brandOwner : ""}</span></span><span className="food-calories">{food.caloriesPer100g == null ? "—" : Math.round(food.caloriesPer100g)} kcal / 100 g</span></button>)}</div>}
            {selectedFood && <div className="food-selection"><strong>{selectedFood.description}</strong><span>USDA {selectedFood.dataType} · serving {selectedFood.servingAmount} {selectedFood.servingUnit}</span><label>{t("Servings")}<input type="number" min="0" step="0.25" value={foodServings} onChange={(event) => changeFoodServings(event.target.value)} /></label><div className="food-nutrient-preview">{Object.entries(scaleNutrients(selectedFood, Number(foodServings) || 0)).filter(([name]) => !/^(energy|protein|carbohydrate, by difference|total lipid \\(fat\\))/i.test(name)).slice(0, 8).map(([name,value]) => <span key={name}>{name}: {value}</span>)}</div><a href={"https://fdc.nal.usda.gov/food-details/" + selectedFood.fdcId + "/nutrients"} target="_blank" rel="noreferrer">{t("View USDA food record")}</a></div>}
            <p className="food-attribution">Food composition data from <a href="https://fdc.nal.usda.gov/" target="_blank" rel="noreferrer">USDA FoodData Central</a>.</p>
          </section>}
          {kind === "Meal" && <section className="meal-goal-preview">
            <div className="meal-goal-preview-heading"><strong>{t("YOUR DAILY TARGETS")}</strong><button type="button" className="text-button" onClick={() => { setShowForm(false); setSection("Nutrition"); setNutritionGoalsEditing(true); }}>{Object.values(nutritionGoals).some(Boolean) ? t("Edit goals") : t("Set daily limits")}</button></div>
            <div>{nutritionGoalMetrics.map((metric) => { const draftValue = metric.key === "calories" ? Number(calories) || 0 : metric.key === "protein" ? Number(protein) || 0 : metric.key === "carbs" ? Number(carbs) || 0 : Number(fat) || 0; const projected = metric.current + draftValue; const goal = nutritionGoals[metric.key]; return <span key={metric.key}><small>{t(metric.label)}</small><strong>{projected.toLocaleString()}{goal ? " / " + goal.toLocaleString() : ""} {metric.unit}</strong></span>; })}</div>
          </section>}
          {kind === "Meal" && <div className="form-two-col">
            <label>Calories (kcal)<input type="number" min="0" step="1" value={calories} onChange={(event) => setCalories(event.target.value)} placeholder="450" /></label>
            <label>Protein (g)<input type="number" min="0" step="0.1" value={protein} onChange={(event) => setProtein(event.target.value)} placeholder="25" /></label>
            <label>Carbs (g)<input type="number" min="0" step="0.1" value={carbs} onChange={(event) => setCarbs(event.target.value)} placeholder="40" /></label>
            <label>Fat (g)<input type="number" min="0" step="0.1" value={fat} onChange={(event) => setFat(event.target.value)} placeholder="15" /></label>
          </div>}
          {kind === "Meal" && <button type="button" className="secondary-button save-meal-button" disabled={title.trim().length < 2} onClick={saveCurrentMealShortcut}>{t("Save this meal for later")}</button>}
          <label>Notes <span className="optional">{t("(optional)")}</span>
            <textarea value={detail} onChange={(event) => setDetail(event.target.value)} placeholder="Add any useful details" rows={3} />
          </label>
          {formError && <p className="form-error">{formError}</p>}
          <div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setShowForm(false)}>Cancel</button><button type="submit" className="primary-button"><Plus size={16} /> Save entry</button></div>
        </form>
      </div>}

      {profileEditorFile && <ProfilePhotoEditor file={profileEditorFile} onCancel={() => setProfileEditorFile(null)} onApply={(file) => { setProfileFile(file); setProfileEditorFile(null); setProfileMessage(""); }} />}

      {showHelp && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowHelp(false); }}>
        <section className="entry-modal help-modal" role="dialog" aria-modal="true" aria-labelledby="help-title">
          <div className="modal-head"><div><p className="eyebrow">{t("SUPPORT CENTER")}</p><h2 id="help-title">{t("Help & support")}</h2></div><button type="button" className="icon-button" onClick={() => setShowHelp(false)} aria-label={t("Close")}><X size={18} /></button></div>
          <p className="subheading">{t("Find a quick answer or get help from the Glowing Palm Tree team.")}</p>
          <section className="help-topic-grid" aria-label={t("Quick help")}>
            <button type="button" className="help-topic" onClick={() => { setShowHelp(false); setSection("Training"); }}><strong>{t("Workout logging")}</strong><span>{t("Log activities and strength sessions.")}</span></button>
            <button type="button" className="help-topic" onClick={() => { setShowHelp(false); setSection("Nutrition"); }}><strong>{t("Food and nutrition")}</strong><span>{t("Search foods, log meals, and manage goals.")}</span></button>
            <button type="button" className="help-topic" onClick={() => { setShowHelp(false); setSection("Routines"); }}><strong>{t("Routines")}</strong><span>{t("Build and edit your training plans.")}</span></button>
            <button type="button" className="help-topic" onClick={() => { setShowHelp(false); setShowAccount(true); }}><strong>{t("Account and sync")}</strong><span>{t("Sign-in, profile, security, and device sync.")}</span></button>
          </section>
          <section className="help-faq">
            <h3>{t("Common questions")}</h3>
            <details><summary>{t("How do I sync my phone and PC?")}</summary><p>{t("Sign in with the same account on both devices. Your account entries sync when both devices are online.")}</p></details>
            <details><summary>{t("Why did saving an entry fail?")}</summary><p>{t("Check your connection first. If the message mentions database setup or permissions, the required Supabase migration must be applied by the app owner.")}</p></details>
            <details><summary>{t("How do I report a community post or reply?")}</summary><p>{t("Use the report option on the post or reply. For account or safety concerns, contact support.")}</p></details>
          </section>
          <section className="help-contact">
            <div><h3>{t("Still need help?")}</h3><p>{t("Email support with a description of the issue. Please do not include your password.")}</p></div>
            <a className="primary-button help-email-button" href="mailto:vitorandrade0926@gmail.com?subject=Glowing%20Palm%20Tree%20support">{t("Email support")}</a>
          </section>
        </section>
      </div>}

      {showAccount && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowAccount(false); }}>
        <section className="entry-modal account-modal">
          <div className="modal-head"><div><p className="eyebrow">{t("PHONE + PC")}</p><h2>{t("Account & sync")}</h2></div><button type="button" className="icon-button" onClick={() => setShowAccount(false)} aria-label="Close"><X size={18} /></button></div>
          <section className="appearance-setting"><div><strong>{t("Appearance")}</strong><span>{t("Choose your display mode.")}</span></div><div className="theme-options"><button type="button" className={theme === "bright" ? "selected" : ""} onClick={() => setTheme("bright")}>{t("Bright")}</button><button type="button" className={theme === "dark" ? "selected" : ""} onClick={() => setTheme("dark")}>{t("Dark")}</button></div></section>
          <section className="appearance-setting language-setting"><div><strong>{t("Language")}</strong><span>{t("Choose your language.")}</span></div><select aria-label={t("Language")} value={language} onChange={(event) => setLanguage(event.target.value as Language)}>{languageOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></section>
          {!isSupabaseConfigured ? <div className="setup-notice">
            <strong>{t("Local mode is active")}</strong>
            <p>Your entries are saved in this browser. Add your Supabase project URL and publishable key to a local <code>.env</code> file to turn on accounts and phone/PC sync.</p>
          </div> : user ? <div className="setup-notice">
            <strong>{t("Signed in as")} {displayedName}</strong><p>{t("Your account entries sync across devices. Local browser entries stay here until you import them.")}</p>
            {message && <p className="inline-message">{message}</p>}
            {localEntriesCount > 0 && <button className="secondary-button" onClick={() => void importLocalData()}>Import {localEntriesCount} local entr{localEntriesCount === 1 ? "y" : "ies"}</button>}
            <form className="profile-form" onSubmit={(event) => void saveProfile(event)}><label>{t("Username")}<input value={profileUsername} onChange={(event) => setProfileUsername(event.target.value)} maxLength={24} minLength={2} placeholder="Choose a username" required /></label><div className="profile-photo-field"><span className="profile-photo-label">Profile picture <span className="optional">{t("(optional)")}</span></span><div className="profile-photo-row">{(profileFilePreview || profileAvatarUrl) && <img className="profile-photo-preview" src={profileFilePreview || profileAvatarUrl} alt="Profile photo preview" />}<label className="photo-choose-button" htmlFor="profile-photo-input">{profileFile ? "Change photo" : "Choose photo"}</label><input id="profile-photo-input" className="photo-file-input" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => { const file = event.target.files?.[0]; event.currentTarget.value = ""; if (!file) return; if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) { setProfileMessage("Choose a JPG, PNG, or WebP image."); return; } if (file.size > 15 * 1024 * 1024) { setProfileMessage("Choose an image smaller than 15 MB."); return; } setProfileMessage(""); setProfileEditorFile(file); }} /></div>{profileFile && <span className="profile-file-name">{t("Photo cropped and ready to save.")}</span>}</div>{profileMessage && <p className="inline-message">{profileMessage}</p>}<button className="secondary-button" type="submit" disabled={profileSaving}>{profileSaving ? "Saving…" : "Save profile"}</button></form>
            <section className="account-data-actions mfa-settings"><h3>{t("Two-step sign-in")}</h3><p className="subheading">{t("Add an authenticator app as a second sign-in step. You will need it on phone and PC.")}</p>{!mfaFactors.length && !mfaEnrollment && <button className="secondary-button" disabled={mfaBusy} onClick={() => void startMfaEnrollment()}>{mfaBusy ? t("Setting up…") : t("Set up authenticator")}</button>}{mfaFactors.map((factor) => <div className="mfa-factor-row" key={factor.id}><span>{factor.friendlyName || t("Authenticator app")} · {t("Enabled")}</span><button className="secondary-button" disabled={mfaBusy} onClick={() => void removeMfaFactor(factor.id)}>{t("Remove authenticator")}</button></div>)}{mfaEnrollment && <div className="mfa-enrollment"><p>{t("Scan this QR code with an authenticator app, then enter its current code.")}</p><img src={mfaEnrollment.qrCode} alt={t("Authenticator setup QR code")} /><p><strong>{t("Setup key")}</strong> <code>{mfaEnrollment.secret}</code></p><label>{t("Authenticator code")}<input inputMode="numeric" autoComplete="one-time-code" value={mfaCode} onChange={(event) => setMfaCode(event.target.value.replace(/\\D/g, "").slice(0,8))} /></label><button className="primary-button" disabled={mfaBusy || mfaCode.trim().length < 6} onClick={() => void confirmMfaEnrollment()}>{mfaBusy ? t("Verifying…") : t("Verify and enable")}</button><button className="secondary-button" disabled={mfaBusy} onClick={() => {setMfaEnrollment(null);setMfaCode("");}}>{t("Cancel setup")}</button></div>}{mfaMessage && <p className="inline-message" role="status">{mfaMessage}</p>}</section>
            <section className="settings-blocked-members"><h3>{t("Blocked members")}</h3><p className="subheading">{t("Manage members you have blocked in the community.")}</p>{blockedMembersLoading && <p className="subheading">{t("Loading blocked members…")}</p>}{blockedMembersMessage && <p className="inline-message" role="status">{blockedMembersMessage}</p>}{!blockedMembersLoading && !blockedMembers.length && !blockedMembersMessage && <p className="subheading">{t("No blocked members.")}</p>}{blockedMembers.map((member) => <div className="blocked-member-setting" key={member.blocked_id}><span><strong>{member.username || t("Member")}</strong><small>{member.blocked_id}</small></span><button className="secondary-button" disabled={blockedMembersLoading} onClick={() => void unblockCommunityMember(member.blocked_id)}>{t("Unblock")}</button></div>)}</section>
            <div className="account-data-actions"><h3>{t("Your data")}</h3><button className="secondary-button" onClick={() => void exportAccountData()} disabled={exportingData}>{exportingData ? t("Preparing export…") : t("Download my data")}</button>{accountActionMessage && <p className="inline-message" role="status">{accountActionMessage}</p>}</div>
            <div className="account-data-actions account-delete-actions"><h3>{t("Delete account")}</h3><p className="subheading">{t("This permanently removes your account, training entries, routines, community content, and profile photo.")}</p>{!deleteConfirmOpen ? <button className="secondary-button" onClick={() => {setDeleteConfirmOpen(true);setAccountActionMessage("");}}>{t("Delete my account")}</button> : <div className="delete-confirm-panel"><label>{t("Type DELETE to confirm")}<input value={deleteConfirmText} onChange={(event) => setDeleteConfirmText(event.target.value)} autoComplete="off"/></label><button className="danger-button" disabled={deleteConfirmText !== "DELETE" || deletingAccount} onClick={() => void deleteAccountAndData()}>{deletingAccount ? t("Deleting…") : t("Permanently delete account")}</button><button className="secondary-button" onClick={() => {setDeleteConfirmOpen(false);setDeleteConfirmText("");}}>{t("Cancel")}</button></div>}</div>
            <button className="secondary-button" onClick={() => void signOut()}>{t("Sign out")}</button>
          </div> : <form className="account-form" onSubmit={(event) => void submitAccount(event)}>
            <div className="mode-tabs"><button type="button" className={accountMode === "signin" ? "selected" : ""} onClick={() => { setAccountMode("signin"); setMessage(""); }}>{t("Sign in")}</button><button type="button" className={accountMode === "signup" ? "selected" : ""} onClick={() => { setAccountMode("signup"); setMessage(""); }}>{t("Create account")}</button></div>
            <label>{t("Email")}<input type="email" autoComplete="email" value={accountEmail} onChange={(event) => setAccountEmail(event.target.value)} required /></label>
            <label>{t("Password")}<input type="password" autoComplete={accountMode === "signin" ? "current-password" : "new-password"} minLength={accountMode === "signup" ? 12 : 1} value={accountPassword} onChange={(event) => setAccountPassword(event.target.value)} required /></label>
            {accountMode === "signup" && <><label>{t("Username")}<input type="text" autoComplete="nickname" minLength={2} maxLength={24} value={accountUsername} onChange={(event) => setAccountUsername(event.target.value)} placeholder="Choose a username" required /></label><p className="subheading">{t("You can add a profile picture later; it’s optional.")}</p><label className="consent-check"><input type="checkbox" checked={ageConfirmed} onChange={(event) => setAgeConfirmed(event.target.checked)} required /><span>{legal.ageCheck}</span></label><label className="consent-check"><input type="checkbox" required /><span>{legal.termsCheck}</span></label></>}
            {message && <p className="form-error">{message}</p>}
            <p className="subheading">{t("Sign in on both devices to see the same training log.")}</p>
            <button className="primary-button" type="submit" disabled={!authReady}>{accountMode === "signin" ? "Sign in" : "Create account"}</button>
          </form>}
          <details className="settings-legal" id="privacy-and-community">
            <summary>{legal.privacy} · {legal.terms}</summary>
            {legal.privacySections.map((item) => <section key={item.heading}><h3>{item.heading}</h3><p>{item.body}</p></section>)}
            <p className="legal-support"><a href="mailto:vitorandrade0926@gmail.com?subject=Glowing%20Palm%20Tree%20privacy%20or%20data%20request">{legal.support}: vitorandrade0926@gmail.com</a></p>
            {user && <a className="legal-delete-link" href={"mailto:vitorandrade0926@gmail.com?subject=" + encodeURIComponent("Account and data deletion request") + "&body=" + encodeURIComponent("Please delete my Glowing Palm Tree account and associated data.\n\nUsername: " + displayedName + "\nAccount email: " + (user.email ?? ""))}>{legal.deleteRequest}</a>}
            <section><h3>{legal.community}</h3>{legal.termsSections.map((item) => <div key={item.heading}><h4>{item.heading}</h4><p>{item.body}</p></div>)}</section>
            <p className="legal-health-note">{legal.healthNote}</p>
          </details>
        </section>
      </div>}
    </div>
  );
}

export default App;