# Reset Radar Monitor

This GitHub Actions job checks for extra Codex, Gemini and MiniMax quota resets and reset cards twice an hour, at minutes 07 and 37. A queued run may start late. The workflow can also be started manually from the Actions tab.

## What it checks

The monitor looks for public X links from the three product leads and selected official follow-ups. Discovery uses the public profile pages, NextReset, AI Reset, Retro AI Tracker and ResetNow. These pages can be incomplete, delayed or temporarily inaccessible. They supply candidate links only. The monitor checks the author and post ID against the original text available from public X mirrors, including quoted posts when available. It scans a rolling ten-day window and revisits recent entries for edits.

Rules classify explicit plans, announcements in progress, completed resets and reset cards separately. A chance to win a card does not imply that every user received one. An elapsed deadline does not turn a plan into a completed reset. Ambiguous statements can be missed. Missing posts are never used as evidence to delete entries.

The job only writes verified changes. It reads the new revision back and reports its outcome in the run summary. A no-change run sends no message and leaves timestamps untouched. The workflow never commits data, changes site access or deploys source.

## Operation

Use Node.js 22 or newer. Run `node --test test.mjs` for offline checks. To preview proposed changes without a signing key, set `RADAR_ORIGIN` to the HTTPS origin of the destination site and run `node monitor.mjs --dry-run`.

The workflow uses a repository variable for the site origin and an independent Ed25519 signing key stored as an Actions secret. Only the public verification key is configured on the site. No site account credential is required. Keep the workflow restricted to the main branch. Never pass a signing key to pull-request jobs or print credentials.

Check the [GitHub scheduling rules](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) if runs stop. GitHub disables schedules in public repositories after 60 days without repository activity.
