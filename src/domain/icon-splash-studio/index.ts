import { IconSplashStudioBase } from './discovery';
import { IconSplashStudioApply } from './apply';
export * from './types';

/**
 * The icon & splash studio service.
 *
 * The work is divided by concern across the chain Service -> Apply -> Backups -> Native ->
 * Config -> State -> Base; this file keeps the entry point and the payload check.
 */
export class IconSplashStudioService extends IconSplashStudioApply {
  /** Verifies a browser-converted payload before the studio accepts it as a source. */
  public validateConvertedIcon(data: string): { ok: true; width: number; height: number } {
    IconSplashStudioBase.assertPngSize(data, 1024);
    return { ok: true, width: 1024, height: 1024 };
  }
}
