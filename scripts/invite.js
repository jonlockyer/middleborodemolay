import { openDatabase } from '../lib/database.js';
import { createInvitation, emailAddress, memberRole } from '../lib/accounts.js';

const [emailArgument, group = 'DeMolays', office = 'MC'] = process.argv.slice(2);
const email = emailAddress(emailArgument);
const role = memberRole(group, office);
const db = openDatabase();
try {
  const invitation = createInvitation(db, email, role);
  process.stdout.write(JSON.stringify(invitation, null, 2) + '\n');
} finally {
  db.close();
}
