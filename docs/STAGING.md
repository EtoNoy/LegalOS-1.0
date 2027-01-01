# LegalOS independent staging

Staging tests the web application against the existing **synthetic** Supabase project. It has its own URL and access code. It shares test records with Lovable. Do not upload client data. Deploying the site does not publish Lovable, create a second database, apply migrations, provision the malware scanner or enable a paid model.

## Activate once

1. Sign in to Render and connect GitHub. Give the Render GitHub App access to **EtoNoy/LegalOS-1.0**. Create the staging branch at a tested main commit before provisioning. Start from [the repository blueprint](https://render.com/deploy?repo=https://github.com/EtoNoy/LegalOS-1.0) or choose **New → Blueprint** and select the connected repository. Use the main branch and the root render.yaml file.
2. Review the proposed resources before applying. Expect only one Free Node web service called legalos-staging. Do not choose a paid instance or add a payment method for this test. If the workspace already has billing enabled, review bandwidth, build minutes and spending limits first. [Render free service terms](https://render.com/docs/free).
3. Check the **initial commit** against the green [GitHub checks](https://github.com/EtoNoy/LegalOS-1.0/actions/workflows/ci.yml) before the first deployment. In the service settings confirm **Branch → staging** and **Auto-Deploy → On Commit**. Use the connected repository integration, not an anonymous public Git URL. Manual deploys and blueprint configuration changes can bypass the normal code-push gate. Keep automatic blueprint sync off if you want to review infrastructure changes separately.
4. Open the service URL from Render. Copy STAGING_ACCESS_CODE from the service Environment into the staging gate privately. Keep it out of chat and tickets. Normal LegalOS sign-in and matter permissions still apply. The gate cookie lasts eight hours. Rotate the generated code and redeploy to revoke prior gate cookies.
5. Check /__staging/health for the deployed commit and compare it with the successful GitHub run. Check the login revision and sign in with an existing synthetic account. Add only the exact HTTPS callback URLs for / and /reset-password to Supabase Auth if testing sign-up and reset links. Open the staging gate first in the same browser. Do not use a wildcard.

## Ongoing checks

Push changes through main. The promote job in .github/workflows/ci.yml runs only on main pushes after both application and database checks succeed. It fast-forwards staging if main still points to the tested commit. Render follows staging on commit. Never push directly to staging or merge into it. Restrict branch writes to the promotion workflow where supported.

If stale, compare main, the promote job, staging and /__staging/health in order. A skipped promotion can mean a newer push superseded this one. For a failed promotion check Actions contents write permission and branch rules. A missing staging branch must be restored at the last verified good commit. If staging is correct but no build starts, inspect the Render GitHub App repository access and Render Events. Verify the first subsequent main push in Render Events and compare its revision. Free services sleep after 15 idle minutes and waking can take around a minute. The app checks for updates on tab focus and preserves edits until the user reloads.

Run the staging smoke test from the repository root with Node 24, Bun and Chrome installed.

```sh
bun install --frozen-lockfile
npm ci --prefix tests/browser --ignore-scripts
RENDER_GIT_COMMIT="$(git rev-parse HEAD)" node scripts/staging/build.mjs
CHROMIUM_PATH="$(command -v chromium)" node tests/browser/staging.cjs
```

The smoke test uses a temporary local code, blocks external browser requests and checks a signed cookie, tampering, revision, JavaScript, controls and reload. It does not exercise live identity providers. Public health exposes only the revision. Unauthenticated API consumers, including calendar subscriptions and public enquiry integrations, cannot pass the staging gate. Use a separate controlled test for those integrations. Roll back a faulty release by reverting its changes via a reviewed commit and letting checks run again.

### Direct deploy fallback

Save the existing legalos-staging Deploy Hook from Render Settings as the GitHub Actions repository secret RENDER_STAGING_DEPLOY_HOOK. Never paste it into logs, issues or source. After promotion, the workflow requests that exact SHA and checks the public health endpoint. Without the secret GitHub warns and only confirms the branch update. Re-run the promotion job on the latest successful main run after setting the secret. If GitHub push notifications resume, disable the service's native trigger in render.yaml once the hook is verified to avoid duplicate builds.
