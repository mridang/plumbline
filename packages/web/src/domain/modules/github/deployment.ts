/**
 * @packageDocumentation
 *
 * What a `deployment_status` delivery from GitHub says about a deployment: the
 * parts of it the checks need, and whether it is a successful deployment of the
 * live site or of a preview.
 */

/** Tells whether an address can be the address of a site. */
export interface SiteAddressCheck {
  /**
   * Whether `value` is the address of a site that can be checked.
   *
   * @param value - the address
   * @returns an answer with `ok` set when it is
   */
  parse(value: string): { readonly ok: boolean };
}

/** Environment names that are a preview, a staging copy or a review app, not the live site. */
const PREVIEW =
  /preview|staging|review|dev|pull[-_ ]?request|(^|[-_ ])pr[-_ ]?\d/iu;

/** The parts of a `deployment_status` delivery the checks need. */
export interface DeploymentStatus {
  readonly deployment_status?: {
    readonly state?: string;
    readonly environment?: string;
    /** Where the deployed site can be reached. */
    readonly environment_url?: string;
  };
  readonly deployment?: {
    readonly sha?: string;
    readonly ref?: string;
    readonly environment?: string;
    /** GitHub's own flag for a deployment that is short-lived, as a preview of a branch is. */
    readonly transient_environment?: boolean;
  };
  readonly repository?: {
    readonly full_name?: string;
    readonly default_branch?: string;
  };
}

/** A successful deployment worth checking. */
export interface Deployment {
  /** The live site, or a preview of a branch or pull request. */
  readonly environment: 'production' | 'preview';
  /** The name of the deployment environment as GitHub has it (`production`, `prd_foo`, `Preview`). */
  readonly name: string;
  readonly repo: string;
  readonly sha: string | null;
  /** The address the deployment says it can be reached at, when it says. */
  readonly url: string | null;
}

/** Tells what a delivery of a deployment status is a deployment of. */
export class DeploymentClassifier {
  readonly #addresses: SiteAddressCheck;

  /**
   * Make the classifier.
   *
   * @param addresses - tells which addresses can be a site
   */
  public constructor(addresses: SiteAddressCheck) {
    this.#addresses = addresses;
  }

  /**
   * The address a delivery says the deployment can be reached at: its
   * `environment_url`, when that is the address of a site. The `target_url` is
   * never used: it is where the deployment's log is, not the site.
   *
   * @param delivery - the delivery
   * @returns the address, or null
   */
  #reachableAt(delivery: Readonly<DeploymentStatus>): string | null {
    const given = delivery.deployment_status?.environment_url;
    if (!given || !this.#addresses.parse(given).ok) {
      return null;
    }
    try {
      const url = new URL(given);
      return url.protocol === 'https:' ? url.href : null;
    } catch {
      return null;
    }
  }

  /**
   * What a `deployment_status` delivery is: null unless it reports a success.
   * It is a preview when GitHub marks the deployment as short-lived or the
   * environment is named like one, and the live site otherwise.
   *
   * @param delivery - the delivery
   * @returns the deployment, or null
   */
  public classify(delivery: Readonly<DeploymentStatus>): Deployment | null {
    const repo = delivery.repository?.full_name;
    if (delivery.deployment_status?.state !== 'success' || !repo) {
      return null;
    }
    const name =
      delivery.deployment_status.environment ??
      delivery.deployment?.environment ??
      '';
    const preview =
      delivery.deployment?.transient_environment === true || PREVIEW.test(name);
    return {
      environment: preview ? 'preview' : 'production',
      name,
      repo,
      sha: delivery.deployment?.sha ?? null,
      url: this.#reachableAt(delivery),
    };
  }
}
