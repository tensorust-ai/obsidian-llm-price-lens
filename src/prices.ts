// Price table logic: no Obsidian imports, so it can be tested on its own.

export const PRICES_URL = "https://raw.githubusercontent.com/Mattbusel/llm-prices/main/prices.json";
export const PRO_URL = "https://prices.tensorust.com/";
const FIRST_PARTY = ["anthropic", "openai", "google", "deepseek", "mistral", "xai", "cohere", "perplexity"];

export interface Model {
  provider: string;
  model: string;
  name: string;
  aliases: string[];
  status: string;
  input: number | null;
  output: number | null;
  cache_read: number | null;
  batch_input: number | null;
  batch_output: number | null;
  checked: string | null;
}

export interface Table {
  generated: string | null;
  models: Model[];
}

const num = (v: unknown): number | null => (typeof v === "number" && isFinite(v) ? v : null);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function slim(doc: any): Table {
  const models: Model[] = Array.isArray(doc?.models)
    ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
      doc.models.map((m: any) => ({
        provider: String(m.provider),
        model: String(m.model),
        name: String(m.name || m.model),
        aliases: Array.isArray(m.aliases) ? m.aliases.map(String) : [],
        status: String(m.status || "listed"),
        input: num(m.input),
        output: num(m.output),
        cache_read: num(m.cache_read),
        batch_input: num(m.batch_input),
        batch_output: num(m.batch_output),
        checked: m.checked ? String(m.checked) : doc.generated ? String(doc.generated) : null,
      }))
    : [];
  return { generated: doc?.generated ? String(doc.generated) : null, models };
}

export function isValid(t: Table): boolean {
  return t.models.length >= 50 && t.models.every((m) => m.provider && m.model);
}

export function blended(m: Model): number {
  return m.input == null || m.output == null ? Infinity : (3 * m.input + m.output) / 4;
}

export function cost(m: Model, inputTokens: number, outputTokens: number): number | null {
  if (m.input == null || m.output == null) return null;
  return (inputTokens * m.input + outputTokens * m.output) / 1e6;
}

export function fmtUsd(v: number | null): string {
  if (v == null) return "n/a";
  if (v === 0) return "$0";
  if (v < 0.01) return "$" + v.toPrecision(2);
  if (v < 100) return "$" + v.toFixed(v < 1 ? 3 : 2).replace(/0+$/, "").replace(/\.$/, "");
  return "$" + Math.round(v).toLocaleString("en-US");
}

const norm = (s: string) => s.trim().toLowerCase();

// Exact id, alias, id after a vendor prefix, or display name; first-party providers first.
export function find(t: Table, q: string): Model[] {
  const k = norm(q);
  if (!k) return [];
  const hits = t.models.filter((m) => {
    const raw = [m.model, ...m.aliases].map(norm);
    const ids = [...raw, ...raw.filter((s) => /-\d{8}$/.test(s)).map((s) => s.replace(/-\d{8}$/, ""))];
    return ids.includes(k) || ids.some((id) => id.slice(id.lastIndexOf("/") + 1) === k) || norm(m.name) === k;
  });
  return hits.sort(
    (a, b) =>
      Number(FIRST_PARTY.includes(b.provider)) - Number(FIRST_PARTY.includes(a.provider)) ||
      Number(a.status === "retired") - Number(b.status === "retired") ||
      blended(a) - blended(b),
  );
}

export function search(t: Table, q: string, limit = 50): Model[] {
  const words = norm(q).split(/\s+/).filter(Boolean);
  return t.models
    .filter((m) => m.status !== "retired")
    .filter((m) => {
      const hay = norm([m.provider, m.model, m.name, ...m.aliases].join(" "));
      return words.every((w) => hay.includes(w));
    })
    .sort((a, b) => blended(a) - blended(b))
    .slice(0, limit);
}

export interface Workload {
  models: string[];
  input: number;
  output: number;
  calls: number;
  top: number;
}

export function parseTokens(s: string): number {
  const m = s.trim().toLowerCase().replace(/,/g, "").match(/^(\d+(?:\.\d+)?)\s*([km]?)$/);
  if (!m) return NaN;
  const n = Number(m[1]);
  return m[2] === "k" ? n * 1e3 : m[2] === "m" ? n * 1e6 : n;
}

// Code block body: "model: a, b" / "input: 10k" / "output: 1k" / "calls: 100k" / "top: 10".
export function parseBlock(src: string): Workload {
  const w: Workload = { models: [], input: 10000, output: 1000, calls: 1, top: 10 };
  for (const line of src.split(/\r?\n/)) {
    const m = line.match(/^\s*([a-z]+)\s*:\s*(.+?)\s*$/i);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const val = m[2];
    if (key === "model" || key === "models") w.models.push(...val.split(",").map((s) => s.trim()).filter(Boolean));
    else if (key === "input" || key === "output" || key === "calls" || key === "top") {
      const n = parseTokens(val);
      if (isFinite(n) && n >= 0) w[key] = key === "top" ? Math.min(50, Math.max(1, Math.round(n))) : n;
    }
  }
  return w;
}

export interface Row {
  model: Model;
  perCall: number;
  total: number;
}

export function priceWorkload(t: Table, w: Workload): { rows: Row[]; missing: string[] } {
  const missing: string[] = [];
  let chosen: Model[];
  if (w.models.length) {
    chosen = [];
    for (const q of w.models) {
      const f = find(t, q);
      if (f.length) chosen.push(f[0]);
      else missing.push(q);
    }
  } else {
    chosen = t.models.filter((m) => m.status !== "retired" && FIRST_PARTY.includes(m.provider));
  }
  const rows = chosen
    .map((m) => ({ model: m, perCall: cost(m, w.input, w.output) }))
    .filter((r): r is { model: Model; perCall: number } => r.perCall != null)
    .map((r) => ({ ...r, total: r.perCall * w.calls }))
    .sort((a, b) => a.total - b.total);
  return { rows: w.models.length ? rows : rows.slice(0, w.top), missing };
}

export function markdownTable(m: Model): string {
  const rows = [
    ["Input", fmtUsd(m.input)],
    ["Output", fmtUsd(m.output)],
    ...(m.cache_read != null ? [["Cache read", fmtUsd(m.cache_read)]] : []),
    ...(m.batch_input != null ? [["Batch in / out", `${fmtUsd(m.batch_input)} / ${fmtUsd(m.batch_output)}`]] : []),
  ];
  return [
    `**${m.name}** (${m.provider}, \`${m.model}\`), USD per 1M tokens, checked ${m.checked ?? "n/a"}`,
    "",
    "| | Price |",
    "|---|---:|",
    ...rows.map(([a, b]) => `| ${a} | ${b} |`),
    "",
  ].join("\n");
}

export function proUrl(): string {
  return PRO_URL + "?channel=obsidian";
}
