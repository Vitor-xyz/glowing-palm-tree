import { useState, type FormEvent } from "react";
import {
  Activity, BarChart3, Bike, Check, ChevronDown, ChevronRight,
  CircleHelp, Dumbbell, Footprints, Flame, LayoutDashboard, Plus,
  Search, Settings, Utensils, X
} from "lucide-react";

type Entry = { type: "Run" | "Strength" | "Ride" | "Meal"; title: string; detail: string; time: string };
type Section = "Today" | "Training" | "Nutrition" | "Progress";

const initialEntries: Entry[] = [
  { type: "Run", title: "Easy morning run", detail: "5.2 km · 32 min", time: "07:10" },
  { type: "Strength", title: "Upper body", detail: "6 exercises · 42 min", time: "12:25" },
  { type: "Meal", title: "Lunch", detail: "Chicken bowl · 640 kcal", time: "13:05" },
];

const icons = { Run: Footprints, Strength: Dumbbell, Ride: Bike, Meal: Utensils };
const weekDays: Array<[string, string, boolean]> = [["T","1",true],["W","2",true],["T","3",false],["F","4",true],["S","5",true],["S","6",false],["M","7",true]];

function App() {
  const [section, setSection] = useState<Section>("Today");
  const [entries, setEntries] = useState(initialEntries);
  const [showForm, setShowForm] = useState(false);
  const [kind, setKind] = useState<Entry["type"]>("Strength");
  const [title, setTitle] = useState("");
  const [detail, setDetail] = useState("");

  function saveEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim()) return;
    setEntries((current) => [{ type: kind, title: title.trim(), detail: detail.trim() || "Added just now", time: "Now" }, ...current]);
    setTitle("");
    setDetail("");
    setShowForm(false);
    setSection(kind === "Meal" ? "Nutrition" : "Today");
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#" onClick={() => setSection("Today")}>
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
              {label === "Today" && <span className="nav-dot" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button className="nav-item"><Settings size={18} /><span>Settings</span></button>
          <button className="nav-item"><CircleHelp size={18} /><span>Help & support</span></button>
          <div className="profile-card">
            <div className="avatar">JD</div>
            <div className="profile-copy"><strong>Jordan Davis</strong><span>Personal account</span></div>
            <ChevronDown size={16} className="muted-icon" />
          </div>
        </div>
      </aside>

      <main className="main-panel">
        <header className="topbar">
          <div className="breadcrumbs"><span>My training</span><ChevronRight size={15} /><strong>{section}</strong></div>
          <div className="top-actions">
            <button className="icon-button" aria-label="Search"><Search size={18} /></button>
            <button className="date-button"><span className="date-dot" /> Monday, 7 December <ChevronDown size={15} /></button>
            <div className="avatar avatar-small">JD</div>
          </div>
        </header>

        <div className="content">
          <section className="welcome-row">
            <div>
              <p className="eyebrow">MONDAY, DECEMBER 7</p>
              <h1>{section === "Today" ? "Your day, in motion." : section}</h1>
              <p className="subheading">A little progress adds up. Here's your training at a glance.</p>
            </div>
            <button className="primary-button" onClick={() => setShowForm(true)}><Plus size={18} /> Add an entry</button>
          </section>

          <section className="stats-grid" aria-label="Today's summary">
            <article className="stat-card">
              <div className="stat-top"><span className="stat-icon mint"><Activity size={18} /></span><span className="stat-label">TRAINING TIME</span></div>
              <div className="stat-number">1h 14m</div>
              <div className="stat-foot"><span className="positive"><span className="tiny-up">↗</span> 2 sessions</span><span>today</span></div>
            </article>
            <article className="stat-card">
              <div className="stat-top"><span className="stat-icon peach"><Flame size={18} /></span><span className="stat-label">ENERGY IN</span></div>
              <div className="stat-number">1,480 <small>kcal</small></div>
              <div className="progress-track"><span style={{ width: "59%" }} /></div>
              <div className="stat-foot"><span>of 2,500 kcal goal</span><strong>59%</strong></div>
            </article>
            <article className="stat-card">
              <div className="stat-top"><span className="stat-icon lavender"><Dumbbell size={18} /></span><span className="stat-label">STRENGTH</span></div>
              <div className="stat-number">6 <small>exercises</small></div>
              <div className="stat-foot"><span className="positive">Upper body</span><span>12:25</span></div>
            </article>
          </section>

          <div className="dashboard-grid">
            <section className="panel activity-panel">
              <div className="panel-heading">
                <div><p className="eyebrow">YOUR TIMELINE</p><h2>Today’s log</h2></div>
                <button className="text-button" onClick={() => setSection("Training")}>View history <ChevronRight size={15} /></button>
              </div>
              <div className="timeline">
                {entries.map((entry, index) => {
                  const Icon = icons[entry.type];
                  return <article className="timeline-item" key={entry.title + index}>
                    <div className="timeline-time">{entry.time}</div>
                    <div className={"timeline-icon " + entry.type.toLowerCase()}><Icon size={17} /></div>
                    <div className="timeline-copy"><div className="entry-heading"><strong>{entry.title}</strong><span className="entry-tag">{entry.type}</span></div><p>{entry.detail}</p></div>
                    {index === 0 && <button className="more-button" aria-label="More options">···</button>}
                  </article>;
                })}
              </div>
              <button className="add-inline" onClick={() => setShowForm(true)}><Plus size={16} /> Add to today</button>
            </section>

            <section className="panel nutrition-panel">
              <div className="panel-heading">
                <div><p className="eyebrow">FUEL & RECOVER</p><h2>Nutrition</h2></div>
                <button className="round-arrow" aria-label="Open nutrition" onClick={() => setSection("Nutrition")}><ChevronRight size={17} /></button>
              </div>
              <div className="calorie-row"><div><strong>1,480</strong><span> kcal eaten</span></div><span className="remaining">1,020 left</span></div>
              <div className="nutrition-bar"><span /></div>
              <div className="macro-list">
                <div className="macro-line"><div><span className="macro-dot protein" />Protein</div><strong>82 <small>/ 140 g</small></strong><div className="macro-track"><i style={{ width: "59%" }} /></div></div>
                <div className="macro-line"><div><span className="macro-dot carbs" />Carbs</div><strong>156 <small>/ 250 g</small></strong><div className="macro-track"><i style={{ width: "62%" }} /></div></div>
                <div className="macro-line"><div><span className="macro-dot fats" />Fat</div><strong>44 <small>/ 75 g</small></strong><div className="macro-track"><i style={{ width: "59%" }} /></div></div>
              </div>
              <button className="nutrition-add" onClick={() => { setKind("Meal"); setShowForm(true); }}><Plus size={15} /> Log food</button>
            </section>
          </div>

          <section className="week-strip panel">
            <div className="week-intro"><p className="eyebrow">KEEP YOUR RHYTHM</p><h2>This week</h2><p>You’re building a steady routine.</p></div>
            <div className="week-days">{weekDays.map(([day,date,done]) => <div className="week-day" key={date}><span>{day}</span><b className={done ? "day-circle done" : "day-circle"}>{done ? <Check size={14} /> : date}</b></div>)}</div>
            <button className="week-link" onClick={() => setSection("Progress")}>See progress <ChevronRight size={15} /></button>
          </section>
          <footer className="sync-note"><span className="sync-pulse" /> Demo data shown · account sync will connect phone and PC records</footer>
        </div>
      </main>

      {showForm && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowForm(false); }}>
        <form className="entry-modal" onSubmit={saveEntry}>
          <div className="modal-head"><div><p className="eyebrow">QUICK LOG</p><h2>Add to your day</h2></div><button type="button" className="icon-button" onClick={() => setShowForm(false)} aria-label="Close"><X size={18} /></button></div>
          <label>What are you logging?
            <select value={kind} onChange={(event) => setKind(event.target.value as Entry["type"])}>
              <option>Strength</option><option>Run</option><option>Ride</option><option>Meal</option>
            </select>
          </label>
          <label>Name
            <input autoFocus value={title} onChange={(event) => setTitle(event.target.value)} placeholder={kind === "Meal" ? "e.g. Breakfast" : "e.g. Full body workout"} required />
          </label>
          <label>Details <span className="optional">(optional)</span>
            <input value={detail} onChange={(event) => setDetail(event.target.value)} placeholder={kind === "Meal" ? "Food and calories" : "Duration, distance, sets..."} />
          </label>
          <div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setShowForm(false)}>Cancel</button><button type="submit" className="primary-button"><Plus size={16} /> Save entry</button></div>
        </form>
      </div>}
    </div>
  );
}

export default App;