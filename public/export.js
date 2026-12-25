import {chapterInstant, chapterInput, eventsWithMeetings} from './schedule.js';

export function exportWindow(events, now = new Date()) {
  const local = chapterInput(now);
  const [year, month, day] = local.slice(0,10).split('-').map(Number);
  const dates = Array.from({length:5}, (_,i) => new Date(year,month-1+i,1));
  const last = new Date(year,month+4,0).getDate();
  const endDate = new Date(Date.UTC(year,month+3,Math.min(day,last))).toISOString().slice(0,10);
  const end = chapterInstant(endDate+local.slice(10)) ?? chapterInstant(endDate+'T03:00');
  end.setUTCSeconds(now.getUTCSeconds(),now.getUTCMilliseconds());
  return eventsWithMeetings(events,dates)
    .filter(e => Date.parse(e.end)>now && Date.parse(e.start)<end)
    .sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));
}

const stamp = value => new Date(value).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
function escapeText(text) {
  return String(text ?? '').replace(/\\/g,'\\\\').replace(/\r\n?|\n/g,'\\n').replace(/[;,]/g,'\\$&');
}

function fold(line) {
  const encoder = new TextEncoder();
  let result='', size=0;
  for (const char of line) {
    const length = encoder.encode(char).length;
    if (size+length>75) {result+='\r\n ';size=1;}
    result+=char;
    size+=length;
  }
  return result;
}

export function calendarFile(events, now=new Date()) {
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Middleboro DeMolay//Chapter Events//EN','CALSCALE:GREGORIAN'];
  for (const event of events) {
    const details = [event.details,event.attire && 'Attire: '+event.attire].filter(Boolean).join('\n');
    lines.push('BEGIN:VEVENT','UID:'+escapeText(event.id)+'@members.jonblocked.com',
      'DTSTAMP:'+stamp(now),'DTSTART:'+stamp(event.start),'DTEND:'+stamp(event.end),
      'SUMMARY:'+escapeText(event.title),'LOCATION:'+escapeText(event.location),
      'DESCRIPTION:'+escapeText(details),'END:VEVENT');
  }
  return [...lines,'END:VCALENDAR',''].map(fold).join('\r\n');
}
