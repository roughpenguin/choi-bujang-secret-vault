// 이 파일은 학생이 같은 프로젝트에서 이어서 구현합니다.
// 제공 UI를 받은 것만으로 단계 완료를 인정하지 않습니다.
export function createStudentView() {
  return {
    renderIdentity({ me, devices, sessions }) {
      const root = document.createElement('div');

      const line = (text) => {
        const p = document.createElement('p');
        p.textContent = text;
        root.appendChild(p);
      };

      const value = v =>
        String(v ?? '').trim() || '확인 불가';

      const deviceState = s =>
        s === 'compliant' ? '보안 기준 충족'
        : s === 'noncompliant' ? '보안 기준 미충족'
        : '확인 불가';

      const sessionState = s =>
        s === 'active' ? '활성'
        : s === 'expired' ? '만료'
        : s === 'revoked' ? '철회됨'
        : '확인 불가';

      const device = d =>
        value(d?.label) +
        ' (ID: ' + value(d?.id) + ') · ' +
        deviceState(d?.status);

      const session = s =>
        'ID: ' + value(s?.id) + ' · ' +
        sessionState(s?.status);

      function show(title, input, render) {
        const mode = input?.mode;

        const note =
          mode === 'demo' ? '예제 자료'
          : mode === 'disconnected' ? '연결 없음'
          : mode === 'unknown' ? '확인 불가'
          : '';

        line(title + (note ? ' · ' + note : ''));

        if (input?.status === 'loading') {
          return line('불러오는 중');
        }

        if (input?.status === 'error') {
          return line(
            '연결 실패: ' + value(input.error?.message)
          );
        }

        if (input?.status !== 'ok' || input.data == null) {
          return line('확인 불가');
        }

        render(input.data);
      }

      function list(rows, format) {
        if (!Array.isArray(rows)) {
          return line('확인 불가');
        }

        if (!rows.length) {
          return line('표시할 항목 없음');
        }

        for (const row of rows) {
          line(format(row));
        }
      }

      show('현재 로그인', me, data => {
        line(
          '사용자: ' + value(data.user?.label) +
          ' (ID: ' + value(data.user?.id) + ')'
        );

        line('현재 기기: ' + device(data.device));
        line('현재 세션: ' + session(data.session));
      });

      show('기기 목록', devices, rows =>
        list(rows, device)
      );

      show('세션 목록', sessions, rows =>
        list(rows, session)
      );

      return root;
    },
    renderDecision({ status, mode, data, error, appId }) {
      const root = document.createElement('div');

      function line(text) {
        const p = document.createElement('p');
        p.textContent = text;
        root.appendChild(p);
      }

      if (status === 'idle') {
        line('업무 앱을 선택하고 접속을 요청하세요.');
        return root;
      }

      const id = status === 'ok'
        ? (data?.appId ?? appId)
        : appId;

      if (id) line('업무 앱 ID: ' + id);

      if (status === 'loading') {
        line('판정 확인 중');

      } else if (status === 'error') {
        const message = typeof error?.message === 'string'
          ? error.message.trim()
          : '';

        line('요청 실패: ' + (message || '오류 내용을 확인할 수 없습니다.'));
        line('접근 허용 여부를 확인할 수 없습니다. 요청 실패는 접근 허용 판정도, 접근 거부 판정도 아닙니다.');

      } else if (status === 'ok') {
        switch (data?.decision) {
          case 'allow':
            line('접근 허용(allow)');
            line('정책상 접근이 허용되었습니다. 실제 앱 접속 성공을 보장하지 않습니다.');
            break;

          case 'deny':
            line('접근 거부(deny)');
            break;

          case 'challenge':
            line('추가 확인 필요(challenge)');
            line('추가 인증 또는 확인이 필요합니다. 케셰브는 이 절차를 대신 수행하지 않습니다.');
            break;

          default:
            line('판정 확인 불가(unknown)');
        }

        line('판정 이유: ' + (data?.reason || '확인 불가'));
        line('판정 시각: ' + (data?.checkedAt || '확인 불가'));

      } else {
        line('판정 확인 불가(unknown)');
      }

      return root;
    },
    renderEvents({ status, mode, data, error }) {
      const root = document.createElement('div');
      function add(parent, tag, text) {
        const node = document.createElement(tag);
        if (text !== undefined) node.textContent = text;
        parent.appendChild(node);
        return node;
      }
      const show = text => { add(root, 'p', text); return root; };
      if (status === 'loading') return show('기록을 불러오는 중입니다.');
      if (error?.code === 'CONTRACT_MISMATCH' || status === 'CONTRACT_MISMATCH') {
        return show('기록을 불러오지 못했습니다. 응답 형식이 일치하지 않아 확인 불가' +
          (error?.message ? ' · ' + error.message : ''));
      }
      if (status === 'error') {
        return show('기록을 불러오지 못했습니다' + (error?.message ? ': ' + error.message : '.'));
      }
      if (status !== 'ok' || !Array.isArray(data)) return show('기록 확인 불가');
      if (!data.length) return show('표시할 기록이 없습니다.');

      const records = [...data].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
      const kinds = { access: '접속 기록', xdr: 'XDR 경보' };
      const access = { allowed: '접근 허용', denied: '접근 거부' };
      const session = { active: '활성', expired: '만료', revoked: '철회됨' };
      const device = { compliant: '보안 기준 충족', noncompliant: '보안 기준 미충족' };
      function describe(labels, value) {
        return Object.hasOwn(labels, value) ? labels[value] + '(' + value + ')' : '확인 불가(unknown)';
      }
      const appName = event => event.appId || '업무 앱 확인 불가';
      const filters = [];
      function filter(label, read, format) {
        const wrap = add(root, 'label', label + ' ');
        const select = add(wrap, 'select');
        select.setAttribute('aria-label', label);
        add(select, 'option', '전체').value = 'all';
        for (const value of new Set(records.map(read))) {
          if (value != null && value !== '') add(select, 'option', format(value)).value = value;
        }
        filters.push({ select, read });
        select.addEventListener('change', draw);
      }
      filter('기록 종류', e => e.kind, v => describe(kinds, v));
      filter('업무 앱', e => e.appId, v => v);
      filter('접속 상태', e => e.state?.access, v => describe(access, v));

      const count = add(root, 'p');
      const list = add(root, 'ul');
      const detail = add(root, 'div');
      function openDetail(event) {
        detail.replaceChildren();
        const box = add(detail, 'section');
        box.setAttribute('data-student-event-detail', event.id);
        add(box, 'strong', '사건 ID: ' + event.id);
        add(box, 'p', '업무 앱: ' + appName(event));
        for (const [label, items] of [['근거', event.evidence], ['규칙', event.rules]]) {
          add(box, 'strong', label);
          if (!items?.length) add(box, 'p', label + ' 없음');
          for (const item of items ?? []) add(box, 'p', item.id + ' · ' + item.text);
        }
        add(box, 'p', '접속 상태: ' + describe(access, event.state?.access));
        add(box, 'p', '세션 상태: ' + describe(session, event.state?.session));
        add(box, 'p', '기기 상태: ' + describe(device, event.state?.device));
        if (Array.isArray(event.supportedActions) && event.supportedActions.length > 0) {
          add(box, 'p', '아직 지원하지 않는 조치입니다. 조치 실행 연결은 준비 중입니다.');
          for (const action of event.supportedActions) {
            const disabled = add(box, 'button', action + ' 미지원');
            disabled.type = 'button';
            disabled.disabled = true;
          }
        }
      }
      function draw() {
        list.replaceChildren();
        detail.replaceChildren();
        const rows = records.filter(event => filters.every(({ select, read }) =>
          select.value === 'all' || read(event) === select.value));
        count.textContent = '표시 기록 ' + rows.length + '건' +
          (rows.length ? '' : ' · 표시할 기록이 없습니다.');
        for (const event of rows) {
          const row = add(list, 'li');
          row.setAttribute('data-student-event-id', event.id);
          add(row, 'p', '사건 ID: ' + event.id + ' · 시각: ' + event.at);
          add(row, 'p', '기록 종류: ' + describe(kinds, event.kind) + ' · 업무 앱: ' + appName(event));
          add(row, 'p', '요약: ' + event.summary);
          const button = add(row, 'button', event.id + ' 상세');
          button.type = 'button';
          button.addEventListener('click', () => openDetail(event));
        }
      }
      draw();
      return root;
    },
    renderStatus({ devices, sessions, notifications, diagnostics, mode }) {
      const root = document.createElement('div');
      function add(tag, text) {
        const node = document.createElement(tag);
        node.textContent = text;
        root.appendChild(node);
        return node;
      }
      function safe(value, fallback = '확인 불가') {
        if (typeof value !== 'string' && typeof value !== 'number') return fallback;
        const text = String(value).trim();
        if (!text || /[\r\n]|\bbearer\s+|(?:password|passwd|token|api[_ -]?key|authorization|secret|비밀번호|토큰|인증키|API 키)["']?\s*[:=]|\bsk-[\w-]{12,}|\beyJ[\w-]+\.[\w-]+\./i.test(text)) return fallback;
        return text;
      }
      function ready(name, input) {
        if (input?.status === 'loading') {
          add('p', name + ' 불러오는 중');
          return false;
        }
        if (input?.status === 'error') {
          const message = safe(input.error?.message, '');
          const timeout = /time[_ -]?out|timed out|시간 초과/i.test(String(input.error?.code || '') + ' ' + message);
          add('p', name + ' 정보를 불러오지 못했습니다.' +
            (timeout && !message.includes('시간 초과') ? ' 시간 초과.' : '') +
            (message ? ' ' + message : ''));
          add('p', '다시 시도하려면 위쪽의 ‘다시 불러오기’ 버튼을 직접 누르세요.');
          return false;
        }
        if (input?.status !== 'ok') {
          add('p', name + ' 확인 불가');
          return false;
        }
        return true;
      }
      function describe(value, names) {
        return Object.hasOwn(names, value) ? names[value] + '(' + value + ')' : '확인 불가(unknown)';
      }
      add('strong', '등록 기기');
      if (ready('기기', devices)) {
        if (!Array.isArray(devices.data)) add('p', '기기 확인 불가');
        else if (!devices.data.length) add('p', '등록된 기기가 없습니다.');
        else for (const item of devices.data) {
          add('p', safe(item.label) + ' · ' + describe(item.status, {
            compliant: '보안 기준 충족', noncompliant: '보안 기준 미충족'
          }));
        }
      }
      add('strong', '현재 세션');
      add('p', '현재 검증된 연결 한 개만 표시합니다.');
      if (ready('세션', sessions)) {
        if (!Array.isArray(sessions.data)) add('p', '세션 확인 불가');
        else if (!sessions.data.length) add('p', '현재 연결이 없습니다.');
        else {
          const item = sessions.data[0];
          add('p', '세션 ID: ' + safe(item.id) + ' · ' + describe(item.status, {
            active: '활성', expired: '만료', revoked: '철회됨'
          }));
        }
      }
      add('strong', '알림');
      if (!Array.isArray(notifications)) add('p', '알림 확인 불가');
      else if (!notifications.length) add('p', '주의할 알림이 없습니다.');
      else for (const note of notifications) {
        add('p', '자료: ' + safe(note.resource) + ' · 코드: ' + safe(note.code) +
          ' · ' + safe(note.message));
      }

      add('strong', '진단 정보');
      let copyText = '';
      if (diagnostics?.status === 'idle') {
        add('p', '제공 화면에서 ‘도움정보 불러오기’를 누르세요.');
      } else if (ready('진단', diagnostics)) {
        const d = diagnostics.data;
        if (!d || typeof d !== 'object' || Array.isArray(d) || !Object.keys(d).length) {
          add('p', '표시할 진단 정보가 없습니다.');
        } else {
          const lines = [
            'requestId: ' + safe(d.requestId),
            'component: ' + safe(d.component),
            'version: ' + safe(d.version),
            'checkedAt: ' + safe(d.checkedAt),
            'engine.mode: ' + safe(d.engine?.mode),
            'engine.code: ' + safe(d.engine?.code)
          ];
          for (const line of lines) add('p', line);
          copyText = lines.join('\n');
        }
      }
      add('p', '도움 요청에 사용할 진단 정보 여섯 항목만 복사합니다.');
      const copy = add('button', '도움정보 복사');
      copy.type = 'button';
      copy.disabled = !copyText;
      const result = add('p', '');
      result.setAttribute('role', 'status');
      copy.addEventListener('click', async () => {
        if (!copyText) return;
        try {
          await navigator.clipboard.writeText(copyText);
          result.textContent = '진단 정보 여섯 항목을 복사했습니다.';
        } catch {
          result.textContent = '도움정보를 복사하지 못했습니다. 브라우저의 클립보드 권한을 확인하세요.';
        }
      });
      return root;
    },
    renderVulnerabilities() { return '학생 구현 대기: 정확한 설치 버전·OSV 출처·조회 시각·부분 결과·조회 실패를 구분하세요.'; },
    renderAiConnection() { return '학생 구현 대기: 모델 응답 점검과 실제 사건 설명을 구분하고 AI 오류·취소·수동 복구를 안내하세요.'; },
    renderExplanation() { return '학생 구현 대기: 선택한 사건의 근거·규칙·현재 상태와 AI 설명을 연결하세요. 제안은 자동 실행하지 않습니다.'; },
    renderAction() { return '학생 구현 대기: 현재 사건·조치·실제 대상·사람 확인·ACK와 원천 효과·unknown을 구분하세요.'; },
  };
}
