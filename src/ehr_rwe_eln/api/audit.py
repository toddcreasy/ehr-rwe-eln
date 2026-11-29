"""The audit trail's summary for the /audit/ page: counts, tokens, and whether the chain checks.

Public: no sign-in. It returns no prompt, output, or tool input, only counts, so a visitor's text
never reaches another visitor.
"""

import threading
import time
from contextlib import AbstractContextManager

import psycopg
from fastapi import APIRouter
from psycopg.rows import dict_row

from ehr_rwe_eln.audit import PUBLIC_INPUT_DAYS, verify_chain
from ehr_rwe_eln.config import DB_CONNECT_TIMEOUT_S, DatabaseSettings

router = APIRouter(prefix="/audit")

# The chain check hashes every row, so its cost grows with the table and the route is public. One
# check per process per CHAIN_TTL_S bounds that cost whatever the request rate. The counts stay live.
CHAIN_TTL_S = 300
_chain_lock = threading.Lock()
_chain_cache: dict = {"at": None, "broken": None}

# Each run's tokens: /api/agent stores total_tokens; ELN extraction and literature proposals store
# the four parts.
RUNS = """
WITH r AS (
    SELECT *, coalesce((usage->>'total_tokens')::bigint,
        coalesce((usage->>'input')::bigint, 0) + coalesce((usage->>'output')::bigint, 0)
        + coalesce((usage->>'cache_read')::bigint, 0)
        + coalesce((usage->>'cache_write')::bigint, 0)) AS tokens
    FROM audit.run
)
"""
TOTALS_SQL = (
    RUNS
    + """
SELECT count(*) AS runs,
    min(created_at) AS first_run,
    max(created_at) AS latest_run,
    coalesce(sum(tokens), 0)::bigint AS tokens,
    count(*) FILTER (WHERE source = 'public' AND input IS NULL) AS prompts_cleared,
    count(*) FILTER (WHERE guardrail IS NOT NULL) AS guardrail_blocked,
    count(*) FILTER (WHERE error IS NOT NULL) AS errors
FROM r
"""
)
BY_AGENT_SQL = (
    RUNS
    + """
SELECT agent, source, model, count(*) AS runs,
    coalesce(sum(tokens), 0)::bigint AS tokens,
    max(created_at) AS latest_run
FROM r
GROUP BY agent, source, model
ORDER BY runs DESC, agent
"""
)


def connect() -> AbstractContextManager[psycopg.Connection]:
    return DatabaseSettings().connect(connect_timeout=DB_CONNECT_TIMEOUT_S, row_factory=dict_row)


def chain_broken(con: psycopg.Connection) -> tuple[int, str] | None:
    """verify_chain, rerun at most once every CHAIN_TTL_S. Requests that arrive during a check wait
    for it and share its answer."""
    with _chain_lock:
        now = time.monotonic()
        if _chain_cache["at"] is None or now - _chain_cache["at"] >= CHAIN_TTL_S:
            _chain_cache["broken"] = verify_chain(con)
            _chain_cache["at"] = now
        return _chain_cache["broken"]


@router.get("/summary")
def summary() -> dict:
    """Counts are live; the chain check is at most CHAIN_TTL_S old."""
    with connect() as con:
        totals = con.execute(TOTALS_SQL).fetchone()
        by_agent = con.execute(BY_AGENT_SQL).fetchall()
        broken = chain_broken(con)
    chain = {"intact": broken is None, "broken_at": broken[0] if broken else None}
    if broken:
        chain["why"] = broken[1]
    return {
        **totals,
        "by_agent": by_agent,
        "chain": chain,
        "public_input_days": PUBLIC_INPUT_DAYS,
    }
