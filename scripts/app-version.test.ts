import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RELEASE_VERSION_PATTERN } from '@app/domain';
import { readSmokeEnv } from '../e2e/production/smoke-env.ts';

/*
 * Story 33.1: the release number is the root `package.json` version and nothing else. It is shown on
 * Conta and Login and checked by `infra/bin/deploy` (`infra/bin/release.sh`).
 */

const root = resolve(import.meta.dirname, '..');
/** What is not the repository's own source: dependencies, builds, run output, the BMAD files. */
const SKIPPED = new Set(['node_modules', 'dist', 'test-results', '_bmad', '_bmad-output', 'docs', 'certs']);

/** Why a root `package.json` version is refused, or null. */
function versionProblem(version: unknown): string | null {
  if (version === undefined) return 'the root package.json has no "version"';
  if (typeof version !== 'string' || !RELEASE_VERSION_PATTERN.test(version)) {
    return `the root package.json version ${JSON.stringify(version)} is not three SemVer numbers (no v, no leading zero, no pre-release, no build metadata)`;
  }
  return null;
}

function packageFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return SKIPPED.has(entry.name) || entry.name.startsWith('.') ? [] : packageFiles(join(dir, entry.name));
    return entry.name === 'package.json' ? [join(dir, entry.name)] : [];
  });
}

const read = (path: string) => JSON.parse(readFileSync(path, 'utf8')) as { version?: unknown };

describe('33.1-UNIT the version of the root package.json', () => {
  it('is three SemVer numbers, on a line of its own the deploy reads', () => {
    const source = readFileSync(join(root, 'package.json'), 'utf8');
    const { version } = JSON.parse(source) as { version?: unknown };
    expect(versionProblem(version)).toBeNull();
    // `infra/bin/release.sh` reads the top-level key with sed, so it stays at two spaces, once.
    expect(source.match(/^ {2}"version": *"([^"]*)"/gm)).toEqual([`  "version": "${String(version)}"`]);
  });

  it.each([undefined, null, 18, '', 'v0.18.0', '0.18', '00.18.0', '0.18.0-rc.1', '0.18.0+1a2b3c4d', '0.18.0 '])('refuses %j, saying why', (version) => {
    expect(versionProblem(version)).toMatch(/^the root package\.json (has no "version"|version .* is not three SemVer numbers)/);
  });

  it('no other package.json has a version', () => {
    const others = packageFiles(root).filter((path) => path !== join(root, 'package.json'));
    expect(others.map((path) => relative(root, path)).sort()).toEqual(expect.arrayContaining(['apps/api/package.json', 'apps/web/package.json', 'packages/domain/package.json']));
    expect(others.filter((path) => read(path).version !== undefined).map((path) => relative(root, path))).toEqual([]);
  });
});

describe('33.1-UNIT the input of the production smoke', () => {
  const env = { SMOKE_BASE_URL: 'https://203.0.113.10', SMOKE_EMAIL: 'smoke@example.com', SMOKE_PASSWORD: 'unused' };

  it('takes the version and the commit the deploy passes, and none for a commit older than the story', () => {
    expect(readSmokeEnv({ ...env, SMOKE_APP_VERSION: '0.18.0', SMOKE_APP_COMMIT: '1a2b3c4d' })).toMatchObject({ appVersion: '0.18.0', appCommit: '1a2b3c4d' });
    expect(readSmokeEnv({ ...env, SMOKE_APP_VERSION: '', SMOKE_APP_COMMIT: '' })).toMatchObject({ appVersion: '', appCommit: '' });
    expect(readSmokeEnv(env)).toMatchObject({ appVersion: '', appCommit: '' });
  });
});
