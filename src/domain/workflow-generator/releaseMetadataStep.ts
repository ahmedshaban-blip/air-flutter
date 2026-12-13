import type { ReleaseConfig, WorkflowOptions } from './index'
import { yamlSingleQuoted } from './text'

/**
 * The release metadata step: emits the step that writes the release name, version and tag
 * templates the generator resolved into the workflow environment.
 *
 * Split out of WorkflowGenerator the same way the Windows and macOS steps were.
 */
export class ReleaseMetadataStep {
  static generateReleaseMetadataStep(options: WorkflowOptions, config: ReleaseConfig): string {
    const target = options.buildTarget === 'appbundle'
      ? 'aab'
      : options.buildTarget === 'both'
        ? 'android'
        : 'apk'
    const requireTargetInTag = options.workflowLayout === 'separate'

    return `      - name: Prepare release metadata
        env:
          RELEASE_NAME_SOURCE: ${yamlSingleQuoted(config.nameSource)}
          RELEASE_CUSTOM_NAME: ${yamlSingleQuoted(config.customName)}
          RELEASE_VERSION_SOURCE: ${yamlSingleQuoted(config.versionSource)}
          RELEASE_CUSTOM_VERSION: ${yamlSingleQuoted(config.customVersion)}
          RELEASE_NAME_TEMPLATE: ${yamlSingleQuoted(config.nameTemplate)}
          RELEASE_TAG_TEMPLATE: ${yamlSingleQuoted(config.tagTemplate)}
          ARTIFACT_NAME_TEMPLATE: ${yamlSingleQuoted(config.artifactTemplate)}
          RELEASE_TARGET: ${yamlSingleQuoted(target)}
          RELEASE_MODE: ${yamlSingleQuoted(options.buildMode)}
          REQUIRE_TARGET_IN_TAG: ${yamlSingleQuoted(String(requireTargetInTag))}
          MANUAL_APP_NAME: \${{ github.event.inputs.release_name || '' }}
          MANUAL_VERSION: \${{ github.event.inputs.release_version || '' }}
          REPOSITORY_NAME: \${{ github.event.repository.name }}
        run: |
          set -euo pipefail

          title_case() {
            printf '%s' "$1" | sed -E 's/[-_]+/ /g' | awk '{ for (i = 1; i <= NF; i++) { $i = toupper(substr($i, 1, 1)) substr($i, 2) } print }'
          }

          slugify() {
            printf '%s' "$1" | tr '[:upper:]' '[:lower:]' | sed -E 's/[^a-z0-9._-]+/-/g; s/-+/-/g; s/^[.-]+//; s/[.-]+$//'
          }

          read_pubspec_version() {
            awk '/^version:[[:space:]]*/ { value=$0; sub(/^version:[[:space:]]*/, "", value); print value; exit }' pubspec.yaml | tr -d '"\\047\\r'
          }

          apply_version() {
            FULL_VERSION="$1"
            VERSION="\${FULL_VERSION%%+*}"
            if [[ "$FULL_VERSION" == *+* ]]; then
              BUILD_NUMBER="\${FULL_VERSION#*+}"
            else
              BUILD_NUMBER="$GITHUB_RUN_NUMBER"
            fi
          }

          render_template() {
            local value="$1"
            local render_target="$2"
            value="\${value//\\{app\\}/$APP_NAME}"
            value="\${value//\\{slug\\}/$APP_SLUG}"
            value="\${value//\\{version\\}/$VERSION}"
            value="\${value//\\{build\\}/$BUILD_NUMBER}"
            value="\${value//\\{fullVersion\\}/$FULL_VERSION}"
            value="\${value//\\{run\\}/$GITHUB_RUN_NUMBER}"
            value="\${value//\\{attempt\\}/$GITHUB_RUN_ATTEMPT}"
            value="\${value//\\{target\\}/$render_target}"
            value="\${value//\\{mode\\}/$RELEASE_MODE}"
            value="\${value//\\{branch\\}/$GITHUB_REF_NAME}"
            printf '%s' "$value"
          }

          REPOSITORY_DISPLAY_NAME="$(title_case "$REPOSITORY_NAME")"
          case "$RELEASE_NAME_SOURCE" in
            repository) APP_NAME="$REPOSITORY_DISPLAY_NAME" ;;
            custom) APP_NAME="$RELEASE_CUSTOM_NAME" ;;
            manual) APP_NAME="\${MANUAL_APP_NAME:-$REPOSITORY_DISPLAY_NAME}" ;;
          esac
          if [[ "$APP_NAME" == *$'\\n'* || "$APP_NAME" == *$'\\r'* ]]; then
            echo "::error title=Invalid release name::Release names must use a single line."
            exit 1
          fi
          APP_SLUG="$(slugify "$APP_NAME")"
          if [ -z "$APP_SLUG" ]; then
            echo "::error title=Invalid release name::The selected app name cannot produce a safe tag."
            exit 1
          fi

          PUBSPEC_VERSION="$(read_pubspec_version)"
          if [ -z "$PUBSPEC_VERSION" ]; then
            echo "::error title=Missing Flutter version::No version field was found in pubspec.yaml."
            exit 1
          fi
          case "$RELEASE_VERSION_SOURCE" in
            pubspec) apply_version "$PUBSPEC_VERSION" ;;
            run_number) apply_version "$GITHUB_RUN_NUMBER" ;;
            custom) apply_version "$RELEASE_CUSTOM_VERSION" ;;
            manual) apply_version "\${MANUAL_VERSION:-$PUBSPEC_VERSION}" ;;
          esac
          if [[ "$FULL_VERSION" == *$'\\n'* || "$FULL_VERSION" == *$'\\r'* ]]; then
            echo "::error title=Invalid release version::Release versions must use a single line."
            exit 1
          fi

          RELEASE_NAME="$(render_template "$RELEASE_NAME_TEMPLATE" "$RELEASE_TARGET")"
          if [ "$REQUIRE_TARGET_IN_TAG" = 'true' ] && [[ "$RELEASE_NAME_TEMPLATE" != *'{target}'* ]]; then
            RELEASE_NAME="$RELEASE_NAME — \${RELEASE_TARGET^^}"
          fi
          RELEASE_TAG="$(render_template "$RELEASE_TAG_TEMPLATE" "$RELEASE_TARGET")"
          if [[ "$RELEASE_TAG_TEMPLATE" != *'{run}'* ]]; then
            RELEASE_TAG="$RELEASE_TAG-build-$GITHUB_RUN_NUMBER"
          fi
          if [[ "$RELEASE_TAG_TEMPLATE" != *'{attempt}'* ]]; then
            RELEASE_TAG="$RELEASE_TAG-attempt-$GITHUB_RUN_ATTEMPT"
          fi
          if [ "$REQUIRE_TARGET_IN_TAG" = 'true' ] && [[ "$RELEASE_TAG_TEMPLATE" != *'{target}'* ]]; then
            RELEASE_TAG="$RELEASE_TAG-$RELEASE_TARGET"
          fi
          RELEASE_TAG="$(slugify "$RELEASE_TAG")"

          ARTIFACT_APK_NAME="$(slugify "$(render_template "$ARTIFACT_NAME_TEMPLATE" 'apk')")"
          ARTIFACT_AAB_NAME="$(slugify "$(render_template "$ARTIFACT_NAME_TEMPLATE" 'aab')")"
          if [ -z "$RELEASE_NAME" ] || [ -z "$RELEASE_TAG" ] || [ -z "$ARTIFACT_APK_NAME" ] || [ -z "$ARTIFACT_AAB_NAME" ]; then
            echo "::error title=Invalid release template::A release template produced an empty value."
            exit 1
          fi
          if [ "\${#RELEASE_TAG}" -gt 240 ]; then
            echo "::error title=Tag too long::The generated tag exceeds 240 characters. Shorten the tag template or app name."
            exit 1
          fi
          if [ "\${#RELEASE_NAME}" -gt 240 ] || [ "\${#ARTIFACT_APK_NAME}" -gt 200 ] || [ "\${#ARTIFACT_AAB_NAME}" -gt 200 ]; then
            echo "::error title=Release name too long::Shorten the release or artifact template."
            exit 1
          fi

          {
            echo "RELEASE_NAME=$RELEASE_NAME"
            echo "RELEASE_TAG=$RELEASE_TAG"
            echo "ARTIFACT_APK_NAME=$ARTIFACT_APK_NAME"
            echo "ARTIFACT_AAB_NAME=$ARTIFACT_AAB_NAME"
          } >> "$GITHUB_ENV"
          echo "Release: $RELEASE_NAME"
          echo "Tag: $RELEASE_TAG"

`
  }
}
