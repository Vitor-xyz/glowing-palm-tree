# Training Hub

A TypeScript app for bringing endurance workouts, strength training, and nutrition into one daily log.

## PC dashboard

The current starter is a responsive React and TypeScript web app built with Vite. You can add and delete workouts and meals, browse dates and training history, search logs, and see daily totals and a seven-day training chart. Entries persist in the current browser's local storage.

The phone and PC versions do not sync yet. Supabase is the selected backend for shared accounts and data; the next integration step is to connect both clients to it.

## Run locally

1. Install Node.js.
2. Run `npm install`.
3. Run `npm run dev` and open the local address printed by Vite.

## Planned clients

- PC: React web app (current first functional slice).
- Phone: React Native with Expo.
- Shared account/data: Supabase authentication and database.

See [PRODUCT_BRIEF.md](PRODUCT_BRIEF.md) for product direction and first-release scope.
