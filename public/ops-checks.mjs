export function setupChecks({send, token, panel}) {
  const body = document.querySelector('#checks-body');
  const status = document.querySelector('#checks-status');
  const run = document.querySelector('#checks-run');
  const read = document.querySelector('#checks-read');
  let version = 0;

  const cases = [
    ['test_notes_device','3·4·11 승인 기기의 본인 메모 목록','200',200],
    ['test_notes_anon','2·3 비로그인 메모 목록','401',401],
    ['test_notes_no_proof','6·11 로그인 후 기기 확인값 누락','403',403],
    ['test_restore_get','10 복구 경로를 GET으로 조회','405',405],
    [null,'1 배포 식별 파일','배포 커밋 일치'],
    [null,'4·8 다른 소유자의 메모','자료 접근 거부'],
    [null,'5 원본 저장소 직접 조회','메모 비공개'],
    [null,'7 복합 이상 접속과 재확인','추가 확인 후 허용'],
    [null,'8 공지 쓰기','거부'],
    [null,'9 동일 사용자 10분 내 121건','회수 제안'],
    [null,'10 B의 메모 한 건 복구','ID·소유자·해시 일치'],
  ];

  function draw(records, attempts = null) {
    body.replaceChildren();
    for (const [key,label,expected,code] of cases) {
      const row = records.find(item => item.operation === key);
      const attempt = attempts?.get(key);
      let verdict = row ? (row.http_status === code ? '통과' : '실패') : '미실행';
      if (attempt && (!row || !attempt.saved || row.request_id !== attempt.id ||
          row.http_status !== attempt.code)) verdict = '이번 요청 대조 불가';

      const tr = document.createElement('tr');
      for (const value of [label, expected, attempt?.code ?? row?.http_status ?? '—',
          verdict, attempt ? (attempt.id || '—') : (row?.request_id ?? '—'),
          row && (!attempt || row.request_id === attempt.id) ? row.recorded_at : '—']) {
        const td = document.createElement('td');
        td.textContent = value;
        tr.append(td);
      }
      body.append(tr);
    }
  }

  async function load(execute) {
    const v = ++version;
    run.disabled = read.disabled = true;
    status.textContent = execute ? '조회 요청 4건 실행 중…' : '저장된 실측 결과 조회 중…';
    const attempts = new Map();
    try {
      if (execute) for (const [key] of cases.filter(item => item[0])) {
        if (v !== version || panel.hidden || !token()) return;
        const options = {
          method:'GET', cache:'no-store', credentials:'omit',
          redirect:'error', headers:{'X-Stage12-Check':'1'},
        };
        if (key === 'test_notes_no_proof' || key === 'test_notes_device') {
          options.headers.Authorization = 'Bearer ' + token();
        }
        const res = key === 'test_notes_device' ? await send('/api/notes', options)
          : await fetch(key === 'test_restore_get' ? '/api/restore' : '/api/notes', options);

        attempts.set(key, {
          id:res.headers.get('X-Request-Id'), code:res.status,
          saved:res.headers.get('X-Event-Recorded') === 'yes',
        });
        await res.body?.cancel();
      }

      if (v !== version || panel.hidden) return;
      const res = await send('/api/operations?checks=1', {
        headers:{Authorization:'Bearer ' + token()},
      });
      if (!res.ok) throw Error('기록 조회 실패 · HTTP ' + res.status);
      const {records} = await res.json();
      if (v !== version || panel.hidden) return;
      draw(records, execute ? attempts : null);
      status.textContent = '항목별 최근 서버 기록 · 41종 심판 시험 결과는 별도 확인';
    } catch (e) {
      if (v === version) {
        body.replaceChildren();
        status.textContent = '결과 확인 중단 · ' + e.message;
      }
    } finally {
      if (v === version) run.disabled = read.disabled = false;
    }
  }

  run.addEventListener('click', () => load(true));
  read.addEventListener('click', () => load(false));
  return () => {
    version++;
    body.replaceChildren();
    status.textContent = '';
    run.disabled = read.disabled = false;
  };
}
