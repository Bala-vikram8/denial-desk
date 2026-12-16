# DenialDesk • Checking a denial before it becomes a claim decision

Independent engineering study using fictional records. No official Pulse relationship, customer implementation or production deployment.

## The decision

A payer letter can contain two amounts, an incomplete claim number or a revised decision. A billing reviewer needs to see which line supported each field and whether the proposed claim matches the record on file. Copying plausible text into an appeal can conceal the original mistake.

## Approach

I extended a React and TanStack Start console with a document queue beside its existing remittance workflow. The server accepts only known synthetic files. It keeps a proposal separate from the claim and checks its evidence, claim number, payer, dates, adjustment and amounts. An assigned reviewer can inspect a highlighted source, dismiss a problem notice or approve an eligible denial for the queue. Appeal approval and simulated submission are separate decisions.

The Pulse V2 adapter uses asynchronous Parse and Extract jobs, source references and controlled retry handling. I exercised its HTTP behavior with mocks. For a repeatable local demonstration I rendered the actual fictional PDFs, ran Tesseract and used a deterministic label reader. The local workflow never calls a paid provider.

## What the experiment found

Eight held-out documents contained 46 unambiguous critical values. All 46 matched the frozen answers. Across all nine fields, 68 of 69 present values matched. A rotated notice yielded a mixed-case adjustment code, which prevented acceptance. Four other letters had intentional review conditions. Five of eight therefore needed investigation and three qualified for human confirmation. The three scripted acceptances had 27 matching field references and no incorrect claim links.

The local cold path measured 1.209 seconds at p50 and 1.527 seconds at p95. These are local OCR and validation measurements. No live Pulse latency or accuracy was measured.

## What I would verify next

The sample is small and the forms share layouts. I would recruit independent synthetic-form authors, add unfamiliar layouts, test deployed permissions with separate identities, and run a budgeted provider pilot before making any operational claim. A deployment decision would also depend on retention, network boundaries, recovery controls and support ownership.
