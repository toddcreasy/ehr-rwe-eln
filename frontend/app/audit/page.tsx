"use client";

import { useEffect, useState } from "react";
import Spinner from "../spinner";
import { ChainHelp, PageHelp, TableHelp, TilesHelp } from "./help";

export type AgentRow = {
  agent: string;
  source: "public" | "local";
  model: string;
  runs: number;
  tokens: number;
  latest_run: string;
};

export type Summary = {
  runs: number;
  first_run: string | null;
  latest_run: string | null;
  tokens: number;
  prompts_cleared: number;
  guardrail_blocked: number;
  errors: number;
  by_agent: AgentRow[];
  chain: { intact: boolean; broken_at: number | null; why?: string };
  public_input_days: number;
};

// What each agent name in audit.run is, in the words the rest of the site uses.
export const AGENTS: Record<string, string> = {
  workbench: "Agent",
  eln_extract: "Lab notebook extraction",
  literature_propose: "Literature proposals",
};

const fmt = (n: number) => n.toLocaleString("en-US");
const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "none yet";

function StatTile({ label, value, note, attention }: { label: string; value: string; note?: string; attention?: boolean }) {
  return (
    <div className="rounded-lg border-[1.5px] border-grid p-4">
      <div className="text-sm text-muted">{label}</div>
      <div className={`mt-1 text-2xl font-semibold ${attention ? "text-attention" : "text-foreground"}`}>{value}</div>
      {note && <div className="mt-1 text-xs text-muted">{note}</div>}
    </div>
  );
}

function ByAgent({ rows }: { rows: AgentRow[] }) {
  return (
    <section data-help className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 font-medium text-foreground">
        Runs by agent <TableHelp />
      </h2>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">No runs recorded yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-muted">
              <tr className="border-b border-line">
                <th className="py-2 pr-4 font-normal">Agent</th>
                <th className="py-2 pr-4 font-normal">Where</th>
                <th className="py-2 pr-4 font-normal">Model</th>
                <th className="py-2 pr-4 text-right font-normal">Runs</th>
                <th className="py-2 pr-4 text-right font-normal">Tokens</th>
                <th className="py-2 text-right font-normal">Latest run</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.agent}-${r.source}-${r.model}`} className="border-b border-line align-top">
                  <td className="py-2 pr-4 text-foreground">{AGENTS[r.agent] ?? r.agent}</td>
                  <td className="py-2 pr-4">{r.source === "public" ? "Public demo" : "Local run"}</td>
                  <td className="py-2 pr-4 font-mono text-xs">{r.model}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{fmt(r.runs)}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{fmt(r.tokens)}</td>
                  <td className="py-2 text-right whitespace-nowrap">{when(r.latest_run)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default function Audit() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/audit/summary")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`audit summary: ${r.status}`))))
      .then(setSummary)
      .catch(() => setError("The audit summary could not be loaded. Try again in a moment."));
  }, []);

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-6 py-12">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold">
          Audit trail <PageHelp />
        </h1>
        <p className="mt-1 text-sm text-muted">
          Every model run on this site, recorded in a hash-chained table. Counts only: no prompt or reply is shown here.
        </p>
      </div>

      {error && <p className="text-sm text-foreground">{error}</p>}
      {!error && summary === null && <Spinner />}

      {summary && (
        <>
          <section data-help className="flex flex-col gap-3">
            <h2 className="flex items-center gap-2 font-medium text-foreground">
              Summary <TilesHelp summary={summary} />
            </h2>
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
              <StatTile label="Runs recorded" value={fmt(summary.runs)} note={`since ${when(summary.first_run)}`} />
              <StatTile label="Tokens" value={fmt(summary.tokens)} note="input, output, and cache" />
              <StatTile
                label="Guardrail blocks"
                value={fmt(summary.guardrail_blocked)}
                note={`${fmt(summary.errors)} ${summary.errors === 1 ? "run" : "runs"} with no final reply`}
              />
              <StatTile label="Latest run" value={when(summary.latest_run)} />
            </div>
          </section>

          <section
            data-help
            className={`flex items-start justify-between gap-4 rounded-lg border-[1.5px] p-4 ${
              summary.chain.intact ? "border-grid" : "border-attention"
            }`}
          >
            <div>
              <div className="font-medium text-foreground">
                {summary.chain.intact ? "Chain intact" : `Chain broken at run ${summary.chain.broken_at}`}
              </div>
              <div className="mt-1 text-sm text-muted">
                {summary.chain.intact
                  ? `All ${fmt(summary.runs)} runs checked just now: each row matches its own fingerprint and links to the one before it.`
                  : summary.chain.why}
              </div>
            </div>
            <ChainHelp summary={summary} />
          </section>

          <ByAgent rows={summary.by_agent} />
        </>
      )}
    </main>
  );
}
