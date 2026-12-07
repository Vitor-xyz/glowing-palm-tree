# Training Hub

A TypeScript app for bringing endurance workouts, strength training, and nutrition into one daily log.

## PC app

The responsive React and TypeScript app supports adding and deleting workouts and meals, browsing dates and training history, searching logs, and viewing daily totals and a seven-day training chart. It saves locally in the browser by default. When Supabase is configured, users can create an account and sync entries between clients.

## Start the PC app

1. Install Node.js.
2. Run `npm install`.
3. Copy `.env.example` to `.env` and add a Supabase project URL and publishable key to enable shared accounts. Leave them blank to use local browser storage.
4. Apply `supabase/migrations/202612070001_create_training_entries.sql` in the Supabase SQL editor.
5. Run `npm run dev` and open the local address printed by Vite.

## Clients

- PC: React web app (current first functional slice).
- Phone: React Native with Expo (next client to build).
- Shared data: Supabase Auth and Postgres, with row-level security restricting entries to their owner.

See [PRODUCT_BRIEF.md](PRODUCT_BRIEF.md) for product direction.
