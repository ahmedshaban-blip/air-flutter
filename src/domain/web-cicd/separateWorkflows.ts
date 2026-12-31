import { WebCicdFile, WebCicdOptions, WebCicdPlatformId } from './types';
import { getPlatform } from './platforms';
import { renderHeader } from './header';
import { renderPlanJob } from './planJob';
import { renderBuildJob } from './buildJob';
import { renderPublishAssetsJob } from './publishAssetsJob';
import { renderReportJob } from './reportJob';
import { renderPlatformJob } from './jobRegistry';
import { renderAzureCloseJob } from './jobs/azure';
import { workflowFileNameFor } from './fileNames';

/** One self-contained file per platform: it builds, deploys and reports on its own. */
export function renderSeparateWorkflows(options: WebCicdOptions): WebCicdFile[] {
  return options.platforms.map(id => renderOne(options, id));
}

function renderOne(options: WebCicdOptions, id: WebCicdPlatformId): WebCicdFile {
  const narrowed: WebCicdOptions = { ...options, platforms: [id] };
  const jobs: string[] = [renderPlanJob(narrowed, false), renderBuildJob(options.buildEnv || [])];
  if (getPlatform(id).needsPublishBranch) {
    jobs.push(renderPublishAssetsJob());
  }
  jobs.push(renderPlatformJob(id, narrowed));
  if (id === 'azure') {
    jobs.push(renderAzureCloseJob());
  }
  jobs.push(renderReportJob(narrowed));
  const title = `Deploy web to ${getPlatform(id).label}`;
  return {
    fileName: workflowFileNameFor(id),
    content: `${renderHeader(narrowed, title, false)}\njobs:\n${jobs.join('\n')}`
  };
}
