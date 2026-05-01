// Non-blocking notifications, announced to screen readers through a live region.
// toast('Saved') or toast('Deleted Acme', { action: { label: 'Undo', run() {...} } })

let region;

function ensureRegion(doc) {
  if (region && region.ownerDocument === doc && doc.contains(region)) return region;
  region = doc.getElementById('toasts');
  if (!region) {
    region = doc.createElement('div');
    region.id = 'toasts';
    doc.body.append(region);
  }
  region.setAttribute('role', 'status');
  region.setAttribute('aria-live', 'polite');
  return region;
}

export function toast(message, { action, timeout = action ? 8000 : 4000, tone = 'info', doc = document } = {}) {
  const host = ensureRegion(doc);
  const el = doc.createElement('div');
  el.className = `toast ${tone}`;
  const text = doc.createElement('span');
  text.textContent = message;
  el.append(text);
  let timer;
  const dismiss = () => {
    clearTimeout(timer);
    el.remove();
  };
  if (action) {
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.textContent = action.label;
    btn.addEventListener('click', () => {
      dismiss();
      action.run();
    });
    el.append(btn);
  }
  const close = doc.createElement('button');
  close.type = 'button';
  close.className = 'toast-close';
  close.setAttribute('aria-label', 'Dismiss');
  close.textContent = '×';
  close.addEventListener('click', dismiss);
  el.append(close);
  host.append(el);
  // Keep at most 3 on screen
  while (host.children.length > 3) host.firstElementChild.remove();
  if (timeout) timer = setTimeout(dismiss, timeout);
  return { el, dismiss };
}
