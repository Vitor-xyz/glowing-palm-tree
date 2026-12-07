# Training Hub

A TypeScript app for bringing endurance workouts, strength training, and nutrition into one daily log.

## PC app

The responsive React and TypeScript app supports adding and deleting workouts and meals, browsing dates and training history, searching logs, and viewing daily totals and a seven-day training chart. It saves locally in the browser by default. When Supabase is configured, users can create an account and sync entries between clients.

## Phone app

The Expo + React Native app in `mobile/` supports the same daily workout and meal logging on Android and iOS. It saves locally on the phone and uses the same Supabase account and training entries table when configured.

## Start the PC app

1. Install Node.js LTS.
2. Run `npm install` from the repository root.
3. Copy `.env.example` to `.env` and add a Supabase project URL and publishable key to enable shared accounts. Leave them blank to use local browser storage.
4. Apply `supabase/migrations/202612070001_create_training_entries.sql` in the Supabase SQL editor.
5. Run `npm run dev` and open the local address printed by Vite.

## Start the phone app

1. Copy `mobile/.env.example` to `mobile/.env` with the same Supabase values (or leave them blank for local mode).
2. In `mobile/`, run `npm install`.
3. Run `npx expo start` and open the app in Expo Go on a phone or emulator.

The web and phone clients keep local records separate from account records. When signed in, both use Supabase Auth and the same Postgres table; row-level security limits each account to its own entries.

See [PRODUCT_BRIEF.md](PRODUCT_BRIEF.md) for product direction.
