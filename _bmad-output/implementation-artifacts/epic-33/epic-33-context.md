# Epic 33 Context: the version the user sees

One story, 33.1 (batch e33a, PR #417): the version on Conta, on Login and in the HTML, from the root `package.json`, and a deploy that refuses a number that does not follow SemVer 2.0.0. The spec and the batch record are beside this file; the requirement is Story 33.1 in `epics.md`.

## Deploy (2026-11-30)

- `bad4845d` (documents only, over v0.17.1) was deployed first, `--skip-smoke` on Matheus's word, and its smoke was run later the same day: 8 of 8.
- `6968b8da` deployed as v0.18.0, smoke 9 of 9: the version read on Login, Conta and the HTML was "Conforme 0.18.0 · 6968b8da"; usage events 8 sessions, 0 sink failures; contract 62 unchanged, no seed, no migration; Terraform changed only the images.
- The version check ran for the first time: "0.18.0: one MINOR step above the last release 0.17.1".
- The disk clean-up of PR #416 ran for the first time. The instance went from 7.8 GB to 8.1 GB used of 30 with the new images; unused old images left; those a stopped container still holds stayed, as Docker refuses them. The line "images kept: 28" counts tags, not images: 23 of them name one Caddy image.

## Open

- The full e2e run was stopped at 91 passed, none failed, and the matrix did not run, on Matheus's word for this change. The next wave gate covers both.
- Retrospective: optional, not run.
- The wording of the line for Bruno.
