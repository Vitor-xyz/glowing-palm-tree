# Product brief: Glowing Palm Tree

**Status:** Early concept  
**Audience:** People who want their endurance training, strength workouts, and nutrition records together in one personal app.  
**Product direction:** A personal training hub, rather than a social competition product.

## Problem

Training information is split across separate apps: activity tracking, workout logging, and nutrition tracking each have their own history and goals. People who use all three have to piece together their day and progress themselves.

## Product promise

Keep a clear, useful record of training and nutrition in one place, so people can review the whole day and their progress without switching between apps.

## First release

Center the first version on a **unified daily training log**, with sourced food lookup and exercise demonstrations added as the app grows. Make manual entry quick and dependable before adding live tracking or automatic imports.

### Core experience

- **Today:** A daily view of logged endurance sessions, strength workouts, and nutrition.
- **Endurance:** Record activity type, date, duration, and optional distance, pace, or notes.
- **Strength:** Record a workout, exercises, sets, reps, load, and notes.
- **Nutrition:** Search USDA FoodData Central, choose a serving, and log calories, macros, and available micronutrients with a source reference.
- **History:** Browse past days and see simple trends across the three areas.

### Initial success measures

- How often people return to log multiple days per week.
- How many active users record activity in more than one area.
- How long it takes to enter a workout or meal.
- Whether users can find their past training and nutrition records.

## Product principles

1. **One daily record:** The three areas should come together naturally in the day view.
2. **Fast logging:** Users should be able to record an entry without completing every optional field.
3. **Useful context:** Show training and nutrition alongside each other without making unsupported coaching claims.
4. **Personal by default:** Keep the core experience focused on an individual's records; social features can be considered later.

## Recommended technology direction

- **Language:** TypeScript across the client apps.
- **Phone app:** React Native with Expo for iOS and Android.
- **PC app:** A responsive React web app for desktop browsers. It can be packaged as a Windows app later if needed.
- **Shared account and data:** Both apps should authenticate with the same backend API and read/write the same user records. A shared account does not require the phone and PC app to use the same UI framework.
- **Backend:** Supabase Auth and Postgres provide the shared account and training records, with row-level security for per-user access.
- **Platform health integrations:** Treat Apple Health and Android Health Connect as a later phase; use platform-specific modules where required.

## Out of scope for the first release

- Social feed, friend activity, and competitive challenges.
- Live GPS recording and route maps.
- Wearable sync and automatic activity imports.
- Barcode scanning and automated advanced nutrition analysis.
- Exercise video catalogue integration (provider selection is still being reviewed).
- Automated training or nutrition coaching.

## Open decisions

- Which nutrition fields are essential for the intended users.
- Whether users should import data from existing apps.
- Unit preferences, privacy controls, and data export requirements.
