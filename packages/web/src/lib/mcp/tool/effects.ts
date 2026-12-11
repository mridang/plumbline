/**
 * What a tool tells hosts about its effects, as the MCP specification's
 * `ToolAnnotations`. Hosts use these to decide when to ask the person before a
 * call, so each is set from what the tool's code really does rather than from
 * what its name suggests.
 */
export interface ToolAnnotations {
  /** Whether the tool only reads, so a read-only grant may call it. */
  readonly readOnlyHint: boolean;
  /** Whether it may remove or overwrite something the person cannot get back. */
  readonly destructiveHint: boolean;
  /** Whether calling it twice with the same arguments leaves the same state as once. */
  readonly idempotentHint: boolean;
  /** Whether it reaches the open web rather than only the app's own records. */
  readonly openWorldHint: boolean;
}

/** What a writing tool may do, for {@link writes}. */
export interface WriteEffects {
  /** It may remove or overwrite something the person cannot get back. */
  readonly destructive?: boolean;
  /** Calling it twice with the same arguments leaves the same state as once. */
  readonly idempotent?: boolean;
  /** It reaches the open web. */
  readonly openWorld?: boolean;
}

/**
 * The hints of a tool that only reads the app's own records, which are a closed
 * world.
 */
export const READS: ToolAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

/** The hints of a tool that only reads, but reads the open web as well. */
export const READS_THE_WEB: ToolAnnotations = {
  ...READS,
  openWorldHint: true,
};

/**
 * The operations of {@link ToolEffects}.
 *
 * @public
 */
export interface ToolEffectDescriber {
  /**
   * The hints of a tool that changes something. Every effect defaults to false,
   * which describes a tool that adds something new to the app's own records.
   * @param effects - What this particular tool may do.
   * @returns The four hints, with `readOnlyHint` false.
   */
  writes(effects?: WriteEffects): ToolAnnotations;
}

/**
 * Describes the effects of an MCP tool.
 *
 * @public
 */
export class ToolEffects implements ToolEffectDescriber {
  /**
   * The hints of a tool that changes something. Every effect defaults to false,
   * which describes a tool that adds something new to the app's own records.
   * @param effects - What this particular tool may do.
   * @returns The four hints, with `readOnlyHint` false.
   */
  public writes(effects: WriteEffects = {}): ToolAnnotations {
    return {
      readOnlyHint: false,
      destructiveHint: effects.destructive === true,
      idempotentHint: effects.idempotent === true,
      openWorldHint: effects.openWorld === true,
    };
  }
}

/**
 * The shared ToolEffects.
 *
 * @public
 */
export const toolEffects = new ToolEffects();
