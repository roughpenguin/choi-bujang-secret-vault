import config from '../aleph.config.json' with { type: 'json' };
import { RULE_IDS } from '../src/decider.mjs';
import { requireDevice } from '../src/device-access.mjs';
import { createLoginVerifier } from '../src/verify-login.mjs';
import { events } from '../src/stage12.mjs';

let verify;
const reply = (status, body) => Response.json(body, {status, headers:{'Cache-Control':'no-store'}});

export default { async fetch(request) {
  if (request.method !== 'GET') return reply(405, {error:'GET 요청이 필요합니다.'});
  const auth = request.headers.get('authorization');
  if (!auth) return reply(401, {error:'로그인이 필요합니다.'});

  try {
    verify ??= createLoginVerifier({config, supabaseSecretKey:process.env.SUPABASE_SECRET_KEY});
    const identity = await verify(auth);
    if (!identity) return reply(401, {error:'로그인을 확인해 주세요.'});
    const denied = await requireDevice(request, identity);
    if (denied) return denied;

    if (new URL(request.url).searchParams.get('checks') === '1') {
      const kinds = ['test_notes_anon','test_notes_no_proof','test_notes_device','test_restore_get'];
      const records = await Promise.all(kinds.map(async kind => {
        const rows = await events('GET', '?select=request_id,recorded_at,http_status,operation' +
          '&event_kind=eq.api_result&operation=eq.' + kind + '&order=recorded_at.desc,request_id.desc&limit=1');
        return rows[0] ?? null;
      }));
      return reply(200, {records: records.filter(Boolean)});
    }
    const rows = await events('GET', '?select=request_id,recorded_at,event_kind,operation,http_status,restore_version&order=recorded_at.desc,request_id.desc,event_kind.asc&limit=50');
    return reply(200, {rules:RULE_IDS, rows, checkedAt:new Date().toISOString()});
  } catch {
    return reply(503, {error:'작전실 기록을 조회할 수 없습니다.'});
  }
}};
