import { DOWNLOAD_ARTIFACT, FIREBASE_DEPLOY } from '../actions';
import { renderVerifyStep } from '../verifyStep';

export function renderFirebaseJob(): string {
  return `  deploy-firebase:
    name: Deploy to Firebase Hosting
    needs: [plan, build]
    if: contains(fromJSON(needs.plan.outputs.enabled), 'firebase')
    runs-on: ubuntu-latest
    steps:
      - name: Download the built site
        uses: ${DOWNLOAD_ARTIFACT}
        with:
          name: site
          path: site

      - name: Write the hosting config
        shell: bash
        run: |
          printf '%s\\n' '{"hosting":{"public":".","ignore":["firebase.json"]}}' > site/firebase.json

      - name: Deploy a preview channel (pull request)
        if: github.event_name == 'pull_request'
        uses: ${FIREBASE_DEPLOY}
        with:
          repoToken: \${{ secrets.GITHUB_TOKEN }}
          firebaseServiceAccount: \${{ secrets.FIREBASE_SERVICE_ACCOUNT }}
          projectId: \${{ secrets.FIREBASE_PROJECT_ID }}
          entryPoint: site
          channelId: pr-\${{ github.event.pull_request.number }}
          expires: 7d

      - name: Deploy to the live channel
        id: deploy
        if: github.event_name != 'pull_request'
        uses: ${FIREBASE_DEPLOY}
        with:
          repoToken: \${{ secrets.GITHUB_TOKEN }}
          firebaseServiceAccount: \${{ secrets.FIREBASE_SERVICE_ACCOUNT }}
          projectId: \${{ secrets.FIREBASE_PROJECT_ID }}
          entryPoint: site
          channelId: live

${renderVerifyStep({ label: 'Firebase Hosting', platformUrl: '\${{ steps.deploy.outputs.details_url }}' })}`;
}
