/**
 * @packageDocumentation
 *
 * The two scopes the OAuth server offers to connecting assistants and the
 * resource they are issued for. The words that describe them to a person, and
 * the tools that need them, are the MCP endpoint's own.
 */

/** May see domains, their checks and their reports. */
export const SCOPE_READ = 'checks:read';
/** May remove sites and choose their checks (implies read). */
export const SCOPE_WRITE = 'checks:write';

/** Where the MCP endpoint is, relative to the site. */
export const MCP_PATH = '/mcp';

/** Names the resource the MCP scopes apply to. */
export class McpScopes {
  /**
   * The protected resource an access token is issued for: where the MCP
   * endpoint is on a site.
   *
   * @param siteUrl - the site's public address, with no trailing slash
   * @returns the resource's address
   */
  public mcpResource(siteUrl: string): string {
    return `${siteUrl}${MCP_PATH}`;
  }
}
