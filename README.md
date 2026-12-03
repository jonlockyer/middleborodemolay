# Middleboro DeMolay

A local chapter hub prototype with a posts feed, a monthly calendar, event RSVPs, in-app reminders, and direct messages.

## Run locally

With Node.js 22 or later, run `npm run dev` from the repository root and open `http://localhost:3000`. Set `PORT` to use a different port. There are no packages to install.

The app starts with sample events and fictional demo members. It saves posts, RSVPs, messages, and reminders to this browser's local storage. Reminders appear in the app for upcoming events you RSVP to, within 24 hours and again within an hour. The app checks for due reminders while open and when reopened. Messages are saved on this device and do not reach another person.

The content in `public/` can be served by any static host. To make it a shared chapter app, replace the storage adapter in `public/data.js` with a backend, add member accounts and chapter access controls, and deliver reminders from a server-side scheduler.
