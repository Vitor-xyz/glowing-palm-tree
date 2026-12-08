# Glowing Palm Tree

Glowing Palm Tree brings endurance workouts, strength training, and nutrition into one daily training log.

## Use the web app

The web beta is published at [glowing-palm-tree on GitHub Pages](https://vitor-xyz.github.io/glowing-palm-tree/). It works in desktop and mobile browsers. Signed-in users can sync entries across devices through Supabase.

## Install the Windows PC app

A Windows 64-bit installer and portable .exe are published through GitHub Actions.

To create a beta release:

1. Open the repository’s **Actions** tab.
2. Select **Build Windows desktop app** and choose **Run workflow**.
3. When the workflow finishes, open **Releases** and publish the draft release.
4. Download the **Glowing Palm Tree Setup** installer. The portable .exe is also available, but portable copies need to be replaced manually for updates.

The installed app checks for published beta updates when it starts, downloads updates in the background, and installs them when the app closes. The first update-enabled release is version 0.1.1; people who installed an earlier Windows build need to install 0.1.1 once manually. Increase the version in package.json before building each future release.

The Windows beta is unsigned. Windows may show an “unknown publisher” warning when installing or opening it. This is expected until the app has a code-signing certificate.

## Run the PC app from source

1. Install Node.js LTS.
2. Run `npm install` from the repository root.
3. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` to a local `.env` file to enable shared accounts. Without them, the app uses local storage.
4. If this is a new Supabase project, run all SQL migrations in `supabase/migrations/` in timestamp order. If you already set up Glowing Palm Tree, run only the new migration you have not applied yet; for the community feed, run `202612080003_create_community.sql`. In Supabase Auth URL settings, allow the web beta URL as a redirect.
5. To grant your account community moderator access, run this once in the Supabase SQL Editor after applying the community migration. Replace the email with the email you use to sign in:
   ```sql
   insert into public.community_moderators (user_id)
   select id from auth.users
   where email = 'YOUR_SUPABASE_LOGIN_EMAIL'
   on conflict (user_id) do nothing;
   ```
6. For food search, set `USDA_FDC_API_KEY` as a Supabase secret and deploy `food-search`.
7. For exercise demonstrations, set `WORKOUTX_API_KEY` as a Supabase secret and deploy `exercise-search`.
8. Run `npm run dev` for the web development app, or `npm run desktop:package` to build Windows desktop files locally.

The USDA API key and WorkoutX API key stay in Supabase Function secrets; do not put them in the desktop app’s `.env`. Food and exercise lookup require their respective deployed Supabase Functions.

## Phone app

The Expo + React Native app in `mobile/` supports Android and iOS. Use the same Supabase project values in `mobile/.env`, then run `npm install` and `npx expo start` from `mobile/`.

Both clients use Supabase Auth and the same training entries table when signed in. Row-level security limits each account to its own entries. Local mode keeps records in that device or browser.

See [PRODUCT_BRIEF.md](PRODUCT_BRIEF.md) for product direction.