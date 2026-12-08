# Glowing Palm Tree

Glowing Palm Tree brings endurance workouts, strength training, and nutrition into one daily training log.

## Use the web app

The web beta is published at [glowing-palm-tree on GitHub Pages](https://vitor-xyz.github.io/glowing-palm-tree/). It works in desktop and mobile browsers. Signed-in users can sync entries across devices through Supabase.

## Install the Windows PC app

A Windows 64-bit installer and portable .exe are built by GitHub Actions.

To create a beta release:

1. Open the repository’s **Actions** tab.
2. Select **Build Windows desktop app**.
3. Choose **Run workflow** and keep the suggested tag, such as `v0.1.0-beta.1`.
4. When it finishes, open **Releases** and download either the setup installer or portable app.

The workflow builds the app with the Supabase URL and publishable key stored in the repository’s Actions secrets. The PC app uses the same account as the web and phone clients.

The Windows beta is unsigned. Windows may show an “unknown publisher” warning when installing or opening it. This is expected until the app has a code-signing certificate.

## Run the PC app from source

1. Install Node.js LTS.
2. Run `npm install` from the repository root.
3. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` to a local `.env` file to enable shared accounts. Without them, the app uses local storage.
4. Run all SQL migrations in `supabase/migrations/` in timestamp order. In Supabase Auth URL settings, allow the web beta URL as a redirect.
5. For food search, set `USDA_FDC_API_KEY` as a Supabase secret and deploy `food-search`.
6. For exercise demonstrations, set `WORKOUTX_API_KEY` as a Supabase secret and deploy `exercise-search`.
7. Run `npm run dev` for the web development app, or `npm run desktop:package` to build Windows desktop files locally.

The USDA API key and WorkoutX API key stay in Supabase Function secrets; do not put them in the desktop app’s `.env`. Food and exercise lookup require their respective deployed Supabase Functions.

## Phone app

The Expo + React Native app in `mobile/` supports Android and iOS. Use the same Supabase project values in `mobile/.env`, then run `npm install` and `npx expo start` from `mobile/`.

Both clients use Supabase Auth and the same training entries table when signed in. Row-level security limits each account to its own entries. Local mode keeps records in that device or browser.

See [PRODUCT_BRIEF.md](PRODUCT_BRIEF.md) for product direction.