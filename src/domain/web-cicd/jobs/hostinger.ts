import { DOWNLOAD_ARTIFACT, SFTP_DEPLOY } from '../actions';
import { renderVerifyStep } from '../verifyStep';

export function renderHostingerJob(): string {
  return `  deploy-hostinger:
    name: Deploy to Hostinger (SFTP)
    needs: [plan, build]
    if: contains(fromJSON(needs.plan.outputs.enabled), 'hostinger') && github.event_name != 'pull_request'
    runs-on: ubuntu-latest
    steps:
      - name: Download the built site
        uses: ${DOWNLOAD_ARTIFACT}
        with:
          name: site
          path: site

      - name: Check the remote path
        shell: bash
        run: |
          if [ -z "\${HOSTINGER_REMOTE_PATH:-}" ]; then
            echo "::error title=No remote path::Set HOSTINGER_REMOTE_PATH in the settings block at the top of this workflow, for example /home/u123/domains/example.com/public_html/."
            exit 1
          fi

      - name: Upload over SFTP
        uses: ${SFTP_DEPLOY}
        with:
          server: \${{ secrets.HOSTINGER_HOST }}
          username: \${{ secrets.HOSTINGER_USERNAME }}
          password: \${{ secrets.HOSTINGER_PASSWORD }}
          port: \${{ secrets.HOSTINGER_PORT || '65002' }}
          local_path: site/*
          remote_path: \${{ env.HOSTINGER_REMOTE_PATH }}
          sftp_only: true

${renderVerifyStep({ label: 'Hostinger', skipReason: 'an SFTP upload only knows the remote path, not the public URL' })}`;
}
