"use client";

import { type FormEvent, type ReactNode, useCallback, useEffect, useState } from "react";
import { Help, Term } from "./help";
import Spinner from "./spinner";

// The home page's question box: one question, one answer from the agent at /api/agent, with the
// lookups behind it. Bounded by the same limits as the API: a daily token allowance and 10
// questions an hour per address, checked on the server.

type ToolCall = { name: string; input: Record<string, unknown> };
type Answer = { reply: string; tools: ToolCall[]; tokens: number };
type Usage = { limit: number; used: number; remaining: number; resets_at: string };

const MAX_LENGTH = 4000;
const EXAMPLES = [
  "How many people have essential hypertension?",
  "What did the trial emulation of lisinopril versus amlodipine find?",
  "How many data quality checks failed in the latest run?",
];

const fmt = (n: number) => n.toLocaleString("en-US");

// The agent writes **bold** for the key number; everything else stays plain text.
function withBold(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? (
      <strong key={i} className="font-semibold text-foreground">
        {part.slice(2, -2)}
      </strong>
    ) : (
      part
    ),
  );
}

// What each tool call looked up, in plain words.
function describe(call: ToolCall): string {
  const i = call.input;
  switch (call.name) {
    case "omop_concept_search":
      return `Searched concepts for "${i.text}"${i.domain ? ` in ${i.domain}` : ""}`;
    case "omop_concept_count":
      return `Counted people with concept ${i.concept_id} and its descendants`;
    case "tte_results_get":
      return i.protocol ? `Read the trial emulation results for ${i.protocol}` : "Read the trial emulation results";
    case "dq_results_get":
      return `Read the latest data quality run${i.table ? ` for ${i.table}` : ""}${i.category ? `, ${i.category} checks` : ""}`;
    default:
      return call.name;
  }
}

function AskHelp() {
  return (
    <Help title="Ask the data">
      <p>
        Claude, the <Term t="LLM" /> behind every model step here, answers questions about the synthetic data. It
        can&apos;t see the tables directly. It has four read-only tools: search concepts and count the people with each,
        read the latest trial emulation results, and read the latest data quality run. Every number in an answer comes
        from one of them, and the lookups are listed under the answer so you can check it.
      </p>
      <p>
        <strong>What it can&apos;t do.</strong> It counts one <Term t="concept" /> at a time, so it can&apos;t count
        people with two conditions together, and it never shows individual patients. Counts under 11 are suppressed
        and shown as &quot;fewer than 11&quot;. It won&apos;t give medical advice: the patients are synthetic and this
        is a research demonstration.
      </p>
      <p>
        <strong>Limits.</strong> The site has no sign-in, so the server caps it: a daily token allowance shared by every
        visitor, which resets at midnight US Eastern, and 10 questions an hour from one address. An Amazon Bedrock
        Guardrail screens each question and answer.
      </p>
      <p>
        <strong>What is kept.</strong> Each question and answer is recorded in the audit trail, linked in the footer. The
        question&apos;s text is cleared after 30 days. Don&apos;t type anything personal.
      </p>
    </Help>
  );
}

export default function Ask({ className = "" }: { className?: string }) {
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [usage, setUsage] = useState<Usage | null>(null);

  const loadUsage = useCallback(() => {
    fetch("/api/usage")
      .then((r) => (r.ok ? r.json() : null))
      .then(setUsage)
      .catch(() => setUsage(null));
  }, []);
  useEffect(loadUsage, [loadUsage]);

  // Today's allowance is gone: nothing is sent, whichever way the question was asked, since the
  // server would refuse it and still count it against the visitor's hourly questions.
  const out = usage !== null && usage.remaining <= 0;

  async function ask(text: string) {
    const prompt = text.trim();
    if (!prompt || busy || out) return;
    setBusy(true);
    setError("");
    setAnswer(null);
    setAsked(prompt);
    try {
      const r = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt }),
      });
      const body = await r.json().catch(() => null);
      if (!r.ok) {
        // 429 and 503 carry a sentence for the visitor; anything else gets a general one.
        setError(typeof body?.detail === "string" ? body.detail : "The agent couldn't answer just now. Try again in a moment.");
      } else {
        setAnswer({ reply: body.output.reply, tools: body.tool_calls ?? [], tokens: body.usage.total_tokens });
      }
    } catch {
      setError("The agent couldn't be reached. Try again in a moment.");
    } finally {
      setBusy(false);
      loadUsage();
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    ask(question);
  }

  return (
    <section data-help aria-labelledby="ask-heading" className={`rounded-2xl border border-line bg-card p-6 ${className}`}>
      <h2 id="ask-heading" className="flex items-center gap-2 font-serif text-2xl font-semibold">
        Ask the data <AskHelp />
      </h2>
      <p className="mt-2 text-muted">
        Ask Claude about the synthetic population: how many people have a condition or took a drug, what a trial emulation
        found, how the data quality checks went.
      </p>

      <form onSubmit={onSubmit} className="mt-4 flex flex-col gap-3">
        <label htmlFor="ask-input" className="sr-only">
          Your question
        </label>
        <textarea
          id="ask-input"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            // Enter while an input method (Japanese, Chinese, Korean) is composing picks a word;
            // it doesn't send.
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
              e.preventDefault();
              ask(question);
            }
          }}
          maxLength={MAX_LENGTH}
          disabled={out}
          rows={3}
          placeholder="How many people were prescribed metformin?"
          className="w-full resize-y rounded-xl border border-line bg-transparent px-4 py-3 text-foreground placeholder:text-muted focus:border-accent focus:outline-none"
        />
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={busy || out || !question.trim()}
            className="rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-card hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? "Asking..." : "Ask"}
          </button>
          {usage && (
            <span className="text-sm text-muted tabular-nums">
              {out
                ? "Today's allowance is used up; it resets at midnight US Eastern."
                : `${fmt(usage.remaining)} of ${fmt(usage.limit)} tokens left today, shared by every visitor`}
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {EXAMPLES.map((q) => (
            <button
              key={q}
              type="button"
              disabled={busy || out}
              onClick={() => {
                setQuestion(q);
                ask(q);
              }}
              className="rounded-full border border-line px-3 py-1 text-sm text-muted hover:border-accent hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted">
          Questions and answers are kept in the audit trail; question text is cleared after 30 days. Don&apos;t type anything
          personal.
        </p>
      </form>

      {(busy || answer || error) && (
        <div aria-live="polite" className="mt-6 border-t border-line pt-5">
          {asked && <p className="text-sm text-muted">You asked: {asked}</p>}
          {busy && (
            <div className="mt-3">
              <Spinner label="Looking it up. This can take up to 30 seconds" />
            </div>
          )}
          {error && <p className="mt-3 text-foreground">{error}</p>}
          {answer && (
            <>
              <p className="mt-3 leading-relaxed text-foreground">{withBold(answer.reply)}</p>
              <div className="mt-4 text-sm text-muted">
                {answer.tools.length > 0 ? (
                  <>
                    <div className="font-medium text-foreground">What it looked up</div>
                    <ol className="mt-1 list-decimal pl-5">
                      {answer.tools.map((t, i) => (
                        <li key={i}>{describe(t)}</li>
                      ))}
                    </ol>
                  </>
                ) : (
                  <div>Answered without looking anything up.</div>
                )}
                <div className="mt-2 tabular-nums">{fmt(answer.tokens)} tokens</div>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
