// @vitest-environment node
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { build } from 'vite';
import { releaseDefine, stampShell, writeAppVersionMeta } from '../vite.config.ts';
import { APP_VERSION_TEXT } from './app-version.ts';

/*
 * Story 33.1: the version in the served HTML and in the bundle. The tests and the development stack
 * carry no commit, so a real build with one, here, is the one place the release text is seen before
 * production.
 */

const web = resolve(import.meta.dirname, '..');
const documentSource = await readFile(join(web, 'index.html'), 'utf8');
const workerSource = await readFile(join(web, 'public/sw.js'), 'utf8');
const { version: VERSION } = JSON.parse(await readFile(join(web, '../../package.json'), 'utf8')) as { version: string };
const COMMIT = '1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d';

const metaOf = (html: string) => /<meta name="app-version" content="([^"]*)" \/>/.exec(html)?.[1];
const shellOf = (html: string) => /<meta name="shell-version" content="([^"]*)" \/>/.exec(html)?.[1];

let outDir: string;

beforeEach(async () => {
  outDir = await mkdtemp(join(tmpdir(), 'app-version-'));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(outDir, { recursive: true, force: true });
});

describe('33.1-UNIT the app-version meta', () => {
  it('carries the version and the first 8 characters of the commit, beside shell-version', () => {
    const html = writeAppVersionMeta(documentSource, '0.18.0', COMMIT);
    expect(html).toContain('<meta name="app-version" content="0.18.0+1a2b3c4d" />');
    expect(html).toMatch(/<meta name="shell-version"[^>]*>\s*(<!--[^>]*-->\s*)?<meta name="app-version"/);
  });

  it.each([
    ['0.18.0', undefined],
    ['0.18.0', 'not-a-commit'],
    ['v0.18.0', COMMIT],
    [undefined, COMMIT],
  ])('reads dev for the version %j and the commit %j', (version, commit) => {
    expect(metaOf(writeAppVersionMeta(documentSource, version, commit))).toBe('dev');
  });

  it('refuses a document without the placeholder', () => {
    expect(() => writeAppVersionMeta('<!doctype html>', '0.18.0', COMMIT)).toThrow(/placeholder/);
  });
});

describe('33.1-UNIT the shell version', () => {
  /** A built shell whose document names that version and commit, stamped. */
  async function stamped(version: string, commit: string): Promise<string> {
    await mkdir(join(outDir, 'assets'), { recursive: true });
    await writeFile(join(outDir, 'index.html'), writeAppVersionMeta(documentSource, version, commit));
    await writeFile(join(outDir, 'assets/index-a.js'), 'the same script');
    await writeFile(join(outDir, 'sw.js'), workerSource);
    return stampShell(outDir, ['/']);
  }

  it('differs between two builds that differ only in the version, or only in the commit', async () => {
    const first = await stamped('0.18.0', COMMIT);
    expect(await stamped('0.18.0', COMMIT)).toBe(first);
    expect(await stamped('0.18.1', COMMIT)).not.toBe(first);
    expect(await stamped('0.18.0', COMMIT.replace('1a', '2b'))).not.toBe(first);
  });
});

describe('33.1-UNIT a bundle built with a commit', () => {
  it('the tests, like the development stack, read "Conforme · dev"', () => {
    expect(APP_VERSION_TEXT).toBe('Conforme · dev');
  });

  it('the version is the root package.json one', () => {
    expect(releaseDefine).toEqual({ __RELEASE_VERSION__: JSON.stringify(VERSION) });
  });

  /** The line as a bundle of `src/app-version.ts` says it, built and then run. */
  async function builtLine(): Promise<string> {
    await build({
      configFile: false,
      root: web,
      logLevel: 'silent',
      define: releaseDefine,
      publicDir: false,
      build: { outDir, emptyOutDir: true, lib: { entry: 'src/app-version.ts', formats: ['es'], fileName: () => 'line.mjs' } },
    });
    const module = (await import(/* @vite-ignore */ `${pathToFileURL(join(outDir, 'line.mjs')).href}?${Math.random()}`)) as { APP_VERSION_TEXT: string };
    return module.APP_VERSION_TEXT;
  }

  it('the line names the version and the commit of the build', async () => {
    vi.stubEnv('VITE_APP_VERSION', COMMIT);
    expect(await builtLine()).toBe(`Conforme ${VERSION} · 1a2b3c4d`);
  }, 60_000);

  it('a malformed commit is "Conforme · dev"', async () => {
    vi.stubEnv('VITE_APP_VERSION', 'main');
    expect(await builtLine()).toBe('Conforme · dev');
  }, 60_000);

  /** The whole web app, built with its own config (what `apps/api/Dockerfile.prod` runs). */
  async function builtApp(commit: string): Promise<{ html: string; script: string }> {
    vi.stubEnv('VITE_APP_VERSION', commit);
    await build({ configFile: join(web, 'vite.config.ts'), configLoader: 'runner', root: web, logLevel: 'silent', build: { outDir, emptyOutDir: true, sourcemap: false } });
    const scripts = (await readdir(join(outDir, 'assets'))).filter((name) => name.endsWith('.js'));
    return {
      html: await readFile(join(outDir, 'index.html'), 'utf8'),
      script: (await Promise.all(scripts.map((name) => readFile(join(outDir, 'assets', name), 'utf8')))).join('\n'),
    };
  }

  it('the built shell carries the meta with no script run, the bundle carries both values, and the next commit is a new shell', async () => {
    const first = await builtApp(COMMIT);
    expect(metaOf(first.html)).toBe(`${VERSION}+1a2b3c4d`);
    expect(first.html).not.toContain('__APP_VERSION_META__');
    expect(first.script).not.toContain('__RELEASE_VERSION__');
    expect(first.script).toContain(VERSION);
    expect(first.script).toContain(COMMIT);
    expect(shellOf(first.html)).toMatch(/^[0-9a-f]{12}$/);
    const next = COMMIT.replace('1a', '2b');
    const second = await builtApp(next);
    expect(metaOf(second.html)).toBe(`${VERSION}+2b2b3c4d`);
    expect(shellOf(second.html)).not.toBe(shellOf(first.html));
  }, 180_000);
});
