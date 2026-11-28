import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { CONTRACT_VERSION, CONTRACT_VERSION_HEADER, generationJobRowSchema, previewResponseSchema, type GenerationJobRow, type Op } from '@app/domain';
import { LAYOUT_LOCK_EPIC25_VERSIONS, LAYOUT_LOCK_VERSIONS, layoutLockEpic25Fixture, layoutLockEpic25Golden, layoutLockFixture, type LayoutLockFixture } from '@app/domain/fixtures/layout-lock';
import { and, eq, inArray, or } from 'drizzle-orm';
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuth } from '../../auth/auth.ts';
import { parseTrustedOrigins } from '../../auth/trusted-origins.ts';
import { now } from '../../clock.ts';
import { loadConfig } from '../../config.ts';
import { createDb } from '../../db/client.ts';
import { asCompanyId } from '../../db/repositories/company-id.ts';
import { entities, ops } from '../../db/schema.ts';
import { seedTestCompanies, TEST_SEED } from '../../db/seed.ts';
import { applyOps } from '../../sync/apply.ts';

/*
 * Story 23.2, the Epic 23 layout lock, PDF half (23.2-INT-LOCK): the synthetic v5, v11 and v12
 * relatórios of `@app/domain/fixtures/layout-lock` are applied onto Empresa A, previewed through the
 * api (its worker, its LibreOffice), and the text of every page of each PDF is pinned in
 * `golden/layout-lock-{version}/pdf-text.json`. Dates are masked (the preview is dated the day it
 * renders). Every later Epic 23 PR keeps these byte-equal; a drift is a defect against the
 * protection, never a golden update. Taken on main a3b0ec0e with `GOLDEN_UPDATE=1`. The DOCX half is
 * `docx-layout-lock.test.ts`.
 *
 * Story 24.2 (24.2-INT-LOCK): v13 joins, its relatório carrying what Epic 24 changes on v14 and a
 * company type of its own (removed with the fixtures, `companyEntityIds`).
 *
 * Story 25.5 (25.5-INT-LOCK): the v14 golden stays byte-equal, and the second v14 relatório, holding the
 * cases Epic 25 changes on v15 (`layoutLockEpic25Fixture`, its own ids beside the first), prints its own
 * golden text in `golden/layout-lock-v14-epic25/pdf-text.json`, taken once on this batch's first commit.
 *
 * Batch e25s (e25s-INT-LOCK): seed v15 froze at the deploy of 8d5e9e2e and v16 opens equal to it, so v15 joins the
 * lock with both relatórios (`golden/layout-lock-v15/` and `golden/layout-lock-v15-epic25/`), taken once on the
 * batch's first commit; every other golden stays byte-equal.
 *
 * Batch e27b, Story 27.8 (27.8-INT-LOCK): seed v16 froze at the deploy of 4ecc3009 and v17 opens equal to it, so v16
 * joins the lock with both relatórios (`golden/layout-lock-v16/` and `golden/layout-lock-v16-epic25/`), taken once on
 * the batch's first commit. Story 27.8 then changes one line of every older golden's text, the group title "TPs e TCs
 * dos Cubículos de MT" (decision 2 of 2026-11-21), and nothing else of them. v17 joins the lock too, taken on the
 * Story 27.8 commit that puts its words in; its PDF text pins "ITEM" and "PARA-RAIOS" (below).
 *
 * Batch e28a, Story 28.2 (28.2-INT-001): seed v17 froze at the deploy of 886af55e and v18 opens equal to it. The v17
 * goldens (`golden/layout-lock-v17/`, `golden/layout-lock-v17-epic25/`) were taken on the Story 27.8 commit; no commit
 * between it and the deploy moved them, and main's product code at e685c1ae is the deployed one, so this lock checks
 * them against the deployed commit as they are. Every golden stays byte-equal through Epic 28.
 *
 * Batch e30b, Story 30.3 (30.3-INT-001): seed v18 froze at the deploy of de79700b and v19 opens equal to it. The v18
 * goldens (`golden/layout-lock-v18/pdf-text.json`, `golden/layout-lock-v18-epic25/pdf-text.json`) were taken once with
 * `GOLDEN_UPDATE=1` on the batch's first commit, against an api running that commit, whose product code is
 * de79700b's byte for byte. No older golden moved, and none moves through Epic 30.
 *
 * Review-fix batch e31f, item 11 (Matheus, 2026-11-26): the winding resistance's empty optional rows "AT, primeiro tap"
 * and "AT, último tap" leave the print, so every v13 to v18 PDF text golden loses those two rows and the pages after
 * them reflow (some end one page shorter); retaken with `GOLDEN_UPDATE=1` against an api running this batch. Nothing
 * else moved.
 */

const apiUrl = process.env.API_URL ?? 'http://api:3000';
const companyA = TEST_SEED.companies[0];
const config = loadConfig();
const { sql, db } = createDb(config.DATABASE_URL);
const auth = createAuth({ db, secret: config.SESSION_SECRET, baseURL: config.AUTH_BASE_URL, trustedOrigins: parseTrustedOrigins(config.TRUSTED_ORIGINS) });
const GOLDEN_DIR = resolve(__dirname, 'golden');

const actor = { companyId: companyA.companyId, actorId: companyA.userId, deviceId: 'tablet-layout-lock' };
/** Each locked relatório with its golden directory: one per locked version, then the Epic 25 one (Story 25.5). */
const locked: { golden: string; fixture: LayoutLockFixture }[] = [
  ...LAYOUT_LOCK_VERSIONS.map((version) => ({ golden: `layout-lock-${version}`, fixture: layoutLockFixture(version, actor) })),
  ...LAYOUT_LOCK_EPIC25_VERSIONS.map((version) => ({ golden: layoutLockEpic25Golden(version), fixture: layoutLockEpic25Fixture(version, actor) })),
];
const fixtures: LayoutLockFixture[] = locked.map((one) => one.fixture);

function call(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${apiUrl}${path}`, {
    ...init,
    redirect: 'manual',
    headers: { origin: apiUrl, [CONTRACT_VERSION_HEADER]: String(CONTRACT_VERSION), ...(init.headers as Record<string, string> | undefined) },
  });
}

let cookie = '';

async function jobRow(id: string): Promise<GenerationJobRow | null> {
  const [record] = await db.select({ row: entities.row }).from(entities).where(and(eq(entities.entity, 'generation_job'), eq(entities.id, id)));
  return record === undefined ? null : generationJobRowSchema.parse(record.row);
}

async function waitForJob(id: string, timeoutMs = 170_000): Promise<GenerationJobRow> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const job = await jobRow(id);
    if (job !== null && (job.status === 'done' || job.status === 'failed')) return job;
    if (Date.now() > deadline) throw new Error(`job ${id} did not finish within ${timeoutMs} ms`);
    await new Promise((done) => setTimeout(done, 1500));
  }
}

// pdfjs falls back to an in-process "fake worker" in Node, loaded from this path (as `pdf-outline.ts`).
GlobalWorkerOptions.workerSrc = createRequire(import.meta.url).resolve('pdfjs-dist/legacy/build/pdf.worker.mjs');

/** The text of every page, items joined by a space, whitespace collapsed, dates masked. */
async function pageTexts(pdf: Buffer): Promise<string[]> {
  const task = getDocument({ data: new Uint8Array(pdf), useSystemFonts: true, verbosity: 0 });
  const doc = await task.promise;
  try {
    const pages: string[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const content = await (await doc.getPage(n)).getTextContent();
      const text = content.items.map((item) => ('str' in item ? item.str : '')).join(' ');
      pages.push(text.replace(/\s+/g, ' ').replace(/\d{2}\/\d{2}\/\d{4}/g, 'DD/MM/AAAA').trim());
    }
    return pages;
  } finally {
    await task.destroy();
  }
}

async function removeFixtures(): Promise<void> {
  const relatorios = fixtures.map((f) => f.relatorioId);
  const projects = fixtures.map((f) => f.projectId);
  const opIds = fixtures.flatMap((f) => f.log.map((op) => op.op_id));
  const companyRows = fixtures.flatMap((f) => f.companyEntityIds);
  await db.transaction(async (tx) => {
    await tx.delete(ops).where(and(eq(ops.company_id, companyA.companyId), or(inArray(ops.op_id, opIds), inArray(ops.relatorio_id, relatorios), inArray(ops.project_id, projects))));
    await tx
      .delete(entities)
      .where(
        and(
          eq(entities.company_id, companyA.companyId),
          or(inArray(entities.relatorio_id, relatorios), inArray(entities.project_id, projects), inArray(entities.id, [...projects, ...companyRows])),
        ),
      );
  });
}

beforeAll(async () => {
  await seedTestCompanies(db, auth);
  await removeFixtures();
  for (const fixture of fixtures) {
    const result = await applyOps(db, asCompanyId(companyA.companyId), fixture.log.map((op): Op => ({ ...op })), { now, origin: 'server' });
    expect(result.rejected, fixture.version).toEqual([]);
  }
  const res = await call('/api/auth/sign-in/email', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: companyA.email, password: TEST_SEED.password }),
  });
  expect(res.status, await res.text()).toBe(200);
  cookie = res.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .join('; ');
}, 60_000);

afterAll(async () => {
  await removeFixtures();
  await sql.end();
});

describe('30.3-INT-001 (28.2-INT-001, 27.8-INT-LOCK, e25s-INT-LOCK, 25.5-INT-LOCK, 24.2-INT-LOCK, 23.2-INT-LOCK) the PDF text of the locked seed versions is byte-equal to its golden', () => {
  it.each(locked.map(({ golden, fixture }) => [golden, fixture] as const))(
    '%s: the preview PDF of the synthetic relatório prints its golden text, page by page',
    async (golden, fixture) => {
      const res = await call(`/api/relatorios/${fixture.relatorioId}/preview`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ last_op_id: null, file_ids_expected: [] }),
      });
      expect(res.status, await res.clone().text()).toBe(202);
      const answer = previewResponseSchema.parse(await res.json());
      const job = await waitForJob(answer.job_id);
      expect(job.status, job.error ?? '').toBe('done');
      const pdf = await call(`/api/relatorios/${fixture.relatorioId}/preview.pdf?v=${job.result_file_id}`, { headers: { cookie } });
      expect(pdf.status).toBe(200);
      const bytes = Buffer.from(await pdf.arrayBuffer());
      // LAYOUT_LOCK_SAVE_DIR keeps each PDF, so two LibreOffice versions can be compared page by page (chore L1, 2026-11-28).
      const saveDir = process.env.LAYOUT_LOCK_SAVE_DIR;
      if (saveDir !== undefined && saveDir !== '') {
        mkdirSync(saveDir, { recursive: true });
        writeFileSync(resolve(saveDir, `${golden}.pdf`), bytes);
      }
      const pages = await pageTexts(bytes);
      const file = resolve(GOLDEN_DIR, golden, 'pdf-text.json');
      const text = `${JSON.stringify(pages, null, 2)}\n`;
      if (process.env.GOLDEN_UPDATE === '1') {
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, text);
      } else if (!existsSync(file)) {
        throw new Error(`${file} is missing; the layout lock is taken once, deliberately, with GOLDEN_UPDATE=1`);
      }
      const pinned = readFileSync(file, 'utf8');
      expect(pages, `${golden} PDF text`).toEqual(JSON.parse(pinned));
      expect(text === pinned, `${golden} PDF text bytes`).toBe(true);
    },
    200_000,
  );
});

describe('27.8-INT-LOCK the v17 PDF text pins the form\'s words; the v16 one keeps its own', () => {
  const pages = (golden: string): string => (JSON.parse(readFileSync(resolve(GOLDEN_DIR, golden, 'pdf-text.json'), 'utf8')) as string[]).join('\n');

  it.each(['layout-lock-v17', 'layout-lock-v17-epic25'])('%s: "ITEM" and "PARA-RAIOS", never "ÍTEM" nor "PARA-RAIO" alone', (golden) => {
    const text = pages(golden);
    expect(text).toMatch(/\bITEM C NC NA OBSERVAÇÕES\b/);
    expect(text).not.toContain('ÍTEM');
    expect(text).not.toMatch(/PARA-RAIO(?!S)/);
  });

  it.each(['layout-lock-v16', 'layout-lock-v16-epic25'])('%s: "ÍTEM" and "PARA-RAIO"', (golden) => {
    const text = pages(golden);
    expect(text).toContain('ÍTEM C NC NA OBSERVAÇÕES');
    expect(text).toMatch(/PARA-RAIO(?!S)/);
  });
});
