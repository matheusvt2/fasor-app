/** The single swappable visible product name. UI copy reads it from here. */
export const PRODUTO = 'Conforme';

/*
 * Story 33.1: which version the device runs. Both texts come from the root `package.json` version
 * and the build's commit, fixed in the bundle. This file imports nothing, so `apps/web/vite.config.ts`
 * reads it by relative path when it writes the document's meta.
 */

/** A release number as SemVer 2.0.0 writes its three numbers: no `v`, no leading zero, no pre-release, no build metadata. */
export const RELEASE_VERSION_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

/** A build's commit: the commit half of `APP_VERSION_PATTERN` (`contract/telemetry.ts`). */
const COMMIT_PATTERN = /^[0-9a-f]{7,40}$/;

/** What a build without a release number or a commit answers (the development stack, the tests). */
const DEV_BUILD = 'dev';

/** The number and the first 8 characters of the commit, or null when either is absent or malformed. */
function releaseBuild(version: unknown, commit: unknown): { version: string; commit: string } | null {
  if (typeof version !== 'string' || !RELEASE_VERSION_PATTERN.test(version)) return null;
  if (typeof commit !== 'string' || !COMMIT_PATTERN.test(commit)) return null;
  return { version, commit: commit.slice(0, 8) };
}

/** The line of Conta and Login: "Conforme 0.18.0 · 1a2b3c4d", or "Conforme · dev". */
export function appVersionText(version: unknown, commit: unknown): string {
  const build = releaseBuild(version, commit);
  return build === null ? `${PRODUTO} · ${DEV_BUILD}` : `${PRODUTO} ${build.version} · ${build.commit}`;
}

/** The document's `app-version` meta: "0.18.0+1a2b3c4d" (SemVer build metadata), or "dev". */
export function appVersionMeta(version: unknown, commit: unknown): string {
  const build = releaseBuild(version, commit);
  return build === null ? DEV_BUILD : `${build.version}+${build.commit}`;
}
