import contextlib
import importlib

import pytest
from fastapi.testclient import TestClient
from psycopg.rows import dict_row

from ehr_rwe_eln.audit import record_run


@pytest.fixture
def client(pg, dq_schema, monkeypatch):
    monkeypatch.setenv("DB_HOST", "localhost")
    monkeypatch.setenv("DB_PASSWORD", "unused")
    main = importlib.reload(importlib.import_module("ehr_rwe_eln.api.main"))

    def connect():
        pg.row_factory = dict_row
        return contextlib.nullcontext(pg)

    monkeypatch.setattr(main.audit, "connect", connect)
    main.audit._chain_cache.update(at=None, broken=None)
    return TestClient(main.app)


def run(pg, agent: str, source: str, tokens: int, guardrail: str | None = None) -> int:
    # The agent stores total_tokens; ELN extraction and literature proposals store the parts.
    usage = (
        {"total_tokens": tokens}
        if agent == "workbench"
        else {"input": tokens - 10, "output": 6, "cache_read": 4, "cache_write": 0}
    )
    return record_run(
        pg,
        agent=agent,
        source=source,
        model="test-model",
        system_prompt="You answer questions.",
        input={"prompt": "a visitor's private question"},
        output={"reply": "an answer"},
        usage=usage,
        guardrail=guardrail,
    )


def test_summary_counts_runs_by_agent_and_checks_the_chain(client, pg):
    run(pg, "workbench", "public", 100)
    run(pg, "workbench", "public", 50, guardrail="input_blocked")
    run(pg, "eln_extract", "local", 30)

    got = client.get("/api/audit/summary").json()

    assert (got["runs"], got["tokens"], got["guardrail_blocked"]) == (3, 180, 1)
    assert got["chain"] == {"intact": True, "broken_at": None}
    assert [(a["agent"], a["source"], a["runs"], a["tokens"]) for a in got["by_agent"]] == [
        ("workbench", "public", 2, 150),
        ("eln_extract", "local", 1, 30),
    ]


def test_summary_never_returns_prompt_or_output_text(client, pg):
    run(pg, "workbench", "public", 100)
    body = client.get("/api/audit/summary").text
    assert "private question" not in body and "an answer" not in body


def test_summary_reports_where_the_chain_breaks(client, pg):
    first = run(pg, "workbench", "public", 100)
    run(pg, "workbench", "public", 100)
    pg.execute("ALTER TABLE audit.run DISABLE TRIGGER run_append_only")
    pg.execute("UPDATE audit.run SET usage = '{\"total_tokens\": 1}' WHERE run_id = %s", [first])
    pg.execute("ALTER TABLE audit.run ENABLE TRIGGER run_append_only")

    chain = client.get("/api/audit/summary").json()["chain"]

    assert chain == {
        "intact": False,
        "broken_at": first,
        "why": "row_hash does not match the row's fields",
    }


def test_summary_of_an_empty_trail(client):
    got = client.get("/api/audit/summary").json()
    assert (got["runs"], got["tokens"], got["first_run"], got["by_agent"]) == (0, 0, None, [])
    assert got["chain"]["intact"]


def test_summary_reruns_the_chain_check_only_after_the_ttl(client, monkeypatch):
    from ehr_rwe_eln.api import audit

    checks = []
    clock = [1000.0]
    monkeypatch.setattr(audit, "verify_chain", lambda con: checks.append(1))
    monkeypatch.setattr(audit.time, "monotonic", lambda: clock[0])

    for _ in range(3):
        client.get("/api/audit/summary")
    assert len(checks) == 1

    clock[0] += audit.CHAIN_TTL_S
    client.get("/api/audit/summary")
    assert len(checks) == 2
