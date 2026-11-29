"""Check the audit trail's hash chain: every row in audit.run, in order.

Usage: uv run python scripts/check_audit_chain.py

Against Aurora, run it through the bastion tunnel (docs/INSTALL.md). Exits 1 at the first row that
was changed, or that follows a removed row. Rows removed from the end of the table can't be
detected this way.
"""

import sys

from ehr_rwe_eln.audit import verify_chain
from ehr_rwe_eln.config import DatabaseSettings


def main() -> None:
    with DatabaseSettings().connect() as con:
        rows = con.execute("SELECT count(*) FROM audit.run").fetchone()[0]
        broken = verify_chain(con)
    if broken:
        run_id, why = broken
        print(f"chain broken at run {run_id}: {why}")
        sys.exit(1)
    print(f"{rows} runs, chain intact")


if __name__ == "__main__":
    main()
