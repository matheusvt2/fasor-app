# Sprint change proposal 2026-12-11: selling Conforme to other companies (criteria, texts, signature)

Status: PROPOSAL FOR DISCUSSION. Nothing here is approved and nothing is to be built. Epic 34 does not carry it (Matheus, 2026-12-11). Author: architect pass, batch mode, no questions asked back.

Sources, by path and item (gitignored, absent on other machines):
- `docs/context/epic-34/revisao-bruno-2026-12-07.md`, section "Universalização para outras empresas" (U1 to U11), plus N8 and the part of N1, N2 and N6 that separates the normative floor from the company standard.
- `docs/context/epic-34/levantamento-e-n-m-2026-12-11.md` (N1, N2, N6, N8) and `levantamento-b-docx-2026-12-11.md` (D3, the signature), surveys read against main ced00321.

Rules that bind this document: AD-1 to AD-3 (domain kernel computes, `applyOp` is the only reducer), AD-10 (tenant scoping), AD-15 (frozen snapshot), AD-21 (seeds are versioned code), AD-29 (roles as company data), the AWS ceiling of USD 100 per month, English text, no client names.

## 1. The problem in plain words

Bruno wants Conforme to be sold to other companies that do the same job. Today the product is the Fasor form with Fasor's habits built in. Two different things are mixed in the code:

- What a standard says: a number, from a named norm, an edition and an item. It is the same for everyone. Call it the **normative floor**.
- What one company decides to demand, texts it prefers, who signs, which distributor it works for. Call it the **company standard**. It may only be equal to the floor or stricter.

A second company today would inherit Fasor's internal numbers presented as if they were norm values, Fasor's commercial paragraphs in sections 1 to 6 and 10, Fasor's client-named lists, and a fixed signature title. And every change of a criterion is a deploy for everybody. Bruno's items U1 to U11 are the list of places where this shows.

The aim of this proposal: pick a model that lets a company own its standard and texts as data, keeps every issued relatório printing exactly as it did, and can be proven not to leak between companies.

## 2. What main does today (facts)

Main is ced00321: production v0.18.0, seed v19 (`SEED_VERSION` in `packages/domain/src/seed/definitions.ts:71`), contract 62, latest migration `apps/api/drizzle/0011_ai_answers.sql`.

Criteria
- Criteria are code. `SEEDED_CRITERIA` in `packages/domain/src/seed/criteria.ts` holds `{key, label, operator, value, unit, type, source: {name, edition}, usedBy}`. Several carry the source name "aceitável na ficha" with no edition (U1, U10). The header says "No criterion number may exist outside the seed module" (NFR-14).
- The two NETA tables (100.1, 100.5) are in `seed/criteria-tables.ts`; the Critérios page (`apps/web/src/surfaces/registries/criterios-tab.tsx`) renders them through `seed/criteria-view.ts`. The page is read-only by design (U2).
- Rules are reached through flags of the seed-level `rules` object (`seedRule`), never through a version number; v1 to v19 are frozen by hash pins in `seed/seed.test.ts` (U3).
- A kernel registry shape `registryRowSchemas.criterion` exists (`schemas/entities.ts:208`: name, operator, value, unit, type, source). Its own comment calls it "an op-reachable per-company override shape reserved for a later story, never read". It has no version, no effective date and no link to a seeded criterion.
- Company equipment types (AD-21 amendment, Epics 14 and 24) already prove the pattern: a company row with immutable published versions, a resolver context loaded on both sides before replay, the version recorded on the block, the type carried in the snapshot (AD-15 amendment).

Texts
- Section boilerplate is keyed by `(section, effective_from)` in `seed/sections-v1.ts` (lines ~226 to 233). One slot is already prepared for the NR-10 revision: `NR10_REVISION_DATE = '2027-06-01'` with `blocks: null`, so the current text keeps resolving after that date until a later seed fills it (survey N8).
- The texts are seed code, the same for every company (U4). Section variables are named per job; the company is not a variable.
- Section 10 and the signature: `print/section-10.ts` `signatureOf` takes the user's profile and falls back to `defaultTitleForCouncil` ("Eng. Eletricista" for CREA). No validation of name or number (survey D3; U7).

Company data
- `empresa` is a registry row with name, CNPJ, address, form title, form code, form revision and logo (`schemas/entities.ts:151`). The screen does not read the form code everywhere (U6).
- Lists with client-named items live in seed code (U5). No distributor entity exists (U8).
- No ABNT standard for medium voltage installations or for the equipment families is cited anywhere (U9, from Bruno's review, to be checked by the Epic 34 norm pass).

Isolation
- Server: AD-10, `company_id` on every table, repositories take it as a required typed argument. Tests exist: `apps/api/src/sync/sync.integration.test.ts` rejects an op of another company (`op_tenant_mismatch`), checks seq per company with two companies interleaved, and checks a company-scope registry op. `apps/api/src/db/e2e-leak-check.ts` guards test data.
- Device: the IndexedDB is named per user, `releng-${userId}` (`apps/web/src/db/schema.ts:328`), not per company. Bruno's U11 says "per company"; the fact is per user, and a user belongs to one company. This is enough if a user can never switch company on one login; to confirm.
- There is no end-to-end test that creates a second company and walks every read surface (clients, relatórios, instruments, NC phrases, files, audits, AI answers, usage). That gap is U11.

Competitors: `docs/concorrentes/README.md` lists tools that overlap only in part and none that is multi-company; nothing there informs this model. Not used.

## 3. Target model

### 3.1 Two layers, one verdict

- **Floor.** A criterion of the floor is `{key, operator, value, unit, type, source: {norm, edition, item}}`, all three source parts required (U10), ABNT first, NETA or IEEE only where ABNT is silent and then marked as such in the document (U9). It stays kernel data in `packages/domain`, frozen per seed version. Nobody edits it from a screen. A kernel test rejects a floor criterion with no norm, edition or item (today edition is nullable).
- **Company standard.** A company row `criterion_override`: `{criterion_key, operator, value, unit, label, version, effective_from, retired_at}`. Its published versions are immutable, like company equipment types. The kernel refuses, at publish time and at replay, an override that is looser than the floor for the same key (a `tightens(floor, override)` function per operator and type: higher minimum, lower maximum, narrower band). Where the floor has no absolute value (contact resistance: only "compare with the maker, investigate above 50 percent deviation", N1) the company standard may add an absolute number; it is then printed as "internal criterion of <company>", never as a norm.
- **One verdict.** `effectiveCriteria(seedVersion, companyStandardAsOf)` in the kernel returns, per key, the floor, the company line if any, and the stricter of the two as the one judged. The document prints both lines when they differ. `apps/*` never compares numbers (AD-3, AD-13).

### 3.2 Version and effective date

- A company standard is a set of versions. Each version has `effective_from` (a date, no time, local calendar day, like AD-17). The one in force on a given day is the newest version with `effective_from <= day`.
- Which day counts: the service date of the relatório, with the issue date as the fallback. Epic 34 or the open question below must settle this; the NR-10 slot has the same question (survey N8: the print's date source was not traced).

### 3.3 What a relatório freezes at issue

At issue (AD-15 snapshot) the relatório freezes: `seed_version` (already), and a new `company_standard_ref` holding the ids and version numbers of every company criterion version, text template version and signer profile used, plus the resolved lines themselves. The snapshot then carries the resolved criteria, so the renderer needs no company lookup (same argument as the AD-15 amendment for company types). A relatório still open on the sheet reads the version in force on its day and refreshes only until issue; after issue it never changes. Re-generating a revision of an issued relatório reads the frozen reference, not "today's" standard.

### 3.4 Coexisting with frozen seeds and old relatórios

- Seeds v1 to v19 stay frozen; their hash pins stay. The floor of an old seed is what it printed, including "aceitável na ficha"; no relatório migrates.
- A new seed (v21 or later, after Epic 34's v20) carries the corrected floor with norm, edition and item. A relatório born on it with no company standard prints the floor only. A company with no override behaves as today plus corrected source words.
- A flag `company_standard` in the seed `rules` object (never a version number) turns the overlay on, so v1 to v20 ignore every company row. Old relatórios cannot start printing a company line they never had.
- Fasor's current internal numbers (250 micro-ohm, 400 megohm, 50 percent between cable phases, 15 percent between HH fuses, IP below 2) become Fasor's own company standard rows, imported once by a migration into the Fasor company, effective from the date of seed v21. They stop being floor.

### 3.5 Where texts, signature and distributor live

- **Texts** (U4): section templates per company, keyed `(company, section, effective_from)`, resolved like boilerplate today, with a neutral factory default shipped in the seed (floor texts, no commercial claims). Same immutable version rule. The NR-10 swap is a floor text change by date (section 6 below), not a company row.
- **Signature** (U7): the signer profile gets a required title, council (CREA, CFT, CAU, other) and number to issue; the kernel refuses `relatorio.issue` without them. The default "Eng. Eletricista" is removed from the printed path. The role stays AD-29's `responsavel_tecnico`.
- **Distributor** (U8): a company registry kind `distributor` `{name, grounding_limit_ohm?, notes}`; a site (local) may point to one; the grounding criterion (N6) reads "project value, else distributor value, else the floor". It is data with a unit and a source line ("requirement of <distributor>"), never invented by us.
- **Lists and labels** (U5, U6): the client-named items leave the seed and become company registry words (the registry `local`, `atividade` kinds already exist with `wordMetadata`); the seed ships neutral lists. Screen labels read form code and title from `empresa`. These two are small and independent of the criteria model.

## 4. Options

### Option A: keep seeds as code, add a per-company overlay (recommended core)

The floor and the texts defaults stay frozen code (AD-21 unchanged). The company rows only tighten or replace, as described in section 3. The kernel resolver gets one more input, like the company equipment type resolver.
- For: smallest change to the contract of AD-21; old relatórios safe by construction; floor reviewed in a pull request with a norm citation; reuses the proven pattern and the unused `criterion` registry kind; no new infrastructure.
- Against: a new floor value still needs a deploy (acceptable: the floor changes with norm editions, a few times a year, and it is the product's accountability); the resolver adds a replay input, so the byte-equal test of AD-3 needs the company standard in its fixtures.

### Option B: move all criteria to data (a database table)

Floor and standard both rows; a seed version only points to a table version.
- For: a norm edition could ship without a deploy; one mechanism.
- Against: the floor then is editable data, so "fixed and equal for all" stops being a guarantee; AD-21 and NFR-14 reverse; every hash pin test and the 19 frozen versions need a conversion; a migration risk to issued relatórios; review of a norm value no longer happens in a pull request. The cost is the highest and the risk lands on the thing Bruno most wants to protect.

### Option C: hybrid

Floor in code (as A); the company standard and texts are data (as A); plus a floor "edition table" in code where each criterion lists several editions with an `effective_from`, so the kernel picks the floor edition by date (this is what makes N8 and a future new NBR 5410 a data row in code, not a new seed).
- For: answers U10's review alert (a date for each edition); the NR-10 swap becomes the first user of the mechanism.
- Against: it widens the seed schema; the edition table must work with frozen seeds (a flag again).

### Recommendation

A first, with the edition-by-date idea of C added only for text and norm-citation slots (the NR-10 slot already exists) and criterion editions later if a real second edition appears. Reject B. Reasons: it keeps "floor equal for all" true by construction, leaves every old relatório untouched, reuses a pattern the team already built twice (company equipment types, roles), and costs no cloud money.

## 5. Impact on the architecture decisions (proposed, the spine is not edited)

- **AD-21 amendment.** Add "company standard overlay": a seed flag turns it on; the floor stays code; a floor criterion needs norm, edition and item; the company row shape (immutable versions, `effective_from`, retire); the tightening rule in the kernel. The sentence "criteria are never copied into a row" stays true (the override is a separate row, not a copy of the floor).
- **New AD (AD-31, proposed): company standard and its freeze.** Binds the resolver, the snapshot reference, the issue gate (signer fields), the date that selects the version.
- **AD-15 amendment.** The snapshot carries the resolved criteria, text versions and signer; the renderer reads nothing else.
- **AD-10 addition.** The new tables (`company_criterion`, `company_text`, `distributor`) carry `company_id` and go through the same typed repositories; a named two-company test (section 8) becomes a release gate.
- **AD-3.** The byte-equal replay test gets company-standard fixtures; `applyOp` stays the one reducer for the new op families.
- **AD-29.** Two new permissions in the closed catalog: `standard.edit` (company criteria and texts) and `distributor.edit`, so a new op family is not open by omission (its own rule). Granted to Admin and Responsável técnico by default; to be decided.
- AD-1, AD-2, AD-13, AD-27 unchanged.

## 6. NR-10 swap plan (N8, with the date)

State: the slot is ready (`NR10_REVISION_DATE = '2027-06-01'` in `seed/sections-v1.ts`; `sectionText` and `print/layout.ts` skip an entry whose `blocks` is null). Bruno states a new NR-10 in force from June 2027; the repo cannot confirm the legal instrument or the new item numbering (survey N8). The text of the review is data to be checked against the official publication before writing.

Plan:
1. By 2027-03-01: Matheus or Bruno supplies the official text and numbering of the item cited in section 5 and checks every place that cites NR-10 (section 10 and the checklists), by search of the seed and the print.
2. By 2027-04-15: a seed version (the first one after the U-work, or a small seed on its own if the U-work is later) fills `blocks` of the 2027-06-01 entry. Floor change by date, not a company row. Tests: a relatório with service date before the date prints the old text; on or after prints the new; v1 to v19 unchanged.
3. Settle first which date selects the text (service date or issue date; section 3.2). A relatório served in May and issued in June is the edge case.
4. Deploy by 2027-05-15, two weeks of margin, one real eval of the new text.
5. If the U-work is not built by then, N8 goes alone as a one-story fix; it does not wait for the multi-company epics.

Related: N1, N2, N6 inside Epic 34 only relabel (for example "padrão Fasor" as the source word and the 50 percent rule); this proposal turns the relabelled numbers into Fasor's company standard rows.

## 7. Impact on sync contract, migrations, print, Playwright

Sync contract (current 62)
- New op families: `company_criterion`, `company_text`, `distributor`, `relatorio/standard_ref`. Each needs a permission mapping (AD-29) and a path rule in `ops/path.ts`. Adding families raises the contract; the minimum contract is raised only if an old client could mis-apply them (it would refuse unknown paths; to check). SemVer: 0.y.z MINOR.
- The company stream carries the new rows to every device of the company only.

Migrations
- One Drizzle migration for the new tables (all with `company_id`, indexed with it first). One data migration: create Fasor's company standard from the current internal numbers, at the cutover date, so Fasor's printed output is unchanged.
- No change to Dexie version unless the device caches rows outside the entity store; the entity store is generic, so probably none.

Print
- Section 9 shows the floor line and, when different, the company line "criterion of <company>" with norm, edition and item for the floor. The "Critérios usados" list and the DOCX follow the same resolved list (the DOCX and PDF share one renderer, AD-15).
- Relatório layout is protected (Bruno's note of 2026-11-06): only these lines change; photo grouping and page layout do not. Old relatórios regenerate byte-equal (a golden test per frozen seed, as the golden documents under `packages/domain/fixtures/` do today).
- Sections 1 to 6 and 10 come from the company text templates; the factory default must be reviewed by Bruno before another company sees it.

Playwright
- A new spec per surface: edit a company criterion and see it judged; a looser value is refused with the floor named; a retired version stays on the relatório that used it; issue is blocked without signer title and number. Tablet and desktop projects; the durability matrix only if the op fold or the commit path changes (it does, for the new op families).

## 8. Tenant-isolation test plan (U11)

Goal: prove that company B never sees or changes anything of company A, on the server and on the device, as a release gate before selling.

1. A fixture helper that seeds two companies, each with a user per seeded role, and a full data set (clients, projects, relatórios with photos and audio, instruments, NC phrases, templates, company equipment types, company standard rows, suggestions, AI answers, usage events, audit rows, files in storage).
2. Api, by walking the route table (not by hand-listing): for every GET and mutating route, call it as B with A's ids and with a filter that would match A's rows; expect 404 or 403 with no row of A in the body and no row of B changed. A test fails if a new route is not in the walked table (the way a new api test file must join a lane today).
3. Sync: pull as B returns zero ops and rows of A; push as B with an op carrying A's ids is rejected (`op_tenant_mismatch` exists); the same op id in two companies stays separate; seq per company stays monotonic (cases exist; extend to the new families).
4. Files: a presigned URL or a file id of A is refused for B; the storage key includes the company; a photo variant of A is not reachable by guessing.
5. Generation: B asks to generate a relatório id of A; the snapshot of A never contains a row of B (the registry rows referenced, the Empresa, the signer).
6. Jobs and queue: the pg-boss jobs carry the company; a job of A cannot write into B (negative test on the job handler).
7. Device: log in as a user of A, then sign out and in as a user of B on the same browser; no store of A is read (database name is per user, `releng-${userId}`; confirm the sign-out clears the in-memory caches and the service worker caches that are not keyed by user).
8. Database level: a test with a second connection role that has row level security on a table, as an experiment only (AD-10 defers RLS). Whether to adopt RLS is an open question.
9. Run in the api suite lane `api-serial` (shared resource) and a Playwright smoke with two companies at the end of the wave. No new cloud resource.

The test is written first (red), in the first story of the first epic, so every later story is held to it.

## 9. Rough split into epics and waves (sizes: S under 3 days of work, M about a week, L about two weeks)

Not scheduled; sizes are for discussion. Assumes Epic 34 ships first with seed v20.

- **Epic U-A, isolation and signer (2 waves).** Wave 1: the two-company test harness and the route walk (L), the missing fixes it finds (M, unknown size). Wave 2: signer title, council and number required to issue and removal of the default title (S); screen labels read the Empresa (S); neutral client-free lists as company words (M).
- **Epic U-B, the floor with citations (1 to 2 waves).** Norm, edition and item required on every floor criterion, ABNT first, with the norm pass from Epic 34 as input (L, mostly content: needs Bruno); seed v21 with the new floor; golden tests for v1 to v20 unchanged.
- **Epic U-C, the company standard (3 waves).** Wave 1: kernel shape, `tightens`, `effectiveCriteria`, op families, permissions, migration (L). Wave 2: the Critérios page becomes editable for the company layer, with version, effective date and retire (L). Wave 3: snapshot reference and freeze at issue, print and DOCX lines, the Fasor import migration (L).
- **Epic U-D, texts and distributors (2 waves).** Company text templates with the neutral default (M), distributor registry and the grounding criterion (M).
- **NR-10 swap (N8):** one story, M of effort at most, deadline in section 6, independent of the rest.

Total order of magnitude: five to seven waves, about ten to twelve weeks of one lane. The model cost is in code, not in infrastructure; AWS spend is unchanged (a few more rows).

## 10. Risks

- A looser company value slipping in through a path that bypasses the kernel check: the check runs in publish and in replay on both sides, and a test publishes every operator and type.
- Fasor's printed output changing at cutover: the golden documents and a byte-equal test on the Fasor import guard it.
- The company text default being treated as legal text: it is a starting point and must say so in the screen, with Bruno's review before sale.
- Scope: U-B is mostly content work with norm reading that no model should do alone; it needs a named human reviewer.

## 11. Open questions

For Matheus
1. Is the target one company at a time on a login (as today), or a person who works for two companies (a switcher)? It changes the device store key and the isolation test.
2. Which date selects the standard and the NR-10 text: service date or issue date?
3. Do you accept the recommendation (A, with edition-by-date only for texts and citations first)? Or do you want B for a future "norm edition without a deploy"?
4. Who may edit a company standard: Admin only, or also the Responsável técnico? Two-person approval for a change?
5. Do you want an RLS experiment (section 8, item 8) or is the typed repository enough?
6. Commercial: does the first outside company exist, so the order of the epics follows its needs? Price and onboarding are out of scope here.

For Bruno
1. For each of 250 micro-ohm, 400 megohm, 50 percent between phases, 15 percent between HH fuses and IP below 2: keep as Fasor's own standard, replace by a norm value, or drop? (U1, N1, N2)
2. Is "equal or stricter" always right? Is there a case where a client contract asks for a looser value than the floor (we would refuse and print the floor)?
3. Which section 1 to 6 and 10 sentences are Fasor's own wording and which are plain technical text that any company would print? A neutral default needs this split (U4).
4. Which professional councils and titles must the signer accept (CREA, CFT, CAU)? Is the number always required? (U7)
5. Which distributors matter first, and does he have their grounding and test requirements in writing? (U8)
6. Who reads and signs off the ABNT citations for the floor, and which ABNT parts does he hold? (U9, U10)
7. The new NR-10: the official text and numbering, and the exact day it applies to a relatório. (N8)
