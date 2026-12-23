const recordName = /^(?:(?:marks|stars|ai)\/[a-f0-9]{12}|(?:runs|seq|study)\/[0-9]+|history\/[a-f0-9-]{16,64})$/;
const maxBatch = 20;
const maxPage = 80;
const maxBody = 2_000_000;

function authorized(value, expected) {
  if (typeof expected !== 'string' || expected.length !== 64 || !value || value.length !== 71) return false;
  const actual = new TextEncoder().encode(value);
  const required = new TextEncoder().encode(`Bearer ${expected}`);
  let difference = 0;
  for (let i = 0; i < actual.length; i++) difference |= actual[i] ^ required[i];
  return difference === 0 && actual.length === required.length;
}

async function parseBody(request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let length = 0;
  let body = '';
  while (true) {
    const {done, value} = await reader.read();
    if (done) return JSON.parse(body + decoder.decode());
    length += value.length;
    if (length > maxBody) {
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
    if (origin !== env.SITE_ORIGIN || url.pathname !== '/state') return new Response(null, {status: 404});
    const headers = {
      'Access-Control-Allow-Origin': env.SITE_ORIGIN,
      'Access-Control-Allow-Methods': 'GET, PATCH, OPTIONS',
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
      (limited && /^(?:ai\/|runs\/(?!4$|1004$|24\d{10}$|340[12358]$)|seq\/(?!4$)|study\/(?!4$|140[12358]$))/.test(row[0])) ||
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
