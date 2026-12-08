# Nava voice notes

Compact Persian voice-to-text notes. Hold the microphone to record, release to save and transcribe automatically, or slide left toward the trash to cancel. Cards support inline editing, playback, audio-only deletion, replacement recording and full deletion. Small Persian date/time stamps show when each note was created.

Use the folder-plus icon to create folders, select a folder to enter it, and use each note's folder icon to move it. New recordings inherit the folder open when recording starts. Folders can be renamed; removing a folder preserves its notes and recordings in the root view. Folder data is stored locally with the notes.

The visitor supplies a Google AI Studio API key through the key icon. The explicit API test makes a real short model request and reports its HTTP status and a safe error code. Keys stay in memory by default; remembering until tab close is opt-in. Keys are forwarded only to the Gemini API and are never written to server storage, source files or note backups. Connection success does not guarantee transcription accuracy.

Text is stored in localStorage and recordings in IndexedDB on the same browser/device; there is no cloud synchronization. The original stored data is backed up once before migrating to the compact UI. Old demonstration cards are omitted. Failed conversion preserves audio for retry. Replacing or deleting recordings invalidates late transcription responses.

## Development

Node 22 or newer, no dependencies:

    npm run dev
    npm test
    npm run build

Preview: http://localhost:4173/ or http://127.0.0.1:4173/. Both origins are preserved by the development server. The development-only /__preview/compact route uses isolated synthetic notes, a mocked microphone and mocked API requests. It is never copied to the public build.

## Vercel

Build with npm run build, output directory public. vercel.json maps API routes to api/index.js. Portable deployments use visitor Gemini keys without a shared provider credential. Source .env files must never be committed.

The faint background mark is a text rendering of the requested brand name, not an imported logo asset.


## Supabase account build (Google setup required before production rollout)

The account-enabled build uses the public configuration in web/cloud-config.js. Only a publishable key is shipped to the browser. The pinned Supabase SDK is copied from node_modules during the build. Run npm ci before building a clean checkout.

Project: ihlrlpbpfeiasqpffiom (nava-voice-notes). The applied schema is recorded in supabase/schema.sql. Per-user item rows use Row Level Security and optimistic versions. Deletions are tombstones, edits to separate records are independent, and conflicting edits preserve a separate copy. Audio uses the private nava-audio bucket under user-ID paths. Existing local notes are adopted once by the first account on the device, with the original local data retained.

Gemini keys are stored in Supabase Vault after a successful test. The browser never receives a saved key. The nava-api Edge Function requires a valid user JWT, checks the user with Auth, and accesses keys using its built-in server-only administrative credential. Vault RPCs are revoked from public, anon and authenticated; only service_role can invoke them. Never put a service_role key or Google Client Secret in frontend config or GitHub.

### Required Google OAuth configuration

Create a Google OAuth Web Application with only openid, email and profile scopes.

Authorized JavaScript origin:
https://nava-voice-notes.vercel.app

Authorized redirect URI:
https://ihlrlpbpfeiasqpffiom.supabase.co/auth/v1/callback

Enable Google in Supabase Authentication Providers and enter Client ID and Client Secret there. Configure Supabase Site URL as https://nava-voice-notes.vercel.app and allowed Redirect URLs as https://nava-voice-notes.vercel.app/ plus http://localhost:4173/ and http://127.0.0.1:4173/ for development. Do not send the Client Secret through chat.

The account build must not replace the live local-only UI until Google login has been configured and an actual login, note import and second-device read have been verified. SQL isolation checks and mocked two-device tests do not prove the OAuth flow works.
