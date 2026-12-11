import { checkDevice } from '../src/device-access.mjs';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import config from '../aleph.config.json' with { type: 'json' };
import { createLoginVerifier } from '../src/verify-login.mjs';

const app = new URL(config.publicAppUrl);
const headers = { 'Cache-Control': 'no-store' };
const reply = (status, data) => Response.json(data, { status, headers });
let verifyLogin;
let db;

export default {
  async fetch(request) {
    if (request.method !== 'POST') {
      return new Response(null, { status: 405, headers: { ...headers, Allow: 'POST' } });
    }
    if (request.headers.get('origin') !== app.origin) {
      return reply(403, { error: '자료실 주소에서 요청해 주세요.' });
    }
    const authorization = request.headers.get('authorization');
    if (!authorization) return reply(401, { error: '로그인이 필요합니다.' });

    try {
      const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
      verifyLogin ??= createLoginVerifier({ config, supabaseSecretKey: SUPABASE_SECRET_KEY });
      const user = await verifyLogin(authorization);
      if (!user || user.kind !== 'student') {
        return reply(401, { error: '유효한 자료실 로그인이 필요합니다.' });
      }
      db ??= createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      });

      const input = await request.json().catch(() => null);
      if (input?.action === 'check-options' || input?.action === 'check-finish') {
        return await checkDevice(db, user.userId, authorization, input, app);
      }
      if (input?.action === 'register-options') {
        const options = await generateRegistrationOptions({
          rpName: 'BYTE BACK 자료실',
          rpID: app.hostname,
          userID: Buffer.from(user.userId, 'utf8'),
          userName: user.userId,
          attestationType: 'none',
          timeout: 120000,
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            residentKey: 'discouraged',
            userVerification: 'required',
          },
        });
        const requestId = randomUUID();
        const { error } = await db.from('stage11_registration_requests').upsert({
          owner_id: user.userId,
          request_id: requestId,
          challenge: options.challenge,
          expires_at: new Date(Date.now() + 120000).toISOString(),
        }, { onConflict: 'owner_id' });
        if (error) throw new Error('challenge storage');
        return reply(200, { requestId, options });
      }

      if (input?.action !== 'register-finish' || typeof input.requestId !== 'string' ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.requestId) ||
          !input.credential || typeof input.credential !== 'object') {
        return reply(400, { error: '기기 등록 요청을 확인해 주세요.' });
      }

      // 검증에 사용할 요청은 로그인 사용자별로 한 번만 꺼낸다.
      const { data: pending, error: readError } = await db
        .from('stage11_registration_requests').delete()
        .eq('owner_id', user.userId).eq('request_id', input.requestId)
        .gt('expires_at', new Date().toISOString())
        .select('challenge').maybeSingle();
      if (readError) throw new Error('challenge lookup');
      if (!pending) return reply(409, { error: '등록 요청이 만료되었습니다. 다시 요청해 주세요.' });

      let result;
      try {
        result = await verifyRegistrationResponse({
          response: input.credential,
          expectedChallenge: pending.challenge,
          expectedOrigin: app.origin,
          expectedRPID: app.hostname,
          requireUserVerification: true,
        });
      } catch {
        return reply(403, { error: '기기 등록 응답을 검증하지 못했습니다.' });
      }
      const info = result.registrationInfo;
      if (!result.verified || !info || info.credentialDeviceType !== 'singleDevice') {
        return reply(403, { error: '이 기기에만 보관되는 인증 수단이 필요합니다.' });
      }

      const { error: saveError } = await db.from('stage11_devices').insert({
        credential_id: info.credential.id,
        owner_id: user.userId,
        public_key: Buffer.from(info.credential.publicKey).toString('base64url'),
        sign_count: info.credential.counter,
      });
      if (saveError?.code === '23505') {
        return reply(409, { error: '이미 등록 요청이 있는 기기 인증 수단입니다.' });
      }
      if (saveError) throw new Error('device storage');
      return reply(201, { status: 'pending' });
    } catch {
      return reply(503, { error: '기기 등록 서비스를 사용할 수 없습니다.' });
    }
  },
};