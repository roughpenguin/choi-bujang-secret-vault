const cookieName = '__Host-aleph-refresh';
const cookieOptions = '; Path=/; Secure; HttpOnly; SameSite=Strict';

export default {
  async fetch(request) {
    const headers = new Headers({ 'Cache-Control': 'no-store' });
    const reply = (body, status = 200) => Response.json(body, { status, headers });
    if (request.method !== 'POST') {
      headers.set('Allow', 'POST');
      return reply({ error: 'POST 요청이 필요합니다.' }, 405);
    }
    if (request.headers.get('origin') !== new URL(request.url).origin) {
      return reply({ error: '요청 출처를 확인하세요.' }, 403);
    }
    const input = await request.json().catch(() => null);
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) return reply({ error: '서버 로그인 설정을 확인하세요.' }, 503);

    const refresh = (request.headers.get('cookie') || '').split(/;\s*/)
      .find(value => value.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
    const clear = () => headers.set('Set-Cookie', cookieName + '=; Max-Age=0' + cookieOptions);
    const options = {
      method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' },
      redirect: 'error', signal: AbortSignal.timeout(10000),
    };
    try {
      if (input?.action === 'logout') {
        const authorization = request.headers.get('authorization');
        if (authorization) {
          options.headers.Authorization = authorization;
          const result = await fetch(new URL('/auth/v1/logout?scope=local', url), options);
          if (!result.ok && result.status !== 401 && result.status !== 403) {
            return reply({ error: '로그아웃을 다시 시도해 주세요.' }, 502);
          }
        }
        clear();
        return reply({ signedOut: true });
      }
      let grant;
      if (input?.action === 'login' && typeof input.email === 'string' && typeof input.password === 'string') {
        grant = 'password';
        options.body = JSON.stringify({ email: input.email, password: input.password });
      } else if (input?.action === 'refresh') {
        if (!refresh) return reply({ error: '로그인이 필요합니다.' }, 401);
        grant = 'refresh_token';
        options.body = JSON.stringify({ refresh_token: refresh });
      } else {
        return reply({ error: '로그인 요청을 확인하세요.' }, 400);
      }
      const result = await fetch(new URL('/auth/v1/token?grant_type=' + grant, url), options);
      if (!result.ok) {
        if (result.status === 429) return reply({ error: '잠시 뒤 다시 시도해 주세요.' }, 429);
        if (result.status >= 500) return reply({ error: '로그인 서버가 응답하지 않습니다.' }, 502);
        if (grant === 'refresh_token') clear();
        return reply({ error: grant === 'password' ? '이메일·비밀번호와 계정 인증 상태를 확인하세요.' : '다시 로그인해 주세요.' }, 401);
      }
      const session = await result.json();
      if (typeof session.access_token !== 'string' || !/^[a-zA-Z0-9._~-]+$/.test(session.refresh_token || '') || !Number.isFinite(session.expires_in)) {
        return reply({ error: '로그인 서버 응답을 확인하세요.' }, 502);
      }
      headers.set('Set-Cookie', cookieName + '=' + session.refresh_token + '; Max-Age=2592000' + cookieOptions);
      return reply({ access_token: session.access_token, expires_in: session.expires_in });
    } catch {
      return reply({ error: '로그인 서버에 연결할 수 없습니다.' }, 502);
    }
  },
};
