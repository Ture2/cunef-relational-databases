// Query for a Million, competitive side: the API (docs/game-quiz.md §15.3).
//   POST /functions/v1/comp   Authorization: Bearer <the user's access token>   body { op, ... }
// Every response is JSON with `serverTime`; errors are { error: { code, message } } with code auth | domain |
// limit | expired | not-found | forbidden | closed | state | bad-request | server; some carry a `reason` too (join, §19).
// The database is reached with the service role (RLS denies the API roles everything); the grading engine is
// ../_shared/engine.js on sql.js, with byte-for-byte copies of js/oracle-dialect.js and js/game-core.js.
// deno-lint-ignore-file no-explicit-any
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';
import { loadEngine } from '../_shared/load.js';

const MODES = ['select', 'insert', 'update', 'delete', 'ddl'];
const LIMIT_MINUTES = 60;
const DAILY = 3;
const SQL_GAP_MS = 2000;         // rate limit: one run of student SQL per user every 2 s (claimed atomically)
const MAX_SQL = 20000;           // characters
// One account per mailbox: plain addresses only (no +tags). The same rule as the auth hook and the page.
const EMAIL_RULE = /^[a-z0-9._-]+@cunef\.edu$/;
const AMR_OK = ['otp', 'magiclink'];   // sessions from the email code (or link); never a password
const JOIN_MAX = 10;             // join (§19): at most 10 tries per student every 10 minutes (counted in the database)
const JOIN_WINDOW_S = 600;

const URL_ = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const db = createClient(URL_, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const HTTP: Record<string, number> = { auth: 401, domain: 403, forbidden: 403, closed: 403, 'not-found': 404, limit: 429, expired: 409, state: 409, 'bad-request': 400, server: 500 };

class ApiError extends Error {
  code: string;
  reason: string | null;
  constructor(code: string, message: string, reason: string | null = null) { super(message); this.code = code; this.reason = reason; }
}
const fail = (code: string, message: string, reason: string | null = null): never => { throw new ApiError(code, message, reason); };
const json = (body: any, status = 200) => new Response(JSON.stringify({ ...body, serverTime: new Date().toISOString() }), {
  status, headers: { ...CORS, 'Content-Type': 'application/json' },
});
const must = (r: any, what: string) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data; };

/* ---- The bank, the datasets and the engine (cached per warm instance) ----------------------------- */

// Every request checks the bank's signature (the keys and updated_at of comp_meta, the latest updated_at of
// comp_questions: two tiny queries) and reloads on any change, so grading, views and the teacher's detail always
// use the bank that is in the database now. (comp-upload's version is a content hash; updated_at moves on any edit.)
let cache: any = null;
async function bank() {
  const [metaSig, qSig] = await Promise.all([
    db.from('comp_meta').select('key, updated_at').order('key'),
    db.from('comp_questions').select('updated_at').order('updated_at', { ascending: false }).limit(1),
  ]);
  const sig = JSON.stringify([must(metaSig, 'comp_meta'), must(qSig, 'comp_questions')]);
  if (cache && cache.sig === sig) return cache;
  const meta = must(await db.from('comp_meta').select('key, value'), 'comp_meta');
  const M: any = Object.fromEntries(meta.map((r: any) => [r.key, r.value]));
  // The databases (§16): comp_meta.dbs = { <db>: { main_setup, hidden_setup, schema, types } }; a bank uploaded before
  // §16 has only the shop's main_setup, hidden_setup and schema.
  const specs: any = M.dbs && typeof M.dbs === 'object' ? { ...M.dbs } : {};
  if (!specs.shop && M.main_setup) specs.shop = { main_setup: M.main_setup, hidden_setup: M.hidden_setup || null, schema: M.schema || null, types: null };
  const dbs: any = {};
  for (const [key, d] of Object.entries<any>(specs)) {
    if (!d || !d.main_setup) continue;
    if (!d.hidden_setup) console.error(`comp_meta.dbs.${key}.hidden_setup is missing: only its main_only questions can be graded`);
    dbs[key] = { key, main: d.main_setup, hidden: d.hidden_setup || null, schema: d.schema || null, E: await loadEngine(d.schema || null, d.types || null) };
  }
  if (!Object.keys(dbs).length) fail('server', 'The competition bank is not uploaded yet.');
  // Every question, page by page: the API returns at most 1000 rows per request, and ten databases are 1500 questions.
  const rows = await fetchAll('comp_questions', () => db.from('comp_questions').select('*').order('id'));
  const Q = new Map(rows.map((r: any) => [r.id, { ...r, db: r.db || 'shop' }]));
  cache = { sig, version: M.version || null, Q, dbs };
  return cache;
}
const question = (B: any, id: string) => B.Q.get(id) || fail('server', `question ${id} is missing from the bank`);
/* The database of a question or an attempt: { key, main, hidden, schema, E }. */
const dbOf = (B: any, key: string | null | undefined) => B.dbs[key || 'shop'] || fail('server', `database ${key} is missing from the bank`);
/* The databases a new attempt of `mode` can draw: every one with a question of that mode at each of the 15 rungs. */
function drawableDbs(B: any, mode: string) {
  return Object.keys(B.dbs).filter((k) => {
    const levels = new Set([...B.Q.values()].filter((q: any) => q.db === k && q.mode === mode).map((q: any) => q.level));
    return levels.size === 15;
  });
}

/* ---- Game state <-> rows ------------------------------------------------------------------------ */

const G = () => (globalThis as any).GameCore;
// A GameCore state from an attempt row ('pending' is GameCore's 'playing' with a wrong answer waiting).
const stateOf = (a: any) => ({ v: 1, mode: a.mode, seed: 0, ids: a.ids, level: a.level, status: a.status === 'pending' ? 'playing' : a.status, prize: a.prize, used: { ...a.used }, shown: { ...a.shown }, answers: [], started: a.started_at });
const live = (a: any) => a.status === 'playing' || a.status === 'pending';

async function loadAttempt(id: any, me: any, { anyOwner = false } = {}) {
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) fail('bad-request', 'attemptId is missing or malformed.');
  const a = must(await db.from('attempts').select('*').eq('id', id).maybeSingle(), 'attempt');
  if (!a || (!anyOwner && a.user_id !== me.user_id)) fail('not-found', 'No such attempt.');
  return a;
}
async function answersOf(attemptId: string) {
  return must(await db.from('answers').select('*').eq('attempt_id', attemptId).order('id'), 'answers');
}

/* Writes the new columns if nobody changed the attempt meanwhile (rev); returns the new row. */
async function save(a: any, patch: any) {
  const r = must(await db.from('attempts').update({ ...patch, rev: a.rev + 1 }).eq('id', a.id).eq('rev', a.rev).select('*'), 'attempt update');
  if (!r.length) fail('state', 'The attempt changed meanwhile: reload it.');
  return r[0];
}

/* An attempt past its deadline ends as expired (the prize of the last safe rung), when it is next touched. */
async function expireIfDue(a: any) {
  if (!live(a) || Date.now() <= Date.parse(a.deadline)) return a;
  try {
    return await save(a, { status: 'expired', prize: G().safePrize(a.level - 1), finished_at: a.deadline });
  } catch (e) {
    if (e instanceof ApiError) { const again = must(await db.from('attempts').select('*').eq('id', a.id).single(), 'attempt'); return again; }
    throw e;
  }
}

/* The student's view: never the solution, the template (unless that lifeline was used on this question), the
   other question ids or any expected result. */
function view(a: any, answers: any[], B: any) {
  const qid = live(a) ? a.ids[a.level - 1] : null;
  let qv: any = null;
  if (qid) {
    const q = question(B, qid);
    qv = { id: q.id, mode: q.mode, level: q.level, prompt: { en: q.prompt_en, es: q.prompt_es }, ordered: !!q.ordered };
    const D = dbOf(B, q.db);
    if (a.used.clause && a.shown.clause === qid) qv.clause = { text: { en: q.clause_en, es: q.clause_es }, shape: D.E.shape(q, D.main) };
    if (a.used.template && a.shown.template === qid) qv.template = { sql: q.template, note: { en: q.template_note_en, es: q.template_note_es } };
  }
  return {
    id: a.id, mode: a.mode, db: a.db || 'shop', level: a.level, status: a.status, prize: a.prize, used: a.used, deadline: a.deadline,
    startedAt: a.started_at, finishedAt: a.finished_at, test: a.test, question: qv,
    answered: answers.filter((x) => x.answered_at).map((x) => ({ level: x.level, ok: !!x.ok })),
  };
}
async function viewOf(a: any, B: any) { return view(a, await answersOf(a.id), B); }

/* Opens the answer row of the question now shown (its shown_at is the server's clock for the `fast` flag). */
async function openQuestion(a: any) {
  must(await db.from('answers').insert({ attempt_id: a.id, level: a.level, question_id: a.ids[a.level - 1] }), 'answers insert');
}
async function openRow(a: any) {
  const rows = must(await db.from('answers').select('*').eq('attempt_id', a.id).eq('level', a.level).is('answered_at', null).order('id', { ascending: false }).limit(1), 'answers');
  if (rows.length) return rows[0];
  const r = must(await db.from('answers').insert({ attempt_id: a.id, level: a.level, question_id: a.ids[a.level - 1] }).select('*'), 'answers insert');
  return r[0];
}

async function awardBadge(a: any) {
  if (a.test) return;
  must(await db.from('badges').upsert({ user_id: a.user_id, mode: a.mode, attempt_id: a.id, earned_at: new Date().toISOString() }, { onConflict: 'user_id,mode', ignoreDuplicates: true }), 'badge');
}

/* A right answer: climb, or win on rung 15. */
async function passFrom(a: any, sql: string, extra: any = {}) {
  const s = G().pass(stateOf(a), sql);
  const won = s.status === 'won';
  const n = await save(a, { ...extra, ...(won ? { status: 'won', prize: s.prize, finished_at: new Date().toISOString() } : { level: s.level, status: 'playing' }) });
  if (won) await awardBadge(n); else await openQuestion(n);
  return n;
}

/* ---- Groups: who may play now (§17) -------------------------------------------------------------- */

/* A group is closed once its closes_at has passed (null = open). */
const isClosed = (closesAt: string | null | undefined, at = Date.now()) => !!closesAt && Date.parse(closesAt) <= at;

/* The student's access: { open, group: { id, name } | null, closesAt, archived }. Teachers and students in no group
   are always open; closesAt in the future is a scheduled close the page announces. An archived group (§19) is
   closed whatever its closes_at says; closesAt is then the moment it closed (its past closes_at, or the archiving). */
async function accessOf(me: any) {
  if (me.role === 'teacher' || !me.group_id) return { open: true, group: null, closesAt: null, archived: false };
  const g = must(await db.from('comp_groups').select('id, name, closes_at, archived_at').eq('id', me.group_id).maybeSingle(), 'group');
  if (!g) return { open: true, group: null, closesAt: null, archived: false };
  if (g.archived_at) return { open: false, group: { id: g.id, name: g.name }, closesAt: isClosed(g.closes_at) ? g.closes_at : g.archived_at, archived: true };
  return { open: !isClosed(g.closes_at), group: { id: g.id, name: g.name }, closesAt: g.closes_at, archived: false };
}
/* Every operation that starts, shows or changes an attempt calls this first. */
async function gate(me: any) {
  const a = await accessOf(me);
  if (!a.open) fail('closed', 'The competition is closed for your group.');
  return a;
}

/* ---- Student operations ------------------------------------------------------------------------- */

async function opStatus(me: any) {
  const B = await bank();
  const today = madridDay();
  let atts = must(await db.from('attempts').select('*').eq('user_id', me.user_id).or(`status.in.(playing,pending),day.eq.${today}`), 'attempts');
  atts = await Promise.all(atts.map(expireIfDue));
  const badges = must(await db.from('badges').select('mode, earned_at').eq('user_id', me.user_id), 'badges');
  const modes: any = {};
  for (const m of MODES) {
    const startedToday = atts.filter((a: any) => a.mode === m && !a.test && a.day === today).length;
    const act = atts.find((a: any) => a.mode === m && !a.test && live(a));
    const b = badges.find((x: any) => x.mode === m);
    modes[m] = { badge: b ? { earned_at: b.earned_at } : null, startedToday, left: Math.max(0, DAILY - startedToday), active: act ? await viewOf(act, B) : null };
    if (me.role === 'teacher') {
      const t = atts.find((a: any) => a.mode === m && a.test && live(a));
      modes[m].testActive = t ? await viewOf(t, B) : null;
    }
  }
  return { who: { email: me.email, name: me.name, role: me.role }, limits: { minutes: LIMIT_MINUTES, daily: DAILY }, access: await accessOf(me), modes };
}

async function opStart(me: any, body: any) {
  const mode = body.mode;
  if (!MODES.includes(mode)) fail('bad-request', `mode must be one of ${MODES.join(', ')}.`);
  const test = !!body.test;
  if (test && me.role !== 'teacher') fail('forbidden', 'Test attempts are for teachers.');
  const B = await bank();
  // Stale attempts of this mode end first, so they do not block the new one.
  const act = must(await db.from('attempts').select('*').eq('user_id', me.user_id).eq('mode', mode).in('status', ['playing', 'pending']), 'attempts');
  await Promise.all(act.map(expireIfDue));
  // The database, uniformly among those with a full ladder of this mode (§16); a teacher's test may ask for one.
  const pool = drawableDbs(B, mode);
  if (!pool.length) fail('server', 'The competition bank has no full ladder for this mode yet.');
  let dbKey = pool[crypto.getRandomValues(new Uint32Array(1))[0] % pool.length];
  if (test && body.db !== undefined) {
    if (!pool.includes(body.db)) fail('bad-request', `db must be one of ${pool.join(', ')}.`);
    dbKey = body.db;
  }
  const seed = crypto.getRandomValues(new Uint32Array(1))[0];
  const ids = G().draw({ questions: [...B.Q.values()].filter((q: any) => q.db === dbKey).map((q: any) => ({ id: q.id, mode: q.mode, level: q.level })) }, seed, mode);
  const r = must(await db.rpc('comp_start', { p_user: me.user_id, p_mode: mode, p_ids: ids, p_test: test, p_minutes: LIMIT_MINUTES, p_daily: DAILY, p_db: dbKey }), 'comp_start');
  if (r.error === 'limit') fail('limit', `You have used today's ${DAILY} attempts for this mode. Come back tomorrow.`);
  if (r.error === 'state') fail('state', 'An attempt of this mode is already running: continue it.');
  const a = await loadAttempt(r.id, me);
  return { attempt: await viewOf(a, B) };
}

async function opCurrent(me: any, body: any) {
  const B = await bank();
  const a = await expireIfDue(await loadAttempt(body.attemptId, me));
  return { attempt: await viewOf(a, B) };
}

async function liveAttempt(me: any, body: any, want: string[]) {
  let a = await loadAttempt(body.attemptId, me);
  a = await expireIfDue(a);
  if (a.status === 'expired' && want.length) fail('expired', 'Time is up: the attempt has ended.');
  if (!want.includes(a.status)) fail('state', `The attempt is ${a.status}.`);
  return a;
}

async function opSubmit(me: any, body: any) {
  const B = await bank();
  const sql = body.sql;
  if (typeof sql !== 'string' || !sql.trim()) fail('bad-request', 'sql is missing.');
  if (sql.length > MAX_SQL) fail('bad-request', `The answer is longer than ${MAX_SQL} characters.`);
  let a = await liveAttempt(me, body, ['playing']);
  const q = question(B, a.ids[a.level - 1]);
  const D = dbOf(B, q.db);
  // Fail closed: a question that is not main_only is never graded without the hidden dataset (nothing is spent).
  if (!q.main_only && !D.hidden) { console.error(`submit ${q.id}: no hidden dataset for ${D.key}`); fail('server', 'The competition bank is incomplete: try again later.'); }
  await claimSql(me);
  const now = new Date();
  const j = D.E.judge(q, sql, { main: D.main, hidden: D.hidden });
  if (j.refusal) return { verdict: 'refused', refusal: j.refusal, attempt: await viewOf(a, B) };
  const row = await openRow(a);
  const ms = now.getTime() - Date.parse(row.shown_at);
  const t = body.tele && typeof body.tele === 'object' ? body.tele : {};
  const tele = { ms: Number(t.ms) || 0, runs: Number(t.runs) || 0, paste: Number(t.paste) || 0, blur: Number(t.blur) || 0, serverMs: ms };
  const flags = D.E.flags(q, sql, tele, ms);
  // Server-measured: the third answer in a row given under a minute after its question was shown.
  const prev = must(await db.from('answers').select('tele').eq('attempt_id', a.id).not('answered_at', 'is', null).order('id', { ascending: false }).limit(2), 'answers');
  if (ms < 60000 && prev.length === 2 && prev.every((x: any) => x.tele && Number(x.tele.serverMs) < 60000)) flags.push('streak');
  const reason = j.ok ? null : j.main.ok ? `hidden:${j.hidden ? j.hidden.reason : 'error'}` : j.main.reason;
  let verdict: string;
  if (j.ok) {
    a = await passFrom(a, sql);
    await writeAnswer(row, { sql, ok: true, reason, answered_at: now.toISOString(), tele, flags, version: B.version, graded_solution: q.solution });
    verdict = a.status === 'won' ? 'won' : 'pass';
  } else if (!a.used.review) {
    a = await save(a, { status: 'pending' });
    await writeAnswer(row, { sql, ok: false, reason, answered_at: now.toISOString(), tele, flags, version: B.version, graded_solution: q.solution });
    verdict = 'pending';
  } else {
    const s = G().fail(stateOf(a), sql);
    a = await save(a, { status: 'lost', prize: s.prize, finished_at: now.toISOString() });
    await writeAnswer(row, { sql, ok: false, reason, answered_at: now.toISOString(), tele, flags, version: B.version, graded_solution: q.solution });
    verdict = 'lost';
  }
  return { verdict, attempt: await viewOf(a, B) };
}
async function writeAnswer(row: any, patch: any) {
  must(await db.from('answers').update(patch).eq('id', row.id), 'answer update');
}

async function opRescue(me: any, body: any) {
  const B = await bank();
  let a = await liveAttempt(me, body, ['pending']);
  const q = question(B, a.ids[a.level - 1]);
  const last = must(await db.from('answers').select('*').eq('attempt_id', a.id).eq('level', a.level).not('answered_at', 'is', null).order('id', { ascending: false }).limit(1), 'answers')[0];
  if (body.use === true) {
    // No SQL slot here: the rescue re-runs only the answer already submitted (once per attempt, bounded by the engine).
    const s = G().rescue(stateOf(a), last ? last.sql : '');
    a = await save(a, { status: 'playing', used: s.used });
    await openQuestion(a);   // the retry on the same rung gets its own row and clock
    const D = dbOf(B, q.db);
    const out: any = { attempt: await viewOf(a, B), diag: last && last.sql ? (D.E.diagnose(q, last.sql, D.main) || []) : [] };
    if (q.mode !== 'select') out.checks = D.E.probesOf(q);
    return out;
  }
  if (body.use !== false) fail('bad-request', 'use must be true or false.');
  const s = G().fail(stateOf(a), last ? last.sql : '');
  a = await save(a, { status: 'lost', prize: s.prize, finished_at: new Date().toISOString() });
  return { attempt: await viewOf(a, B) };
}

async function opLifeline(me: any, body: any) {
  const B = await bank();
  const name = body.name;
  if (!['clause', 'template', 'review'].includes(name)) fail('bad-request', 'name must be clause, template or review.');
  let a = await liveAttempt(me, body, ['playing']);
  if (a.used[name]) fail('state', `${name} is already used in this attempt.`);
  const q = question(B, a.ids[a.level - 1]);
  const D = dbOf(B, q.db);
  if (name === 'review') {
    const sql = typeof body.sql === 'string' ? body.sql : '';
    if (!sql.trim()) return { attempt: await viewOf(a, B), diag: null };   // nothing to review: not spent
    if (sql.length > MAX_SQL) fail('bad-request', `The query is longer than ${MAX_SQL} characters.`);
    await claimSql(me);
    const diag = D.E.diagnose(q, sql, D.main);
    // Too heavy to run (refused statically or stopped by the limits): Review is not spent.
    if (diag === null) return { attempt: await viewOf(a, B), diag: null, refusal: { reason: 'unsupported', detail: 'This query is too heavy to run here: join fewer tables at once.' } };
    const s = G().useLifeline(stateOf(a), 'review');
    a = await save(a, { used: s.used });
    const out: any = { attempt: await viewOf(a, B), diag };
    if (q.mode !== 'select') out.checks = D.E.probesOf(q);
    return out;
  }
  const s = G().useLifeline(stateOf(a), name);
  a = await save(a, { used: s.used, shown: s.shown });
  if (name === 'clause') return { attempt: await viewOf(a, B), text: { en: q.clause_en, es: q.clause_es }, shape: D.E.shape(q, D.main) };
  return { attempt: await viewOf(a, B), sql: q.template, note: { en: q.template_note_en, es: q.template_note_es } };
}

async function opWalk(me: any, body: any) {
  const B = await bank();
  let a = await liveAttempt(me, body, ['playing']);
  const s = G().walkAway(stateOf(a));
  a = await save(a, { status: 'walked', prize: s.prize, finished_at: new Date().toISOString() });
  return { attempt: await viewOf(a, B) };
}

const rungOf = (a: any) => (a.status === 'won' ? 15 : Math.max(0, a.level - 1));

/* My attempts (the student's own record, #/game/historial): per mode the count, the last start, the best rung and the
   badge; then every real attempt, newest first, with its answer counts. Counts only: no SQL, no questions. */
async function opMyStats(me: any) {
  let atts = await fetchAll('attempts', () => db.from('attempts').select('id, mode, db, status, level, prize, used, test, started_at, deadline, finished_at, rev')
    .eq('user_id', me.user_id).eq('test', false).order('started_at').order('id'));
  atts = await Promise.all(atts.map(expireIfDue));
  const badges = must(await db.from('badges').select('mode, earned_at, attempt_id').eq('user_id', me.user_id), 'badges');
  const ids = atts.map((a: any) => a.id);
  const answers = ids.length
    ? await fetchAll('answers', () => db.from('answers').select('id, attempt_id, ok, answered_at').in('attempt_id', ids).order('id'))
    : [];
  const counts = new Map<string, { answered: number; right: number }>();
  for (const x of answers) {
    const c = counts.get(x.attempt_id) || { answered: 0, right: 0 };
    if (x.answered_at) { c.answered++; if (x.ok) c.right++; }
    counts.set(x.attempt_id, c);
  }
  const modes: any = {};
  for (const m of MODES) {
    const am = atts.filter((a: any) => a.mode === m);
    const b = badges.find((x: any) => x.mode === m);
    modes[m] = {
      count: am.length, last: am.length ? am[am.length - 1].started_at : null,
      best: am.reduce((x: number, a: any) => Math.max(x, rungOf(a)), 0), badge: b ? { earned_at: b.earned_at } : null,
    };
  }
  const badgeOf = new Set(badges.map((b: any) => b.attempt_id));
  const attempts = atts.slice().reverse().map((a: any) => {
    const c = counts.get(a.id) || { answered: 0, right: 0 };
    return {
      id: a.id, mode: a.mode, db: a.db || 'shop', status: a.status, rung: rungOf(a), prize: a.prize, badge: badgeOf.has(a.id),
      answered: c.answered, right: c.right, used: a.used, started_at: a.started_at, finished_at: a.finished_at,
    };
  });
  return { modes, attempts };
}

/* Joining a group with its invite code (§19): the link #/game/unirse/<code>, after sign-in. One database call
   (comp_join) counts the try, finds the group and moves the student in, atomically. Refusals carry a `reason`:
   unknown (no such code), off (invitations off, or the group archived), other-group (already in another group:
   only the teacher moves them), join-limit (too many tries). None of them names a group. A closed group can be
   joined: the student then sees the closed screen. */
async function opJoin(me: any, body: any) {
  if (typeof body.code !== 'string' || !body.code.trim() || body.code.length > 40) fail('bad-request', 'code is missing.');
  const r = must(await db.rpc('comp_join', { p_user: me.user_id, p_code: body.code, p_max: JOIN_MAX, p_window_s: JOIN_WINDOW_S }), 'comp_join');
  if (r.error === 'limit') fail('limit', 'Too many tries with invitation codes: wait a few minutes and try again.', 'join-limit');
  if (r.error === 'teacher') fail('forbidden', 'Teachers do not join groups.', 'teacher');
  if (r.error === 'unknown') fail('not-found', 'No group has this invitation code.', 'unknown');
  if (r.error === 'off') fail('not-found', 'This invitation is not open now.', 'off');
  if (r.error === 'other-group') fail('state', 'You are already in another group: only your teacher can move you.', 'other-group');
  if (!r.group) fail('server', 'The group could not be joined.');
  return {
    joined: { group: { id: r.group.id, name: r.group.name }, owner: r.owner || null, already: !!r.already },
    access: await accessOf({ ...me, group_id: r.group.id }),
  };
}

/* ---- Teacher operations ----------------------------------------------------------------------- */

/* Every row of a query, page by page: the hosted API returns at most 1000 rows per request. build() must give a
   query with a stable order. */
async function fetchAll(label: string, build: () => any, page = 1000) {
  const out: any[] = [];
  for (let from = 0; ; from += page) {
    const rows = must(await build().range(from, from + page - 1), label);
    out.push(...rows);
    if (rows.length < page) return out;
  }
}

/* ---- Owners (§19): what a teacher sees -------------------------------------------------------------
   A teacher's groups are their own and those with no owner (made before §19 when there were several teachers). A
   teacher sees their own account (and its test attempts), the students of their groups and the students in no
   group (so they can add newcomers by hand); never other teachers, nor the students of another teacher's groups. */
const GROUP_COLS = 'id, name, closes_at, created_at, owner_id, archived_at, invite_code, invite_on';
const mineGroup = (me: any, g: any) => !!g && (!g.owner_id || g.owner_id === me.user_id);
function scopeOf(me: any, groups: any[], profiles: any[]) {
  const gs = groups.filter((g: any) => mineGroup(me, g));
  const gids = new Set(gs.map((g: any) => g.id));
  const seen = profiles.filter((p: any) => p.user_id === me.user_id || (p.role !== 'teacher' && (!p.group_id || gids.has(p.group_id))));
  return { groups: gs, profiles: seen, ids: new Set(seen.map((p: any) => p.user_id)) };
}
/* May this teacher see this account (and its attempts, oral check, CSV rows)? */
async function canSee(me: any, userId: string) {
  if (userId === me.user_id) return true;
  const p = must(await db.from('profiles').select('role, group_id').eq('user_id', userId).maybeSingle(), 'profile');
  if (!p || p.role === 'teacher') return false;
  if (!p.group_id) return true;
  const g = must(await db.from('comp_groups').select('owner_id').eq('id', p.group_id).maybeSingle(), 'group');
  return !g || mineGroup(me, g);
}
/* A group this teacher manages, or not-found (another teacher's group is never confirmed to exist). */
async function myGroup(me: any, id: any) {
  if (typeof id !== 'string' || !UUID.test(id)) fail('bad-request', 'id is missing or malformed.');
  const g = must(await db.from('comp_groups').select(GROUP_COLS).eq('id', id).maybeSingle(), 'group');
  if (!mineGroup(me, g)) fail('not-found', 'No such group.');
  return g;
}

/* Everything the teacher's views and exports need, within what this teacher sees: profiles, attempts (real and
   test), badges, answers, groups; allProfiles names the groups' owners. */
async function teacherData(me: any, answerCols: string) {
  const allProfiles = await fetchAll('profiles', () => db.from('profiles').select('user_id, email, name, role, group_id, created_at').order('email').order('user_id'));
  const allGroups = must(await db.from('comp_groups').select(GROUP_COLS).order('name'), 'groups');
  const { groups, profiles, ids } = scopeOf(me, allGroups, allProfiles);
  const atts = (await fetchAll('attempts', () => db.from('attempts').select('id, user_id, mode, db, status, level, prize, used, test, started_at, deadline, finished_at').order('started_at').order('id')))
    .filter((a: any) => ids.has(a.user_id));
  const badges = (await fetchAll('badges', () => db.from('badges').select('user_id, mode, earned_at, attempt_id').order('user_id').order('mode'))).filter((b: any) => ids.has(b.user_id));
  const attIds = new Set(atts.map((a: any) => a.id));
  const answers = (await fetchAll('answers', () => db.from('answers').select(answerCols).order('id'))).filter((x: any) => attIds.has(x.attempt_id));
  return { profiles, atts, badges, answers, groups, allProfiles };
}

async function opTList(me: any) {
  const { profiles, atts, badges, answers, groups, allProfiles } = await teacherData(me, 'attempt_id, ok, answered_at');
  const byUser = new Map(profiles.map((p: any) => [p.user_id, p]));
  const students = profiles.map((p: any) => {
    const mine = atts.filter((a: any) => a.user_id === p.user_id);
    const attempts: any = {};
    const bs: any = {};
    for (const m of MODES) {
      const am = mine.filter((a: any) => a.mode === m && !a.test);
      attempts[m] = {
        count: am.length, last: am.reduce((x: any, a: any) => (!x || a.started_at > x ? a.started_at : x), null),
        best: am.reduce((x: number, a: any) => Math.max(x, rungOf(a)), 0), tests: mine.filter((a: any) => a.mode === m && a.test).length,
      };
      const b = badges.find((x: any) => x.user_id === p.user_id && x.mode === m);
      bs[m] = b ? { earned_at: b.earned_at, attempt_id: b.attempt_id } : null;
    }
    return { user_id: p.user_id, email: p.email, name: p.name, role: p.role, group_id: p.group_id || null, badges: bs, all_five: MODES.every((m) => bs[m]), attempts };
  });
  // Every attempt, newest first, real and test, with its owner's role and its answer counts.
  const counts = new Map<string, { answered: number; right: number }>();
  for (const x of answers) {
    const c = counts.get(x.attempt_id) || { answered: 0, right: 0 };
    if (x.answered_at) { c.answered++; if (x.ok) c.right++; }
    counts.set(x.attempt_id, c);
  }
  const badgeOf = new Set(badges.map((b: any) => b.attempt_id));
  const attempts = atts.slice().reverse().map((a: any) => {
    const p: any = byUser.get(a.user_id) || {};
    const c = counts.get(a.id) || { answered: 0, right: 0 };
    return {
      id: a.id, user_id: a.user_id, email: p.email, name: p.name, role: p.role, mode: a.mode, db: a.db || 'shop', status: a.status, test: a.test,
      rung: rungOf(a), prize: a.prize, badge: badgeOf.has(a.id), answered: c.answered, right: c.right, used: a.used,
      started_at: a.started_at, deadline: a.deadline, finished_at: a.finished_at,
    };
  });
  return { students, attempts, groups: groupsOut(me, groups, profiles, allProfiles) };
}

/* The groups for the panel: each with its members (students only), whether it is closed now (archived counts as
   closed), its closes_at, archive, invitation (code and on/off) and owner (§19). */
function groupsOut(me: any, groups: any[], profiles: any[], allProfiles: any[] = profiles) {
  const byUser = new Map(allProfiles.map((p: any) => [p.user_id, p]));
  return groups.map((g: any) => {
    const o: any = g.owner_id ? byUser.get(g.owner_id) : null;
    return {
      id: g.id, name: g.name, closes_at: g.closes_at, closed: !!g.archived_at || isClosed(g.closes_at), created_at: g.created_at,
      archived: !!g.archived_at, archived_at: g.archived_at || null, invite_code: g.invite_code, invite_on: !!g.invite_on,
      owner: o ? { id: o.user_id, name: o.name || o.email } : null, mine: g.owner_id === me.user_id,
      members: profiles.filter((p: any) => p.group_id === g.id && p.role !== 'teacher').length,
    };
  });
}

async function opTAttempt(me: any, body: any) {
  const B = await bank();
  const a0 = await loadAttempt(body.attemptId, null, { anyOwner: true });
  if (!(await canSee(me, a0.user_id))) fail('not-found', 'No such attempt.');
  const a = await expireIfDue(a0);
  const p = must(await db.from('profiles').select('email, name').eq('user_id', a.user_id).single(), 'profile');
  const answers = await answersOf(a.id);
  const questions = a.ids.map((id: string, i: number) => {
    const q = question(B, id);
    return {
      level: i + 1, id, prompt: { en: q.prompt_en, es: q.prompt_es }, solution: q.solution, main_only: q.main_only,
      answers: answers.filter((x: any) => x.level === i + 1).map((x: any) => ({
        sql: x.sql, ok: x.ok, reason: x.reason, shown_at: x.shown_at, answered_at: x.answered_at, tele: x.tele, flags: x.flags,
        // The bank this answer was graded with: when the question changed since, graded_solution is the reference used.
        version: x.version, graded_solution: x.graded_solution, stale: !!(x.answered_at && x.version && x.version !== B.version),
      })),
    };
  });
  return {
    attempt: { id: a.id, user_id: a.user_id, email: p.email, name: p.name, mode: a.mode, db: a.db || 'shop', status: a.status, level: a.level, prize: a.prize, used: a.used, test: a.test, started_at: a.started_at, deadline: a.deadline, finished_at: a.finished_at },
    version: B.version,
    questions,
  };
}

async function opTOral(me: any, body: any) {
  const B = await bank();
  if (typeof body.userId !== 'string' || !UUID.test(body.userId)) fail('bad-request', 'userId is missing.');
  if (!(await canSee(me, body.userId))) fail('not-found', 'No such account.');
  const badges = must(await db.from('badges').select('attempt_id, mode').eq('user_id', body.userId), 'badges');
  if (!badges.some((b: any) => b.attempt_id)) return { picks: [] };   // none, or purged
  const rows = must(await db.from('answers').select('attempt_id, level, question_id, sql, flags, answered_at').in('attempt_id', badges.map((b: any) => b.attempt_id).filter(Boolean)).eq('ok', true), 'answers');
  const pool = [...rows];
  const picks: any[] = [];
  while (pool.length && picks.length < 2) {
    const i = crypto.getRandomValues(new Uint32Array(1))[0] % pool.length;
    const x = pool.splice(i, 1)[0];
    const q = question(B, x.question_id);
    picks.push({ attempt_id: x.attempt_id, mode: q.mode, level: x.level, question_id: x.question_id, prompt: { en: q.prompt_en, es: q.prompt_es }, sql: x.sql, solution: q.solution, flags: x.flags, answered_at: x.answered_at });
  }
  return { picks };
}

// A cell that a spreadsheet would read as a formula (= + - @, tab, CR) gets a leading ' (CSV injection).
const csvCell = (v: any) => {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csvOf = (rows: any[][]) => `${rows.map((r) => r.map(csvCell).join(',')).join('\n')}\n`;
const minutesBetween = (a: string | null, b: string | null) => (a && b ? Math.round((Date.parse(b) - Date.parse(a)) / 60000) : '');

/* kind 'summary' (default): one line per account (students first, then teachers), the badges and the attempts per
   mode. kind 'answers': every answer of every attempt (real and test), with its attempt and its owner. */
async function opTCsv(me: any, body: any = {}) {
  if (body.kind === 'answers') {
    const { profiles, atts, badges, answers, groups } = await teacherData(me, 'id, attempt_id, level, question_id, sql, ok, reason, shown_at, answered_at, tele, flags, version');
    const byUser = new Map(profiles.map((p: any) => [p.user_id, p]));
    const gname = new Map(groups.map((g: any) => [g.id, g.name]));
    const badgeOf = new Set(badges.map((b: any) => b.attempt_id));
    const byAttempt = new Map<string, any[]>();
    for (const x of answers) { if (!byAttempt.has(x.attempt_id)) byAttempt.set(x.attempt_id, []); byAttempt.get(x.attempt_id)!.push(x); }
    const rows: any[][] = [['role', 'email', 'name', 'attempt_id', 'mode', 'db', 'test', 'status', 'rung', 'prize', 'badge', 'started_at', 'deadline', 'finished_at', 'minutes',
      'used_clause', 'used_template', 'used_review', 'level', 'question_id', 'ok', 'reason', 'shown_at', 'answered_at', 'seconds', 'runs', 'flags', 'bank_version', 'group', 'sql']];
    for (const a of atts) {
      const p: any = byUser.get(a.user_id) || {};
      const head = [p.role, p.email, p.name, a.id, a.mode, a.db || 'shop', a.test ? 'yes' : 'no', a.status, rungOf(a), a.prize, badgeOf.has(a.id) ? 'yes' : 'no',
        a.started_at, a.deadline, a.finished_at, minutesBetween(a.started_at, a.finished_at),
        a.used && a.used.clause ? 'yes' : 'no', a.used && a.used.template ? 'yes' : 'no', a.used && a.used.review ? 'yes' : 'no'];
      const list = byAttempt.get(a.id) || [];
      const grp = (p.group_id && gname.get(p.group_id)) || '';
      if (!list.length) rows.push([...head, '', '', '', '', '', '', '', '', '', grp, '']);
      for (const x of list) {
        const secs = x.answered_at ? Math.round((Date.parse(x.answered_at) - Date.parse(x.shown_at)) / 1000) : '';
        rows.push([...head, x.level, x.question_id, x.answered_at ? (x.ok ? 'yes' : 'no') : '', x.reason, x.shown_at, x.answered_at, secs,
          x.tele && x.tele.runs !== undefined ? x.tele.runs : '', (x.flags || []).join(' '), x.version, grp, x.sql]);
      }
    }
    return { csv: csvOf(rows) };
  }
  const { students, groups } = await opTList(me);
  const gname = new Map(groups.map((g: any) => [g.id, g.name]));
  const rows: any[][] = [['email', 'name', 'role', ...MODES.flatMap((m) => [`${m}_badge`, `${m}_attempts`, `${m}_best_rung`, `${m}_tests`]), 'badges', 'all_five', 'group']];
  const ordered = [...students.filter((s: any) => s.role !== 'teacher'), ...students.filter((s: any) => s.role === 'teacher')];
  for (const s of ordered) {
    rows.push([s.email, s.name, s.role, ...MODES.flatMap((m) => [s.badges[m] ? s.badges[m].earned_at : '', s.attempts[m].count, s.attempts[m].best, s.attempts[m].tests]),
      MODES.filter((m) => s.badges[m]).length, s.all_five ? 'yes' : 'no', (s.group_id && gname.get(s.group_id)) || '']);
  }
  return { csv: csvOf(rows) };
}

/* ---- Groups (§17, §19): create, rename, open and close (now or at a set time), archive, invitations, delete, put
   students in them. Every op works on this teacher's groups only (myGroup: another teacher's group is not-found). */

const UUID = /^[0-9a-f-]{36}$/i;
function groupName(v: any) {
  const name = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
  if (!name || name.length > 60) fail('bad-request', 'A group name has 1 to 60 characters.');
  return name;
}
const dup = (e: any) => e && (e.code === '23505' || /duplicate key/i.test(String(e.message || '')));
const codeTaken = (e: any) => dup(e) && /invite_code/.test(String(e.message || '') + String(e.details || ''));
const nameTaken = (e: any) => dup(e) && !codeTaken(e);
// The invite code: 8 characters without look-alikes (no 0 O 1 I L), as public.comp_invite_code() in SQL.
const CODE_ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function newInviteCode() {
  let out = '';
  while (out.length < 8) {
    for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < 248 && out.length < 8) out += CODE_ABC[b % 31];
  }
  return out;
}
async function groupsNow(me: any) {
  const profiles = await fetchAll('profiles', () => db.from('profiles').select('user_id, email, name, role, group_id').order('user_id'));
  const groups = must(await db.from('comp_groups').select(GROUP_COLS).order('name'), 'groups');
  const sc = scopeOf(me, groups, profiles);
  return { groups: groupsOut(me, sc.groups, sc.profiles, profiles) };
}

async function opTGroupCreate(me: any, body: any) {
  const name = groupName(body.name);
  // The code comes from the column's default; a collision (31^8 codes) is tried again with a new one.
  let r: any;
  for (let i = 0; i < 4; i++) {
    r = await db.from('comp_groups').insert({ name, owner_id: me.user_id, ...(i ? { invite_code: newInviteCode() } : {}) }).select('id').single();
    if (!r.error || !codeTaken(r.error)) break;
  }
  if (r.error) { if (nameTaken(r.error)) fail('state', 'A group with that name already exists.'); must(r, 'group insert'); }
  return { id: r.data.id, ...(await groupsNow(me)) };
}

/* body { id, name?, closesAt?, archived?, inviteOn?, newCode? }:
   - closesAt null = open now; 'now' = closed now; an ISO time in the future = closes then. A time in the past is
     refused (use 'now'), so a typo cannot close a group by surprise.
   - archived true = archive (closed and hidden, data kept); false = restore, with closes_at as it was.
   - inviteOn true / false turns the invitation on or off; newCode true replaces the code (the old one stops working).
   An archived group takes only a rename, a restore or a delete. */
async function opTGroupUpdate(me: any, body: any) {
  const g = await myGroup(me, body.id);
  const patch: any = {};
  if (body.name !== undefined) patch.name = groupName(body.name);
  if (body.archived !== undefined) {
    if (typeof body.archived !== 'boolean') fail('bad-request', 'archived must be true or false.');
    patch.archived_at = body.archived ? (g.archived_at || new Date().toISOString()) : null;
  }
  const archived = patch.archived_at !== undefined ? !!patch.archived_at : !!g.archived_at;
  const gateOps = body.closesAt !== undefined || body.inviteOn !== undefined || body.newCode !== undefined;
  if (archived && gateOps) fail('state', 'This group is archived: restore it first.', 'archived');
  if (body.closesAt !== undefined) {
    if (body.closesAt === null) patch.closes_at = null;
    else if (body.closesAt === 'now') patch.closes_at = new Date().toISOString();
    else {
      const at = typeof body.closesAt === 'string' ? Date.parse(body.closesAt) : NaN;
      if (!Number.isFinite(at)) fail('bad-request', 'closesAt must be null, "now" or a date and time.');
      if (at <= Date.now()) fail('bad-request', 'Choose a time in the future, or close the group now.');
      patch.closes_at = new Date(at).toISOString();
    }
  }
  if (body.inviteOn !== undefined) {
    if (typeof body.inviteOn !== 'boolean') fail('bad-request', 'inviteOn must be true or false.');
    patch.invite_on = body.inviteOn;
  }
  if (body.newCode !== undefined && body.newCode !== true) fail('bad-request', 'newCode must be true.');
  if (!Object.keys(patch).length && body.newCode !== true) fail('bad-request', 'Nothing to change.');
  let r: any;
  for (let i = 0; i < 4; i++) {
    r = await db.from('comp_groups').update({ ...patch, ...(body.newCode === true ? { invite_code: newInviteCode() } : {}) }).eq('id', g.id).select('id');
    if (!r.error || !codeTaken(r.error)) break;
  }
  if (r.error) { if (nameTaken(r.error)) fail('state', 'A group with that name already exists.'); must(r, 'group update'); }
  if (!r.data.length) fail('not-found', 'No such group.');
  return groupsNow(me);
}

async function opTGroupDelete(me: any, body: any) {
  const g = await myGroup(me, body.id);
  const r = must(await db.from('comp_groups').delete().eq('id', g.id).select('id'), 'group delete');
  if (!r.length) fail('not-found', 'No such group.');
  return groupsNow(me);   // its students are in no group now (on delete set null)
}

/* body { groupId: uuid | null, userIds: [uuid] }: those students move to the group (null = no group). The group must
   be this teacher's and not archived; every account must be one this teacher sees (else nothing moves: forbidden).
   Teachers are left as they are: they are never closed out. */
async function opTGroupAssign(me: any, body: any) {
  const ids = Array.isArray(body.userIds) ? body.userIds : null;
  if (!ids || !ids.length || ids.length > 2000 || !ids.every((x: any) => typeof x === 'string' && UUID.test(x))) fail('bad-request', 'userIds must list 1 to 2000 accounts.');
  const gid = body.groupId === null ? null : body.groupId;
  if (gid !== null) {
    if (typeof gid !== 'string' || !UUID.test(gid)) fail('bad-request', 'groupId is malformed.');
    const g = await myGroup(me, gid);
    if (g.archived_at) fail('state', 'This group is archived: restore it before adding students.', 'archived');
  }
  const profiles = await fetchAll('profiles', () => db.from('profiles').select('user_id, role, group_id').order('user_id'));
  const groups = must(await db.from('comp_groups').select('id, owner_id').order('id'), 'groups');
  const sc = scopeOf(me, groups, profiles);
  if (!ids.every((x: string) => sc.ids.has(x))) fail('forbidden', 'Some of these accounts are not in your groups: refresh the list.');
  const moved = must(await db.from('profiles').update({ group_id: gid }).in('user_id', ids).neq('role', 'teacher').select('user_id'), 'profiles update');
  return { moved: moved.map((x: any) => x.user_id), ...(await groupsNow(me)) };
}

async function testAttempt(me: any, body: any) {
  const a = await loadAttempt(body.attemptId, me);
  if (!a.test) fail('forbidden', 'Only test attempts can be jumped or forced.');
  if (!live(a)) fail('state', `The attempt is ${a.status}.`);
  return a;
}
async function opTJump(me: any, body: any) {
  const B = await bank();
  let a = await testAttempt(me, body);
  const level = Number(body.level);
  if (!Number.isInteger(level) || level < 1 || level > 15) fail('bad-request', 'level must be 1–15.');
  a = await save(a, { level, status: 'playing' });
  must(await db.from('answers').delete().eq('attempt_id', a.id).is('answered_at', null), 'answers');
  await openQuestion(a);
  return { attempt: await viewOf(a, B) };
}
async function opTForce(me: any, body: any) {
  const B = await bank();
  let a = await testAttempt(me, body);
  if (a.status !== 'playing') fail('state', 'Answer the rescue first.');
  const row = await openRow(a);
  await writeAnswer(row, { sql: '-- forced by the teacher (test attempt)', ok: true, reason: 'forced', answered_at: new Date().toISOString(), flags: ['forced'] });
  a = await passFrom(a, '-- forced');
  return { verdict: a.status === 'won' ? 'won' : 'pass', attempt: await viewOf(a, B) };
}

/* ---- The request ---------------------------------------------------------------------------- */

/* The sign-in methods of a session (the `amr` claim of the access token, already verified by getUser). */
function amrOf(jwt: string): string[] {
  try {
    const part = jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(part.padEnd(Math.ceil(part.length / 4) * 4, '='));
    const p = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
    return (Array.isArray(p.amr) ? p.amr : []).map((x: any) => String((x && x.method) || x));
  } catch (_e) { return []; }
}

/* One run of student SQL per user every SQL_GAP_MS, claimed atomically before it runs (parallel requests fail). */
async function claimSql(me: any) {
  const ok = must(await db.rpc('comp_claim', { p_user: me.user_id, p_gap_ms: SQL_GAP_MS }), 'comp_claim');
  if (ok !== true) fail('limit', 'Too fast: wait a moment and try again.');
}

function madridDay(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

async function who(req: Request) {
  const h = req.headers.get('Authorization') || '';
  const jwt = /^Bearer\s+(.+)$/i.exec(h)?.[1];
  if (!jwt) fail('auth', 'Sign in first.');
  const { data, error } = await db.auth.getUser(jwt);
  if (error || !data?.user) fail('auth', 'Your session has expired: sign in again.');
  const u = data.user;
  const email = String(u.email || '').toLowerCase();
  if (!EMAIL_RULE.test(email)) fail('domain', 'Only plain @cunef.edu accounts (no +tags) can play the competition.');
  // A mailbox the student controls: confirmed, and signed in with the email code (the JWT's amr), not a password.
  if (!u.email_confirmed_at) fail('auth', 'Confirm your email first: sign in with the code we email you.');
  if (!amrOf(jwt as string).some((m: string) => AMR_OK.includes(m))) fail('auth', 'Sign in with the code we email you.');
  let p = must(await db.from('profiles').select('*').eq('user_id', u.id).maybeSingle(), 'profile');
  if (!p) p = must(await db.from('profiles').upsert({ user_id: u.id, email }).select('*').single(), 'profile');
  return p;
}

// status and my-stats answer a closed group too (the page shows the closed screen and the student's record); the
// rest refuse with 'closed' (§17).
const gated = (fn: (me: any, body: any) => Promise<any>) => async (me: any, body: any) => { await gate(me); return fn(me, body); };
const STUDENT_OPS: Record<string, (me: any, body: any) => Promise<any>> = {
  status: (me) => opStatus(me), 'my-stats': (me) => opMyStats(me),
  start: gated(opStart), current: gated(opCurrent), submit: gated(opSubmit), rescue: gated(opRescue), lifeline: gated(opLifeline), walk: gated(opWalk),
  join: (me, b) => opJoin(me, b),   // not gated: a closed group can be joined (§19)
};
const TEACHER_OPS: Record<string, (me: any, body: any) => Promise<any>> = {
  // Every teacher op is scoped to what this teacher sees (§19): their groups, their students, their own account.
  't-list': (me) => opTList(me), 't-attempt': opTAttempt, 't-oral': opTOral, 't-csv': opTCsv, 't-jump': opTJump, 't-force': opTForce,
  't-group-create': opTGroupCreate, 't-group-update': opTGroupUpdate, 't-group-delete': opTGroupDelete, 't-group-assign': opTGroupAssign,
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    if (req.method !== 'POST') fail('bad-request', 'Use POST.');
    let body: any;
    try { body = await req.json(); } catch (_e) { fail('bad-request', 'The body must be JSON.'); }
    if (!body || typeof body !== 'object' || typeof body.op !== 'string') fail('bad-request', 'op is missing.');
    const me = await who(req);
    if (STUDENT_OPS[body.op]) return json(await STUDENT_OPS[body.op](me, body));
    if (TEACHER_OPS[body.op]) {
      if (me.role !== 'teacher') fail('forbidden', 'Teachers only.');
      return json(await TEACHER_OPS[body.op](me, body));
    }
    fail('bad-request', `Unknown op ${body.op}.`);
  } catch (e) {
    if (e instanceof ApiError) return json({ error: { code: e.code, message: e.message, ...(e.reason ? { reason: e.reason } : {}) } }, HTTP[e.code] || 400);
    console.error(e);
    return json({ error: { code: 'server', message: 'The server failed. Try again in a moment.' } }, 500);
  }
  return json({ error: { code: 'server', message: 'unreachable' } }, 500);
});
