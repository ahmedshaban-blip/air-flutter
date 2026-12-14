export function getActiveDeviceSwitchModalHtml(): string {
  return `
    <div class="modal-backdrop" id="activeDeviceSwitchModal" hidden>
        <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="activeDeviceSwitchTitle">
            <div class="modal-head">
                <div>
                    <h2 id="activeDeviceSwitchTitle">Switch the active phone?</h2>
                    <p id="activeDeviceSwitchText">A mirror is running on another phone.</p>
                </div>
                <button class="modal-close" id="activeDeviceSwitchCloseBtn" type="button" aria-label="Close">&times;</button>
            </div>
            <div class="modal-body">
                <p class="device-hint">The mirror stays on the old phone until it stops, so switching stops it first. Everything else in the panel then talks to the phone you picked.</p>
            </div>
            <div class="modal-foot">
                <button class="btn btn-quiet" id="activeDeviceSwitchCancelBtn" type="button">Keep the current phone</button>
                <button class="btn btn-primary" id="activeDeviceSwitchConfirmBtn" type="button">Stop the mirror and switch</button>
            </div>
        </div>
    </div>
`;
}
