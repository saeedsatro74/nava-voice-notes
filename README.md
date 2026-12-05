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
