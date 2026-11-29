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
