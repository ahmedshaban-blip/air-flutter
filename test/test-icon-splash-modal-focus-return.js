const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

console.log('🧪 icon/splash modal close must not open the tool search');

// Bug: after choosing a source image (body has focus when the convert modal
// opens), closing or confirming the modal restored focus to the panel jump
// (search) field. The jump field's `focus` handler renders the tool list, so
// the panel "jumped to Search" on every modal close. The fallback anchor in
// restoreOpenerFocus() must not be a control whose focus opens a popover.

const html = `
<div class="ff-shell">
  <header class="ff-masthead">Air Flutter</header>
  <div class="ff-nav-bar">
    <div class="ff-jump">
      <input id="panelJumpInput" class="ff-jump-input" type="text">
      <div id="panelJumpResults" class="ff-jump-results" hidden></div>
    </div>
  </div>
  <nav class="ff-tabs">
    <button class="ff-tab is-active" data-panel-tab="workspace" type="button">Workspace</button>
    <button class="ff-tab" data-panel-tab="icon-splash" type="button">Icon &amp; Splash</button>
  </nav>
  <div data-panel-view="workspace"><button id="workspaceBtn">Workspace</button></div>
  <section data-panel-view="icon-splash">
    <button id="browseLike">Browse</button>
    <div class="is-convert-backdrop" id="iconConvertModal" hidden>
      <div class="is-convert-dialog" role="dialog" aria-modal="true" aria-labelledby="iconConvertTitle">
        <h2 id="iconConvertTitle">Prepare source image</h2>
        <button id="cancelIconConvertBtn" type="button">Cancel</button>
        <button id="confirmIconConvertBtn" type="button">Convert &amp; Continue</button>
      </div>
    </div>
  </section>
</div>`;

const dom = new JSDOM(`<body>${html}</body>`, { runScripts: 'outside-only' });
const { window } = dom;
const doc = window.document;

window.eval(fs.readFileSync(path.join(__dirname, '..', 'media', 'modules', 'modalControllerModule.js'), 'utf8'));
window.eval(fs.readFileSync(path.join(__dirname, '..', 'media', 'modules', 'panelNavModule.js'), 'utf8'));

const controller = new window.AirFlutterModalController();
controller.initModalController();
const nav = new window.AirFlutterPanelNavModule();
nav.initPanelNav();

const backdrop = doc.getElementById('iconConvertModal');
const jumpInput = doc.getElementById('panelJumpInput');
const jumpResults = doc.getElementById('panelJumpResults');

let failed = false;
const check = (fn, message) => { try { fn(); } catch (error) { failed = true; console.error(`  ✗ ${message}: ${error.message}`); } };

// Open the modal while <body> holds focus: exactly what happens after a file
// picker resolves, when no focusable opener was recorded.
doc.body.focus();

setTimeout(() => {
  backdrop.hidden = false;

  setTimeout(() => {
    check(() => assert.strictEqual(jumpResults.hidden, true, 'search stays closed while the modal is open'), 'search closed on open');
    check(() => assert.notStrictEqual(doc.activeElement, jumpInput, 'focus must move into the modal, not the search field'), 'modal grabbed focus');

    // Close the modal (Cancel / scrim / Escape path).
    backdrop.hidden = true;

    setTimeout(() => {
      check(() => assert.strictEqual(jumpResults.hidden, true, 'closing the modal must not open the tool search popover'), 'search closed after close');
      check(() => assert.notStrictEqual(doc.activeElement, jumpInput, 'closing the modal must not focus the search field'), 'search field not focused');
      check(() => assert.notStrictEqual(jumpInput.getAttribute('aria-expanded'), 'true', 'search field must not report expanded'), 'aria-expanded not true');

      // Reopen, then confirm-path close.
      backdrop.hidden = false;
      setTimeout(() => {
        backdrop.hidden = true;
        setTimeout(() => {
          check(() => assert.strictEqual(jumpResults.hidden, true, 'confirm-path close must not open the tool search popover'), 'search closed after confirm-path close');

          if (failed) {
            console.error('\n❌ modal focus-return test FAILED');
            process.exit(1);
          }
          console.log('✅ modal focus-return test passed');
        }, 10);
      }, 10);
    }, 10);
  }, 10);
}, 10);
