---
title: 'Story 33.1: the version on Conta, on Login and in the HTML, from a number that follows SemVer'
type: 'feature'
created: '2026-11-30'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '303ca53cfcb46f589f09ebbaea3b6108ce47ce9f'
dev_model: 'opus'
dev_effort: 'medium'
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** nobody can say which version a device runs, and the release number exists only as a tag made after the deploy; six patch releases changed the contract against the written rule.

**Approach:** read the version from the root `package.json` at build time, show it on Conta and Login and in the HTML head, and make `infra/bin/deploy` refuse a number that does not follow SemVer 2.0.0. The full text is Story 33.1 in `_bmad-output/planning-artifacts/epics.md` (table of rules, acceptance criteria, Definition of Done): read it first. Matheus approved building and deploying it on 2026-11-30.

## Boundaries & Constraints

**Always:** the line's text is written by `packages/domain`; the version comes only from the root `package.json`; the deploy checks run in bash 3.2 with git and sed only (no Node, no jq on the host); ShellCheck clean; English in code and docs, pt-BR only in UI copy; no emoji; every refusal names both versions and the step expected.

**Never:** change `VITE_APP_VERSION`, the usage events' `app_version`, the contract number, seeds, migrations, `tokens.css` or `components.css`; create tags or releases; add the line to any other screen; push, deploy or touch AWS.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Release build | version 0.18.0, commit 40 hex | "Conforme 0.18.0 · 1a2b3c4d"; meta "0.18.0+1a2b3c4d" | N/A |
| Dev or malformed commit or version | commit absent or not hex, version not SemVer | "Conforme · dev"; meta "dev" | never throws |
| Next patch, minor, major | release 0.17.1, package 0.17.2 / 0.18.0 / 1.0.0 | accepted | N/A |
| Not one step | 0.17.3, 0.19.0, 0.18.1, 0.17.0, v0.18.0, 0.18.0-rc.1, 00.18.0, missing | refused | names both versions and the next valid ones |
| Patch with a contract change | CONTRACT or MIN differs from the release commit | refused | says MINOR (MAJOR from 1.0.0 when MIN rose) |
| From 1.0.0, MIN raised, not MAJOR | 1.2.0 to 1.3.0 | refused | says MAJOR |
| Recorded commit, another one, same version | recorded 0.18.0, HEAD 0.18.0 | refused | says so |
| Tag of the version on another commit | v0.18.0 elsewhere | refused | says so |
| Recorded version above the highest tag | tag 0.17.1, recorded 0.18.0, package 0.18.1 | accepted (the release is the recorded one) | N/A |
| Same commit again | recorded = HEAD, or tag v<version> on HEAD | accepted | N/A |
| `--resume`, `--skip-build` | any | not checked | N/A |
| No `v*` tag reachable, or the recorded commit is not in the clone | | refused | "git fetch --tags" / "git fetch" |
| Recorded tag unreadable | SSM read fails | refused on a real run | says so |
| Dry run | any refusal above | prints the reason and "a real run would refuse here", exit 0 | as the dirty tree does |

</frozen-after-approval>

## Code Map

- `packages/domain/src/product.ts` -- `PRODUTO`; add `appVersionText(version, commit)` and `appVersionMeta(version, commit)` here (import-free, so `vite.config.ts` can import it by relative path). Commit pattern as `APP_VERSION_PATTERN` in `contract/telemetry.ts` (7 to 40 hex); export through the domain index.
- `apps/web/vite.config.ts` -- `define` for the release number read from `../../package.json`, and a plugin with `transformIndexHtml` replacing the placeholder of a new `<meta name="app-version">` in `apps/web/index.html` (build and dev; dev gives "dev"). `stampShell` digests `index.html` after it, so the shell version changes by itself. `apps/api/Dockerfile.prod` already copies the root `package.json` before the build.
- `apps/web/src/telemetry/track.ts` -- `appVersionOf` (the commit), read it, do not change it.
- `apps/web/src/surfaces/account/account-surface.tsx` -- last child of `.content`, after the Sessão section (the paused account is this same surface); `account.css`. `apps/web/src/surfaces/login/login-surface.tsx` -- after `.login-foot`; `login.css`. Declarations verbatim from the mocks: `mockups/prototype/screens/90-account.html` and `10-login.html` (`.app-version`).
- `apps/web/src/sw/shell-version.test.ts` -- shape of the shell tests. `e2e/account.spec.ts`, `e2e/paused-user-unsent.durability.spec.ts`, `e2e/support/merged-fixtures.ts` -- e2e patterns; the paused test stops offline work through the API.
- `infra/bin/lib.sh` -- `aws_retry` is tested by sourcing it in `scripts/deploy.test.ts`; put the version functions in a new `infra/bin/release.sh`, sourced the same way, with git as the only outside command so tests can stub it or use a throwaway repository.
- `infra/bin/deploy` -- the check goes after "read the Terraform outputs" (it needs `image_tag_parameter`) and before the build; the recorded commit is read with `aws_retry ... ssm get-parameter` (`capture none` in a dry run; the value `none` means nothing recorded). The last line of a green run prints the two git commands, unless the tag exists. The smoke suite gets `SMOKE_APP_VERSION` and `SMOKE_APP_COMMIT` by name, empty when the deployed commit's `package.json` has no version.
- `e2e/production/production.smoke.ts`, `smoke-env.ts` -- one step that checks Login, Conta and the meta, skipped when the version is empty.
- `scripts/deploy.test.ts` -- the `git` stub answers HEAD to everything: make it answer what the check asks, keep every existing test green.
- `infra/PUBLISHING.md` -- the rules table, where the number is raised, step 8. `AGENTS.md` -- one decision of record. `docs/kbs` -- the concepts that cover the deploy and the web build, and `log.md`.

## Tasks & Acceptance

**Execution:**
- [x] `packages/domain/src/product.ts` and its test -- the two texts
- [x] `apps/web/vite.config.ts`, `index.html`, `src/app-version.ts` -- the define, the meta, one constant with the text; tests for the meta, the changed shell version and a bundle built with a commit
- [x] the two surfaces, their CSS and their component tests
- [x] root `package.json` -- `"version": "0.18.0"`; a `scripts/` unit test refusing a missing or non-SemVer one, and any `version` in another `package.json`
- [x] `infra/bin/release.sh`, `infra/bin/deploy`, `scripts/deploy.test.ts` -- every row of the matrix, red first
- [x] `e2e/app-version.spec.ts` -- 33.1-E2E-001 (`@p0`: Login, Conta, Conta offline), -002 (390, 768 and 1280 px, light and dark, no sideways scroll, axe), -003 (the paused account)
- [x] the production smoke step
- [x] `infra/PUBLISHING.md`, `AGENTS.md`, `docs/kbs`

**Acceptance Criteria:**
- Given Story 33.1 in `epics.md`, when each Given/When/Then there is read, then a test named for it exists and ran.

## Implementation Notes

2026-11-30, batch e33a. Built by `bmad-dev-opus-medium`; the coordinator read the diff and found one fault the tests and ShellCheck missed (a `case` inside `$( )`, which bash 3.2 on the operator's Mac cannot parse), fixed with a test. The matrix also ran by hand on bash 3.2.57: 28 situations, all as expected. One independent review: a red smoke followed by a rollback would have refused the next PATCH and offered the released number again; the tag commands now print after a red or skipped smoke too. Gate on `4c7e3216`: lint, static, unit (8439) and the api lanes parallel (1066) and queue (229) green; the solo lane was red once (`generation-time`, the Podman socket's log read timed out after 5 s) and green 3 of 3 when run again. `test:e2e:full` was stopped at 91 passed, none failed, and `test:e2e:matrix` did not run, on Matheus's word ("nao precisa de teste completo pra isso, pode fazer deploy e smoke, qualquer coisa faz rollback").

## Spec Change Log

## Review Triage Log

## Verification

Everything runs in this worktree, with its own compose project (`.env` and `compose.local.yml` are in place: project `fasor-e33a`, ports 33xxx). Podman: `podman compose`; gates as `--user node`; the host lock is `lockf -t 1800 /tmp/fasor-verify.lock` around any Playwright run.

**Commands:**
- `podman compose --profile tools run --rm --user node tools pnpm lint` / `static` / `test:unit` -- green
- `podman compose --profile tools run --rm --user node tools pnpm exec tsx scripts/e2e.ts e2e/app-version.spec.ts e2e/account.spec.ts e2e/auth.spec.ts --project desktop-chrome` -- green
- `infra/bin/check` -- all passed
