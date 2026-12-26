/**
 * Daily task report: the editor document (Tiptap JSON), its plain-text form and
 * the CSV export. Pure functions only, so they can be tested without a database.
 */

export const REPORT_MAX_CHARS = 5000;
const MAX_NODES = 2000;
const MAX_DEPTH = 12;

export interface ReportMark {
  type: "bold" | "italic";
}

export interface ReportNode {
  type: string;
  text?: string;
  marks?: ReportMark[];
  attrs?: { start: number };
  content?: ReportNode[];
}

/** Which child nodes each node may hold. Anything else is rejected. */
const CHILDREN: Record<string, string[]> = {
  doc: ["paragraph", "bulletList", "orderedList"],
  paragraph: ["text", "hardBreak"],
  bulletList: ["listItem"],
  orderedList: ["listItem"],
  listItem: ["paragraph", "bulletList", "orderedList"],
  text: [],
  hardBreak: [],
};

export class ReportError extends Error {}

const invalid = () => new ReportError("The report contains unsupported formatting");

const inline = (node: ReportNode): string => {
  if (node.type === "text") return node.text ?? "";
  if (node.type === "hardBreak") return "\n";
  return (node.content ?? []).map(inline).join("");
};

const blockLines = (node: ReportNode, indent: string): string[] => {
  if (node.type === "paragraph") return inline(node).split("\n").map((line) => indent + line);

  const start = node.attrs?.start ?? 1;
  return (node.content ?? []).flatMap((item, index) => {
    const marker = node.type === "orderedList" ? `${start + index}. ` : "• ";
    const inner = indent + " ".repeat(marker.length);
    const lines = (item.content ?? []).flatMap((child) => blockLines(child, inner));
    if (lines.length) lines[0] = indent + marker + lines[0].slice(inner.length);
    return lines;
  });
};

export const reportToText = (doc: ReportNode): string =>
  (doc.content ?? [])
    .flatMap((node) => blockLines(node, ""))
    .join("\n")
    .trim();

/** Rebuilds the document from allowed nodes, marks and attributes only, and validates its size. */
export const parseReport = (input: unknown): { content: ReportNode; text: string } => {
  let nodes = 0;

  const visit = (raw: unknown, allowed: string[], depth: number): ReportNode => {
    if (++nodes > MAX_NODES || depth > MAX_DEPTH) throw new ReportError("The report is too long");
    if (typeof raw !== "object" || raw === null) throw invalid();

    const source = raw as Record<string, unknown>;
    const type = source.type;
    if (typeof type !== "string" || !allowed.includes(type)) throw invalid();

    if (type === "text") {
      if (typeof source.text !== "string" || !source.text) throw invalid();
      const marks = (Array.isArray(source.marks) ? source.marks : []).map((mark): ReportMark => {
        const name = (mark as { type?: unknown } | null)?.type;
        if (name !== "bold" && name !== "italic") throw invalid();
        return { type: name };
      });
      return { type, text: source.text, ...(marks.length ? { marks } : {}) };
    }

    const node: ReportNode = { type };
    if (type === "orderedList") {
      const start = (source.attrs as { start?: unknown } | undefined)?.start;
      if (typeof start === "number" && Number.isInteger(start) && start > 1 && start < 10000) {
        node.attrs = { start };
      }
    }
    if (Array.isArray(source.content) && source.content.length) {
      node.content = source.content.map((child) => visit(child, CHILDREN[type], depth + 1));
    }
    return node;
  };

  const content = visit(input, ["doc"], 0);
  const text = reportToText(content);

  // List markers alone are not a report.
  if (!/[\p{L}\p{N}]/u.test(text.replace(/^\s*(\d+\.|•)/gm, ""))) {
    throw new ReportError("Write what you worked on before submitting");
  }
  if (text.length > REPORT_MAX_CHARS) {
    throw new ReportError(`The report cannot be longer than ${REPORT_MAX_CHARS} characters`);
  }
  return { content, text };
};

/** Turns plain lines ("1. x", "- y") into an editor document. Used by the AI assistant. */
export const textToReport = (input: string): ReportNode => {
  const blocks: ReportNode[] = [];

  for (const line of input.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    const item = /^(?:(\d+)[.)]|[-*•])\s+(.*)$/.exec(line);
    const paragraph: ReportNode = { type: "paragraph", content: [{ type: "text", text: item ? item[2] : line }] };

    if (!item || !item[2]) {
      blocks.push({ type: "paragraph", content: [{ type: "text", text: line }] });
      continue;
    }

    const type = item[1] ? "orderedList" : "bulletList";
    const entry: ReportNode = { type: "listItem", content: [paragraph] };
    const last = blocks[blocks.length - 1];
    if (last?.type === type) last.content!.push(entry);
    else blocks.push({ type, content: [entry] });
  }

  return { type: "doc", content: blocks };
};

/** Quotes a CSV cell and stops spreadsheet apps from running it as a formula. */
const csvCell = (value: unknown): string => {
  const text = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};

export const toCsv = (rows: unknown[][]): string => rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
