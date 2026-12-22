import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(here, '..');

const port = Number(process.env.PORT || 3000);
const dataDir = process.env.DATA_DIR || path.join(rootDir, 'data');
const dbPath = process.env.DB_FILE || path.join(dataDir, 'flare.db');
const distDir = process.env.DIST_DIR || path.join(rootDir, 'dist');

const { server, db, close } = await createApp({ dbPath, distDir });

server.listen(port, '0.0.0.0', () => {
  console.log(`Flare is live on http://0.0.0.0:${port} (database: ${dbPath})`);
});

const shutdown = () => {
  try {
    db.persist();
  } catch {
    /* ignore */
  }
  close();
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
