import crypto from 'node:crypto';
import { UserError } from '../../core/claude.js';
import { checkPosts, findUrls } from './checks.js';
import { knownText } from './agent.js';

const hash = (posts) => crypto.createHash('sha256').update(JSON.stringify(posts)).digest('hex');
const LATE_MS = 60 * 60 * 1000;

/**
 * draft -> approved -> (scheduled) -> posting -> posted
 * An approval covers the exact text. Any edit sends the draft back.
 * "check" means X may or may not have the post, and only the owner can say.
 */
export class Queue {
  constructor(store, { publish, connected, now = Date.now }) { Object.assign(this, { store, publisher: publish, connected, now }); }

  get(id, d = this.store.data) {
    const draft = d.drafts.find((x) => x.id === id);
    if (!draft) throw new UserError('That draft no longer exists.', 404);
    return draft;
  }
  change(id, from, fn) {
    return this.store.update((d) => {
      const draft = this.get(id, d);
      if (!from.includes(draft.status)) throw new UserError(`This post is ${draft.status}, so that is not possible now.`, 409);
      fn(draft, d);
      return draft;
    });
  }
  recheck(draft, d) {
    const recent = d.drafts.filter((o) => o.id !== draft.id && o.status !== 'rejected').map((o) => o.posts.join('\n'));
    draft.checks = checkPosts(draft.posts, { known: knownText(d.brand, draft.topic, draft.sourceText && { text: draft.sourceText }), recent, premium: d.settings.premium });
  }

  add(drafts, { topic = '', sourceText = '' } = {}) {
    return this.store.update((d) => {
      const made = drafts.map(({ format, pillar, posts, why, facts_used, checks, review, score }) => ({
        id: crypto.randomUUID(), status: 'draft', createdAt: this.now(), format, pillar, posts, original: posts, why, facts: facts_used, checks, review, score, topic, sourceText, xIds: [],
      }));
      d.drafts.unshift(...made);
      return made;
    });
  }
  edit(id, posts) {
    if (!Array.isArray(posts) || !posts.every((p) => typeof p === 'string')) throw new UserError('Bad post text.');
    return this.change(id, ['draft', 'approved'], (x, d) => {
      if (x.xIds.length) throw new UserError('Part of this thread is already on X, so the text is locked.', 409);
      x.posts = posts.map((p) => p.trim()).filter(Boolean);
      x.status = 'draft'; x.approved = null; x.error = null;
      x.score = null; x.review = null; // they judged the old text
      x.before = null;
      this.recheck(x, d);
    });
  }
  /** Puts back the text from before the last rewrite. */
  undo(id) {
    return this.change(id, ['draft'], (x, d) => {
      if (!x.before) throw new UserError('There is no earlier text to go back to.');
      Object.assign(x, x.before, { before: null });
      this.recheck(x, d);
    });
  }
  approve(id) {
    return this.change(id, ['draft'], (x, d) => {
      this.recheck(x, d);
      const stop = x.checks.find((c) => c.level === 'block');
      if (stop) throw new UserError(`Fix this first: ${stop.message}`);
      x.status = 'approved'; x.approved = hash(x.posts); x.approvedAt = this.now(); x.error = null; x.before = null;
    });
  }
  reject(id) { return this.change(id, ['draft', 'approved'], (x) => { x.status = 'rejected'; x.approved = null; }); }
  restore(id) { return this.change(id, ['rejected'], (x) => { x.status = 'draft'; }); }
  schedule(id, when) {
    const at = new Date(when).getTime();
    if (!this.connected()) throw new UserError('Sign in with X first. Without it the app cannot post on its own.');
    if (!(at > this.now())) throw new UserError('Pick a time in the future.');
    return this.change(id, ['approved', 'scheduled'], (x) => { x.status = 'scheduled'; x.scheduledFor = at; x.error = null; });
  }
  unschedule(id) { return this.change(id, ['scheduled'], (x) => { x.status = 'approved'; x.scheduledFor = null; }); }
  /** The owner posted it by hand, or confirms what happened to an unclear one. */
  markPosted(id) { return this.change(id, ['approved', 'check'], (x) => { x.status = 'posted'; x.postedAt = this.now(); x.error = null; }); }
  markNotPosted(id) { return this.change(id, ['check'], (x) => { x.status = 'approved'; x.error = null; }); }

  async post(id) {
    if (!this.connected()) throw new UserError('Sign in with X first.');
    // Claimed on disk before anything is sent, so a second click or a crash cannot post twice.
    const draft = this.change(id, ['approved', 'scheduled'], (x) => {
      if (x.approved !== hash(x.posts)) throw new UserError('The text changed after approval. Approve it again.', 409);
      x.status = 'posting'; x.error = null;
    });
    const set = (fn) => this.change(id, ['posting'], fn);
    try {
      await this.publisher(draft.posts, { done: draft.xIds, onPosted: (ids) => set((x) => { x.xIds = ids; }) });
      return set((x) => { x.status = 'posted'; x.postedAt = this.now(); x.scheduledFor = null; });
    } catch (err) {
      set((x) => {
        x.scheduledFor = null;
        x.status = err.uncertain ? 'check' : 'approved';
        x.error = err.uncertain ? `${err.message} Look at your X profile before trying again.` : err.message;
      });
      throw err;
    }
  }
  /** After a restart: anything caught mid-send is unclear, never resent. */
  recover() {
    this.store.update((d) => d.drafts.filter((x) => x.status === 'posting').forEach((x) => {
      x.status = 'check'; x.error = 'The app stopped while posting this. Look at your X profile before trying again.';
    }));
  }
  async tick() {
    for (const { id, scheduledFor } of this.store.data.drafts.filter((x) => x.status === 'scheduled' && x.scheduledFor <= this.now())) {
      if (this.now() - scheduledFor > LATE_MS)
        this.change(id, ['scheduled'], (x) => { x.status = 'approved'; x.scheduledFor = null; x.error = 'Missed its time because the app was not running. Pick a new time.'; });
      else await this.post(id).catch(() => {}); // the reason is saved on the post
    }
  }
}

export const postCost = (posts) => posts.reduce((s, p) => s + (findUrls(p).length ? 0.2 : 0.015), 0);
