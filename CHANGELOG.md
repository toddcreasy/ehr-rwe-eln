# Changelog

What changed in each release of RWE Workbench, newest first. A release is a `vX.Y.Z` tag on `main` with a GitHub release; [Deploy the app](infra/terraform/README.md#deploy-the-app) says how one is cut. Merged work waiting for the next release is under Unreleased. Everything before `v0.1.0` was deployed from `main` without tags; [How it got here](docs/HISTORY.md) covers it.

## Unreleased

## v0.4.0 (2026-11-29)

Ask the data from the home page, and see the audit trail.

### Added

- An "Ask the data" box on the home page: ask Claude about the synthetic population and see what it looked up for each answer, within the same daily and hourly limits as the API (#91).
- An audit trail page, linked from the footer: run and token counts by agent and model, guardrail blocks, and whether the hash chain checks, from `/api/audit/summary`. Counts only, no prompts or replies (#90).

### Changed

- The agent answers with the concept a question names, not a related one with more people, and calls "X due to Y" concepts complications rather than broader ones. A golden-set case checks type 2 diabetes (1,718 people), which used to come back as its complications (3,813) (#91).
- `/api/agent` returns the run's tool calls with its answer (#91).
- The home page splits into two columns when there is room, with the question box beside the sections, and its type and section cards are smaller, all five on one row (#91).
- The "?" help buttons are smaller beside large headings (#91).

## v0.3.0 (2026-11-29)

An audit trail for every model run, and a budget that counts spend.

### Added

- Every model run (the agent, ELN extraction, and literature proposals) is recorded in an append-only, hash-chained audit table: model, prompt version, input, tool calls, output, guardrail result, and tokens. `scripts/check_audit_chain.py` finds an edited or removed row. Each literature proposal points at the run that made it, so a curator decision traces back to its model call. Public prompts are cleared after 30 days. Shaped like FDA 21 CFR Part 11, not compliant: curator names are typed, with no sign-in (#88).

### Fixed

- The monthly budget now counts spend. Its tag filter was the literal string `user:project${local.name}`, which matched no resource, so it tracked $0 and never alerted.
- The secret scan catches all-caps secrets, which used to pass as an environment variable's name, and usernames under prefixed, dotted, or hyphenated keys (`POSTGRES_USER`, `spring.datasource.username`, `db-user`) or left unquoted in config files.
- The secret scan catches a username and password joined by a colon after a flag or key that takes credentials (`--proxy-user <name>:<password>`, `basic_auth: <name>:<password>`).

## v0.2.0 (2026-11-25)

The app at its own name, https://rwe-workbench.pilotbio.io, and a footer that names the release.

### Added

- This changelog, linked from the README; the version-bump pull request moves Unreleased under the new version (#77).
- The README links the live demo (#79).
- The app at its own name, https://rwe-workbench.pilotbio.io, through CloudFront. The per-address agent limit and the visitor log still see each visitor's own address (#81).

### Changed

- The deploy runbook deploys releases: a `vX.Y.Z` tag and a GitHub release, the image built from the tag, and rollback to the image tag recorded in the previous release's notes (#76).
- The footer names the release ("Release Version 0.2.0") and shows its date without the time (#84).

## v0.1.0 (2026-11-24)

First tagged release, with help for visitors on every page. Image `e2ce8d8`.

### Added

- A "?" beside each page title, figure, and table explains that part of the page in a panel docked at the right. With help on, the panel opens on the page's own note at the start of a visit, follows to each page, and closes from its X or the header help switch (#71, #72, #73).
- Acronyms in the notes are glossary terms: hover, focus, or tap shows the full name and a short definition, and each note lists its terms at the end (#73, #75).
- A one-time hint on a first visit points at the help switch (#74).
- The footer shows the release date in the visitor's timezone (#71).

### Changed

- The header and section tabs stay at the top while the page scrolls (#73).
- Each "?" is sized to the text beside it, with a 24px tap area (#74).
- The lab notebook subtitle no longer implies the page shows the OMOP and FHIR writes (#72).

### Fixed

- Variant curation: the "differ from panel" filter compared class spellings; it now compares the three agreement tiers. The public demo says up front that decisions are off (#71).
- Synthetic data: the noise-floor wording, the AWS commands in empty states, and readable spec headings (#71).
- Trial emulation: "not estimable" wording covers models that fail to converge; the module doc has the right negative control counts and the current estimates (#71).
- Data quality: shows DQD 2.9.1, the version installed (#71).
