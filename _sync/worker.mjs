const recordName = /^(?:(?:marks|stars|ai)\/[a-f0-9]{12}|(?:runs|seq|study)\/[0-9]+|history\/[a-f0-9-]{16,64})$/;
const maxBatch = 20;
const maxPage = 80;
const maxBody = 2_000_000;
const dayMs = 86_400_000;
const chinaOffset = 8 * 3_600_000;
const dayNumber = time => Math.floor((time + chinaOffset) / dayMs);
const dayLabel = day => new Date(day * dayMs).toISOString().slice(0, 10);
// Public IDs route reminders without exposing account keys or unmasked names.
const rankAccounts = [['sync', 'b***', 'r1'], ['limited', 's***', 'r2'], ['extra', 'f***', 'r3']];
const reminderWindow = 60_000;
const reminderId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

async function onlineTime(request, env, account, respond) {
  const now = Date.now();
  if (request.method === 'GET') {
    const day = dayLabel(dayNumber(now));
    const {results} = await env.DB.prepare(
      'SELECT account, SUM(CASE WHEN day = ? THEN milliseconds ELSE 0 END) AS today, SUM(milliseconds) AS total FROM online_time GROUP BY account'
    ).bind(day).all();
    const byAccount = new Map(results.map(row => [row.account, row]));
    return respond({day, reminderCooldown: account === 'sync' ? 0 : reminderWindow, rows: rankAccounts.map(([key, label, id]) => ({
      id, label, self: key === account, today: Math.floor((byAccount.get(key)?.today ?? 0) / 1000),
      total: Math.floor((byAccount.get(key)?.total ?? 0) / 1000),
    }))});
  }
  if (request.method !== 'POST') return respond({error: 'method'}, 405);
  let period;
  try { period = await parseBody(request, 128); } catch { return respond({error: 'invalid JSON'}, 400); }
  if (!Array.isArray(period) || period.length !== 2 || !period.every(Number.isSafeInteger))
    return respond({error: 'invalid interval'}, 400);
  const [start, observedEnd] = period;
  const end = Math.min(observedEnd, now);
  if (observedEnd - start > 22_000 || start < now - 90_000 || observedEnd > now + 5_000 || start >= end)
    return respond({error: 'invalid interval'}, 400);
  // A shared per-day watermark credits overlapping reports from multiple devices only once.
  const update = env.DB.prepare(`INSERT INTO online_time (account, day, milliseconds, through)
    VALUES (?, ?, ? - ?, ?)
    ON CONFLICT(account, day) DO UPDATE SET
      milliseconds = online_time.milliseconds + MAX(0, excluded.through - MAX(online_time.through, ?)),
      through = MAX(online_time.through, excluded.through)`);
  const writes = [];
  for (let cursor = start; cursor < end;) {
    const day = dayNumber(cursor);
    const stop = Math.min(end, (day + 1) * dayMs - chinaOffset);
    writes.push(update.bind(account, dayLabel(day), stop, cursor, stop, cursor));
    cursor = stop;
  }
  await env.DB.batch(writes);
  return respond({ok: true});
}

async function reminders(request, env, account, respond) {
  const now = Date.now();
  const cutoff = now - reminderWindow;
  if (request.method === 'GET') {
    const after = Number(new URL(request.url).searchParams.get('after') ?? '0');
    if (!Number.isSafeInteger(after) || after < 0) return respond({error: 'invalid cursor'}, 400);
    const regular = env.DB.prepare(
      'SELECT id, sender FROM reminders WHERE recipient = ? AND sent_at > ? ORDER BY sent_at, sender'
    ).bind(account, cutoff);
    const burst = env.DB.prepare(
      'SELECT MAX(seq) AS cursor, COUNT(*) AS count FROM owner_reminders WHERE recipient = ? AND sent_at > ? AND seq > ?'
    ).bind(account, cutoff, after);
    const [regularResult, burstResult] = await env.DB.batch([regular, burst]);
    const labels = new Map(rankAccounts.map(([key, label]) => [key, label]));
    const rows = regularResult.results.map(({id, sender}) => ({id, from: labels.get(sender)}));
    const {cursor, count} = burstResult.results[0];
    if (count) rows.push({id: `owner:${cursor}`, from: labels.get('sync'), cursor, count});
    return respond({rows});
  }
  if (request.method !== 'POST') return respond({error: 'method'}, 405);
  let body;
  try { body = await parseBody(request, 128); } catch { return respond({error: 'invalid JSON'}, 400); }
  const recipient = rankAccounts.find(([, , id]) => id === body?.to)?.[0];
  if (!recipient || recipient === account || typeof body.id !== 'string' || !reminderId.test(body.id))
    return respond({error: 'invalid reminder'}, 400);
  if (account === 'sync') {
    // Keep each click for the next poll, and ignore retries of the same request.
    await env.DB.batch([
      env.DB.prepare('DELETE FROM owner_reminders WHERE sent_at <= ?').bind(cutoff),
      env.DB.prepare('INSERT OR IGNORE INTO owner_reminders (recipient, id, sent_at) VALUES (?, ?, ?)').bind(recipient, body.id, now),
    ]);
    return respond({ok: true, cooldown: 0});
  }
  const write = env.DB.prepare(`INSERT INTO reminders (sender, recipient, id, sent_at) VALUES (?, ?, ?, ?)
    ON CONFLICT (sender, recipient) DO UPDATE SET id = excluded.id, sent_at = excluded.sent_at
      WHERE reminders.sent_at <= ? AND reminders.id <> excluded.id`).bind(account, recipient, body.id, now, cutoff);
  const read = env.DB.prepare('SELECT id, sent_at FROM reminders WHERE sender = ? AND recipient = ?').bind(account, recipient);
  const [, current] = await env.DB.batch([write, read]);
  const latest = current.results[0];
  // A retry through the other endpoint uses the same ID and does not resend.
  if (latest.id !== body.id) return respond({error: 'cooldown'}, 429);
  return respond({ok: true, cooldown: Math.max(0, latest.sent_at + reminderWindow - now)});
}

function authorized(value, expected) {
  if (typeof expected !== 'string' || expected.length !== 64 || !value || value.length !== 71) return false;
  const actual = new TextEncoder().encode(value);
  const required = new TextEncoder().encode(`Bearer ${expected}`);
  let difference = 0;
  for (let i = 0; i < actual.length; i++) difference |= actual[i] ^ required[i];
  return difference === 0 && actual.length === required.length;
}

async function parseBody(request, limit = maxBody) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let length = 0;
  let body = '';
  while (true) {
    const {done, value} = await reader.read();
    if (done) return JSON.parse(body + decoder.decode());
    length += value.length;
    if (length > limit) {
      await reader.cancel();
      return null;
    }
    body += decoder.decode(value, {stream: true});
  }
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    const url = new URL(request.url);
    if (origin !== env.SITE_ORIGIN || !['/state', '/online', '/reminders'].includes(url.pathname)) return new Response(null, {status: 404});
    const headers = {
      'Access-Control-Allow-Origin': env.SITE_ORIGIN,
      'Access-Control-Allow-Methods': 'GET, PATCH, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Cache-Control': 'no-store',
      'Vary': 'Origin',
    };
    const respond = (data, status = 200) => Response.json(data, {status, headers});
    if (request.method === 'OPTIONS') return new Response(null, {status: 204, headers});
    const auth = request.headers.get('Authorization');
    const owner = authorized(auth, env.SYNC_TOKEN);
    const limited = authorized(auth, env.LIMITED_SYNC_TOKEN);
    const extra = authorized(auth, env.EXTRA_SYNC_TOKEN);
    if (Number(owner) + Number(limited) + Number(extra) !== 1) return respond({error: 'unauthorized'}, 401);
    // Table names come exclusively from the authenticated account, never from the request.
    const prefix = owner ? 'sync' : limited ? 'limited' : 'extra';
    if (url.pathname === '/online') return onlineTime(request, env, prefix, respond);
    if (url.pathname === '/reminders') return reminders(request, env, prefix, respond);
    const records = `${prefix}_records`;
    const revision = `${prefix}_revision`;
    if (request.method === 'GET') {
      const since = Number(url.searchParams.get('since') ?? '0');
      if (!Number.isSafeInteger(since) || since < 0) return respond({error: 'invalid version'}, 400);
      const {results} = await env.DB.prepare(`SELECT name, payload, version FROM ${records} WHERE version > ? ORDER BY version, name LIMIT ?`).bind(since, maxPage).all();
      const more = results.length === maxPage;
      const rows = more ? results.filter(row => row.version !== results.at(-1).version) : results;
      return respond({rows, more, version: rows.at(-1)?.version ?? since});
    }
    if (request.method !== 'PATCH') return respond({error: 'method'}, 405);
    let rows;
    try { rows = await parseBody(request); } catch { return respond({error: 'invalid JSON'}, 400); }
    if (!Array.isArray(rows) || !rows.length || rows.length > maxBatch || rows.some(row =>
      !Array.isArray(row) || row.length !== 3 || typeof row[0] !== 'string' || !recordName.test(row[0]) ||
      (limited && /^(?:ai\/|runs\/(?!4$|1004$|24\d{10}$|340[12358]$|4004$|54\d{10}$|640[12358]$)|seq\/(?!4$)|study\/(?!4$|140[12358]$))/.test(row[0])) ||
      typeof row[1] !== 'string' || row[1].length < 38 || row[1].length > 350_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(row[1]) ||
      !Number.isSafeInteger(row[2]) || row[2] < 0
    ) || new Set(rows.map(row => row[0])).size !== rows.length) return respond({error: 'invalid records'}, 400);
    const update = env.DB.prepare(`INSERT INTO ${records} (name, payload, version)
      SELECT ?, ?, version FROM ${revision} WHERE id = 1
      ON CONFLICT(name) DO UPDATE SET payload = excluded.payload, version = excluded.version
      WHERE ${records}.version = ?`);
    const statements = [env.DB.prepare(`UPDATE ${revision} SET version = version + 1 WHERE id = 1`)];
    for (const [name, payload, expected] of rows) {
      if (expected === 0) {
        statements.push(env.DB.prepare(`INSERT OR IGNORE INTO ${records} (name, payload, version)
          SELECT ?, ?, version FROM ${revision} WHERE id = 1`).bind(name, payload));
      } else {
        statements.push(update.bind(name, payload, expected));
      }
    }
    const result = await env.DB.batch(statements);
    return respond({accepted: rows.filter((_, i) => result[i + 1].meta.changes === 1).map(row => row[0])});
  }
};
