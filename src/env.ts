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

function stripBom(s: string): string {
  return s.replace(/^\uFEFF+/, '').replace(/\uFEFF+$/g, '');
}

/** Normalize host-provided env values (Render/Railway/Docker, odd tooling, or tests). */
function normalizeEnvValue(raw: unknown): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  const t = stripBom(String(raw)).trim();
  return t.length ? t : undefined;
}

function readSecretFile(name: string): string | undefined {
  const p = path.join('/etc/secrets', name);
  try {
    if (!fs.existsSync(p)) return undefined;
    const v = normalizeEnvValue(fs.readFileSync(p, 'utf8'));
    return v;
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

  const fromProcess = normalizeEnvValue(process.env[name]);
  if (fromProcess) return fromProcess;

  return readSecretFile(name);
}

const ANTHROPIC_KEY_NAMES = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN'] as const;

/** Anthropic key from env or `/etc/secrets/*` (supports common alias used by some tooling). */
export function envAnthropicApiKey(): string | undefined {
  for (const name of ANTHROPIC_KEY_NAMES) {
    const v = env(name);
    if (v) return v;
  }
  return undefined;
}

export function envFlag(name: string): boolean {
  const v = env(name);
  if (!v) return false;
  return ['1', 'true', 'yes', 'on'].includes(v.toLowerCase());
}
