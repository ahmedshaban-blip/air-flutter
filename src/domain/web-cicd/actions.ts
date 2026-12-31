/**
 * Every action is pinned to a commit SHA that was checked against the action's
 * own repository. A moving tag can be repointed at any time; a SHA cannot.
 */
export const CHECKOUT = 'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1';
export const SETUP_NODE = 'actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0';
export const SETUP_FLUTTER = 'subosito/flutter-action@65e5822761c45b7f5db6a348c78e39e77e3ff2dc # v2.24.0';
export const UPLOAD_ARTIFACT = 'actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2';
export const DOWNLOAD_ARTIFACT = 'actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2';
export const UPLOAD_PAGES_ARTIFACT = 'actions/upload-pages-artifact@184611a949513b20f61dfa428290541c8711cfdf # v5.0.1';
export const DEPLOY_PAGES = 'actions/deploy-pages@368f82528645a54fb793d4d04e342629a3f51346 # v5.0.1';
export const SFTP_DEPLOY = 'wlixcc/SFTP-Deploy-Action@a5ccb9c6211a94cc59404f0fdb2a9936a6dfee64 # v1.2.6';
export const FIREBASE_DEPLOY = 'FirebaseExtended/action-hosting-deploy@29553fc0f0df023a63adbadd02d89f8e4011932a # v0.12.0';
export const DO_APP_DEPLOY = 'digitalocean/app_action/deploy@cc55bc9b848d25f9c1c9f831cf843fbab3fbfb15 # v2.0.11';
export const AZURE_SWA_DEPLOY = 'Azure/static-web-apps-deploy@4d27395796ac319302594769cfe812bd207490b1 # v1';
