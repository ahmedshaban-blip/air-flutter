window.AirFlutterSigningKeyModule = class AirFlutterSigningKeyModule {
    initSigningKeyModal() {
        const modal = document.getElementById('signingKeyModal');
        if (!modal) return;

        const close = () => {
            if (!this.discardSigningPasswords()) return;
            this.resetSigningKeyResult();
            modal.hidden = true;
        };
        document.getElementById('closeSigningKeyModalBtn')?.addEventListener('click', close);
        document.getElementById('cancelSigningKeyBtn')?.addEventListener('click', close);
        document.getElementById('browseSigningKeyProjectBtn')?.addEventListener('click', () => this.sendMessage('selectSigningKeyProject', {}));

        modal.querySelectorAll('[data-signing-mode]').forEach(button => {
            button.addEventListener('click', () => {
                modal.querySelectorAll('[data-signing-mode]').forEach(item => item.classList.toggle('is-active', item === button));
                document.getElementById('signingKeyAdvancedFields').hidden = button.dataset.signingMode !== 'advanced';
            });
        });

        document.getElementById('signingUseSamePassword')?.addEventListener('change', event => {
            document.getElementById('signingKeyPasswordFields').hidden = event.target.checked;
        });

        document.getElementById('toggleSigningPasswordsBtn')?.addEventListener('click', event => {
            const passwordInputs = modal.querySelectorAll('input[type="password"], input[data-password-visible="true"]');
            const shouldShow = Array.from(passwordInputs).some(input => input.type === 'password');
            passwordInputs.forEach(input => {
                input.type = shouldShow ? 'text' : 'password';
                input.dataset.passwordVisible = shouldShow ? 'true' : 'false';
            });
            event.currentTarget.innerHTML = shouldShow
                ? '<i class="fas fa-eye-slash"></i> Hide'
                : '<i class="fas fa-eye"></i> Show';
        });

        document.getElementById('createSigningKeyBtn')?.addEventListener('click', () => this.submitSigningKey());
        document.getElementById('createAnotherSigningKeyBtn')?.addEventListener('click', () => {
            if (!this.discardSigningPasswords()) return;
            this.resetSigningKeyResult();
        });
        document.getElementById('clearSigningPasswordsBtn')?.addEventListener('click', () => {
            this.clearSigningPasswords();
            this.wipeSigningPasswordEchoes();
            this.signingKeyPasswordsPending = false;
            this.pendingSigningKey = undefined;
            document.getElementById('signingKeyPasswordRecall').hidden = true;
            this.showToast('Passwords cleared. They are only in android/key.properties now.', 'success');
        });
        ['signingKeyProjectPath', 'signingKeyFileName', 'signingKeyAlias', 'signingKeyFullName', 'signingStorePassword',
            'signingStorePasswordConfirm', 'signingAliasPassword', 'signingAliasPasswordConfirm', 'signingCountry', 'signingValidityDays'
        ].forEach(id => {
            const input = document.getElementById(id);
            if (!input) return;
            input.addEventListener('blur', () => this.renderSigningKeyFieldError(id));
            input.addEventListener('input', () => {
                this.renderSigningKeyFieldError(id);
                if (id === 'signingKeyFileName' || id === 'signingKeyProjectPath') this.scheduleSigningKeyFileCheck();
            });
        });
        document.getElementById('generateSigningPasswordBtn')?.addEventListener('click', () => this.generateSigningKeyPassword());
        document.getElementById('copySigningStorePasswordBtn')?.addEventListener('click', () => this.copySigningPassword('store'));
        document.getElementById('copySigningKeyPasswordBtn')?.addEventListener('click', () => this.copySigningPassword('key'));
        document.getElementById('copySigningKeyBase64Btn')?.addEventListener('click', () => this.copySigningKeyBase64());
        document.getElementById('showSigningCreateBtn')?.addEventListener('click', () => this.showSigningCreateView());
        document.getElementById('showSigningInspectBtn')?.addEventListener('click', () => this.showSigningInspectView());
        document.getElementById('browseSigningInspectPathBtn')?.addEventListener('click', () => this.sendMessage('selectSigningKeyFile', {}));
        document.getElementById('inspectSigningKeyBtn')?.addEventListener('click', () => this.submitSigningInspect());
        ['signingInspectPath', 'signingInspectPassword'].forEach(id => {
            const input = document.getElementById(id);
            if (!input) return;
            input.addEventListener('blur', () => this.renderSigningInspectFieldError(id));
            input.addEventListener('input', () => this.renderSigningInspectFieldError(id));
        });
        document.getElementById('copySigningGuideBtn')?.addEventListener('click', async () => {
            if (!this.signingKeyGuide) return;
            await this.copySigningText(this.signingKeyGuide, 'Complete signing guide copied');
        });
    }

    openSigningKeyModal(defaultPath) {
        const modal = document.getElementById('signingKeyModal');
        if (!modal) return;
        if (!this.discardSigningPasswords()) return;
        modal.hidden = false;
        this.resetSigningKeyResult();
        const projectInput = document.getElementById('signingKeyProjectPath');
        if (projectInput && defaultPath) projectInput.value = defaultPath;
        document.getElementById('signingKeyFullName')?.focus();
        this.sendMessage('checkSigningKeytool', {});
        if (projectInput?.value) this.scheduleSigningKeyFileCheck();
    }

    submitSigningKey() {
        const inputValue = id => document.getElementById(id)?.value?.trim() || '';
        const storePassword = document.getElementById('signingStorePassword')?.value || '';
        const storePasswordConfirm = document.getElementById('signingStorePasswordConfirm')?.value || '';
        const useSamePassword = document.getElementById('signingUseSamePassword')?.checked ?? true;
        const keyPassword = useSamePassword ? storePassword : (document.getElementById('signingAliasPassword')?.value || '');
        const keyPasswordConfirm = useSamePassword ? storePasswordConfirm : (document.getElementById('signingAliasPasswordConfirm')?.value || '');
        const validityDays = Number(inputValue('signingValidityDays') || 10000);
        const keySize = Number(inputValue('signingKeySize') || 2048);

        if (!this.validateSigningKeyForm()) {
            this.showToast('Check the highlighted fields before creating the key', 'error');
            return;
        }

        this.pendingSigningKey = {
            projectPath: inputValue('signingKeyProjectPath'),
            fileName: inputValue('signingKeyFileName'),
            alias: inputValue('signingKeyAlias'),
            storePassword,
            keyPassword,
            fullName: inputValue('signingKeyFullName'),
            organizationalUnit: inputValue('signingOrgUnit'),
            organization: inputValue('signingOrganization'),
            city: inputValue('signingCity'),
            state: inputValue('signingState'),
            countryCode: inputValue('signingCountry'),
            validityDays,
            keySize,
            storeType: inputValue('signingKeyStoreType') || 'PKCS12'
        };

        const button = document.getElementById('createSigningKeyBtn');
        button.disabled = true;
        button.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Creating securely…';
        this.sendMessage('createSigningKey', this.pendingSigningKey);
    }

    handleSigningKeyCreated(generatedKey) {
        const options = this.pendingSigningKey;
        if (!options) return;

        document.getElementById('signingKeyFormView').hidden = true;
        document.getElementById('signingKeyResultView').hidden = false;
        document.getElementById('signingKeyModalFoot').hidden = true;
        document.getElementById('signingKeyResultPath').textContent = generatedKey.keyPath;
        this.signingKeyPath = generatedKey.keyPath;

        // The guide and the steps are copied and pasted, so they never carry the
        // passwords: only the recall block below shows them.
        const keyProperties = `storePassword=<the password you entered>\nkeyPassword=<the password you entered>\nkeyAlias=${generatedKey.alias}\nstoreFile=${generatedKey.fileName}`;
        this.signingKeyGuide = this.buildSigningGuide(generatedKey, keyProperties);
        this.renderSigningSetupSummary(generatedKey);
        this.renderSigningKeyStatusList(generatedKey);
        this.renderSigningPasswordRecall(options);

        const gitignore = generatedKey.gitignoreUpdated
            ? `Written to .gitignore: android/key.properties and android/app/${generatedKey.fileName}.`
            : 'android/key.properties and the keystore were already in .gitignore.';
        const keyPropertiesStep = generatedKey.keyPropertiesWritten
            ? this.createSigningResultStep('android/key.properties', 'Written next to the keystore, with the four values Gradle reads.', keyProperties)
            : this.createSigningResultStep('android/key.properties', 'It already existed, so it was left untouched. Check it points at this key.', keyProperties);
        const base64 = [
            `PowerShell: [Convert]::ToBase64String([IO.File]::ReadAllBytes("${generatedKey.keyPath}")) | Set-Clipboard`,
            `macOS:      base64 -w0 "${generatedKey.keyPath}" | pbcopy`,
            `Linux:      base64 -w0 "${generatedKey.keyPath}" | xclip -selection clipboard`
        ].join('\n');

        const stepsList = document.getElementById('signingKeyResultSteps');
        stepsList.replaceChildren(
            this.createSigningResultStep('File location', 'No move is needed. The signing key is already in android/app.', generatedKey.keyPath),
            keyPropertiesStep,
            this.createSigningResultStep('Protect secrets from Git', gitignore, undefined),
            generatedKey.gradleWiringModified
                ? this.createSigningResultStep(
                    'Connect the release build',
                    `Wired: android/app/build.gradle now reads key.properties. The file it replaced is kept as ${generatedKey.gradleBackupPath || 'build.gradle.bak'}. Check it, then commit.`,
                    undefined
                )
                : this.createSigningResultStep(
                    'Connect the release build',
                    'Not wired automatically (no android { } block, or the file already reads key.properties). Merge this in so it does not duplicate what is there.',
                    this.buildGradleGuide(generatedKey)
                ),
            this.createSigningResultStep('Back up the key', 'Store the .jks file and both passwords in a secure, separate location. Never rely on the project copy as your only backup.'),
            this.createSigningResultStep('Add GitHub Actions secrets', 'Create KEYSTORE_BASE64, KEYSTORE_PASSWORD, KEY_PASSWORD, and KEY_ALIAS.', base64)
        );
    }

    renderSigningSetupSummary(generatedKey) {
        const summary = document.getElementById('signingKeySetupSummary');
        if (!summary) return;
        const parts = [];
        parts.push(generatedKey.keyPropertiesWritten ? 'android/key.properties written' : 'android/key.properties already existed');
        parts.push(generatedKey.gitignoreUpdated ? '.gitignore updated' : '.gitignore already listed both files');
        if (generatedKey.gradleWiringModified) parts.push('release signingConfig wired');
        const warnings = Array.isArray(generatedKey.warnings) ? generatedKey.warnings : [];
        summary.textContent = [...parts, ...warnings].join(' · ');
    }

    renderSigningPasswordRecall(options) {
        const recall = document.getElementById('signingKeyPasswordRecall');
        if (!recall) return;
        const storeEcho = document.getElementById('signingKeyStorePasswordEcho');
        const keyEcho = document.getElementById('signingKeyAliasPasswordEcho');
        if (storeEcho) storeEcho.textContent = options.storePassword;
        if (keyEcho) keyEcho.textContent = options.keyPassword;
        recall.hidden = false;
        this.signingKeyPasswordsPending = true;
        this.armSigningPasswordClear();
    }

    buildSigningGuide(generatedKey, keyProperties) {
        return [
            `ANDROID SIGNING KEY — NEXT STEPS`,
            `Key file: ${generatedKey.keyPath}`,
            `No move is needed: the file is already inside android/app.`,
            ``,
            `1. android/key.properties ${generatedKey.keyPropertiesWritten ? 'was written for you' : 'already existed, so check it'}:`,
            keyProperties,
            ``,
            `2. .gitignore ${generatedKey.gitignoreUpdated ? 'now lists' : 'already lists'} android/key.properties and android/app/${generatedKey.fileName}.`,
            ``,
            `3. Wire the release signingConfig (not applied automatically — merge with what is already in the file):`,
            this.buildGradleGuide(generatedKey),
            ``,
            `4. Back up ${generatedKey.fileName} and both passwords in a secure password manager. Losing the upload key can block future app updates.`,
            ``,
            `5. For GitHub Actions, create KEYSTORE_BASE64:`,
            `PowerShell: [Convert]::ToBase64String([IO.File]::ReadAllBytes("${generatedKey.keyPath}")) | Set-Clipboard`,
            `macOS:      base64 -w0 "${generatedKey.keyPath}" | pbcopy`,
            `Linux:      base64 -w0 "${generatedKey.keyPath}" | xclip -selection clipboard`,
            `Then add KEYSTORE_PASSWORD, KEY_PASSWORD, and KEY_ALIAS=${generatedKey.alias} as GitHub Actions secrets.`
        ].join('\n');
    }

    buildGradleGuide(generatedKey) {
        const groovyConfig = `def keystoreProperties = new Properties()\ndef keystorePropertiesFile = rootProject.file('key.properties')\nif (keystorePropertiesFile.exists()) {\n    keystoreProperties.load(new FileInputStream(keystorePropertiesFile))\n}\n\nandroid {\n    signingConfigs {\n        release {\n            if (keystorePropertiesFile.exists()) {\n                keyAlias keystoreProperties['keyAlias']\n                keyPassword keystoreProperties['keyPassword']\n                storeFile file(keystoreProperties['storeFile'])\n                storePassword keystoreProperties['storePassword']\n            }\n        }\n    }\n    buildTypes {\n        release {\n            signingConfig signingConfigs.release\n        }\n    }\n}`;
        const kotlinConfig = `import java.util.Properties\n\nval keystoreProperties = Properties()\nval keystorePropertiesFile = rootProject.file("key.properties")\nif (keystorePropertiesFile.exists()) {\n    keystorePropertiesFile.inputStream().use { keystoreProperties.load(it) }\n}\n\nandroid {\n    signingConfigs {\n        create("release") {\n            if (keystorePropertiesFile.exists()) {\n                keyAlias = keystoreProperties["keyAlias"] as String\n                keyPassword = keystoreProperties["keyPassword"] as String\n                storeFile = file(keystoreProperties["storeFile"] as String)\n                storePassword = keystoreProperties["storePassword"] as String\n            }\n        }\n    }\n    buildTypes {\n        getByName("release") {\n            signingConfig = signingConfigs.getByName("release")\n        }\n    }\n}`;
        return `Groovy — android/app/build.gradle:\n${groovyConfig}\n\nKotlin DSL — android/app/build.gradle.kts:\n${kotlinConfig}\n\nIn build.gradle.kts the import line goes at the very top, above plugins { }: without it, java resolves to Gradle's JavaPluginExtension and the build fails with \"Unresolved reference 'util'\".\n\nstoreFile resolves against android/app, which is where ${generatedKey.fileName} lives.`;
    }

    createSigningResultStep(title, description, code) {
        const item = document.createElement('li');
        const heading = document.createElement('strong');
        heading.textContent = title;
        const text = document.createElement('p');
        text.textContent = description;
        item.append(heading, text);
        if (code) {
            const pre = document.createElement('pre');
            const codeElement = document.createElement('code');
            codeElement.textContent = code;
            pre.append(codeElement);
            item.append(pre);
        }
        return item;
    }

    handleSigningKeyFailed(message) {
        const button = document.getElementById('createSigningKeyBtn');
        button.disabled = false;
        button.innerHTML = '<i class="fas fa-key"></i> Create Signing Key';
        this.showToast(message || 'Signing key creation failed', 'error');
    }

    /** True when it is safe to leave the result view; false when unsaved passwords are on screen. */
    discardSigningPasswords() {
        if (!this.signingKeyPasswordsPending) return true;
        this.showToast('Save both passwords first, then press "I saved them, clear the passwords".', 'error');
        document.getElementById('clearSigningPasswordsBtn')?.focus();
        return false;
    }

    resetSigningKeyResult() {
        document.getElementById('signingKeyFormView').hidden = false;
        document.getElementById('signingKeyResultView').hidden = true;
        document.getElementById('signingKeyModalFoot').hidden = false;
        const recall = document.getElementById('signingKeyPasswordRecall');
        if (recall) recall.hidden = true;
        const button = document.getElementById('createSigningKeyBtn');
        if (button) {
            button.disabled = false;
            button.innerHTML = '<i class="fas fa-key"></i> Create Signing Key';
        }
        this.pendingSigningKey = undefined;
        this.signingKeyGuide = undefined;
        this.signingKeyPasswordsPending = false;
        this.clearSigningPasswords();
        this.signingKeyPath = undefined;
    }

    async copySigningText(text, successMessage) {
        try {
            await navigator.clipboard.writeText(text);
            this.showToast(successMessage, 'success');
        } catch (_error) {
            this.showToast('Could not copy. Select the code block and copy it manually.', 'error');
        }
    }

    /** Takes the passwords out of the DOM, not just out of the inputs. */
    wipeSigningPasswordEchoes() {
        ['signingKeyStorePasswordEcho', 'signingKeyAliasPasswordEcho'].forEach(id => {
            const echo = document.getElementById(id);
            if (echo) echo.textContent = '';
        });
    }

    clearSigningPasswords() {
        this.disarmSigningPasswordClear();
        ['signingStorePassword', 'signingStorePasswordConfirm', 'signingAliasPassword', 'signingAliasPasswordConfirm'].forEach(id => {
            const input = document.getElementById(id);
            if (input) input.value = '';
        });
    }

    /** The message for one field, or '' when it is fine. Mirrors options.ts. */
    signingKeyFieldError(id) {
        const raw = document.getElementById(id)?.value ?? '';
        const value = raw.trim();
        const storePassword = document.getElementById('signingStorePassword')?.value || '';
        const storeConfirm = document.getElementById('signingStorePasswordConfirm')?.value || '';
        const useSamePassword = document.getElementById('signingUseSamePassword')?.checked ?? true;
        switch (id) {
            case 'signingKeyProjectPath':
                return value ? '' : 'Select the Flutter project folder.';
            case 'signingKeyFileName':
                if (!value) return 'Enter a key file name.';
                return /^[A-Za-z0-9._-]+(\.jks)?$/i.test(value)
                    ? ''
                    : 'Use letters, numbers, dots, underscores or hyphens only.';
            case 'signingKeyAlias':
                if (!value) return 'Enter a key alias.';
                return value.length > 100 ? 'Keep the alias to 100 characters or fewer.' : '';
            case 'signingKeyFullName':
                return value ? '' : 'Enter the certificate owner name.';
            case 'signingStorePassword':
                return storePassword.length >= 6 ? '' : 'Use at least 6 characters.';
            case 'signingStorePasswordConfirm':
                if (!storeConfirm && !storePassword) return '';
                return storeConfirm === storePassword ? '' : 'The two keystore passwords do not match.';
            case 'signingAliasPassword':
                if (useSamePassword) return '';
                return (document.getElementById('signingAliasPassword')?.value || '').length >= 6
                    ? ''
                    : 'Use at least 6 characters.';
            case 'signingAliasPasswordConfirm':
                if (useSamePassword) return '';
                return (document.getElementById('signingAliasPasswordConfirm')?.value || '') ===
                    (document.getElementById('signingAliasPassword')?.value || '')
                    ? ''
                    : 'The two key passwords do not match.';
            case 'signingCountry':
                return !value || /^[A-Za-z]{2}$/.test(value) ? '' : 'Use the two-letter country code, e.g. EG or US.';
            case 'signingValidityDays': {
                const days = Number(value || '10000');
                return Number.isInteger(days) && days >= 1 ? '' : 'Enter a whole number of days, 1 or more.';
            }
            default:
                return '';
        }
    }

    /** Shows or hides one field error, and links it to the input for screen readers. */
    renderSigningKeyFieldError(id) {
        const input = document.getElementById(id);
        const error = document.getElementById(`${id}Error`);
        if (!input || !error) return '';
        const message = this.signingKeyFieldError(id);
        error.textContent = message;
        error.hidden = !message;
        if (message) {
            input.setAttribute('aria-invalid', 'true');
            error.id = `${id}Error`;
        } else {
            input.removeAttribute('aria-invalid');
        }
        return message;
    }

    /** Validates every field, focuses the first bad one, and reports whether the form may be sent. */
    validateSigningKeyForm() {
        const ids = [
            'signingKeyProjectPath', 'signingKeyFileName', 'signingKeyAlias', 'signingKeyFullName',
            'signingStorePassword', 'signingStorePasswordConfirm', 'signingAliasPassword',
            'signingAliasPasswordConfirm', 'signingCountry', 'signingValidityDays'
        ];
        let firstInvalid = '';
        for (const id of ids) {
            if (this.renderSigningKeyFieldError(id) && !firstInvalid) firstInvalid = id;
        }
        if (firstInvalid) document.getElementById(firstInvalid)?.focus();
        return !firstInvalid;
    }

    /** A password from the webview's own crypto source, never the non-crypto generator. */
    randomSigningPassword(length) {
        const cryptoObject = window.crypto;
        if (!cryptoObject || typeof cryptoObject.getRandomValues !== 'function') return '';
        const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*-_=+';
        const bytes = new Uint8Array(length);
        cryptoObject.getRandomValues(bytes);
        let password = '';
        for (let index = 0; index < length; index += 1) {
            password += alphabet[bytes[index] % alphabet.length];
        }
        return password;
    }

    generateSigningKeyPassword() {
        const password = this.randomSigningPassword(20);
        if (!password) {
            this.showToast('This panel cannot generate a secure password. Type one instead.', 'error');
            return;
        }
        const fill = id => {
            const input = document.getElementById(id);
            if (input) input.value = password;
        };
        fill('signingStorePassword');
        fill('signingStorePasswordConfirm');
        if (!(document.getElementById('signingUseSamePassword')?.checked ?? true)) {
            fill('signingAliasPassword');
            fill('signingAliasPasswordConfirm');
        }
        ['signingStorePassword', 'signingStorePasswordConfirm', 'signingAliasPassword', 'signingAliasPasswordConfirm']
            .forEach(id => this.renderSigningKeyFieldError(id));
        this.showToast('Strong password generated. Save it before you create the key.', 'success');
    }

    copySigningPassword(which) {
        const echo = document.getElementById(which === 'store' ? 'signingKeyStorePasswordEcho' : 'signingKeyAliasPasswordEcho');
        const text = echo?.textContent || '';
        if (!text) return;
        this.copySigningText(text, which === 'store' ? 'Keystore password copied' : 'Key password copied');
    }

    copySigningKeyBase64() {
        if (!this.signingKeyPath) return;
        this.sendMessage('copySigningKeyBase64', { keyPath: this.signingKeyPath });
    }

    handleSigningKeyBase64Copied(message) {
        this.showToast(message?.message || 'Base64 copied. Paste it into the KEYSTORE_BASE64 secret.', 'success');
    }

    /** Ready-with-path or missing, before the user fills anything in. */
    handleSigningKeytoolStatus(status) {
        const badge = document.getElementById('signingKeyKeytoolBadge');
        if (!badge) return;
        const available = Boolean(status && status.available);
        badge.classList.toggle('is-ready', available);
        badge.classList.toggle('is-missing', !available);
        badge.replaceChildren();
        const icon = document.createElement('i');
        icon.className = available ? 'fas fa-circle-check' : 'fas fa-triangle-exclamation';
        icon.setAttribute('aria-hidden', 'true');
        const text = document.createElement('span');
        text.textContent = available
            ? `keytool ready${status && status.path ? ` · ${status.path}` : ''}`
            : 'keytool was not found. Install JDK 17 or Android Studio, then reopen this panel.';
        badge.append(icon, text);
        badge.hidden = false;
    }

    /** Asks the host whether android/app already holds this file name. */
    scheduleSigningKeyFileCheck() {
        if (this.signingKeyFileCheckTimer) clearTimeout(this.signingKeyFileCheckTimer);
        this.signingKeyFileCheckTimer = setTimeout(() => {
            const projectPath = document.getElementById('signingKeyProjectPath')?.value?.trim() || '';
            const fileName = document.getElementById('signingKeyFileName')?.value?.trim() || '';
            if (!projectPath || !fileName) return;
            this.sendMessage('checkSigningKeyFile', { projectPath, fileName });
        }, 300);
    }

    handleSigningKeyFileStatus(status) {
        const conflict = document.getElementById('signingKeyFileNameConflict');
        if (!conflict) return;
        const exists = Boolean(status && status.exists);
        conflict.textContent = exists
            ? `android/app/${status.fileName} already exists. Choose another name, or inspect the existing key.`
            : '';
        conflict.hidden = !exists;
    }

    /** Two minutes of on-screen passwords, then they are gone. */
    armSigningPasswordClear() {
        this.disarmSigningPasswordClear();
        const delay = Number(this.signingPasswordClearMs ?? 120000);
        if (!Number.isFinite(delay) || delay <= 0) return;
        const handle = setTimeout(() => {
            this.clearSigningPasswords();
            this.wipeSigningPasswordEchoes();
            this.signingKeyPasswordsPending = false;
            this.pendingSigningKey = undefined;
            const recall = document.getElementById('signingKeyPasswordRecall');
            if (recall) recall.hidden = true;
            this.showToast('Passwords cleared from the screen after two minutes. They are still in android/key.properties.', 'success');
        }, delay);
        // Node returns a handle that can be detached; a browser returns a number.
        if (handle && typeof handle.unref === 'function') handle.unref();
        this.signingPasswordClearTimer = handle;
    }

    disarmSigningPasswordClear() {
        if (this.signingPasswordClearTimer) {
            clearTimeout(this.signingPasswordClearTimer);
            this.signingPasswordClearTimer = undefined;
        }
    }

    /** Names the real state of key.properties, .gitignore and the Gradle step. */
    renderSigningKeyStatusList(generatedKey) {
        const list = document.getElementById('signingKeyStatusList');
        if (!list) return;
        const rows = [];
        const push = (state, title, detail) => rows.push({ state, title, detail });

        if (generatedKey.keyPropertiesStatus === 'created') push('ok', 'android/key.properties', 'Created with the four values Gradle reads.');
        else if (generatedKey.keyPropertiesStatus === 'existed') push('warn', 'android/key.properties', 'Already existed, so it was left untouched. Check it points at this key.');
        else if (generatedKey.keyPropertiesStatus === 'failed') push('fail', 'android/key.properties', 'Could not be written. Add it by hand from the guide.');

        if (generatedKey.gitignoreStatus === 'updated') push('ok', '.gitignore', 'Updated to keep the key and key.properties out of Git.');
        else if (generatedKey.gitignoreStatus === 'already-ignored') push('ok', '.gitignore', 'Already ignores both files.');
        else if (generatedKey.gitignoreStatus === 'failed') push('fail', '.gitignore', 'Could not be updated. Add android/key.properties and the keystore by hand.');

        if (generatedKey.gradleWiringStatus === 'wired') push('ok', 'android/app/build.gradle', 'Release signingConfig wired to key.properties.');
        else if (generatedKey.gradleWiringStatus === 'skipped') push('warn', 'android/app/build.gradle', `Not wired: ${generatedKey.gradleWiringReason || 'the file already has its own signing setup'}.`);
        else if (generatedKey.gradleWiringStatus === 'failed') push('fail', 'android/app/build.gradle', `Could not be updated: ${generatedKey.gradleWiringReason || 'unknown error'}.`);

        list.replaceChildren(...rows.map(row => {
            const item = document.createElement('li');
            item.className = `signing-key-status is-${row.state}`;
            const title = document.createElement('strong');
            title.textContent = row.title;
            const detail = document.createElement('span');
            detail.textContent = row.detail;
            item.append(title, detail);
            return item;
        }));
    }

    /** Switches the studio to the read-only keystore inspector. */
    showSigningInspectView() {
        const create = document.getElementById('signingKeyFormView');
        const inspect = document.getElementById('signingKeyInspectView');
        if (create) create.hidden = true;
        if (inspect) inspect.hidden = false;
        document.getElementById('showSigningCreateBtn')?.classList.remove('is-active');
        document.getElementById('showSigningCreateBtn')?.setAttribute('aria-pressed', 'false');
        document.getElementById('showSigningInspectBtn')?.classList.add('is-active');
        document.getElementById('showSigningInspectBtn')?.setAttribute('aria-pressed', 'true');
        document.getElementById('createSigningKeyBtn').hidden = true;
        document.getElementById('signingInspectPath')?.focus();
    }

    showSigningCreateView() {
        const create = document.getElementById('signingKeyFormView');
        const inspect = document.getElementById('signingKeyInspectView');
        if (create) create.hidden = false;
        if (inspect) inspect.hidden = true;
        document.getElementById('showSigningInspectBtn')?.classList.remove('is-active');
        document.getElementById('showSigningInspectBtn')?.setAttribute('aria-pressed', 'false');
        document.getElementById('showSigningCreateBtn')?.classList.add('is-active');
        document.getElementById('showSigningCreateBtn')?.setAttribute('aria-pressed', 'true');
        document.getElementById('createSigningKeyBtn').hidden = false;
    }

    signingInspectFieldError(id) {
        const value = document.getElementById(id)?.value?.trim() || '';
        if (id === 'signingInspectPath') return value ? '' : 'Choose the keystore file to read.';
        if (id === 'signingInspectPassword') return value ? '' : 'Enter the keystore password.';
        return '';
    }

    renderSigningInspectFieldError(id) {
        const input = document.getElementById(id);
        const error = document.getElementById(`${id}Error`);
        if (!input || !error) return '';
        const message = this.signingInspectFieldError(id);
        error.textContent = message;
        error.hidden = !message;
        if (message) input.setAttribute('aria-invalid', 'true');
        else input.removeAttribute('aria-invalid');
        return message;
    }

    submitSigningInspect() {
        const ids = ['signingInspectPath', 'signingInspectPassword'];
        let firstInvalid = '';
        for (const id of ids) {
            if (this.renderSigningInspectFieldError(id) && !firstInvalid) firstInvalid = id;
        }
        if (firstInvalid) {
            document.getElementById(firstInvalid)?.focus();
            return;
        }
        const button = document.getElementById('inspectSigningKeyBtn');
        button.disabled = true;
        button.innerHTML = '<i class="fas fa-spinner fa-spin" aria-hidden="true"></i> Reading key…';
        this.sendMessage('inspectSigningKey', {
            keyPath: document.getElementById('signingInspectPath').value.trim(),
            storePassword: document.getElementById('signingInspectPassword').value
        });
    }

    handleSigningKeyInspectPath(message) {
        const input = document.getElementById('signingInspectPath');
        if (input && message && message.path) input.value = message.path;
        this.renderSigningInspectFieldError('signingInspectPath');
    }

    resetSigningInspectButton() {
        const button = document.getElementById('inspectSigningKeyBtn');
        if (!button) return;
        button.disabled = false;
        button.innerHTML = '<i class="fas fa-magnifying-glass" aria-hidden="true"></i> Inspect key';
    }

    /** Alias, algorithm, validity and both fingerprints, each with its own copy action. */
    handleSigningKeyInspected(inspection) {
        this.resetSigningInspectButton();
        const result = document.getElementById('signingInspectResult');
        const summary = document.getElementById('signingInspectSummary');
        const list = document.getElementById('signingInspectAliases');
        if (!result || !summary || !list) return;
        const aliases = Array.isArray(inspection?.aliases) ? inspection.aliases : [];
        summary.textContent = `${inspection?.storeType || 'Keystore'} · ${aliases.length} ${aliases.length === 1 ? 'entry' : 'entries'}`;
        list.replaceChildren(...aliases.map(alias => this.createSigningInspectEntry(alias)));
        result.hidden = false;
        if (aliases.length === 0) {
            this.showToast('The keystore was read but has no entries.', 'error');
        }
    }

    handleSigningKeyInspectFailed(message) {
        this.resetSigningInspectButton();
        const text = message?.message || 'The keystore could not be read.';
        const passwordError = document.getElementById('signingInspectPasswordError');
        if (passwordError) {
            passwordError.textContent = text;
            passwordError.hidden = false;
        }
        document.getElementById('signingInspectPassword')?.setAttribute('aria-invalid', 'true');
        this.showToast(text, 'error');
    }

    createSigningInspectEntry(alias) {
        const item = document.createElement('li');
        item.className = 'signing-key-inspect-alias';

        const heading = document.createElement('strong');
        heading.textContent = alias.alias;
        item.append(heading);

        const facts = [
            ['Key algorithm', alias.keyAlgorithm],
            ['Valid from', alias.validFrom],
            ['Valid until', alias.validUntil]
        ].filter(([, value]) => Boolean(value));
        for (const [label, value] of facts) {
            const row = document.createElement('p');
            row.className = 'signing-key-inspect-fact';
            const name = document.createElement('span');
            name.textContent = `${label}: `;
            const detail = document.createElement('span');
            detail.textContent = value;
            row.append(name, detail);
            item.append(row);
        }

        for (const [label, value, id] of [['SHA-1', alias.sha1, 'sha1'], ['SHA-256', alias.sha256, 'sha256']]) {
            if (!value) continue;
            const row = document.createElement('p');
            row.className = 'signing-key-inspect-fact is-fingerprint';
            const name = document.createElement('span');
            name.textContent = `${label}: `;
            const code = document.createElement('code');
            code.textContent = value;
            const copy = document.createElement('button');
            copy.type = 'button';
            copy.className = 'signing-key-copy';
            copy.setAttribute('aria-label', `Copy the ${label} fingerprint for ${alias.alias}`);
            copy.dataset.signingFingerprint = `${id}:${alias.alias}`;
            const icon = document.createElement('i');
            icon.className = 'fas fa-copy';
            icon.setAttribute('aria-hidden', 'true');
            copy.append(icon);
            copy.addEventListener('click', () => this.copySigningText(value, `${label} fingerprint copied`));
            row.append(name, code, copy);
            item.append(row);
        }

        return item;
    }
};
