import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

/*
 * Story 11.8: the gates of `infra/bin/deploy`, exercised through its dry run, which touches
 * no AWS, Terraform or registry. `git`, `docker` and `curl` are stubs on PATH, so the test
 * runs the same in a worktree (whose git directory is outside the container) and needs no
 * Docker daemon.
 */

const root = resolve(import.meta.dirname, '..');
const deploy = resolve(root, 'infra/bin/deploy');
const HEAD = '0123456789abcdef0123456789abcdef01234567';

/**
 * `git status --porcelain` prints DEPLOY_TEST_DIRTY and `rev-parse HEAD` HEAD. Story 33.1: the release
 * check sees the tag v0.17.1 on another commit, version 0.18.0 at every commit and an unchanged contract.
 */
const GIT_STUB = `case "$*" in
  *status*) printf '%s' "\${DEPLOY_TEST_DIRTY:-}" ;;
  *"tag --merged"*) echo v0.17.1 ;;
  *package.json*) printf '{\\n  "version": "0.18.0"\\n}\\n' ;;
  *version.ts*) printf 'export const CONTRACT_VERSION = 62;\\nexport const MIN_CONTRACT_VERSION = 62;\\n' ;;
  *refs/tags/v0.17.1*) echo c06428e0c06428e0c06428e0c06428e0c06428e0 ;;
  *refs/tags/*) exit 1 ;;
  *) echo ${HEAD} ;;
esac`;

let stubs: string;

beforeAll(() => {
  stubs = mkdtempSync(join(tmpdir(), 'deploy-test-'));
  const stub = (name: string, body: string) => {
    const file = join(stubs, name);
    writeFileSync(file, `#!/usr/bin/env bash\n${body}\n`);
    chmodSync(file, 0o755);
  };
  stub('git', GIT_STUB);
  stub('docker', 'echo "docker stub must not run in a dry run" >&2; exit 97');
  stub('curl', 'echo "curl stub must not run in a dry run" >&2; exit 97');
});

afterAll(() => rmSync(stubs, { recursive: true, force: true }));

/** Runs the deploy with stderr folded into stdout, so the output reads in the order it was written. */
function run(args: string[], env: Record<string, string> = {}) {
  const result = spawnSync('bash', ['-c', 'exec bash "$@" 2>&1', 'deploy', deploy, ...args], {
    encoding: 'utf8',
    env: { PATH: `${stubs}:/usr/bin:/bin`, HOME: tmpdir(), ...env },
  });
  return { status: result.status, out: `${result.stdout}${result.stderr}` };
}

const headers = (out: string) => [...out.matchAll(/^==> \d+\. (.*)$/gm)].map((match) => match[1] ?? '');

describe('Story 11.8 infra/bin/deploy --dry-run', () => {
  it('runs build, push, migrate, roll, health and record in that order, touching nothing', () => {
    const { status, out } = run(['--dry-run']);
    expect(status, out).toBe(0);
    const steps = headers(out);
    const index = (prefix: string) => steps.findIndex((step) => step.startsWith(prefix));
    const order = ['preflight', 'read the Terraform outputs', 'build the images', 'push the images', 'migrate', 'roll the services', 'wait until the services are stable', 'health', 'record'];
    const positions = order.map(index);
    expect(positions, steps.join('\n')).not.toContain(-1);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    // Every real action is only printed.
    expect(out).toMatch(/^DRY-RUN: docker buildx build --platform linux\/amd64 /m);
    expect(out).toMatch(/^DRY-RUN: docker push .*fasor\/api:0123456789abcdef/m);
    // Review fixes 2026-09-30 (O-6): production ships the sidecar's runtime stage, never its test stage.
    expect(out).toMatch(/^DRY-RUN: docker buildx build --platform linux\/amd64 --target runtime -t \S*fasor\/ocr:/m);
    // A dry run never asks ECR whether the (immutable) tag is already there.
    expect(out).not.toMatch(/already in ECR/);
    expect(out).toMatch(/-target=aws_ecs_task_definition\.migrate/);
    expect(out).toMatch(/ecs run-task .*--launch-type EC2/);
    expect(out).toMatch(/ssm put-parameter .*--value 0123456789abcdef/);
    expect(out).not.toContain('stub must not run');
    // E15-A10: the calls after the roll that are safe to repeat go through the retry; run-task never does.
    expect(out).toMatch(/^DRY-RUN: aws_retry \S+\/infra\/bin\/aws ecs wait services-stable --cluster fasor-production --services api caddy ocr$/m);
    expect(out).toMatch(/^DRY-RUN: aws_retry \S+\/infra\/bin\/aws ssm get-parameter /m);
    expect(out).toMatch(/^DRY-RUN: aws_retry \S+\/infra\/bin\/aws ssm put-parameter .*--overwrite$/m);
    expect(out).toMatch(/^DRY-RUN: aws_retry \S+\/infra\/bin\/aws ecs describe-tasks /m);
    expect(out).not.toMatch(/aws_retry \S+ ecs run-task/);
    expect(out).not.toMatch(/to resume/);
  });

  it('builds with podman, which has no buildx, when docker is not installed', () => {
    // A PATH with a podman stub and no docker: lib.sh picks podman (CONTAINER_CLI unset).
    const podmanStubs = mkdtempSync(join(tmpdir(), 'deploy-test-podman-'));
    try {
      for (const name of ['git', 'curl', 'podman']) {
        const file = join(podmanStubs, name);
        const body = name === 'git' ? GIT_STUB : 'echo "stub must not run in a dry run" >&2; exit 97';
        writeFileSync(file, `#!/usr/bin/env bash\n${body}\n`);
        chmodSync(file, 0o755);
      }
      const result = spawnSync('bash', [deploy, '--dry-run'], { encoding: 'utf8', env: { PATH: `${podmanStubs}:/usr/bin:/bin`, HOME: tmpdir() } });
      const out = `${result.stdout}${result.stderr}`;
      expect(result.status, out).toBe(0);
      // Epic 18: the api image's web bundle carries the tag as its usage events' `app_version`.
      expect(out).toMatch(/^DRY-RUN: podman build --platform linux\/amd64 -f \S*Dockerfile\.prod --build-arg VITE_APP_VERSION=0123456789abcdef0123456789abcdef01234567 -t \S*fasor\/api:0123456789abcdef/m);
      expect(out).toMatch(/^DRY-RUN: podman build --platform linux\/amd64 --target runtime -t \S*fasor\/ocr:/m);
      expect(out).toMatch(/^DRY-RUN: podman push .*fasor\/api:0123456789abcdef/m);
      expect(out).toMatch(/\| podman login --username AWS --password-stdin/);
      // The instance's own clean-up (SSM Run Command) speaks to its docker: not a command of this host.
      expect(out.replace(/^DRY-RUN: \S+ ssm send-command .*$/gm, '')).not.toMatch(/buildx|--load|docker/);
      expect(out).not.toContain('stub must not run');
    } finally {
      rmSync(podmanStubs, { recursive: true, force: true });
    }
  });

  it('stops before the roll when the migration task exits non-zero', () => {
    const { status, out } = run(['--dry-run'], { DEPLOY_DRY_RUN_MIGRATION_EXIT: '1' });
    expect(status).toBe(1);
    expect(out).toContain("the migration task exited with '1'; the services were not rolled");
    expect(out).toContain('its log: group /fasor/production/migrate, stream migrate/migrate/0123456789abcdef0123456789abcdef');
    expect(headers(out).some((step) => step.startsWith('roll the services'))).toBe(false);
    expect(headers(out).some((step) => step.startsWith('smoke'))).toBe(false);
    expect(out).not.toMatch(/ssm put-parameter/);
  });

  it('refuses a tag other than HEAD when it has to build', () => {
    const { status, out } = run(['--dry-run', '--tag', 'feedfacefeedfacefeedfacefeedfacefeedface']);
    expect(status).toBe(1);
    expect(out).toContain('is not HEAD');
    expect(out).not.toMatch(/buildx/);
  });

  it('reports a dirty tree, which a real run refuses', () => {
    const { status, out } = run(['--dry-run'], { DEPLOY_TEST_DIRTY: ' M apps/api/src/main.ts' });
    expect(status).toBe(0);
    expect(out).toContain('a real run would refuse here');
  });

  it('refuses a dirty tree on a real run before any build or AWS call', () => {
    const { status, out } = run([], { DEPLOY_TEST_DIRTY: ' M apps/api/src/main.ts' });
    expect(status).toBe(1);
    expect(out).toContain('uncommitted changes');
    expect(out).not.toContain('stub must not run');
  });
});

/*
 * Story 14.10 part 6: the production smoke after the record step. The suite's password comes
 * from Secrets Manager into the deploy's environment and reaches the container by name only,
 * so no line of a run (dry or not) ever holds it; the dry run prints `<secret>` in its place.
 */
describe('2026-11-30 infra/bin/deploy --dry-run, the disk of the instance', () => {
  it('asks the instance, before the migration, to remove the fasor images no running container uses', () => {
    const { status, out } = run(['--dry-run']);
    expect(status, out).toBe(0);
    const steps = headers(out);
    const free = steps.findIndex((step) => step.startsWith("free the instance's disk"));
    expect(free, steps.join('\n')).toBeGreaterThan(steps.findIndex((step) => step.startsWith('push the images')));
    expect(free).toBe(steps.findIndex((step) => step.startsWith('migrate')) - 1);
    expect(out).toMatch(/^DRY-RUN: \S+\/infra\/bin\/aws ssm send-command --instance-ids i-0123456789abcdef0 --document-name AWS-RunShellScript /m);
    // Only images of this product, and never one a running container uses.
    // The dry run prints the command shell-quoted: bash 3.2 escapes the spaces, bash 5 writes $'...'.
    expect(out).toMatch(/docker\\? ps\\? -q/);
    expect(out).toMatch(/grep\\? \S*\/fasor\//);
    expect(out).not.toMatch(/docker (system|image) prune/);
  });

  it('--resume skips it: the run being resumed already pulled its images', () => {
    const { status, out } = run(['--dry-run', '--resume', '--tag', 'feedfacefeedfacefeedfacefeedfacefeedface']);
    expect(status, out).toBe(0);
    const part = out.split(/^==> \d+\. /m).find((section) => section.startsWith("free the instance's disk")) ?? '';
    expect(part).toContain('skipped by --resume');
    expect(part).not.toContain('send-command');
  });
});

describe('Story 14.10 part 6 infra/bin/deploy --dry-run, the production smoke', () => {
  const SMOKE_STEPS = ['smoke: reset the test company', 'smoke: run the production suite', 'smoke: check the usage events', 'smoke: clean up the test company'];
  const SUITE = /^DRY-RUN: (?:(?:lockf|flock) -[tw] 1800 \/tmp\/fasor-verify\.lock )?docker compose --profile tools run --rm --no-deps -e SMOKE_BASE_URL -e SMOKE_EMAIL -e SMOKE_PASSWORD -e SMOKE_APP_VERSION -e SMOKE_APP_COMMIT tools pnpm smoke:production$/m;
  /** The lines between one step header and the next. */
  const section = (out: string, title: string) => out.split(/^==> \d+\. /m).find((part) => part.startsWith(title)) ?? '';

  it('runs the reset, the suite and the cleanup after the record step, each printing its command, and never prints a password', () => {
    // An operator's shell that happens to hold the variable: the deploy never prints it either.
    const { status, out } = run(['--dry-run'], { SMOKE_PASSWORD: 'leak-check-password-0001' });
    expect(status, out).toBe(0);
    const steps = headers(out);
    const record = steps.findIndex((step) => step.startsWith('record'));
    expect(record).toBeGreaterThan(-1);
    expect(steps.slice(record + 1)).toEqual(SMOKE_STEPS);
    for (const title of [SMOKE_STEPS[0]!, SMOKE_STEPS[3]!]) {
      expect(section(out, title)).toMatch(/^DRY-RUN: \S+ ecs run-task --cluster fasor-production --launch-type EC2 --task-definition fasor-production-smoke-seed /m);
    }
    const suite = section(out, SMOKE_STEPS[1]!);
    expect(suite).toMatch(/^DRY-RUN: \S+ secretsmanager get-secret-value --secret-id fasor-production\/smoke-user-password --query SecretString --output text {2}-> <secret>$/m);
    expect(suite).toMatch(SUITE);
    expect(out).not.toContain('leak-check-password-0001');
    expect(out).not.toMatch(/SMOKE_PASSWORD=/);
    // The previous tag is read before the new one is recorded, for the rollback hint.
    expect(section(out, 'record')).toMatch(/ssm get-parameter --name \/fasor\/production\/image-tag[^\n]*\n[^\n]*ssm put-parameter/);
    expect(out).toMatch(/production smoke passed$/m);
    expect(out).not.toContain('stub must not run');
  });

  it('a red suite still cleans up, names the failing step and the rollback to the previous tag, and exits 1', () => {
    const { status, out } = run(['--dry-run'], { DEPLOY_DRY_RUN_SMOKE_EXIT: '1' });
    expect(status, out).toBe(1);
    expect(headers(out).slice(-4)).toEqual(SMOKE_STEPS);
    expect(section(out, SMOKE_STEPS[3]!)).toMatch(/--task-definition fasor-production-smoke-seed /);
    // The suite ran, red: the usage events are still counted.
    expect(section(out, SMOKE_STEPS[2]!)).toMatch(/^telemetry: 1 session_start /m);
    expect(out).toContain('deploy: smoke failed at step: smoke: run the production suite');
    expect(out).toMatch(/deploy: report: \S+\/test-results\/production-smoke /);
    expect(out).toContain('deploy: to roll back: infra/bin/deploy --skip-build --skip-smoke --tag fedcba9876543210fedcba9876543210fedcba98');
    expect(out).not.toMatch(/production smoke passed/);
    // A red smoke is reported as one, never as a deploy to resume.
    expect(out).not.toMatch(/to resume/);
  });

  it('a failed reset skips the suite, still runs the cleanup, and reports both failures', () => {
    const { status, out } = run(['--dry-run'], { DEPLOY_DRY_RUN_SMOKE_SEED_EXIT: '1' });
    expect(status, out).toBe(1);
    expect(headers(out).slice(-4)).toEqual(SMOKE_STEPS);
    expect(section(out, SMOKE_STEPS[1]!)).toContain('not run: the reset failed');
    expect(section(out, SMOKE_STEPS[2]!)).toContain('not run: the suite did not run');
    expect(out).not.toMatch(/filter-log-events/);
    expect(section(out, SMOKE_STEPS[1]!)).not.toMatch(SUITE);
    expect(out).toContain("deploy: the smoke-seed task exited with '1'");
    expect(out).toContain('its log: group /fasor/production/smoke, stream smoke/smoke-seed/0123456789abcdef0123456789abcdef');
    expect(out).toContain('deploy: smoke failed at step: smoke: reset the test company');
    expect(out).toContain('deploy: smoke failed at step: smoke: clean up the test company');
    expect(out).toContain('deploy: to roll back: infra/bin/deploy --skip-build --skip-smoke --tag fedcba9876543210fedcba9876543210fedcba98');
    expect(out).not.toMatch(/to resume/);
  });

  it('a failed cleanup after a green reset and suite exits 1 with the cleanup line and no rollback hint', () => {
    const { status, out } = run(['--dry-run'], { DEPLOY_DRY_RUN_SMOKE_CLEANUP_EXIT: '1' });
    expect(status, out).toBe(1);
    expect(section(out, SMOKE_STEPS[0]!)).toContain('test company reset');
    expect(section(out, SMOKE_STEPS[1]!)).toContain('production suite passed');
    expect(out).toContain('deploy: smoke failed at step: smoke: clean up the test company');
    expect(out).not.toContain('smoke failed at step: smoke: reset the test company');
    expect(out).not.toContain('smoke failed at step: smoke: run the production suite');
    expect(out).not.toMatch(/production smoke passed/);
    expect(out).not.toMatch(/to roll back/);
    expect(out).not.toMatch(/to resume/);
  });

  it('--skip-smoke prints the four steps as skipped and runs none of them', () => {
    const { status, out } = run(['--dry-run', '--skip-smoke']);
    expect(status, out).toBe(0);
    expect(headers(out).slice(-4)).toEqual(SMOKE_STEPS);
    for (const title of SMOKE_STEPS) expect(section(out, title).trim()).toMatch(/^[^\n]*\nskipped by --skip-smoke/);
    expect(out).not.toMatch(/--task-definition fasor-production-smoke-seed|secretsmanager get-secret-value|pnpm smoke:production|filter-log-events/);
    expect(out).toMatch(/smoke skipped by --skip-smoke\)$/m);
  });
});

/*
 * E15-A10 (batch e18fb, 2026-11-03): the v0.3.0 deploy lost the ECS endpoint during
 * `ecs wait services-stable` right after the roll (exit 255, "Could not connect to the endpoint
 * URL") and `set -e` ended it before the tag record. The repeatable AWS calls are retried on
 * that message only, an exit after the roll names `--resume`, and `--resume` finishes a deploy
 * without building, migrating or rolling again.
 */
describe('E15-A10 aws_retry (infra/bin/lib.sh)', () => {
  const lib = resolve(root, 'infra/bin/lib.sh');
  /** A stub that fails `failures` times with `message` on stderr and exit `code`, then prints ok; its calls are counted. */
  function retry(failures: number, message: string, code = 255, attempts = '3') {
    const dir = mkdtempSync(join(tmpdir(), 'deploy-retry-'));
    try {
      const counter = join(dir, 'calls');
      const said = join(dir, 'message');
      const stub = join(dir, 'stub');
      writeFileSync(counter, '0');
      writeFileSync(said, `${message}\n`);
      writeFileSync(
        stub,
        `#!/usr/bin/env bash\nn=$(($(cat "${counter}") + 1)); echo "$n" > "${counter}"\nif [ "$n" -le ${failures} ]; then cat "${said}" >&2; exit ${code}; fi\necho "ok $* stdin=[$(cat)]"\n`,
      );
      chmodSync(stub, 0o755);
      // The caller's stdin holds text: the command must never read it (stdin /dev/null, so
      // infra/bin/aws never sees a terminal and never allocates one with -it).
      const result = spawnSync('bash', ['-c', '. "$1"; shift; aws_retry "$@"', 'retry', lib, stub, 'ecs', 'wait'], {
        encoding: 'utf8',
        input: 'the-callers-stdin\n',
        env: { PATH: '/usr/bin:/bin', HOME: tmpdir(), DEPLOY_RETRY_ATTEMPTS: attempts, DEPLOY_RETRY_PAUSE_S: '0' },
      });
      return { status: result.status, stdout: result.stdout, stderr: result.stderr, calls: Number(readFileSync(counter, 'utf8').trim()) };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  const LOST = 'aws: [ERROR]: Could not connect to the endpoint URL: "https://ecs.us-east-1.amazonaws.com/"';

  it('retries a lost endpoint (exit 255 and the message) and passes the stdout of the attempt that worked', () => {
    const result = retry(2, LOST);
    expect(result.status, result.stderr).toBe(0);
    expect(result.calls).toBe(3);
    // stdin is /dev/null: the stub read nothing of the caller's.
    expect(result.stdout).toBe('ok ecs wait stdin=[]\n');
    expect(result.stderr.match(/Could not connect to the endpoint URL/g)).toHaveLength(2);
    expect(result.stderr).toContain('lost the AWS endpoint (exit 255); attempt 3 of 3');
  });

  it.each([
    ['Connect timeout on endpoint URL: "https://ssm.us-east-1.amazonaws.com/"'],
    ['Read timeout on endpoint URL: "https://logs.us-east-1.amazonaws.com/"'],
    ['Connection was closed before we received a valid response from endpoint URL'],
  ])('retries the other connection message %s', (message) => {
    expect(retry(1, `aws: [ERROR]: ${message}`).calls).toBe(2);
  });

  it('never retries another exit 255 (a waiter out of attempts, AccessDenied) or the message under another exit', () => {
    const waiter = retry(5, 'Waiter ServicesStable failed: Max attempts exceeded');
    expect(waiter.status).toBe(255);
    expect(waiter.calls).toBe(1);
    expect(waiter.stderr).toContain('Max attempts exceeded');
    expect(retry(5, 'An error occurred (AccessDeniedException) when calling the DescribeServices operation').calls).toBe(1);
    expect(retry(5, LOST, 1).calls).toBe(1);
  });

  it('gives up after the bound with the exit and the stderr of the last attempt', () => {
    const result = retry(9, LOST);
    expect(result.status).toBe(255);
    expect(result.calls).toBe(3);
    expect(result.stdout).toBe('');
    expect(result.stderr.trimEnd().endsWith(LOST)).toBe(true);
  });
});

describe('E15-A10 infra/bin/deploy --dry-run, the resume hint and --resume', () => {
  const TAG = 'feedfacefeedfacefeedfacefeedfacefeedface';
  const section = (out: string, title: string) => out.split(/^==> \d+\. /m).find((part) => part.startsWith(title)) ?? '';

  it('a stable wait that fails after the roll prints the resume command and records nothing', () => {
    const { status, out } = run(['--dry-run'], { DEPLOY_DRY_RUN_STABLE_EXIT: '255' });
    expect(status, out).toBe(255);
    expect(out).toContain(`deploy: the roll to ${HEAD} started, but the deploy stopped before it finished`);
    expect(out).toContain(`deploy: to resume: infra/bin/deploy --resume --tag ${HEAD}`);
    expect(out).toContain(`deploy: (--resume refuses when a service does not run ${HEAD}; then rerun the deploy without it)`);
    expect(out).not.toMatch(/services were rolled|ssm put-parameter|smoke: reset/);
    // With --skip-smoke the hint keeps it.
    const skipped = run(['--dry-run', '--skip-smoke'], { DEPLOY_DRY_RUN_STABLE_EXIT: '255' });
    expect(skipped.out).toContain(`deploy: to resume: infra/bin/deploy --resume --tag ${HEAD} --skip-smoke`);
  });

  it('prints no resume hint when the deploy stops before the roll', () => {
    const { status, out } = run(['--dry-run'], { DEPLOY_DRY_RUN_MIGRATION_EXIT: '1' });
    expect(status).toBe(1);
    expect(out).not.toMatch(/to resume/);
  });

  it('--resume skips build, push, migrate and roll, checks every service runs the tag, then waits, checks health, records and smokes', () => {
    const { status, out } = run(['--dry-run', '--resume', '--tag', TAG]);
    expect(status, out).toBe(0);
    const steps = headers(out);
    for (const skipped of ['build the images', 'push the images', 'migrate', 'roll the services']) {
      const title = steps.find((step) => step.startsWith(skipped));
      expect(title, skipped).toBeDefined();
      expect(section(out, title!).trim()).toMatch(/^[^\n]*\nskipped by --resume$/);
    }
    const check = section(out, `check the services run ${TAG} (--resume)`);
    for (const service of ['api', 'caddy', 'ocr']) {
      expect(check).toMatch(new RegExp(`^DRY-RUN: aws_retry \\S+ ecs describe-services --cluster fasor-production --services ${service} `, 'm'));
      expect(check).toMatch(new RegExp(`^DRY-RUN: aws_retry \\S+ ecs describe-task-definition --task-definition \\S+-${service}:1 `, 'm'));
      expect(check).toContain(`${service} runs 673409896745.dkr.ecr.us-east-1.amazonaws.com/fasor/${service}:${TAG}`);
    }
    const after = steps.slice(steps.findIndex((step) => step.startsWith('check the services run')) + 1);
    expect(after.slice(0, 3).map((step) => step.split(':')[0])).toEqual(['wait until the services are stable', 'health', `record ${TAG} as the deployed tag`]);
    expect(after.slice(3)).toEqual(['smoke: reset the test company', 'smoke: run the production suite', 'smoke: check the usage events', 'smoke: clean up the test company']);
    expect(out).toMatch(new RegExp(`ssm put-parameter --name /fasor/production/image-tag --value ${TAG} --overwrite`));
    // Nothing that builds, pushes, migrates or rolls.
    expect(out).not.toMatch(/buildx|docker push|ecr describe-images|-target=aws_ecs_task_definition\.migrate|-auto-approve|--task-definition fasor-production-migrate/);
    expect(out).toMatch(/production smoke passed$/m);
  });

  it('--resume refuses a service that runs another tag, naming it, and records nothing', () => {
    const { status, out } = run(['--dry-run', '--resume', '--tag', TAG], { DEPLOY_DRY_RUN_RESUME_IMAGE_TAG: 'abad1dea' });
    expect(status).toBe(1);
    expect(out).toContain(`deploy: the service api runs 673409896745.dkr.ecr.us-east-1.amazonaws.com/fasor/api:abad1dea (task definition arn:aws:ecs:us-east-1:673409896745:task-definition/fasor-production-api:1), not the tag ${TAG}`);
    expect(out).not.toMatch(/ssm put-parameter|services-stable|smoke:|to resume/);
  });
});

/*
 * E18-A2 (batch e18fb, 2026-11-03): the smoke's step "check the usage events" counts, read-only,
 * the session_start events of this tag that reached the ux-events group since the deploy
 * started and the api's ux_event_sink_failed lines; it prints counts only and warns, never fails.
 */
describe('E18-A2 infra/bin/deploy --dry-run, the usage-events check', () => {
  const STEP = 'smoke: check the usage events';
  const section = (out: string, title: string) => out.split(/^==> \d+\. /m).find((part) => part.startsWith(title)) ?? '';
  /** The dry run prints each command with `printf %q`; this reads it back as typed. */
  const unquote = (text: string) => text.replace(/\\(.)/g, '$1');

  it('reads both groups from the outputs, filters by this tag since the deploy start, and prints the two counts', () => {
    const before = Math.floor(Date.now() / 1000) * 1000;
    const { status, out } = run(['--dry-run'], { SMOKE_PASSWORD: 'leak-check-password-0002' });
    const after = Date.now();
    expect(status, out).toBe(0);
    const text = unquote(section(out, STEP));
    expect(text).toMatch(/^DRY-RUN: \S+ production output -raw ux_events_log_group {2}-> \/fasor\/production\/ux-events$/m);
    expect(text).toMatch(/^DRY-RUN: \S+ production output -raw api_log_group {2}-> \/fasor\/production\/api$/m);
    const sessions = new RegExp(
      `^DRY-RUN: aws_retry \\S+ logs filter-log-events --log-group-name /fasor/production/ux-events --start-time (\\d{13}) --filter-pattern \\{ \\(\\$\\.name = "session_start"\\) && \\(\\$\\.app_version = "${HEAD}"\\) \\} --query length\\(events\\) --output json {2}-> 1$`,
      'm',
    ).exec(text);
    expect(sessions, text).not.toBeNull();
    const start = Number(sessions![1]);
    expect(start).toBeGreaterThanOrEqual(before);
    expect(start).toBeLessThanOrEqual(after);
    // Fix batch e30h, item 4: the api's lines from the instant the new task was healthy (e30h-UNIT-004), never before the start.
    const sinks = /^DRY-RUN: aws_retry \S+ logs filter-log-events --log-group-name \/fasor\/production\/api --start-time (\d{13}) --filter-pattern "ux_event_sink_failed" --query length\(events\) --output json {2}-> 0$/m.exec(text);
    expect(sinks, text).not.toBeNull();
    expect(Number(sinks![1])).toBeGreaterThanOrEqual(start);
    const iso = new Date(start).toISOString().replace(/\.\d{3}Z$/, 'Z');
    expect(text).toContain(`telemetry: 1 session_start with app_version ${HEAD} since ${iso}; 0 ux_event_sink_failed`);
    expect(text).not.toMatch(/warning/);
    // Counts only: no event body, no password.
    expect(out).not.toContain('leak-check-password-0002');
    expect(text).not.toMatch(/"message"|@message|session_id|device_id|user_id/);
  });

  /*
   * ~~warns on each and keeps the deploy green~~ Story 30.2 C (L2743, 2026-11-24): the row's condition held (the
   * check was green on the production deploys of Epics 21 to 23), so each case now fails the smoke like the
   * other checks: the cleanup still runs, the step is named and the rollback hint printed, exit 1.
   */
  it.each([
    ['no session_start of this tag', { DEPLOY_DRY_RUN_TELEMETRY_SESSIONS: '0' }, /deploy: 0 session_start with app_version \S+ in \/fasor\/production\/ux-events since /],
    ['sink failures in the api log', { DEPLOY_DRY_RUN_TELEMETRY_SINK_FAILURES: '3' }, /deploy: 3 ux_event_sink_failed in \/fasor\/production\/api since /],
    ['a read error of the session_start events', { DEPLOY_DRY_RUN_TELEMETRY_SESSIONS: 'None' }, /deploy: could not read the session_start events of \/fasor\/production\/ux-events/],
    ['a read error of the sink failures', { DEPLOY_DRY_RUN_TELEMETRY_SINK_FAILURES: 'None' }, /deploy: could not read the ux_event_sink_failed lines of \/fasor\/production\/api/],
  ])('30.2-UNIT-C: fails the smoke on %s, after the cleanup, with the rollback hint', (_label, env, failure) => {
    const { status, out } = run(['--dry-run'], env);
    expect(status, out).toBe(1);
    expect(section(out, STEP)).toMatch(failure);
    expect(out).not.toMatch(/a warning only in this release|deploy: warning/);
    expect(section(out, 'smoke: clean up the test company')).toContain('test company cleaned up');
    expect(out).toContain(`deploy: smoke failed at step: ${STEP}`);
    expect(out).toContain('deploy: to roll back: infra/bin/deploy --skip-build --skip-smoke --tag fedcba9876543210fedcba9876543210fedcba98');
    expect(out).not.toMatch(/production smoke passed/);
    expect(out).not.toMatch(/to resume/);
  });

  /*
   * Fix batch e30h, item 4: the old api task drains after the roll and may still log a throttled put; only the new
   * task's lines count. ux_event_sink_failed is read from the instant the services were stable and healthy (the old
   * task stopped), not from the deploy's start; session_start still from the start. A dry run's healthy instant is
   * DEPLOY_DRY_RUN_HEALTHY_AT (epoch seconds), so the two start times differ.
   */
  it('e30h-UNIT-004: counts ux_event_sink_failed only since the new api task was healthy, and still fails on them', () => {
    const healthyAt = Math.floor(Date.now() / 1000) + 600;
    const iso = new Date(healthyAt * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');
    const green = run(['--dry-run'], { DEPLOY_DRY_RUN_HEALTHY_AT: String(healthyAt) });
    expect(green.status, green.out).toBe(0);
    const text = unquote(section(green.out, STEP));
    const sessions = /logs filter-log-events --log-group-name \/fasor\/production\/ux-events --start-time (\d{13}) /.exec(text);
    expect(sessions, text).not.toBeNull();
    expect(Number(sessions![1])).toBeLessThan(healthyAt * 1000);
    expect(text).toMatch(new RegExp(`logs filter-log-events --log-group-name /fasor/production/api --start-time ${healthyAt * 1000} --filter-pattern "ux_event_sink_failed"`));
    expect(text).toContain(`0 ux_event_sink_failed since ${iso} (the new api task healthy)`);
    const red = run(['--dry-run'], { DEPLOY_DRY_RUN_HEALTHY_AT: String(healthyAt), DEPLOY_DRY_RUN_TELEMETRY_SINK_FAILURES: '2' });
    expect(red.status, red.out).toBe(1);
    expect(section(red.out, STEP)).toContain(`deploy: 2 ux_event_sink_failed in /fasor/production/api since ${iso} (the new api task healthy): the api could not write usage events`);
  });

  // Fix batch e30h, item 3: the hint names the log groups the check read, not the smoke-seed task's.
  it('e30h-UNIT-003: a red usage-events check names the groups it read, not the smoke-seed task\'s log', () => {
    const { status, out } = run(['--dry-run'], { DEPLOY_DRY_RUN_TELEMETRY_SINK_FAILURES: '3' });
    expect(status, out).toBe(1);
    const summary = out.slice(out.indexOf(`deploy: smoke failed at step: ${STEP}`));
    expect(summary).not.toContain('its log: group /fasor/production/smoke');
    expect(summary).toContain('deploy: the logs it read: group /fasor/production/ux-events (session_start) and group /fasor/production/api (ux_event_sink_failed)');
  });
});

/*
 * Story 33.1: the release number follows SemVer 2.0.0 and the deploy refuses one that does not, before
 * any build. The rules (`infra/bin/release.sh`) run over a throwaway repository and the real git, so
 * tags, reachability and file contents are what they are in a clone.
 */
interface Release {
  version?: string | null;
  contract?: number;
  min?: number;
  tag?: string;
}

const BARE_ENV = { PATH: '/usr/bin:/bin', HOME: tmpdir(), GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };

describe('33.1-UNIT the release number (infra/bin/release.sh and infra/bin/deploy)', () => {
  const script = resolve(root, 'infra/bin/release.sh');
  let repo: string;
  let dirs: string[] = [];

  beforeEach(() => {
    repo = mkdtempSync(join(tmpdir(), 'release-test-'));
    dirs = [repo];
    git('init', '-q', '-b', 'main');
  });
  afterEach(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

  function git(...args: string[]): string {
    const result = spawnSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { encoding: 'utf8', env: BARE_ENV });
    if (result.status !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr}`);
    return result.stdout.trim();
  }

  function put(path: string, content: string): void {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), content);
  }

  /** A commit with that version (null: no `version` field) and contract, tagged (annotated) when asked. */
  function commit({ version = null, contract = 62, min = 62, tag }: Release): string {
    const named = version === null ? {} : { version };
    // A nested "version" must never be read as the product's.
    put('package.json', `${JSON.stringify({ name: 'x', ...named, nested: { version: '9.9.9' } }, null, 2)}\n`);
    put('packages/domain/src/contract/version.ts', `export const CONTRACT_VERSION = ${contract};\nexport const MIN_CONTRACT_VERSION = ${min};\nexport const MARK_AWARE_CONTRACT_VERSION = 12;\n`);
    git('add', '-A');
    git('commit', '-q', '--allow-empty', '-m', 'c');
    const sha = git('rev-parse', 'HEAD');
    if (tag !== undefined) git('tag', '-a', tag, '-m', tag, sha);
    return sha;
  }

  function call(name: string, ...args: string[]) {
    const result = spawnSync('bash', ['-c', 'set -euo pipefail; . "$1"; shift; "$@"', 'release', script, name, ...args], { encoding: 'utf8', env: BARE_ENV });
    expect(result.stderr).toBe('');
    return { ok: result.status === 0, out: result.stdout.trim() };
  }
  const check = (sha: string, recorded = 'none') => call('release_check', repo, sha, recorded);

  it.each([
    ['0.17.1', '0.17.2', 'PATCH'],
    ['0.17.1', '0.18.0', 'MINOR'],
    ['0.17.1', '1.0.0', 'MAJOR'],
    ['0.9.9', '0.9.10', 'PATCH'],
    ['1.2.3', '1.2.4', 'PATCH'],
    ['1.2.3', '1.3.0', 'MINOR'],
    ['1.2.3', '2.0.0', 'MAJOR'],
  ])('accepts one step: %s to %s (%s)', (last, next, step) => {
    commit({ tag: `v${last}` });
    expect(check(commit({ version: next }))).toEqual({ ok: true, out: `version ${next}: one ${step} step above the last release ${last}` });
  });

  it.each(['0.17.3', '0.19.0', '0.18.1', '0.17.0', '0.16.9', '1.0.1', '1.1.0', '2.0.0', 'v0.18.0', '0.18.0-rc.1', '0.18.0+1a2b3c4d', '00.18.0', '0.018.0', '0.18', ' 0.18.0', ''])(
    'refuses %j after 0.17.1, naming both versions and the next valid ones',
    (version) => {
      commit({ tag: 'v0.17.1' });
      const { ok, out } = check(commit({ version }));
      expect(ok).toBe(false);
      expect(out).toContain(version === '' ? 'no version' : version);
      expect(out).toContain('last release');
      expect(out).toContain('0.17.1');
      expect(out).toContain('the next version is 0.17.2 (PATCH), 0.18.0 (MINOR) or 1.0.0 (MAJOR)');
    },
  );

  it('refuses a package.json with no version of its own, whatever a nested field says', () => {
    commit({ tag: 'v0.17.1' });
    const { ok, out } = check(commit({ version: null }));
    expect(ok).toBe(false);
    expect(out).toContain('package.json has no version, which is not three SemVer numbers such as 1.2.3; the last release is 0.17.1 and the next version is 0.17.2');
  });

  it.each<[string, Release, Release]>([
    ['CONTRACT_VERSION alone', { contract: 62, min: 62 }, { contract: 63, min: 62 }],
    ['CONTRACT_VERSION and MIN_CONTRACT_VERSION', { contract: 62, min: 62 }, { contract: 63, min: 63 }],
    ['MIN_CONTRACT_VERSION alone', { contract: 62, min: 61 }, { contract: 62, min: 62 }],
    ['MIN_CONTRACT_VERSION lowered', { contract: 62, min: 62 }, { contract: 62, min: 61 }],
  ])('0.y.z: refuses a PATCH that changes %s and asks for a MINOR, which passes', (_label, before, after) => {
    commit({ ...before, tag: 'v0.17.1' });
    const refused = check(commit({ ...after, version: '0.17.2' }));
    expect(refused.ok).toBe(false);
    expect(refused.out).toContain('package.json has 0.17.2, a PATCH step, but CONTRACT_VERSION went from');
    expect(refused.out).toContain('since the last release 0.17.1; that is a MINOR step: 0.18.0');
    expect(check(commit({ ...after, version: '0.18.0' })).ok).toBe(true);
  });

  it('from 1.0.0: a contract raised with MIN unchanged is a MINOR; MIN raised is a MAJOR', () => {
    commit({ contract: 70, min: 70, tag: 'v1.2.0' });
    const patch = check(commit({ version: '1.2.1', contract: 71, min: 70 }));
    expect(patch.ok).toBe(false);
    expect(patch.out).toContain('that is a MINOR step: 1.3.0');
    expect(check(commit({ version: '1.3.0', contract: 71, min: 70 })).ok).toBe(true);
    for (const version of ['1.2.1', '1.3.0']) {
      const { ok, out } = check(commit({ version, contract: 71, min: 71 }));
      expect(ok, version).toBe(false);
      expect(out).toContain(`package.json has ${version}, but`);
      expect(out).toContain('MIN_CONTRACT_VERSION from 70 to 71 since the last release 1.2.0; from 1.0.0 on that is a MAJOR step: 2.0.0');
    }
    expect(check(commit({ version: '2.0.0', contract: 71, min: 71 })).ok).toBe(true);
  });

  it('refuses another commit with the recorded version', () => {
    commit({ tag: 'v0.17.1' });
    const recorded = commit({ version: '0.18.0' });
    const { ok, out } = check(commit({ version: '0.18.0' }), recorded);
    expect(ok).toBe(false);
    expect(out).toContain(`package.json has 0.18.0, but production recorded another commit (${recorded}) with the same version; the last release is 0.18.0 and the next version is 0.18.1 (PATCH)`);
  });

  it('refuses a version whose tag is on another commit, reachable from this one or not', () => {
    commit({ tag: 'v0.17.1' });
    const side = commit({ version: '0.18.0', tag: 'v0.18.0' });
    const reachable = check(commit({ version: '0.18.0' }));
    expect(reachable.ok).toBe(false);
    expect(reachable.out).toContain(`package.json has 0.18.0, but the tag v0.18.0 is on another commit (${side}); the last release is 0.18.0`);
    git('reset', '-q', '--hard', 'v0.17.1');
    const unreachable = check(commit({ version: '0.18.0', contract: 63 }));
    expect(unreachable.ok).toBe(false);
    expect(unreachable.out).toContain(`the tag v0.18.0 is on another commit (${side}); the last release is 0.17.1`);
  });

  it('the last release is the recorded version when it is above the highest tag, with its contract', () => {
    commit({ contract: 62, min: 62, tag: 'v0.17.1' });
    const recorded = commit({ version: '0.18.0', contract: 63, min: 63 });
    expect(check(commit({ version: '0.18.1', contract: 63, min: 63 }), recorded)).toEqual({ ok: true, out: 'version 0.18.1: one PATCH step above the last release 0.18.0' });
    expect(check(commit({ version: '0.18.1', contract: 64, min: 64 }), recorded).out).toContain('MINOR step: 0.19.0');
  });

  it('the last release is the highest tag when production recorded an older version, or a commit with none', () => {
    const before = commit({ version: null, tag: 'v0.17.1' });
    expect(check(commit({ version: '0.18.0' }), before).ok).toBe(true);
    const old = commit({ version: '0.18.0', tag: 'v0.18.0' });
    commit({ version: '0.18.1', tag: 'v0.18.1' });
    expect(check(commit({ version: '0.18.2' }), old)).toEqual({ ok: true, out: 'version 0.18.2: one PATCH step above the last release 0.18.1' });
  });

  it('the highest tag is by number, only among reachable vX.Y.Z tags', () => {
    commit({ tag: 'v0.9.0' });
    commit({ tag: 'v0.10.0' });
    for (const tag of ['v1.0.0-rc.1', 'v2', 'v03.0.0', 'release-9.0.0']) git('tag', tag);
    git('checkout', '-q', '-b', 'side');
    commit({ tag: 'v5.0.0' });
    git('checkout', '-q', 'main');
    expect(check(commit({ version: '0.10.1' })).out).toBe('version 0.10.1: one PATCH step above the last release 0.10.0');
  });

  it('accepts the same commit again: the recorded one, or the one its own tag is on', () => {
    commit({ tag: 'v0.17.1' });
    const released = commit({ version: '0.18.0' });
    expect(check(released, released)).toEqual({ ok: true, out: 'version 0.18.0: this commit is the one recorded in production, deployed again' });
    git('tag', '-a', 'v0.18.0', '-m', 'v0.18.0', released);
    expect(check(released, released).ok).toBe(true);
    // The recorded commit is another one (a rollback), the tag says this commit was released.
    expect(check(released, git('rev-parse', 'v0.17.1^{commit}'))).toEqual({ ok: true, out: 'version 0.18.0: the tag v0.18.0 is on this commit, so the step and the contract are not checked' });
  });

  it('refuses without a baseline: no v* tag says git fetch --tags, an unknown recorded commit says git fetch, an unreadable one says so', () => {
    const sha = commit({ version: '0.18.0' });
    const tagless = check(sha);
    expect(tagless.ok).toBe(false);
    expect(tagless.out).toContain('package.json has 0.18.0, and no v* release tag is reachable from this commit');
    expect(tagless.out).toMatch(/run git fetch --tags$/);
    // A recorded version is no substitute for the tags.
    expect(check(commit({ version: '0.18.1' }), sha).out).toMatch(/run git fetch --tags$/);
    git('tag', 'v0.17.1', sha);
    const next = commit({ version: '0.18.0' });
    const absent = check(next, 'feedfacefeedfacefeedfacefeedfacefeedface');
    expect(absent.ok).toBe(false);
    expect(absent.out).toContain('the commit recorded in production (feedfacefeedfacefeedfacefeedfacefeedface) is not in this clone');
    expect(absent.out).toMatch(/run git fetch$/);
    const unreadable = check(next, '');
    expect(unreadable.ok).toBe(false);
    expect(unreadable.out).toContain('package.json has 0.18.0, and the commit recorded in production could not be read');
  });

  it('refuses when the contract numbers cannot be read', () => {
    commit({ tag: 'v0.17.1' });
    commit({ version: '0.17.2' });
    put('packages/domain/src/contract/version.ts', 'export const CONTRACT_VERSION = BASE + 1;\n');
    git('commit', '-q', '-a', '-m', 'c');
    const { ok, out } = check(git('rev-parse', 'HEAD'));
    expect(ok).toBe(false);
    expect(out).toContain('package.json has 0.17.2 and the last release is 0.17.1, but CONTRACT_VERSION and MIN_CONTRACT_VERSION could not be read');
  });

  it('prints the two commands of the tag, and none when the tag exists or the commit has no version', () => {
    const old = commit({ version: null, tag: 'v0.17.1' });
    const sha = commit({ version: '0.18.0' });
    expect(call('release_tag_commands', repo, sha)).toEqual({ ok: true, out: `git tag -a v0.18.0 -m "v0.18.0" ${sha}\ngit push origin v0.18.0` });
    expect(call('release_tag_commands', repo, old)).toEqual({ ok: true, out: '' });
    expect(call('release_tag_commands', repo, 'feedfacefeedfacefeedfacefeedfacefeedface')).toEqual({ ok: true, out: '' });
    git('tag', 'v0.18.0', old);
    expect(call('release_tag_commands', repo, sha)).toEqual({ ok: true, out: '' });
  });

  /** Runs this checkout's deploy inside the throwaway repository, its `tf` and `aws` replaced by stubs that log their calls. */
  function deployHere(args: string[], env: Record<string, string> = {}) {
    const dir = mkdtempSync(join(tmpdir(), 'release-deploy-'));
    dirs.push(dir);
    const stub = (path: string, body: string) => {
      writeFileSync(path, `#!/usr/bin/env bash\n${body}\n`);
      chmodSync(path, 0o755);
    };
    const log = join(dir, 'calls');
    // infra/ is ignored by the throwaway repository, so its tree stays clean.
    writeFileSync(join(repo, '.git/info/exclude'), 'infra/\n');
    mkdirSync(join(repo, 'infra/bin'), { recursive: true });
    for (const name of ['deploy', 'lib.sh', 'release.sh']) copyFileSync(resolve(root, 'infra/bin', name), join(repo, 'infra/bin', name));
    stub(join(repo, 'infra/bin/tf'), `echo "tf $*" >> "${log}"\necho out`);
    stub(join(repo, 'infra/bin/aws'), `echo "aws $*" >> "${log}"\ncase "$*" in *get-parameter*) [ -n "\${RECORDED:-}" ] || exit 254; echo "$RECORDED" ;; *) exit 254 ;; esac`);
    for (const name of ['docker', 'curl']) stub(join(dir, name), `echo "${name} $*" >> "${log}"\nexit 97`);
    const result = spawnSync('bash', ['-c', 'exec bash "$@" 2>&1', 'deploy', join(repo, 'infra/bin/deploy'), ...args], {
      encoding: 'utf8',
      env: { ...BARE_ENV, PATH: `${dir}:/usr/bin:/bin`, ...env },
    });
    return { status: result.status, out: result.stdout, calls: existsSync(log) ? readFileSync(log, 'utf8') : '' };
  }

  it('a real run refuses before any build, push or migration', () => {
    commit({ tag: 'v0.17.1' });
    commit({ version: '0.19.0' });
    const { status, out, calls } = deployHere([], { RECORDED: 'none' });
    expect(status).toBe(1);
    expect(out).toContain('deploy: package.json has 0.19.0, which is not one step above the last release 0.17.1; the next version is');
    expect(out).not.toContain('a real run would refuse here');
    expect(headers(out).at(-1)).toBe('check the release version');
    expect(calls).toContain('aws ssm get-parameter --name out --query Parameter.Value --output text');
    expect(calls).not.toMatch(/docker|apply|describe-images|run-task|put-parameter/);
  });

  it.each<Record<string, string>>([{}, { RECORDED: 'None' }])('a real run refuses when the recorded commit cannot be read (%j)', (env) => {
    commit({ tag: 'v0.17.1' });
    commit({ version: '0.18.0' });
    const { status, out, calls } = deployHere([], env);
    expect(status).toBe(1);
    expect(out).toContain('deploy: package.json has 0.18.0, and the commit recorded in production could not be read');
    expect(calls).not.toMatch(/docker|apply|describe-images/);
  });

  it('a real run with the next version, or with the recorded commit again, goes on to the build', () => {
    commit({ tag: 'v0.17.1' });
    const sha = commit({ version: '0.18.0' });
    for (const recorded of ['none', sha]) {
      const { out, calls } = deployHere([], { RECORDED: recorded });
      expect(out).toContain('version 0.18.0: ');
      expect(calls).toMatch(/docker buildx build/);
    }
  });

  it.each<[string, Release, Record<string, string>]>([
    ['not one step', { version: '0.19.0' }, {}],
    ['malformed', { version: 'v0.18.0' }, {}],
    ['missing', { version: null }, {}],
    ['a PATCH with a contract change', { version: '0.17.2', contract: 63 }, {}],
    ['a recorded commit not in the clone', { version: '0.18.0' }, { DEPLOY_DRY_RUN_RECORDED_TAG: 'feedfacefeedfacefeedfacefeedfacefeedface' }],
  ])('a dry run prints the reason and "a real run would refuse here", exit 0: %s', (_label, release, env) => {
    commit({ tag: 'v0.17.1' });
    commit(release);
    const { status, out, calls } = deployHere(['--dry-run'], env);
    expect(status, out).toBe(0);
    expect(out).toMatch(/^package\.json has .*: a real run would refuse here$/m);
    expect(out).toMatch(/production smoke passed$/m);
    expect(calls).toBe('');
  });

  it.each([['--resume'], ['--skip-build']])('%s is not checked', (flag) => {
    commit({ tag: 'v0.17.1' });
    commit({ version: '0.99.0' });
    const { status, out } = deployHere(['--dry-run', flag]);
    expect(status, out).toBe(0);
    expect(out).toMatch(new RegExp(`check the release version\nskipped by ${flag}$`, 'm'));
    expect(out).not.toContain('would refuse');
  });

  it('a rollback (--skip-build --tag) is not checked, and its smoke checks the version of that commit', () => {
    const old = commit({ version: null, tag: 'v0.17.1' });
    const mid = commit({ version: '0.18.0', tag: 'v0.18.0' });
    commit({ version: '0.18.1' });
    const rollback = deployHere(['--dry-run', '--skip-build', '--tag', mid]);
    expect(rollback.status, rollback.out).toBe(0);
    expect(rollback.out).toMatch(/^version the suite checks: 0\.18\.0$/m);
    expect(rollback.out).not.toContain('git tag -a');
    const older = deployHere(['--dry-run', '--skip-build', '--tag', old]);
    expect(older.out).toContain(`version the suite checks: none (${old} has no version in this clone)`);
  });

  it('a green run ends with the two git commands and runs neither; a red smoke and --skip-smoke print them too, so an untagged number is never reused', () => {
    commit({ tag: 'v0.17.1' });
    const sha = commit({ version: '0.18.0' });
    const green = deployHere(['--dry-run']);
    expect(green.out.trimEnd().split('\n').slice(-3)).toEqual(['to tag this release:', `git tag -a v0.18.0 -m "v0.18.0" ${sha}`, 'git push origin v0.18.0']);
    expect(git('tag', '--list')).toBe('v0.17.1');
    const commands = `git tag -a v0.18.0 -m "v0.18.0" ${sha}\ngit push origin v0.18.0\n`;
    const red = deployHere(['--dry-run'], { DEPLOY_DRY_RUN_SMOKE_EXIT: '1' });
    expect(red.status, red.out).toBe(1);
    expect(red.out).toContain(`deploy: tag it first, so its number is never reused; a fix takes the next PATCH:\n${commands}`);
    const skipped = deployHere(['--dry-run', '--skip-smoke']);
    expect(skipped.status, skipped.out).toBe(0);
    expect(skipped.out).toContain(`to tag this release (before any rollback or other deploy):\n${commands}`);
    expect(git('tag', '--list')).toBe('v0.17.1');
  });

  it('a red release rolled back: its tag makes the next PATCH the one accepted, and its number refused', () => {
    const before = commit({ tag: 'v0.17.1' });
    const red = commit({ version: '0.18.0' });
    git('tag', 'v0.18.0', red);
    expect(check(commit({ version: '0.18.1' }), before).ok).toBe(true);
    expect(check(commit({ version: '0.18.0' }), before).ok).toBe(false);
  });

  it('bash 3.2, the operator host, cannot parse a case inside $( ): the scripts of the deploy have none', () => {
    for (const name of ['deploy', 'lib.sh', 'release.sh']) {
      expect(readFileSync(resolve(root, 'infra/bin', name), 'utf8').replace(/^\s*#.*$/gm, ''), name).not.toMatch(/\$\(\s*case\b/);
    }
  });

  it('the check runs with git and sed alone: no Node and no jq', () => {
    expect(readFileSync(script, 'utf8').replace(/^\s*#.*$/gm, '')).not.toMatch(/\b(node|jq|python3?|awk|grep|sort)\b/);
  });
});
