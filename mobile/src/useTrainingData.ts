import { useEffect, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { entryToRow, rowToEntry, type Entry, type NewEntry, type TrainingEntryRow } from "./types";
import { isSupabaseConfigured, Storage, supabase } from "./supabase";
import { safeUserError } from "../../src/lib/safeUserError";

const storageKey = "stride.training.entries.v1";

async function readLocalEntries(): Promise<Entry[]> {
  try {
    const saved = await Storage.getItem(storageKey);
    return saved ? JSON.parse(saved) as Entry[] : [];
  } catch {
    return [];
  }
}

function friendlyError(error: { message: string }) {
  return safeUserError(error, "Email or password is incorrect.");
}

async function fetchCloudEntries(userId: string): Promise<Entry[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("training_entries")
    .select("id,type,title,entry_date,entry_time,detail,duration_minutes,distance_km,calories,protein,carbs,fat,exercises,nutrient_data,food_source,food_fdc_id,exercise_logs")
    .eq("user_id", userId)
    .order("entry_date", { ascending: false })
    .order("entry_time", { ascending: false });
  if (error) throw new Error(friendlyError(error));
  return (data ?? []).map((row) => rowToEntry(row as TrainingEntryRow));
}

export function useTrainingData() {
  const [localEntries, setLocalEntries] = useState<Entry[]>([]);
  const [cloudEntries, setCloudEntries] = useState<Entry[]>([]);
  const [localReady, setLocalReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(!isSupabaseConfigured);
  const [loadingEntries, setLoadingEntries] = useState(true);
  const [message, setMessage] = useState("");
  const activeUserId = useRef<string | null>(null);
  const entries = user ? cloudEntries : localEntries;

  useEffect(() => {
    let active = true;
    void readLocalEntries().then((saved) => {
      if (!active) return;
      setLocalEntries(saved);
      setLocalReady(true);
      setLoadingEntries(false);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      return;
    }
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextUser = session?.user ?? null;
      if (activeUserId.current !== (nextUser?.id ?? null)) {
        activeUserId.current = nextUser?.id ?? null;
        setCloudEntries([]);
        setLoadingEntries(Boolean(nextUser));
      }
      setUser(nextUser);
      setMessage("");
      setAuthReady(true);
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!localReady) return;
    void Storage.setItem(storageKey, JSON.stringify(localEntries)).catch(() => {
      setMessage("This phone could not save the latest entry.");
    });
  }, [localEntries, localReady]);

  useEffect(() => {
    const client = supabase;
    if (!client || !user) {
      setLoadingEntries(false);
      return;
    }
    let active = true;
    setLoadingEntries(true);
    const upsert = (row: TrainingEntryRow) => {
      const entry = rowToEntry(row);
      setCloudEntries((current) => [...current.filter((item) => item.id !== entry.id), entry]
        .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time)));
    };
    const channel = client
      .channel("training-entries-" + user.id)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "training_entries", filter: "user_id=eq." + user.id }, (payload) => {
        upsert(payload.new as TrainingEntryRow);
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "training_entries", filter: "user_id=eq." + user.id }, (payload) => {
        upsert(payload.new as TrainingEntryRow);
      })
      .subscribe();

    void fetchCloudEntries(user.id)
      .then((loaded) => {
        if (!active) return;
        setCloudEntries(loaded);
        setMessage("Synced to your account");
      })
      .catch((error: unknown) => {
        if (!active) return;
        setMessage(safeUserError(error, "Could not load your account entries."));
        setCloudEntries([]);
      })
      .finally(() => {
        if (active) setLoadingEntries(false);
      });

    return () => {
      active = false;
      void client.removeChannel(channel);
    };
  }, [user?.id]);

  async function refreshEntries() {
    if (!supabase || !user) return;
    setLoadingEntries(true);
    try {
      setCloudEntries(await fetchCloudEntries(user.id));
      setMessage("Synced to your account");
    } catch (error) {
      setMessage(safeUserError(error, "Could not refresh your entries."));
    } finally {
      setLoadingEntries(false);
    }
  }

  async function signIn(email: string, password: string) {
    if (!supabase) {
      setMessage("Add your Supabase project settings to enable account sync.");
      return false;
    }
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setMessage(friendlyError(error));
      return false;
    }
    return true;
  }

  async function signUp(email: string, password: string, username: string) {
    if (password.length < 12) { setMessage("Use a password with at least 12 characters."); return false; }
    if (!supabase) {
      setMessage("Add your Supabase project settings to enable account sync.");
      return false;
    }
    const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { username } } });
    if (error) {
      setMessage(friendlyError(error));
      return false;
    }
    if (!data.session) {
      setMessage("Account created. Check your email to confirm it, then sign in.");
      return true;
    }
    setMessage("Account created and signed in.");
    return true;
  }

  async function signOut() {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) setMessage(friendlyError(error));
  }

  async function addEntry(entry: NewEntry) {
    if (supabase && user) {
      const { data, error } = await supabase
        .from("training_entries")
        .insert(entryToRow(entry, user.id))
        .select("id,type,title,entry_date,entry_time,detail,duration_minutes,distance_km,calories,protein,carbs,fat,exercises,nutrient_data,food_source,food_fdc_id,exercise_logs")
        .single();
      if (error) throw new Error(friendlyError(error));
      setCloudEntries((current) => [...current, rowToEntry(data as TrainingEntryRow)]);
      setMessage("Saved to your account");
      return;
    }
    const localEntry: Entry = {
      ...entry,
      id: typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now()),
    };
    setLocalEntries((current) => [...current, localEntry]);
    setMessage("Saved on this phone");
  }

  async function importLocalEntries() {
    if (!supabase || !user || localEntries.length === 0) return 0;
    const { data, error } = await supabase
      .from("training_entries")
      .insert(localEntries.map((entry) => entryToRow(entry, user.id)))
      .select("id,type,title,entry_date,entry_time,detail,duration_minutes,distance_km,calories,protein,carbs,fat,exercises,nutrient_data,food_source,food_fdc_id,exercise_logs");
    if (error) throw new Error(friendlyError(error));
    const imported = (data ?? []).map((row) => rowToEntry(row as TrainingEntryRow));
    setCloudEntries((current) => [...current, ...imported]);
    setLocalEntries([]);
    setMessage("Imported " + imported.length + " local entries to your account");
    return imported.length;
  }

  async function clearLocalEntries() {
    setLocalEntries([]);
    await Storage.removeItem(storageKey);
  }

  async function deleteEntry(id: string) {
    if (supabase && user) {
      const { error } = await supabase.from("training_entries").delete().eq("id", id);
      if (error) throw new Error(friendlyError(error));
      setCloudEntries((current) => current.filter((entry) => entry.id !== id));
      return;
    }
    setLocalEntries((current) => current.filter((entry) => entry.id !== id));
  }

  return {
    entries, user, authReady, loadingEntries, message, localEntriesCount: localEntries.length,
    setMessage, signIn, signUp, signOut, addEntry, importLocalEntries, deleteEntry, clearLocalEntries, refreshEntries,
  };
}