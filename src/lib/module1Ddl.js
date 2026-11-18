// Module 1 — the PostgreSQL DDL and plpgsql trigger that back the guardrail.
export const MODULE1_DDL = `CREATE TABLE payers (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    timely_filing_days INTEGER NOT NULL CHECK (timely_filing_days > 0),
    contract_terms JSONB NOT NULL DEFAULT '{}'::JSONB
);

CREATE TABLE claims (
    id SERIAL PRIMARY KEY,
    payer_id INTEGER NOT NULL REFERENCES payers(id) ON DELETE RESTRICT,
    patient_id VARCHAR(64) NOT NULL,
    cpt_code VARCHAR(10) NOT NULL,
    icd10_code VARCHAR(10) NOT NULL,
    service_date DATE NOT NULL,
    total_charged NUMERIC(10, 2) NOT NULL CHECK (total_charged >= 0.00),
    total_allowed NUMERIC(10, 2) NOT NULL CHECK (
        total_allowed >= 0.00 AND total_allowed <= total_charged
    ),
    status VARCHAR(32) NOT NULL CHECK (
        status IN ('SUBMITTED', 'DENIED', 'PAID', 'WRITTEN_OFF')
    ),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE clinical_evidence (
    id SERIAL PRIMARY KEY,
    claim_id INTEGER NOT NULL REFERENCES claims(id) ON DELETE RESTRICT,
    document_type VARCHAR(64) NOT NULL,
    verified_quote TEXT NOT NULL CHECK (LENGTH(TRIM(verified_quote)) > 0),
    documented_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE denials (
    id SERIAL PRIMARY KEY,
    claim_id INTEGER NOT NULL REFERENCES claims(id) ON DELETE RESTRICT,
    carc_code VARCHAR(16) NOT NULL,
    at_risk_amount NUMERIC(10, 2) NOT NULL CHECK (at_risk_amount >= 0.00),
    win_probability NUMERIC(5, 2) NOT NULL CHECK (
        win_probability >= 0.00 AND win_probability <= 100.00
    ),
    denial_date DATE NOT NULL DEFAULT CURRENT_DATE,
    status VARCHAR(32) NOT NULL CHECK (
        status IN ('AWAITING_TRIAGE', 'IN_APPEAL', 'RESOLVED', 'UNAPPEALABLE')
    ),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE appeals (
    id SERIAL PRIMARY KEY,
    denial_id INTEGER NOT NULL REFERENCES denials(id) ON DELETE RESTRICT,
    evidence_id INTEGER NOT NULL REFERENCES clinical_evidence(id) ON DELETE RESTRICT,
    ai_draft_text TEXT NOT NULL CHECK (LENGTH(TRIM(ai_draft_text)) > 0),
    final_text TEXT,
    status VARCHAR(32) NOT NULL DEFAULT 'PENDING_REVIEW' CHECK (
        status IN ('PENDING_REVIEW', 'APPROVED', 'REJECTED')
    ),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE activity_log (
    id SERIAL PRIMARY KEY,
    entity_type VARCHAR(50) NOT NULL,
    entity_id INTEGER NOT NULL,
    action VARCHAR(64) NOT NULL,
    payload JSONB NOT NULL DEFAULT '{}'::JSONB,
    performed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE OR REPLACE FUNCTION validate_appeal_submission()
RETURNS TRIGGER AS $$
DECLARE
    v_claim_id INTEGER;
    v_claim_status VARCHAR(32);
    v_denial_date DATE;
    v_filing_limit INTEGER;
    v_evidence_claim_id INTEGER;
BEGIN
    SELECT c.id, c.status, d.denial_date, p.timely_filing_days
    INTO v_claim_id, v_claim_status, v_denial_date, v_filing_limit
    FROM denials d
    JOIN claims c ON d.claim_id = c.id
    JOIN payers p ON c.payer_id = p.id
    WHERE d.id = NEW.denial_id;

    IF v_claim_status IN ('WRITTEN_OFF', 'PAID') THEN
        RAISE EXCEPTION 'Module 1 Guardrail Violation: Cannot appeal claim % in status %', v_claim_id, v_claim_status;
    END IF;

    IF CURRENT_DATE > (v_denial_date + v_filing_limit) THEN
        RAISE EXCEPTION 'Module 1 Guardrail Violation: Timely filing window expired for denial %', NEW.denial_id;
    END IF;

    SELECT claim_id INTO v_evidence_claim_id
    FROM clinical_evidence
    WHERE id = NEW.evidence_id;

    IF v_evidence_claim_id IS DISTINCT FROM v_claim_id THEN
        RAISE EXCEPTION 'Module 1 Guardrail Violation: Evidence % does not belong to claim %', NEW.evidence_id, v_claim_id;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_validate_appeal
    BEFORE INSERT OR UPDATE ON appeals
    FOR EACH ROW
    EXECUTE FUNCTION validate_appeal_submission();

-- ---------------------------------------------------------------------------
-- Why BLOCKED_INVALID_APPEAL lives OUTSIDE this transaction
-- ---------------------------------------------------------------------------
-- The trigger vetoes an invalid appeal with RAISE EXCEPTION. In PostgreSQL that
-- aborts the whole transaction: every row written in it is rolled back. A log
-- INSERT issued by the trigger, or by anything else inside the same
-- transaction, is therefore discarded in exactly the case that matters — the
-- attempt that was blocked. A trigger cannot both reject the write and leave
-- proof behind.
--
-- So the block is logged BEFORE the attempt, in its own committed transaction,
-- by the application layer (validateAppealSubmission):
--
--   -- transaction B: committed on its own, survives any rollback
--   INSERT INTO activity_log (entity_type, entity_id, action, payload)
--   VALUES ('appeal', :denial_id, 'BLOCKED_INVALID_APPEAL', :rule_payload);
--   COMMIT;
--
--   -- transaction A: the attempt
--   BEGIN;
--     INSERT INTO appeals (...) VALUES (...);   -- trigger raises, A rolls back
--   ROLLBACK;                                   -- A only, B is already durable
--
-- Ordering is the guardrail: the audit row is durable before the rejected write
-- is even attempted, so a blocked appeal can never disappear from the trail.`;

// Shown on the architecture page next to the DDL, not part of the copyable schema.
export const MODULE1_TRANSACTION_NOTE = `INSERT INTO activity_log (entity_type, entity_id, action, payload)
VALUES ('appeal', :denial_id, 'BLOCKED_INVALID_APPEAL', :rule_payload);
-- transaction B commits here, on its own

BEGIN;
  INSERT INTO appeals (denial_id, evidence_id, ai_draft_text, ...);
  -- trg_validate_appeal raises: this statement and transaction A roll back
ROLLBACK;  -- A only; the audit row above is already durable`;