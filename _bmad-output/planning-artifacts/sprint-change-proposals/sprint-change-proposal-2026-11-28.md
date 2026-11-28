# Sprint change proposal, 2026-11-28: LibreOffice 26.8 (chore L1)

Asked by Matheus on 2026-11-28 ("vamos colocar na versao mais nova, ai a gente compara se quebra antes de subir"). One chore, no story and no contract or seed change.

## 1. What triggered it

- The spine's dated note (§ Stack): "LibreOffice 26.8 when 26.2 reaches end of life (2026-11-30)". `delivery-slice.md` carries the same date. No ledger row or action item tracked it; the repository clean-up of 2026-11-28 found it.
- Found while checking: the api images pin `LIBREOFFICE_VERSION=26.2.6`, and The Document Foundation's stable mirror no longer serves that version (HTTP 404 on 2026-11-28; it now serves 26.2.7 and 26.8.3). The images still build only where the layer is cached. A clean build, on a new machine or after a cache purge, fails. This alone makes the bump necessary.

## 2. Impact

- Code: two pins and their checksums, in `apps/api/Dockerfile` and `apps/api/Dockerfile.prod`. LibreOffice only converts the job's own DOCX to PDF (`apps/api/src/jobs/generate/libreoffice.ts`, AD-15); nothing else calls it.
- Risk: the PDF's layout can move with the converter (page breaks, table widths, fonts). The printed relatório is protected (Bruno, 2026-11-06): no change to it ships unseen.
- No change to the DOCX, the contract, the seed, the data or the infrastructure.

## 3. Chore L1: the api images move to LibreOffice 26.8.3

**Dev model:** opus · **Effort:** medium

As the operator, I want the api to convert with a LibreOffice version that still receives fixes and that a clean build can download, so that the image keeps building and the PDF stays what Bruno approved.

**Acceptance criteria**

1. Given the two api Dockerfiles, when they are built with no cache, then they install LibreOffice 26.8.3 with the checksums The Document Foundation publishes beside each tarball, on amd64 and arm64, and `GET /api/health` reports `libreoffice: up`.
2. Given the 14 locked relatórios of the layout lock (`layout-lock.integration.test.ts`), when each is previewed on 26.2.6 and on 26.8.3, then the two PDFs are compared: the number of pages, the text of every page (the lock's goldens) and every page as an image.
3. Given a difference in criterion 2, when it is found, then it is shown to Matheus before any deploy, and a golden is retaken only on his word, with the difference named in the test's header comment.
4. Given the print lane (`api-print`) and the e2e specs that issue a revision, when they run on the new image, then they pass.
5. Given `LAYOUT_LOCK_SAVE_DIR`, when the lock test runs with it set, then it also writes each preview PDF there, so the next version bump repeats this comparison.

**Definition of ready:** the version and its two checksums are read from the mirror; the PDFs of the current version are saved before the image is rebuilt.

**Definition of done:** criteria 1 to 5 hold; the wave gate (`lint`, `static`, `test:unit`, `test:api`, `test:e2e:full`, the matrix) is green on the branch; the comparison's result is in the pull request; the spine's dated note and `delivery-slice.md` gain a dated line saying the move is done; the deploy happens only on Matheus's word, after he has seen the comparison.

## 4. Handoff

Minor scope: one batch, one pull request, built by the coordinator. The deploy is its own, with nothing else in it, so a layout complaint after it has one cause.
