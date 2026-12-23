(function () {
    class CodeCleanupModule {
        initCodeCleanup() {
            const scanButton = document.getElementById('runCodeCleanupBtn');
            if (scanButton) scanButton.addEventListener('click', () => this.runCodeCleanupScan());
            const results = document.getElementById('codeCleanupResults');
            if (results) {
                results.addEventListener('click', event => {
                    const button = event.target.closest('button[data-cleanup-action]');
                    if (!button) return;
                    const payload = {
                        file: button.dataset.file,
                        line: Number(button.dataset.line || 1),
                        column: Number(button.dataset.column || 1),
                        endLine: button.dataset.endLine ? Number(button.dataset.endLine) : undefined
                    };
                    const action = button.dataset.cleanupAction;
                    if (action === 'open') this.sendMessage('openCodeCleanupTarget', payload);
                    if (action === 'delete-file') this.sendMessage('deleteUnusedDartFile', payload);
                    if (action === 'remove-block') this.sendMessage('removeCommentedCodeBlock', payload);
                    if (action === 'uncomment-block') this.sendMessage('uncommentCodeBlock', payload);
                    if (action === 'remove-all-commented') this.sendMessage('removeAllCommentedCode', {});
                    if (action === 'remove-all-files') this.sendMessage('deleteAllUnusedDartFiles', {});
                });
            }
        }

        runCodeCleanupScan() {
            this.setCodeCleanupLoading(true);
            this.sendMessage('runCodeCleanupScan', {});
        }

        setCodeCleanupLoading(loading) {
            const button = document.getElementById('runCodeCleanupBtn');
            if (button) {
                button.disabled = Boolean(loading);
                button.innerHTML = loading
                    ? '<i class="fas fa-rotate fa-spin"></i> Analyzing project…'
                    : '<i class="fas fa-magnifying-glass-chart"></i> Scan Code & Packages';
            }
            const status = document.getElementById('codeCleanupStatus');
            if (status && loading) status.textContent = 'Running Dart Analyzer and project graph checks…';
        }

        renderCodeCleanupReport(report) {
            this.setCodeCleanupLoading(false);
            const results = document.getElementById('codeCleanupResults');
            const summary = document.getElementById('codeCleanupSummary');
            const status = document.getElementById('codeCleanupStatus');
            if (!results || !summary || !status) return;

            const findings = report.findings || [];
            const unusedFiles = report.unusedFiles || [];
            const unusedPackages = report.unusedPackages || [];
            const ofKind = kind => findings.filter(finding => finding.kind === kind);
            const deadCode = ofKind('dead-code');
            const unusedDeclarations = ofKind('unused-declaration');
            const ignoredResults = ofKind('ignored-result');
            const commentedFindings = ofKind('commented-code');
            const commentedLineCount = commentedFindings.reduce((sum, f) => sum + (f.lineCount || 1), 0);
            const knownKinds = ['dead-code', 'unused-declaration', 'ignored-result', 'commented-code'];
            const otherFindings = findings.filter(finding => !knownKinds.includes(finding.kind));
            // Only a file the scan judged safe may be offered for deletion.
            const deletableFiles = unusedFiles.filter(file => file.safeToDelete);
            // The panel asks for a decision on real candidates only. A package
            // with no Dart import but a pubspec section, a <name>.yaml or an
            // analysis_options entry is already configured, and a known CLI
            // tool is doing its job, so neither belongs in the review count.
            const packageCandidates = unusedPackages.filter(pkg => pkg.usageType !== 'config' && pkg.usageType !== 'tool');
            const packageTools = unusedPackages.filter(pkg => pkg.usageType === 'tool');
            const packageConfigured = unusedPackages.filter(pkg => pkg.usageType === 'config');

            summary.innerHTML = `
                <span><strong>${unusedFiles.length}</strong> unused files</span>
                <span><strong>${deadCode.length}</strong> dead code</span>
                <span><strong>${unusedDeclarations.length}</strong> unused declarations</span>
                <span><strong>${ignoredResults.length}</strong> ignored results</span>
                <span><strong>${commentedFindings.length}</strong> commented blocks (${commentedLineCount} lines)</span>
                <span><strong>${packageCandidates.length}</strong> package candidates</span>`;
            status.textContent = report.analyzerError
                ? `Static checks completed, but Dart Analyzer reported: ${report.analyzerError}`
                : 'Code cleanup scan complete. Review findings before changing code.';

            const bulkCommentedAction = commentedFindings.length > 0
                ? `<button class="btn btn-danger cleanup-bulk-btn" data-cleanup-action="remove-all-commented" type="button">Remove All (${commentedFindings.length})</button>`
                : '';

            const bulkFilesAction = deletableFiles.length > 0
                ? `<button class="btn btn-danger cleanup-bulk-btn" data-cleanup-action="remove-all-files" type="button">Remove All (${deletableFiles.length})</button>`
                : '';

            const packagesBanner = packageCandidates.length > 0
                ? `<div class="cleanup-advisory-callout">
                    <span class="cleanup-callout-icon">ℹ️</span>
                    <div class="cleanup-callout-text">
                        <strong>Review before removing:</strong> Packages listed here have no direct <code>import</code> in Dart files. Check if they are CLI tools, lints, or configured in <code>pubspec.yaml</code> before deleting them.
                    </div>
                </div>`
                : '';

            const filesBanner = unusedFiles.length > 0
                ? `<div class="cleanup-advisory-callout">
                    <span class="cleanup-callout-icon">🗑️</span>
                    <div class="cleanup-callout-text">Files here are not reachable from any <code>lib/**</code> file that declares <code>main()</code>. Deleting moves them to the OS trash, so they can be restored. Re-scan before deleting if the code changed.</div>
                </div>`
                : '';

            const analyzerBanner = `<div class="cleanup-advisory-callout">
                    <span class="cleanup-callout-icon">🔎</span>
                    <div class="cleanup-callout-text">Dart Analyzer findings have no automatic fix here: open the target and change the code yourself. Air Flutter never deletes a declaration on the analyzer's word alone.</div>
                </div>`;

            const ignoredResultBanner = `<div class="cleanup-advisory-callout">
                    <span class="cleanup-callout-icon">⚠️</span>
                    <div class="cleanup-callout-text">These calls still run: only their return value is ignored. Keep the call; use the value, or silence the warning with <code>unawaited(...)</code> or <code>// ignore: unused_result</code>.</div>
                </div>`;

            const groups = [
                this.cleanupGroup('Unused Dart files', unusedFiles.map(file => this.unusedFileRow(file)), bulkFilesAction, filesBanner),
                this.cleanupGroup('Dead code', deadCode.map(finding => this.findingRow(finding)), '', analyzerBanner),
                this.cleanupGroup('Unused declarations', unusedDeclarations.map(finding => this.findingRow(finding, this.declarationHint(finding))), '', analyzerBanner),
                this.cleanupGroup('Ignored return values (the call still runs)', ignoredResults.map(finding => this.findingRow(finding)), '', ignoredResultBanner),
                this.cleanupGroup('Commented-out code', commentedFindings.map(finding => this.commentedCodeRow(finding)), bulkCommentedAction),
                this.cleanupGroup('Unused packages (review)', packageCandidates.map(pkg => this.packageRow(pkg)), '', packagesBanner),
                this.cleanupGroup('CLI and generator tools', packageTools.map(pkg => this.packageRow(pkg))),
                this.cleanupGroup('Configured packages (safe to keep)', packageConfigured.map(pkg => this.packageRow(pkg)))
            ];
            if (otherFindings.length) {
                groups.push(this.cleanupGroup('Other analyzer findings', otherFindings.map(finding => this.findingRow(finding)), ''));
            }
            results.innerHTML = groups.join('');
        }

        cleanupGroup(title, rows, headerAction = '', bannerHtml = '') {
            return `
                <section class="cleanup-group">
                    <h3>
                        <span>${this.escapeHtml(title)} <em>${rows.length}</em></span>
                        ${headerAction}
                    </h3>
                    ${rows.length ? bannerHtml : ''}
                    <div>${rows.length ? rows.join('') : '<p class="cleanup-empty">No findings</p>'}</div>
                </section>`;
        }

        unusedFileRow(file) {
            const del = file.safeToDelete
                ? `<button class="btn btn-danger cleanup-delete" data-cleanup-action="delete-file" data-file="${this.escapeHtml(file.file)}">Delete</button>`
                : '';
            return this.cleanupRow(
                file.file,
                file.reason,
                `<button class="btn btn-quiet cleanup-open" data-cleanup-action="open" data-file="${this.escapeHtml(file.file)}">Open</button>${del}`
            );
        }

        /** Text-search findings are a guess; say so instead of implying the analyzer proved it. */
        declarationHint(finding) {
            return finding.code === 'possibly_unused_public_function'
                ? 'Text search only: no reference to this name appears anywhere in the project. Public API used by another package, a test, or a generated file still counts as used.'
                : '';
        }

        findingRow(finding, hint = '') {
            return this.cleanupRow(
                `${finding.file}:${finding.line}`,
                hint ? `${finding.message} ${hint}` : finding.message,
                `<button class="btn btn-quiet cleanup-open" data-cleanup-action="open" data-file="${this.escapeHtml(finding.file)}" data-line="${finding.line}" data-column="${finding.column}">Open target</button>`
            );
        }

        commentedCodeRow(finding) {
            const endLine = finding.endLine || finding.line;
            const rangeLabel = endLine > finding.line
                ? `${finding.file}:${finding.line}-${endLine}`
                : `${finding.file}:${finding.line}`;
            const previewSnippet = finding.uncommentedText
                ? `<code class="cleanup-code-preview">${this.escapeHtml(finding.uncommentedText.slice(0, 140))}${finding.uncommentedText.length > 140 ? '…' : ''}</code>`
                : '';
            const actions = `
                <button class="btn btn-quiet cleanup-open" data-cleanup-action="open" data-file="${this.escapeHtml(finding.file)}" data-line="${finding.line}" data-column="${finding.column}" data-end-line="${endLine}">Preview</button>
                <button class="btn btn-quiet cleanup-uncomment" data-cleanup-action="uncomment-block" data-file="${this.escapeHtml(finding.file)}" data-line="${finding.line}" data-end-line="${endLine}">Uncomment</button>
                <button class="btn btn-danger cleanup-delete" data-cleanup-action="remove-block" data-file="${this.escapeHtml(finding.file)}" data-line="${finding.line}" data-end-line="${endLine}">Remove</button>`;
            return `
                <div class="cleanup-row">
                    <div class="cleanup-info">
                        <span class="cleanup-title">${this.escapeHtml(rangeLabel)}</span>
                        <span class="cleanup-description">${this.escapeHtml(finding.message)}</span>
                        ${previewSnippet}
                    </div>
                    <div class="cleanup-actions">${actions}</div>
                </div>`;
        }

        packageRow(pkg) {
            let badgeClass = 'cleanup-badge-warning';
            let badgeIcon = '⚠️';
            let badgeText = 'Verify Usage';
            let descHtml = 'No Dart import found. Verify if used by native code or assets before removing.';

            if (pkg.usageType === 'config') {
                badgeClass = 'cleanup-badge-config';
                badgeIcon = '⚙️';
                badgeText = `Config: ${pkg.usageDetail || 'pubspec.yaml'}`;
                descHtml = `No Dart import found, but configured in <strong>${this.escapeHtml(pkg.usageDetail || 'project config')}</strong>. Safe to keep.`;
            } else if (pkg.usageType === 'tool') {
                badgeClass = 'cleanup-badge-tool';
                badgeIcon = '🛠️';
                badgeText = 'CLI / Dev Tool';
                descHtml = `CLI / Code generation tool (${this.escapeHtml(pkg.usageDetail || 'tool')}) without direct Dart imports.`;
            }

            return `
                <div class="cleanup-row cleanup-pkg-row">
                    <div class="cleanup-info">
                        <div class="cleanup-pkg-header">
                            <span class="cleanup-title">${this.escapeHtml(pkg.name)}</span>
                            <span class="cleanup-badge cleanup-badge-section">${this.escapeHtml(pkg.section)}</span>
                            <span class="cleanup-badge ${badgeClass}">${badgeIcon} ${this.escapeHtml(badgeText)}</span>
                        </div>
                        <span class="cleanup-description">${descHtml}</span>
                    </div>
                    <div class="cleanup-actions">
                        <button class="btn btn-quiet cleanup-open" data-cleanup-action="open" data-file="pubspec.yaml" data-line="${pkg.line}">Open pubspec</button>
                    </div>
                </div>`;
        }

        cleanupRow(title, description, actions) {
            return `
                <div class="cleanup-row">
                    <div class="cleanup-info">
                        <span class="cleanup-title">${this.escapeHtml(title)}</span>
                        <span class="cleanup-description">${this.escapeHtml(description)}</span>
                    </div>
                    <div class="cleanup-actions">${actions}</div>
                </div>`;
        }
    }

    window.AirFlutterCodeCleanupModule = CodeCleanupModule;
})();
