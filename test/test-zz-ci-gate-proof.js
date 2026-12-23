// Temporary: proves the workflow's test step fails the build on a red suite.
// Reverted in the commit that follows this one.
const assert = require('assert');
console.log('🧪 CI gate proof: this suite must turn the run red...');
assert.strictEqual(1, 2, 'deliberate failure: the gate must block packaging');
