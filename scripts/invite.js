import { openDatabase } from '../lib/database.js';
import { createInvitation, emailAddress, memberRole } from '../lib/accounts.js';

const owner = process.argv[2] === '--owner';
const [emailArgument, group = 'DeMolays', office = ''] = process.argv.slice(owner ? 3 : 2);
const email = emailAddress(emailArgument);
const role = memberRole(group, office);
const db = openDatabase();
try {
  const invitation = createInvitation(db, email, role, owner);
  process.stdout.write(JSON.stringify(invitation, null, 2) + '\n');
} finally {
  db.close();
}
