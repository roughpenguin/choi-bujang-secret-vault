import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import {
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from '@simplewebauthn/server';

const reply = (status, body) => Response.json(body, {
  status, headers: { 'Cache-Control': 'no-store' },
});
const fail = (status, error) => reply(status, { error });
const digest = (proof, authorization) =>
  createHash('sha256').update(proof).update('\0').update(authorization).digest('hex');
let accessDb;

export async function checkDevice(db, owner, authorization, input, app) {
  if (input.action === 'check-options') {
    const { data, error } = await db.from('stage11_devices')
      .select('credential_id').eq('owner_id', owner).not('approved_at', 'is', null);
    if (error) throw error;
    if (!data.length) return fail(403, '관리자가 승인한 기기가 아직 없습니다.');

    const options = await generateAuthenticationOptions({
      rpID: app.hostname, userVerification: 'required', timeout: 120000,
      allowCredentials: data.map(row => ({ id: row.credential_id })),
    });
    const requestId = randomUUID();
    const { error: saveError } = await db.from('stage11_registration_requests').upsert({
      owner_id: owner, request_id: requestId, challenge: 'check:' + options.challenge,
      expires_at: new Date(Date.now() + 120000).toISOString(),
    }, { onConflict: 'owner_id' });
    if (saveError) throw saveError;
    return reply(200, { requestId, options });
  }

  const credential = input.credential;
  if (typeof input.requestId !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.requestId) ||
      typeof credential?.id !== 'string' || !/^[A-Za-z0-9_-]{1,2048}$/.test(credential.id)) {
    return fail(400, '기기 확인 요청 형식을 확인해 주세요.');
  }
  const { data: pending, error: pendingError } = await db
    .from('stage11_registration_requests').delete()
    .eq('owner_id', owner).eq('request_id', input.requestId)
    .like('challenge', 'check:%').gt('expires_at', new Date().toISOString())
    .select('challenge').maybeSingle();
  if (pendingError) throw pendingError;
  if (!pending) return fail(409, '기기 확인 시간이 지났습니다. 다시 확인해 주세요.');

  const { data: row, error } = await db.from('stage11_devices')
    .select('credential_id,public_key,sign_count,approved_at')
    .eq('credential_id', credential.id).eq('owner_id', owner)
    .not('approved_at', 'is', null).maybeSingle();
  if (error) throw error;
  if (!row) return fail(403, '승인된 기기가 아닙니다.');

  const handle = credential.response?.userHandle;
  if (handle != null && handle !== Buffer.from(owner, 'utf8').toString('base64url')) {
    return fail(403, '기기의 등록 계정이 다릅니다.');
  }
  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response: credential,
      expectedChallenge: pending.challenge.slice('check:'.length),
      expectedOrigin: app.origin, expectedRPID: app.hostname,
      requireUserVerification: true,
      credential: {
        id: row.credential_id,
        publicKey: Buffer.from(row.public_key, 'base64url'),
        counter: Number(row.sign_count),
      },
    });
  } catch {
    return fail(403, '기기 서명을 확인하지 못했습니다.');
  }
  if (!verification.verified || verification.authenticationInfo.credentialDeviceType !== 'singleDevice') {
    return fail(403, '등록된 단일 기기에서 확인해 주세요.');
  }

  const proof = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  const { data: saved, error: writeError } = await db.from('stage11_devices')
    .update({
      sign_count: verification.authenticationInfo.newCounter,
      proof_hash: digest(proof, authorization),
      proof_expires_at: expiresAt,
    })
    .eq('credential_id', row.credential_id).eq('owner_id', owner)
    .eq('sign_count', row.sign_count).eq('approved_at', row.approved_at)
    .select('credential_id').maybeSingle();
  if (writeError) throw writeError;
  if (!saved) return fail(409, '기기 상태가 변경되었습니다. 다시 확인해 주세요.');
  return reply(200, { status: 'approved', proof, expiresAt });
}

export async function requireDevice(request, identity) {
  const proof = request.headers.get('x-device-proof') || '';
  const authorization = request.headers.get('authorization');
  if (!authorization || identity?.kind !== 'student' || !/^[A-Za-z0-9_-]{43}$/.test(proof)) {
    return fail(403, '승인된 기기에서 확인이 필요합니다.');
  }
  try {
    accessDb ??= createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await accessDb.from('stage11_devices')
      .select('credential_id').eq('owner_id', identity.userId)
      .eq('proof_hash', digest(proof, authorization))
      .not('approved_at', 'is', null).gt('proof_expires_at', new Date().toISOString())
      .maybeSingle();
    if (error) throw error;
    return data ? null : fail(403, '기기 승인을 다시 확인해 주세요.');
  } catch {
    return fail(503, '기기 승인 상태를 조회할 수 없습니다.');
  }
}