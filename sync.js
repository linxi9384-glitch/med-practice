const syncGroups = ['marks', 'stars', 'runs', 'seq', 'study'];
const syncEncoder = new TextEncoder();
const syncDecoder = new TextDecoder();
let syncDb, syncState, syncAuth, syncKey, syncTimer, syncJob, syncRetry = 3000;
let activeSyncEndpoint;
let syncStatus = '正在连接同步服务';

function syncStorage() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('med-practice-sync' + account.suffix, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('local');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function syncLocal(action, value) {
  return new Promise((resolve, reject) => {
    const tx = syncDb.transaction('local', action === 'get' ? 'readonly' : 'readwrite');
    const bucket = tx.objectStore('local');
    const req = action === 'get' ? bucket.get('account') : bucket.put(value, 'account');
    tx.oncomplete = () => resolve(req.result);
    tx.onabort = () => reject(tx.error);
  });
}

function persistSync() {
  return syncLocal('put', syncState).catch(() => setSyncStatus('无法保存同步数据'));
}

function setSyncStatus(text) {
  syncStatus = text;
  for (const status of document.querySelectorAll('.sync-status')) status.textContent = text;
}

async function giveHistoryIds() {
  await Promise.all(p.history.filter(item => !item.id).map(async item => {
    const input = JSON.stringify([item.s, item.title, item.date, item.good, item.total]);
    const hash = await crypto.subtle.digest('SHA-256', syncEncoder.encode(input));
    item.id = syncHex(hash);
  }));
  store[progressKey] = JSON.stringify(p);
}

function syncHex(bytes) {
  return Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, '0')).join('');
}

function progressRecords() {
  const records = {};
  for (const group of syncGroups) {
    for (const [id, value] of Object.entries(p[group] ?? {})) records[`${group}/${id}`] = JSON.stringify(value);
  }
  for (const item of p.history) records[`history/${item.id}`] = JSON.stringify(item);
  return records;
}

function captureProgress() {
  if (!syncState?.enrolled) return;
  const snapshot = progressRecords();
  const older = syncState.observed;
  let changed = false;
  for (const id of new Set([...Object.keys(snapshot), ...Object.keys(older)])) {
    if (snapshot[id] === older[id]) continue;
    syncState.pending[id] = {text: snapshot[id] ?? 'null'};
    changed = true;
  }
  if (!changed) return;
  syncState.observed = snapshot;
  persistSync();
  scheduleSync();
}

function applySyncProgress() {
  if (!syncState?.enrolled) return;
  captureProgress();
  const currentRecords = {...syncState.records, ...syncState.pending};
  const next = Object.fromEntries(syncGroups.map(group => [group, {}]));
  next.history = [];
  for (const [id, {text}] of Object.entries(currentRecords)) {
    if (text === 'null') continue;
    const [group, key] = id.split('/');
    const value = JSON.parse(text);
    if (group === 'history') next.history.push(value);
    else if (syncGroups.includes(group)) next[group][key] = value;
  }
  next.history.sort((a, b) => (b.timestamp || Date.parse(b.date) || 0) - (a.timestamp || Date.parse(a.date) || 0));
  const previous = syncState.observed;
  Object.assign(p, next);
  syncState.observed = progressRecords();
  const changed = [...new Set([...Object.keys(previous), ...Object.keys(syncState.observed)])]
    .some(name => previous[name] !== syncState.observed[name]);
  if (changed) store[progressKey] = JSON.stringify(p);
  persistSync();
  return changed;
}

function loadSyncedExplanations() {
  for (const [id, {text}] of Object.entries({...syncState.records, ...syncState.pending})) {
    if (id.startsWith('ai/') && text !== 'null') cache.set(id.slice(3), JSON.parse(text));
  }
}

async function rememberExplanation(id, answer) {
  cache.set(id, answer);
  if (!syncState) return;
  syncState.pending[`ai/${id}`] = {text: JSON.stringify(answer)};
  await persistSync();
  scheduleSync();
}

async function openProgressSync(raw) {
  try {
    const derivation = await crypto.subtle.importKey('raw', raw, {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
    syncAuth = syncHex(await crypto.subtle.sign('HMAC', derivation, syncEncoder.encode('med-practice sync auth v1')));
    const bytes = await crypto.subtle.sign('HMAC', derivation, syncEncoder.encode('med-practice sync records v1'));
    syncKey = await crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
    await giveHistoryIds();
    syncDb = await syncStorage();
    syncState = await syncLocal('get') || {records: {}, pending: {}, observed: {}, version: 0, enrolled: false};
    loadSyncedExplanations();
    captureProgress();
    if (!syncEndpoints.length) return setSyncStatus('仅保存在本机 · 云同步待开通');
    const refresh = () => {if (!document.hidden) scheduleSync(0);};
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online', refresh);
    window.addEventListener('pageshow', refresh);
    window.addEventListener('focus', refresh);
    setInterval(refresh, 25000);
    scheduleSync(0);
  } catch {
    setSyncStatus('同步暂不可用 · 进度保存在本机');
  }
}

function scheduleSync(delay = 750) {
  if (!syncEndpoints.length || !syncState) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    if (syncJob) {
      scheduleSync();
      return;
    }
    syncJob = syncNow().finally(() => {syncJob = null;});
  }, delay);
}

class SyncHttpError extends Error {
  constructor(status) {
    super(`同步服务 ${status}`);
    this.status = status;
  }
}

async function requestSync(method, suffix = '', rows, resource = 'state', keepalive = false) {
  const endpoints = activeSyncEndpoint
    ? [activeSyncEndpoint, ...syncEndpoints.filter(endpoint => endpoint !== activeSyncEndpoint)]
    : syncEndpoints;
  const headers = {Authorization: `Bearer ${syncAuth}`};
  const body = rows ? JSON.stringify(rows) : undefined;
  if (body) headers['Content-Type'] = 'application/json';
  let failure;
  for (const endpoint of endpoints) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6500);
    try {
      const response = await fetch(`${endpoint}/${resource}${suffix}`, {
        method, headers, body, signal: controller.signal, cache: 'no-store',
        credentials: 'omit', redirect: 'error', keepalive,
      });
      if (!response.ok) throw new SyncHttpError(response.status);
      const data = await response.json();
      activeSyncEndpoint = endpoint;
      return data;
    } catch (error) {
      if (error.status === 400 || error.status === 413 || (resource === 'reminders' && error.status === 429)) throw error;
      if (!failure || error instanceof SyncHttpError) failure = error;
    } finally {
      clearTimeout(timeout);
    }
  }
  throw failure;
}

async function sealRecord(name, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({name: 'AES-GCM', iv, additionalData: syncEncoder.encode(name)}, syncKey, syncEncoder.encode(text));
  const result = new Uint8Array(iv.length + cipher.byteLength);
  result.set(iv);
  result.set(new Uint8Array(cipher), iv.length);
  return result.toBase64 ? result.toBase64() : btoa(Array.from(result, n => String.fromCharCode(n)).join(''));
}

async function readSyncPage() {
  const updates = await requestSync('GET', `?since=${syncState.version}`);
  const parsed = await Promise.all(updates.rows.map(async ({name, version, payload}) => {
    const data = Uint8Array.from(atob(payload), c => c.charCodeAt(0));
    const clear = await crypto.subtle.decrypt({name: 'AES-GCM', iv: data.slice(0, 12), additionalData: syncEncoder.encode(name)}, syncKey, data.slice(12));
    return [name, {text: syncDecoder.decode(clear), version}];
  }));
  Object.assign(syncState.records, Object.fromEntries(parsed));
  syncState.version = updates.version;
  return updates.more;
}

async function syncNow() {
  if (!navigator.onLine) {
    setSyncStatus('离线 · 进度已保存在本机');
    return;
  }
  setSyncStatus('正在同步');
  try {
    let more;
    do { more = await readSyncPage(); } while (more);
    if (!syncState.enrolled) {
      for (const [name, text] of Object.entries(progressRecords())) {
        if (!(name in syncState.records)) syncState.pending[name] = {text, imported: true};
      }
      syncState.observed = progressRecords();
      syncState.enrolled = true;
    }
    for (let batch = 0; batch < 25; batch++) {
      const candidates = Object.entries(syncState.pending).slice(0, 20);
      if (!candidates.length) break;
      const outbound = [];
      let size = 0;
      for (const [name, operation] of candidates) {
        const previous = syncState.records[name];
        if (previous && (operation.imported || previous.text === operation.text)) {
          if (syncState.pending[name] === operation) delete syncState.pending[name];
          continue;
        }
        const payload = await sealRecord(name, operation.text);
        size += payload.length;
        if (size > 1_700_000) break;
        outbound.push({name, operation, payload, previous});
      }
      if (!outbound.length) continue;
      const {accepted} = await requestSync('PATCH', '', outbound.map(({name, payload, previous}) => [name, payload, previous?.version ?? 0]));
      do { more = await readSyncPage(); } while (more);
      for (const {name, operation} of outbound) {
        if (accepted.includes(name) && syncState.pending[name] === operation) delete syncState.pending[name];
      }
      await persistSync();
    }
    loadSyncedExplanations();
    // Allow late-arriving exam preferences to load, but never replace a form being edited.
    if (document.querySelector('#content') && !document.querySelector('#go[data-edited], #options input:focus') && applySyncProgress()) home(page, s);
    await persistSync();
    syncRetry = 3000;
    setSyncStatus(Object.keys(syncState.pending).length ? '同步仍在进行' : '已同步');
    if (Object.keys(syncState.pending).length) scheduleSync();
  } catch (error) {
    loadSyncedExplanations();
    await persistSync();
    if (error.status === 401) {
      setSyncStatus('同步登录失败 · 进度仍在本机');
    } else if (error.status === 400 || error.status === 413) {
      setSyncStatus('有记录暂未上传 · 进度仍在本机');
      return;
    } else {
      setSyncStatus(navigator.onLine ? '同步暂未连通 · 将重试' : '离线 · 进度已保存在本机');
    }
    scheduleSync(syncRetry);
    syncRetry = Math.min(syncRetry * 2, 30000);
  }
}
