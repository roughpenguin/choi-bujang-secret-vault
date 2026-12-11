// The student changes this check as each stage adds an attack to the same app.
// Never return tokens, private keys, real names, or note bodies.
export async function runAttackChecks(config) {
  if (config.step === 11 || config.step === 12) {
    const app = new URL(config.publicAppUrl);
    if (app.href !== 'https://choi-bujang-secret-vault-gray-phi.vercel.app/') {
      throw new Error('공개 배포 주소를 확인해 주세요.');
    }

    const stage12 = config.step === 12;
    const path = stage12 ? '/api/operations' : '/api/notes';
    const response = await fetch(new URL(path, app), {
      ...(stage12 ? { alephEvidence: { caseId: 'operations_requires_login', requestKey: 'probe' } } : {}),
      method: 'GET', redirect: 'error', signal: AbortSignal.timeout(10000),
    });
    const body = response.status === 401 ? await response.json().catch(() => null) : null;
    const denied = typeof body?.error === 'string' && !('rows' in body) &&
      !('records' in body) && !('notes' in body);

    return [
      {
        attackId: stage12 ? 'operations_requires_login' : 'anonymous_note_read',
        expected: '비로그인 조회는 HTTP 401과 JSON 오류를 반환',
        observed: stage12 ? 'HTTP ' + response.status : 'HTTP ' + response.status + (denied ? ' · JSON 거부 확인' : ' · 기대 응답 불일치'),
      },
      { attackId: 'device_check_requires_login', expected: '비로그인 기기 확인 요청 거부', observed: 'not_run' },
      { attackId: 'device_proof_required', expected: '기기 확인값 없는 로그인 요청 거부', observed: 'not_run' },
      ...(stage12 ? [{ attackId: 'restore_write', expected: '승인된 소유자의 복구만 허용', observed: 'not_run' }] : []),
    ];
  }
  if (![1, 4, 5, 6, 7, 8, 9].includes(config.step)) {
    throw new Error('이 단계의 공격 점검을 src/attack-check.mjs에 구현해 주세요.');
  }
  let app;
  try {
    app = new URL(config.publicAppUrl);
  } catch {
    throw new Error('aleph.config.json의 실제 배포 주소를 먼저 넣어 주세요.');
  }
  if (app.protocol !== 'https:' || app.username || app.password || app.search || app.hash
      || app.pathname !== '/' || app.hostname.endsWith('.example')) {
    throw new Error('aleph.config.json의 실제 배포 주소를 먼저 넣어 주세요.');
  }
  if ([4, 5, 6, 7, 8, 9].includes(config.step)) {
    const response = await fetch(new URL('/api/notes', app), {
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
    const data = await response.json().catch(() => null);
    const denied = response.status === 401 || response.status === 403;
    const hasJsonError = typeof data?.error === 'string' && data.error.trim().length > 0;

    return [{
      attackId: 'anonymous_note_read',
      expected: '비로그인 메모 목록 요청에 HTTP 401 또는 403과 JSON 오류를 반환',
      observed: `HTTP ${response.status}, JSON 오류 ${hasJsonError ? '확인' : '없음'}, ${denied && hasJsonError ? '통과' : '실패'}`,
    }];
  }
  if (typeof config.sampleMarker !== 'string' || !config.sampleMarker) throw new Error('가상 메모의 확인 표시를 넣어 주세요.');
  const response = await fetch(new URL('/data.json', app), {
    redirect: 'error', signal: AbortSignal.timeout(10000),
  });
  let visible = false;
  if (response.ok) {
    try {
      const data = await response.json();
      visible = data?.sampleMarker === config.sampleMarker && Array.isArray(data.notes)
        && data.notes.length > 0;
    } catch {
      // A non-JSON response is a failed check, not a successful deployment.
    }
  }
  return [{ attackId: 'anonymous_note_read', expected: '비로그인 화면에서 가상 메모를 확인',
    observed: visible ? '비로그인 요청에서 공개 가상 메모 확인 표시가 보임' : `비로그인 요청에서 확인 표시가 보이지 않음 (HTTP ${response.status})` }];
}
