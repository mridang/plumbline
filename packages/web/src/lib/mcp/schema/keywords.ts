/** The JSON types a schema's `type` keyword may name. */
export type JsonType =
  'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object' | 'null';

/** The part of JSON Schema this module understands (see the file comment). */
export interface JsonSchema {
  /** The type the value must have. */
  readonly type?: JsonType | readonly JsonType[];
  /** The values it may be. */
  readonly enum?: readonly unknown[];
  /** The one value it must be. */
  readonly const?: unknown;
  /** The schemas of an object's properties. */
  readonly properties?: Readonly<Record<string, JsonSchema>>;
  /** The properties an object must have. */
  readonly required?: readonly string[];
  /** Whether other properties are allowed. */
  readonly additionalProperties?: boolean;
  /** The schema of an array's items. */
  readonly items?: JsonSchema;
  /** The fewest items. */
  readonly minItems?: number;
  /** The most items. */
  readonly maxItems?: number;
  /** The shortest text. */
  readonly minLength?: number;
  /** The longest text. */
  readonly maxLength?: number;
  /** A pattern the text must match. */
  readonly pattern?: string;
  /** The smallest number. */
  readonly minimum?: number;
  /** The largest number. */
  readonly maximum?: number;
  /** Schemas the value may match any of. */
  readonly anyOf?: readonly JsonSchema[];
  /** Annotations: carried for readers, never checked. */
  readonly title?: string;
  /** What the value is for. */
  readonly description?: string;
  /** The value used when none is given. */
  readonly default?: unknown;
}

/**
 * The `pattern` that means "has at least one character that is not
 * whitespace". A plain `minLength: 1` lets `"   "` through, and a blank name
 * or reference is exactly the input that must be refused early, so schemas use
 * this and the checker words the failure as "must not be blank".
 */
export const NOT_BLANK = String.raw`\S`;

/** Every keyword the checker acts on. */
export const CHECKED_KEYWORDS: ReadonlySet<string> = new Set([
  'type',
  'enum',
  'const',
  'properties',
  'required',
  'additionalProperties',
  'items',
  'minItems',
  'maxItems',
  'minLength',
  'maxLength',
  'pattern',
  'minimum',
  'maximum',
  'anyOf',
]);

/** Keywords that only describe, and so are safe to leave unchecked. */
export const ANNOTATION_KEYWORDS: ReadonlySet<string> = new Set([
  'title',
  'description',
  'default',
  'examples',
]);
/** The most problems a check reports; the rest are counted, not spelled out. */
export const PROBLEMS_SHOWN = 10;
