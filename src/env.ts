import fs from 'node:fs';
import path from 'node:path';
import { config as dotenvConfig } from 'dotenv';

let loaded = false;

/**
 * Load `.env` from cwd (local dev). Never overrides keys already set by the host
 * (Render, Railway, Docker, etc.).
 */
export function ensureEnvLoaded(): void {
  if (loaded) return;
  loaded = true;

  dotenvConfig({ override: false });

  // Common local variants
  dotenvConfig({ path: path.join(process.cwd(), '.env.local'), override: false });
}

function readSecretFile(name: string): string | undefined {
  const p = path.join('/etc/secrets', name);
  try {
    if (!fs.existsSync(p)) return undefined;
    const v = fs.readFileSync(p, 'utf8').trim();
    return v.length ? v : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Resolve an environment variable with trimming + optional Render secret-file mount.
 * https://render.com/docs/configure-environment-variables#secret-files
 */
export function env(name: string): string | undefined {
  ensureEnvLoaded();

  const direct = process.env[name];
  if (typeof direct === 'string') {
    const t = direct.trim();
    if (t.length) return t;
  }

  return readSecretFile(name);
}

export function envFlag(name: string): boolean {
  const v = env(name);
  if (!v) return false;
  return ['1', 'true', 'yes', 'on'].includes(v.toLowerCase());
}
