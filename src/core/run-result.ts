/**
 * Reading a headless runner's final result (feature 033, live check of the `claude` runner on Windows). Exit code 0 does
 * not prove a lane did its work: plain `claude -p` exited 0 after every edit was refused. With `--output-format json`
 * Claude Code ends with one JSON object; this reads it for usage (so a token ceiling can be enforced) and for the signs
 * of a failed turn. Pure: the caller passes the captured stdout.
 */

export interface RunnerUsage {
  /** Input plus output tokens over every model the run used; cache reads and writes are not counted. */
  tokens: number;
  inputTokens: number;
  outputTokens: number;
  costUSD?: number;
}

export interface RunnerResult {
  /** Set when the result itself says the turn failed (`is_error`, or a `subtype` other than `success`). */
  failed?: string;
  /** Tools the assistant asked for and was refused, by name, in first-seen order. */
  deniedTools: string[];
  /** Each distinct refusal with what was asked (a command, a path or a pattern), in first-seen order. */
  denials: Denial[];
  usage?: RunnerUsage;
}

export interface Denial {
  tool: string;
  /** The command, file path or search pattern the tool was refused for, shortened; absent when the input has none. */
  detail?: string;
}

type Json = Record<string, unknown>;

const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** The last JSON object in the output: the whole text, else its last line that parses (a banner or warning may precede it). */
function lastJsonObject(stdout: string): Json | undefined {
  const text = stdout.trim();
  if (text === "") return undefined;
  const tryParse = (s: string): Json | undefined => {
    try {
      const v: unknown = JSON.parse(s);
      return isObj(v) ? v : undefined;
    } catch {
      return undefined;
    }
  };
  const whole = tryParse(text);
  if (whole) return whole;
  const lines = text.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i]!.trim();
    if (line.startsWith("{")) {
      const v = tryParse(line);
      if (v) return v;
    }
  }
  return undefined;
}

function readUsage(r: Json): RunnerUsage | undefined {
  // `modelUsage` (per model) is the complete record; `usage` (the last model's) is the fallback.
  if (isObj(r["modelUsage"])) {
    let inputTokens = 0;
    let outputTokens = 0;
    let costUSD = 0;
    let cost = false;
    for (const m of Object.values(r["modelUsage"])) {
      if (!isObj(m)) continue;
      inputTokens += num(m["inputTokens"]);
      outputTokens += num(m["outputTokens"]);
      if (typeof m["costUSD"] === "number") {
        costUSD += m["costUSD"];
        cost = true;
      }
    }
    if (typeof r["total_cost_usd"] === "number") {
      costUSD = r["total_cost_usd"];
      cost = true;
    }
    return { tokens: inputTokens + outputTokens, inputTokens, outputTokens, ...(cost ? { costUSD } : {}) };
  }
  if (isObj(r["usage"])) {
    const inputTokens = num(r["usage"]["input_tokens"]);
    const outputTokens = num(r["usage"]["output_tokens"]);
    const cost = typeof r["total_cost_usd"] === "number" ? { costUSD: r["total_cost_usd"] } : {};
    return { tokens: inputTokens + outputTokens, inputTokens, outputTokens, ...cost };
  }
  return undefined;
}

/**
 * Claude Code's `--output-format json` result. Returns `undefined` when the output holds no result object (an older
 * version, or a crash before the result): the caller then falls back to the exit code and the task list, as before.
 */
export function parseClaudeResult(stdout: string): RunnerResult | undefined {
  const r = lastJsonObject(stdout);
  if (!r || (r["type"] !== undefined && r["type"] !== "result")) return undefined;
  if (r["subtype"] === undefined && r["is_error"] === undefined && r["result"] === undefined) return undefined;
  const deniedTools: string[] = [];
  const denials: Denial[] = [];
  if (Array.isArray(r["permission_denials"])) {
    for (const d of r["permission_denials"]) {
      const name = isObj(d) && typeof d["tool_name"] === "string" ? d["tool_name"] : "unknown tool";
      if (!deniedTools.includes(name)) deniedTools.push(name);
      const detail = isObj(d) ? denialDetail(d["tool_input"]) : undefined;
      if (!denials.some((x) => x.tool === name && x.detail === detail)) denials.push({ tool: name, ...(detail ? { detail } : {}) });
    }
  }
  let failed: string | undefined;
  if (r["is_error"] === true) failed = `the result reports an error${typeof r["subtype"] === "string" ? ` (${r["subtype"]})` : ""}`;
  else if (typeof r["subtype"] === "string" && r["subtype"] !== "success") failed = `the result ended as '${r["subtype"]}', not 'success'`;
  const usage = readUsage(r);
  return { ...(failed ? { failed } : {}), deniedTools, denials, ...(usage ? { usage } : {}) };
}

const DETAIL_MAX = 120;

/**
 * The `codex` runner's result (033 T064, live check on Windows). `codex exec --json` prints one JSON event per line: a
 * finished turn ends with `turn.completed` carrying `usage` (`input_tokens` includes `cached_input_tokens`), a failed one
 * with `turn.failed` (an `error` event may precede it, and the process exits 1). Codex has no per-command refusals to
 * report: its sandbox bounds what a command may write, so `deniedTools` and `denials` stay empty. `undefined` when no
 * event parses (an older CLI, or a crash before the first event): the caller falls back to the exit code and task list.
 */
export function parseCodexResult(stdout: string): RunnerResult | undefined {
  const events: Json[] = [];
  for (const line of stdout.split(/\r?\n/)) {
    const s = line.trim();
    if (!s.startsWith("{")) continue;
    try {
      const v: unknown = JSON.parse(s);
      if (isObj(v) && typeof v["type"] === "string") events.push(v);
    } catch {
      // a banner or a partial line: not an event
    }
  }
  if (events.length === 0) return undefined;
  let inputTokens = 0;
  let outputTokens = 0;
  let turns = 0;
  for (const e of events) {
    if (e["type"] !== "turn.completed" || !isObj(e["usage"])) continue;
    turns += 1;
    inputTokens += Math.max(0, num(e["usage"]["input_tokens"]) - num(e["usage"]["cached_input_tokens"]));
    outputTokens += num(e["usage"]["output_tokens"]);
  }
  let failed: string | undefined;
  // `turn.failed` decides; an `error` event (a retry notice can be one) counts only when no turn completed
  const failure = [...events].reverse().find((e) => e["type"] === "turn.failed") ?? (turns === 0 ? [...events].reverse().find((e) => e["type"] === "error") : undefined);
  if (failure) {
    const message = isObj(failure["error"]) && typeof failure["error"]["message"] === "string" ? failure["error"]["message"] : typeof failure["message"] === "string" ? failure["message"] : undefined;
    failed = `the turn failed${message ? `: ${message.slice(0, DETAIL_MAX)}` : ""}`;
  }
  const usage = turns > 0 ? { tokens: inputTokens + outputTokens, inputTokens, outputTokens } : undefined;
  return { ...(failed ? { failed } : {}), deniedTools: [], denials: [], ...(usage ? { usage } : {}) };
}

/** What a refused tool was asked to do: a shell command, a file path, or a search pattern (with its folder). */
function denialDetail(input: unknown): string | undefined {
  if (!isObj(input)) return undefined;
  const str = (k: string): string | undefined => (typeof input[k] === "string" && input[k] !== "" ? (input[k] as string) : undefined);
  const pattern = str("pattern");
  const raw = str("command") ?? str("file_path") ?? str("notebook_path") ?? (pattern ? `${pattern}${str("path") ? ` in ${str("path")}` : ""}` : str("path"));
  if (!raw) return undefined;
  const one = raw.replace(/\s+/g, " ").trim();
  return one.length > DETAIL_MAX ? `${one.slice(0, DETAIL_MAX - 1)}…` : one;
}

/** The refusals as one line for a lane's reason: `PowerShell (npm run build), Glob (src in E:/x)`; at most 3, then "and N more". */
export function deniedSummary(result: Pick<RunnerResult, "denials" | "deniedTools">): string | undefined {
  const list: Denial[] = result.denials.length > 0 ? result.denials : result.deniedTools.map((tool) => ({ tool }));
  if (list.length === 0) return undefined;
  const shown = list.slice(0, 3).map((d) => (d.detail ? `${d.tool} (${d.detail})` : d.tool));
  return list.length > 3 ? `${shown.join(", ")} and ${list.length - 3} more` : shown.join(", ");
}
