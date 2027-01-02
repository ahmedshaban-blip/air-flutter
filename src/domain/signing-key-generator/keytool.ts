import { execFile } from 'child_process'
import * as fs from 'fs'
import * as path from 'path'
import { androidStudioJbrCandidates } from '../local-toolchain'

/**
 * Running Java keytool without ever putting a password on the command line.
 *
 * Both passwords travel in environment variables that keytool reads with
 * `-storepass:env` / `-keypass:env`, so they never appear in a process listing
 * and never reach an output channel or the activity log.
 */
export interface KeytoolRun {
  stdout: string
  stderr: string
}

/** Overrides for the discovery walk, so it can be exercised without a real JDK. */
export interface KeytoolDiscovery {
  javaHome?: string
  jbrHomes?: string[]
  exists?: (candidate: string) => boolean
}

export const STORE_PASSWORD_ENV = 'AIR_FLUTTER_STORE_PASSWORD'
export const KEY_PASSWORD_ENV = 'AIR_FLUTTER_KEY_PASSWORD'

export function keytoolBinaryName(platform: NodeJS.Platform = process.platform): string {
  return platform === 'win32' ? 'keytool.exe' : 'keytool'
}

/**
 * Where keytool lives: JAVA_HOME first, then the JDK Android Studio bundles
 * (a Windows machine with Android Studio but no global JAVA_HOME still has
 * one), and PATH as the last resort.
 */
export function resolveKeytoolPath(discovery: KeytoolDiscovery = {}): string {
  const exists = discovery.exists ?? ((candidate: string) => fs.existsSync(candidate))
  const javaHome = discovery.javaHome ?? process.env.JAVA_HOME?.trim()
  const binary = keytoolBinaryName()
  const candidates: string[] = []
  if (javaHome) {
    candidates.push(path.join(javaHome, 'bin', binary))
  }
  for (const jbrHome of discovery.jbrHomes ?? androidStudioJbrCandidates()) {
    candidates.push(path.join(jbrHome, 'bin', binary))
  }
  return candidates.find(candidate => exists(candidate)) ?? binary
}

/** The last non-empty line, which is where keytool puts the reason it stopped. */
export function lastMeaningfulLine(output: string | undefined): string | undefined {
  if (!output) return undefined
  const lines = output.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  return lines.length > 0 ? lines[lines.length - 1] : undefined
}

/**
 * keytool's reason for failing: stderr first, then stdout (some JDK builds
 * print errors there), and only then execFile's own message.
 */
export function describeKeytoolFailure(error: Error, stdout: string, stderr: string): string {
  return lastMeaningfulLine(stderr) ?? lastMeaningfulLine(stdout) ?? error.message
}

export function runKeytool(
  executable: string,
  args: string[],
  storePassword: string,
  keyPassword?: string
): Promise<KeytoolRun> {
  return new Promise((resolve, reject) => {
    const env: NodeJS.ProcessEnv = { ...process.env, [STORE_PASSWORD_ENV]: storePassword }
    if (keyPassword !== undefined) {
      env[KEY_PASSWORD_ENV] = keyPassword
    }
    execFile(
      executable,
      args,
      { windowsHide: true, timeout: 60000, maxBuffer: 1024 * 1024, env },
      (error, stdout, stderr) => {
        const out = stdout ?? ''
        const err = stderr ?? ''
        if (!error) {
          resolve({ stdout: out, stderr: err })
          return
        }
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
          reject(
            new Error(
              'Java keytool was not found. Install JDK 17, install Android Studio (its bundled JDK includes keytool), or set JAVA_HOME, then try again.'
            )
          )
          return
        }
        reject(new Error(`keytool failed: ${describeKeytoolFailure(error, out, err)}`))
      }
    )
  })
}
