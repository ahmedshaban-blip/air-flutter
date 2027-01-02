import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import { backupBeforeWrite } from '../../infra/fs-backup'
import { resolveAppGradleFile } from '../gradle-script'
import { signingWiringLanded, wireReleaseSigning } from './gradleSigning'

/** How the Gradle step ended, so the result view can name it instead of guessing. */
export interface GradleWiringOutcome {
  status: 'wired' | 'skipped' | 'failed'
  modified: boolean
  backupPath?: string
  reason?: string
  warnings: string[]
}

/** Backups stay outside the project, next to the ones the App Identity rename takes. */
export function signingBackupDirectory(): string {
  return path.join(os.tmpdir(), 'air-flutter-backups')
}

/**
 * Adds the signingConfigs block that reads android/key.properties, after
 * keeping a copy of the file it changes outside the project tree, and restores
 * the exact original bytes when the block does not land inside android { }.
 */
export async function wireGradleSigning(projectPath: string): Promise<GradleWiringOutcome> {
  const gradle = resolveAppGradleFile(projectPath)
  if (!gradle) {
    return {
      status: 'skipped',
      modified: false,
      reason: 'no android/app/build.gradle was found',
      warnings: ['No android/app/build.gradle was found, so the release signingConfig was not wired.']
    }
  }

  const original = await fs.promises.readFile(gradle.gradlePath, 'utf8')
  const edit = wireReleaseSigning(original, gradle.isKts)
  if (!edit.modified) {
    return {
      status: 'skipped',
      modified: false,
      reason: edit.reason,
      warnings: [`The release signingConfig was not wired: ${edit.reason}. Nothing in the Gradle file was changed.`]
    }
  }

  // A .bak next to build.gradle shows up as an untracked file in every project
  // the tool touches, so the copy goes where the other backups already live.
  const backupPath = await backupBeforeWrite(gradle.gradlePath, { directory: signingBackupDirectory() })
  await fs.promises.writeFile(gradle.gradlePath, edit.content, 'utf8')

  const written = await fs.promises.readFile(gradle.gradlePath, 'utf8')
  if (!signingWiringLanded(written)) {
    await fs.promises.writeFile(gradle.gradlePath, original, 'utf8')
    return {
      status: 'failed',
      modified: false,
      reason: 'the signingConfigs block did not land inside android { }',
      warnings: ['The signingConfigs block did not land inside android { }, so the Gradle file was restored byte for byte.']
    }
  }

  return { status: 'wired', modified: true, backupPath, warnings: [] }
}
