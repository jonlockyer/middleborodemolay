# Middleboro DeMolay

A chapter hub with posts, a calendar, RSVPs, in-app reminders, and direct messages.

## Run locally

Use Node.js 22.13 or later. From the repository root, run `npm run dev` and open `http://localhost:3000`. No packages are needed. Set `PORT` to use another port. Anyone who can reach this development server can create a local account with a display name, email and password of at least 12 characters. Email is not verified. Accounts have ordinary member access. Use only with trusted participants. Development data stays in `.data/local.sqlite`, separate from the chapter database. Development ignores `CHAPTER_DB`.

## Create the first invite-only chapter account

Use `npm start` for the invite-only server. It uses `.data/chapter.sqlite` unless `CHAPTER_DB` specifies another path.

With the same `CHAPTER_DB` setting as the app, run the following command from a trusted shell, substituting the initial Master Councilor's email address.

```sh
npm run invite -- mc@example.com DeMolays MC
```

The command creates a pending MC account and returns a one-time invitation code that expires after seven days. Share it privately with the intended member. They open **I have an invitation** on the sign-in page, enter the matching email and code, and choose their own display name and password. This app does not send email. Chapter admins can invite additional members from the Members page.

The server stores the member role on the account and enforces it for each administrative request. Advisors, Master Councilors, and Senior Councilors can create and edit events, invite members, and assign roles. All signed-in members can view the directory, post, RSVP, and send private messages. Reminders appear in the hub for events the signed-in member has marked Going within 24 hours and again within one hour of the start.

The calendar uses Eastern Time. It adds a meeting at Mayflower Lodge in Middleboro on the first Wednesday of each month and at Social Harmony Lodge in Wareham on the third Monday. Both start at 6:30 PM and default to one hour. Admins can edit individual occurrences, select attire, and choose a lodge or enter a custom location.

## Host the members app

Run `npm start` with a persistent disk, Node.js 22.13 or later, and an HTTPS reverse proxy. Set `NODE_ENV=production`, `APP_ORIGIN` to the exact public HTTPS origin, and `CHAPTER_DB` to the database path on the persistent disk. Run one application instance against that disk and configure SQLite-aware backups. Keep the database and invitation codes out of source control and outside the public assets directory.

GitHub Pages serves static files, so it cannot run member sign-in or store chapter data. `npm run build` produces a standalone Pages version in dist. Accounts and content are stored in browser local storage. Anyone with access to the browser can inspect the data. No syncing, private storage, administrator features or reminder delivery are provided on Pages.
