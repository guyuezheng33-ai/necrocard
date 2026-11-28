export const FIELD_TYPES = [
  "string",
  "number",
  "integer",
  "boolean",
  "enum",
  "date",
  "object",
  "array",
] as const;

export type FieldType = (typeof FIELD_TYPES)[number];

export interface Field {
  readonly name: string;
  readonly label: string;
  readonly type: FieldType;
  readonly desc?: string;
  readonly required: boolean;
  readonly default?: unknown;
  readonly enum?: readonly string[];
  readonly min?: number;
  readonly max?: number;
  readonly minLength?: number;
  readonly maxLength?: number;
  readonly items?: Field;
  readonly props?: readonly Field[];
}

export interface FetchBody {
  readonly method: "GET" | "POST";
  /** Supports {{var}} and {{padded(var,width)}}. */
  readonly url: string;
  readonly headers?: Record<string, string>;
  readonly responseType: "json" | "text" | "csv";
  readonly maxBytes?: number;
  readonly bodyTemplate?: string;
  readonly contentType?: string;
}

export type FilterOp = "eq" | "ne" | "lt" | "lte" | "gt" | "gte";

export interface FilterSpec {
  readonly field: string;
  readonly op?: FilterOp;
  readonly value?: string | number | boolean;
  readonly valueVar?: string;
}

export type SelectStep =
  | { readonly pick: string }
  | { readonly filter: FilterSpec }
  | { readonly sort: { readonly by: string; readonly dir?: "asc" | "desc" } }
  | { readonly take: { readonly n: number } }
  | { readonly pluck: string }
  | { readonly flat: true }
  | { readonly count: true };

export interface MapBody {
  /** Name of the input field the pipeline starts from. */
  readonly input: string;
  readonly select: Record<string, readonly SelectStep[]>;
  readonly assign: Record<string, string>;
}

export interface ComposeBody {
  readonly prompt: string;
  readonly outputSchema: JsonSchema;
  readonly maxRetries?: number;
  readonly temperature?: number;
  readonly maxTokens?: number;
  readonly model?: string;
}

export interface RenderBody {
  readonly as: "markdown" | "table" | "bars";
  readonly title?: string;
  readonly metrics?: readonly string[];
  readonly prose?: readonly string[];
  readonly fields?: readonly string[];
  readonly format?: Readonly<Record<string, string>>;
}

export interface CardBase {
  readonly id: string;
  readonly title: string;
  readonly desc: string;
  readonly inputs: readonly Field[];
  readonly outputs: readonly Field[];
  readonly ui?: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
}

export type FetchCard = CardBase & { readonly kind: "fetch"; readonly body: FetchBody };
export type MapCard = CardBase & { readonly kind: "map"; readonly body: MapBody };
export type ComposeCard = CardBase & { readonly kind: "compose"; readonly body: ComposeBody };
export type RenderCard = CardBase & { readonly kind: "render"; readonly body: RenderBody };

export type Card = FetchCard | MapCard | ComposeCard | RenderCard;
export type CardKind = Card["kind"];

export interface Link {
  readonly from: string; // "cardId.outputName"
  readonly to: string; // "cardId.inputName"
}

export interface StackTheme {
  readonly ink: string;
  readonly paper: string;
  readonly accent: string;
}

export interface Stack {
  readonly schemaVersion: "0.1";
  readonly id: string;
  readonly name: string;
  readonly tagline: string;
  readonly theme?: StackTheme;
  readonly allowHosts: readonly string[];
  readonly vars: readonly Field[];
  readonly cards: readonly Card[];
  readonly links?: readonly Link[];
  readonly meta?: { readonly author?: string; readonly note?: string };
}

export type JsonSchema = Record<string, unknown>;

/** A card is tool-shaped when an agent can call it without presentation concerns. */
export function isToolShaped(card: Card): boolean {
  return card.kind !== "render";
}

export interface RunStep {
  readonly cardId: string;
  readonly status: "ok" | "failed" | "skipped";
  readonly ms: number;
  readonly outputs?: Record<string, unknown>;
  readonly code?: string;
  readonly message?: string;
  readonly hint?: string;
  readonly source?: string;
  readonly tokens?: number;
}

export interface RunRecord {
  readonly runId: string;
  readonly stackId: string;
  /** Relative stack path as passed to --stack, recorded so a replay can reload it. */
  readonly stackFile?: string;
  /** sha256 of the canonical serialisation of the stack at run time. */
  readonly stackSha256?: string;
  readonly startedAt: string;
  readonly args: Record<string, unknown>;
  readonly steps: readonly RunStep[];
  readonly ok: boolean;
  readonly ms: number;
  readonly tokens: number;
  readonly model?: string;
}
