// Static Pages build only. No account, browser storage or network access.
export const chapter = { id: 'chapter', name: 'Middleboro Chapter' };
export const preview = true;
const now = Date.now();
const minutes = offset => new Date(now + offset * 60000).toISOString();
const members = [
  ['alex', 'Alex R.', 'DeMolays', 'I help organize service days.'],
  ['sam', 'Sam K.', 'DeMolays', 'Photography and chapter events.'],
  ['jo', 'Jo M.', 'Advisors', 'Chapter advisor and volunteer.'],
  ['lee', 'Lee T.', 'Parents', 'Helping with meals and supplies.']
].map(([id, name, group, bio]) => ({ id, name, group, bio }));

const state = {
  memberId: 'alex', members,
  posts: [
    { id: 'drive', author: 'jo', title: 'Food drive packing night', pinned: true,
      body: 'We’re sorting pantry donations at the next service night. Please bring a few empty cartons if you have any. We’ll have labels and tape ready.',
      created: minutes(-90), likes: 8, likedBy: ['alex'],
      comments: [{ id: 'boxes', author: 'sam', body: 'I can bring six boxes and a marker set.', created: minutes(-45) }] },
    { id: 'ideas', author: 'alex', title: 'What should we plan for next month?',
      body: 'I’d love to organize a park cleanup followed by a picnic. What other projects would you like us to try?',
      created: minutes(-260), likes: 5, likedBy: [], comments: [
        { id: 'idea', author: 'lee', body: 'The community garden could use a hand too!', created: minutes(-180) }] }
  ],
  events: [{ id: 'packing', title: 'Food drive packing night', category: 'Service',
    start: minutes(1080), end: minutes(1170), location: 'Chapter hall', attire: 'Casual',
    details: 'Sort donations into pantry boxes with the service team.', count: 0, attendees: ['alex','jo','sam'] }],
  notifications: [{ id: 'soon', memberId: 'alex', eventId: 'packing', title: 'Food drive packing night',
    lead: 'day', created: minutes(-40), read: true }],
  conversations: {
    'alex:sam': [
      { from: 'sam', body: 'Do we have a poster for the food drive?', created: minutes(-75) },
      { from: 'alex', body: 'Yes! I’ll bring it with the supply list.', created: minutes(-64) }
    ],
    'alex:jo': [{ from: 'jo', body: 'Thanks for organizing the packing team!', created: minutes(-55) }],
    'alex:lee': [{ from: 'lee', body: 'I can help set up the tables.', created: minutes(-25) }]
  }
};

export async function requestApi(path) {
  if (path !== 'state') throw new Error('This preview is read-only.');
  return state;
}
