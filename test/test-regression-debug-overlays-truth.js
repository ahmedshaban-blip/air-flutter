'use strict';
/**
 * Regression: the Debug Overlays studio must only say an overlay is on when the
 * keystroke actually reached the running Flutter app.
 *
 * Defects (todo Package 3a, head 24c5821):
 *  - FlutterPanelController.ts:185 builds PanelDebugOverlaysHandler with no
 *    keystroke sender, and no sender exists anywhere, so the UI shows the
 *    overlay as enabled while the app never received the hotkey;
 *  - handlers/panelDebugOverlaysHandler.ts:46-50 reports success regardless;
 *  - resetAll clears the local flags without sending the hotkeys back.
 *
 * Run: npm run compile && node test/test-regression-debug-overlays-truth.js
 */
const assert = require('assert');
const harnessLib = require('./helpers/regression-harness');

const watchdog = setTimeout(() => {
  console.error('TIMEOUT: debug-overlays regression run did not finish');
  process.exit(1);
}, 60000);
watchdog.unref();

const harness = harnessLib.createHarness({});
harness.install();

const {
  FlutterDebugOverlaysService
} = require('../out/domain/flutter-debug-overlays');
const {
  PanelDebugOverlaysHandler
} = require('../out/controllers/flutter-panel-controller/handlers/panelDebugOverlaysHandler');

function makeContext() {
  const statuses = [];
  const errors = [];
  const successes = [];
  const messages = [];
  const panel = {
    webview: {
      options: {},
      asWebviewUri: (uri) => ({ toString: () => `vscode-resource://${uri && uri.fsPath}` }),
      postMessage: (message) => messages.push(message)
    }
  };
  const ctx = {
    getPanel: () => panel,
    getInitialProjectPath: () => undefined,
    postStatus: (message, type) => statuses.push({ message, type }),
    showErrorMessage: (message) => errors.push(message),
    showSuccessMessage: (message) => successes.push(message),
    openFlutterPanel: async () => {},
    getActiveDeviceSerial: () => 'R58M0001',
    getADBExecutable: async () => 'adb'
  };
  return { ctx, statuses, errors, successes, messages };
}

function claimsEnabled(env) {
  return (
    env.successes.some((message) => /enabled/i.test(message)) ||
    env.statuses.some(
      (entry) => /enabled/i.test(entry.message) && entry.type !== 'error' && entry.type !== 'warning'
    )
  );
}

(async () => {
  console.log('🧪 Debug Overlays truth: no keystroke, no claim');

  await harnessLib.check('with no keystroke sender, the service does not claim the overlay is on', async () => {
    const service = new FlutterDebugOverlaysService();
    const result = await service.toggleOverlay('debugPaint');
    assert.notStrictEqual(
      result.enabled,
      true,
      'the service reported debug paint as enabled although no keystroke was sent anywhere'
    );
    assert.strictEqual(service.getState().debugPaint, false, 'the local state claims the overlay is on');
  });

  await harnessLib.check('with no keystroke sender, the panel does not show the overlay as on', async () => {
    const env = makeContext();
    const handler = new PanelDebugOverlaysHandler(env.ctx);
    await handler.toggleOverlay('debugPaint');

    const posted = env.messages.filter((message) => message.command === 'debugOverlaysState');
    assert.ok(posted.length > 0, 'the panel must still answer the click');
    const last = posted[posted.length - 1];
    assert.strictEqual(
      last.state.debugPaint,
      false,
      'the panel posted debug paint as enabled although no keystroke reached the app'
    );
    assert.ok(
      !claimsEnabled(env),
      'the panel told the user the overlay was enabled although nothing was sent'
    );
    assert.ok(
      env.errors.length > 0 || env.statuses.some((entry) => entry.type === 'error'),
      'the panel said nothing when it could not reach the app'
    );
  });

  await harnessLib.check('with a working sender the toggle sends the hotkey and reports enabled', async () => {
    const sent = [];
    const service = new FlutterDebugOverlaysService(async (char) => {
      sent.push(char);
      return true;
    });
    const result = await service.toggleOverlay('slowAnimations');
    assert.deepStrictEqual(sent, ['S'], 'the slow-animations hotkey was not sent');
    assert.strictEqual(result.enabled, true);
    assert.strictEqual(service.getState().slowAnimations, true);
  });

  await harnessLib.check('a sender that reports failure is not reported as enabled', async () => {
    const sent = [];
    const service = new FlutterDebugOverlaysService(async (char) => {
      sent.push(char);
      return false;
    });
    const result = await service.toggleOverlay('debugPaint');
    assert.deepStrictEqual(sent, ['p'], 'the hotkey must still be attempted');
    assert.notStrictEqual(
      result.enabled,
      true,
      'the keystroke failed but the overlay is reported as enabled'
    );
    assert.strictEqual(service.getState().debugPaint, false, 'the local state claims the overlay is on');
  });

  await harnessLib.check('reset sends the hotkey for every overlay that is on', async () => {
    const sent = [];
    const service = new FlutterDebugOverlaysService(async (char) => {
      sent.push(char);
      return true;
    });
    await service.toggleOverlay('debugPaint');
    await service.toggleOverlay('slowAnimations');
    sent.length = 0;

    const reset = service.resetAll();
    if (reset && typeof reset.then === 'function') await reset;
    await new Promise((resolve) => setTimeout(resolve, 50));

    assert.ok(
      sent.includes('p') && sent.includes('S'),
      `reset sent [${sent.join(', ')}] but must switch off every overlay that is on (p and S)`
    );
    const state = service.getState();
    assert.deepStrictEqual(
      state,
      {
        debugPaint: false,
        performanceOverlay: false,
        slowAnimations: false,
        repaintRainbow: false,
        paintBaselines: false
      },
      'reset left an overlay flagged as on'
    );
  });

  await harnessLib.check('reset sends nothing for overlays that are already off', async () => {
    const sent = [];
    const service = new FlutterDebugOverlaysService(async (char) => {
      sent.push(char);
      return true;
    });
    const reset = service.resetAll();
    if (reset && typeof reset.then === 'function') await reset;
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.deepStrictEqual(sent, [], `reset sent [${sent.join(', ')}] although every overlay was off`);
  });

  harnessLib.finish('debug overlays truth');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
