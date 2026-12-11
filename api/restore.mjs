import { withJournal } from '../src/stage12.mjs';
import { requireDevice } from '../src/device-access.mjs';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import config from '../aleph.config.json' with { type: 'json' };
import { createLoginVerifier } from '../src/verify-login.mjs';

const targetId = '36488a7c-fee8-43a0-8290-bb59dac0582b';
const headers = { 'Cache-Control': 'no-store' };
let verifyLogin;

function error(status, message) {
  return Response.json({ error: message }, { status, headers });
}

const handler = {
  async fetch(request) {
    if (request.method !== 'POST') {
      return new Response(null, { status: 405, headers: { ...headers, Allow: 'POST' } });
    }
    const authorization = request.headers.get('authorization');
    if (!authorization) return error(401, '로그인이 필요합니다.');

    const { SUPABASE_URL, SUPABASE_SECRET_KEY, STAGE10_NOTE_SNAPSHOT } = process.env;
    let snapshot, note, identity, table;
    try {
      table = new URL('/rest/v1/notes', SUPABASE_URL);
      if (table.origin !== new URL(config.identityProvider.issuer).origin) throw new Error();
      verifyLogin ??= createLoginVerifier({ config, supabaseSecretKey: SUPABASE_SECRET_KEY });
      identity = await verifyLogin(authorization);
      if (!identity) return error(401, '유효한 로그인이 필요합니다.');

    const deviceError = await requireDevice(request, identity);
    if (deviceError) return deviceError;
      snapshot = JSON.parse(STAGE10_NOTE_SNAPSHOT);
      if (snapshot.noteId !== targetId || typeof snapshot.noteJson !== 'string' ||
          createHash('sha256').update(snapshot.noteJson, 'utf8').digest('hex') !== snapshot.sha256) {
        throw new Error();
      }
      if (identity.kind !== 'student' || identity.userId !== snapshot.ownerId) {
        return error(403, '복구 권한이 없습니다.');
      }
      note = JSON.parse(snapshot.noteJson);
      if (typeof note?.title !== 'string' || typeof note?.content !== 'string') throw new Error();
    } catch {
      return error(503, '복구 설정과 백업을 확인해 주세요.');
    }

    try {
      table.searchParams.set('select', 'note_id,owner_id,note');
      const target = new URL(table);
      target.searchParams.set('note_id', 'eq.' + targetId);
      target.searchParams.set('owner_id', 'eq.' + identity.userId);

      async function write(url, method, body) {
        return fetch(url, {
          method,
          headers: {
            apikey: SUPABASE_SECRET_KEY,
            'Content-Type': 'application/json',
            Prefer: 'return=representation',
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(5000),
          redirect: 'error',
        });
      }

      let response = await write(target, 'PATCH', { note });
      if (!response.ok) throw new Error();
      let rows = await response.json();
      if (Array.isArray(rows) && rows.length === 0) {
        response = await write(table, 'POST', { note_id: targetId, owner_id: identity.userId, note });
        if (response.status === 409) return error(409, '복구 대상 ID가 충돌합니다.');
        if (!response.ok) throw new Error();
        rows = await response.json();
      }

      const row = rows?.[0];
      if (rows?.length !== 1 || row?.note_id !== targetId || row.owner_id !== identity.userId ||
          !isDeepStrictEqual(row.note, note)) throw new Error();
      return Response.json({ restored: true, id: targetId }, { headers });
    } catch {
      return error(502, '복구 결과를 확인할 수 없습니다.');
    }
  },
};
export default withJournal('restore', handler);
