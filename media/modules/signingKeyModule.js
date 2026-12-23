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
            this.signingKeyPasswordsPending = false;
            this.pendingSigningKey = undefined;
            document.getElementById('signingKeyPasswordRecall').hidden = true;
            this.showToast('Passwords cleared. They are only in android/key.properties now.', 'success');
        });
        document.getElementById('copySigningGuideBtn')?.addEventListener('click', async () => {
            if (!this.signingKeyGuide) return;
            await this.copySigningText(this.signingKeyGuide, 'Complete signing guide copied');
        });
        document.getElementById('copySigningKeyPropertiesBtn')?.addEventListener('click', async () => {
            if (!this.signingKeyProperties) return;
            await this.copySigningText(this.signingKeyProperties, 'key.properties copied');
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

        const required = [
            ['signingKeyProjectPath', 'Select a Flutter project'],
            ['signingKeyFileName', 'Enter a key file name'],
            ['signingKeyAlias', 'Enter a key alias'],
            ['signingKeyFullName', 'Enter the certificate owner name']
        ];
        for (const [id, message] of required) {
            if (!inputValue(id)) {
                this.showToast(message, 'error');
                document.getElementById(id)?.focus();
                return;
            }
        }
        if (storePassword.length < 6) {
            this.showToast('Keystore password must contain at least 6 characters', 'error');
            document.getElementById('signingStorePassword')?.focus();
            return;
        }
        if (storePassword !== storePasswordConfirm) {
            this.showToast('Keystore passwords do not match', 'error');
            return;
        }
        if (keyPassword.length < 6 || keyPassword !== keyPasswordConfirm) {
            this.showToast('Key passwords must match and contain at least 6 characters', 'error');
            return;
        }
        if (!Number.isInteger(validityDays) || validityDays < 1) {
            this.showToast('Validity must be a positive whole number of days', 'error');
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
            keySize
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

        const keyProperties = `storePassword=${options.storePassword}\nkeyPassword=${options.keyPassword}\nkeyAlias=${generatedKey.alias}\nstoreFile=${generatedKey.fileName}`;
        this.signingKeyProperties = keyProperties;
        this.signingKeyGuide = this.buildSigningGuide(generatedKey, keyProperties);
        this.renderSigningSetupSummary(generatedKey);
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
        const groovyConfig = `def keystoreProperties = new Properties()\ndef keystorePropertiesFile = rootProject.file('key.properties')\nif (keystorePropertiesFile.exists()) {\n    keystoreProperties.load(new FileInputStream(keystorePropertiesFile))\n}\n\nandroid {\n    signingConfigs {\n        release {\n            keyAlias keystoreProperties['keyAlias']\n            keyPassword keystoreProperties['keyPassword']\n            storeFile keystoreProperties['storeFile'] ? file(keystoreProperties['storeFile']) : null\n            storePassword keystoreProperties['storePassword']\n        }\n    }\n    buildTypes {\n        release {\n            signingConfig signingConfigs.release\n        }\n    }\n}`;
        const kotlinConfig = `import java.util.Properties\n\nval keystoreProperties = Properties()\nval keystorePropertiesFile = rootProject.file("key.properties")\nif (keystorePropertiesFile.exists()) {\n    keystorePropertiesFile.inputStream().use { keystoreProperties.load(it) }\n}\n\nandroid {\n    signingConfigs {\n        create("release") {\n            keyAlias = keystoreProperties["keyAlias"] as String\n            keyPassword = keystoreProperties["keyPassword"] as String\n            storeFile = file(keystoreProperties["storeFile"] as String)\n            storePassword = keystoreProperties["storePassword"] as String\n        }\n    }\n    buildTypes {\n        getByName("release") {\n            signingConfig = signingConfigs.getByName("release")\n        }\n    }\n}`;
        return `Groovy — android/app/build.gradle:\n${groovyConfig}\n\nKotlin DSL — android/app/build.gradle.kts:\n${kotlinConfig}\n\nstoreFile resolves against android/app, which is where ${generatedKey.fileName} lives.`;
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
        this.signingKeyProperties = undefined;
        this.signingKeyPasswordsPending = false;
        this.clearSigningPasswords();
    }

    async copySigningText(text, successMessage) {
        try {
            await navigator.clipboard.writeText(text);
            this.showToast(successMessage, 'success');
        } catch (_error) {
            this.showToast('Could not copy. Select the code block and copy it manually.', 'error');
        }
    }

    clearSigningPasswords() {
        ['signingStorePassword', 'signingStorePasswordConfirm', 'signingAliasPassword', 'signingAliasPasswordConfirm'].forEach(id => {
            const input = document.getElementById(id);
            if (input) input.value = '';
        });
    }
};
