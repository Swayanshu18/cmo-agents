const typed = {}; // unsent form text, kept across redraws
const openBits = new Set(); // which fold-outs are open
const open = {}; // the post being read in each section
let reading = false; // phones show the list or the post, not both
let state, tab = location.hash.slice(1) || 'home', editing = null, scheduling = null, rewriting = null, toastTimer;
const $ = (s) => document.querySelector(s);

/** Builds real nodes, so text from websites or Claude is never treated as HTML. */
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && !['list', 'form'].includes(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter((x) => x != null && x !== false));
  return el;
}
const ICONS = {
  home: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z', drafts: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', approved: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4',
  posted: 'M21 3L10 14M21 3l-7 18-4-7-7-4z', skipped: 'M6 6l12 12M18 6L6 18', brand: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11M9 8h6',
  settings: 'M4 7h10M18 7h2M4 17h2M10 17h10M14 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M6 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  x: 'M18.2 2.5h3.4l-7.4 8.5 8.7 11.5h-6.8l-5.3-7-6.1 7H1.2l7.9-9.1L.8 2.5h7l4.8 6.4zm-1.2 18h1.9L6.9 4.4h-2z',
};
function icon(name) {
  const ns = 'http://www.w3.org/2000/svg', el = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
  el.setAttribute('viewBox', '0 0 24 24'); el.setAttribute('aria-hidden', 'true'); if (name === 'x') el.classList.add('solid');
  p.setAttribute('d', ICONS[name]); el.append(p); return el;
}
const keep = (id, start = '') => ({ id, value: typed[id] ?? start, oninput: (e) => { typed[id] = e.target.value; } });
function toast(text) { const t = $('#toast'); t.textContent = text; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 6000); }

async function send(path, body = {}) {
  setTimeout(poll, 300);
  let data;
  try {
    const res = await fetch(`/api/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    data = await res.json();
    if (data.state) state = data.state;
    if (!res.ok) throw new Error(data.error);
    return data.result ?? true;
  } catch (e) { toast(data?.error || (e instanceof TypeError ? 'The app is not running. Start it again with npm start.' : e.message)); return false; }
  finally { render(); }
}
async function poll() {
  try {
    const next = await (await fetch('/api/state')).json();
    const { now, ...a } = next, { now: _, ...b } = state ?? {};
    const changed = JSON.stringify(a) !== JSON.stringify(b);
    state = next;
    // Never redraw under someone who is typing.
    if (changed && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) render(); else if (changed) chrome();
  } catch { /* shown on the next action */ }
}

const groups = { drafts: ['draft'], approved: ['approved', 'scheduled', 'posting', 'check'], posted: ['posted'], skipped: ['rejected'] };
const inTab = (t) => state.drafts.filter((d) => groups[t].includes(d.status));
const busy = () => !!state.job?.running;
const btn = (text, onclick, props = {}) => h('button', { type: 'button', 'data-k': typeof text === 'string' ? text : null, onclick, ...props }, text);
const fold = (key, title, ...kids) => h('details', { open: openBits.has(key), ontoggle: (e) => openBits[e.target.open ? 'add' : 'delete'](key) }, h('summary', { 'data-k': key }, title), ...kids);
const go = (t) => { tab = t; history.replaceState(null, '', `#${t}`); editing = scheduling = rewriting = null; reading = false; render(); $('#page').scrollTo(0, 0); };

const initial = () => (state.brand?.name ?? 'X').trim()[0].toUpperCase();
/** Each topic keeps its own colour everywhere. Drafts may word the topic slightly differently. */
function hue(name) {
  const at = state.brand.pillars.findIndex((p) => p.name.toLowerCase() === String(name).toLowerCase());
  return `c${at < 0 || at > 4 ? 5 : at}`;
}
const topicTag = (name) => h('span', { class: `topic ${hue(name)}` }, name || 'Your topic');

/** The rest of the team, from the menu the owner wants to build. Not built yet, so not clickable. */
const LATER = [['LinkedIn', 'in', '#0a66c2'], ['Reddit', 'r/', '#d63a00'], ['SEO', 'S', '#0c7d6b'], ['Writer', 'W', '#7a45cf'], ['GEO', 'G', '#2350c4'], ['Ads', 'A', '#a8431a']];
const NAMES = { home: 'Home', drafts: 'Drafts', approved: 'Calendar', posted: 'Posted', skipped: 'Skipped', brand: 'Brand', settings: 'Settings' };

function chrome() {
  document.body.classList.toggle('new', !state.brand);
  document.title = state.brand ? `${state.brand.name} · X agent` : 'X agent';
  if (!state.brand) return;
  const link = (k) => {
    const c = ['drafts', 'approved'].includes(k) ? inTab(k).length : 0;
    return h('button', { type: 'button', 'data-k': `tab-${k}`, 'aria-current': tab === k ? 'page' : null, onclick: () => go(k) }, icon(k), NAMES[k], c ? h('b', {}, c) : null);
  };
  const stat = (n, label) => h('span', { class: 'stat' }, h('b', {}, n.toLocaleString()), label);
  const done = inTab('posted'), week = done.filter((d) => d.postedAt > Date.now() - 7 * 864e5).length, views = done.reduce((s, d) => s + (d.metrics?.impression_count ?? 0), 0);
  $('#top').replaceChildren(h('div', { class: 'brand' }, h('div', { class: 'face', 'aria-hidden': 'true' }, initial()), h('h1', {}, state.brand.name)),
    stat(inTab('drafts').length, 'to review'), stat(state.drafts.filter((d) => d.status === 'scheduled').length, 'scheduled'), stat(week, 'posted in 7 days'), views ? stat(views, 'views') : '',
    h('button', { type: 'button', class: `live${state.connected ? ' on' : ''}`, 'data-k': 'live', onclick: toConnect }, state.connected ? (state.xUser ? `@${state.xUser}` : 'X connected') : 'Sign in with X'));
  $('#side').replaceChildren(
    h('nav', { 'aria-label': 'Main' }, ['home', 'drafts', 'approved', 'posted', ...(inTab('skipped').length && innerWidth > 660 ? ['skipped'] : []), 'brand', 'settings'].map(link)),
    h('h2', {}, 'Agents'),
    h('ul', { class: 'soon' }, h('li', {}, h('span', { class: 'logo' }, icon('x')), 'X', h('small', {}, 'On')), LATER.map(([n, mark, c]) => h('li', {}, h('span', { class: 'logo', style: `--c:${c}`, 'aria-hidden': 'true' }, mark), n, h('small', {}, 'Later')))),
    h('div', { class: 'foot-note' }, state.model, state.spend.calls ? h('div', {}, `$${state.spend.usd.toFixed(2)} of AI use${state.provider === 'gemini' ? ' at paid prices' : ''}`) : null));
}
const signIn = async (keys = {}) => { const r = await send('connect-x', keys); if (r?.open) location.assign(r.open); return !!r; };
const toConnect = () => { go('settings'); $('#x-account').scrollIntoView(); if (!state.connected) $('.connect input')?.focus(); };
/** What the agent is doing right now. */
const working = () => busy() ? h('div', { class: 'working', role: 'status' }, h('div', { class: 'dots', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), h('strong', {}, state.job.name), h('p', {}, `${state.job.step || 'Starting'}. This can take a minute or two.`)) : null;
function render() {
  if (!state) return;
  const key = document.activeElement?.dataset?.k, week = $('.week')?.scrollLeft;
  chrome();
  const view = !state.brand ? setup() : ({ home, drafts, approved, posted, brand, settings, skipped }[tab] ?? home)();
  $('#main').replaceChildren(...[view].flat(Infinity).filter(Boolean));
  // A redraw must not move the reader or drop keyboard focus.
  if (week) $('.week')?.scrollTo(week, 0);
  if (key) document.querySelector(`[data-k="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
}

function setup(again = false) {
  const site = h('input', { ...keep('site', state.site), placeholder: 'yourcompany.com', autocomplete: 'off', spellcheck: false });
  const posts = h('textarea', { ...keep('past', state.pastPosts), rows: 5 });
  const about = h('textarea', { ...keep('about'), rows: 3 });
  return h('form', { class: again ? '' : 'setup', onsubmit: async (e) => { e.preventDefault(); if (await send('research', { site: site.value, pastPosts: posts.value, description: about.value })) go('home'); } },
    again ? null : h('h2', {}, 'Your X account, written for you.'),
    h('p', { class: again ? 'quiet' : '' }, again ? 'This replaces the brand file, including facts you added. Drafts stay.' : 'Start with your website. You approve every post before it goes out.'),
    h('div', { class: 'box' }, h('label', { htmlFor: 'site', hidden: true }, 'Website'), site, h('button', { class: 'go', disabled: busy() }, busy() ? 'Reading' : 'Read my website')),
    again ? null : working(),
    fold('extras', 'No website, or want drafts that sound like you?',
      h('label', { htmlFor: 'about' }, 'Describe the business', h('small', {}, 'What you sell, who it is for, and why people pick you.')), about,
      h('label', { htmlFor: 'past' }, 'Your past posts', h('small', {}, 'Paste 5 to 20 of your own posts. Drafts copy the way you write.')), posts),
    again || busy() ? null : h('ul', { class: 'tiles' }, [['First', 'It reads your website and keeps only facts it can quote.'], ['Then', 'It writes 9 posts, judges them, and keeps the best 3.'], ['You', 'You edit, approve and post. It learns from your edits.']].map(([n, t], i) => h('li', { class: `tile c${i}` }, h('b', {}, n), h('p', {}, t)))));
}

/** One unused idea per topic. */
const ideas = () => state.brand.pillars.map((p) => ({ name: p.name, idea: (p.ideas ?? []).find((i) => !state.drafts.some((d) => d.topic === i)) })).filter((x) => x.idea);

async function write(kind, raw, want) {
  const url = raw.match(/https?:\/\/\S+/)?.[0] ?? '';
  const r = await send('generate', { kind, url, topic: raw.replace(url, '').trim(), want });
  if (r) { typed.topic = ''; open.drafts = null; go('drafts'); toast(`Wrote ${r.written}, kept the best ${r.added}.`); }
}
function composer(big) {
  const topic = h('textarea', { ...keep('topic'), rows: 1, 'aria-label': 'What to write about', placeholder: big ? 'Type a topic or paste a link. Leave it empty and the agent picks.' : 'Topic or link, or leave it empty' });
  const n = state.settings.want;
  return h('div', { class: 'box' }, topic, h('div', { class: 'row' }, big ? h('span', { class: 'quiet' }, `Writes ${n * 3}, keeps the best ${n}`) : null,
    btn('Write a thread', () => write('thread', topic.value, 1), { disabled: busy() }), btn(n === 1 ? 'Write 1 post' : `Write ${n} posts`, () => write('post', topic.value, n), { class: 'go', disabled: busy() })));
}
const ideaTiles = () => h('ul', { class: 'tiles' }, ideas().map(({ name, idea }) => h('li', { class: `tile ${hue(name)}` }, h('b', {}, name), h('p', {}, idea),
  h('div', { class: 'row' }, btn('Write this', () => write('post', idea, 1), { disabled: busy(), 'data-k': `idea-${name}`, 'aria-label': `Write this: ${idea}` }),
    btn('Change it', () => { typed.topic = idea; if (tab === 'home') render(); else go('home'); $('.box textarea').focus(); $('#page').scrollTo(0, 0); }, { 'data-k': `change-${name}`, 'aria-label': `Change this idea: ${idea}` })))));

function home() {
  const waiting = inTab('drafts'), ready = inTab('approved');
  const peek = (t) => (d) => h('button', { type: 'button', class: 'peek', 'data-k': d.id, onclick: () => { go(t); open[t] = { id: d.id, at: 0 }; reading = true; render(); } }, h('span', { class: 'meta' }, topicTag(d.pillar), h('span', {}, rightNote(d))), h('span', { class: 'text' }, d.posts[0]));
  const part = (title, more, body) => [h('div', { class: 'headline' }, h('h3', {}, title), more), body];
  return h('div', { class: 'home' }, h('h2', {}, `What should ${state.brand.name} post today?`),
    h('p', {}, `Written from ${state.brand.facts.length} facts on your `, btn('Brand page', () => go('brand'), { class: 'link' }), '. Nothing goes out until you approve it.'),
    composer(true), working(),
    waiting.length ? part('Waiting for you', waiting.length > 3 ? btn(`See all ${waiting.length}`, () => go('drafts'), { class: 'plain' }) : null, h('div', { class: 'cards' }, waiting.slice(0, 3).map(peek('drafts')))) : null,
    ready.length ? part('Approved', btn('Open calendar', () => go('approved'), { class: 'plain' }), h('div', { class: 'cards' }, ready.slice(0, 3).map(peek('approved')))) : null,
    ideas().length ? part('Ideas for you', null, ideaTiles()) : null,
    state.connected ? null : part('Post from here', null, h('div', { class: 'join' }, h('span', { class: 'logo' }, icon('x')), h('div', {}, h('strong', {}, 'Sign in once to post and schedule'), h('p', { class: 'quiet' }, 'Until then, each approved post opens in X ready to send.')), btn('Sign in with X', toConnect, { class: 'go' }))));
}

/** The list on the left, the open post on the right. */
function split(section, list) {
  let at = list.findIndex((d) => d.id === open[section]?.id);
  if (at < 0) { if (open[section]) reading = false; at = Math.min(open[section]?.at ?? 0, list.length - 1); } // the next one takes its place
  const d = list[at]; open[section] = { id: d.id, at };
  const show = (x, i) => () => { open[section] = { id: x.id, at: i }; editing = scheduling = rewriting = null; reading = true; render(); if ($('.open').getBoundingClientRect().top < 52) $('.open').scrollIntoView(); };
  return h('div', { class: `split${reading ? ' reading' : ''}` },
    h('ul', { class: 'list', 'aria-label': 'Posts' }, list.map((x, i) => h('li', {}, h('button', { type: 'button', class: 'item', 'data-k': x.id, 'aria-current': x.id === d.id ? 'true' : null, onclick: show(x, i) },
      h('span', { class: 'meta' }, topicTag(x.pillar), h('span', {}, rightNote(x))), h('span', { class: 'text' }, x.posts[0]))))),
    h('section', { class: 'open', 'aria-label': 'Open post' }, btn('Back to the list', () => { reading = false; render(); }, { class: 'back plain' }), card(d)));
}
const blank = (title, text, ...more) => h('div', { class: 'empty' }, h('h2', {}, title), h('p', { class: 'quiet' }, text), ...more);

const drafts = () => { const list = inTab('drafts'); return [h('section', { class: 'bar', 'aria-label': 'Write' }, composer(), working()), list.length ? split('drafts', list) : busy() ? null : h('div', { class: 'home', style: 'padding-top:28px' }, h('h2', { style: 'font-size:24px' }, 'No drafts waiting'), h('p', {}, 'Start from one of these, or press Write and let the agent choose.'), ideaTiles())]; };
const posted = () => { const list = inTab('posted'); return list.length ? split('posted', list) : blank('Nothing posted yet', 'Posts move here once they are on X, with their views and likes.'); };
const skipped = () => { const list = inTab('skipped'); return list.length ? split('skipped', list) : blank('Nothing skipped', 'The agent stays away from ideas like the ones you skip.'); };
function approved() {
  const list = inTab('approved');
  const help = state.connected ? null : h('p', { class: 'quiet' }, btn('Sign in with X', toConnect, { class: 'link' }), ' to post and schedule from here. Until then, “Open in X” opens each post ready to send.');
  if (!list.length) return [state.connected ? week(null) : null, blank('Nothing approved yet', 'Approve a draft and it shows up here, ready to post.', help, btn('Go to drafts', () => go('drafts')))];
  const body = split('approved', list); // also settles which post is open
  return [state.connected ? week(list.find((d) => d.id === open.approved.id)) : h('div', { class: 'plan' }, h('h2', {}, 'Ready to post'), help), body];
}

const clock = (t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
/** Seven days of posting times. With an approved post open, a free time schedules it. */
function week(d) {
  const visible = reading || $('#page').clientWidth > 760; // never schedule a post that is not on screen
  const ready = d && visible && ['approved', 'scheduled'].includes(d.status) ? d : null;
  const planned = state.drafts.filter((x) => x.status === 'scheduled');
  const days = Array.from({ length: 7 }, (_, n) => {
    const date = new Date(); date.setHours(0, 0, 0, 0); date.setDate(date.getDate() + n);
    const end = new Date(date); end.setDate(end.getDate() + 1);
    const mine = planned.filter((x) => x.scheduledFor >= +date && x.scheduledFor < +end).map((x) => ({ at: x.scheduledFor, x }));
    const free = state.settings.postTimes.map((t) => new Date(date).setHours(...t.split(':').map(Number), 0, 0)).filter((at) => at > Date.now() + 60000 && !mine.some((m) => m.at === at)).map((at) => ({ at }));
    const name = n === 0 ? 'Today' : date.toLocaleDateString([], { weekday: 'short' });
    return h('div', { class: 'day' }, h('span', {}, name, ' ', h('small', {}, date.getDate())), [...mine, ...free].sort((a, b) => a.at - b.at).map(({ at, x }) => x
      ? h('button', { type: 'button', class: `slot full ${hue(x.pillar)}`, 'data-k': `slot-${at}`, onclick: () => { open.approved = { id: x.id, at: 0 }; reading = true; render(); } }, h('b', {}, clock(at)), h('span', {}, x.posts[0]))
      : h('button', { type: 'button', class: 'slot free', 'data-k': `slot-${at}`, disabled: !ready, 'aria-label': `Schedule the open post for ${when(at)}`, onclick: () => { scheduling = null; send(`drafts/${ready.id}/schedule`, { when: at }); } }, h('b', {}, clock(at)), 'Free')));
  });
  return h('section', { class: 'plan', 'aria-label': 'Next 7 days' }, h('h2', {}, 'Next 7 days'),
    h('p', { class: 'quiet' }, ready ? 'Click a free time to schedule the open post. It only goes out while this app is running.' : 'Open an approved post, then click a free time to schedule it. Scheduled posts only go out while this app is running.'), h('div', { class: 'week' }, days));
}

const when = (t) => new Date(t).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const local = (d) => new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
function nextSlot() {
  const taken = new Set(state.drafts.filter((d) => d.status === 'scheduled').map((d) => d.scheduledFor));
  for (let day = 0; day < 60; day++) for (const t of state.settings.postTimes) {
    const d = new Date(); d.setDate(d.getDate() + day); d.setHours(...t.split(':').map(Number), 0, 0);
    if (d > Date.now() + 60000 && !taken.has(d.getTime())) return d;
  }
  return new Date(Date.now() + 3600000);
}

const STATUS = { scheduled: (d) => when(d.scheduledFor), posting: () => 'Posting now', check: () => 'Needs a look', posted: (d) => new Date(d.postedAt).toLocaleDateString([], { day: 'numeric', month: 'short' }), approved: () => 'Ready' };
const rightNote = (d) => STATUS[d.status]?.(d) ?? [d.posts.length > 1 && `Thread of ${d.posts.length}`, d.score != null ? `Score ${d.score}${d.score < 15 ? ", weak" : ""}` : d.status === 'draft' && 'Changed'].filter(Boolean).join(', ');
const REACT = { stop: 'Stop scrolling', share: 'Share it', reply: 'Reply', follow: 'Follow you', like: 'Like it' };

function card(d) {
  const act = (name, body) => () => send(`drafts/${d.id}/${name}`, body);
  const head = h('div', { class: 'meta' }, topicTag(d.pillar), h('span', {}, d.format.replace('_', ' ').replace(/^./, (c) => c.toUpperCase())));
  if (editing === d.id) {
    const box = h('textarea', { rows: Math.min(22, d.posts.join('\n').split('\n').length + 5), value: d.posts.join('\n\n---\n\n'), 'aria-label': 'Post text' });
    return [head, h('div', { class: 'sheet' }, h('div', { class: 'edit' }, box, d.posts.length > 1 ? h('p', { class: 'quiet' }, 'Keep a line with --- between posts.') : null),
      h('div', { class: 'foot' }, h('div', { class: 'row' }, btn('Save', async () => { const id = editing; editing = null; if (!await send(`drafts/${d.id}/edit`, { posts: box.value.split(/\n\s*---\s*\n/) })) { editing = id; } }, { class: 'go' }), btn('Cancel', () => { editing = null; render(); }), h('span', { class: 'quiet' }, 'The agent learns your style from edits you approve.'))))];
  }
  const m = d.metrics, r = d.review, live = ['draft', 'approved', 'scheduled'].includes(d.status);
  return [head,
    d.error ? h('p', { class: 'note block' }, d.error) : null,
    h('div', { class: 'sheet' },
      d.status === 'draft' && d.before ? h('div', { class: 'was' }, h('b', {}, 'Before the rewrite'), d.before.posts.map((p) => h('p', {}, p)), btn('Use the old text', act('undo'))) : null,
      d.posts.map((p, i) => h('div', { class: 'tweet' }, h('div', { class: 'face', 'aria-hidden': 'true' }, initial()), h('div', {}, h('strong', {}, state.brand.name), h('p', {}, p), h('div', { class: 'count' }, state.settings.premium ? `${d.lengths[i]} characters` : `${d.lengths[i]} of 280 characters`)))),
      h('div', { class: 'foot' }, actions(d, act))),
    live ? d.checks.filter((c) => c.code !== 'link' || (state.connected && !state.xBrowser)).map((c) => h('p', { class: `note ${c.level}` }, c.post ? `Post ${c.post}: ${c.message}` : c.message)) : null,
    m ? h('div', { class: 'nums' }, [['views', m.impression_count], ['likes', m.like_count], ['replies', m.reply_count], ['reposts', m.retweet_count], ['bookmarks', m.bookmark_count ?? 0]].map(([n, v]) => h('div', {}, h('b', {}, v.toLocaleString()), n))) : null,
    d.status === 'posted' && state.connected && !state.xBrowser && d.xIds.length ? h('p', { style: 'margin-top:16px' }, btn('Update numbers', () => send('metrics'))) : null,
    live && d.why ? [h('h3', {}, 'Why this one'), h('p', {}, d.why)] : null,
    live && r ? [h('h3', {}, `How readers may react${d.score != null ? `, score ${d.score}` : ''}`), h('p', { class: 'quiet' }, 'An AI reader’s guess, out of 10. Use it to compare drafts. It does not predict views.'),
      h('dl', { class: `react ${hue(d.pillar)}` }, Object.entries(REACT).map(([k, n]) => [h('dt', {}, n), h('dd', {}, h('i', { style: `--n:${Number(r[k]) || 0}` }), h('b', {}, Math.round(r[k])))])),
      r.fix ? h('p', { style: 'margin-top:14px' }, h('strong', {}, 'To make it stronger: '), r.fix) : null] : null,
    live && d.facts?.length ? [h('h3', {}, 'Facts it uses'), h('ul', {}, d.facts.map((f) => h('li', {}, f)))] : null,
    d.learned?.length ? [h('h3', {}, 'Learned from your edit'), h('ul', {}, d.learned.map((l) => h('li', {}, l)))] : null];
}

function actions(d, act) {
  const row = (...x) => h('div', { class: 'row' }, ...x);
  const edit = btn('Edit', () => { editing = d.id; render(); $('main textarea[aria-label="Post text"]')?.focus(); });
  const price = `$${d.cost.toFixed(3).replace(/0$/, '')}`;
  if (rewriting === d.id) {
    const ask = h('input', { class: 'grow', placeholder: 'Or say what should change', 'aria-label': 'What should change' });
    const doit = (instruction) => { rewriting = null; send(`drafts/${d.id}/rewrite`, { instruction }); };
    return h('form', { onsubmit: (e) => { e.preventDefault(); doit(ask.value); } }, row(btn('Punchier', () => doit('Make it punchier and shorter.')), btn('More casual', () => doit('Make it more casual, like talking to a friend in the same job.')), btn('More professional', () => doit('Make it more professional and precise.')), btn('New first line', () => doit('Write a stronger first line. Keep the rest as it is.'))), row(ask, h('button', { class: 'go' }, 'Rewrite'), btn('Cancel', () => { rewriting = null; render(); })));
  }
  if (scheduling === d.id) {
    const at = h('input', { type: 'datetime-local', value: local(nextSlot()), 'aria-label': 'Time' });
    return row(at, btn('Schedule', () => { scheduling = null; act('schedule', { when: new Date(at.value).getTime() })(); }, { class: 'go' }), btn('Cancel', () => { scheduling = null; render(); }));
  }
  const schedule = btn(d.status === 'scheduled' ? 'Change time' : 'Pick another time', () => { scheduling = d.id; render(); });
  const now = btn('Post now', () => { if (confirm(state.xBrowser ? `Post this to X now${state.xUser ? ` as @${state.xUser}` : ''}? The agent’s browser opens and posts it.` : `Post this to X now? X charges about ${price}.`)) act('post')(); }, { class: d.status === 'approved' ? 'go' : '' });
  const copy = btn(d.posts.length > 1 ? 'Copy thread' : 'Copy', async () => { await navigator.clipboard.writeText(d.posts.join('\n\n')); toast('Copied.'); });
  switch (d.status) {
    case 'draft': return row(btn('Approve', act('approve'), { class: 'go', disabled: d.checks.some((c) => c.level === 'block') }), edit, btn('Rewrite', () => { rewriting = d.id; render(); }, { disabled: busy() }), btn('Skip', act('reject'), { class: 'plain' }));
    case 'approved': return state.connected ? row(now, schedule, d.xIds.length ? null : edit) : row(h('a', { class: 'button go', href: d.intent, target: '_blank', rel: 'noopener' }, d.posts.length > 1 ? 'Open first post in X' : 'Open in X'), copy, btn('I posted it', act('posted')), edit);
    case 'scheduled': return row(now, schedule, btn('Cancel schedule', act('unschedule')));
    case 'check': return row(h('a', { class: 'button', href: 'https://x.com/home', target: '_blank', rel: 'noopener' }, 'Open X'), btn('It is there', act('posted')), btn('It is not there', act('not-posted')));
    case 'posted': return row(d.xIds.length ? h('a', { class: 'button', href: `https://x.com/i/status/${d.xIds[0]}`, target: '_blank', rel: 'noopener' }, 'See it on X') : null, copy);
    case 'rejected': return row(btn('Bring back', act('restore')));
  }
}

function brand() {
  const b = state.brand;
  const area = (k, label) => [h('label', { htmlFor: k }, label), h('textarea', { id: k, rows: Math.min(8, Math.ceil(b[k].length / 75) + 1), value: b[k], onchange: (e) => send('brand', { [k]: e.target.value }) })];
  const fact = h('input', { class: 'grow', placeholder: 'Add a fact you can back up', 'aria-label': 'New fact' });
  return h('div', { class: 'doc' }, h('h2', {}, b.name), h('p', { class: 'quiet' }, 'Every post is written from this page. Correct anything that is wrong. Changes save on their own.'),
    h('h3', {}, 'Topics'), h('p', { class: 'quiet' }, 'What the account talks about, and how often.'),
    h('ul', { class: 'tiles' }, b.pillars.map((p) => h('li', { class: `tile ${hue(p.name)}` }, h('strong', {}, `${p.share}%`), h('b', {}, p.name), h('p', {}, p.why)))),
    h('h3', {}, 'The business'), area('one_liner', 'What it is'), area('audience', 'Who it is for'), area('difference', 'Why people pick it'),
    b.unknowns.length ? [h('h3', {}, 'Worth telling the agent'), h('p', { class: 'quiet' }, 'The website does not answer these. Add the answers as facts.'), h('ul', {}, b.unknowns.map((u) => h('li', {}, u)))] : null,
    h('h3', {}, `Facts (${b.facts.length})`),
    h('p', { class: 'quiet' }, `Posts may only make claims from this list.${b.droppedFacts ? ` ${b.droppedFacts} left out because the wording was not on the website.` : ''}`),
    h('form', { class: 'row', onsubmit: (e) => { e.preventDefault(); send('brand', { addFact: fact.value }); } }, fact, h('button', {}, 'Add fact')),
    h('ul', { class: 'facts' }, b.facts.map((f, i) => h('li', {}, h('div', {}, f.claim, h('br'), f.url.startsWith('http') ? h('a', { href: f.url, target: '_blank', rel: 'noopener noreferrer' }, f.url.replace(/^https?:\/\/(www\.)?/, '')) : h('span', { class: 'quiet' }, 'Added by you')), btn('Remove', () => send('brand', { removeFact: i }), { class: 'plain', 'data-k': `fact-${i}`, 'aria-label': `Remove fact: ${f.claim}` })))),
    h('h3', {}, 'Voice'), h('p', {}, b.voice.summary), h('p', { class: 'quiet' }, `Do: ${b.voice.do.join('; ')}`), h('p', { class: 'quiet' }, `Avoid: ${b.voice.avoid.join('; ')}`),
    h('h3', {}, 'Start over'), fold('again', 'Read the business again', setup(true)));
}

function connectX() {
  const error = state.xError ? h('p', { class: 'note block', role: 'alert' }, state.xError) : null;
  if (state.xOpen) return h('div', { class: 'connect', role: 'status' }, h('strong', {}, 'Sign in to X in the new window'), h('p', { class: 'quiet' }, 'It is the agent’s own browser, separate from yours. When you see your X home page, close that window. The agent takes over from there.'));
  const ok = h('input', { type: 'checkbox', id: 'x-risk', checked: openBits.has('risk'), onchange: (e) => { openBits[e.target.checked ? 'add' : 'delete']('risk'); go_.disabled = !e.target.checked; } });
  const go_ = btn('Sign in with X', () => send('x-browser', { accept: ok.checked }), { class: 'go', disabled: !ok.checked });
  return [h('div', { class: 'connect' }, error,
    h('p', {}, 'A browser window opens for the agent. Sign in to X there once and close it. After that the agent posts what you approve, with no keys and no charge per post.'),
    h('p', { class: 'note' }, 'X’s terms only allow posting by an app through its paid API. X can limit or suspend an account that is run this way.'),
    h('label', { class: 'check' }, ok, 'I understand and want to use my account this way'), h('p', { class: 'last' }, go_)),
    fold('official', 'Use X’s official paid API instead', apiForm())];
}

/** The official way: X's API, about $0.015 per post. */
function apiForm() {
  if (!state.xClient) return h('div', { class: 'connect' }, h('p', {}, h('strong', {}, 'Set up once. '), 'X wants every app to be registered. Do this one time, and from then on signing in is one click, with no keys.'), keysForm());
  return [h('div', { class: 'connect' }, btn('Sign in through the API', () => signIn(), { class: 'go' }), h('p', { class: 'quiet' }, 'X asks you to allow the app, then brings you back here. Nothing is posted.')), fold('xkeys', 'Use a different X app', keysForm())];
}

/** Only whoever runs the app needs this, and only once. */
function keysForm() {
  const field = (k, label, type) => { const el = h('input', { ...keep(k), type, autocomplete: 'off', spellcheck: false, required: true, placeholder: 'Paste it here' }); return [el, [h('label', { htmlFor: k }, label), el]]; };
  const [id, idRow] = field('X_CLIENT_ID', 'Client ID', 'text'), [secret, secretRow] = field('X_CLIENT_SECRET', 'Client Secret', 'password');
  const value = (v) => h('code', {}, v);
  return h('form', { class: 'keys', onsubmit: async (e) => {
    e.preventDefault();
    if (await signIn({ X_CLIENT_ID: id.value, X_CLIENT_SECRET: secret.value })) { delete typed.X_CLIENT_ID; delete typed.X_CLIENT_SECRET; }
  } },
    h('ol', {},
      h('li', {}, 'On ', h('a', { href: 'https://console.x.com', target: '_blank', rel: 'noopener' }, 'console.x.com'), ', open Apps, your app, then Settings. Find User authentication settings.'),
      h('li', {}, 'App permissions: Read and write. Type of App: Web App, Automated App or Bot.'),
      h('li', {}, 'Callback URI: ', value(state.xCallback)),
      h('li', {}, 'Website URL: ', state.site ? value(state.site) : 'your own website'),
      h('li', {}, 'Save Changes. Then open Keys & Tokens and copy the two values under OAuth 2.0 Keys.')),
    idRow, secretRow,
    h('p', { style: 'margin:16px 0 0' }, h('button', { class: 'go' }, 'Save and sign in')),
    h('p', { class: 'quiet' }, 'The keys stay on this computer.'));
}

function settings() {
  const s = state.settings, save = (k) => (v) => send('settings', { [k]: v });
  const check = (k, text) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: s[k], onchange: (e) => save(k)(e.target.checked) }), text);
  const pickOne = (id, label, options, value, set) => [h('label', { htmlFor: id }, label), h('select', { id, onchange: (e) => set(e.target.value) }, options.map(([v, t]) => h('option', { value: v, selected: String(v) === String(value) }, t)))];
  return h('div', { class: 'doc' }, h('h2', {}, 'Settings'), h('p', { class: 'quiet' }, 'Changes save on their own.'),
    h('h3', { id: 'x-account' }, 'X account'), state.connected ? [h('p', {}, `Signed in${state.xUser ? ` as @${state.xUser}` : ''}. Approved posts can be sent or scheduled from here.${state.xBrowser ? ' The agent posts in its own browser.' : ''}`), state.xError ? h('p', { class: 'note block', role: 'alert' }, state.xError) : null,
      h('div', { class: 'row' }, state.xBrowser ? btn(state.xOpen ? 'The agent’s browser is open' : 'Open the agent’s browser', () => send('x-browser'), { disabled: state.xOpen }) : null, btn('Sign out of X', () => send('disconnect-x')))] : connectX(),
    check('premium', 'This account has X Premium, so longer posts are allowed'),
    h('h3', {}, 'Writing'),
    pickOne('tone', 'Tone', [['direct', 'Direct'], ['witty', 'Witty'], ['authoritative', 'Authoritative']], s.tone, save('tone')),
    pickOne('want', 'Posts to keep each time', [1, 2, 3, 4, 5, 6, 7].map((n) => [n, n]), s.want, (v) => save('want')(Number(v))),
    h('label', { htmlFor: 'language' }, 'Language', h('small', {}, 'For example English, Hindi or Hinglish. Empty means the same as the website.')), h('input', { id: 'language', value: s.language, onchange: (e) => save('language')(e.target.value) }),
    h('label', { htmlFor: 'lines' }, 'What the agent learned from your edits', h('small', {}, 'One rule per line. Change or delete any of them.')),
    h('textarea', { id: 'lines', rows: Math.max(3, s.lines.length + 1), value: s.lines.join('\n'), onchange: (e) => save('lines')(e.target.value.split('\n')) }),
    h('h3', {}, 'Every day'), check('daily', 'Write new drafts every day while this app is running'),
    h('label', { htmlFor: 'dailyAt' }, 'At'), h('input', { id: 'dailyAt', type: 'time', value: s.dailyAt, onchange: (e) => save('dailyAt')(e.target.value) }),
    h('label', { htmlFor: 'times' }, 'Usual posting times', h('small', {}, 'Used to suggest the next free slot. 24-hour, separated by commas.')),
    h('input', { id: 'times', value: s.postTimes.join(', '), onchange: (e) => save('postTimes')(e.target.value.split(',').map((t) => t.trim())) }),
    h('p', { class: 'quiet' }, `Writing with ${state.model}.${state.provider === 'gemini' ? ' On the free tier this costs nothing, and Google may use what is sent to improve its products.' : ''}`));
}

await poll(); render();
setInterval(poll, 2500);
