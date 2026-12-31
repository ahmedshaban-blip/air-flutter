import { WebCicdLayout, WebCicdOptions, WebCicdPlatformId } from './types';

export const SINGLE_WORKFLOW_FILE_NAME = 'deploy.yml';

export function workflowFileNameFor(id: WebCicdPlatformId): string {
  return `deploy-${id}.yml`;
}

export function webCicdFileNames(options: WebCicdOptions): string[] {
  if (options.layout === 'separate') {
    return options.platforms.map(workflowFileNameFor);
  }
  return [SINGLE_WORKFLOW_FILE_NAME];
}

export function normalizeLayout(value: unknown): WebCicdLayout {
  return value === 'separate' ? 'separate' : 'single';
}
