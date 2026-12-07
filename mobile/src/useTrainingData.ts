import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { entryToRow, rowToEntry, type Entry, type NewEntry, type TrainingEntryRow } from "./types";
import { isSupabaseConfigured, Storage, supabase } from "./supabase";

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
  return error.message || "Something went wrong. Please try again.";
}

export function useTrainingData() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(!isSupabaseConfigured);
  const [loadingEntries, setLoadingEntries] = useState(true);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    if (!supabase) {
      setAuthReady(true);
      return () => { active = false; };
    }
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setUser(session?.user ?? null);
      setMessage("");
      setAuthReady(true);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (isSupabaseConfigured && user) return () => { active = false; };

    void readLocalEntries().then((saved) => {
      if (active) {
        setEntries(saved);
        setLoadingEntries(false);
      }
    });
    return () => { active = false; };
  }, [user?.id]);

  useEffect(() => {
    if (isSupabaseConfigured && user) return;
    void Storage.setItem(storageKey, JSON.stringify(entries)).catch(() => {
      setMessage("This phone could not save the latest entry.");
    });
  }, [entries, user]);

  useEffect(() => {
    if (!supabase || !user) return;
    let active = true;
    setLoadingEntries(true);
    void supabase
      .from("training_entries")
      .select("id,type,title,entry_date,entry_time,detail,duration_minutes,distance_km,calories,protein,carbs,fat,exercises")
      .order("entry_date", { ascending: false })
      .order("entry_time", { ascending: false })
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setMessage(friendlyError(error));
        } else {
          setEntries((data ?? []).map((row) => rowToEntry(row as TrainingEntryRow)));
          setMessage("Synced to your account");
        }
        setLoadingEntries(false);
      });
    return () => { active = false; };
  }, [user?.id]);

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

  async function signUp(email: string, password: string) {
    if (!supabase) {
      setMessage("Add your Supabase project settings to enable account sync.");
      return false;
    }
    const { data, error } = await supabase.auth.signUp({ email, password });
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
        .select("id,type,title,entry_date,entry_time,detail,duration_minutes,distance_km,calories,protein,carbs,fat,exercises")
        .single();
      if (error) throw new Error(friendlyError(error));
      setEntries((current) => [...current, rowToEntry(data as TrainingEntryRow)]);
      setMessage("Saved to your account");
      return;
    }

    const localEntry: Entry = {
      ...entry,
      id: typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now()),
    };
    setEntries((current) => [...current, localEntry]);
    setMessage("Saved on this phone");
  }

  async function deleteEntry(id: string) {
    if (supabase && user) {
      const { error } = await supabase.from("training_entries").delete().eq("id", id);
      if (error) throw new Error(friendlyError(error));
    }
    setEntries((current) => current.filter((entry) => entry.id !== id));
  }

  return {
    entries, user, authReady, loadingEntries, message,
    setMessage, signIn, signUp, signOut, addEntry, deleteEntry,
  };
}