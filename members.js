export const memberGroups = ['Advisors', 'DeMolays', 'Parents'];

export const offices = [
  ['MC', 'Master Councilor (MC)'],
  ['SC', 'Senior Councilor (SC)'],
  ['JC', 'Junior Councilor (JC)'],
  ['SD', 'Senior Deacon (SD)'],
  ['JD', 'Junior Deacon (JD)'],
  ['stewards', 'Stewards'],
  ['orator', 'Orator'],
  ['scribe', 'Scribe'],
  ['treasurer', 'Treasurer'],
  ['sentinel', 'Sentinel'],
  ['chaplain', 'Chaplain'],
  ['marshal', 'Marshal'],
  ['standard-bearer', 'Standard Bearer']
];

export const demoMembers = [
  { id: 'me', name: 'Alex Morgan', initials: 'AM', color: 'orange', group: 'DeMolays', office: 'MC' },
  { id: 'cam', name: 'Cameron Hill', initials: 'CH', color: 'purple', group: 'DeMolays', office: 'SC' },
  { id: 'jordan', name: 'Jordan Lee', initials: 'JL', color: 'green', group: 'DeMolays', office: 'JD' },
  { id: 'matt', name: 'Matthew Reed', initials: 'MR', color: 'blue', group: 'Advisors', office: '' },
  { id: 'sam', name: 'Sam Parker', initials: 'SP', color: 'green', group: 'Parents', office: '' }
];

export function isAdmin(person) {
  return person.group === 'Advisors' || (person.group === 'DeMolays' && ['MC', 'SC'].includes(person.office));
}

export function officeName(person) {
  return offices.find(([id]) => person.group === 'DeMolays' && id === person.office)?.[1];
}

export function conversationKey(first, second) {
  return [first, second].sort().join(':');
}
