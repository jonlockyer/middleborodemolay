# Middleboro DeMolay

The chapter hub uses Node.js 22.13 or later and SQLite. Run `npm ci` before starting the server to install the locked Web Push dependency. Use one always-on computer or VPS with persistent storage. The server uses the original chapter logo and orange and charcoal theme.

## Run the private hub with Cloudflare Tunnel

1. Add your domain to Cloudflare and finish the nameserver setup. Choose a hostname such as `members.example.org`. Substitute your actual hostname everywhere below. The computer hosting Node must stay online.
2. Clone the repository on that computer and enter its directory. In a private terminal on Linux or macOS run the following. Set the email to your own address. The first command creates a protected directory. Keep this same database path for every restart and invitation.

```sh
npm ci
mkdir -p -m 700 "$HOME/middleboro-data"
export CHAPTER_DB="$HOME/middleboro-data/chapter.sqlite"
export APP_ORIGIN="https://members.example.org"
export NODE_ENV=production
npm run owner -- you@example.org
npm start
```

The owner command creates a pending owner invitation without assigning a chapter office. It prints a private, single-use code valid for seven days. Do not share the code, put it in Git, or use it as a Cloudflare credential. The app sends no email. Repeating the command before activation replaces the old code. Existing active accounts cannot be claimed with this command. Accounts from the former browser-only site do not transfer.

3. In Cloudflare Zero Trust, open **Networks → Connectors → Cloudflare Tunnels** and choose **Create a tunnel**. Select **Cloudflared**, name the tunnel, then follow the dashboard's install and service commands on the same computer as Node. Keep the tunnel token private. See the [Cloudflare Tunnel guide](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/get-started/create-remote-tunnel/).
4. Add a **Published application** route for your hostname. Select **HTTP** and set the service to `127.0.0.1:3000`. Save the route. No router port forwarding is needed. Keep the Node server bound to loopback. Bypass caching for this hostname and avoid caching API responses. Cloudflare terminates HTTPS. Production cookies require HTTPS and the exact configured origin.
5. Open your public HTTPS hostname. Choose **I have an invitation**, enter your email and code, and enter your first and last name and a unique password of at least 12 characters. Verify that **Members** shows **Owner**. Test with a second member before sharing the link.
6. Run Node under a service manager with the same working directory, database path, origin and production setting. Keep cloudflared running as a service too. Schedule SQLite-aware backups outside the repository. Protect the host and backups because they contain chapter data and messages.

## Mobile installation

On iOS or Android, follow the first-visit instructions or select **Add to Home Screen** from the sign-in page or your profile. The installed app needs an internet connection.

When the server listens only on IPv4 loopback behind Cloudflare Tunnel, set TRUST_LOCAL_TUNNEL=1 to redirect HTTP to HTTPS and rate-limit authentication by visitor IP. Leave it unset for other deployments.

## Calendar and device alerts

Open a calendar event and choose **Going** or **Not going**. Expand either count to see the names. A member who has not answered is in neither list. Only Going receives reminders. Changing to Not going clears that member’s in-app notices for the event and stops future reminders.

After signing in, choose event reminders and/or direct messages in the prompt, or open **Notifications** to change preferences. Direct messages are opt-in and can show the sender and up to 100 characters on the lock screen. Tap a message alert to open that conversation. Existing reminder-only devices keep their settings. On iPhone or iPad (iOS/iPadOS 16.4 or later), use Safari’s **Share → Add to Home Screen** first, then launch the installed app. Sign-out or session expiry ends delivery. Re-enable after signing in again. **Turn off alerts** stops push on that session while keeping in-app reminders.

Keep one Node process running with the public HTTPS `APP_ORIGIN` set and allow outbound HTTPS to browser push services. The server creates its VAPID keys in the private SQLite database automatically. Protect backups. Once a minute it checks for events entering the 24-hour, 1-hour and 15-minute windows. If joining late, only the nearest window applies. Alerts show time remaining without member names or locations. Actual timing depends on connectivity and device settings. GitHub Pages does not run the reminder service.

## Manage members

Use **Members → Invite Member**. Leave Email blank to issue a one-use code that lets a member choose a username without providing an email address. Enter an email to restrict activation to that login. Codes expire after seven days. Choose the real chapter group and office. Give each person their own code privately. After activation, open **Members → pencil icon → Moderation → Moderator → Save Role**. Choose **Standard** to revoke the extra permission. Owners, advisors, MCs and SCs retain administrative powers through their roles. Only the server operator can issue owner invitations.

Moderators can pin and unpin posts and delete posts and comments. They cannot edit someone else's writing, assign roles or access other members' direct conversations. Only the owner or Advisors can grant Advisor roles, review submissions on Home, or publish directly. Other members submit posts, post edits and event pitches for approval. The calendar includes the recurring Mayflower Lodge and Social Harmony Lodge meetings in Eastern Time.

## GitHub Pages

GitHub Pages serves the landing page and the interactive demo. Run `npm run build` with the verified HTTPS `APP_ORIGIN` set to add the member portal link. Without it, the page directs members to their advisor. Publish only the contents of a fresh build directory to the gh-pages branch. Never publish the database, tunnel configuration or invitation codes. Cloudflare Pages alone cannot run this Node and SQLite server.

## Development

Run `npm test` for isolated checks. Use a separate `CHAPTER_DB` path, leave `NODE_ENV` and `APP_ORIGIN` unset, run `npm run owner -- you@example.org`, then `npm run dev`. Open http://127.0.0.1:3000. The server requires invitations in every mode.

The public `/demo/` path in the Pages build uses fictional data and saves edits in this browser only. Reset demo restores the original content. It does not connect to the chapter API. Anyone with the link can view it.

## Chapter photos and calendar subscriptions

The Photos tab reads a private archive.sqlite next to the chapter database. Keep this separate database in restricted storage and back it up after imports. The gallery is a snapshot. Editing Drive sharing or deleting a source photo will not change an imported copy. Keep all databases, credentials and media outside public/ and Git. A gallery archive has a photos table with id (64 hex characters), album, thumb and image JPEG blobs, and a unique digest. Post attachments are stored separately in the main chapter database and follow the post review workflow.

For automatic updates, choose Calendar → Connect Google Calendar from a computer and confirm the subscription once. The link grants read access to titles, locations and times in a four-month rolling window. Do not share it. Revoking a link blocks future downloads. Remove the subscription in Google Calendar to remove its existing copies.

On iPhone, remove an outdated shortcut, open the portal in Safari, and add it to the Home Screen with Open as Web App enabled. The recovery page handles failed launches once the service worker is installed. No private event or photo data is stored by the service worker.
