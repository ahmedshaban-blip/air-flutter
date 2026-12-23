/**
 * TEMPORARY: proves that a red suite blocks the build.
 *
 * This file exists only to make CI fail once, so the failure path is visible in
 * the Actions history instead of being taken on trust. It is reverted by the
 * very next commit; nothing here belongs in the product.
 */

const assert = require('assert');

console.log('🧪 CI failure propagation probe: this suite is meant to fail');

assert.strictEqual(
  2,
  1 + 2,
  'deliberate failure: the runner must report this suite, exit non-zero, and the workflow must skip packaging'
);

console.log('unreachable: the assertion above must have failed');
