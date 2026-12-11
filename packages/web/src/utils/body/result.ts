/**
 * What reading a body as text came to.
 *
 * @public
 */
export type TextBody =
  | {
      /** Which way the read went. */
      readonly kind: 'ok';
      /** The body as text. */
      readonly text: string;
    }
  | {
      /** Which way the read went. */
      readonly kind: 'too-large';
    }
  | {
      /** Which way the read went. */
      readonly kind: 'unreadable';
    };

/**
 * What reading a body as JSON came to.
 *
 * @public
 */
export type JsonBody =
  | {
      /** Which way the read went. */
      readonly kind: 'ok';
      /** The parsed JSON. */
      readonly value: unknown;
    }
  | {
      /** Which way the read went. */
      readonly kind: 'too-large';
    }
  | {
      /** Which way the read went. */
      readonly kind: 'unparseable';
    };

/**
 * What reading a URL-encoded form body came to.
 *
 * @public
 */
export type FormBody =
  | {
      /** Which way the read went. */
      readonly kind: 'ok';
      /** The submitted form fields. */
      readonly form: URLSearchParams;
    }
  | {
      /** Which way the read went. */
      readonly kind: 'too-large';
    }
  | {
      /** Which way the read went. */
      readonly kind: 'unreadable';
    };
