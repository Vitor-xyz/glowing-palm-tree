# Training Hub

A TypeScript app concept for bringing endurance workouts, strength training, and nutrition into one daily log.

## PC dashboard

The current starter is a responsive React and TypeScript web dashboard built with Vite. It includes demo training and nutrition data and a quick-entry form. New entries live in the current browser session only; sign-in and cloud sync are not connected yet.

## Run locally

1. Install Node.js.
2. Run `npm install`.
3. Run `npm run dev` and open the local address printed by Vite.

## Shared account direction

The phone and PC apps should sign into the same account and read and write the same user records through a shared backend. The authentication and database provider still needs to be selected before implementing real sync.

## Planned clients

- PC: React web app (current starter).
- Phone: React Native with Expo.
- Shared: TypeScript API types and domain rules can be moved into a common package as the clients grow.

See [PRODUCT_BRIEF.md](PRODUCT_BRIEF.md) for the product direction and first-release scope.
