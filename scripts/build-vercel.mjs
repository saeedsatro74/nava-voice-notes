import { mkdir, readFile, writeFile } from 'node:fs/promises';

// Copy only public UI assets, never source, hosting metadata or environment files.
const files = ['index.html', 'style.css', 'app.js', 'voice.js', 'connection.js', 'cloud-config.js', 'cloud-merge.js', 'cloud.js', 'icon.svg', 'manifest.webmanifest'];
await mkdir(new URL('../public/', import.meta.url), { recursive: true });
for (const file of files) {
  const data = await readFile(new URL('../web/' + file, import.meta.url));
  await writeFile(new URL('../public/' + file, import.meta.url), data);
}
console.log('Vercel public assets built with pinned Supabase browser SDK.');

await writeFile(new URL('../public/supabase.js',import.meta.url),await readFile(new URL('../node_modules/@supabase/supabase-js/dist/umd/supabase.js',import.meta.url)));
