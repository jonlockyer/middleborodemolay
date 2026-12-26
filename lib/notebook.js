import {RequestError} from './accounts.js';
import {transaction} from './database.js';

export function notebook(db,account,body) {
  if(account.group!=='DeMolays'||account.office!=='MC')throw new RequestError(403,'Only the Master Councilor can access Chapter Notes.');
  const date=body.date;
  if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)
    throw new RequestError(400,'Choose a meeting date.');
  return transaction(db,()=>{
    const row=db.prepare('SELECT revision,agenda FROM chapter_notebook WHERE meeting=?').get(date);
    const version=row?.revision??0;
    if(body.action==='load') return {date,revision:version,agenda:row?JSON.parse(row.agenda):null,
      dates:db.prepare('SELECT meeting FROM chapter_notebook ORDER BY meeting DESC').all().map(x=>x.meeting)};
    if(body.action!=='save'||!Array.isArray(body.agenda)||body.agenda.length!==9)
      throw new RequestError(400,'Invalid meeting agenda.');
    if(body.revision!==version)throw new RequestError(409,'Another device changed this meeting. Copy your changes before reloading.');
    const agenda=body.agenda.map(section=>{
      if(typeof section?.time!=='string'||!/^$|^(?:[01]\d|2[0-3]):[0-5]\d$/.test(section.time)||typeof section.notes!=='string'||section.notes.length>3000)
        throw new RequestError(400,'Check the times and notes in your agenda.');
      return {time:section.time,notes:section.notes};
    });
    db.prepare('INSERT OR REPLACE INTO chapter_notebook(meeting,revision,agenda) VALUES (?,?,?)').run(date,version+1,JSON.stringify(agenda));
    return {revision:version+1};
  });
}
