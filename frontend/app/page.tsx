"use client";

import Link from "next/link";
import { type KeyboardEvent, useRef, useState } from "react";
import Ask from "./ask";
import HomeHelp from "./home-help";
import { MODULES } from "./modules";
import { useLive } from "./shell";

const n = (x: number) => x.toLocaleString("en-US");

export default function Home() {
  const live = useLive();
  const [picked, setPicked] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const m = MODULES[picked];
  const figures = m.figures(live);

  // Arrow keys move between tabs, as the WAI-ARIA tabs pattern expects.
  function onKey(e: KeyboardEvent) {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    const next = (picked + step + MODULES.length) % MODULES.length;
    setPicked(next);
    tabs.current[next]?.focus();
  }

  return (
    // Two columns when the page has room: the intro and the sections on the left, the question
    // box on the right, pinned while the left scrolls. Narrower, they stack in source order:
    // intro, question box, sections. Container queries (@5xl, @2xl) measure the room left after
    // the help panel, which takes 380px from 1100px up; viewport breakpoints would not.
    <main className="@container mx-auto w-full max-w-7xl px-4 py-10 sm:px-6">
      <div className="grid items-start gap-8 @5xl:grid-cols-[minmax(0,1fr)_24rem]">
        <section data-help className="max-w-3xl @5xl:col-start-1 @5xl:row-start-1">
          <p className="text-xs font-medium tracking-wide text-accent uppercase">Synthetic patients only</p>
          <h1 className="mt-2 font-serif text-xl leading-tight font-semibold sm:text-2xl">
            One synthetic population, five ways to turn it into evidence.
            <HomeHelp persons={live.tte ? n(live.tte.persons) : "thousands of"} />
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            RWE Workbench generates {live.tte ? n(live.tte.persons) : "thousands of"} patients with Synthea, loads them into
            the OMOP Common Data Model (the OHDSI standard for observational health data), and runs every analysis on that one copy:
            checking the data, emulating trials, reading lab notebooks, curating genetic variants, and releasing private
            synthetic versions. None of it is real patient data, so every record is open to inspect.
          </p>
        </section>

        <Ask className="@5xl:sticky @5xl:top-6 @5xl:col-start-2 @5xl:row-span-2 @5xl:row-start-1 @5xl:max-h-[calc(100vh-3rem)] @5xl:overflow-y-auto" />

        {/* Five cards across only when this column gives each about 134px or more. */}
        <section className="@container @5xl:col-start-1 @5xl:row-start-2">
          <div role="tablist" aria-label="Sections" onKeyDown={onKey} className="grid grid-cols-2 gap-2 @md:grid-cols-3 @2xl:grid-cols-5">
            {MODULES.map((mod, i) => {
              const active = i === picked;
              const top = mod.figures(live)[0];
              return (
                <button
                  key={mod.key}
                  ref={(el) => {
                    tabs.current[i] = el;
                  }}
                  role="tab"
                  id={`tab-${mod.key}`}
                  aria-selected={active}
                  aria-controls="section-panel"
                  tabIndex={active ? 0 : -1}
                  onClick={() => setPicked(i)}
                  className={`relative flex flex-col items-start rounded-xl border p-3 text-left transition-colors ${
                    active ? "border-accent bg-card shadow-sm" : "border-line bg-card/60 hover:bg-card"
                  }`}
                >
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full border font-mono text-xs ${
                      active ? "border-accent bg-accent text-card" : "border-line bg-card text-muted"
                    }`}
                  >
                    {i + 1}
                  </span>
                  <span className="mt-2 font-serif text-base font-semibold">{mod.verb}</span>
                  <span className="text-xs text-muted">{mod.name}</span>
                  <span className={`mt-2 text-xs leading-snug tabular-nums ${top?.attention ? "text-attention" : "text-muted"}`}>
                    {top ? `${top.value} ${top.label}` : " "}
                  </span>
                </button>
              );
            })}
          </div>

          <div
            role="tabpanel"
            id="section-panel"
            aria-labelledby={`tab-${m.key}`}
            className="mt-3 grid gap-4 rounded-xl border border-line bg-card p-5 @3xl:grid-cols-[1fr_auto]"
          >
            <div className="max-w-2xl">
              <h2 className="font-serif text-lg font-semibold">{m.summary}</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">{m.detail}</p>
              <Link
                href={m.href}
                className="mt-4 inline-flex items-center gap-2 rounded-full bg-accent px-4 py-2 text-sm font-medium text-card hover:opacity-90"
              >
                Open {m.name.toLowerCase()} <span aria-hidden="true">→</span>
              </Link>
            </div>
            {figures.length > 0 && (
              <dl className="grid content-start gap-3 @md:grid-cols-3 @3xl:w-72 @3xl:grid-cols-1">
                {figures.map((f) => (
                  <div
                    key={f.label}
                    className={`rounded-lg border px-3 py-2 ${f.attention ? "border-attention/40 bg-attention-soft" : "border-line"}`}
                  >
                    <dt className="text-xs text-muted">{f.label}</dt>
                    <dd className={`text-lg font-semibold tabular-nums ${f.attention ? "text-attention" : ""}`}>{f.value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
