import { createServer } from 'node:http';
import type { IncomingHttpHeaders, Server } from 'node:http';

/** One request a push service received. */
export interface Received {
  readonly path: string;
  readonly method: string | undefined;
  readonly headers: IncomingHttpHeaders;
  readonly body: Buffer;
}

/** A push service of our own on the loopback: it answers with the status chosen for each path and keeps what it was sent. */
export class PushServer {
  private constructor(
    private readonly server: Server,
    public readonly origin: string,
    public readonly received: readonly Received[],
  ) {}

  /** Start a server; `statuses` says what each path answers (201 when not listed) and `redirects` where a path sends the caller on. */
  public static async start(
    statuses: Readonly<Record<string, number>> = {},
    redirects: Readonly<Record<string, string>> = {},
  ): Promise<PushServer> {
    const received: Received[] = [];
    const server = createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on('data', (chunk: Buffer) => chunks.push(chunk));
      request.on('end', () => {
        const path = request.url ?? '/';
        received.push({
          path,
          method: request.method,
          headers: request.headers,
          body: Buffer.concat(chunks),
        });
        response.statusCode = statuses[path] ?? 201;
        const to = redirects[path];
        if (to !== undefined) {
          response.setHeader('Location', to);
        }
        response.end();
      });
    });
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', resolve);
    });
    const address = server.address();
    if (address === null || typeof address === 'string') {
      throw new Error('the test server has no port');
    }
    return new PushServer(server, `http://127.0.0.1:${address.port}`, received);
  }

  /** The address of `path` on this server. */
  public url(path: string): string {
    return `${this.origin}${path}`;
  }

  /** Stop the server. */
  public async stop(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise<void>((resolve) => {
      this.server.close(() => resolve());
    });
  }
}

/**
 * Run `run` against a push service of our own on the loopback, and stop the service afterwards, also when `run` fails.
 *
 * @param statuses - what each path answers (201 when not listed)
 * @param run - the test, given the running service
 * @returns what `run` returns
 */
export async function withPushServer<T>(
  statuses: Readonly<Record<string, number>>,
  run: (server: PushServer) => Promise<T>,
): Promise<T> {
  const server = await PushServer.start(statuses);
  try {
    return await run(server);
  } finally {
    await server.stop();
  }
}
