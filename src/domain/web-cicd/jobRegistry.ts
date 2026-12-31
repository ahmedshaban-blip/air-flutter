import { WebCicdOptions, WebCicdPlatformId } from './types';
import { renderCloudflareJob } from './jobs/cloudflare';
import { renderGithubPagesJob } from './jobs/githubPages';
import { renderSurgeJob } from './jobs/surge';
import { renderRailwayJob } from './jobs/railway';
import { renderNetlifyJob } from './jobs/netlify';
import { renderVercelJob } from './jobs/vercel';
import { renderAzureJob } from './jobs/azure';
import { renderHostingerJob } from './jobs/hostinger';
import { renderFirebaseJob } from './jobs/firebase';
import { renderRenderJob } from './jobs/render';
import { renderDigitaloceanJob } from './jobs/digitalocean';

/** The deploy job for one platform, as a YAML block. */
export function renderPlatformJob(id: WebCicdPlatformId, options: WebCicdOptions): string {
  switch (id) {
    case 'cloudflare': return renderCloudflareJob();
    case 'github-pages': return renderGithubPagesJob();
    case 'surge': return renderSurgeJob();
    case 'railway': return renderRailwayJob();
    case 'netlify': return renderNetlifyJob();
    case 'vercel': return renderVercelJob();
    case 'azure': return renderAzureJob(options.branch);
    case 'hostinger': return renderHostingerJob();
    case 'firebase': return renderFirebaseJob();
    case 'render': return renderRenderJob();
    case 'digitalocean': return renderDigitaloceanJob();
    default: throw new Error(`Unknown platform: ${id}`);
  }
}
