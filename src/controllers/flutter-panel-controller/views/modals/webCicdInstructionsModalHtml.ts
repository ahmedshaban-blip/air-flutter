export function getWebCicdInstructionsModalHtml(): string {
  return `
        <!-- Web CI/CD instructions modal -->
        <div class="modal-backdrop" id="webCicdInstructionsModal" hidden>
            <div class="modal-card wcc-instructions-card" role="dialog" aria-modal="true" aria-labelledby="webCicdInstructionsTitle">
                <div class="modal-head">
                    <h2 id="webCicdInstructionsTitle"><i class="fas fa-circle-check"></i> Web CI CD ready</h2>
                    <button class="modal-close" id="closeWebCicdInstructionsBtn" type="button" aria-label="Close">&times;</button>
                </div>
                <div class="modal-body">
                    <pre class="wcc-instructions" id="webCicdInstructionsBody"></pre>
                </div>
                <div class="modal-foot">
                    <button class="btn btn-quiet" id="webCicdCopyInstructionsBtn" type="button">
                        <i class="fas fa-copy"></i> Copy full instructions
                    </button>
                    <button class="btn btn-primary" id="webCicdDoneBtn" type="button">Done</button>
                </div>
            </div>
        </div>`;
}
