/**
 * @packageDocumentation
 *
 * The shapes the controller's parts share: what an endpoint declares, what its
 * `handle` is called with, and what a controller is built with. Reading the
 * request (`read.ts`) and writing the response (`write.ts`) are written against
 * these and know nothing of each other.
 */

import type { z } from 'zod';

import type { CursorPosition, Slice } from './paging';

/** The HTTP methods an endpoint may answer. */
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** The outcome of a hand-written check. */
export type Parsed<T> =
  | {
      /**
       *
       */
      readonly ok: true; /**
       *
       */
      readonly value: T;
    }
  | {
      /**
       *
       */
      readonly ok: false; /**
       *
       */
      readonly errors: readonly string[];
    };

/** A Zod schema, or a function that checks a value and says what is wrong with it. */
export type Parse<T> =
  z.ZodType<T> | ((raw: Readonly<Record<string, unknown>>) => Parsed<T>);

/** How an endpoint reads its JSON body. */
export interface BodySpec<B> {
  /** Checks the body once it is known to be a JSON object. */
  readonly parse: Parse<B>;
  /** The most bytes to read; 256 KiB unless given. */
  readonly maxBytes?: number;
  /** Media types accepted besides `application/json`. */
  readonly mediaTypes?: readonly string[];
  /** What to say when the body is JSON but not an object. */
  readonly notObject?: string;
  /** What to say when `parse` refuses it. */
  readonly invalid?: string;
}

/** The page asked for, for an endpoint with `list`. */
export interface PageRequest {
  /** How many items the page holds. */
  readonly limit: number;
  /** Where the page starts after; absent for the first page. */
  readonly after?: CursorPosition;
  /**
   * Cut the page out of a list that is already sorted. `position` gives an
   * item's place in the order; `compare` orders two places the same way the list
   * is sorted (by key, then id, as text, unless given).
   */
  readonly slice: <T>(
    sorted: readonly T[],
    position: (item: T) => CursorPosition,
    compare?: (a: CursorPosition, b: CursorPosition) => number,
  ) => Slice<T>;
}

/** Everything `handle` gets, already read and checked. */
export interface Call<Ctx, Q, B> {
  /** What the controller's `context` made for this request. */
  readonly ctx: Ctx;
  /** The checked query parameters. */
  readonly query: Q;
  /** The checked JSON body. */
  readonly body: B;
  /** The page asked for. */
  readonly page: PageRequest;
  /** The request itself, for what the rest cannot say (the abort signal, a header). */
  readonly request: Request;
}

/** One endpoint of a controller. */
export interface Endpoint<Ctx, Q, B, Out> {
  /** The method it answers. */
  readonly method: HttpMethod;
  /** Checks the query parameters, as text by name. */
  readonly query?: Parse<Q>;
  /** Reads and checks the JSON body. */
  readonly body?: BodySpec<B>;
  /** Answer a page of a list, reading `?limit` and `?cursor`. */
  readonly list?: true;
  /** What to send for what `handle` returned (for a list, for each item). */
  readonly view?: (
    value: NonNullable<
      Out extends {
        /**
         *
         */
        readonly items: readonly (infer I)[];
      }
        ? I
        : Out
    >,
    // eslint-disable-next-line tslop/no-unknown-returns -- the wire shape is whatever the endpoint sends; it is serialised as JSON and nothing reads it
  ) => unknown;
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
  readonly precondition?: (call: Call<Ctx, Q, B>) => Promise<object> | object;
  /** Headers to send with the answer. */
  readonly headers?: Readonly<Record<string, string>>;
  /** Does the work. */
  readonly handle: (call: Call<Ctx, Q, B>) => Promise<Out> | Out;
}

/** What a controller is built with. */
export interface ApiControllerOptions<Ctx> {
  /**
   * Make what `handle` calls `ctx`: who is calling, and what the path names.
   * Throw to refuse.
   */
  readonly context?: (
    request: Request,
    params: Readonly<Record<string, string>>,
  ) => Promise<Ctx> | Ctx;
  /** The app's public origin for a request, which absolute links are built on. */
  readonly origin?: (request: Request) => string;
  /** The answer for something thrown that is not an {@link ApiError}; a 500 by default. */
  readonly onError?: (error: unknown) => Response;
}

/** An endpoint, with its own input types erased. */
export type Op<Ctx> = Endpoint<Ctx, unknown, unknown, unknown>;
