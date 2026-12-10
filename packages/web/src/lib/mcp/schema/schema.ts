import { intl } from '@/utils/intl';

/**
 * @packageDocumentation
 *
 * A small JSON Schema checker for the arguments of an MCP tool call.
 *
 * The MCP spec says a server must validate every tool input, and each tool
 * already publishes an `inputSchema` for exactly that. The usual library for
 * the job (ajv) builds its checkers with `new Function`, which Cloudflare
 * Workers forbid, so this is a hand-written checker for the part of JSON Schema
 * (the 2020-12 dialect, the MCP default) that our schemas use:
 *
 * - `type`, `enum`, `const`
 * - `properties`, `required`, `additionalProperties: false`
 * - `items`, `minItems`, `maxItems`
 * - `minLength`, `maxLength`, `pattern`
 * - `minimum`, `maximum`
 * - `anyOf`
 *
 * Anything else is either a harmless annotation (`description`, `title`,
 * `default`) or not supported; a test walks every tool schema and fails if one
 * uses a keyword that is neither, so a schema can never quietly go unchecked.
 * A second test checks this checker agrees with ajv on a corpus of inputs.
 *
 * Every function here is pure and returns plain data: the problems found, one
 * sentence each, written so an assistant can read them and fix its call.
 */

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

/** Where in the arguments a value sits: `[]` is the arguments themselves. */
type Path = readonly (string | number)[];

/** Splits a name into the characters a person sees. */
const GRAPHEMES = new Intl.Segmenter('en', { granularity: 'grapheme' });

/** The longest a property name is quoted in a message; a hostile key can be a megabyte long. */
const NAME_QUOTE_LIMIT = 40;

/** How many unknown argument names one sentence spells out before it says "and N more". */
const UNKNOWN_NAMES_SHOWN = 5;

/** The most problems a check reports; the rest are counted, not spelled out. */
export const PROBLEMS_SHOWN = 10;
/**
 * The operations of {@link JsonSchemaValidation}.
 *
 * @public
 */
export interface JsonSchemaValidator {
  /**
   * Whether a value is a JSON object (not an array and not null).
   *
   * @param value - a parsed JSON value
   * @returns `true` when the value is a JSON object
   */
  isJsonObject(value: unknown): value is Readonly<Record<string, unknown>>;
  /**
   * Check `value` against `schema` and say what is wrong with it.
   * @param schema - The schema, in the supported subset (see the file comment).
   * @param value - The parsed JSON to check.
   * @param root - How to refer to the value itself in a message; the arguments of a
   * tool call are "The arguments".
   * @returns One sentence per problem, empty when the value is valid. At most
   * {@link PROBLEMS_SHOWN} are spelled out, then a last sentence says how many
   * more there were, so a hostile request cannot make a reply of any size.
   */
  validateJson(
    schema: JsonSchema,
    value: unknown,
    root?: string,
  ): readonly string[];
  /**
   * Every keyword used anywhere in a schema that the checker neither acts on nor
   * treats as an annotation. A schema that returns anything here is partly
   * unchecked, so a test requires this to be empty for every tool.
   *
   * @param schema - a JSON Schema
   * @returns the schema keywords the validator does not check
   */
  unsupportedKeywords(schema?: unknown): readonly string[];
  /**
   * The arguments a schema accepts, as one line an assistant can follow:
   * "The arguments are: limit, cursor." Required ones are marked, so a refusal
   * can say both what was wrong and what the tool takes.
   *
   * @param schema - the JSON Schema of the arguments
   * @returns the arguments, in words
   */
  describeArguments(schema: JsonSchema): string;
}

/**
 * Validates tool arguments against a tool's JSON Schema.
 *
 * @public
 */
export class JsonSchemaValidation implements JsonSchemaValidator {
  /**
   * Whether a value is a JSON object (not an array and not null).
   *
   * @param value - a parsed JSON value
   * @returns `true` when the value is a JSON object
   */
  public isJsonObject(
    value: unknown,
  ): value is Readonly<Record<string, unknown>> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  /**
   * Whether `value` is of the JSON type `type`.
   *
   * @param type - the schema type
   * @param value - the value to test
   * @returns `true` when `value` is of the JSON type `type`
   */
  private hasType(type: JsonType, value: unknown): boolean {
    switch (type) {
      case 'string': {
        return typeof value === 'string';
      }
      case 'number': {
        return typeof value === 'number' && Number.isFinite(value);
      }
      case 'integer': {
        return typeof value === 'number' && Number.isInteger(value);
      }
      case 'boolean': {
        return typeof value === 'boolean';
      }
      case 'array': {
        return Array.isArray(value);
      }
      case 'object': {
        return this.isJsonObject(value);
      }
      case 'null': {
        return value === null;
      }
      // no default
    }
  }

  /**
   * A type as it reads in a sentence: "a whole number", "text".
   *
   * @param type - a JSON Schema type
   * @returns the type, in words
   */
  private typeWords(type: JsonType): string {
    switch (type) {
      case 'string': {
        return 'text';
      }
      case 'number': {
        return 'a number';
      }
      case 'integer': {
        return 'a whole number';
      }
      case 'boolean': {
        return 'true or false';
      }
      case 'array': {
        return 'a list';
      }
      case 'object': {
        return 'an object';
      }
      case 'null': {
        return 'null';
      }
      // no default
    }
  }

  /**
   * What a value actually is, for "must be X, not Y".
   *
   * @param value - the value found
   * @returns what the value is, in words
   */
  private actualWords(value: unknown): string {
    if (value === null) {
      return 'null';
    }
    if (Array.isArray(value)) {
      return 'a list';
    }
    switch (typeof value) {
      case 'string': {
        return 'text';
      }
      case 'number': {
        // `JSON.parse('1e400')` is Infinity: a number that is not one a schema can mean.
        return Number.isFinite(value) ? 'a number' : 'an out-of-range number';
      }
      case 'boolean': {
        return 'true or false';
      }
      case 'object': {
        return 'an object';
      }
      default: {
        return typeof value;
      }
    }
  }

  /**
   * A property name as it is quoted in a message, cut short when it is absurdly long.
   *
   * @param key - a property name
   * @returns the key, quoted
   */
  private quotedKey(key: string): string {
    const letters = Array.from(
      GRAPHEMES.segment(key),
      ({ segment }) => segment,
    );
    return letters.length > NAME_QUOTE_LIMIT
      ? `${letters.slice(0, NAME_QUOTE_LIMIT).join('')}…`
      : key;
  }

  /**
   * The path as a name an assistant can find in its call: `limit`, `images[2]`, `a.b`.
   *
   * @param path - where the value sits
   * @param root - what the whole value is called
   * @returns what the value is called in messages
   */
  private nameOf(path: Path, root: string): string {
    if (path.length === 0) {
      return root;
    }
    const text = path.reduce<string>((soFar, part) => {
      if (typeof part === 'number') {
        return `${soFar}[${part}]`;
      }
      return soFar ? `${soFar}.${this.quotedKey(part)}` : this.quotedKey(part);
    }, '');
    return `\`${text}\``;
  }

  /**
   * "1 character", "2 characters".
   *
   * @param n - the count
   * @returns a count of characters, in words
   */
  private characters(n: number): string {
    return intl.countOf(n, 'character');
  }

  /**
   * "1 item", "2 items".
   *
   * @param n - the count
   * @returns a count of items, in words
   */
  private items(n: number): string {
    return intl.countOf(n, 'item');
  }

  /**
   * The problems with a string against `minLength`, `maxLength` and `pattern`.
   *
   * @param schema - the schema
   * @param value - the text
   * @param subject - what the value is called in messages
   * @returns what is wrong with the text
   */
  private stringProblems(
    schema: JsonSchema,
    value: string,
    subject: string,
  ): readonly string[] {
    // JSON Schema counts characters as code points, not UTF-16 units.
    const length = value.match(/./gsu)?.length ?? 0;
    return [
      ...(schema.minLength !== undefined && length < schema.minLength
        ? [
            `${subject} must be at least ${this.characters(schema.minLength)} long.`,
          ]
        : []),
      ...(schema.maxLength !== undefined && length > schema.maxLength
        ? [
            `${subject} must be at most ${this.characters(schema.maxLength)} long (it is ${length}).`,
          ]
        : []),
      ...(schema.pattern !== undefined &&
      !new RegExp(schema.pattern, 'u').test(value)
        ? [
            schema.pattern === NOT_BLANK
              ? `${subject} must not be blank.`
              : `${subject} must match the pattern ${schema.pattern}.`,
          ]
        : []),
    ];
  }

  /**
   * The problems with a number against `minimum` and `maximum`.
   *
   * @param schema - the schema
   * @param value - the number
   * @param subject - what the value is called in messages
   * @returns what is wrong with the number
   */
  private numberProblems(
    schema: JsonSchema,
    value: number,
    subject: string,
  ): readonly string[] {
    return [
      ...(schema.minimum !== undefined && value < schema.minimum
        ? [`${subject} must be at least ${schema.minimum} (it is ${value}).`]
        : []),
      ...(schema.maximum !== undefined && value > schema.maximum
        ? [`${subject} must be at most ${schema.maximum} (it is ${value}).`]
        : []),
    ];
  }

  /**
   * The problems with a list: its length, then each entry against `items`.
   *
   * @param schema - the schema
   * @param value - the array
   * @param path - where the value sits
   * @param root - what the whole value is called
   * @returns what is wrong with the array
   */
  private arrayProblems(
    schema: JsonSchema,
    value: readonly unknown[],
    path: Path,
    root: string,
  ): readonly string[] {
    const subject = this.nameOf(path, root);
    return [
      ...(schema.minItems !== undefined && value.length < schema.minItems
        ? [`${subject} must have at least ${this.items(schema.minItems)}.`]
        : []),
      ...(schema.maxItems !== undefined && value.length > schema.maxItems
        ? [
            `${subject} must have at most ${this.items(schema.maxItems)} (it has ${value.length}).`,
          ]
        : []),
      ...(schema.items
        ? value.flatMap((entry, index) =>
            this.problemsAt(schema.items ?? {}, entry, [...path, index], root),
          )
        : []),
    ];
  }

  /**
   * One sentence for all the keys an object may not have: a few of them by name,
   * the count of the rest, and the accepted names once. One sentence per key would
   * let a request with a hundred thousand keys make a reply of tens of megabytes.
   *
   * @param unknown - the keys the schema does not know
   * @param known - the keys it does
   * @param path - where the object sits
   * @param root - what the whole value is called
   * @returns the problem, when there are keys the schema does not know
   */
  private unknownKeysProblem(
    unknown: readonly string[],
    known: readonly string[],
    path: Path,
    root: string,
  ): readonly string[] {
    if (unknown.length === 0) {
      return [];
    }
    const shown = unknown
      .slice(0, UNKNOWN_NAMES_SHOWN)
      .map((key) => this.nameOf([...path, key], root));
    const rest = unknown.length - shown.length;
    const names =
      rest > 0 ? `${shown.join(', ')} and ${rest} more` : shown.join(', ');
    return [
      `${names} ${unknown.length === 1 ? 'is not an argument' : 'are not arguments'} of this tool (it accepts: ${known.join(', ') || 'none'}).`,
    ];
  }

  /**
   * The problems with an object: required keys, unknown keys, then each known key.
   *
   * @param schema - the schema
   * @param value - the object
   * @param path - where the value sits
   * @param root - what the whole value is called
   * @returns what is wrong with the object
   */
  private objectProblems(
    schema: JsonSchema,
    value: Readonly<Record<string, unknown>>,
    path: Path,
    root: string,
  ): readonly string[] {
    const properties = schema.properties ?? {};
    const known = Object.keys(properties);
    return [
      ...(schema.required ?? [])
        .filter((key) => !Object.hasOwn(value, key) || value[key] === undefined)
        .map((key) => `${this.nameOf([...path, key], root)} is required.`),
      ...(schema.additionalProperties === false
        ? this.unknownKeysProblem(
            Object.keys(value).filter((key) => !Object.hasOwn(properties, key)),
            known,
            path,
            root,
          )
        : []),
      ...Object.entries(properties).flatMap(([key, sub]) =>
        Object.hasOwn(value, key) && value[key] !== undefined
          ? this.problemsAt(sub, value[key], [...path, key], root)
          : [],
      ),
    ];
  }

  /**
   * The problems with a value against `anyOf`: none if any branch accepts it.
   *
   * @param branches - the schemas it may match any of
   * @param value - the value
   * @param path - where the value sits
   * @param root - what the whole value is called
   * @returns what is wrong, when no branch matches
   */
  private anyOfProblems(
    branches: readonly JsonSchema[],
    value: unknown,
    path: Path,
    root: string,
  ): readonly string[] {
    const attempts = branches.map((branch) =>
      this.problemsAt(branch, value, path, root),
    );
    return attempts.some((problems) => problems.length === 0)
      ? []
      : [
          `${this.nameOf(path, root)} matches none of the accepted forms: ${attempts
            .map((problems) => problems.join(' '))
            .join(' or ')}`,
        ];
  }

  /**
   * The problems with a value against a schema, found at `path`.
   *
   * @param schema - the schema
   * @param value - the value
   * @param path - where the value sits
   * @param root - what the whole value is called
   * @returns what is wrong with the value
   */
  private problemsAt(
    schema: JsonSchema,
    value: unknown,
    path: Path,
    root: string,
  ): readonly string[] {
    const subject = this.nameOf(path, root);
    const types = schema.type === undefined ? [] : [schema.type].flat();
    if (types.length > 0 && !types.some((type) => this.hasType(type, value))) {
      return [
        `${subject} must be ${types.map(this.typeWords.bind(this)).join(' or ')}, not ${this.actualWords(value)}.`,
      ];
    }
    return [
      ...(schema.enum && !schema.enum.some((option) => Object.is(option, value))
        ? [`${subject} must be one of: ${schema.enum.join(', ')}.`]
        : []),
      ...('const' in schema && !Object.is(schema.const, value)
        ? [`${subject} must be ${JSON.stringify(schema.const)}.`]
        : []),
      ...(typeof value === 'string'
        ? this.stringProblems(schema, value, subject)
        : []),
      ...(typeof value === 'number'
        ? this.numberProblems(schema, value, subject)
        : []),
      ...(Array.isArray(value)
        ? this.arrayProblems(schema, value, path, root)
        : []),
      ...(this.isJsonObject(value)
        ? this.objectProblems(schema, value, path, root)
        : []),
      ...(schema.anyOf
        ? this.anyOfProblems(schema.anyOf, value, path, root)
        : []),
    ];
  }

  /**
   * Check `value` against `schema` and say what is wrong with it.
   * @param schema - The schema, in the supported subset (see the file comment).
   * @param value - The parsed JSON to check.
   * @param root - How to refer to the value itself in a message; the arguments of a
   * tool call are "The arguments".
   * @returns One sentence per problem, empty when the value is valid. At most
   * {@link PROBLEMS_SHOWN} are spelled out, then a last sentence says how many
   * more there were, so a hostile request cannot make a reply of any size.
   */
  public validateJson(
    schema: JsonSchema,
    value: unknown,
    root = 'The value',
  ): readonly string[] {
    const problems = this.problemsAt(schema, value, [], root);
    return problems.length > PROBLEMS_SHOWN
      ? [
          ...problems.slice(0, PROBLEMS_SHOWN),
          `…and ${problems.length - PROBLEMS_SHOWN} more problems.`,
        ]
      : problems;
  }

  /**
   * Every keyword used anywhere in a schema that the checker neither acts on nor
   * treats as an annotation. A schema that returns anything here is partly
   * unchecked, so a test requires this to be empty for every tool.
   *
   * @param schema - a JSON Schema
   * @returns the schema keywords the validator does not check
   */
  public unsupportedKeywords(schema?: unknown): readonly string[] {
    if (!this.isJsonObject(schema)) {
      return [];
    }
    return Object.entries(schema).flatMap(([key, sub]) => {
      const unknown =
        CHECKED_KEYWORDS.has(key) || ANNOTATION_KEYWORDS.has(key) ? [] : [key];
      // Only these three hold further schemas; the rest hold plain values.
      if (key === 'properties' && this.isJsonObject(sub)) {
        return [
          ...unknown,
          ...Object.values(sub).flatMap((item) =>
            this.unsupportedKeywords(item),
          ),
        ];
      }
      if (key === 'items') {
        return [...unknown, ...this.unsupportedKeywords(sub)];
      }
      if (key === 'anyOf' && Array.isArray(sub)) {
        return [
          ...unknown,
          ...sub.flatMap((item) => this.unsupportedKeywords(item)),
        ];
      }
      return unknown;
    });
  }

  /**
   * The arguments a schema accepts, as one line an assistant can follow:
   * "The arguments are: limit, cursor." Required ones are marked, so a refusal
   * can say both what was wrong and what the tool takes.
   *
   * @param schema - the JSON Schema of the arguments
   * @returns the arguments, in words
   */
  public describeArguments(schema: JsonSchema): string {
    const required = new Set(schema.required);
    const names = Object.keys(schema.properties ?? {}).map((key) =>
      required.has(key) ? `${key} (required)` : key,
    );
    return names.length > 0
      ? `The arguments are: ${names.join(', ')}.`
      : 'This tool takes no arguments.';
  }
}

/**
 * The shared JsonSchemaValidation.
 *
 * @public
 */
export const jsonSchema = new JsonSchemaValidation();
