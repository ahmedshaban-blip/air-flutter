import { WebCicdPlatformId } from './types';
import { WEB_CICD_PLATFORMS } from './platformRegistry';

export type WebCicdTier = 'recommended' | 'mainstream' | 'limited';

export interface WebCicdPlatform {
  id: WebCicdPlatformId;
  label: string;
  tier: WebCicdTier;
  /** Exact repository-secret names the workflow reads for this platform. */
  secrets: string[];
  /** True when a pull_request run can publish somewhere that is not production. */
  preview: boolean;
  /** Why a pull_request run is skipped, when preview is false. */
  previewSkipReason?: string;
  /** One line on the free tier, shown on the card. */
  note: string;
  /** The step only the user can do, shown in the instructions modal. */
  manualStep: string;
  /** The platform's own documentation for the deploy method. */
  docsUrl: string;
  /** True when the platform deploys from a branch the workflow pushes. */
  needsPublishBranch?: boolean;
  /** A file the platform needs in the repository. */
  needsConfigFile?: string;
}

export function getPlatform(id: string): WebCicdPlatform {
  const found = WEB_CICD_PLATFORMS.find(platform => platform.id === id);
  if (!found) throw new Error(`Unknown platform: ${id}`);
  return found;
}
