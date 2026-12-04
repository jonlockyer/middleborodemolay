# Middleboro DeMolay

A local chapter hub prototype with a posts feed, a monthly calendar, event RSVPs, in-app reminders, and direct messages.

## Run locally

With Node.js 22 or later, run `npm run dev` from the repository root and open `http://localhost:3000`. Set `PORT` to use a different port. There are no packages to install.

The app starts with sample events and fictional demo members. It saves posts, RSVPs, messages, and reminders to this browser's local storage. Reminders appear in the app for upcoming events you RSVP to, within 24 hours and again within an hour. The app checks for due reminders while open and when reopened. Messages are saved on this device and do not reach another person.

## Chapter calendar and roles

The calendar uses Eastern Time. It adds a meeting at Mayflower Lodge in Middleboro on the first Wednesday of each month and at Social Harmony Lodge in Wareham on the third Monday. Both start at 6:30 PM and use a one-hour default duration. Admins can edit individual occurrences, select an attire option, and choose a lodge or enter a custom location.

Open your profile to edit the display name or switch between sample members. The Members page lists Advisors, DeMolays, and Parents. Advisors, Master Councilors, and Senior Councilors can manage events and assign member roles. All profiles can RSVP, post, and use demo direct messages. Profile switching and role checks are local demonstration controls.

Run `npm run build` and deploy the contents of `dist/` to a static host. The build gives each version its own asset URLs so the published page loads the matching scripts, styles, and images. To make it a shared chapter app, replace the storage adapter in `public/data.js` with a backend, add member accounts and chapter access controls, and deliver reminders from a server-side scheduler.
