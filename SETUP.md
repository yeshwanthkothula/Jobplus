# Jobplus personal setup

The free employer feed runs on the dashboard without a Worker, Gmail, provider subscription or API key. Save résumé text in Résumé & Gmail. While visible, the page checks six public Greenhouse boards every minute for design jobs in India or marked remote. Verify remote eligibility in each JD. Top matches and New jobs default to 70% skill coverage. Needs review shows unscored roles. Board failures retain the last result for that session. First seen dates are browser-local.\n\n## Optional Gmail setup\n\n1. Deploy this branch after review to the existing GitHub Pages project and Cloudflare Worker using the existing D1 binding. The dashboard uses the Worker URL in index.html. OAuth returns to GitHub Pages. Use that dashboard for setup.
2. In Cloudflare Worker secrets set OWNER_EMAIL to your Gmail address and OWNER_KEY to a long random value from your password manager. Keep GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, OAUTH_STATE_SECRET and TOKEN_ENCRYPTION_KEY configured. Never commit secrets. Enable Gmail API and authorize your account in the Google OAuth project. Register https://jobplus.yeshwanthkothula1.workers.dev/api/gmail/callback as the web redirect URI.
3. Enable email delivery for saved LinkedIn job searches. Open Résumé & Gmail, paste résumé text and update matches. Enter the owner key and connect Gmail. Approve read-only access. Use Sync now with the key on subsequent visits.
4. Use Edit JD to fill missing descriptions. Coverage counts recognized skills in both texts divided by recognized skills in the JD. Experience, seniority and must-have weighting need manual review. Without résumé text the original feed estimates remain.
5. Apply opens the external listing and starts tracking. Confirm Applied in Applications after submitting, or select a role beside a suggested email and confirm its stage. Choose Not applied to restore it.

## Data boundaries

The repository, seed and jobs.json are public. Existing embedded profile and application records are visible there. Keep personal additions out of these files. The public feed workflow runs hourly. The visible dashboard polls every minute. Gmail checks the latest 100 matching messages, processing up to 30 uncached messages per check, from 14 days, so bursts and unsupported formats can be missed. Alerts need direct LinkedIn job links. There is no instant posting stream.

D1 stores the encrypted OAuth refresh token and caches parsed job links, labels, suggested stages, subjects and message IDs. Entries older than 14 days are removed on the next sync. Lock inbox clears the current session key and hides unsaved alerts. It does not revoke Google access. Revoke the grant in Google Account settings to disconnect and clear the D1 inbox_cache and gmail_connections tables before switching owners.

Use a trusted browser. Résumé, application edits, linked message IDs and saved job details use local storage on the dashboard origin. Other pages on that origin share browser storage. Clearing site data deletes these edits. Devices do not share application changes.


## Five-minute inbox schedule

Deploy the Worker and wrangler.jsonc together. The five-minute Cron Trigger checks only the configured owner’s connected Gmail account. The hourly public feed import still runs at minute 15. LinkedIn alerts depend on delivery by email. The dashboard checks the inbox on opening or returning to an unlocked tab and 12 seconds after each five-minute boundary. It reuses a successful check from that interval. Sync now forces a check. Lock inbox stops tab access only. Revoke the Google grant to stop background reads.
