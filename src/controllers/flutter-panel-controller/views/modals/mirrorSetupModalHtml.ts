export function getMirrorSetupModalHtml(): string {
  return `
        <!-- Mirroring Setup Modal -->
        <div class="modal-backdrop" id="mirrorSetupModal" hidden>
            <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="mirrorSetupModalTitle">
                <div class="modal-head">
                    <h2><i class="fas fa-display"></i> <span id="mirrorSetupModalTitle">Start Mirroring</span></h2>
                    <button class="modal-close" id="closeMirrorSetupModalBtn" type="button" aria-label="Close">&times;</button>
                </div>
                <div class="modal-body">
                    <p class="mirror-setup-target">Device: <strong id="mirrorSetupDeviceName"></strong></p>

                    <fieldset class="mirror-setup-group">
                        <legend>Display mode</legend>
                        <label class="mirror-setup-option">
                            <input type="radio" name="panelMirrorDisplayMode" value="classic" checked>
                            <span><strong>Classic scrcpy</strong><small>Native ultra-low-latency window (60/120 FPS, direct touch &amp; keyboard).</small></span>
                        </label>
                        <label class="mirror-setup-option">
                            <input type="radio" name="panelMirrorDisplayMode" value="embedded">
                            <span><strong>Embedded Studio (VS Code)</strong><small>Realistic phone frame inside VS Code with volume, power &amp; nav controls + Pop-Out.</small></span>
                        </label>
                        <label class="mirror-setup-option">
                            <input type="radio" name="panelMirrorDisplayMode" value="floating">
                            <span><strong>Floating Device Frame (Windows)</strong><small>Always-on-top phone frame wrapping live scrcpy with attached volume &amp; hardware bar.</small></span>
                        </label>
                    </fieldset>

                    <fieldset class="mirror-setup-group" id="mirrorSkinGroup" hidden>
                        <legend>Device frame</legend>
                        <label class="mirror-setup-option">
                            <select id="panelMirrorDeviceSkin" name="panelMirrorDeviceSkin" style="width:100%;padding:6px 8px;border-radius:6px;">
                                <option value="s24-ultra">Samsung Galaxy S24 Ultra</option>
                                <option value="pixel-8-pro">Google Pixel 8 Pro</option>
                                <option value="iphone-15-pro-max">iPhone 15 Pro Max</option>
                                <option value="galaxy-s23">Samsung Galaxy S23</option>
                                <option value="frameless">Frameless Minimal</option>
                            </select>
                        </label>
                    </fieldset>

                    <fieldset class="mirror-setup-group" id="mirrorClassicOptionsGroup">
                        <legend>Classic window options</legend>
                        <label class="mirror-setup-option">
                            <input type="checkbox" id="panelMirrorAlwaysOnTop" checked>
                            <span><strong>Always on top</strong><small>Keep the mirrored window above your editor.</small></span>
                        </label>
                        <label class="mirror-setup-option">
                            <input type="checkbox" id="panelMirrorBorderless">
                            <span><strong>Borderless window</strong><small>Hide the OS title bar for a clean floating screen.</small></span>
                        </label>
                    </fieldset>

                    <fieldset class="mirror-setup-group">
                        <legend>Audio route</legend>
                        <label class="mirror-setup-option">
                            <input type="radio" name="panelMirrorAudio" value="computer">
                            <span><strong>Computer only</strong><small>Forwards device audio here and mutes the phone speaker (Android 11+).</small></span>
                        </label>
                        <label class="mirror-setup-option">
                            <input type="radio" name="panelMirrorAudio" value="phone" checked>
                            <span><strong>Phone only</strong><small>No audio forwarding, so nothing competes with the video on the link.</small></span>
                        </label>
                    </fieldset>

                    <fieldset class="mirror-setup-group">
                        <legend>Performance</legend>
                        <label class="mirror-setup-option">
                            <input type="radio" name="panelMirrorProfile" value="speed">
                            <span><strong>Fast</strong><small>Smoothest over Wi-Fi · 60 FPS · 1024 px · 8 Mbps · 30 ms buffer</small></span>
                        </label>
                        <label class="mirror-setup-option">
                            <input type="radio" name="panelMirrorProfile" value="balanced" checked>
                            <span><strong>Balanced</strong><small>60 FPS · 1600 px · 12 Mbps</small></span>
                        </label>
                        <label class="mirror-setup-option">
                            <input type="radio" name="panelMirrorProfile" value="ultra">
                            <span><strong>Ultra</strong><small>Native size · 20 Mbps · up to 120 FPS*</small></span>
                        </label>
                    </fieldset>

                    <p class="mirror-setup-note">*FPS is a cap, not a guarantee — the device encoder, screen refresh rate and Wi&#8209;Fi decide what actually arrives.</p>
                </div>
                <div class="modal-foot">
                    <button class="btn btn-quiet" id="cancelMirrorSetupBtn" type="button">Cancel</button>
                    <button class="btn btn-primary" id="startMirrorSessionBtn" type="button"><i class="fas fa-play"></i> Start Mirroring</button>
                </div>
            </div>
        </div>`;
}
