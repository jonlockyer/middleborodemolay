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

export function isAdmin(person) {
  return person?.access === 'owner' || person?.group === 'Advisors' || (person?.group === 'DeMolays' && ['MC', 'SC'].includes(person.office));
}

export function canModerate(person) {
  return isAdmin(person) || person?.access === 'moderator';
}

export function officeName(person) {
  return offices.find(([id]) => person.group === 'DeMolays' && id === person.office)?.[1];
}

export function conversationKey(first, second) {
  return [first, second].sort().join(':');
}
