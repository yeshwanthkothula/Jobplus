# Jobplus personal setup

The free employer feed runs on the dashboard without a Worker, Gmail, provider subscription or API key. Save résumé text in Résumé & Gmail. While visible, the page checks six public Greenhouse boards every minute for design jobs in India or marked remote. Verify remote eligibility in each JD. Top matches and New jobs default to 70% skill coverage. Needs review shows unscored roles. Board failures retain the last result for that session. First seen dates are browser-local.

## Optional Gmail setup

1. Deploy cloudflare-personal to the new account with the jobplus-db D1 binding. Keep main on the existing site.
2. Set OWNER_EMAIL, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, OAUTH_STATE_SECRET and TOKEN_ENCRYPTION_KEY as private Worker settings. Enable Gmail API and register https://jobplus.yeshwanth-kothula.workers.dev/api/gmail/callback as a web redirect URI.
3. Open the new Worker dashboard and choose Continue with Google. Approve read-only Gmail access. Enable email alerts on LinkedIn. Browser-local changes are separate for each dashboard address.
4. Use Edit JD to fill missing descriptions. Coverage counts recognized skills in both texts divided by recognized skills in the JD. Experience, seniority and must-have weighting need manual review. Without résumé text the original feed estimates remain.
5. Apply opens the external listing and starts tracking. Confirm Applied in Applications after submitting, or select a role beside a suggested email and confirm its stage. Choose Not applied to restore it.

## Data boundaries

The repository, seed and jobs.json are public. Existing embedded profile and application records are visible there. Keep personal additions out of these files. The public feed workflow runs hourly. The visible dashboard polls every minute. Gmail checks the latest 100 matching messages, processing up to 30 uncached messages per check, from 14 days, so bursts and unsupported formats can be missed. Alerts need direct LinkedIn job links. There is no instant posting stream.

D1 stores the encrypted OAuth refresh token and caches parsed job links, labels, suggested stages, subjects and message IDs. Entries older than 14 days are removed on the next sync. Lock inbox clears the current session key and hides unsaved alerts. It does not revoke Google access. Revoke the grant in Google Account settings to disconnect and clear the D1 inbox_cache and gmail_connections tables before switching owners.

Use a trusted browser. Résumé, application edits, linked message IDs and saved job details use local storage on the dashboard origin. Other pages on that origin share browser storage. Clearing site data deletes these edits. Devices do not share application changes.


## Five-minute inbox schedule

Deploy the Worker and wrangler.jsonc together. The five-minute Cron Trigger checks only the configured owner’s connected Gmail account. The hourly public feed import still runs at minute 15. LinkedIn alerts depend on delivery by email. The dashboard checks the inbox on opening or returning to an unlocked tab and 12 seconds after each five-minute boundary. It reuses a successful check from that interval. Sync now forces a check. Lock inbox stops tab access only. Revoke the Google grant to stop background reads.
