import config from '../aleph.config.json' with { type: 'json' };
import { createLoginVerifier } from '../src/verify-login.mjs';
let verifyLogin;
const headers = { 'Cache-Control': 'no-store' };

export default {
  async fetch(request) {
    if (request.method !== 'GET' && request.method !== 'POST') {
      return Response.json({ error: 'GET과 POST 요청만 지원합니다.' }, {
        status: 405,
        headers: { ...headers, Allow: 'GET, POST' },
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
      url.searchParams.set('select', 'note');
      url.searchParams.set('order', 'id.asc');
      const response = await fetch(url, {
        headers: { apikey: SUPABASE_SECRET_KEY },
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw new Error('자료 조회 실패');

      const rows = await response.json();
      const notes = rows.map(({ note }) => ({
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
