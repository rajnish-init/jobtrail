// Application state, persistence and the actions that change it.
// No DOM access: the UI subscribes to changes and re-renders.
import { todayISO, addDays } from './dates.js';
import { migrate, SCHEMA_VERSION } from './migrate.js';
import { DEFAULT_RULES } from './followup.js';

export const DEFAULT_SETTINGS = { rules: DEFAULT_RULES, weeklyGoal: 0, yourName: '' };

export const KEY = 'jobtrail.apps';
const RESPONDED = ['screening', 'interviewing', 'offer', 'rejected'];

export const uid = () =>
  globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);

/**
 * storage: a Storage-like object ({ getItem, setItem }), may be missing or throw
 * clock: () => Date, injectable for tests
 */
export function createStore({ storage, clock = () => new Date(), key = KEY } = {}) {
  let apps = [];
  let extra = {}; // other envelope fields (e.g. settings), preserved on save
  const listeners = new Set();
  const today = () => todayISO(clock());

  function load() {
    try {
      const raw = storage?.getItem(key);
      const { apps: list, version, ...rest } = migrate(raw ? JSON.parse(raw) : [], today());
      apps = list;
      extra = rest;
      void version;
    } catch {
      apps = [];
    }
    return apps;
  }

  function persist() {
    try {
      storage?.setItem(key, JSON.stringify({ ...extra, version: SCHEMA_VERSION, apps }));
      return true;
    } catch (err) {
      emit({ type: 'error', error: err });
      return false;
    }
  }

  function emit(change) {
    for (const fn of listeners) fn(change);
  }

  let batching = 0;
  function commit(change) {
    if (batching) return;
    persist();
    emit(change);
  }

  const find = (id) => apps.find((a) => a.id === id);

  function log(app, entry) {
    app.history = [...(app.history || []), { on: today(), ...entry }];
  }

  function applyStatus(app, status) {
    if (status === app.status) return;
    log(app, { type: 'status', from: app.status, to: status });
    if (!app.respondedOn && RESPONDED.includes(status)) app.respondedOn = today();
    if (status === 'applied' && !app.appliedOn) app.appliedOn = today();
    app.status = status;
  }

  return {
    load,
    key,
    /** Approximate bytes used by the saved data (browsers store UTF-16: 2 bytes per code unit). */
    usageBytes() {
      try {
        return (storage?.getItem(key) || '').length * 2;
      } catch {
        return 0;
      }
    },
    /** Run several changes, then save and re-render once. */
    batch(fn) {
      batching++;
      try {
        return fn();
      } finally {
        batching--;
        if (!batching) commit({ type: 'batch' });
      }
    },
    /** Another tab changed storage: pick up its data instead of later overwriting it. */
    reload() {
      load();
      emit({ type: 'external' });
    },
    get apps() {
      return apps;
    },
    find,
    today,
    get settings() {
      const s = extra.settings || {};
      return { ...DEFAULT_SETTINGS, ...s, rules: { ...DEFAULT_RULES, ...(s.rules || {}) } };
    },
    updateSettings(patch) {
      const cur = extra.settings || {};
      extra = { ...extra, settings: { ...cur, ...patch, rules: { ...(cur.rules || {}), ...(patch.rules || {}) } } };
      commit({ type: 'settings' });
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    add(data) {
      const app = { id: uid(), followUps: [], savedOn: today(), status: 'applied', ...data };
      if (app.status === 'applied' && !app.appliedOn) app.appliedOn = today();
      log(app, { type: 'created', to: app.status });
      apps.push(app);
      commit({ type: 'add', id: app.id });
      return app;
    },
    update(id, patch) {
      const app = find(id);
      if (!app) return null;
      const { status, ...rest } = patch;
      // Rescheduling or booking the next round: keep the previous interview in the history.
      if ('nextInterview' in rest && app.nextInterview && rest.nextInterview !== app.nextInterview) {
        log(app, { type: 'interview', on: app.nextInterview.slice(0, 10), text: app.interviewNote || '' });
      }
      Object.assign(app, rest);
      if (status) applyStatus(app, status);
      commit({ type: 'update', id });
      return app;
    },
    setStatus(id, status) {
      const app = find(id);
      if (!app) return null;
      applyStatus(app, status);
      commit({ type: 'status', id, status });
      return app;
    },
    followUp(id) {
      const app = find(id);
      if (!app) return null;
      app.followUps = [...(app.followUps || []), today()];
      log(app, { type: 'follow-up' });
      commit({ type: 'follow-up', id });
      return app;
    },
    /** Hide from the today list until `days` from now. snooze(id, 0) clears it. */
    snooze(id, days) {
      const app = find(id);
      if (!app) return null;
      if (days > 0) app.snoozedUntil = addDays(today(), days);
      else delete app.snoozedUntil;
      commit({ type: 'snooze', id });
      return app;
    },
    note(id, text) {
      const app = find(id);
      const t = String(text ?? '').trim();
      if (!app || !t) return null;
      log(app, { type: 'note', text: t });
      commit({ type: 'note', id });
      return app;
    },
    /** Remove one of your own notes (other history entries are facts, so they stay). */
    removeNote(id, index) {
      const app = find(id);
      if (!app || app.history?.[index]?.type !== 'note') return null;
      const [gone] = app.history.splice(index, 1);
      commit({ type: 'note', id });
      return gone;
    },
    remove(id) {
      const i = apps.findIndex((a) => a.id === id);
      if (i < 0) return null;
      const [removed] = apps.splice(i, 1);
      commit({ type: 'remove', id, removed, index: i });
      return removed;
    },
    /** Deep copy of one application, for undo. */
    snapshot(id) {
      const app = find(id);
      return app ? JSON.parse(JSON.stringify(app)) : null;
    },
    /** Put a snapshot back exactly as it was (undo). */
    revert(snap) {
      const i = apps.findIndex((a) => a.id === snap.id);
      if (i < 0) return null;
      apps[i] = snap;
      commit({ type: 'update', id: snap.id });
      return snap;
    },
    restore(app, index = apps.length) {
      apps.splice(Math.min(index, apps.length), 0, app);
      commit({ type: 'add', id: app.id });
    },
    addMany(list) {
      apps.push(...list);
      commit({ type: 'import', count: list.length });
    },
    /** Everything (applications and settings), for undo after clearAll. */
    dump() {
      return JSON.parse(JSON.stringify({ extra, apps }));
    },
    clearAll() {
      apps = [];
      extra = {};
      commit({ type: 'replace' });
    },
    undump(d) {
      apps = d.apps;
      extra = d.extra;
      commit({ type: 'replace' });
    },
    replaceAll(list) {
      apps = [...list];
      commit({ type: 'replace' });
    },
  };
}
