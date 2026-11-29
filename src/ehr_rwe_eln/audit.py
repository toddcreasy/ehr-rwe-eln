"""The audit trail for model runs: one row in audit.run per run (migration 023), hash-chained.

Each row's hash covers its fields and the previous row's hash, so an edit to any earlier row, or
a row removed from the middle, shows up in verify_chain. Removing the newest rows does not: a
chain can't vouch for rows after its end. Input and output enter the hash through their own
hashes, so a public prompt can be cleared after PUBLIC_INPUT_DAYS and the chain still checks.

The records follow the shape of 21 CFR Part 11 (who, what, when, which model and prompt), but the
app has no sign-in, so names are what people typed. Not Part 11 compliant, and not claimed to be.
"""

import hashlib
import json
from collections.abc import Iterable
from datetime import UTC, datetime

import psycopg
from psycopg.types.json import Jsonb

from ehr_rwe_eln.synth.release import code_version

GENESIS = "0" * 64
PUBLIC_INPUT_DAYS = 30
# Held for the inserting transaction, so concurrent runs chain one after another.
LOCK_KEY = 7_302_023

CHAINED = (
    "created_at",
    "agent",
    "source",
    "model",
    "code_version",
    "system_prompt_sha256",
    "input_sha256",
    "output_sha256",
    "tool_calls",
    "guardrail",
    "usage",
    "error",
    "prev_hash",
)

CHAIN = """
SELECT run_id, input, output, row_hash, created_at, agent, source, model, code_version,
    system_prompt_sha256, input_sha256, output_sha256, tool_calls, guardrail, usage, error,
    prev_hash
FROM audit.run ORDER BY run_id
"""

INSERT = """
INSERT INTO audit.run (created_at, agent, source, model, code_version, system_prompt_sha256,
    input, input_sha256, output, output_sha256, tool_calls, guardrail, usage, error, prev_hash,
    row_hash)
VALUES (%(created_at)s, %(agent)s, %(source)s, %(model)s, %(code_version)s,
    %(system_prompt_sha256)s, %(input)s, %(input_sha256)s, %(output)s, %(output_sha256)s,
    %(tool_calls)s, %(guardrail)s, %(usage)s, %(error)s, %(prev_hash)s, %(row_hash)s)
RETURNING run_id
"""


def sha256_text(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()


def sha256_json(value) -> str:
    return sha256_text(json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False))


def row_hash(row: dict) -> str:
    fields = {k: row[k] for k in CHAINED}
    fields["created_at"] = row["created_at"].astimezone(UTC).isoformat()
    return sha256_json(fields)


def record_run(
    con: psycopg.Connection,
    *,
    agent: str,
    source: str,
    model: str,
    system_prompt: str,
    input: dict,
    output: dict | None,
    usage: dict,
    tool_calls: Iterable[dict] = (),
    guardrail: str | None = None,
    error: str | None = None,
) -> int:
    """Append one run and return its run_id. Values must be JSON types (model_dump(mode="json")).
    The caller commits; until then the chain lock is held."""
    con.execute("SELECT pg_advisory_xact_lock(%s)", [LOCK_KEY])
    last = con.execute("SELECT row_hash FROM audit.run ORDER BY run_id DESC LIMIT 1").fetchone()
    row = {
        "created_at": datetime.now(UTC),
        "agent": agent,
        "source": source,
        "model": model,
        "code_version": code_version(),
        "system_prompt_sha256": sha256_text(system_prompt),
        "input_sha256": sha256_json(input),
        "output_sha256": sha256_json(output),
        "tool_calls": list(tool_calls),
        "guardrail": guardrail,
        "usage": usage,
        "error": error,
        "prev_hash": last[0] if last else GENESIS,
    }
    row["row_hash"] = row_hash(row)
    params = row | {
        "input": Jsonb(input),
        "output": Jsonb(output),
        "tool_calls": Jsonb(row["tool_calls"]),
        "usage": Jsonb(usage),
    }
    return con.execute(INSERT, params).fetchone()[0]


def verify_chain(con: psycopg.Connection) -> tuple[int, str] | None:
    """The first run that breaks the chain and why, or None when every row checks out."""
    cur = con.execute(CHAIN)
    columns = [c.name for c in cur.description]
    expected_prev = GENESIS
    for values in cur:
        row = dict(zip(columns, values, strict=True))
        if row["prev_hash"] != expected_prev:
            return row["run_id"], "prev_hash does not match the row before it"
        if row_hash(row) != row["row_hash"]:
            return row["run_id"], "row_hash does not match the row's fields"
        if row["input"] is not None and sha256_json(row["input"]) != row["input_sha256"]:
            return row["run_id"], "input does not match input_sha256"
        if sha256_json(row["output"]) != row["output_sha256"]:
            return row["run_id"], "output does not match output_sha256"
        expected_prev = row["row_hash"]
    return None


def clear_old_public_inputs(con: psycopg.Connection, days: int = PUBLIC_INPUT_DAYS) -> int:
    """Clear the text of public prompts older than days; their hashes stay. Returns rows cleared."""
    return con.execute(
        "UPDATE audit.run SET input = NULL WHERE source = 'public' AND input IS NOT NULL"
        " AND created_at < now() - make_interval(days => %s)",
        [days],
    ).rowcount
