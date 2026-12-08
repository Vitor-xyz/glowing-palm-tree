# Glowing Palm Tree

A TypeScript app for bringing endurance workouts, strength training, and nutrition into one daily log application.

## PC app

The responsive React and TypeScript app supports adding and deleting workouts and meals, browsing dates and training history, searching logs, and viewing daily totals and a seven-day training chart. Meal logging can search USDA FoodData Central and save the selected food’s portion, macro totals, available micronutrients, and source record. Signed-in users can choose a username and profile photo, shared through the account. It saves locally in the browser by default. When Supabase is configured, users can create an account and sync entries between clients.

## Phone app

The Expo + React Native app in `mobile/` supports the same daily workout and meal logging on Android and iOS, including USDA food search and saved nutrient details, plus the shared account username and profile photo. It saves locally on the phone and uses the same Supabase account and training entries table when configured.

## Start the PC app

1. Install Node.js LTS.
2. Run `npm install` from the repository root.
3. Copy `.env.example` to `.env` and add a Supabase project URL and publishable key to enable shared accounts. Leave them blank to use local browser storage.
4. Apply the three SQL files in `supabase/migrations/` in order: `202612070001_create_training_entries.sql`, `202612070002_add_food_nutrients.sql`, then `202612070003_create_private_avatars.sql`.
5. Install the [Supabase CLI](https://supabase.com/docs/guides/cli), sign in and link your project. Get a free USDA API key from [FoodData Central](https://fdc.nal.usda.gov/api-key-signup.html), then store it as a server secret with `supabase secrets set USDA_FDC_API_KEY=your_key`.
6. Deploy the secure lookup function with `supabase functions deploy food-search`.
7. Run `npm run dev` and open the local address printed by Vite.

## Start the phone app

1. Copy `mobile/.env.example` to `mobile/.env` with the same Supabase values (or leave them blank for local mode).
2. Apply the same three database migrations and deploy the `food-search` function as described above.
3. In `mobile/`, run `npm install`.
4. Run `npx expo start` and open the app in Expo Go on a phone or emulator.

The web and phone clients keep local records separate from account records. When signed in, both use Supabase Auth and the same Postgres table; row-level security limits each account to its own entries.

The USDA API key stays in Supabase’s function secrets and is never placed in either app’s `.env` file. Food search requires the app’s Supabase connection and the deployed function; manual meal entry remains available without it. USDA food composition data is sourced from [USDA FoodData Central](https://fdc.nal.usda.gov/).

See [PRODUCT_BRIEF.md](PRODUCT_BRIEF.md) for product direction.


## Exercise demonstrations

Strength entries can search and preview exercise demonstrations from WorkoutX. The WorkoutX API key is kept in Supabase and is never placed in the app bundle.

1. Create a WorkoutX developer account and copy an API key from its developer portal.
2. From the repository root, set the key as a Supabase secret: `npx supabase secrets set WORKOUTX_API_KEY=your_key`.
3. Deploy the proxy: `npx supabase functions deploy exercise-search`.
4. Install the mobile video player dependency from the mobile directory with `npm install`.

WorkoutX free access is limited and watermarked. Review the provider's current plan and media terms before any commercial release. Store exercise IDs, not its temporary video URLs.


## Share a web beta

The web app is published from the `main` branch to GitHub Pages by `.github/workflows/deploy-pages.yml`.

Before the first deployment:

1. In GitHub, open **Settings → Secrets and variables → Actions** and add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` as repository secrets. Use the same values from your local `.env`; do not commit `.env`.
2. In **Settings → Pages**, allow GitHub Actions to publish the site. GitHub Pages can publish from a private repository only on plans that include private-repository Pages.
3. Run all SQL migrations in `supabase/migrations/` in timestamp order. In Supabase Auth URL settings, allow `https://Vitor-xyz.github.io/glowing-palm-tree/` as a redirect URL.
4. Push to `main` or manually run **Deploy web beta** under the repository’s Actions tab.

The first run publishes the web app at `https://Vitor-xyz.github.io/glowing-palm-tree/`. The Actions run shows whether the build and deploy succeeded. The app can then be opened from desktop or mobile browsers and shared with testers.
