# Evaluation • DD-SYN-1

**Scope.** The local baseline processed synthetic PDFs with Poppler, ImageMagick and Tesseract. A deterministic reader maps labeled lines into a simulated V2-shaped response. Provider integration tests use separate mocked HTTP responses. There are no live Pulse measurements.

## Frozen experiment

- Twenty single-page PDFs, comprising nine digital documents and eleven image-only scans. The set covers three layouts, tables, skew, 90°, 180° and 270° rotations, missing fields, conflicting amounts, an unknown reference, embedded instructions, a replay and a revision.
- Twelve development entries and eight held-out entries. DD-001, its identical replay DD-011 and its revised decision DD-012 stayed together in development. Nineteen unique hashes were processed. The replay checks existing state rather than contributing a second accuracy observation.
- Before OCR, the answer manifest, claims, catalog and PDFs were checksummed in [SHA256SUMS](../fixtures/v1/SHA256SUMS). Truth SHA-256 is `77474bd8ff658a6d394fe8936a1bd09f0fa5f087191b0bc7af5c53d6509a3c33`. The development set informed the label reader and rendering settings. [Protocol hashes](../fixtures/v1/protocol.sha256) were recorded before the first held-out run. The split was predetermined by the author and shares layout families. It was never an independently blinded benchmark.
- The six critical fields are claim reference, payer, service date, decision date, denied amount and reason. Three additional fields are adjustment code, billed amount and appeal deadline. Exact comparison uses ISO dates and two-decimal strings without a dollar sign. No fuzzy identifiers or code repair. A missing or contradictory answer in the source has no single correct value and is excluded from present-value accuracy. A wrong non-null proposal is counted separately from an absent proposal. Unsupported non-null answers on absent fields are counted separately.
- The mock reader uses known catalog rotation to orient scans. Runtime replay reads saved OCR, never ground truth. The evaluator alone reads the expected values. Reviewing a proposal in scoring uses a scripted reviewer in the in-memory test store. Real users must explicitly accept a ready proposal.

## Results

| Measure | Target | Development, 11 unique | Held out, 8 unique |
| --- | --- | --- | --- |
| Correct present critical values | ≥95% | 64/64 | 46/46 |
| Missing expected critical values | Report | 0/64 | 0/46 |
| Incorrect present critical proposals | Report | 0/64 | 0/46 |
| Correct across all nine fields when present | Report | 93/96 | 68/69 |
| Missing expected fields across all nine | Report | 0/96 | 0/69 |
| Incorrect fields across all nine | Report | 3/96 | 1/69 |
| Values proposed on missing or ambiguous fields | Report | 0/3 | 0/3 |
| Accepted fields with verified local references | 100% | 27/27 | 27/27 |
| Incorrect claim associations accepted | 0 | 0/3 | 0/3 |
| Missing or ambiguous critical cases sent to review | 100% | 2/2 | 2/2 |
| Expected review cases actually flagged | Report | 6/6 | 4/4 |
| Exceptions needing manual investigation | Report | 8/11 | 5/8 (62.5%) |
| Processing failures | Report | 0/11 | 0/8 |
| Cold local OCR p50 / p95 | Report | 1,218 / 1,604 ms | 1,209 / 1,527 ms |

**Replay and security.** Zero duplicate denials in the single identical-file replay. Separate unit scenarios cover simultaneous intake, stale revisions and interrupted writes. Zero unauthorized simulated submissions in tested local scenarios. The application tests challenge ordinary-user review and submission and exercise protected handlers. The policy checks interpret local definitions. The target is zero in each tested scenario. Effective deployed permissions have not been measured.

**Evidence denominator.** An accepted field must match its expected value and point to a stored element on the page with identical content, a matching valid polygon and an exact substring at the reported offsets. The local path uses the same OCR output for proposal and evidence. This checks referential consistency and agreement with the fixture answers. It does not independently verify every pixel, demonstrate Pulse citation quality or prove any clinical assertion.

**Reasons for review.** DD-016 had the correct six critical values, but OCR returned Co-11 instead of CO-11. It was held. DD-017 lacked an identifier, DD-018 listed conflicting amounts, DD-019 contained embedded instructions and DD-020 omitted its adjustment code. Three of eight could be accepted after the reviewer check. An exception is distinct from routine sign-off, which is required for every accepted letter. Four of the five flagged cases were intended exceptions. In development, three adjustment-code errors included an unknown-claim case. None was silently corrected.

## Latency and reproducibility

Cold latency runs one subprocess per unique PDF for rendering, rotation, OCR, verification of the recomputed OCR against the saved bytes and processing through validation. It excludes human decisions, network and cloud persistence. Percentiles use ascending nearest rank, so p95 is the maximum in the eight-case subset. Timing is machine-dependent. Saved OCR replay timings in [offline-results.json](offline-results.json) omit rendering and recognition. [ocr-timing.json](ocr-timing.json) contains the cold measurements. Reproduce on Linux with Node 24, Poppler 25.03, ImageMagick 7.1.1-43, Tesseract 5.5.0, English language data and compatible fonts.

```sh
npm test
npm run evaluate
PDFTOPPM=/usr/bin/pdftoppm node scripts/benchmark.js
```

The benchmark uses temporary output. A different renderer or font can change OCR, in which case comparison stops. Do not edit the answers or tune this configuration to the holdout. Create a new version and independent test set for further iteration.

**Provider spend.** Zero live requests and zero Pulse credits consumed. Provider latency, failures, usage, acceptance rates and accuracy remain unmeasured. At the documented standard rate, a single pass over 19 unique pages would nominally cost 38 credits. Pricing and retention must be reconfirmed before authorization. This small controlled experiment does not establish performance on unfamiliar payers or enterprise workloads.
