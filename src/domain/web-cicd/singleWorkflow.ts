import { WebCicdOptions } from './types';
import { getPlatform } from './platforms';
import { renderHeader } from './header';
import { renderPlanJob } from './planJob';
import { renderBuildJob } from './buildJob';
import { renderPublishAssetsJob } from './publishAssetsJob';
import { renderReportJob } from './reportJob';
import { renderPlatformJob } from './jobRegistry';
import { renderAzureCloseJob } from './jobs/azure';

/** One file: plan, one build, every selected platform, one report. */
export function renderSingleWorkflow(options: WebCicdOptions): string {
  const jobs: string[] = [renderPlanJob(options), renderBuildJob(options.buildEnv || [])];
  if (options.platforms.some(id => getPlatform(id).needsPublishBranch)) {
    jobs.push(renderPublishAssetsJob());
  }
  options.platforms.forEach(id => jobs.push(renderPlatformJob(id, options)));
  if (options.platforms.includes('azure')) {
    jobs.push(renderAzureCloseJob());
  }
  jobs.push(renderReportJob(options));
  return `${renderHeader(options, 'Deploy web', true)}\njobs:\n${jobs.join('\n')}`;
}
