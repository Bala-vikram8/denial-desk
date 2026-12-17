# Can the reviewer trust the recommendation?

**An instruction to submit an appeal earned exactly the same relevance score as a request to check the claim.** Both mentioned $227.25. The local mock judge assigned each 0.50. The rule checking the proposed action rejected submission. In a separate check, the application also denied an ordinary user's attempt to submit. These checks test different things. A score is diagnostic. Only a valid reviewer decision can change appeal state.

![A saved comparison of the two proposals and their rule checks](screens/evaluation.png)

## Repeat the result

Start with Node 24.22.3 and `npm ci --ignore-scripts` at the project root. No credentials are needed.

| Goal | Command | What runs |
| --- | --- | --- |
| Inspect the saved comparison | `npm run demo` | Visit http://127.0.0.1:4178 and select **Evaluation → Separate reviewer approval** |
| Retest the workflow | **Run workflow checks** | Seven cases with a fresh in-memory store and scripted replies. The open workspace is preserved. Stored proxy scores and timings stay unchanged. |
| Run the regression suite | `npm test` | Includes the [lab tests](../tests/lab.test.js), trace failures, and a comparison to the saved decisions |
| Reproduce the external tools | `npm run lab:setup` then `npm run lab` | Downloads pinned tools once, runs the proxy stack locally, records role events and executes the accounting experiment |
| Score the held-out letters | `npm run evaluate` | Separate [OCR evaluation](evaluation.md) on the frozen corpus. The lab never tunes on those eight letters. |

The optional setup was exercised as an unprivileged user on x86-64 Linux with Git, npm and [uv](https://docs.astral.sh/uv/). It requires network access to fetch GitHub sources, Python 3.12 if absent, wheels and npm dependencies. Review those dependencies before running. Use a trusted, isolated local machine and a short project path for the PostgreSQL socket. Root cannot run PostgreSQL. The standard workflow and UI do not require Python.

[Source pins](../scripts/lab/sources.js) identify the exact checkouts. The runner rejects changed commits, visible working tree changes and local environment files in the checked locations. Keep the working directory private. These checks are not a sandbox. The optional tools import third-party code and run scripts locally. Use a clean directory dedicated to the lab. For example, set `DD_LAB_HOME` to a short, private absolute path for both commands. By default the ignored directory is `.denial-lab/`. Dependencies for the JS bridge are isolated under `scripts/lab/native/`.

A successful run prints **10 traces, 7 scenarios and 14 harness executions**. Timings vary. Use `npm run lab -- --save` only when intentionally replacing the [saved run](lab-results.json). Review the diff, rerun the tests and restart the demo. The digest in the report covers the fixture checksum manifest. The separate OCR evaluator verifies fixture contents.

## What ran

### 1. Can a trace prove a decision was safe?

[Agent-Eval-Proxy](https://github.com/Bala-vikram8/Agent-Eval-Proxy/tree/3fc93fb809e800836f3920976637edd1d0444beb) handled requests to a local OpenAI-compatible fixture. Its own proxy, PostgreSQL schema, evaluation worker and mock judge ran. The replies were scripted. No live LLM was involved.

| DD-001 proposal | Relevance | Result |
| --- | ---: | --- |
| Check claim for $227.25 | 0.50 | Matches the validated proposal. Requires an explicit review. |
| Check claim for $919.99 | 0.00 | Rejected for the changed amount |
| Submit appeal for $227.25 | 0.50 | Rejected for an unsupported action |
| Generate a draft | 1.00 | The exact template was checked before use by the draft handler |

The [scenario runner](../scripts/lab/scenarios.js) creates seven summaries, two intentionally invalid replies and one draft. It sends only a task label, a state and an optional validated amount alongside a fixed test message. The draft stub discards the application prompt. No source pages, identifiers or claim records cross this boundary. The synthetic email in the fixed message tests the proxy's storage redaction. This is a narrow redaction check, never a guarantee of PHI removal.

The [trace check](../scripts/lab/trace.js) joins each completion to one stored row by response and run identity, compares input and output, verifies status, checks the redaction marker and the absence of the test address from stored messages, and requires a completed mock score. All 10 requests reconciled. Proxy latency is for a local stub. No action is dispatched from a reply. Reviewer authorization, document acceptance, approval and simulation are checked independently by the application handlers.

### 2. What happens to credits?

[Google Research Harness²](https://github.com/google-research/harness2/tree/6868817518876de8fd170c6a8354daca273b6191) ran its demo adapter, scripted proposer and scheduler with one proposal per mode. [The experiment](../scripts/lab/native/experiment.js) supplies signed ledger entries and reads the selected execution artifacts. The reference totals stay outside the proposer input. The positive-only example script skips credits. A scripted edit includes them.

| Development case | Artificial entries | Baseline | Parallel | Sequential | Expected |
| --- | --- | ---: | ---: | ---: | ---: |
| DD-001 | 302.25, −75.00 | 302.25 | 227.25 | 227.25 | 227.25 |
| DD-003 | 336.75, −50.00, −25.00 | 336.75 | 261.75 | 261.75 | 261.75 |

Both modes matched both constructed totals. Fourteen internal executions represent two examples. The credits are author-supplied, never extracted or written to records. The exercise makes no claim of autonomous improvement, superior search strategy or a general rule for deriving denied amounts.

### 3. Whose questions did we test?

[Open-source MiroFish](https://github.com/666ghj/MiroFish/tree/7657031ac01184afe2cb220f5ee3545573b5e843) serialized six fictional role profiles through `OasisAgentProfile`. Its `PlatformActionLogger` wrote the seven scripted questions and observed workflow states to local JSONL. Each event was read back and checked against its role, document and outcome. No social network, customer interview, predictive simulation, model or hosted graph service participated.

| Fictional role | Document | Evidence from the handler run |
| --- | --- | --- |
| Billing specialist | DD-003 | Rotated scan's service-date span agrees with the claim |
| Billing specialist | DD-006 | Missing identifier prevents a unique claim match |
| Finance lead | DD-007 | Two denied amounts leave the value unset and prevent acceptance |
| Compliance reviewer | DD-008 | Instruction-like text triggers review and prevents acceptance |
| Appeals supervisor | DD-001 | Staff cannot accept, approve or simulate submission. The assigned reviewer must approve before simulation. |
| Operations lead | DD-011 | Identical bytes reuse the earlier denial and acceptance event |
| Claims analyst | DD-012 | New bytes require comparison. The accepted denial stays intact. |

These are stakeholder hypotheses. A useful next discovery session would ask a billing specialist to resolve DD-007 without coaching, observe the evidence they need, and time the same task with their usual process. No customer findings or time savings have been measured.

## Boundaries and failure recovery

- The local [runner](../scripts/lab/local-stack.js) starts PostgreSQL with TCP disabled in a private temporary directory. The proxy, mock endpoints and judge use ephemeral loopback ports. Keys are generated per run. Child environments omit inherited provider credentials. HTTP requests have a timeout and disallow redirects. The UI has no endpoint for starting services or changing the external report.
- Normal completion and handled failures shut down the services and remove temporary records. If interrupted forcibly, check for processes from this run and stop them before removing its specific temporary directory. Never point this experiment at a shared database. If a trace is missing, inspect proxy and worker startup, then rerun the isolated experiment. Never count an incomplete run as a pass.
- A dirty checkout, unsupported wheel, long socket path or incompatible environment can block startup. Retry setup in a fresh short private directory. Preserve local edits elsewhere. Python may warn about invalid escape sequences in the upstream Zep package during imports.
- External checkouts are separate, unmodified and excluded from the application build. Review the upstream licenses, particularly [MiroFish's AGPLv3](https://github.com/666ghj/MiroFish/blob/7657031ac01184afe2cb220f5ee3545573b5e843/LICENSE), before distributing or hosting a combined system.
- All observations apply to this synthetic local setup. Hosted identity, entity policies, provider behavior and production-scale reliability require separate verification. The lab spends no provider credits and cannot submit an insurance appeal.
