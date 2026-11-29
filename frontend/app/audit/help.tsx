import { Help, Term } from "../help";
import { AGENTS, type Summary } from "./summary";

// Help notes for the audit trail page. Facts come from src/ehr_rwe_eln/audit.py and migration 023;
// the counts come from the summary on screen.

const fmt = (n: number) => n.toLocaleString("en-US");

const Head = ({ children }: { children: React.ReactNode }) => (
  <h3 className="mt-1 text-xs font-semibold tracking-wide text-foreground uppercase">{children}</h3>
);

export function PageHelp() {
  return (
    <Help page title="Audit trail">
      <Head>Why keep one</Head>
      <p>
        Claude&apos;s output doesn&apos;t only appear on screen here. Lab notebook extraction writes specimens and lab
        results into the <Term t="OMOP" /> tables, and literature proposals feed the evidence a curator weighs when
        classifying a variant. When a value looks wrong later, the first question is what the model was given and what it
        said.
      </p>
      <p>
        Evidence from health records sent to the <Term t="FDA" /> has to be traceable the same way: who did what, when,
        with which tool. This table is that record for every model run on the site.
      </p>

      <Head>What each run records</Head>
      <p>
        The agent that ran, the model, a <Term t="SHA-256" /> fingerprint of the system prompt (so a prompt change shows
        up), the git commit when known, the input, every tool call with what it passed, the output, the guardrail&apos;s
        result, and the tokens billed.
      </p>

      <Head>What it is not</Head>
      <p>
        The records follow the shape of <Term t="CFR">21 CFR Part 11</Term>, the FDA&apos;s rule for electronic records,
        but they are not compliant with it. Part 11 ties each signature to one verified person, and this site has no
        sign-in: a curator&apos;s name is whatever they typed. The data is synthetic and the site is a demonstration.
      </p>

      <Head>What this page shows</Head>
      <p>
        Counts only. Prompts and replies stay in the database, so one visitor&apos;s question is never shown to another.
      </p>
    </Help>
  );
}

export function TilesHelp({ summary }: { summary: Summary }) {
  return (
    <Help title="The summary tiles">
      <p>
        <strong>Runs recorded</strong>: {fmt(summary.runs)}. One row per model run: an agent answer, a notebook
        extraction, or one variant&apos;s literature proposals. An agent answer can take several model calls (one per
        tool round); it is still one run.
      </p>
      <p>
        <strong>Tokens</strong>: {fmt(summary.tokens)}, counting input, output, and prompt cache reads and writes. The
        agent&apos;s daily limit counts the same way.
      </p>
      <p>
        <strong>Guardrail blocks</strong>: {fmt(summary.guardrail_blocked)}. Runs where the Amazon Bedrock Guardrail
        stopped the visitor&apos;s question or replaced the model&apos;s reply. Runs with no final reply,{" "}
        {fmt(summary.errors)} here, hit the cap on model calls or failed to extract.
      </p>
      <p>
        <strong>Public prompts</strong>: what visitors type is kept for {summary.public_input_days} days, then cleared
        while its fingerprint stays. {fmt(summary.prompts_cleared)} cleared so far. Clearing runs when the agent is used,
        so a quiet spell can leave older text in place a little longer.
      </p>
    </Help>
  );
}

export function ChainHelp({ summary }: { summary: Summary }) {
  return (
    <Help title="The hash chain">
      <p>
        Each row stores a fingerprint, a <Term t="SHA-256" /> hash, of its own fields plus the fingerprint of the row before
        it. Change anything in an old row and its fingerprint no longer matches; remove a row from the middle and the next
        one no longer links. The check reruns every row, at most once every five minutes.
      </p>
      <p>
        {summary.chain.intact
          ? `It passed: all ${fmt(summary.runs)} rows match and link.`
          : `It failed at run ${summary.chain.broken_at}: ${summary.chain.why}.`}
      </p>
      <p>
        The database also refuses changes outright: no row can be deleted, and the only allowed edit is clearing a public
        prompt&apos;s text. The fingerprint covers the prompt through its own hash, so clearing it doesn&apos;t break the
        chain.
      </p>
      <p>
        A chain can&apos;t vouch for rows after its end, so removing the newest rows wouldn&apos;t show here.
      </p>
    </Help>
  );
}

export function TableHelp() {
  return (
    <Help title="Runs by agent">
      <p>One line for each agent, where it ran, and model.</p>
      <ul className="list-disc pl-5">
        <li>
          <strong>{AGENTS.workbench}</strong>: the agent that answers questions about the data at{" "}
          <code>/api/agent</code>, with read-only tools for concept counts and the latest results. Public demo runs come
          from callers of that address.
        </li>
        <li>
          <strong>{AGENTS.eln_extract}</strong>: Claude reading one <Term t="ELN" /> entry into typed samples and
          results. Runs locally, by script.
        </li>
        <li>
          <strong>{AGENTS.literature_propose}</strong>: Claude proposing <Term t="ACMG/AMP" /> evidence for one variant
          from papers that name it. Each proposal links to its run, so a curator&apos;s decision traces back to the model
          call behind it.
        </li>
      </ul>
      <p>
        A new model shows up as a new line, so a model change is easy to spot.
      </p>
    </Help>
  );
}
