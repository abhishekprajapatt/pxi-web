# PXI Client

This is the frontend for the Pratibha Vikas Foundation website.

It contains the public pages, member-facing screens, admin dashboard, forms, and the UI used to talk to the backend APIs.

## What is inside

- Public website pages
- Member login and registration flow
- Donation and contact forms
- Admin dashboard screens
- API integrations with the Java backend

## Run locally

From this folder:

```bash
npm install
npm run dev
```

Then open:

```bash
http://localhost:3000
```

## Environment variables

Create a `.env.local` file in this folder if needed and add values like:

```bash
NEXT_PUBLIC_API_BASE_URL=http://localhost:8080
```

Use your actual backend URL and keep any secret values in the hosting platform instead of committing them to the repo.

### PXI inference fallback

PXI uses the configured `PRAJAPATT_AI_BASE_URL` as its primary model endpoint.
If that endpoint is unavailable or rate-limited, the web server can fall back to
OpenRouter's free-model router (`openrouter/free`). Add `OPENROUTER_API_KEY` as
a secret environment variable in the web hosting platform (or in local
`web/.env.local` for development). The key is only read by the server-side API
route; never use a `NEXT_PUBLIC_` variable or expose it in browser code. Custom
models selected by a user do not use this fallback.

Set `PRAJAPATT_AI_BASE_URL`, `PRAJAPATT_AI_API_KEY`, and
`PRAJAPATT_AI_MODEL` to the URL, server key, and model ID from your hosted PXI
OpenAI-compatible inference service. Keep the OpenRouter URL/key in their
separate `OPENROUTER_BASE_URL` and `OPENROUTER_API_KEY` settings.

### Chat image uploads

Configure `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and
`CLOUDINARY_API_SECRET` as server-side environment variables. Image uploads
require a signed-in user; the API secret is used only by the server. Uploaded
images are stored in Cloudinary and their URLs are provided to the selected AI
model alongside the user's prompt.

### Custom AI voice

Use Voicebox as the default local/free voice provider. Start the Voicebox app locally and point the app to it:

```bash
VOICEBOX_BASE_URL=http://127.0.0.1:17493
VOICEBOX_ENGINE=qwen3_tts
TTS_MODEL=voicebox
NEXT_PUBLIC_TTS_PROVIDER=voicebox
NEXT_PUBLIC_VOICEBOX_PROFILE_ID=your-voicebox-profile-id
VOICEBOX_PROFILE=Jarvis
```

`NEXT_PUBLIC_VOICEBOX_PROFILE_ID` is the single profile-ID setting shared by
the browser UI and server route. Do not duplicate it as `VOICEBOX_PROFILE_ID`.
`VOICEBOX_PROFILE` is server-only. For a hosted deployment, set
`VOICEBOX_BASE_URL` to the reachable hosted Voicebox service URL, not localhost.
If Voicebox is not running, the app falls back to the browser speech engine automatically. This keeps the client fast and keeps the voice flow free of redundant paid API calls.

## Notes

- This is a frontend project only.
- Business logic and database work happen in the Java backend under the `server` folder.
- Keep keys and environment values private.

## Useful scripts

```bash
npm run dev
npm run build
npm run start
```

add in TimeFocus.tsx this all things , no tui templets only , remove faltu code in TimeFoucs.tsx
