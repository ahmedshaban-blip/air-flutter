import * as fs from 'fs'
import * as path from 'path'
import { ParsedPodfileInfo, PodfileTargetSource, TextRange } from '../models/types'

const PLATFORM_LINE = /platform\s+:ios\s*,\s*['"]([0-9]+(?:\.[0-9]+)?)['"]/
const BUILD_SETTING_LINE = /IPHONEOS_DEPLOYMENT_TARGET['"]\s*\]?\s*=\s*['"]([0-9]+(?:\.[0-9]+)?)['"]/

interface Candidate {
  version: string
  range: TextRange
  source: PodfileTargetSource
}

function rangeFor(line: number, lineText: string, value: string): TextRange {
  const startChar = lineText.indexOf(value)
  return {
    startLine: line,
    startChar: startChar !== -1 ? startChar : 0,
    endLine: line,
    endChar: startChar !== -1 ? startChar + value.length : lineText.length
  }
}

export class PodfileParser {
  /**
   * Parses the iOS Podfile for its deployment target.
   *
   * Flutter's own template comments the `platform :ios` line out and sets the
   * target in `post_install` through IPHONEOS_DEPLOYMENT_TARGET, so reading
   * only an uncommented platform line hides the value the build actually uses.
   * The first source that exists wins, in the order the build applies them:
   * an active platform line, then the post_install build setting, then the
   * commented platform line the template ships with.
   */
  public static async parse(projectPath: string): Promise<ParsedPodfileInfo> {
    const podfilePath = path.join(projectPath, 'ios', 'Podfile')
    if (!fs.existsSync(podfilePath)) {
      return { exists: false }
    }

    const content = await fs.promises.readFile(podfilePath, 'utf8')
    const lines = content.split(/\r?\n/)

    let activePlatform: Candidate | undefined
    let buildSetting: Candidate | undefined
    let commentedPlatform: Candidate | undefined

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      const trimmed = line.trim()

      if (trimmed.startsWith('#')) {
        const commented = trimmed.replace(/^#+\s*/, '')
        const match = commented.match(PLATFORM_LINE)
        if (match && !commentedPlatform) {
          commentedPlatform = {
            version: match[1],
            range: rangeFor(i, line, match[1]),
            source: 'commented-platform'
          }
        }
        continue
      }

      if (!activePlatform) {
        const match = line.match(PLATFORM_LINE)
        if (match) {
          activePlatform = {
            version: match[1],
            range: rangeFor(i, line, match[1]),
            source: 'platform'
          }
        }
      }

      if (!buildSetting) {
        const match = line.match(BUILD_SETTING_LINE)
        if (match) {
          buildSetting = {
            version: match[1],
            range: rangeFor(i, line, match[1]),
            source: 'post-install-build-settings'
          }
        }
      }
    }

    const chosen = activePlatform || buildSetting || commentedPlatform

    return {
      exists: true,
      podfilePath,
      deploymentTarget: chosen?.version,
      targetRange: chosen?.range,
      targetSource: chosen?.source,
      hasCommentedPlatformLine: Boolean(commentedPlatform)
    }
  }
}
