/**
 * @packageDocumentation
 *
 * What an API operation is made of: the input it reads, the handler, and the
 * options that say how the answer is written (the view, the status, the headers,
 * the entity tag and the precondition). Each option is optional and has the same
 * meaning and the same default as it always had.
 */

import type { BodyOptions, Parse } from '@/lib/endpoint';
import type { PageRequest } from './page';

/** What `handle` is called with: the checked input, the caller and the page asked for. */
export interface Call<Input, Caller> {
  /** The checked input: the query for `GET` and `DELETE`, the JSON body for the others. */
  readonly input: Input;
  /** Who is calling, as `authenticate` said. */
  readonly caller: Caller;
  /** The page asked for by `?limit` and `?cursor`; only a `list` reads it. */
  readonly page: PageRequest;
  /** The request itself, for what the rest cannot say (the abort signal, a header). */
  readonly request: Request;
}

/** The item of what `handle` returned: an item of a page, otherwise the value itself. */
export type Item<Out> = Out extends {
  /**
   *
   */
  readonly items: readonly (infer I)[];
}
  ? I
  : NonNullable<Out>;

/**
 * One operation of an API: what it reads, what it does and how it answers.
 *
 * @typeParam Input - the checked input
 * @typeParam Caller - who is calling
 * @typeParam Out - what `handle` returns
 * @public
 */
export interface Definition<Input, Caller, Out> {
  /** Checks the input: the query for `GET` and `DELETE`, the JSON body for the others. Absent: nothing is read. */
  readonly input?: Parse<Input>;
  /** How the JSON body is read, and what to say when `input` refuses it. */
  readonly body?: BodyOptions & {
    /** What to say when `input` refuses the body. */
    readonly invalid?: string;
  };
  /** Answer a page of a list: `?limit` and `?cursor` are read, and `handle` returns a page. */
  readonly list?: true;
  /** What to send for what `handle` returned (for a list, for each item). */
  // eslint-disable-next-line tslop/no-unknown-returns -- the wire shape is whatever the operation sends; it is serialised as JSON and nothing reads it
  readonly view?: (value: Item<Out>) => unknown;
  /** Answer 201 instead of 200: always, or depending on what `handle` returned. */
  readonly created?: boolean | ((out: NonNullable<Out>) => boolean);
  /** The path of what `handle` made, sent as an absolute `Location`. */
  readonly location?: (out: NonNullable<Out>) => string;
  /** Answer 404 for this (named as in "No such …") when `handle` returns nothing. */
  readonly missing?: string;
  /** Send an `ETag` with the answer. */
  readonly etag?: boolean;
  /**
   * Refuse a write (412) whose `If-Match` does not match the resource as it is
   * now. Returns the resource as it would be sent.
   */
  readonly precondition?: (
    call: Call<Input, Caller>,
  ) => object | Promise<object>;
  /** Headers to send with the answer. */
  readonly headers?: Readonly<Record<string, string>>;
  /** Does the work. */
  readonly handle: (call: Call<Input, Caller>) => Out | Promise<Out>;
}

/**
 * An operation with its types erased, as the table holds it. The types were
 * checked when the operation was registered, so nothing here reads them back.
 *
 * @typeParam Caller - who is calling
 */
export interface Erased<Caller> {
  /** The input check, with its type erased. */
  readonly input?: Parse<unknown>;
  /** How the body is read. */
  readonly body?: BodyOptions & {
    /**
     *
     */
    readonly invalid?: string;
  };
  /** Whether it answers a page of a list. */
  readonly list?: true;
  /** The view, with its type erased. */
  // eslint-disable-next-line tslop/no-unknown-returns -- the wire shape is whatever the operation sends; it is serialised as JSON and nothing reads it
  readonly view?: (value: unknown) => unknown;
  /** Created, with the output erased. */
  readonly created?: boolean | ((out: unknown) => boolean);
  /** Location, with the output erased. */
  readonly location?: (out: unknown) => string;
  /** The name of what is missing. */
  readonly missing?: string;
  /** Whether to send an ETag. */
  readonly etag?: boolean;
  /** The precondition, with the input erased. */
  readonly precondition?: (
    call: Call<unknown, Caller>,
  ) => object | Promise<object>;
  /** Headers to send with the answer. */
  readonly headers?: Readonly<Record<string, string>>;
  /** The handler, with its input and output erased. */
  // eslint-disable-next-line tslop/no-unknown-returns -- the output is erased here; the operation declared its type and the answer is written from it
  readonly handle: (call: Call<unknown, Caller>) => unknown;
}
