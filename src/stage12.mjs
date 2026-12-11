import { randomUUID } from 'node:crypto';

export async function events(method, suffix, body) {
  const url = new URL('/rest/v1/stage12_events' + suffix, process.env.SUPABASE_URL);
  const response = await fetch(url, {
    method, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(3500),
    headers: { apikey: process.env.SUPABASE_SECRET_KEY, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw Error('event_store_unavailable');
  if (method === 'GET') return response.json();
}

export function withJournal(name, handler) {
  return { async fetch(request) {
    const id = randomUUID();
    const response = await handler.fetch(request);
    const method = ['GET','POST','PUT','DELETE','PATCH'].includes(request.method)
      ? request.method.toLowerCase() : 'other';
    const row = { request_id: id, operation: name + '_' + method, http_status: response.status };
    if (method === 'get' && request.headers.get('X-Stage12-Check') === '1') {
      const url = new URL(request.url);
      if (name === 'notes' && url.pathname === '/api/notes' && !url.search) {
        row.operation = !request.headers.has('authorization') ? 'test_notes_anon'
          : request.headers.has('x-device-proof') ? 'test_notes_device' : 'test_notes_no_proof';
      }
      if (name === 'restore' && url.pathname === '/api/restore' && !url.search) {
        row.operation = 'test_restore_get';
      }
    }
    const rows = [{ ...row, event_kind: 'api_result' }];
    if (name === 'restore' && response.ok) {
      const hash = JSON.parse(process.env.STAGE10_NOTE_SNAPSHOT).sha256;
      rows.push({ ...row, event_kind: 'restore_completed', restore_version: 'sha256-' + hash.slice(0, 16) });
    }

    let saved = true;
    try { await events('POST', '', rows); }
    catch { saved = false; console.warn('stage12_event_write_failed', id); }

    response.headers.set('X-Request-Id', id);
    response.headers.set('X-Event-Recorded', saved ? 'yes' : 'no');
    return response;
  }};
}
