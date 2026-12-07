import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Activity, BarChart3, Bike, Check, ChevronDown, ChevronRight,
  CircleHelp, Dumbbell, Footprints, Flame, LayoutDashboard, Plus,
  Search, Settings, Trash2, Utensils, X
} from "lucide-react";

type EntryKind = "Run" | "Ride" | "Walk" | "Strength" | "Meal";
type Section = "Today" | "Training" | "Nutrition" | "Progress";
type Entry = {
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
};

const storageKey = "stride.training.entries.v1";
const iconFor: Record<EntryKind, typeof Activity> = {
  Run: Footprints, Ride: Bike, Walk: Activity, Strength: Dumbbell, Meal: Utensils,
};

function localDateKey(date = new Date()) {
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

function loadEntries(): Entry[] {
  try {
    const saved = localStorage.getItem(storageKey);
    return saved ? JSON.parse(saved) as Entry[] : [];
  } catch {
    return [];
  }
}

function minutesLabel(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return rest + " min";
  return rest ? hours + "h " + rest + "m" : hours + "h";
}

function prettyDate(date: string) {
  if (!date) return "";
  return new Date(date + "T12:00:00").toLocaleDateString(undefined, {
    weekday: "long", day: "numeric", month: "long",
  });
}

function App() {
  const [section, setSection] = useState<Section>("Today");
  const [entries, setEntries] = useState<Entry[]>(loadEntries);
  const [selectedDate, setSelectedDate] = useState(localDateKey());
  const [showForm, setShowForm] = useState(false);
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
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState("");

  useEffect(() => {
    localStorage.setItem(storageKey, JSON.stringify(entries));
  }, [entries]);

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
    setShowForm(true);
  }

  function saveEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim()) return;
    const numberValue = (value: string) => Math.max(0, Number(value) || 0);
    const entry: Entry = {
      id: typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now()),
      type: kind,
      title: title.trim(),
      date: selectedDate,
      time: time || "12:00",
      detail: detail.trim(),
      durationMinutes: numberValue(duration),
      distanceKm: numberValue(distance),
      calories: kind === "Meal" ? numberValue(calories) : 0,
      protein: kind === "Meal" ? numberValue(protein) : 0,
      carbs: kind === "Meal" ? numberValue(carbs) : 0,
      fat: kind === "Meal" ? numberValue(fat) : 0,
      exercises: kind === "Strength" ? numberValue(exercises) : 0,
    };
    setEntries((current) => [...current, entry]);
    setShowForm(false);
    setSection(kind === "Meal" ? "Nutrition" : "Today");
  }

  function deleteEntry(id: string) {
    setEntries((current) => current.filter((entry) => entry.id !== id));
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
  const sectionTitle: Record<Section, string> = {
    Today: "Your day, in motion.",
    Training: "Training history",
    Nutrition: "Nutrition log",
    Progress: "Your progress",
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#" onClick={(event) => { event.preventDefault(); setSection("Today"); }}>
          <span className="brand-mark"><Activity size={21} strokeWidth={2.5} /></span>
          <span>stride<span className="brand-period">.</span></span>
        </a>
        <div className="workspace-label">YOUR TRAINING</div>
        <nav className="nav-list" aria-label="Main navigation">
          {([
            ["Today", LayoutDashboard], ["Training", Dumbbell], ["Nutrition", Utensils], ["Progress", BarChart3],
          ] as const).map(([label, Icon]) => (
            <button key={label} className={section === label ? "nav-item active" : "nav-item"} onClick={() => setSection(label)}>
              <Icon size={18} /><span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button className="nav-item"><Settings size={18} /><span>Settings</span></button>
          <button className="nav-item"><CircleHelp size={18} /><span>Help & support</span></button>
          <div className="profile-card">
            <div className="avatar">JD</div>
            <div className="profile-copy"><strong>Local profile</strong><span>Saved on this browser</span></div>
            <ChevronDown size={16} className="muted-icon" />
          </div>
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
          </div>
        </header>

        <div className="content">
          <section className="welcome-row">
            <div>
              <p className="eyebrow">{prettyDate(selectedDate).toUpperCase()}</p>
              <h1>{sectionTitle[section]}</h1>
              <p className="subheading">Keep your workouts and nutrition together in one daily log.</p>
            </div>
            <button className="primary-button" onClick={() => openForm(section === "Nutrition" ? "Meal" : "Strength")}><Plus size={18} /> Add an entry</button>
          </section>

          {section !== "Progress" && <section className="stats-grid" aria-label="Selected day's summary">
            <article className="stat-card">
              <div className="stat-top"><span className="stat-icon mint"><Activity size={18} /></span><span className="stat-label">TRAINING TIME</span></div>
              <div className="stat-number">{minutesLabel(totalMinutes)}</div>
              <div className="stat-foot"><span className="positive">{workouts.length} workout{workouts.length === 1 ? "" : "s"}</span><span>{selectedDate === localDateKey() ? "today" : "selected day"}</span></div>
            </article>
            <article className="stat-card">
              <div className="stat-top"><span className="stat-icon peach"><Flame size={18} /></span><span className="stat-label">ENERGY IN</span></div>
              <div className="stat-number">{totalCalories.toLocaleString()} <small>kcal</small></div>
              <div className="stat-foot"><span>{meals.length} meal{meals.length === 1 ? "" : "s"} logged</span><span>selected day</span></div>
            </article>
            <article className="stat-card">
              <div className="stat-top"><span className="stat-icon lavender"><Dumbbell size={18} /></span><span className="stat-label">NUTRIENTS</span></div>
              <div className="stat-number">{totalProtein} <small>g protein</small></div>
              <div className="stat-foot"><span>{totalCarbs} g carbs</span><span>{totalFat} g fat</span></div>
            </article>
          </section>}

          {section === "Progress" ? (
            <section className="panel progress-panel">
              <div className="panel-heading"><div><p className="eyebrow">LAST 7 DAYS</p><h2>Training time</h2></div></div>
              <div className="chart" role="img" aria-label="Training minutes by day for the seven days before the selected date">
                {recentDays.map((day) => <div className="chart-column" key={day.key}>
                  <span className="chart-value">{day.minutes ? minutesLabel(day.minutes) : "—"}</span>
                  <div className="chart-track"><span style={{ height: Math.max(day.minutes ? 8 : 0, (day.minutes / maxMinutes) * 100) + "%" }} /></div>
                  <span className="chart-label">{day.label}</span>
                </div>)}
              </div>
              <p className="subheading">Log workouts to build your personal training history.</p>
            </section>
          ) : (
            <div className="dashboard-grid">
              <section className="panel activity-panel">
                <div className="panel-heading">
                  <div><p className="eyebrow">{section === "Nutrition" ? "MEALS" : section === "Training" ? "WORKOUTS" : "YOUR TIMELINE"}</p><h2>{section === "Today" ? "Today’s log" : section === "Training" ? "Training history" : "Food log"}</h2></div>
                  <button className="text-button" onClick={() => setSection(section === "Nutrition" ? "Today" : "Training")}>{section === "Today" ? "View history" : "Today"} <ChevronRight size={15} /></button>
                </div>
                <div className="timeline">
                  {visibleEntries.length ? visibleEntries.map((entry) => {
                    const Icon = iconFor[entry.type];
                    return <article className="timeline-item" key={entry.id}>
                      <div className="timeline-time">{section === "Training" || section === "Nutrition" ? entry.date.slice(5) : entry.time}</div>
                      <div className={"timeline-icon " + entry.type.toLowerCase()}><Icon size={17} /></div>
                      <div className="timeline-copy">
                        <div className="entry-heading"><strong>{entry.title}</strong><span className="entry-tag">{entry.type}</span></div>
                        <p>{entry.detail || [
                          entry.durationMinutes ? minutesLabel(entry.durationMinutes) : "",
                          entry.distanceKm ? entry.distanceKm + " km" : "",
                          entry.calories ? entry.calories + " kcal" : "",
                          entry.exercises ? entry.exercises + " exercises" : "",
                        ].filter(Boolean).join(" · ") || "Logged"}</p>
                      </div>
                      <button className="delete-button" onClick={() => deleteEntry(entry.id)} aria-label={"Delete " + entry.title}><Trash2 size={15} /></button>
                    </article>;
                  }) : <div className="empty-state"><div className="empty-icon"><Activity size={20} /></div><strong>No entries yet</strong><span>Add a workout or meal to start building your log.</span><button className="text-button" onClick={() => openForm(section === "Nutrition" ? "Meal" : "Strength")}><Plus size={15} /> Add your first entry</button></div>}
                </div>
                {section === "Today" && <button className="add-inline" onClick={() => openForm()}><Plus size={16} /> Add to this day</button>}
              </section>

              {section !== "Training" && <section className="panel nutrition-panel">
                <div className="panel-heading">
                  <div><p className="eyebrow">FUEL & RECOVER</p><h2>Nutrition</h2></div>
                  <button className="round-arrow" aria-label="Open nutrition" onClick={() => setSection("Nutrition")}><ChevronRight size={17} /></button>
                </div>
                <div className="calorie-row"><div><strong>{totalCalories.toLocaleString()}</strong><span> kcal logged</span></div><span className="remaining">{meals.length} meal{meals.length === 1 ? "" : "s"}</span></div>
                <div className="macro-list">
                  <div className="macro-line"><div><span className="macro-dot protein" />Protein</div><strong>{totalProtein} <small>g</small></strong><div className="macro-track"><i style={{ width: Math.min(totalProtein, 100) + "%" }} /></div></div>
                  <div className="macro-line"><div><span className="macro-dot carbs" />Carbs</div><strong>{totalCarbs} <small>g</small></strong><div className="macro-track"><i style={{ width: Math.min(totalCarbs, 100) + "%" }} /></div></div>
                  <div className="macro-line"><div><span className="macro-dot fats" />Fat</div><strong>{totalFat} <small>g</small></strong><div className="macro-track"><i style={{ width: Math.min(totalFat, 100) + "%" }} /></div></div>
                </div>
                <button className="nutrition-add" onClick={() => openForm("Meal")}><Plus size={15} /> Log food</button>
              </section>}
            </div>
          )}

          <footer className="sync-note"><span className="sync-pulse" /> Saved in this browser · phone and PC account sync comes next</footer>
        </div>
      </main>

      {showForm && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowForm(false); }}>
        <form className="entry-modal entry-form" onSubmit={saveEntry}>
          <div className="modal-head"><div><p className="eyebrow">QUICK LOG</p><h2>Add to your day</h2></div><button type="button" className="icon-button" onClick={() => setShowForm(false)} aria-label="Close"><X size={18} /></button></div>
          <label>Entry type
            <select value={kind} onChange={(event) => setKind(event.target.value as EntryKind)}>
              <option>Strength</option><option>Run</option><option>Ride</option><option>Walk</option><option>Meal</option>
            </select>
          </label>
          <label>Name
            <input autoFocus value={title} onChange={(event) => setTitle(event.target.value)} placeholder={kind === "Meal" ? "e.g. Breakfast" : kind === "Strength" ? "e.g. Full body workout" : "e.g. Easy morning run"} required />
          </label>
          <div className="form-two-col">
            <label>Date<input type="date" value={selectedDate} onChange={(event) => setSelectedDate(event.target.value)} required /></label>
            <label>Time<input type="time" value={time} onChange={(event) => setTime(event.target.value)} /></label>
          </div>
          {kind !== "Meal" && <div className="form-two-col">
            <label>Duration (minutes)<input type="number" min="0" step="1" value={duration} onChange={(event) => setDuration(event.target.value)} placeholder="45" /></label>
            {kind === "Run" || kind === "Ride" || kind === "Walk" ? <label>Distance (km)<input type="number" min="0" step="0.1" value={distance} onChange={(event) => setDistance(event.target.value)} placeholder="5.0" /></label> : <label>Exercises<input type="number" min="0" step="1" value={exercises} onChange={(event) => setExercises(event.target.value)} placeholder="6" /></label>}
          </div>}
          {kind === "Meal" && <div className="form-two-col">
            <label>Calories (kcal)<input type="number" min="0" step="1" value={calories} onChange={(event) => setCalories(event.target.value)} placeholder="450" /></label>
            <label>Protein (g)<input type="number" min="0" step="1" value={protein} onChange={(event) => setProtein(event.target.value)} placeholder="25" /></label>
            <label>Carbs (g)<input type="number" min="0" step="1" value={carbs} onChange={(event) => setCarbs(event.target.value)} placeholder="40" /></label>
            <label>Fat (g)<input type="number" min="0" step="1" value={fat} onChange={(event) => setFat(event.target.value)} placeholder="15" /></label>
          </div>}
          <label>Notes <span className="optional">(optional)</span>
            <textarea value={detail} onChange={(event) => setDetail(event.target.value)} placeholder="Add any useful details" rows={3} />
          </label>
          <div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setShowForm(false)}>Cancel</button><button type="submit" className="primary-button"><Plus size={16} /> Save entry</button></div>
        </form>
      </div>}
    </div>
  );
}

export default App;