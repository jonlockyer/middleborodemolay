export const chapterTimeZone = 'America/New_York';

export const locations = [
  'Mayflower Lodge · Middleboro, MA',
  'Social Harmony Lodge · Wareham, MA'
];

export const attireOptions = ['Casual', 'Business Casual', 'Suits'];

const meetings = [
  { id: 'mayflower', title: 'Mayflower Lodge Chapter Meeting', day: 3, week: 1, location: locations[0], recurrence: 'First Wednesday of each month' },
  { id: 'social-harmony', title: 'Social Harmony Lodge Chapter Meeting', day: 1, week: 3, location: locations[1], recurrence: 'Third Monday of each month' }
];

const pad = (number) => String(number).padStart(2, '0');
const chapterClock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: chapterTimeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});

export function chapterInput(value) {
  return chapterClock.format(new Date(value)).replace(' ', 'T');
}

export function chapterInstant(input) {
  const utc = Date.parse(input + 'Z');
  if (!Number.isFinite(utc)) return null;
  // Massachusetts is on either Eastern Standard Time or Eastern Daylight Time.
  // Choose the first occurrence when clocks fall back and reject skipped spring-forward times.
  for (const offset of [4, 5]) {
    const date = new Date(utc + offset * 3_600_000);
    if (chapterInput(date) === input) return date;
  }
  return null;
}

export function calendarKey(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function calendarDate(value = new Date()) {
  return new Date(chapterInput(value).slice(0, 10) + 'T12:00:00');
}

function meetingForMonth(preset, year, month) {
  const first = new Date(year, month, 1);
  const day = 1 + (preset.day - first.getDay() + 7) % 7 + 7 * (preset.week - 1);
  const date = calendarKey(new Date(year, month, day));
  return {
    id: `preset-${preset.id}-${date.slice(0, 7)}`,
    title: preset.title,
    category: 'Meeting',
    location: preset.location,
    recurrence: preset.recurrence,
    start: chapterInstant(date + 'T18:30').toISOString(),
    end: chapterInstant(date + 'T19:30').toISOString(),
    attendees: [],
    count: 0
  };
}

export function meetingsForMonth(date) {
  return meetings.map((preset) => meetingForMonth(preset, date.getFullYear(), date.getMonth()));
}

export function scheduledEvent(id) {
  const match = /^preset-(mayflower|social-harmony)-([1-9]\d{3})-(0[1-9]|1[0-2])$/.exec(id);
  return match ? meetingForMonth(meetings.find((preset) => preset.id === match[1]), Number(match[2]), Number(match[3]) - 1) : undefined;
}

export function eventsWithMeetings(events, dates) {
  const merged = new Map(events.map((event) => [event.id, event]));
  for (const date of dates) {
    for (const event of meetingsForMonth(date)) {
      if (!merged.has(event.id)) merged.set(event.id, event);
    }
  }
  return [...merged.values()];
}
