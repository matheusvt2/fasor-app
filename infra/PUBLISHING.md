# Publishing

How to take a merged `main` to production on AWS. What the stack contains, its cost and its runbook are in [README.md](README.md); this guide is the procedure.

Production is the only environment. There is no staging and no CI: you publish from your own machine, from a clean checkout of `main`, with Docker and an AWS login. Terraform, the AWS CLI and every image build run in containers.

## Before the first publish (once per machine)

1. **AWS profile.** Add the `fasor-admin` and `fasor-app` profiles from README.md, "Profiles", to `~/.aws/config`. There are no access keys: the login is `aws login` with a passkey.
2. **Variable files.** Both stacks read their e-mail addresses from an untracked `terraform.tfvars` (`*.tfvars` is git-ignored):

   ```sh
   cp infra/bootstrap/terraform.tfvars.example infra/bootstrap/terraform.tfvars
   cp infra/production/terraform.tfvars.example infra/production/terraform.tfvars
   ```

   Put the real addresses in them: `budget_alert_emails` (a list; the operator and the client can both receive the budget alerts) and, in production, `acme_email` (the Let's Encrypt contact). Neither has a default, so a plan without them stops.
3. **Docker buildx** must be available (`docker buildx version`), or **Podman** where there is no `docker` (an Apple silicon Mac with Podman): `infra/bin/lib.sh` picks `docker`, else `podman`, and `CONTAINER_CLI=<name>` overrides it; with Podman the deploy uses `podman build --platform` in place of buildx. The deploy builds for the instance's platform, `linux/amd64` by default.

## The version

The product has one number, the `version` of the root `package.json`, and it follows [SemVer 2.0.0](https://semver.org). No other `package.json` has one. Conta, Login and the `app-version` meta of the HTML show it with the first 8 characters of the commit. SemVer asks a product to declare its public interface. Here it is what a device in the field and its user depend on: the sync contract (`CONTRACT_VERSION`, `MIN_CONTRACT_VERSION`), the data already on the device, and what the app and the document do.

| Change since the last release | While 0.y.z | From 1.0.0 on |
| --- | --- | --- |
| A fix, a security or performance change, a dependency; no contract change, no new function | PATCH | PATCH |
| A new function, a new seed version, `CONTRACT_VERSION` raised with `MIN_CONTRACT_VERSION` unchanged | MINOR | MINOR |
| Incompatible: `MIN_CONTRACT_VERSION` raised (an older build stops receiving), a function removed | MINOR | MAJOR |

A higher step sets the lower numbers to 0. The number never carries a `v` (only the tag does). A released version is never changed: new content is a new version. A version counts as released once the deploy records its commit in production, even before the tag exists. Several batches released together take one step, the highest any of them asks for. The product stays in 0.y.z until the contract changes less often; 1.0.0 is Matheus's word (2026-11-30).

**Where the number is raised.** In the wave's pull request, the one its full gate runs on, so the number is reviewed with the work. A deploy that went to production red and is followed by a fix takes the next PATCH.

**What enforces it.** `test:unit` refuses a missing or malformed number. `infra/bin/deploy` (`infra/bin/release.sh`), before any build, takes as the last release the higher of the highest `v*` tag reachable from HEAD and the version of the commit recorded in production. It refuses, naming both versions and the step expected: a version that is not exactly one step above it; a PATCH when a contract number changed; from 1.0.0 on, a raised `MIN_CONTRACT_VERSION` that is not a MAJOR; a version that production recorded, or a tag names, on another commit. It also refuses without the tags (`git fetch --tags`), without the recorded commit in the clone (`git fetch`), or when it cannot read the recorded commit. The same commit again, `--resume` and `--skip-build` are not checked. After a rollback the recorded commit is the older one, so a version that reached production and was never tagged would be forgotten, and its number offered to another commit: tag it before rolling back or deploying the fix (a red or skipped smoke prints the commands too). Tag only a commit that was deployed: a tag on the commit skips the checks of the step and the contract.

## Every publish

### 1. Start from a green, clean main

```sh
git switch main && git pull --ff-only --tags
git status --short          # must print nothing tracked
```

The deploy refuses uncommitted changes and tags the images with the HEAD commit, so publish only a commit whose pull request carried a green `pnpm verify` ([docs/TESTING.md](../docs/TESTING.md)).

**Gate record before an integrated main (2026-11-03, E18-A6).** When the commit took more than one batch or story pull request since the last deploy, it also needs `pnpm test:e2e:full` green on that same commit, run in the `tools` container under the host lock, with the host load line (`sysctl -n vm.loadavg` at the start and at the end, the lock wait, what else ran on the host), written into the epic's context file (`_bmad-output/implementation-artifacts/epic-<N>-context.md`, its gate or deploy section) before `infra/bin/deploy` starts. A test red once and green when re-run alone counts only with both runs recorded. `pnpm verify` alone does not satisfy this: the `@p1` and `@p2` specs run only in `test:e2e:full`. The rule and its sources are in `_bmad-output/implementation-artifacts/epic-batch-orchestrator.md` § 8.

### 2. Check the infrastructure offline

```sh
infra/bin/check
```

`terraform fmt`, `validate` for both stacks, tflint and ShellCheck. No AWS login needed.

### 3. Log in

```sh
aws login --profile fasor-admin
infra/bin/aws sts get-caller-identity
```

The second command must print the `fasor-admin` user. The session lasts a few hours; log in again if a step answers "Your session has expired".

### 4. Apply the bootstrap stack, only when it changed

The bootstrap stack holds the account-wide pieces: the AWS Organization and its AI opt-out policy, the state bucket, the IAM user and role, the monthly budget. The deploy never touches it. When a merged change edits `infra/bootstrap/`, review and apply it first:

```sh
infra/bin/tf bootstrap plan
infra/bin/tf bootstrap apply
```

Read the plan. A budget or an IAM change is expected there; a replacement of the state bucket or the organization never is.

### 5. Preview the deploy

```sh
infra/bin/deploy --dry-run
```

It prints every command the real run would execute, with placeholder outputs, and touches nothing. Its version check assumes nothing is recorded in production; `DEPLOY_DRY_RUN_RECORDED_TAG=<recorded sha> infra/bin/deploy --dry-run` checks against the recorded commit. To see what Terraform would change in production, also run:

```sh
infra/bin/tf production plan
```

Stop if the plan replaces the database (`aws_db_instance.this`) or the instance (`aws_instance.this`): both are protected, and replacing them is a deliberate runbook step (README.md, "Runbook").

### 6. Deploy

```sh
infra/bin/deploy
```

In order, it checks the version ("The version", above), builds the api, ocr and caddy images and pushes them to ECR under the commit SHA. It then has the instance remove the images no running container uses (2026-11-30: two months of deploys had filled the 30 GB disk and a pull failed with "no space left on device"; the step is a warning, never a failure, and leaves the running version, so the disk holds the new version and the one before it). It then runs the database migrations as a one-shot ECS task, applies the production stack with the new tag, so the services roll, and waits for `GET https://<public address>/api/health` to report every component up. Only then does it record the tag in SSM, so a later plain `terraform apply` keeps a tag that proved healthy.

Expect 20 to 40 minutes. The OCR image is the largest; a first build downloads its models. A failed migration stops the deploy before any service rolls and prints its CloudWatch log stream.

**First deploy after the smoke merged (Story 14.10 part 6):** the deploy reads the `smoke_*` outputs before any apply, so run `infra/bin/tf production plan` and `infra/bin/tf production apply` once first; it creates the Secrets Manager secret and its password, the `smoke-seed` task definition, the `/fasor/production/smoke` log group and the execution role's statement (5 to add, 1 to change). Without it the deploy stops at its outputs step.

After the tag is recorded the deploy runs the **production smoke** (Story 14.10 part 6, README.md "Deploy"): the `smoke-seed` task resets the dedicated test company, a short Playwright suite signs in as its test user against the deployed URL (sign in, a relatório, an edit synced, a sheet photo, one plate reading, the preview, a revision, its DOCX and PDF, and the version on Login, on Conta and in the HTML, a step skipped for a commit older than Story 33.1), and the `smoke-seed` task cleans the company up again, also after a failure. The suite runs in the `tools` container of this checkout with `--no-deps`, so the checkout must already hold the tools image and its `node_modules` volumes from a gate run (`docker compose --profile tools run --rm tools pnpm verify` or any single stage); on a fresh machine run one gate stage first. It takes the host lock `/tmp/fasor-verify.lock` like the gates (waiting up to 30 minutes for a running gate). Expect 5 to 10 more minutes.

A red smoke exits 1 and prints the failing step, the report path (`test-results/production-smoke/`) and the rollback command with the previous tag (`--skip-build --skip-smoke --tag <previous>`: an image older than the smoke has no `smoke-seed` task). The new tag stays deployed and recorded: nothing rolls back by itself. Decide, then roll back (below) or fix forward. `--skip-smoke` deploys without the smoke, for an emergency fix when the smoke itself is broken.

The app is down for a few seconds while a service rolls (the old task stops before the new one starts). Publish outside field hours.

### 7. Check it

```sh
curl -s https://<public_url>/api/health
infra/bin/aws logs tail /fasor/production/api --since 15m
```

`<public_url>` is the stack's `public_url` output (`infra/bin/tf production output public_url`); with `app_domain` set, `app_url` is the domain's URL and answers the same health check once its certificate is issued (the first request can take a minute). Then sign in from a tablet and open one relatório. A sign-in answering 429 after several wrong passwords is the rate limit working; it is on in production.

### 8. Tag the release

A deploy ends by printing the exact `git tag` and `git push` commands for the version and the commit (nothing when the tag exists); it creates no tag and no release by itself. Run the two commands, then publish the release:

```sh
git tag -a v<version> -m "v<version>" <sha>
git push origin v<version>
gh release create v<version> --title "v<version>" --notes-file <notes.md>
```

~~Versions follow semantic versioning: the minor number for a new epic or a contract change, the patch number for fixes.~~ *(2026-11-30, Story 33.1: the rules are "The version", above, and the deploy enforces them.)*

## Rolling back

ECR keeps the last five images of each repository, and tags are immutable, so an earlier tag is exactly the image that ran:

```sh
infra/bin/deploy --skip-build --tag <previous sha>
```

Add `--skip-smoke` when the previous tag predates the production smoke (2026-10-15): its image has no `smoke-seed` task, so the smoke would go red.

Migrations are forward-only. Roll back across a migration only when the older code tolerates the newer schema; otherwise fix forward.

## Things that are not part of a publish

- **Secrets.** The database password and the session secret are generated by Terraform and stored in SSM. Rotating them is a runbook step (README.md, "Rotate a secret"); rotating the session secret signs every user out.
- **The smoke's test user.** Its company, e-mail and password are Terraform (`infra/production/smoke.tf`); the password lives only in Secrets Manager and the state bucket. Nobody signs in with it by hand; the deploy reads it for each run.
- **Users.** Production users are provisioned with `scripts/seed-users.ts` through an ECS one-shot task. Pass the password through `SEED_USER_PASSWORD` from SSM, never as a command-line argument or a task override: overrides are readable through `ecs:DescribeTasks`.
- **The AI features.** Production runs with `ai_features = "off"` until Bedrock has a quota (README.md, "AI features flag").
- **Cost.** The whole project stays under USD 100 per month. A change that adds a resource is costed in README.md, "Cost", before it is applied. The budget alerts at 50, 80 and 100 % of actual spend and blocks Bedrock and Textract at 90 %.
