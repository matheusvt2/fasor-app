# Sprint change proposal: Bruno's review of production, Epic 34 (2026-12-11)

Prepared in the correct-course workflow on 2026-12-11, in batch mode, with John (`bmad-agent-pm`). Bruno reviewed production on 2026-12-07 (v0.18.0, seed v19) and Matheus decided the scope on 2026-12-11. This proposal records his decisions and turns them into Epic 34. Where a point is still undecided it is an open item (section 6), never a guess. Status: ~~**the decisions are Matheus's; the story list and the waves wait for his approval of this pull request (M-1)**.~~ **2026-12-11: Matheus approved the story list and the waves (M-1, "ok" in the planning session).** The stories are in `epics.md` § Epic 34. Nothing is built before this PR is merged. *(2026-12-15: amended by § 7, Matheus's decision on Bruno's audio of 2026-12-11: on seed v20 a criterion recommends and never judges.)*

**Sources (gitignored, pt-BR, absent on other machines).** This document cites them by item and in its own words. It names no client, site, person, CNPJ, serial or city; the relatório Bruno made is "the test relatório of 2026-12-07".

- `docs/context/epic-34/revisao-bruno-2026-12-07.md`: the review (B1 to B7, U1 to U11, N1 to N11, E1 to E15, the registry data, the document bullets and the usability bullets).
- `docs/context/epic-34/levantamento-b-docx-2026-12-11.md`: a read-only survey of B1 to B7, the nine document bullets (written D1 to D9 below, in the order of the review's section "Documento gerado"), E13 and E15 against main.
- `docs/context/epic-34/levantamento-e-n-m-2026-12-11.md`: a read-only survey of E1 to E12, E14, N1 to N11 and the six usability bullets (written M1 to M6, in the order of "Melhorias de usabilidade"), and the registry data.
- `docs/context/epic-34/mensagem-bruno-b7.md`: the message for Bruno with the recipe of MT-1.

## 1. Issue summary

**Trigger.** Bruno made a relatório from scratch in production, filled it, issued Revision 1 and read the DOCX. His verdict: the calculation engine is right (temperature and winding corrections, the ratio of a Dyn1, the 75 °C winding, the pole deviation, NETA tables 100.1 and 100.5 matched the norm). What stops the launch is the **validation of the issue** (the app issues without the legal data) and **some fixed criteria and texts that differ from the norms**.

1. **Issue without legal data** (B1). A revision went out with a CREA of "A informar", no contractor CNPJ, a non-numeric ART and 11 of 15 fichas empty. The app only asks for a confirmation.
2. **Values that cannot be right** (B2, B3, B4, E1). A date with the year 0007; "1.090" GΩ read as 1.090 GΩ (it is 1,09 TΩ); a judged reading with no test voltage; 13300 kV on a plate.
3. **Texts that contradict the result** (B5, B6 and the document bullets). Section 10 says the tests were done beside 11 empty fichas; the grounding text cites a norm that does not set the value; sections 2 and 6 are fixed and do not follow the relatório.
4. **Criteria and lists that differ from the norms** (N1 to N11, E8 to E12, E15). A fixed 250 µΩ and 400 MΩ shown as if from a norm, accuracy classes that do not exist, an insulation type that differs by equipment, a TC with the transformer's plate.
5. **Faults in the flow** (E2 to E7, E14, B7, the usability bullets). Clients written before the relatório exists, templates with no blocks, fragments of NC phrases saved as phrases, a draft offer on every screen that covers buttons.
6. **Data in the registries** that goes to the cover and the lists (duplicated clients, instrument spellings, the profile's name and CREA).

**Category.** A defect that issues a document without its legal data (B1), new requirements and corrections from the domain expert, and data to clean by hand.

**Evidence.** Two read-only surveys checked every item against main `ced00321` with file paths. The facts each story depends on were read again on main while the stories were written (the pre-issue kinds, the registration schema, `pickableTemplates`, `learnedOptionCandidates`, the contract at 62 and the seed at v19).

**State of the product.** Production runs v0.18.0 (`6968b8da`): seed v19, sync contract 62. Main is `ced00321`, documents only after the deploy.

### What Bruno confirmed correct

The engine's calculations, the NETA 100.1 and 100.5 tables, the temperature correction, the ratio of a Dyn1, the 75 °C winding, the 10P and 5P tolerances, the NBR 5410 table 60 for the low-voltage board, the polarization index, the pole deviation, the refusal of a negative or text reading, the parecer that cannot be softer than a reproved ficha and the phone layout. Nothing changes there.

### The items against main

"Story" names the story that closes the item. "Manual" is a task of Matheus or Bruno (section 5). "U proposal" is the separate proposal on universalization being written in parallel. "Already done" names the story that did it.

#### Blockers

| Item | What it asks | On main `ced00321` | Goes to |
| --- | --- | --- | --- |
| B1 | Block the issue without CREA, CNPJ, a numeric ART and empty fichas | Confirmed. One confirmation asks, the server never checks it; only four kinds block | Story 34.2 |
| B2 | Dates: end not before start; year 2020 to the current year plus 1 | Confirmed. The dialog refuses an end before the start; Etapa 1 refuses nothing | Story 34.3 |
| B3 | A thousands dot in a reading: confirm and show the value in words | Confirmed, by design of the parse; the echo repeats the typed dots | Story 34.4 |
| B4 | The test voltage required when there is a reading | Confirmed, by design (the row voltage is never missing). Needs seed v20 | Story 34.15 |
| B5 | Section 10 conditioned on what was done; no internal state in print | Confirmed. Fixed bullets since seed v1 and a composed "N ainda não concluídas" | Story 34.16 (and 34.2 for the empty fichas) |
| B6 | Grounding text without NBR 5419 | Partly. Seeds v15 to v19 do not print it; the test relatório printed a template's own old text. The v18 paragraph cites NBR 15751, which Bruno's N6 says sets no value | Story 34.16; the template text is MT-3 |
| B7 | The orphan draft offer: say whose, go there, not on every screen; recover the 3 deadlines | Confirmed, and the "Recuperar" button does nothing off the owning relatório | Story 34.5; the 3 deadlines are MT-1 |

#### Universalization

| Item | What it asks | Goes to |
| --- | --- | --- |
| U1 | Criteria "Padrão Fasor" as an internal criterion per company | U proposal. Epic 34 labels the Fasor values "padrão Fasor" in v20 (Story 34.12) |
| U2 | Criteria as versioned data per company | U proposal |
| U3 | Criterion rules out of the code | U proposal |
| U4 | Section texts per company with a neutral default | U proposal. Story 34.16 corrects the Fasor texts only |
| U5 | Lists with client names per company | U proposal |
| U6 | Labels with "FO.SERV-03" from the company's form code | U proposal. Epic 34 adds none |
| U7 | Signature title, council and number required | U proposal. Story 34.2 requires a CREA number with a digit |
| U8 | The concessionária registry | U proposal. Story 34.12 adds one optional plate field for the utility's value |
| U9 | ABNT first in citations | U proposal. Story 34.16 only removes the wrong citations |
| U10 | Norm, edition and item on every criterion | U proposal. Story 34.12 sets editions where it touches a source |
| U11 | The test of two companies' isolation | U proposal |

#### Parameters and criteria against the norms

| Item | What it asks | On main | Goes to |
| --- | --- | --- | --- |
| N1 | 250 µΩ labelled "Padrão Fasor"; the 50 % rule shown | Confirmed. The status word is never read; the rule shows only as a finding | Story 34.12 (U1 left); stands as a label of the recommendation *(2026-12-15: § 7)* |
| N2 | Cables by Table 100.1 or 400 MΩ declared internal | Confirmed; reverses his answer P01 of 2026-11-08 | ~~Story 34.12~~ 400 MΩ labelled "padrão Fasor" in Story 34.12; Table 100.1 on the cables waits for the U proposal *(2026-12-15: § 7)* |
| N3 | TP ratio by the plate class | Partly. The class path exists since v12 (Story 22.9); the fixed ± 0,5 % is the fallback and the page's sentence | Already done (Story 22.9); the page sentence in Story 34.12 |
| N4 | TC classes: drop 0,3S and 0,6S, add 0,2, 0,5, 0,2S, 0,5S, free factor, old notation | Confirmed; reverses his answer P11 | Story 34.13 |
| N5 | Winding: history 1 %, cite IEEE C57.152, deviation over the mean | Confirmed; reverses his answer P14 | ~~Story 34.12~~ the IEEE C57.152 citation in Story 34.12; 1 % and the mean wait for the U proposal *(2026-12-15: § 7)* |
| N6 | Ground grid: no NBR 15751 as source, accept the utility's value, clamp method alone is not enough | Confirmed; reverses P08 in part | Story 34.12 (U8 left): the source and the clamp notice; ~~the utility's value~~ waits for the U proposal *(2026-12-15: § 7)* |
| N7 | Voltage classes: fix and order | The order is a code defect (text order); the contents are data | Story 34.10 (order); contents are MT-2 |
| N8 | The NR-10 text swap before 2027-06 | Slot ready, nothing broken | U proposal (decision 1 of 2026-12-11) |
| N9 | Thermography label "normal" for 0 to 1 °C | Partly. The label exists only in the seed data and is never drawn | ~~Story 34.12; where Bruno saw it is open~~ the U proposal *(2026-12-15: § 7)* |
| N10 | Emergency lighting "2 h": confirm or 1 h | Confirmed; it was in his 2026-10-08 list | Story 34.13 |
| N11 | One insulation type list; section 6 by type | Confirmed; it is his own answer 3 of 2026-11-22 | Stories 34.13 (list) and 34.16 (section 6) |

#### Errors found in the tests

| Item | What it asks | On main | Goes to |
| --- | --- | --- | --- |
| E1 | A plausible range per plate field | Confirmed | Story 34.6 |
| E2 | Write client and obra only when the relatório is confirmed | Confirmed in effect: written on "Criar", not on typing | Story 34.7 |
| E3 | No template without blocks | Confirmed | Story 34.7 |
| E4 | NC phrases only when the NC is confirmed | Confirmed, cause known (ledger row of Story 14.12) | Story 34.8 |
| E5 | NC phrase under the wrong item | Data, not code | Manual (MT-2) |
| E6 | "Certificado" when the instrument is not RBC | Confirmed (screen and print) | Story 34.10 |
| E7 | TAP combobox placeholder | Confirmed | Story 34.9 |
| E8 | A TC plate of its own; secondary × massa at 1 kV | Confirmed | Story 34.14 |
| E9 | "Vazamento" in the TC and TP checklist | Confirmed, kept on purpose until now | Story 34.13 |
| E10 | No "Meio de extinção" on the seccionadora, except under load | Confirmed | Story 34.15 |
| E11 | Contact table headers Polo/Valor; oil sampling only with the medium oil | Headers confirmed; the sampling is not reproduced by the code | Story 34.15 (reproduction first) |
| E12 | One unit on the cables | Confirmed | Story 34.15 |
| E13 | Suggested conclusion: require the checklist, cite the corrected value | Confirmed | Story 34.18 |
| E14 | The page of criteria says "vale sempre" for the Quadro; the NBR 5410 table | Confirmed | Story 34.9 |
| E15 | Cite NBR 5356 and IEEE C57.12.00 for the ratio | Confirmed | Story 34.12 |

#### Registry data

| Row | Goes to |
| --- | --- |
| Clients: duplicate by CNPJ, two obras entered as clients, one without CNPJ, one test client | Manual (MT-2); the cause is Story 34.7 |
| Instruments: manufacturer spellings, empty laboratory, a test voltage and the RBC flag | Manual (MT-2); the label word is Story 34.10 |
| Voltage classes: 10 and 16 kV, no 24 kV, no order | Manual (MT-2); the order is Story 34.10 |
| NC phrases: about 25 fragments | Manual (MT-2), after Story 34.8 is deployed |
| The profile's name and CREA | Manual (MT-2); the block is Story 34.2 |
| Relatórios with no fichas, one with a transformer at 13300 kV | Manual (MT-3); the causes are Stories 34.7 and 34.6 |

#### The document

| Item | What it asks | On main | Goes to |
| --- | --- | --- | --- |
| D1 | Sections 7 and 9 print "(sem conteúdo nesta revisão)" | Confirmed (his section numbers are the photo record and the points) | Story 34.16 |
| D2 | Empty fichas print whole with "-" | Confirmed | Story 34.2 (an empty ficha cannot be issued) |
| D3 | The signature with "A informar" | Data, not stopped by the code | Story 34.2; the profile is MT-2 |
| D4 | Section 11 empty with 3 instruments ticked | Not reproduced by the code | Open item O-4 (investigation) |
| D5 | Section 6 fixed (relay, "a seco") and without the new tests | Confirmed | Story 34.16 |
| D6 | Section 2 lacks the new definitions | Confirmed | Story 34.16 |
| D7 | No result per row on the insulation test | Confirmed | ~~Story 34.17~~ Story 34.19 prints the recommendation; no verdict from a value *(2026-12-15: § 7)* |
| D8 | The HH fuse criterion has no source | Partly. The seed has a source; the print never shows any criterion source | Story 34.12 |
| D9 | A reading out of its criterion gives no suggestion | By decision of fix batch e24h; his description is right | Story 34.18 (a pre-issue row, no automatic point; on v20 "Leituras a revisar") *(2026-12-15: § 7)* |

#### Usability

| Item | What it asks | On main | Goes to |
| --- | --- | --- | --- |
| M1 | The draft toast covers buttons | Confirmed | Story 34.5 |
| M2 | The obra list covers "Cancelar"; a stray tap cancels | Confirmed by reading | Story 34.9 |
| M3 | Thermal classes A (105), E (120), 220 | Confirmed; he asks for more than his base had | Story 34.13 |
| M4 | The Quadro's test voltage prefilled | Confirmed | Story 34.15 |
| M5 | "> fundo de escala" for a reading past the range | Half there (Story 22.10 stores "OL"); no nudge for a number | Story 34.4 |
| M6 | An alert for a device that has not synced for X days | Confirmed; the data is there, the rule is not | Story 34.10 |

## 2. Impact analysis

### Epic impact

- **Epic 27** decision 3 ("validation refuses the impossible and remarks the improbable without blocking") is reversed for four things: the CREA number, the contractor's CNPJ, the ART number and an empty ficha (Story 34.2). The rest of Story 27.2 stands.
- **Bruno's earlier answers** (P01, P08, P11, P14, his answer 3 of 2026-11-22, his base and the list of 2026-10-08) are reversed on the points of decision 3 below, for seed v20 only.
- **Epic 34** is new: 18 stories in four waves (0 to 3). *(2026-12-15: 18 stories, with 34.17 cancelled and 34.19 new; § 7.)*
- **Not planned:** automatic points (fix batch e24h's decision stands).

### Artifact conflicts

| Artifact | Conflict | Resolution |
| --- | --- | --- |
| Epic 27 decision 3 and Story 27.2 (`epics-archive.md`), and the `source-deltas.md` row of 2026-11-21 | "The improbable never blocks": an ART that is not numeric only remarks | Dated notes beside each and a new row in `source-deltas.md` (section 4.2). Not struck through yet: the change is planned (Story 34.2) |
| Story 7.5's "exactly one row may be blocking" (already amended by Stories 25.7, 28.4 and 31.6) | Four more blocking kinds | Story 34.2 |
| Story 4.1's "Criar “texto”" and F-28's two dialogs | The client and the obra are written before the relatório | Story 34.7 |
| Story 3.3's "Novo template" is an empty composition | An empty template can start a relatório | Story 34.7 |
| `deferred-work.md` § Story 14.12 ("A partial text may be learned") | Open since 2026-10 | Story 34.8 closes it |
| `deferred-work.md` § Story 23.13 (TC/TP secondaries) | Open, owner Bruno | Story 34.14 closes the TC half |
| Rev08 answers P01, P08, P11, P14; the answer 3 of 2026-11-22; the base's thermal classes; the 2026-10-08 list (the emergency lighting) | Bruno's December review differs | Seed v20 (decision 3) |
| Story 22.2 (the criterion's source is not printed) | D8 asks a source | ~~Story 34.12~~ Story 34.19 prints a source only where the criterion text prints; nothing new is added to the document's layout *(2026-12-15: § 7)* |
| Stories 17.5, 22.4 and 24.3 (`epics-archive.md`): a reading out of its criterion sets the floor of the conclusion and the parecer count | Decision 7 (2026-12-15): on v20 a value recommends and never judges | A dated note beside each; Story 34.12 builds it for v20 only (§ 7) |
| `EXPERIENCE.md`, `DESIGN.md`, mocks | No frame for the new controls | Story 34.1 |

### Technical impact

- **Seed gate.** Everything that changes a verdict, a seeded text or a printed page applies to seed v20 (Story 34.11 opens it). Seeds v1 to v19 and their goldens stay frozen. Screen and write rules (B1, B2, B3, B7, E1 to E4, E6, E7, E14, M1, M2, M5, M6) apply to every seed.
- **Contract.** Main is at 62. The next number is 63. Story 34.2 (new blocking kinds), Story 34.3 (the date guard) and every seed batch bump it, taken in merge order (the rule of 2026-11-11).
- **Layout lock.** Story 34.11 adds the v19 goldens to the lock. Every later story keeps them.
- **Print.** Changed only where Bruno asked: the sentence of section 10, the notes of sections 7 and 8, the text of sections 2 and 6, ~~one column on the insulation test,~~ *(2026-12-15)* the criterion's label and the result cells of a value (Story 34.19), the headers of one table, the instrument's certificate word. Photo grouping, order, numbering and sizes do not move (the protected layout).
- **Paid checks** on Matheus's AWS login before the last deploy: the plate eval if Stories 34.13 or 34.14 change the options the prompt reads.
- **Deploys.** Wave 1 alone, after MT-1. Then one deploy after waves 2 and 3, where seed v20 freezes. Each on Matheus's word.

## 3. Recommended approach

**Direct adjustment**: a new epic inside the current plan. No rollback, no MVP review.

- **Why.** Every item extends or corrects a built mechanism, and the engine is right. The scope is Matheus's.
- **Effort.** Six batches in four waves, plus the frames first.
- **Risk.**
  - High on issuing (Story 34.2): it makes many test fixtures unissuable until they carry their data. The stories list the fixtures they change.
  - High on print. Bruno likes the document, so the print stories change the asked delta only, from authored wording he reads first, on v20 only.
  - ~~Medium on criteria (Story 34.12): a rule over the mean and a second limit on the grid are new kernel code beside the old.~~ *(2026-12-15)* High on criteria (Story 34.12): the review state reaches the floor, the parecer, the points, the audit and the screen, beside the v19 rules that stay.
  - Low on data: no relatório migrates; no stored choice is rewritten.
- **What waits for Bruno.** No story is blocked, because each carries a default. The texts of Stories 34.16, 34.13 and 34.12 are authored and listed for him before they are built; he can change a word without changing the code.

## 4. Detailed change proposals

### 4.1 Stories (new, `epics.md` § Epic 34)

The full text of each story, with its Definition of Ready, acceptance criteria and Definition of Done, is in `epics.md` § Epic 34.

| Story | Title | Items | Applies to | Contract | Dev model · Effort |
| --- | --- | --- | --- | --- | --- |
| 34.1 | The Epic 34 frames in the mocks | all new controls | n/a | no | opus · medium |
| 34.2 | Issuing is refused without CREA, contractor's CNPJ, numeric ART and a concluded or "Não ensaiado" ficha | B1, D2, D3 | every seed | yes | opus · high |
| 34.3 | The dates are checked | B2 | every seed | yes | opus · medium |
| 34.4 | A thousands dot is confirmed in words; a reading above the limit is offered as "> limite" | B3, M5 | every seed | no | opus · high |
| 34.5 | The draft offer says where the draft belongs | B7, M1 | every seed | no | sonnet · high |
| 34.6 | A plate value that cannot be right is remarked | E1 | every seed | no | opus · medium |
| 34.7 | Client and obra written only when the relatório is created; no template without blocks | E2, E3 | every seed | no | sonnet · high |
| 34.8 | The NC phrase registry learns only a confirmed phrase | E4 | every seed | no | opus · high |
| 34.9 | Three screen faults: the TAP combobox, the dialog's list over "Cancelar", the page of criteria | E7, M2, E14 | every seed | no | opus · medium |
| 34.10 | Certificado when not RBC; voltage classes by number; a device that has not synced | E6, N7, M6 | every seed | if the header flag needs it | opus · medium |
| 34.11 | Seed v20 opens and the v19 layout is locked | none | v20 | yes | opus · high |
| 34.12 | ~~Criteria carry their true source and rule~~ On v20 a criterion recommends and never judges (kernel and screen) *(2026-12-15: § 7)* | ~~N1, N2, N3, N5, N6, N9, E15, D8~~ decision 7, N1, N3, N5 and N6 (texts), E15, D8 | v20 | the batch's | opus · max |
| 34.13 | Plate lists and checklist words follow the standards | N4, N11, M3, N10, E9 | v20 | the batch's | opus · high |
| 34.14 | The TC has a plate of its own and a secondary row | E8 | v20 | yes | opus · high |
| 34.15 | Disjuntor, seccionadora, cables: what does not apply is not asked; the voltage is required | E10, E11, E12, M4, B4 | v20 | the batch's | opus · high |
| 34.16 | The fixed texts follow what was done | B5, B6, D1, D5, D6, N11 | v20 | yes | opus · high |
| ~~34.17~~ | ~~The insulation test prints a result on each row~~ cancelled *(2026-12-15: § 7)* | ~~D7~~ | ~~v20~~ | ~~the batch's~~ | ~~opus · high~~ |
| 34.18 | The conclusion follows the checklist and the corrected value; ~~a reading out without a point is shown~~ the readings to review are shown *(2026-12-15: § 7)* | E13, D9 | v20 for the text | the batch's | opus · high |
| 34.19 | On v20 the document prints the recommendation, never a verdict from a value *(new 2026-12-15)* | decision 7, D7, D8 | v20 | the batch's | opus · high |

**Ledger rows the stories close:** § Story 14.12 (a partial NC text is learned): Story 34.8. § Story 23.13 (TC secondaries at 1 kV): Story 34.14. The two rows on "Fechar" of fix batch e25x stay open until Matheus decides (O-M3).

**Batches.**

| Wave | Batch | Stories | Contract | Notes |
| --- | --- | --- | --- | --- |
| 0 | coordinator, `bmad-ux` | 34.1 | none | Matheus approves each frame in the browser. |
| 1 | e34a | 34.2, 34.4, 34.6 | yes (63 or later) | The rules lane. Export dialog, readings, plate ranges. After MT-1 is confirmed. |
| 1 | e34b | 34.3, 34.5, 34.7, 34.8, 34.9, 34.10 | yes, for the date guard of 34.3 | The screen lane, beside e34a. 34.3 and 34.7 share the "Novo relatório" dialog, so they go in this order inside the batch. |
| 2 | e34c | 34.11, 34.12, 34.13, 34.15 | yes | Opens seed v20. After the wave 1 deploy. |
| 3 | e34d | 34.14 | yes | Beside e34e; stacked on e34c. |
| 3 | e34e | 34.16, ~~34.17~~, 34.18, 34.19 *(2026-12-15: § 7)* | yes | The print lane, stacked on e34c. 34.16 also needs Story 34.2 deployed. |

Each wave ends with its gate on the integrated main, one review per wave and its records PR (AGENTS.md, decision of 2026-11-12). Wave 1 is deployed alone; waves 2 and 3 in one deploy.

### 4.2 `source-deltas.md` and the strike-through rule

Matheus's decision 2 reverses a sentence that is written in three planning documents. It is a planned change, so each place gets a dated note beside it (the old sentence is kept; Story 34.2's build PR strikes the reversed words and replaces "planned" with the built record):

- `epics-archive.md`, decision 3 of Epic 27 and Story 27.2's "Remarked" bullet: a note dated 2026-12-11 names the four things.
- `source-deltas.md`: one new row at the end (Story 34.2, planned), because the row of 2026-11-21 on `ops/value-limits.ts` carries the same sentence.
- AGENTS.md: no sentence of decision 3 is written there; nothing to change.

The other rows of `source-deltas.md` for Epic 34 are added by each build PR, marked "(planned, Story 34.x)", as in Epic 25.

### 4.3 Architecture, UX, KB

- No inline edit of the PRD or SPEC in this PR. Story 34.2's build PR adds a dated line to the pre-issue capability; Story 34.11's to the seed section of the spine (the v20 opening).
- Story 34.1 amends `EXPERIENCE.md` and `DESIGN.md` with dated lines.
- This PR updates `docs/kbs/planning/epics-map.md`, `planning/artifact-locator.md`, `architecture/kernel-and-seed.md` (the planning note on seed v20) and `log.md`.

## 5. Implementation handoff

**Scope: Moderate.** A new epic and a batch plan. The coordinator runs the batches through `epic-batch-orchestrator.md`.

### Matheus's decisions (2026-12-11)

1. **Scope.** Epic 34 holds B1 to B7, E1 to E15, the document bullets, the usability bullets and N1 to N7, N9 to N11. U1 to U11 and N8 go to a separate proposal, written in parallel by another agent. Where an Epic 34 item overlaps a U item, Epic 34 makes the minimal fix and the story says what is left (N1 and N2 labelling an internal criterion, N6 accepting the utility's value, U6 not touched).
2. **B1 blocks.** Issuing is blocked without the responsável's CREA number (a placeholder such as "A informar" counts as missing), without the contratante's CNPJ, with a non-numeric ART, and while any ficha is empty unless it is marked "Não ensaiado" with a reason. This reverses decision 3 of Epic 27 ("the improbable never blocks") for these four things only.
3. **The December review wins** where it contradicts Bruno's own earlier answers: N2 against P01, N4 against P11, N5 against P14, N6 against P08, N11 against his answer 3 of 2026-11-22, M3 against his base and N10 against the 2026-10-08 list. They go in a new seed v20; relatórios on v19 and older keep their rules and print unchanged.
4. **Production registry data** is fixed by hand by Matheus or Bruno, not by a story. The code causes behind it are stories: E2 (the early client and obra write), E3 (empty templates), E4 (NC phrase fragments).
5. **B7.** Before any change ships, Bruno recovers the 3 unsaved deadlines with the no-loss recipe (MT-1).
6. **D4** (section 11 empty with 3 instruments ticked) is not reproducible from the code: an investigation item with no story, needing a read-only production query on Matheus's AWS login.

### Manual tasks

| Task | Who | What | When |
| --- | --- | --- | --- |
| MT-1 | Bruno, with Matheus's message | Recover the 3 unsaved deadlines of B7 with the no-loss recipe, in plain pt-BR in `docs/context/epic-34/mensagem-bruno-b7.md` (gitignored): same device, same browser profile and same user; open the relatório that owns the draft and its Pontos de atenção screen; press "Recuperar" once per draft and check each deadline; if "Recuperar" does nothing, read the three rows read-only in the browser's IndexedDB (copy the deadline and the relatório) and type them by hand; never "Limpar dados do site", never sign out, never press "Fechar" expecting it to discard | Before any change of wave 1 is deployed; Story 34.5 does not start before Matheus confirms it |
| MT-2 | Matheus or Bruno, in Cadastros | The registry data: unify the clients with the same CNPJ; move the two obras entered as clients; fill the missing CNPJ; delete the test client; standardize the instrument manufacturers and spellings, fill the laboratory, the MEG-1kV test voltage and its RBC flag and certificate; fix the voltage classes (add 24 kV, check and remove 10 and 16 kV); the profile's full name and CREA number; remove the NC phrase fragments and the phrase under the wrong item (E5), the fragments only after Story 34.8 is deployed | Before Bruno repeats his review; the NC phrases after wave 1 |
| MT-3 | Matheus or Bruno, in Modelos and Relatórios | Recreate the two relatórios with no fichas from a template that has blocks; correct the transformer at 13300 kV; remove or fill the templates with no blocks; review the templates that carry an own old text of section 2 (the NBR 5419 paragraph) | Before Bruno repeats his review |
| MT-4 | Matheus | Read-only production query (the stored `section_text` of the test relatório's section 2 and of its template, B6; and, for D4, the relatório's `setup.instrument_ids`, the registry rows' `removed_at` and the revision's snapshot), by the recipe in memory "Read-only SQL in production" | Needs his AWS login; open item O-4 |

### Owners

| Item | Owner | Done when |
| --- | --- | --- |
| The stories in `epics.md`, `sprint-status.yaml`, the KB, this proposal | John (`bmad-agent-pm`) | This PR is merged |
| Story 34.1 frames | Coordinator with `bmad-ux` | Matheus approves each frame at 390, 768 and 1280 px |
| The message to Bruno with the open questions and the texts to read | Matheus | Sent |
| Waves 0 to 3 | Amelia (`bmad-agent-dev`) through the batch orchestrators | Story gate green and pasted in each PR; wave gate green; integrated review accepted |
| Paid checks (plate eval) | Coordinator on Matheus's AWS login | Recorded before the last deploy |
| Deploys and releases | Coordinator | Matheus's explicit word |

**Success criteria.**
- A relatório with a CREA with no digit, no contractor CNPJ, a non-numeric ART or an empty ficha cannot be issued, in the app or by the server.
- A date outside the rule, a "1.090" in GΩ, a plate of 13300 kV and a reading with no voltage are caught where they are typed (the last on v20).
- Cancelling "Novo relatório" leaves the registry as it was.
- On a new relatório (v20): ~~the criteria Bruno corrected carry the right values and sources;~~ *(2026-12-15)* a criterion is a recommendation with its true source, a value never fails a ficha by itself, and "Recomenda-se revisão" shows on the screen only; the plates carry the standard lists; the document prints only what was done.
- Every relatório on v1 to v19 concludes and prints byte-identical to its goldens.

## 6. Open items

### For Matheus

Each has a default; nothing waits on them unless said.

| Item | Decision needed | Default until he decides |
| --- | --- | --- |
| M-1 | ~~The story list, the waves and the batches~~ Approved by Matheus on 2026-12-11 | ~~Nothing is built~~ Unblocked |
| O-M1 | E1: only a remark, or a hard ceiling | A remark (Story 34.6) |
| O-M2 | E2: keep the two dialogs with a deferred write, or merge them | Keep two, carry the pending client and obra (Story 34.7) |
| O-M3 | B7: should "Fechar" drop a launch draft once a visible list exists | No (Story 34.5) |
| O-M4 | D9: restore a visible list of suggestions, or only the pre-issue row | The row only (Story 34.18) |
| O-M5 | E3: hide a template with no blocks, or show it disabled | Hidden (Story 34.7) |
| O-M6 | B2: the year bounds are a refusal | A refusal; a stored bad date gives a `pending` row, not a block (Story 34.3) |
| O-M7 | E4: what a "confirmed" phrase is, and the minimum length | The ficha concluded or the result set after the text; 12 characters (Story 34.8) |
| O-M8 | M6: the days and who is warned | 7 days, the office (Story 34.10) |
| O-M9 | The paid plate eval after Stories 34.13 and 34.14 | Not run until his word |

### For Bruno (through Matheus)

One message. Each line can be answered by its number. None holds a story; the answers change the authored words or a default.

| Item | Question |
| --- | --- |
| B-1 | The wording of section 10 in three cases (all tested; some not tested; none), of the grounding paragraph, of sections 2 and 6 and of the notes of sections 7 and 8: read the list attached to Story 34.16 |
| B-2 | N4: in November you confirmed the classes 0,3S and 0,6S from your base; now you say only 0,2S and 0,5S exist. Confirm the new list, the free factor (5P5, 5P10, 5P15, 5P20, 5P30) and the old notation as an alias |
| B-3 | N11: the one list for the transformer, TP and TC; what does a stored "EPÓXI" become; does the TP/TC keep EPÓXI |
| B-4 | ~~N2: the cables by Table 100.1 when the class U0/U is on the plate, and 400 MΩ labelled "padrão Fasor" when it is not. Is that what you mean (your answer of 2026-11-08 asked 400 MΩ)~~ *(2026-12-15: moot, N2's table on the cables waits for the U proposal; § 7)* |
| B-5 | N5: history 1 % for oil and dry, deviation over the mean for the winding test only; the HH fuses stay as they are? The edition of IEEE C57.152 |
| B-6 | ~~N6: when the utility gives a limit, the stricter wins; the clamp method stays with a notice? (In November you said "nothing by utility")~~ *(2026-12-15: moot, the utility's value waits for the U proposal; the clamp notice stays; § 7)* |
| B-7 | N10: 1 h, or "conforme projeto / NBR 10898" instead of 2 h (you approved 2 h on 2026-10-08) |
| B-8 | ~~N9: on which screen or page did you see "possível deficiência" for 0 to 1 °C; the text of the FO.SERV-02 criterion~~ *(2026-12-15: moot, N9 waits for the U proposal; § 7)* |
| B-9 | N3: which TP did you test (class empty, or an older seed) |
| B-10 | E8: which of TAP ATUAL, TENSÃO NOMINAL BT, VOL. ÓLEO and LIGAÇÃO SECUNDÁRIA leave the TC plate; RELAÇÃO as one text "200/5" or two numbers |
| B-11 | E10: which seccionadora types keep MEIO DE EXTINÇÃO; E11: the contact table as "Polo" and "Valor"; the relatório where the oil sampling was active with the medium vacuum or SF6; E12: MΩ or GΩ for both cables |
| B-12 | M4: SELV 250 V needs a 0,25 kV option; B4: does "required" mean a row with a reading and no voltage cannot conclude the ficha |
| B-13 | B3: only insulation units, and only above 1.000 or above the instrument's range |
| B-14 | B1: the format of a CREA number; a blank ART also blocks?; a private person as a contractor, with no CNPJ |
| B-15 | M3: the order and spelling of the thermal classes (A 105, E 120, B 130, F 155, H 180, C 220) |
| B-16 | E13: a ficha with an empty checklist cannot confirm its conclusion, or only a warning |
| B-17 | D8: the origin of 15 % between HH fuses (item and edition), or "critério interno" |
| B-18 | ~~D7: IP/DAR rows have no verdict; they print "-"~~ *(2026-12-15: moot, Story 34.17 is cancelled; § 7)* |
| B-19 | N7: also the ANSI classes (15, 25,8, 38) in the seeded list for a new company |
| B-20 | *(2026-12-15)* The words of the recommendation (Story 34.12): the helper "Recomendado: … Recomenda-se revisão.", the label "padrão Fasor", the reason lines; and of the document (Story 34.19): RECOMENDADO in place of ACEITÁVEL, "-" in a result cell of a value, the measurement clause of the conclusion. Read the lists attached to the two PRs | *(2026-12-16: answered, see § 7.1)*
| B-21 | *(2026-12-15)* Story 34.19: keep the CONDIÇÕES and RESULTADO columns with "-", or remove them on v20 (the default keeps them, so the layout does not move) | *(2026-12-16: answered, see § 7.1)*

### Investigation, no story

| Item | What | Needs |
| --- | --- | --- |
| O-4 | D4: why section 11 was empty with 3 instruments ticked. The code cannot do it unless the tick op was still pending when the revision froze, an instrument was removed from the registry, or the revision used an older snapshot. Also the B6 query | A read-only production query on Matheus's AWS login (MT-4), and Bruno's answer: were the three ticked in Etapa 4 before the revision, and was the device synced |

### Not done

Everything under U1 to U11 and N8: the separate proposal. The No-break's tests stay with the future panels module.

## 7. Amendment of 2026-12-15: on seed v20 a criterion recommends and never judges

**Trigger.** Bruno's WhatsApp audio of 2026-12-11 (gitignored: `docs/context/epic-34/audio-bruno-2026-12-11.md`, transcribed on 2026-12-15): the norm values are in conflict and the rest is simple; take out the update of the values, show only the recommendation, and when the product is sold ask each company which value it accepts.

**Matheus's decision 7 (2026-12-15).**
1. The norm values diverge a lot from the data the app uses.
2. On seed v20 the acceptance values stop judging. The app accepts the typed value, shows the recommended value with its source and, where the reading is beyond it, "Recomenda-se revisão".
3. "Recomenda-se revisão" is on the screen only, never in the document.
4. No acceptance number changes in v20; today's values stay, labelled honestly.
5. A choice rule that is not a norm number (POLARIDADE INVERTIDA, DESLIGADOR ÍNTEGRO = NÃO) still fails the ficha.
6. A recommendation only, with no normative floor for now; it evolves later in the universalization proposal (PR #420), which loses its "equal or stricter" floor as a near-term rule.
7. Story 34.13 (the plate lists) stays.

**Survey.** A read-only map of main `032c4426` on 2026-12-15: seed v19 has about 59 judging rules over 12 equipment types. The verdict of a value (`within`, `restricted`, `out`) reaches the floor of the conclusion (`relatorio/conclusion.ts` `computeFloor`), the parecer (`relatorio/parecer.ts` `derivedParecer`), the progress (`sheet-progress.ts`), the points' start reason (`points/priority.ts`), the AI audit (`audit/rules.ts` `stored_result_looser`), the voice context (`audio/context.ts`), the screen (`measurement-field.tsx`, the conclusão and parecer surfaces, the Critérios page) and the print (`print/section-9.ts`, `print/history-note.ts`). The criterion status words that exist in the seed (`PADRÃO FASOR`, `CONFIRMADO`) are read by no code. Every v20 change goes behind one rule flag of `seedRulesSchema` (AD-21).

**Changes to the plan** (`epics.md` § Epic 34, struck through and dated):

| Story | Change |
| --- | --- |
| 34.12 | Rewritten: on v20 every rule over a number gives a review state with its recommendation; choice rules still judge; the engineer chooses the conclusion and the parecer; the source texts of N1, N3, N5, N6, E15 and D8 stay. Effort stays opus · max |
| 34.19 | New, print lane e34e: RECOMENDADO in place of ACEITÁVEL, "-" in a result cell of a value, no verdict word from a value, nothing of the review printed |
| 34.17 | Cancelled |
| 34.18 | The pre-issue row reads "Leituras a revisar" on v20; the conclusion cites the recommendation at 75 °C |
| 34.13, 34.14, 34.15 | "Judged by" becomes "recommended by"; nothing else |
| 34.16 | The grounding paragraph cites the design value and NETA 7.13 / IEEE 142; the utility's value waits |
| Preface | Goal, decision 3 amended, decision 7 added, the waves table |

**Left to the universalization proposal:** the normative floor, the accepted value per company, the number changes N2 (Table 100.1 on the cables), N5 (1 % and the mean), N6 (the utility's value), N9 (the thermography band).

**Bruno's message.** B-4, B-6, B-8 and B-18 are moot; B-20 and B-21 are new (§ 6). The message of 2026-12-11 was already handed over, so the two new questions go in the next one.

### 7.1 Bruno's answers to B-20 and B-21 (2026-12-16), with Matheus's word

Source (gitignored): `docs/context/epic-34/respostas-bruno-b20-b21-2026-12-16.md`. Matheus accepted each of them on 2026-12-16, including the three that change his decision of 2026-12-15 (the document now states the facts, a justification is required, the result columns are filled).

| Item | Bruno's answer | Goes to |
| --- | --- | --- |
| B-20a | "Abaixo da referência: > 400 MΩ (critério interno da {empresa}). Confira a leitura."; "Acima da referência" for a maximum; the source's name comes from the data, never a fixed string; no "revisão" (confused with the document's revision) | Story 34.12 |
| B-20b | "Leituras fora da referência nas fichas X e Y."; concluding Aprovado with a reading out of its reference requires a justification, printed in OBSERVAÇÕES | Story 34.12 (the existing required observation extended on v20) |
| B-20c | "Leitura a revisar" looks unfinished in the client's document; the point's title is prefilled "{ensaio} fora da referência em {fase/linha}: {valor} (referência {valor}, {fonte})" | Story 34.12 (prefilled, the point still made by hand) |
| B-20d | REFERÊNCIA in place of RECOMENDADO | Story 34.19 |
| B-20e | Agreed, adding "Os valores fora da referência nas fichas X e Y estão tratados nos pontos de atenção." when there are values out | Story 34.19 (for the fichas a point names; a ficha with no point is shown before issuing by Story 34.18) |
| B-21 | A column always "-" reads as a test not evaluated; fill it, or else remove it | Story 34.19: DENTRO DA REFERÊNCIA or FORA DA REFERÊNCIA (Matheus) |

**Product name.** The default "padrão Fasor" of 2026-12-15 was a fixed string with the company's name, against the AGENTS.md rule on the product name. B-20a removes it: the name is the registered company's, read as data.

## Checklist record

| Item | Status | Note |
| --- | --- | --- |
| 1.1 Triggering story | [x] | No story; Bruno's review of 2026-12-07 |
| 1.2 Core problem | [x] | An issue without its legal data, and criteria and texts that differ from the norms |
| 1.3 Evidence | [x] | Two surveys; the code read again on main `ced00321` |
| 2.1 Current epic | [N/A] | Epic 33 delivered |
| 2.2 Epic-level changes | [x] | New Epic 34; decision 3 of Epic 27 reversed in part |
| 2.3 Remaining epics | [x] | None affected |
| 2.4 New or obsolete epics | [x] | Epic 34 new |
| 2.5 Order and priority | [x] | Frames, the rules and screen lanes, seed v20, then print |
| 3.1 PRD | [!] | Overridden by `source-deltas.md` rows; no inline edit |
| 3.2 Architecture | [!] | Dated notes in the build PRs |
| 3.3 UX | [!] | Story 34.1 and dated amendments |
| 3.4 Other artifacts | [x] | `sprint-status.yaml`, the KB |
| 4.1 Direct adjustment | Viable | Recommended |
| 4.2 Rollback | Not viable | Nothing built needs undoing |
| 4.3 MVP review | Not needed | Post-MVP |
| 4.4 Path | [x] | Direct adjustment, in waves |
| 5.1 to 5.5 Proposal | [x] | Sections 1 to 6 |
| 7 Amendment of 2026-12-15 | [x] | Decision 7, Stories 34.12, 34.17, 34.18 and 34.19 |
| 6.1 to 6.5 Final review and handoff | [x] | ~~The decisions are Matheus's; the story list waits for his approval of this PR (M-1)~~ 2026-12-11: approved by Matheus (M-1) |
