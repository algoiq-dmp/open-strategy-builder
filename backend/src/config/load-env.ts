import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';

/**
 * Loads environment variables before any Nest module is evaluated.
 * `.env.local` takes precedence over `.env`; real process env always wins.
 * Import this module first in main.ts.
 */
const cwd = process.cwd();
for (const file of ['.env.local', '.env']) {
  const full = path.join(cwd, file);
  if (fs.existsSync(full)) {
    dotenv.config({ path: full });
  }
}

const required = ['JWT_SECRET'] as const;
const missing = required.filter((key) => !process.env[key]);
if (missing.length > 0) {
  // eslint-disable-next-line no-console
  console.error(
    `[config] Missing required environment variable(s): ${missing.join(', ')}. ` +
      'Set them in the shell, .env.local, .env, or the process manager.',
  );
  process.exit(1);
}
