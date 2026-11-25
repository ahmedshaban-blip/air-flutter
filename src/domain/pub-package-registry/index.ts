import * as https from 'https';
import type { ClientRequest } from 'http';

/**
 * Reads the latest published version of a package from pub.dev.
 *
 * Best-effort only: any network failure, timeout, malformed response or
 * unexpected version string resolves to `undefined` so callers can silently
 * skip the update suggestion and continue — never blocking the user.
 */
export interface PubPackageLatest {
  /** Package name as queried. */
  name: string;
  /** Latest stable version reported by pub.dev, e.g. "0.14.3". */
  latestVersion: string;
}

const REQUEST_TIMEOUT_MS = 3000;
const MAX_RESPONSE_BYTES = 256 * 1024;
const SEMVER_PATTERN = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

export class PubPackageRegistry {
  /**
   * Fetches the latest version of `name` from pub.dev.
   * @param name package name, e.g. `flutter_launcher_icons`.
   */
  public static async fetchLatest(
    name: string,
    timeoutMs = REQUEST_TIMEOUT_MS
  ): Promise<PubPackageLatest | undefined> {
    if (!/^[a-z0-9_]+$/.test(name)) {
      return undefined;
    }

    const body = await this.getJson(`https://pub.dev/api/packages/${name}`, timeoutMs);
    if (!body || typeof body !== 'object') {
      return undefined;
    }

    const latest = (body as { latest?: { version?: unknown } }).latest;
    const version = latest && typeof latest.version === 'string' ? latest.version : undefined;
    if (!version || !SEMVER_PATTERN.test(version)) {
      return undefined;
    }

    return { name, latestVersion: version };
  }

  /**
   * Compares two semver strings. Returns true when `candidate` is strictly newer
   * than `current`. Pre-release/build metadata is compared numerically enough for
   * an update suggestion; when either side is unparseable it returns false.
   */
  public static isNewer(candidate: string, current: string): boolean {
    const a = this.parseSemver(candidate);
    const b = this.parseSemver(current);
    if (!a || !b) {
      return false;
    }
    for (let index = 0; index < 3; index++) {
      if (a.parts[index] !== b.parts[index]) {
        return a.parts[index] > b.parts[index];
      }
    }
    // Base versions equal: a release build outranks a pre-release.
    if (a.isPrerelease !== b.isPrerelease) {
      return !a.isPrerelease;
    }
    return false;
  }

  /** True when `candidate`'s major version is higher than `current`'s. */
  public static isMajorUpdate(candidate: string, current: string): boolean {
    const a = this.parseSemver(candidate);
    const b = this.parseSemver(current);
    if (!a || !b) {
      return false;
    }
    return a.parts[0] > b.parts[0];
  }

  private static parseSemver(
    value: string
  ): { parts: [number, number, number]; isPrerelease: boolean } | undefined {
    const match = value.trim().match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/);
    if (!match) {
      return undefined;
    }
    return {
      parts: [Number(match[1]), Number(match[2]), Number(match[3])],
      isPrerelease: Boolean(match[4])
    };
  }

  private static getJson(url: string, timeoutMs: number): Promise<unknown> {
    return new Promise(resolve => {
      let settled = false;
      const finish = (value: unknown): void => {
        if (settled) return;
        settled = true;
        resolve(value);
      };

      let request: ClientRequest;
      try {
        request = https.get(url, { headers: { accept: 'application/json' } }, response => {
          if (response.statusCode !== 200) {
            response.resume();
            finish(undefined);
            return;
          }
          let raw = '';
          response.setEncoding('utf8');
          response.on('data', chunk => {
            raw += chunk;
            if (raw.length > MAX_RESPONSE_BYTES) {
              request.destroy();
              finish(undefined);
            }
          });
          response.on('end', () => {
            try {
              finish(JSON.parse(raw));
            } catch {
              finish(undefined);
            }
          });
          response.on('error', () => finish(undefined));
        });
      } catch {
        finish(undefined);
        return;
      }

      request.setTimeout(timeoutMs, () => {
        request.destroy();
        finish(undefined);
      });
      request.on('error', () => finish(undefined));
    });
  }
}
