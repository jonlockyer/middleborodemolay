# Middleboro DeMolay

The chapter hub uses Node.js 22.13 or later and SQLite. No npm dependencies are required. Use one always-on computer or VPS with persistent storage. The server uses the original chapter logo and orange and charcoal theme.

## Run the private hub with Cloudflare Tunnel

1. Add your domain to Cloudflare and finish the nameserver setup. Choose a hostname such as `members.example.org`. Substitute your actual hostname everywhere below. The computer hosting Node must stay online.
2. Clone the repository on that computer and enter its directory. In a private terminal on Linux or macOS run the following. Set the email to your own address. The first command creates a protected directory. Keep this same database path for every restart and invitation.

```sh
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
5. Open your public HTTPS hostname. Choose **I have an invitation**, enter your email and code, and set a display name and a unique password of at least 12 characters. Verify that **Members** shows **Owner**. Test with a second member before sharing the link.
6. Run Node under a service manager with the same working directory, database path, origin and production setting. Keep cloudflared running as a service too. Schedule SQLite-aware backups outside the repository. Protect the host and backups because they contain chapter data and messages.

## Manage members

Use **Members → Invite Member**. Choose the real chapter group and office. Give each person their own code privately. After activation, open **Members → pencil icon → Moderation → Moderator → Save Role**. Choose **Standard** to revoke the extra permission. Owners, advisors, MCs and SCs retain administrative powers through their roles. Only the server operator can issue owner invitations.

Moderators can pin and unpin posts and delete posts and comments. They cannot edit someone else's writing, assign roles or access other members' direct conversations. Administrators can also invite members and manage roles and events. The calendar includes the recurring Mayflower Lodge and Social Harmony Lodge meetings in Eastern Time.

## GitHub Pages

GitHub Pages can serve the public landing page only. Run `npm run build` with the verified HTTPS `APP_ORIGIN` set to add the member portal link. Without it, the page directs members to their advisor. Publish only the contents of a fresh build directory to the gh-pages branch. Never publish the database, tunnel configuration or invitation codes. Cloudflare Pages alone cannot run this Node and SQLite server.

## Development

Run `npm test` for isolated checks. Use a separate `CHAPTER_DB` path, leave `NODE_ENV` and `APP_ORIGIN` unset, run `npm run owner -- you@example.org`, then `npm run dev`. Open http://127.0.0.1:3000. The server requires invitations in every mode.

The unlisted `/demo/` path in the Pages build uses fictional, read-only data. It does not connect to the chapter API. Anyone with the link can view it.
