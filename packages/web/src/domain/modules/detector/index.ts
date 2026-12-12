/**
 * @packageDocumentation
 *
 * Where a repository is deployed, and what a deployment is. The detector
 * reads a repository's Wrangler configuration (its `routes` or `route`) and
 * its website field to find the hosts to check, leaving out wildcards,
 * `workers.dev` addresses, package registries and anything that is not a
 * public dotted name. The classifier tells what a `deployment_status`
 * delivery is a deployment of: nothing unless it reports a success, then the
 * live site or a preview of a branch. It owns no table and reads host names
 * and site addresses through its own ports, so it imports no other module.
 *
 * Other code imports it only through this barrel and gets the instances from
 * `services()`.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 *
 * const { detector, classifier } = services();
 * const hosts = await detector.deploymentHosts({ paths, read });
 * const deployed = classifier.classify(delivery);
 * ```
 */

export { DeploymentDetector } from './service';
export { DeploymentClassifier } from './model';
export type {
  Delivery,
  Deployment,
  DeploymentStatus,
  RepoFiles,
} from './model';
export type { HostReader, SiteAddressCheck } from './ports';
