/**
 * @packageDocumentation
 *
 * Who can see which repository. A person signed in with GitHub is shown the
 * repositories of the installed app that GitHub says they can reach, and the
 * dashboard then shows every site of those repositories, not only the ones
 * they added themselves. GitHub is asked when they sign in, so what is kept
 * is a snapshot, honoured for `ACCESS_TTL_MS` and then ignored until the
 * person signs in again; losing access on GitHub therefore takes effect
 * within that time.
 *
 * The module owns `user_repositories` and imports no other module. Other
 * code imports it only through this barrel and gets the instance from
 * `services()`.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 *
 * const { access } = services();
 * await access.replaceAccess(userId, ['acme/site']);
 * const people = await access.peopleWithAccess('acme/site');
 * ```
 */

export { AccessService } from './service';
export { ACCESS_TTL_MS, AccessWindow } from './model';
