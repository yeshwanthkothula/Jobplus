# Jobplus personal setup

1. Deploy this branch after review to the existing GitHub Pages project and Cloudflare Worker using the existing D1 binding. The dashboard uses the Worker URL in index.html. OAuth returns to GitHub Pages. Use that dashboard for setup.
2. In Cloudflare Worker secrets set OWNER_EMAIL to your Gmail address and OWNER_KEY to a long random value from your password manager. Keep GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, OAUTH_STATE_SECRET and TOKEN_ENCRYPTION_KEY configured. Never commit secrets. Enable Gmail API and authorize your account in the Google OAuth project. Register https://jobplus.yeshwanthkothula1.workers.dev/api/gmail/callback as the web redirect URI.
3. Enable email delivery for saved LinkedIn job searches. Open Résumé & Gmail, paste résumé text and update matches. Enter the owner key and connect Gmail. Approve read-only access. Use Sync now with the key on subsequent visits.
4. Use Edit JD to fill missing descriptions. Coverage counts recognized skills in both texts divided by recognized skills in the JD. Experience, seniority and must-have weighting need manual review. Without résumé text the original feed estimates remain.
5. Apply opens the external listing and starts tracking. Confirm Applied in Applications after submitting, or select a role beside a suggested email and confirm its stage. Choose Not applied to restore it.

## Data boundaries

The repository, seed and jobs.json are public. Existing embedded profile and application records are visible there. Keep personal additions out of these files. The public feed workflow runs hourly. The visible dashboard polls every minute. Gmail checks the latest 30 matching messages from 14 days, so bursts and unsupported formats can be missed. Alerts need direct LinkedIn job links. There is no instant posting stream.

D1 stores the encrypted OAuth refresh token and caches parsed job links, labels, suggested stages, subjects and message IDs. Entries older than 14 days are removed on the next sync. Lock inbox clears the current session key and hides unsaved alerts. It does not revoke Google access. Revoke the grant in Google Account settings to disconnect and clear the D1 inbox_cache and gmail_connections tables before switching owners.

Use a trusted browser. Résumé, application edits, linked message IDs and saved job details use local storage on the dashboard origin. Other pages on that origin share browser storage. Clearing site data deletes these edits. Devices do not share application changes.

## Optional licensed provider

The live endpoint is an input for an authorized provider, not a LinkedIn subscription. Set FEED_KEY separately from OWNER_KEY on the Worker. Configure the provider to POST JSON to https://jobplus.yeshwanthkothula1.workers.dev/api/live with Authorization Bearer followed by the feed key. Send role, company, description, url (direct LinkedIn job link), optional location and mode. The Worker retains these records in D1 by LinkedIn ID. Only send data you are permitted to store.

Enter the owner key and click Enable live feed. The visible tab checks the latest 100 provider records every ten seconds. New jobs and Top matches use the minimum fit, initially 70%. All roles includes lower scores. Needs review isolates unscored roles. Save résumé text to score provider descriptions.
