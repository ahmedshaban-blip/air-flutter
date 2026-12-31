import { WebCicdPlatform } from './platforms';

export const WEB_CICD_PLATFORMS: WebCicdPlatform[] = [
  {
    id: 'cloudflare',
    label: 'Cloudflare Workers',
    tier: 'recommended',
    secrets: ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID'],
    preview: true,
    note: 'Static requests free and unlimited. No card.',
    manualStep: 'Create the API token with the Workers Scripts: Edit permission. The Worker itself is created by the first production deploy.',
    docsUrl: 'https://developers.cloudflare.com/workers/static-assets/'
  },
  {
    id: 'github-pages',
    label: 'GitHub Pages',
    tier: 'recommended',
    secrets: [],
    preview: false,
    previewSkipReason: 'GitHub Pages has no public pull-request previews',
    note: 'No secrets at all. Public repositories only, and not for commercial sites.',
    manualStep: 'Settings > Pages > Source = GitHub Actions.',
    docsUrl: 'https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages'
  },
  {
    id: 'surge',
    label: 'Surge',
    tier: 'recommended',
    secrets: ['SURGE_TOKEN'],
    preview: true,
    note: 'Custom domain and SSL on the free plan. No card.',
    manualStep: 'Run "surge tokens add --domain your-domain.com -m ci" locally and copy the token.',
    docsUrl: 'https://surge.sh/docs/cli/automation'
  },
  {
    id: 'railway',
    label: 'Railway',
    tier: 'recommended',
    secrets: ['RAILWAY_TOKEN'],
    preview: false,
    previewSkipReason: 'railway up targets the linked environment, which is production',
    note: 'Static Websites are free and unmetered. No card.',
    manualStep: 'Create a Website service, then copy a project token from Project Settings > Tokens.',
    docsUrl: 'https://docs.railway.com/websites'
  },
  {
    id: 'netlify',
    label: 'Netlify',
    tier: 'mainstream',
    secrets: ['NETLIFY_AUTH_TOKEN', 'NETLIFY_SITE_ID'],
    preview: true,
    note: 'Free plan is 300 credits a month, shared by deploys and bandwidth.',
    manualStep: 'Create the site, then copy its App ID from Project configuration > General.',
    docsUrl: 'https://docs.netlify.com/api-and-cli-guides/cli-guides/get-started-with-cli/'
  },
  {
    id: 'vercel',
    label: 'Vercel',
    tier: 'mainstream',
    secrets: ['VERCEL_TOKEN', 'VERCEL_ORG_ID', 'VERCEL_PROJECT_ID'],
    preview: true,
    note: 'Hobby is free but personal or non-commercial use only.',
    manualStep: 'Create the project, then copy Org ID and Project ID from its settings.',
    docsUrl: 'https://vercel.com/guides/how-can-i-use-github-actions-with-vercel'
  },
  {
    id: 'azure',
    label: 'Azure Static Web Apps',
    tier: 'mainstream',
    secrets: ['AZURE_STATIC_WEB_APPS_API_TOKEN'],
    preview: true,
    note: 'Free plan: 100 GB a month, 250 MB per app. A card is required at Azure signup.',
    manualStep: 'Create the Static Web App, then copy its deployment token.',
    docsUrl: 'https://learn.microsoft.com/en-us/azure/static-web-apps/github-actions-workflow'
  },
  {
    id: 'hostinger',
    label: 'Hostinger (SFTP)',
    tier: 'limited',
    secrets: ['HOSTINGER_HOST', 'HOSTINGER_USERNAME', 'HOSTINGER_PASSWORD', 'HOSTINGER_PORT'],
    preview: false,
    previewSkipReason: 'SFTP writes straight into the live web root',
    note: 'Already paid. No extra limits.',
    manualStep: 'Copy the SSH/SFTP host, username, password and port from hPanel > Advanced > SSH Access, then set HOSTINGER_REMOTE_PATH in the workflow.',
    docsUrl: 'https://docs.hostinger.com/websites/ftp-ssh'
  },
  {
    id: 'firebase',
    label: 'Firebase Hosting',
    tier: 'limited',
    secrets: ['FIREBASE_SERVICE_ACCOUNT', 'FIREBASE_PROJECT_ID'],
    preview: true,
    note: 'Spark plan: 10 GB stored and 10 GB a month transferred.',
    manualStep: 'Create the project and a service-account key with the Firebase Hosting Admin role, then paste the JSON into the secret.',
    docsUrl: 'https://firebase.google.com/docs/hosting/github-integration'
  },
  {
    id: 'render',
    label: 'Render',
    tier: 'limited',
    secrets: ['RENDER_DEPLOY_HOOK_URL'],
    preview: false,
    previewSkipReason: 'Render preview environments require a Pro plan',
    note: 'Free workspace: 5 GB of bandwidth a month.',
    manualStep: 'Create a static site from the deploy-assets branch, leave its build command empty, publish directory ".", then copy the deploy hook URL.',
    docsUrl: 'https://render.com/docs/deploy-hooks',
    needsPublishBranch: true
  },
  {
    id: 'digitalocean',
    label: 'DigitalOcean App Platform',
    tier: 'limited',
    secrets: ['DIGITALOCEAN_ACCESS_TOKEN'],
    preview: false,
    previewSkipReason: 'A PR preview is another app, which costs 3 USD a month past the free three',
    note: 'Free: three static apps, 1 GiB of outbound traffic each. A card is required at signup.',
    manualStep: 'Add .do/app.yaml pointing at the deploy-assets branch with an empty build command, then create the app.',
    docsUrl: 'https://docs.digitalocean.com/products/app-platform/how-to/deploy-from-github-actions/',
    needsPublishBranch: true,
    needsConfigFile: '.do/app.yaml'
  }
];
