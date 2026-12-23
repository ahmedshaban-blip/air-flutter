/**
 * Pure readers for the adb output the Device Environment Sandbox depends on.
 *
 * Every parser here exists because the previous code read the wrong line (or
 * the wrong property) and then reported a value the device never had. Keeping
 * them pure lets the tests pin each format down without a phone attached.
 */

export interface ProcessResult {
  stdout: string;
  stderr: string;
  errorMessage?: string;
  exitCode?: number;
}

/**
 * Text a device prints when it refuses a command. adb merges the device's
 * stderr into stdout, and older adb builds still exit 0 after printing the
 * exception, so the text itself has to count as a failure signal.
 */
const DEVICE_ERROR_PATTERN =
  /^(?:error\b|exception\b|failed to\b)|exception occurred while executing|java\.lang\.[A-Za-z]+Exception|permission denial|unknown command/i;

/** The device's own refusal message, when it printed one. */
export function deviceErrorText(result: ProcessResult): string | null {
  const stdout = (result.stdout || '').trim();
  if (!stdout) {
    return null;
  }
  return DEVICE_ERROR_PATTERN.test(stdout) ? stdout : null;
}

/**
 * Returns why a command failed, or null when it succeeded.
 *
 * A non-zero exit is a failure whatever stdout holds (that is the whole point:
 * the old guard `errorMessage && !stdout` never fired because stdout carried the
 * device's error text). Text the device printed to refuse the command counts as
 * failure too, even when adb reports exit 0.
 */
export function adbFailure(result: ProcessResult): string | null {
  const exitCode = result.exitCode;
  const failed =
    Boolean(result.errorMessage) ||
    (typeof exitCode === 'number' && exitCode !== 0);

  if (!failed) {
    return deviceErrorText(result);
  }

  const deviceMessage =
    (result.stderr || '').trim() ||
    (result.stdout || '').trim() ||
    (result.errorMessage || '').trim();
  if (deviceMessage) {
    return deviceMessage;
  }
  return typeof exitCode === 'number'
    ? `adb exited with code ${exitCode}`
    : 'adb command failed without a message';
}

/** `wm density` reports the physical density always and the override only when one is set. */
export function parseDensityOverride(output: string): number | null {
  const override = output.match(/Override density:\s*(\d+)/i);
  if (override) {
    return parseInt(override[1], 10);
  }
  return null;
}

export function parsePhysicalDensity(output: string): number | null {
  const physical = output.match(/Physical density:\s*(\d+)/i);
  return physical ? parseInt(physical[1], 10) : null;
}

export function parseBatteryLevel(output: string): number | null {
  const match = output.match(/^\s*level:\s*(\d+)/im);
  return match ? parseInt(match[1], 10) : null;
}

/** `dumpsys battery` prints "(UPDATES STOPPED -- use 'reset' to restart)" while a value is simulated. */
export function isBatteryOverridden(output: string): boolean {
  return /UPDATES STOPPED/i.test(output) || /\bupdates:\s*false\b/i.test(output);
}

export function parseBatteryStatus(output: string): number | null {
  const match = output.match(/^\s*status:\s*(\d+)/im);
  return match ? parseInt(match[1], 10) : null;
}

/** `cmd uimode night` answers "Night mode: yes" / "Night mode: no". */
export function parseNightMode(output: string): boolean | null {
  const match = output.match(/night mode:\s*(yes|no)/i);
  if (match) {
    return match[1].toLowerCase() === 'yes';
  }
  const lowered = output.trim().toLowerCase();
  if (lowered === 'yes' || lowered === 'no') {
    return lowered === 'yes';
  }
  return null;
}

/** `am get-config` starts its config line with the locale, e.g. `config: en-rUS-ldltr-sw411dp-...`. */
export function parseAmGetConfigLocale(output: string): string | null {
  const line = output.match(/config:\s*(\S+)/i);
  if (!line) {
    return null;
  }
  const segments = line[1].split('-');
  const language = (segments[0] || '').trim();
  if (!/^[a-z]{2,3}$/i.test(language)) {
    return null;
  }
  const region = (segments[1] || '').trim();
  if (/^r[A-Za-z]{2}$/.test(region)) {
    return `${language.toLowerCase()}-${region.slice(1).toUpperCase()}`;
  }
  return language.toLowerCase();
}

/** Accept `en-US`, `en_us`, `ar-EG`; reject anything that is not a language tag. */
export function normalizeLocaleTag(raw: string): string | null {
  const value = (raw || '').trim().replace(/_/g, '-');
  if (!/^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(value)) {
    return null;
  }
  const [language, ...rest] = value.split('-');
  const normalized = [
    language.toLowerCase(),
    ...rest.map(part => (part.length === 2 ? part.toUpperCase() : part))
  ];
  return normalized.join('-');
}

/** A device that reports `en-US` has applied a request for `en`. */
export function localeMatches(requested: string, actual: string): boolean {
  const want = normalizeLocaleTag(requested);
  const got = normalizeLocaleTag(actual);
  if (!want || !got) {
    return false;
  }
  const [wantLanguage, wantRegion] = want.split('-');
  const [gotLanguage, gotRegion] = got.split('-');
  if (wantLanguage !== gotLanguage) {
    return false;
  }
  if (wantRegion && wantRegion !== gotRegion) {
    return false;
  }
  return true;
}
