import { execFile, spawn } from 'child_process'
import * as fs from 'fs'
import * as path from 'path'

const COMMAND_TIMEOUT_MS = 3000
const LOGCAT_LINE_LIMIT = 150

export interface DeviceDiagnostics {
  manufacturer: string
  model: string
  androidVersion: string
  apiLevel: string
  resolution: string
  battery: string
}

export interface BugReportResult {
  markdown: string
  reportPath: string
  screenshotPath: string
  /** The optional adb commands that did not answer, with the reason each gave. */
  missingDiagnostics: string[]
  /** True when the report folder is covered by the project's .gitignore. */
  gitIgnored: boolean
  elapsedMilliseconds: number
}

export interface BugReportOptions {
  /**
   * Directory for the report and its screenshot. They are written side by side,
   * so the image link in the Markdown resolves without knowing where it landed.
   * Defaults to `.air-flutter/diagnostics/` inside the project.
   */
  outputDirectory?: string
}

export interface MarkdownOptions {
  /** Screenshot path relative to the report file. Defaults to `./bug_<timestamp>.png`. */
  screenshotFile?: string
  missingDiagnostics?: string[]
}

export interface DiagnosticRunner {
  run(args: string[], timeout?: number): Promise<string>
  captureScreenshot(serial: string, destination: string, timeout?: number): Promise<void>
}

export class AdbDiagnosticRunner implements DiagnosticRunner {
  constructor(private readonly adbExecutable: string) {}

  public run(args: string[], timeout = COMMAND_TIMEOUT_MS): Promise<string> {
    return new Promise((resolve, reject) => {
      execFile(
        this.adbExecutable,
        args,
        { windowsHide: true, timeout, maxBuffer: 4 * 1024 * 1024 },
        (error, stdout, stderr) => {
          if (error) {
            reject(new Error(String(stderr || stdout || error.message).trim()))
            return
          }
          resolve(String(stdout || ''))
        }
      )
    })
  }

  public captureScreenshot(
    serial: string,
    destination: string,
    timeout = COMMAND_TIMEOUT_MS
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const output = fs.createWriteStream(destination, { flags: 'wx' })
      const child = spawn(
        this.adbExecutable,
        ['-s', serial, 'exec-out', 'screencap', '-p'],
        { windowsHide: true }
      )
      let stderr = ''
      let childClosed = false
      let outputFinished = false
      let settled = false

      const timer = setTimeout(() => {
        child.kill()
        finish(new Error('Screenshot capture timed out.'))
      }, timeout)

      const finish = (error?: Error) => {
        if (settled) return
        if (!error && (!childClosed || !outputFinished)) return
        settled = true
        clearTimeout(timer)
        if (error) {
          if (!child.killed) child.kill()
          output.destroy()
          fs.promises.unlink(destination).catch(() => undefined)
          reject(error)
          return
        }
        resolve()
      }

      child.stdout.pipe(output)
      child.stderr.on('data', chunk => {
        stderr += chunk.toString()
      })
      child.on('error', error => finish(error))
      output.on('error', error => finish(error))
      output.on('finish', () => {
        outputFinished = true
        finish()
      })
      child.on('close', code => {
        if (code !== 0) {
          finish(new Error(stderr.trim() || `Screenshot capture failed with code ${code}.`))
          return
        }
        childClosed = true
        finish()
      })
    })
  }
}

export class BugReportPackager {
  constructor(private readonly runner: DiagnosticRunner) {}

  /**
   * Capture one report into the project's own `.air-flutter/diagnostics/`.
   *
   * The screenshot and the Markdown land in the same directory, so the image
   * link resolves, and the folder is added to the project's .gitignore when the
   * project is a git repository, so a report is never committed by accident.
   *
   * Only the screenshot is required. Every other adb command is optional: a
   * device that is slow to answer `getprop` costs that one line of the report
   * and is listed as missing, instead of throwing away the whole capture.
   */
  public async create(
    workspaceRoot: string,
    serial: string,
    options: BugReportOptions = {}
  ): Promise<BugReportResult> {
    const startedAt = Date.now()
    const capturedAt = new Date()
    const timestamp = BugReportPackager.fileTimestamp(capturedAt)
    const root = path.resolve(workspaceRoot)
    const directory = path.resolve(
      options.outputDirectory ?? path.join(root, '.air-flutter', 'diagnostics')
    )
    const screenshotPath = path.join(directory, `bug_${timestamp}.png`)
    const reportPath = path.join(directory, `report_${timestamp}.md`)

    await fs.promises.mkdir(directory, { recursive: true })
    const gitIgnored = BugReportPackager.ensureFolderIgnored(root, directory)

    const [screenshot, logcat, properties, resolution, battery] = await Promise.allSettled([
      this.runner.captureScreenshot(serial, screenshotPath),
      this.captureLogcat(serial),
      this.runner.run(['-s', serial, 'shell', 'getprop']),
      this.runner.run(['-s', serial, 'shell', 'wm', 'size']),
      this.runner.run(['-s', serial, 'shell', 'dumpsys', 'battery'])
    ])

    if (screenshot.status === 'rejected') {
      throw new Error(
        `Could not capture the screenshot, so no report was written: ${BugReportPackager.describeFailure(screenshot.reason)}`
      )
    }

    const optional: Array<[string, PromiseSettledResult<string>]> = [
      ['recent logcat', logcat],
      ['device properties (getprop)', properties],
      ['screen size (wm size)', resolution],
      ['battery state (dumpsys battery)', battery]
    ]
    const missingDiagnostics = optional
      .filter(([, settled]) => settled.status === 'rejected')
      .map(([label, settled]) =>
        `${label}: ${BugReportPackager.describeFailure((settled as PromiseRejectedResult).reason)}`
      )
    const text = (settled: PromiseSettledResult<string>): string =>
      settled.status === 'fulfilled' ? settled.value : ''

    const diagnostics = BugReportPackager.parseDeviceDiagnostics(
      text(properties),
      text(resolution),
      text(battery)
    )
    const markdown = BugReportPackager.buildMarkdown(
      diagnostics,
      capturedAt,
      timestamp,
      BugReportPackager.redactSensitiveData(text(logcat)),
      {
        screenshotFile: BugReportPackager.screenshotLink(reportPath, screenshotPath),
        missingDiagnostics
      }
    )

    await fs.promises.writeFile(reportPath, markdown, { encoding: 'utf8', flag: 'wx' })

    return {
      markdown,
      reportPath,
      screenshotPath,
      missingDiagnostics,
      gitIgnored,
      elapsedMilliseconds: Date.now() - startedAt
    }
  }

  /**
   * Keep a report out of version control. Only a git repository needs the rule;
   * a plain folder gets none. Returns true when the folder is covered.
   */
  public static ensureFolderIgnored(workspaceRoot: string, reportDirectory: string): boolean {
    if (!fs.existsSync(path.join(workspaceRoot, '.git'))) return false
    const relative = path.relative(path.resolve(workspaceRoot), path.resolve(reportDirectory))
      .replace(/\\/g, '/')
    if (!relative || relative.startsWith('..')) return false

    const gitignorePath = path.join(workspaceRoot, '.gitignore')
    const content = fs.existsSync(gitignorePath) ? fs.readFileSync(gitignorePath, 'utf8') : ''
    const covered = content.split(/\r?\n/).some(line => {
      const rule = line.trim()
      if (!rule || rule.startsWith('#') || rule.startsWith('!')) return false
      const cleaned = rule.replace(/^\//, '').replace(/\/$/, '')
      return cleaned === relative || relative.startsWith(`${cleaned}/`)
    })
    if (!covered) {
      const rule = `${relative.replace(/\/$/, '')}/`
      fs.writeFileSync(
        gitignorePath,
        `${content.trimEnd()}${content.trim() ? '\n' : ''}${rule}\n`,
        'utf8'
      )
    }
    return true
  }

  /**
   * The screenshot's path as the report must spell it. Both files normally sit
   * in one directory; when they do not, the link still points at the real file
   * instead of a hard-coded `./screenshots/` guess that never resolves.
   */
  public static screenshotLink(reportPath: string, screenshotPath: string): string {
    const relative = path.relative(path.dirname(reportPath), screenshotPath).replace(/\\/g, '/')
    if (!relative) return `./${path.basename(screenshotPath)}`
    return relative.startsWith('.') ? relative : `./${relative}`
  }

  /**
   * Strip credentials a log line can carry: whole query strings (they hold
   * tokens, session ids and addresses), Cookie and Set-Cookie headers, Bearer
   * tokens, `key=value` secrets, auth headers and JWTs.
   */
  public static redactSensitiveData(logcat: string): string {
    return logcat
      .replace(/(\bhttps?:\/\/[^\s?#"'<>]+)\?[^\s"'<>\]]+/gi, '$1?***')
      .replace(/((?:set-)?cookie\s*:\s*)(?!\*\*\*)[^\r\n]+/gi, '$1***')
      .replace(/(Bearer\s+)[A-Za-z0-9._~+\/-]+=*/gi, '$1***')
      .replace(
        /(["']?(?:password|passwd|pwd|api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|session[_-]?id)["']?\s*[=:]\s*["']?)[^\s,"';&}]+/gi,
        '$1***'
      )
      .replace(/((?:authorization|x-api-key)\s*:\s*)(?!\*\*\*)[^\r\n]+/gi, '$1***')
      .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '***REDACTED_JWT***')
  }

  public static parseDeviceDiagnostics(
    properties: string,
    resolutionOutput: string,
    batteryOutput: string
  ): DeviceDiagnostics {
    const property = (name: string): string => {
      const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      return properties.match(new RegExp(`\\[${escapedName}\\]: \\[(.*?)\\]`))?.[1]?.trim() || 'Unknown'
    }
    const resolutionMatches = Array.from(
      resolutionOutput.matchAll(/(?:Physical|Override) size:\s*(\d+x\d+)/gi)
    )
    const resolution = resolutionMatches.length
      ? resolutionMatches[resolutionMatches.length - 1][1]
      : resolutionOutput.match(/\b(\d+x\d+)\b/)?.[1] || 'Unknown'

    return {
      manufacturer: property('ro.product.manufacturer'),
      model: property('ro.product.model'),
      androidVersion: property('ro.build.version.release'),
      apiLevel: property('ro.build.version.sdk'),
      resolution,
      battery: this.parseBattery(batteryOutput)
    }
  }

  public static buildMarkdown(
    device: DeviceDiagnostics,
    capturedAt: Date,
    timestamp: string,
    logcat: string,
    options: MarkdownOptions = {}
  ): string {
    const cleanLogcat = logcat.trim() || 'No matching Flutter or crash logs were found.'
    const longestFence = Math.max(2, ...Array.from(cleanLogcat.matchAll(/`+/g), match => match[0].length))
    const fence = '`'.repeat(longestFence + 1)
    const screenshotFile = options.screenshotFile ?? `./bug_${timestamp}.png`
    const missing = options.missingDiagnostics ?? []
    const missingSection = missing.length
      ? `#### Diagnostics that did not answer
${missing.map(entry => `- ${entry}`).join('\n')}

`
      : ''
    return `### Bug Report / Diagnostic Summary
- **Device**: ${device.manufacturer} ${device.model} (Android ${device.androidVersion}, API ${device.apiLevel})
- **Screen Resolution**: ${device.resolution}
- **Battery State**: ${device.battery}
- **Date/Time**: ${capturedAt.toISOString()}

${missingSection}#### Screenshot
![Screenshot](${screenshotFile})

#### Crash / Recent Logcat
${fence}log
${cleanLogcat}
${fence}
`
  }

  public static fileTimestamp(date: Date): string {
    return date.toISOString().replace(/[-:]/g, '').replace('.', '').replace('T', '_')
  }

  private static describeFailure(reason: unknown): string {
    const message = reason instanceof Error ? reason.message : String(reason ?? '')
    return message.trim() || 'no output'
  }

  private async captureLogcat(serial: string): Promise<string> {
    const output = await this.runner.run([
      '-s', serial, 'logcat', '-d', '-v', 'threadtime', '-t', String(LOGCAT_LINE_LIMIT),
      'Flutter:V', 'flutter:V', 'AndroidRuntime:E', 'DEBUG:E', 'libc:F',
      'crash_dump:E', 'tombstoned:E', '*:S'
    ])
    return output.split(/\r?\n/).filter(Boolean).slice(-LOGCAT_LINE_LIMIT).join('\n')
  }

  private static parseBattery(output: string): string {
    const level = output.match(/^\s*level:\s*(\d+)/im)?.[1]
    const statusCode = output.match(/^\s*status:\s*(\d+)/im)?.[1]
    const statuses: Record<string, string> = {
      '2': 'Charging',
      '3': 'Discharging',
      '4': 'Not charging',
      '5': 'Full'
    }
    const status = statusCode ? statuses[statusCode] || 'Unknown' : 'Unknown'
    return level ? `${level}% (${status})` : status
  }
}
