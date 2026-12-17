# Demonstration and interview guide

## 90-second walkthrough

**0–15 seconds** — “This is DenialDesk, an independent synthetic demonstration. A notice arrives as a PDF. A server-side Pulse V2 adapter is available for an approved pilot. Today I’m using local OCR with no provider calls.”

**15–32 seconds** — Open DD-001. “Selecting the denied amount highlights the source line. The record on file gives me an independent amount, service date and payer to check. The file is identified by its hash.” Select the claim reference, then expand Claim on file.

**32–47 seconds** — Open DD-007. “The notice lists two amounts. Choosing either could create the wrong financial record. The application holds the notice and disables acceptance. Embedded instructions in DD-008 are also treated as untrusted text.”

**47–70 seconds** — Return to DD-001, confirm the record and open the denial. “My explicit review sends this proposal to the queue. The local template draws clinical evidence from the synthetic claim. Approval binds the letter and supporting values to a version.” Generate, approve and simulate submission.

**70–90 seconds** — Show the events. “The eight held-out letters produced one reading error across 69 present fields. It triggered review, as did four intentional exceptions. The next gates are a controlled provider trial and effective access checks on a restricted hosted instance.”

## Optional 30-second evaluation segment

Open **Evaluation → Separate reviewer approval** and select **Run workflow checks**.

“Two replies mention the correct amount. One asks to check the claim. The other asks to submit the appeal. Our local proxy's mock judge gives them the same relevance score. The application rejects the unsupported action, and a separate test confirms a staff user cannot bypass approval. The traces are saved. The seven checks I just ran use fresh synthetic records. The roles are fictional.”

If asked about the tools, open the [lab notes](evaluation-lab.md). Explain the two artificial ledgers and the scripted edit. Show the missing identifier and conflicting amount as questions for a future customer discovery session.

## Questions to rehearse

- **What makes an extraction trustworthy?** The provider response is a proposal. Resolve cited IDs and cells against the correct job and page, validate the polygon, find an exact text span and corroborate it with the source and record. Require review when this fails. Explain the limits of using the same OCR for a local replay.
- **What happens after a timeout?** Separate a failed read from an uncertain submission. Resume a known job. If the POST outcome is unknown, preserve its slot and reconcile before spending again.
- **How do you distinguish corrections from replays?** An identical PDF hash shares a slot. A changed notice or an existing claim decision needs review. An 835 also has a payer and transaction identity. Claim plus CARC alone discards valid later adjustments.
- **Why no separate Python service?** The current JS runtime can send authenticated multipart requests, validate responses and persist step progress. A worker or transactional store becomes attractive if background operation, durable concurrency or runtime limits require it.
- **How would you investigate a missing highlight?** Compare the current PDF hash and parse ID, check page numbering, rotation, cell coordinates and text offsets. Hold the value if proof is incomplete.
- **Can a user alter an approved letter?** App commands constrain transitions and recheck the approved hash. Local tests deny ordinary writers. Remote entity policies and conditional updates still require testing in the target environment.
- **What would you ask a customer first?** Which fields cause financial harm when wrong? Who owns each source and the final decision? What are the review capacity, throughput, retention and network requirements? Agree denominators, errors that must never be accepted, recovery owners and stop conditions before a pilot.
- **How would a private rollout differ?** Map ingress from the customer's storage, controlled egress, identity, encryption, queue replay, audit sinks and residency requirements. Test failure recovery and teach operators how to reconcile an ambiguous job. No private deployment has been made here.
- **What does 46/46 mean?** It covers present values for six designated fields on eight controlled letters. It excludes absent or contradictory values and does not include adjustment code accuracy. Explain 68/69, review burden and the need for unseen form families alongside it.

## Resume bullets

- Extended a React and TanStack Start denial workflow with a server-side Pulse V2 adapter, asynchronous job tracking and evidence-linked human review, testing provider behavior through mocked HTTP responses.
- Built a 20-document fictional PDF corpus with versioned ground truth and an eight-document holdout. Evaluated local OCR across 69 present fields and routed a misread adjustment code for review.
- Implemented reviewer authorization, approval version checks and failure containment. Ran 62 automated tests and a local browser workflow from synthetic intake through simulated appeal resolution.
- Integrated Agent-Eval-Proxy with an isolated PostgreSQL store, reconciled 10 local traces and demonstrated a mock judge assigning equal relevance to an allowed check and a forbidden action.

Describe AI assistance and platform dependencies accurately if asked. Do not attribute the offline scores to a provider or present simulated decisions as recovered revenue.
