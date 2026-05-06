// Human-readable activity list for one application, newest first.
// Older records (before history existed) get entries derived from their dates.

const LABEL = {
  saved: 'Saved',
  applied: 'Applied',
  screening: 'Moved to screening',
  interviewing: 'Moved to interviewing',
  offer: 'Got an offer',
  rejected: 'Rejected',
  ghosted: 'Marked as ghosted',
  withdrawn: 'Withdrew',
};

export function describe(entry) {
  switch (entry.type) {
    case 'created':
      return entry.to === 'saved' ? 'Saved to the list' : `Added as ${entry.to}`;
    case 'status':
      return LABEL[entry.to] || `Status: ${entry.to}`;
    case 'follow-up':
      return 'Followed up';
    case 'note':
      return entry.text;
    case 'interview':
      return `Interview${entry.text ? `: ${entry.text}` : ''}`;
    default:
      return entry.text || entry.type;
  }
}

export function timeline(app) {
  let entries = Array.isArray(app.history) ? [...app.history] : [];
  if (!entries.length) {
    if (app.savedOn) entries.push({ on: app.savedOn, type: 'created', to: 'saved' });
    if (app.appliedOn) entries.push({ on: app.appliedOn, type: 'status', to: 'applied' });
    for (const d of app.followUps || []) entries.push({ on: d, type: 'follow-up' });
    if (app.respondedOn) entries.push({ on: app.respondedOn, type: 'note', text: 'First response' });
  }
  const fromHistory = Array.isArray(app.history) && app.history.length > 0;
  return entries
    .map((e, i) => ({ ...e, i, text: describe(e) }))
    .sort((a, b) => (b.on || '').localeCompare(a.on || '') || b.i - a.i)
    .map(({ i, ...e }) => (fromHistory && e.type === 'note' ? { ...e, index: i } : e));
}
