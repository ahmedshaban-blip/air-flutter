// Compatibility Doctor - Configurator & Diff View Module
window.AirFlutterCompatConfigModule = class AirFlutterCompatConfigModule {
    /**
     * Fills the version selects from the matrix the host sent.
     *
     * There is no hard-coded fallback list: a fallback would offer versions
     * this build knows nothing about. The project's own version is always an
     * option, so a project newer than the matrix is shown as itself instead of
     * being silently pre-selected down to the newest matrix entry.
     */
    populateVersionConfigurator(report, availableVersions, rules) {
        const versions = availableVersions;
        const agpSelect = document.getElementById('configAgpSelect');
        const gradleSelect = document.getElementById('configGradleSelect');
        const kotlinSelect = document.getElementById('configKotlinSelect');
        const javaSelect = document.getElementById('configJavaSelect');
        const iosSelect = document.getElementById('configIosSelect');

        if (!agpSelect) return;

        if (!versions || !Array.isArray(versions.agp) || versions.agp.length === 0) {
            this.updateConfigStatusBanner(false, '');
            const textEl = document.getElementById('configStatusText');
            if (textEl) {
                textEl.textContent = 'No version list arrived with the scan, so the configurator cannot offer versions. Re-scan the project.';
            }
            return;
        }

        const recommended = (this.compatMatrix && this.compatMatrix.recommended) || {};
        const latestAgp = recommended.agp || versions.agp[0];
        const latestKotlin = recommended.kotlin || versions.kotlin[0];
        const iosMin = (this.compatMatrix && this.compatMatrix.ios && this.compatMatrix.ios.minDeploymentTarget) || '13.0';

        const currentAgp = report.gradle ? report.gradle.agpVersion : null;
        const currentGradle = report.gradle ? report.gradle.gradleVersion : null;
        const currentKotlin = report.gradle ? report.gradle.kotlinVersion : null;
        const currentIos = report.podfile ? report.podfile.deploymentTarget : null;
        const currentJava = this.currentJavaTarget(report);

        this.compatCurrent = {
            agp: currentAgp || null,
            gradle: currentGradle || null,
            kotlin: currentKotlin || null,
            java: currentJava,
            ios: currentIos || null
        };

        const optionNotes = (value, list, latest) => {
            const notes = [];
            if (value === latest) notes.push('Latest Verified');
            if (!list.includes(value)) notes.push('current, not in matrix');
            return notes.length ? ` (${notes.join(', ')})` : '';
        };

        const fill = (select, list, current, latest, decorate) => {
            if (!select) return;
            const options = current && !list.includes(current) ? [...list, current] : list.slice();
            select.innerHTML = options
                .map(value => `<option value="${value}">${decorate ? decorate(value) : value}${optionNotes(value, list, latest)}</option>`)
                .join('');
            select.value = current && options.includes(current) ? current : latest;
        };

        fill(agpSelect, versions.agp, currentAgp, latestAgp);
        fill(gradleSelect, versions.gradle, currentGradle, versions.gradle[0], value => `Gradle ${value}`);
        fill(kotlinSelect, versions.kotlin, currentKotlin, latestKotlin);

        if (javaSelect) {
            const javaList = Array.isArray(versions.java) ? versions.java.slice() : [];
            if (currentJava && !javaList.includes(currentJava)) javaList.push(currentJava);
            javaList.sort((left, right) => left - right);
            javaSelect.innerHTML = javaList
                .map(value => `<option value="${value}">JDK ${value} (source/target ${value})</option>`)
                .join('');
            javaSelect.value = String(currentJava || recommended.java || 17);
        }

        if (iosSelect) {
            const iosList = Array.isArray(versions.ios) ? versions.ios.slice() : [];
            const deprecated = ['11.0', '12.0'];
            iosSelect.innerHTML = iosList
                .map(value => {
                    const notes = [];
                    if (deprecated.includes(value)) notes.push('Deprecated');
                    if (value === iosMin) notes.push('Recommended Min');
                    if (currentIos && value === currentIos) notes.push('current');
                    if (currentIos && !iosList.includes(currentIos) && value === currentIos) notes.push('not in matrix');
                    return `<option value="${value}">iOS ${value}${notes.length ? ` (${notes.join(', ')})` : ''}</option>`;
                })
                .join('');
            if (currentIos && !iosList.includes(currentIos)) {
                iosSelect.innerHTML += `<option value="${currentIos}">iOS ${currentIos} (current, not in matrix)</option>`;
            }
            iosSelect.value = currentIos || iosMin;
        }

        this.syncAndroidStack('agp');
    }

    /**
     * The Java compile target the project already uses, as a number.
     * `JavaVersion.VERSION_1_8` is 8, `VERSION_21` is 21, and jvmTarget "1.8" is 8.
     */
    currentJavaTarget(report) {
        const javaConfig = report && report.gradle ? report.gradle.javaConfig : null;
        if (!javaConfig) return null;

        const compat = javaConfig.sourceCompatibility || javaConfig.targetCompatibility;
        if (compat) {
            const match = String(compat).match(/VERSION_([0-9_]+)/);
            if (match) {
                const raw = match[1];
                if (raw === '1_8') return 8;
                const parsed = parseInt(raw.replace(/_/g, ''), 10);
                if (!Number.isNaN(parsed)) return parsed;
            }
        }
        if (javaConfig.jvmTarget) {
            const raw = String(javaConfig.jvmTarget);
            if (raw === '1.8') return 8;
            const parsed = parseInt(raw, 10);
            if (!Number.isNaN(parsed)) return parsed;
        }
        return null;
    }

    onConfigAgpChanged() {
        this.syncAndroidStack('agp');
    }

    /**
     * Keeps the four Android fields on one verified stack.
     *
     * A field is never moved below the value the project already has: an
     * auto-sync that quietly downgrades Gradle or Java is the same bug as
     * offering a downgrade by hand.
     */
    syncAndroidStack(changedField) {
        const agpSelect = document.getElementById('configAgpSelect');
        const gradleSelect = document.getElementById('configGradleSelect');
        const kotlinSelect = document.getElementById('configKotlinSelect');
        const javaSelect = document.getElementById('configJavaSelect');
        if (!agpSelect || !gradleSelect || !kotlinSelect || !javaSelect) return;

        const versions = this.compatAvailableVersions;
        const rules = this.compatRules || [];
        if (!versions || rules.length === 0) return;

        const current = this.compatCurrent || {};
        const selectedValue = {
            agp: agpSelect.value,
            gradle: gradleSelect.value,
            kotlin: kotlinSelect.value,
            java: javaSelect.value
        }[changedField];
        const rule = this.findRuleForSelection(changedField, selectedValue, rules, versions);
        if (!rule) {
            this.updateConfigStatusBanner(false, changedField);
            return;
        }

        if (changedField !== 'agp') {
            const candidates = versions.agp.filter(version => this.versionSatisfies(version, rule.agpRange));
            const floor = current.agp;
            const chosen = (floor && candidates.includes(floor))
                ? floor
                : candidates.find(version => !floor || this.compareVersions(version, floor) >= 0) || candidates[candidates.length - 1];
            if (chosen) agpSelect.value = chosen;
        }
        if (changedField !== 'gradle') {
            gradleSelect.value = this.pickRecommendedVersion(
                versions.gradle, rule.compatibleGradle, rule.recommendedGradle, current.gradle
            );
        }
        if (changedField !== 'kotlin') {
            kotlinSelect.value = this.pickRecommendedVersion(
                versions.kotlin, rule.compatibleKotlin, rule.recommendedKotlin, current.kotlin
            );
        }
        if (changedField !== 'java') {
            const floor = current.java || 0;
            javaSelect.value = String(Math.max(rule.minJava, floor));
        }

        this.updateConfigStatusBanner(true, changedField);
    }

    findRuleForSelection(changedField, selectedValue, rules, versions) {
        if (changedField === 'agp') {
            return rules.find(rule => this.versionSatisfies(selectedValue, rule.agpRange));
        }
        if (changedField === 'gradle') {
            return rules.find(rule =>
                this.versionSatisfies(selectedValue, rule.compatibleGradle) &&
                versions.agp.some(version => this.versionSatisfies(version, rule.agpRange))
            );
        }
        if (changedField === 'kotlin') {
            return rules.find(rule =>
                this.versionSatisfies(selectedValue, rule.compatibleKotlin) &&
                versions.agp.some(version => this.versionSatisfies(version, rule.agpRange))
            );
        }
        const selectedJava = Number(selectedValue);
        return rules.find(rule =>
            selectedJava >= rule.minJava &&
            versions.agp.some(version => this.versionSatisfies(version, rule.agpRange))
        );
    }

    /**
     * Picks a compatible version, never one below `floorVersion` when the rule
     * allows anything at or above it.
     */
    pickRecommendedVersion(availableVersions, compatibleRange, recommendedVersion, floorVersion) {
        const compatible = availableVersions.filter(version => this.versionSatisfies(version, compatibleRange));
        const aboveFloor = floorVersion
            ? compatible.filter(version => this.compareVersions(version, floorVersion) >= 0)
            : compatible;
        const pool = aboveFloor.length > 0 ? aboveFloor : compatible;

        if (pool.includes(recommendedVersion)) {
            return recommendedVersion;
        }
        const sorted = pool.slice().sort((left, right) => this.compareVersions(left, right));
        return sorted.find(version => this.compareVersions(version, recommendedVersion) >= 0)
            || sorted[sorted.length - 1]
            || availableVersions[0];
    }

    versionSatisfies(version, rangeExpression) {
        return rangeExpression.trim().split(/\s+/).every(clause => {
            const match = clause.match(/^([><=]+)?(.+)$/);
            if (!match) return true;
            const comparison = this.compareVersions(version, match[2]);
            const operator = match[1] || '=';
            if (operator === '>=') return comparison >= 0;
            if (operator === '>') return comparison > 0;
            if (operator === '<=') return comparison <= 0;
            if (operator === '<') return comparison < 0;
            return comparison === 0;
        });
    }

    compareVersions(leftVersion, rightVersion) {
        const left = leftVersion.split('.').map(Number);
        const right = rightVersion.split('.').map(Number);
        for (let index = 0; index < 3; index += 1) {
            const difference = (left[index] || 0) - (right[index] || 0);
            if (difference !== 0) return difference < 0 ? -1 : 1;
        }
        return 0;
    }

    updateConfigStatusBanner(isCompatible = true, changedField = '') {
        const banner = document.getElementById('configStatusBanner');
        const textEl = document.getElementById('configStatusText');
        const agpSelect = document.getElementById('configAgpSelect');
        const gradleSelect = document.getElementById('configGradleSelect');
        const javaSelect = document.getElementById('configJavaSelect');
        const kotlinSelect = document.getElementById('configKotlinSelect');

        if (!banner || !textEl || !agpSelect || !gradleSelect) return;

        const agp = agpSelect.value;
        const gradle = gradleSelect.value;
        const java = javaSelect ? javaSelect.value : '17';
        const kotlin = kotlinSelect ? kotlinSelect.value : '';

        banner.className = `compat-status-card ${isCompatible ? 'is-success' : 'is-error'}`;
        banner.style.padding = '10px 14px';
        banner.style.marginTop = '10px';
        if (!isCompatible) {
            textEl.textContent = `The bundled matrix does not cover AGP ${agp} with Gradle ${gradle}: no verified compatible stack was found for this selection.`;
            return;
        }
        const sourceLabels = { agp: 'AGP', gradle: 'Gradle', kotlin: 'Kotlin', java: 'Java' };
        const syncNote = changedField ? `Auto-synced from ${sourceLabels[changedField]}. ` : '';
        textEl.innerHTML = `<strong>${syncNote}Selected Stack:</strong> AGP ${agp} &harr; Gradle ${gradle} &harr; JDK ${java}${kotlin ? ` &harr; Kotlin ${kotlin}` : ''}`;
    }

    prepareCustomStackDiffs() {
        const report = this.currentCompatReport;
        if (!report) {
            this.showToast('Please wait for scan results before customizing.', 'warning');
            return;
        }

        const agpSelect = document.getElementById('configAgpSelect');
        const gradleSelect = document.getElementById('configGradleSelect');
        const kotlinSelect = document.getElementById('configKotlinSelect');
        const javaSelect = document.getElementById('configJavaSelect');
        const iosSelect = document.getElementById('configIosSelect');

        const targetAgp = agpSelect ? agpSelect.value : '';
        const targetGradle = gradleSelect ? gradleSelect.value : '';
        const targetKotlin = kotlinSelect ? kotlinSelect.value : '';
        const targetJava = javaSelect ? parseInt(javaSelect.value, 10) : 17;
        const targetIos = iosSelect ? iosSelect.value : '13.0';

        const diffs = [];
        const addDiff = (diff) => {
            if (diff.isDowngrade === undefined) {
                const current = diff.current;
                diff.isDowngrade = Boolean(current && current !== 'unknown')
                    && this.compareVersions(diff.target, current) < 0;
            }
            diffs.push(diff);
        };
        const currentJava = (this.compatCurrent && this.compatCurrent.java) || null;
        const javaDowngrade = Boolean(currentJava && targetJava < currentJava);

        // 1. Gradle Wrapper
        if (report.gradle && report.gradle.wrapperPath && report.gradle.gradleRange) {
            if (report.gradle.gradleVersion !== targetGradle) {
                addDiff({
                    id: 'gradle',
                    title: 'Gradle Wrapper (gradle-wrapper.properties)',
                    filePath: report.gradle.wrapperPath,
                    current: report.gradle.gradleVersion || 'unknown',
                    target: targetGradle,
                    targetValue: targetGradle,
                    range: report.gradle.gradleRange
                });
            }
        }

        // 2. AGP
        if (report.gradle && report.gradle.buildGradlePath && report.gradle.agpRange) {
            if (report.gradle.agpVersion !== targetAgp) {
                addDiff({
                    id: 'agp',
                    title: `AGP Version (${report.gradle.isKotlinDsl ? 'build.gradle.kts' : 'build.gradle'})`,
                    filePath: report.gradle.buildGradlePath,
                    current: report.gradle.agpVersion || 'unknown',
                    target: targetAgp,
                    targetValue: targetAgp,
                    range: report.gradle.agpRange
                });
            }
        }

        // 3. Kotlin
        const kotlinPath = report.gradle && (report.gradle.kotlinFilePath || report.gradle.buildGradlePath);
        if (report.gradle && kotlinPath && report.gradle.kotlinRange && targetKotlin) {
            if (report.gradle.kotlinVersion !== targetKotlin) {
                addDiff({
                    id: 'kotlin',
                    title: 'Kotlin Plugin Version',
                    filePath: kotlinPath,
                    current: report.gradle.kotlinVersion || 'unknown',
                    target: targetKotlin,
                    targetValue: targetKotlin,
                    range: report.gradle.kotlinRange
                });
            }
        }

        // 4. Java / CompileOptions in app/build.gradle
        if (report.gradle && report.gradle.javaConfig && report.gradle.javaConfig.appBuildGradlePath) {
            const jc = report.gradle.javaConfig;
            const javaTargets = {
                8: { compat: 'JavaVersion.VERSION_1_8', jvm: '1.8' },
                11: { compat: 'JavaVersion.VERSION_11', jvm: '11' },
                17: { compat: 'JavaVersion.VERSION_17', jvm: '17' },
                21: { compat: 'JavaVersion.VERSION_21', jvm: '21' }
            };
            const javaTarget = javaTargets[targetJava];

            if (javaTarget) {
                if (jc.sourceCompatibilityRange && jc.sourceCompatibility && jc.sourceCompatibility !== javaTarget.compat) {
                    addDiff({
                        id: 'javaSource',
                        isDowngrade: javaDowngrade,
                        title: 'sourceCompatibility (app/build.gradle)',
                        filePath: jc.appBuildGradlePath,
                        current: jc.sourceCompatibility,
                        target: javaTarget.compat,
                        targetValue: javaTarget.compat,
                        range: jc.sourceCompatibilityRange
                    });
                }

                if (jc.targetCompatibilityRange && jc.targetCompatibility && jc.targetCompatibility !== javaTarget.compat) {
                    addDiff({
                        id: 'javaTarget',
                        isDowngrade: javaDowngrade,
                        title: 'targetCompatibility (app/build.gradle)',
                        filePath: jc.appBuildGradlePath,
                        current: jc.targetCompatibility,
                        target: javaTarget.compat,
                        targetValue: javaTarget.compat,
                        range: jc.targetCompatibilityRange
                    });
                }

                if (jc.jvmTargetRange && jc.jvmTarget && jc.jvmTarget !== javaTarget.jvm) {
                    addDiff({
                        id: 'jvmTarget',
                        isDowngrade: javaDowngrade,
                        title: 'kotlinOptions.jvmTarget (app/build.gradle)',
                        filePath: jc.appBuildGradlePath,
                        current: jc.jvmTarget,
                        target: javaTarget.jvm,
                        targetValue: javaTarget.jvm,
                        range: jc.jvmTargetRange
                    });
                }
            }
        }

        // 5. iOS Target
        if (report.podfile && report.podfile.exists && report.podfile.podfilePath && report.podfile.targetRange && targetIos) {
            if (report.podfile.deploymentTarget !== targetIos) {
                addDiff({
                    id: 'ios',
                    title: 'iOS Deployment Target (ios/Podfile)',
                    filePath: report.podfile.podfilePath,
                    current: report.podfile.deploymentTarget || 'unknown',
                    target: targetIos,
                    targetValue: targetIos,
                    range: report.podfile.targetRange
                });
            }
        }

        if (diffs.length === 0) {
            this.showToast('Project is already configured with this exact build stack!', 'info');
            return;
        }

        this.pendingDiffs = diffs;

        // Render diffs. A downgrade is never pre-checked: it needs a click.
        const diffListEl = document.getElementById('compatDiffList');
        if (diffListEl) {
            diffListEl.innerHTML = diffs.map(diff => `
                <div class="compat-diff-card">
                    <input type="checkbox" id="diff_${diff.id}" ${diff.isDowngrade ? '' : 'checked'} data-diff-id="${diff.id}" style="margin-top: 3px;" />
                    <div style="flex: 1;">
                        <div style="font-weight: 600; font-size: 12px; margin-bottom: 2px;">${diff.title}</div>
                        <div style="font-size: 11px; color: var(--muted); margin-bottom: 4px; font-family: monospace;">${diff.filePath.split(/[\\\\/]/).slice(-2).join('/')}</div>
                        <div style="display: flex; align-items: center; gap: 8px;">
                            <span class="compat-diff-badge-old">${diff.current}</span>
                            <i class="fas fa-arrow-right" style="font-size: 10px; color: var(--muted);"></i>
                            <span class="compat-diff-badge-new">${diff.target}</span>
                            ${diff.isDowngrade ? '<span class="compat-diff-badge-old" title="This moves the version backwards">Downgrade - tick to confirm</span>' : ''}
                        </div>
                    </div>
                </div>
            `).join('');
        }

        const diffModal = document.getElementById('compatDiffModal');
        if (diffModal) {
            diffModal.hidden = false;
        }
    }
};
