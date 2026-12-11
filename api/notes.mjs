import { withJournal } from '../src/stage12.mjs';
import { requireDevice } from '../src/device-access.mjs';
import config from '../aleph.config.json' with { type: 'json' };
import { createLoginVerifier } from '../src/verify-login.mjs';
let verifyLogin;
const headers = { 'Cache-Control': 'no-store' };

async function handleNote(request, noteId, ownerId, projectUrl, secretKey) {
  const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  if (!uuid.test(noteId)) return Response.json({ error: '올바른 메모 ID가 필요합니다.' }, { status: 400, headers });

  const options = {
    method: request.method === 'PUT' ? 'PATCH' : request.method,
    headers: { apikey: secretKey, Prefer: 'return=representation' },
    signal: AbortSignal.timeout(5000),
  };
  if (request.method === 'PUT') {
    const input = await request.json().catch(() => null);
    if (typeof input?.title !== 'string' || typeof input?.body !== 'string') {
      return Response.json({ error: '제목과 본문을 확인해 주세요.' }, { status: 400, headers });
    }
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify({ note: { title: input.title, content: input.body } });
  }

  try {
    const url = new URL('/rest/v1/notes', projectUrl);
    url.searchParams.set('select', 'note_id,note,owner_id');
    url.searchParams.set('note_id', 'eq.' + noteId);
    url.searchParams.set('owner_id', 'eq.' + ownerId);
    const response = await fetch(url, options);
    if (!response.ok) throw new Error('DB 요청 실패');
    const [row] = await response.json();
    if (!row || row.owner_id !== ownerId) {
      return Response.json({ error: '메모를 찾을 수 없습니다.' }, { status: 404, headers });
    }
    if (request.method === 'DELETE') return new Response(null, { status: 204, headers });
    return Response.json({ id: row.note_id, title: row.note.title, body: row.note.content }, { headers });
  } catch {
    return Response.json({ error: '메모 요청을 처리하지 못했습니다.' }, { status: 502, headers });
  }
}

const handler = {
  async fetch(request) {
    const url = new URL(request.url);
    const segments = url.pathname.split("/").filter(Boolean);
    const noteId = segments.length === 3 && segments[0] === "api" && segments[1] === "notes"
      ? segments[2] : url.searchParams.get("noteId");
    const methods = noteId === null ? ['GET', 'POST'] : ['GET', 'PUT', 'DELETE'];
    if (!methods.includes(request.method)) {
      return Response.json({ error: '지원하지 않는 요청 방식입니다.' }, {
        status: 405,
        headers: { ...headers, Allow: methods.join(', ') },
      });
    }

    const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
    if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) {
      return Response.json({ error: '자료 서버가 구성되지 않았습니다.' }, {
        status: 503,
        headers,
      });
    }

    const authorization = request.headers.get('authorization');
    if (!authorization) return Response.json({ error: '로그인이 필요합니다.' }, { status: 401, headers });
    try {
      verifyLogin ??= createLoginVerifier({ config, supabaseSecretKey: SUPABASE_SECRET_KEY });
    } catch {
      return Response.json({ error: '로그인 서버 구성을 확인해 주세요.' }, { status: 503, headers });
    }
    const identity = await verifyLogin(authorization);
    if (!identity) return Response.json({ error: '유효한 로그인이 필요합니다.' }, { status: 401, headers });

    const deviceError = await requireDevice(request, identity);
    if (deviceError) return deviceError;
    if (noteId !== null) {
      return handleNote(request, noteId, identity.userId, SUPABASE_URL, SUPABASE_SECRET_KEY);
    }

    if (request.method === 'POST') {
      let input;
      try {
        input = await request.json();
      } catch {
        return Response.json({ error: 'JSON 형식을 확인해 주세요.' }, { status: 400, headers });
      }

      const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
      if (typeof input?.title !== 'string' || typeof input?.body !== 'string'
          || (input.id !== undefined && (typeof input.id !== 'string' || !uuid.test(input.id)))) {
        return Response.json({ error: '메모 제목, 본문 또는 ID를 확인해 주세요.' }, { status: 400, headers });
      }

      const row = {
        owner_id: identity.userId,
        note: { title: input.title, content: input.body },
      };
      if (input.id !== undefined) row.note_id = input.id;

      try {
        const url = new URL('/rest/v1/notes', SUPABASE_URL);
        url.searchParams.set('select', 'note_id');
        const response = await fetch(url, {
          method: 'POST',
          headers: { apikey: SUPABASE_SECRET_KEY, 'Content-Type': 'application/json', Prefer: 'return=representation' },
          body: JSON.stringify(row),
          signal: AbortSignal.timeout(5000),
        });
        if (response.status === 409) {
          return Response.json({ error: '기존 메모 ID와 충돌합니다.' }, { status: 409, headers });
        }
        if (!response.ok) throw new Error('저장 실패');
        const [saved] = await response.json();
        if (!uuid.test(saved?.note_id ?? '')) throw new Error('UUID 응답 없음');
        return Response.json({ id: saved.note_id }, { status: 201, headers });
      } catch {
        return Response.json({ error: '메모를 저장할 수 없습니다.' }, { status: 502, headers });
      }
    }

    try {
      const url = new URL('/rest/v1/notes', SUPABASE_URL);
      url.searchParams.set('select', 'note_id,note');
      url.searchParams.set('owner_id', 'eq.' + identity.userId);
      url.searchParams.set('order', 'id.asc');
      const response = await fetch(url, {
        headers: { apikey: SUPABASE_SECRET_KEY },
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw new Error('자료 조회 실패');

      const rows = await response.json();
      const notes = rows.map(({ note_id, note }) => ({
        id: note_id,
        title: note.title,
        content: note.content,
      }));
      return Response.json({ notes }, { headers });
    } catch {
      return Response.json({ error: '자료를 불러올 수 없습니다.' }, {
        status: 502,
        headers,
      });
    }
  },
};
export default withJournal('notes', handler);
