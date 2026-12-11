/**
 * @packageDocumentation
 *
 * The model base. `Model(definition)` returns a class to extend. The subclass gets a `parse` that checks data against the definition and returns a frozen instance, a `schema` for JSON Schema and a `toJSON` that gives the wire form.
 */
import { z } from 'zod';
import { ModelError } from './error';

/**
 * The declaration of a model: each field name with the Zod schema that checks it.
 *
 * @public
 */
export type ModelDefinition = Record<string, z.ZodType>;

/**
 * The fields as code sees them. A field declared with `isoDate` is a `Date`.
 *
 * @public
 */
export type ModelFields<S extends ModelDefinition> = z.output<z.ZodObject<S>>;

/**
 * The fields as they travel on the wire. A field declared with `isoDate` is a string.
 *
 * @public
 */
export type ModelWire<S extends ModelDefinition> = z.input<z.ZodObject<S>>;

/**
 * What `Model(definition)` returns. Extend it; do not call it with `new`.
 *
 * @public
 */
export interface ModelClass<S extends ModelDefinition> {
  /** The Zod schema of the wire form. Pass it to `z.toJSONSchema(schema, { io: 'input' })`. */
  readonly schema: z.ZodObject<S>;

  /**
   * Check `data` against the definition and build an instance of the class it is called on.
   *
   * @param data - the value to check, usually from JSON
   * @returns a frozen instance of the subclass, with every field readonly
   * @throws {ModelError} when any field is missing or wrong
   */
  parse<T extends object>(
    this: new (token: symbol, fields: ModelFields<S>) => T,
    data: unknown,
  ): T;

  /**
   * Instances are made by `parse`, not by `new`. The token is the one `parse` passes; any other call throws.
   *
   * @param token - the proof that `parse` checked the data
   */
  new (token: symbol, fields: ModelFields<S>): ModelInstance<S>;
}

/**
 * A parsed instance: its fields are readonly, its methods are the subclass's, and it has the wire form.
 *
 * @public
 */
export type ModelInstance<S extends ModelDefinition> = Readonly<
  ModelFields<S>
> & {
  /**
   * The wire form, ready for `JSON.stringify`.
   *
   * @returns the fields as they travel on the wire
   */
  toJSON(): ModelWire<S>;
};

/** Proof that a constructor call comes from `parse`, which checks the data first. */
const PARSED: unique symbol = Symbol('parsed');

/**
 * How a model checks its data.
 *
 * @public
 */
export interface ModelOptions {
  /** Refuse a field the definition does not declare, rather than dropping it. Off by default. */
  readonly strict?: boolean;
}

/**
 * Make a model base from its definition.
 *
 * @example
 * ```ts
 * class Domain extends Model({ id: z.uuid(), host: z.string() }) {}
 * const domain = Domain.parse({ id: '...', host: 'example.com' });
 * domain.host; // typed as string
 * ```
 *
 * @param definition - each field name with the Zod schema that checks it
 * @param options - how the data is checked (strict or not)
 * @returns a class to extend
 */
const model = <const S extends ModelDefinition>(
  definition: S,
  options: ModelOptions = {},
): ModelClass<S> => {
  // A strict model refuses a field it does not declare, where the default drops it.
  const schema = options.strict
    ? z.strictObject(definition)
    : z.object(definition);
  const checked = new WeakMap<object, ModelFields<S>>();

  /** The base every model extends: the wire schema and the parse contract. */
  class Base {
    /** The Zod schema of the wire form. */
    public static readonly schema = schema;

    /**
     * Check `data` and build a frozen instance of the class it is called on.
     *
     * @param data - the value to check
     * @returns a frozen instance of the subclass
     * @throws {ModelError} when any field is missing or wrong
     */
    public static parse<T extends object>(
      this: new (token: symbol, fields: ModelFields<S>) => T,
      data: unknown,
    ): T {
      const result = schema.safeParse(data);
      if (!result.success) {
        throw new ModelError(this.name, result.error.issues);
      }
      return Object.freeze(new this(PARSED, result.data));
    }

    /**
     * Copy the checked fields onto the new object, before any subclass field is set, so they can be read there. A construction that does not come from `parse` is refused, so the data is always checked.
     *
     * @param token - the proof that `parse` checked the data
     * @param fields - the checked fields
     * @throws {TypeError} when the token is not the one `parse` passes
     */
    public constructor(token: symbol, fields: ModelFields<S>) {
      if (token !== PARSED) {
        throw new TypeError(`Make a ${new.target.name} with parse(), not new`);
      }
      Object.assign(this, fields);
      checked.set(this, fields);
    }

    /**
     * The wire form: dates become strings, and only the declared fields are kept.
     *
     * @returns the fields as they travel on the wire
     */
    public toJSON(): ModelWire<S> {
      return z.encode(schema, checked.get(this)!);
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- a class cannot declare fields from a runtime key set, so the typed class is asserted once here for every model
  return Base as unknown as ModelClass<S>;
};

export { model as Model };
