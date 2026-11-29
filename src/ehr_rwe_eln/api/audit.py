"""The audit trail's summary for the /audit/ page: counts, tokens, and whether the chain checks.

Public: no sign-in. It returns no prompt, output, or tool input, only counts, so a visitor's text
never reaches another visitor.
"""

from contextlib import AbstractContextManager

import psycopg
from fastapi import APIRouter
from psycopg.rows import dict_row

from ehr_rwe_eln.audit import PUBLIC_INPUT_DAYS, verify_chain
from ehr_rwe_eln.config import DB_CONNECT_TIMEOUT_S, DatabaseSettings

router = APIRouter(prefix="/audit")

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


@router.get("/summary")
def summary() -> dict:
    """Walks the whole chain on each request; fine at this table's size."""
    with connect() as con:
        totals = con.execute(TOTALS_SQL).fetchone()
        by_agent = con.execute(BY_AGENT_SQL).fetchall()
        broken = verify_chain(con)
    chain = {"intact": broken is None, "broken_at": broken[0] if broken else None}
    if broken:
        chain["why"] = broken[1]
    return {
        **totals,
        "by_agent": by_agent,
        "chain": chain,
        "public_input_days": PUBLIC_INPUT_DAYS,
    }
