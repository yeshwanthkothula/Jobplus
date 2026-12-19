# Jobplus automation

## What is automated now
- GitHub Actions runs five times daily (08:00, 11:00, 14:00, 17:00 and 20:00 India time).
- The collector reads public Arbeitnow and Remotive job APIs, normalizes design-role listings, scores them against a starter product-design keyword profile, de-duplicates by URL, and updates `jobs.json`.
- Existing records and manually tracked statuses are retained.
- Run it manually from **Actions → Refresh Jobplus jobs → Run workflow**.

## Important boundaries
- This does not scrape LinkedIn. LinkedIn requires an authorized partner/API or a compliant job-feed provider; do not put login cookies or passwords into Actions.
- The current match profile is a starter keyword profile, not a semantic comparison against your actual resume. Upload the resume and confirm target roles, seniority, locations and salary to tune it.
- Gmail synchronization is not enabled yet. It needs an explicit Google OAuth connection and a secure backend/token store. Never commit OAuth client secrets, refresh tokens or mailbox data to this repository.
- GitHub Pages is a static frontend. Scheduled Actions can refresh the JSON feed, but Gmail webhooks, secure OAuth and a durable application database need a backend service.

## Next setup steps
1. Confirm the job sources and role/location preferences.
2. Add a resume-based profile and scoring configuration.
3. Set up Google OAuth with the Gmail read-only scope and a secure token store.
4. Add email classification for application receipts, recruiter replies, interview invites and rejection notices. Only update an application when the email is a reliable match; otherwise flag it for review.
5. Add a backend database and authenticated dashboard sync before enabling cross-device application tracking.
