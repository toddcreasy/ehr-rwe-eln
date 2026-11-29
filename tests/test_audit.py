import psycopg
import pytest

from ehr_rwe_eln.audit import GENESIS, clear_old_public_inputs, record_run, verify_chain


def run(pg, source="local", prompt="How many people have hypertension?") -> int:
    return record_run(
        pg,
        agent="workbench",
        source=source,
        model="test-model",
        system_prompt="You answer questions.",
        input={"prompt": prompt},
        output={"reply": "8,612 people.", "share": 0.367},
        usage={"total_tokens": 125, "tools_called": ["omop_concept_count"]},
        tool_calls=[{"name": "omop_concept_count", "input": {"concept_id": 320128}}],
    )


@pytest.fixture
def chain(pg, dq_schema):
    """Three runs, after whatever the test database already holds."""
    return [run(pg), run(pg, "public"), run(pg)]


def tamper(pg, sql: str, params: list) -> None:
    """Change audit.run the way only the table's owner could: with the trigger off."""
    pg.execute("ALTER TABLE audit.run DISABLE TRIGGER run_append_only")
    pg.execute(sql, params)
    pg.execute("ALTER TABLE audit.run ENABLE TRIGGER run_append_only")


def test_each_run_chains_to_the_one_before(pg, chain):
    rows = pg.execute(
        "SELECT run_id, prev_hash, row_hash FROM audit.run ORDER BY run_id"
    ).fetchall()
    assert rows[0][1] == GENESIS
    for before, after in zip(rows, rows[1:], strict=False):
        assert after[1] == before[2]
    assert verify_chain(pg) is None


def test_an_edited_row_breaks_the_chain(pg, chain):
    tamper(pg, "UPDATE audit.run SET usage = '{\"total_tokens\": 1}' WHERE run_id = %s", [chain[1]])
    assert verify_chain(pg) == (chain[1], "row_hash does not match the row's fields")


def test_an_edited_output_breaks_the_chain(pg, chain):
    tamper(pg, 'UPDATE audit.run SET output = \'{"reply": "9"}\' WHERE run_id = %s', [chain[0]])
    assert verify_chain(pg) == (chain[0], "output does not match output_sha256")


def test_a_removed_row_breaks_the_chain_at_the_next(pg, chain):
    tamper(pg, "DELETE FROM audit.run WHERE run_id = %s", [chain[1]])
    assert verify_chain(pg) == (chain[2], "prev_hash does not match the row before it")


@pytest.mark.parametrize(
    "sql",
    [
        "UPDATE audit.run SET model = 'other' WHERE run_id = %s",
        'UPDATE audit.run SET input = \'{"prompt": "edited"}\' WHERE run_id = %s',
        "DELETE FROM audit.run WHERE run_id = %s",
    ],
    ids=["update", "edit-input", "delete"],
)
def test_the_table_refuses_changes_other_than_clearing_input(pg, chain, sql):
    pg.execute("SAVEPOINT refused")
    with pytest.raises(psycopg.errors.RaiseException):
        pg.execute(sql, [chain[0]])
    pg.execute("ROLLBACK TO SAVEPOINT refused")


def test_clearing_old_public_prompts_keeps_local_ones_and_the_chain(pg, chain):
    # days=-1 makes every run count as old, since they were all written just now.
    assert clear_old_public_inputs(pg, days=-1) >= 1
    inputs = dict(
        pg.execute("SELECT run_id, input FROM audit.run WHERE run_id = ANY(%s)", [chain]).fetchall()
    )
    assert inputs[chain[1]] is None
    assert inputs[chain[0]] == {"prompt": "How many people have hypertension?"}
    assert verify_chain(pg) is None


def test_recent_public_prompts_are_kept(pg, chain):
    clear_old_public_inputs(pg)
    assert pg.execute("SELECT input FROM audit.run WHERE run_id = %s", [chain[1]]).fetchone()[0]
