"""audit: one hash-chained row per model run, for an audit trail shaped like 21 CFR Part 11

Revision ID: 023
Revises: 022
Create Date: 2026-11-29
"""

from collections.abc import Sequence

from alembic import op

revision: str = "023"
down_revision: str | Sequence[str] | None = "022"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("CREATE SCHEMA audit")
    # One row per model run (an /api/agent tool loop, an ELN extraction, a literature proposal).
    # row_hash covers every column but input and output, which it covers through their hashes, and
    # includes the previous row's hash, so editing or removing an earlier row breaks the chain
    # (ehr_rwe_eln/audit.py, scripts/check_audit_chain.py). input can be cleared later (public
    # prompts after 30 days) without breaking it. system_prompt_sha256 names the prompt version;
    # code_version the git commit when known.
    op.execute("""
        CREATE TABLE audit.run (
            run_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            created_at timestamptz NOT NULL,
            agent text NOT NULL,
            source text NOT NULL CHECK (source IN ('public', 'local')),
            model text NOT NULL,
            code_version text,
            system_prompt_sha256 text NOT NULL,
            input jsonb,
            input_sha256 text NOT NULL,
            output jsonb,
            output_sha256 text NOT NULL,
            tool_calls jsonb NOT NULL,
            guardrail text,
            usage jsonb NOT NULL,
            error text,
            prev_hash text NOT NULL,
            row_hash text NOT NULL UNIQUE
        )
    """)
    # Append only, whoever is connected: no deletes, no truncate, and an update may only clear
    # input.
    op.execute("""
        CREATE FUNCTION audit.run_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            IF TG_OP IN ('DELETE', 'TRUNCATE') THEN
                RAISE EXCEPTION 'audit.run is append only';
            END IF;
            IF NEW.input IS NOT NULL OR (to_jsonb(NEW) - 'input') <> (to_jsonb(OLD) - 'input') THEN
                RAISE EXCEPTION 'audit.run rows change only by clearing input';
            END IF;
            RETURN NEW;
        END
        $$
    """)
    op.execute("""
        CREATE TRIGGER run_append_only BEFORE UPDATE OR DELETE ON audit.run
        FOR EACH ROW EXECUTE FUNCTION audit.run_append_only()
    """)
    op.execute("""
        CREATE TRIGGER run_no_truncate BEFORE TRUNCATE ON audit.run
        FOR EACH STATEMENT EXECUTE FUNCTION audit.run_append_only()
    """)
    # The app (migration 019) reads and appends, and clears input; nothing else.
    op.execute("GRANT USAGE ON SCHEMA audit TO app")
    op.execute("GRANT SELECT, INSERT ON audit.run TO app")
    op.execute("GRANT UPDATE (input) ON audit.run TO app")
    # The run that proposed each literature claim, so a curator decision (which accepts
    # proposals) traces back to the model call behind it. Null for proposals stored before this.
    op.execute("ALTER TABLE curation.proposal ADD COLUMN audit_run_id bigint REFERENCES audit.run")


def downgrade() -> None:
    op.execute("ALTER TABLE curation.proposal DROP COLUMN audit_run_id")
    op.execute("DROP SCHEMA audit CASCADE")
