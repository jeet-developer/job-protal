import { createApp } from './app.js';
import { loadDictionary } from './dictionary.js';

for (const name of ['DATABASE_URL', 'JWT_SECRET']) {
  if (!process.env[name]) throw new Error(`${name} is not set. Copy server/.env.example to server/.env`);
}

await loadDictionary();
// other server copies pick up an admin's change within a minute
setInterval(() => loadDictionary().catch((e) => console.error('Skill dictionary refresh failed:', e.message)), 60_000).unref();

const port = process.env.PORT || 4000;
createApp().listen(port, () => console.log(`API on http://localhost:${port}`));
