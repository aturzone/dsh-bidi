/**
 * Host half of dsh-bidi.
 *
 * The browser half lives in `client.js`, discovered through this package's
 * `dsh.client` manifest. This host plugin only makes the package a Loader row
 * whose client bundle joins the browser boot graph; it registers nothing
 * model-facing and adds no server behavior.
 */

/** Plugin name shown in Loader diagnostics. */
export const name = 'bidi'

/** Mount the bundle row; all behavior is owned by the browser half. */
export function apply() {}
