# Phone app

Expo + React Native + TypeScript client for Android and iOS. The first slice supports daily activity, strength, and meal logging. It saves locally when Supabase is not configured and uses the same Supabase account and `training_entries` table as the PC app when configured.

## Start

1. Install Node.js LTS.
2. Copy `.env.example` to `.env` and set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` to the same project values used by the PC app. Leave them blank to use local storage.
3. From this directory run `npm install`.
4. Run `npx expo start` and open the project in Expo Go on a phone or an emulator.

Apply the root `supabase/migrations/202612070001_create_training_entries.sql` once in the Supabase SQL editor to create the shared table and per-user access rules.
