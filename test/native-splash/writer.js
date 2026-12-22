'use strict';
/**
 * Resolves the native splash writer.
 *
 * The writer is being built in parallel. Contract this harness expects (see
 * test/native-splash/README.md):
 *
 *   src/domain/icon-splash-studio/index.ts          (Android)
 *   src/domain/icon-splash-studio/native-splash-ios.ts (iOS)
 *
 *   // either a method on the service
 *   prepareSplashStudioNative(options: SplashStudioApplyOptions): IconStudioApplyResult
 *   // or a module-level export
 *   export function applyNativeSplash(options: SplashStudioApplyOptions): IconStudioApplyResult
 *
 * `options` is the same payload package mode takes, so the panel can swap modes
 * without changing what it sends. The result must report `ok`, `message` and the
 * `writtenFiles` it produced.
 */
const path = require('path');

const CANDIDATE_METHODS = ['prepareSplashStudioNative', 'writeNativeSplash', 'applyNativeSplash', 'prepareNativeSplash'];
const CANDIDATE_EXPORTS = ['applyNativeSplash', 'prepareNativeSplash', 'writeNativeSplash', 'prepareSplashStudioNative'];

class WriterNotImplemented extends Error {
  constructor(message) {
    super(message);
    this.code = 'writer-not-implemented';
  }
}

function loadWriter(repoRoot) {
  const compiled = path.join(repoRoot, 'out/domain/icon-splash-studio/index.js');
  let mod;
  try {
    mod = require(compiled);
  } catch (error) {
    throw new WriterNotImplemented(
      `The compiled studio is missing (${compiled}). Run "npm run compile" first. Underlying error: ${error.message}`
    );
  }

  const service = mod.IconSplashStudioService ? new mod.IconSplashStudioService() : null;
  for (const name of CANDIDATE_METHODS) {
    if (service && typeof service[name] === 'function') {
      return {
        name: `IconSplashStudioService.${name}`,
        apply: options => service[name](options)
      };
    }
  }
  for (const name of CANDIDATE_EXPORTS) {
    if (typeof mod[name] === 'function') {
      return { name: `export ${name}`, apply: options => mod[name](options) };
    }
  }

  throw new WriterNotImplemented(
    [
      'No native splash writer found in src/domain/icon-splash-studio.',
      `Looked for the service methods ${CANDIDATE_METHODS.join(', ')} and the exports ${CANDIDATE_EXPORTS.join(', ')}.`,
      'Expected contract: apply(options: SplashStudioApplyOptions) => { ok, message, writtenFiles, error? },',
      'taking the same options object package mode takes (imageBase64, android12ImageBase64, darkImageBase64,',
      'backgroundColorHex, fullscreen, backgroundImageBase64, config, configTarget).',
      'Adjust CANDIDATE_METHODS/CANDIDATE_EXPORTS in test/native-splash/writer.js if the writer landed under another name.'
    ].join('\n')
  );
}

module.exports = { loadWriter, WriterNotImplemented, CANDIDATE_METHODS, CANDIDATE_EXPORTS };
