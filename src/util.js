// Small helpers shared by the UI. No DOM access here so they can be unit tested.

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/**
 * Returns a URL that is safe to put in an href, or '' if it isn't.
 * Only http(s) and mailto are allowed; this blocks javascript:, data:, vbscript: etc.,
 * which could otherwise arrive through an imported CSV. Bare domains get https://.
 */
export function safeUrl(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  const candidate = /^[a-z][a-z\d+.-]*:/i.test(s) ? s : `https://${s.replace(/^\/+/, '')}`;
  try {
    const u = new URL(candidate);
    return ['http:', 'https:', 'mailto:'].includes(u.protocol) ? u.href : '';
  } catch {
    return '';
  }
}

/** Web search for the role on the company's own careers site: the quickest ghost-job check. */
export function careersSearchUrl(company, role) {
  const q = `${company} careers ${role}`.replace(/\s+/g, ' ').trim();
  return `https://duckduckgo.com/?q=${encodeURIComponent(q)}`;
}

const EMAIL = /^[^\s@<>"?&,;]+@[^\s@<>"?&,;]+\.[^\s@<>"?&,;]+$/;

/** mailto: link with subject and body. Uses encodeURIComponent (URLSearchParams would turn spaces into "+"). */
export function mailtoLink(to, subject, body) {
  const addr = EMAIL.test(String(to ?? '').trim()) ? String(to).trim() : '';
  return `mailto:${addr}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
