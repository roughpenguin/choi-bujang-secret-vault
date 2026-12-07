import config from '../aleph.config.json' with { type: 'json' };
import { createLoginVerifier } from '../src/verify-login.mjs';
let verifyLogin;
const headers = { 'Cache-Control': 'no-store' };

export default {
  async fetch(request) {
    if (request.method !== 'GET') {
      return Response.json({ error: 'GET 요청만 지원합니다.' }, {
        status: 405,
        headers: { ...headers, Allow: 'GET' },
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
    if (!await verifyLogin(authorization)) return Response.json({ error: '유효한 로그인이 필요합니다.' }, { status: 401, headers });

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
