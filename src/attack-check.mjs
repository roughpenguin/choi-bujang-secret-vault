// The student changes this check as each stage adds an attack to the same app.
// Never return tokens, private keys, real names, or note bodies.
export async function runAttackChecks(config) {
  if (config.step === 11 || config.step === 12) {
    const extra = [];
    if (config.step === 12) {
      const { default: ops } = await import('../api/operations.mjs');
      const response = await ops.fetch(new Request(new URL('/api/operations', config.publicAppUrl)));
      const body = await response.json();
      if (response.status !== 401 || typeof body.error !== 'string' || 'rows' in body || 'records' in body) {
        throw new Error('작전실 비로그인 응답 점검 실패');
      }
      extra.push({
        attackId: 'operations_requires_login',
        expected: '비로그인 작전실 요청은 401, 기록 비공개',
        observed: '로컬 API HTTP ' + response.status + ', 오류 응답 확인',
      });
    }
    const { default: deviceApi } = await import('../api/device.mjs');
    const { requireDevice } = await import('./device-access.mjs');
    const origin = new URL(config.publicAppUrl).origin;

    const anonymous = await deviceApi.fetch(new Request(origin + '/api/device', {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'check-options' }),
    }));

    const missingProof = await requireDevice(
      new Request(origin + '/api/notes', {
        headers: { Authorization: 'Bearer local-test' },
      }),
      { kind: 'student', userId: 'local-test' },
    );

    if (anonymous.status !== 401 || missingProof?.status !== 403) {
      throw new Error(`11단계 로컬 점검 실패: 비로그인 ${anonymous.status}, 기기 확인값 없음 ${missingProof?.status}`);
    }
    return [
      ...extra,
      { attackId: 'device_check_requires_login', expected: '비로그인 기기 확인 요청 거부',
        observed: `로컬 API 응답 HTTP ${anonymous.status}` },
      { attackId: 'device_proof_required', expected: '기기 확인값이 없는 자료 요청 거부',
        observed: `로컬 서버 검사 응답 HTTP ${missingProof.status}` },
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
