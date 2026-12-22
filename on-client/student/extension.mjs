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
    renderVulnerabilities({ status, mode, data, error }) {
      const root = document.createElement('div');
      function add(parent, tag, text) {
        const node = document.createElement(tag);
        if (text !== undefined) node.textContent = text;
        parent.appendChild(node);
        return node;
      }
      function present(value) {
        return (typeof value === 'string' && value.trim() !== '') || Number.isFinite(value);
      }
      function field(parent, label, value) {
        if (present(value)) add(parent, 'p', label + ': ' + value);
      }
      function fail() {
        const msg = typeof error?.message === 'string' ? error.message.trim() : '';
        const sensitive = /[\r\n]|\bbearer\s+|(?:token|authorization|secret|password|api[_ -]?key|비밀번호|토큰|API 키)["']?\s*[:=]|\bsk-[\w-]{8,}|\beyJ[\w-]+\.[\w-]+\./i;
        add(root, 'p', '조회 실패: ' + (msg && !sensitive.test(msg) ? msg : '설치 패키지 조회 결과를 확인할 수 없습니다.'));
        add(root, 'p', '다시 시도하려면 제공 화면의 ‘설치 패키지 조회’를 직접 누르세요.');
        return root;
      }
      if (status === 'idle') {
        add(root, 'p', '설치 패키지 조회 전');
        return root;
      }
      if (status === 'loading') {
        add(root, 'p', '설치 패키지 조회 중');
        return root;
      }
      if (status === 'error') return fail();
      if (status !== 'ok' || !data || !Array.isArray(data.packages)) return fail();

      const totals = {
        complete: '모두 조회(complete)',
        partial: '일부 조회 실패(partial)',
        not_checked: '아직 조회 안 함(not_checked) · 승인된 공개 조회 대상이 없는 경우 등에는 조회하지 않습니다.',
        not_configured: '조회 준비 미완료(not_configured) · 조회 대상 프로젝트 설정이 필요합니다.',
        unverifiable: 'lock 파일 확인 불가(unverifiable) · package-lock.json을 확인할 수 없습니다.'
      };
      add(root, 'strong', Object.hasOwn(totals, data.status) ? totals[data.status] : '전체 조회 상태 확인 불가');
      field(root, '잠금 파일 형식 lockfileVersion', data.lockfileVersion);
      field(root, '잠금 파일 해시 lockfileHash', data.lockfileHash);
      field(root, '전체 확인 시각 checkedAt', data.checkedAt);
      if (!data.packages.length) return root;

      const list = add(root, 'ul');
      const exact = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
      for (const pkg of data.packages) {
        const row = add(list, 'li');
        if (present(pkg.name)) row.setAttribute('data-student-package-name', String(pkg.name));
        field(row, '패키지', pkg.name);
        if (typeof pkg.version === 'string' && exact.test(pkg.version)) {
          row.setAttribute('data-student-package-version', pkg.version);
          field(row, '설치 버전', pkg.version);
        } else {
          add(row, 'p', '정확한 설치 버전 확인 불가');
        }
        const findings = Array.isArray(pkg.vulnerabilities) ? pkg.vulnerabilities : [];
        if (pkg.status === 'unverifiable') {
          add(row, 'p', findings.length ? '일부 확인 · 전체 조회 확인 불가(unverifiable)' : '조회 확인 불가(unverifiable)');
        } else if (pkg.status === 'known_vulnerabilities') {
          add(row, 'p', '알려진 항목 있음(known_vulnerabilities)');
        } else if (pkg.status === 'none_found' && !findings.length) {
          add(row, 'p', 'OSV 조회 범위에서 알려진 항목 없음(none_found)');
          add(row, 'p', '이 결과만으로 패키지나 앱 전체의 안전을 보장할 수 없습니다.');
        } else {
          add(row, 'p', '패키지 조회 상태 확인 불가');
        }
        field(row, '출처 source', pkg.source);
        field(row, '패키지 확인 시각 checkedAt', pkg.checkedAt);
        for (const item of findings) {
          const finding = add(row, 'div');
          field(finding, '취약점 ID', item.id);
          field(finding, '수정 시각 modified', item.modified);
        }
      }
      return root;
    },
    renderAiConnection({ status, mode, data, error, checkedAt, explanationAccepted }) {
      const root = document.createElement('div');
      function safe(value, isCode) {
        const fallback = isCode ? '오류 코드 확인 불가' : '오류 메시지 확인 불가';
        if (typeof value !== 'string') return fallback;
        const s = value.trim();
        if (!s || /[\r\n\u0000-\u001f]|https?:\/\/|\bbearer\s+|(?:password|passwd|secret|token|authorization|api[_ -]?key|비밀번호|토큰|열쇠|인증키|API 키)["']?\s*[:=]|\bsk-[\w-]{8,}|\beyJ[\w-]+\.[\w-]+\.|[{}]|(?:Type|Syntax|Reference|Range)?Error:|stack trace|raw[_ ]?error/i.test(s)) return fallback;
        if (isCode) return /^[A-Za-z][A-Za-z0-9_.-]{0,79}$|^[45]\d\d$/.test(s) ? s : fallback;
        return s.length <= 300 && !/[A-Za-z0-9_+\/-]{36,}/.test(s) ? s : fallback;
      }
      function line(text) {
        const p = document.createElement('p');
        p.textContent = text;
        root.appendChild(p);
      }
      if (status === 'idle') {
        line('AI 연결 점검 전');
      } else if (status === 'loading') {
        line('AI 연결 점검 중');
      } else if (status === 'ok') {
        const auth = data?.audienceAuthorization;
        if (data?.transportChecked !== true || (auth !== 'test' && auth !== 'verified')) {
          line('AI 연결 점검 결과 확인 불가. 담당자에게 계정 연결과 앱 권한 확인을 요청하세요.');
        } else {
          line(auth === 'test' ? '시험 연결 점검(test)' : '앱 권한 확인 후 점검(verified)');
          const count = data.modelCount;
          line('모델 수: ' + (Number.isInteger(count) && count >= 0 ? count : '확인 불가'));
          line('점검 시각: ' + (checkedAt || '확인 불가'));
          if (count === 0) line('사용 가능한 모델이 없습니다. 담당자에게 모델 허용 설정 확인을 요청하세요.');
        }
        line('이번 점검은 모델 목록 응답만 확인합니다. 사건 설명은 아직 실행하지 않았습니다.');
        line('사건 설명은 보안 기록에서 별도로 요청하고 결과를 확인하세요.');
      } else if (status === 'error') {
        const code = safe(error?.code, true);
        const message = safe(error?.message, false);
        line('AI 연결 점검 실패 · ' + code);
        line(message);
        if (/CANCEL|ABORT/i.test(code)) {
          line('점검이 취소되었습니다. 이전 결과는 현재 점검 결과가 아닙니다.');
        } else if (/TIME[_-]?OUT|TIMED[_-]?OUT|DEADLINE/i.test(code)) {
          line('점검 시간 초과. 잠시 뒤 직접 다시 점검하세요.');
        } else if (/NO_.*MODEL|MODEL.*(NONE|EMPTY|NOT_FOUND|NOT_ALLOWED|UNAVAILABLE|MISSING|DISABLED|NOT_CONFIGURED)/i.test(code)) {
          line('사용 가능한 모델이 없습니다. 담당자에게 모델 허용 설정 확인을 요청하세요.');
        } else if (/RATE|TOO_MANY|THROTTL|REQUEST_LIMIT|429/i.test(code)) {
          line('요청 제한이 적용되었습니다. 잠시 뒤 직접 다시 점검하세요.');
        } else if (/OUTSIDE|HOURS|SCHEDULE|TIME_WINDOW|TIME_RESTRICT|TIME_NOT_ALLOWED|NOT_IN_TIME|CLOSED/i.test(code)) {
          line('현재 이용 시간이 아닙니다. 수업용 AI 이용 시간을 확인하세요.');
        } else if (/QUOTA|BUDGET|USAGE|CREDIT|LIMIT|EXHAUST|CAP_REACHED/i.test(code)) {
          line('반 사용량 또는 이용 한도에 도달했습니다. 담당자에게 사용량과 한도를 확인하세요.');
        } else if (/AUDIENCE|PENDING|NOT_READY|UNVERIFIED|NOT_VERIFIED|NOT_CONFIGURED|NOT_CONNECTED|NOT_ENABLED|PROVISION|AUTHORIZATION_REQUIRED|APP_APPROVAL|PERMISSION_REQUIRED/i.test(code)) {
          line('앱 권한 준비 중 또는 확인 불가. 담당자에게 계정 연결과 앱 권한 확인을 요청하세요.');
        } else if (/FORBIDDEN|DENIED|RESTRICT|BLOCKED|NOT_ALLOWED|403/i.test(code)) {
          line('접근 제한. 계정 연결을 다시 확인하고 담당자에게 앱 권한 확인을 요청하세요.');
        } else if (/AUTH|LOGIN|SESSION|UNAUTHORIZED|EXPIRED|401/i.test(code)) {
          line('인증 실패. 계정 연결을 다시 확인하고 문제가 지속되면 담당자에게 문의하세요.');
        } else if (/NETWORK|NET_ERR|OFFLINE|FETCH|UNREACHABLE|CONNECT|GATEWAY|UNAVAILABLE/i.test(code)) {
          line('네트워크 또는 연결 오류입니다. 잠시 뒤 직접 다시 점검하세요.');
        } else {
          line('실패 원인 확인 불가. 담당자에게 계정 연결과 앱 권한 확인을 요청하세요.');
        }
        line('자동으로 재시도하지 않습니다. 다시 점검하려면 ‘현재 API 연결 점검’ 버튼을 직접 누르세요.');
      } else {
        line('AI 연결 점검 상태 확인 불가');
      }
      return root;
    },
    renderExplanation({ event, explanation, checkedAt }) {
      const root = document.createElement('div');
      function safe(value, isCode) {
        const fallback = isCode ? '오류 코드 확인 불가' : '오류 메시지 확인 불가';
        if (typeof value !== 'string') return fallback;
        const s = value.trim();
        if (!s || /[\r\n\u0000-\u001f]|https?:\/\/|\bbearer\s+|(?:password|passwd|secret|token|authorization|api[_ -]?key|비밀번호|토큰|열쇠|인증키|API 키)["']?\s*[:=]|\bsk-[\w-]{8,}|\beyJ[\w-]+\.[\w-]+\.|[{}]|(?:Type|Syntax|Reference|Range)?Error:|stack trace|raw[_ ]?error/i.test(s)) return fallback;
        if (isCode) return /^[A-Za-z][A-Za-z0-9_.-]{0,79}$|^[45]\d\d$/.test(s) ? s : fallback;
        return s.length <= 300 && !/[A-Za-z0-9_+\/-]{36,}/.test(s) ? s : fallback;
      }
      function line(text) {
        const p = document.createElement('p');
        p.textContent = text;
        root.appendChild(p);
      }
      function fail(reason) {
        const error = explanation?.error;
        line('AI 설명 실패' + (error?.code ? ' · ' + safe(error.code, true) : ''));
        if (error?.message) line(safe(error.message, false));
        if (reason) line(reason);
        line('보안 기록은 그대로입니다. 설명 요청 실패는 과제 실패를 의미하지 않습니다.');
        return root;
      }
      const data = explanation?.data;
      const executedWarning = 'AI가 조치를 이미 실행했다고 응답한 설명은 사용할 수 없습니다.';
      if (explanation?.status === 'error') {
        const code = safe(explanation.error?.code, true);
        const message = safe(explanation.error?.message, false);
        if (data?.executed === true || /EXECUTED|이미 실행|실행했/i.test(code + ' ' + message)) return fail(executedWarning);
        if (/INSUFFICIENT|NO_EVIDENCE|MISSING_EVIDENCE|EVIDENCE_(EMPTY|MISSING|INSUFFICIENT)|근거.{0,5}부족/i.test(code + ' ' + message)) {
          return fail('설명에 필요한 근거가 부족합니다.');
        }
        if (/EVIDENCE|WRONG_EVENT|EVENT_MISMATCH/i.test(code)) return fail('선택한 사건과 근거가 맞지 않아 설명을 사용할 수 없습니다.');
        return fail('현재 AI 설명을 사용할 수 없습니다.');
      }
      if (!event?.id) {
        line('보안 기록에서 기록을 먼저 고르세요.');
        return root;
      }
      if (explanation?.status === 'loading') {
        line('AI 설명 요청 중');
        return root;
      }
      if (explanation?.status !== 'ok') {
        line('AI 설명 요청 전');
        return root;
      }
      if (data?.executed === true) return fail(executedWarning);
      const hasText = value => typeof value === 'string' && value.trim().length > 0;
      if (!data || !hasText(data.summary)) return fail('설명 요약을 확인할 수 없습니다.');
      const evidence = event.evidence;
      const ids = data.evidenceIds;
      if (!Array.isArray(evidence) || !evidence.length || !Array.isArray(ids) || !ids.length) {
        return fail('근거가 부족하여 설명을 사용할 수 없습니다.');
      }
      const mismatch = '선택한 사건과 근거 ID가 맞지 않아 설명을 사용할 수 없습니다.';
      const byId = new Map();
      for (const item of evidence) {
        if (!hasText(item?.id) || !hasText(item.text) || byId.has(item.id)) return fail(mismatch);
        byId.set(item.id, item.text);
      }
      function validIds(list) {
        return Array.isArray(list) && list.length > 0 && new Set(list).size === list.length &&
          list.every(id => byId.has(id));
      }
      if (!validIds(ids) || ids.length !== byId.size) return fail(mismatch);
      if (data.executed !== false || data.requiresHumanConfirmation !== true ||
          !Array.isArray(data.proposals) || !Array.isArray(event.supportedActions)) {
        return fail('조치 실행 여부 또는 사람 확인 조건을 확인할 수 없습니다.');
      }
      for (const proposal of data.proposals) {
        if (!validIds(proposal?.evidenceIds)) return fail(mismatch);
        if (!event.supportedActions.includes(proposal.action) || !hasText(proposal.reason)) {
          return fail('지원 조치 또는 제안 이유를 확인할 수 없습니다.');
        }
      }
      if (!Array.isArray(event.rules) || event.rules.some(rule => !hasText(rule?.id) || !hasText(rule.text))) {
        return fail('선택한 기록의 규칙을 확인할 수 없습니다.');
      }
      root.setAttribute('data-student-explanation-event', event.id);
      line('사건 ID: ' + event.id);
      line('AI 설명(참고용)');
      line(data.summary);
      line('인용 근거');
      for (const id of ids) line(id + ' — ' + byId.get(id));
      line('적용 규칙');
      if (!event.rules.length) line('없음');
      for (const rule of event.rules) line(rule.id + ' — ' + rule.text);
      const states = [
        ['접속', event.state?.access, { allowed: '접근 허용', denied: '접근 거부' }],
        ['세션', event.state?.session, { active: '활성', expired: '만료', revoked: '철회됨' }],
        ['기기', event.state?.device, { compliant: '보안 기준 충족', noncompliant: '보안 기준 미충족' }]
      ];
      line('현재 상태');
      for (const [label, value, names] of states) {
        if (Object.hasOwn(names, value)) line(label + ': ' + names[value] + '(' + value + ')');
      }
      line('확인할 수 없는 상태');
      const unknown = states.filter(([, value, names]) => !Object.hasOwn(names, value));
      if (!unknown.length) line('없음');
      for (const [label] of unknown) line(label + ': 확인 불가(unknown)');
      line('조치 제안');
      if (!data.proposals.length) {
        line(event.supportedActions.length === 0
          ? '연동 시스템이 지원하는 조치가 없어 제안이 없습니다.'
          : 'AI가 제안한 조치가 없습니다.');
      }
      for (const proposal of data.proposals) {
        line('제안: ' + proposal.action);
        line('이유: ' + proposal.reason);
        line('제안 근거 ID: ' + proposal.evidenceIds.join(', '));
        line('사람 확인이 필요하며 아직 실행되지 않았습니다.');
      }
      return root;
    },
    renderAction({ status, event, actionId, target, receipt, observation, message, confirmationExpiresAt, error }) {
      const root = document.createElement('div');
      function line(text) {
        const p = document.createElement('p');
        p.textContent = text;
        root.appendChild(p);
      }
      function present(value) {
        return (typeof value === 'string' && value.trim() !== '') || Number.isFinite(value);
      }
      function field(label, value) {
        if (present(value)) line(label + ': ' + value);
      }
      function safe(value) {
        if (typeof value !== 'string') return '';
        const s = value.trim();
        if (s.length > 300 || /[\u0000-\u001f{}]|https?:\/\/|\bbearer\s|(?:password|passwd|secret|token|authorization|ticket|api[_ -]?key|비밀번호|토큰|확인 번호|인증키|API 키)["']?\s*[:=]|\bsk-[\w-]{8,}|\beyJ[\w-]+\.[\w-]+\.|stack trace|raw[_ ]?error|[A-Za-z0-9_+\/-]{40,}/i.test(s)) return '';
        return s;
      }
      function unknown() {
        line('결과 불명(unknown)');
        line('조치 효과가 적용되었는지 확인할 수 없습니다. 성공 또는 효과 없음으로 판단하지 마세요.');
        line('같은 조치를 다시 요청하지 말고 제공 화면에서 ‘연동 시스템 결과만 재조회’를 누르세요.');
      }
      // 사건 및 요청 표식은 현재 입력의 식별자이며 성공 여부를 뜻하지 않는다.
      if (present(event?.id)) {
        root.setAttribute('data-student-action-event', String(event.id));
        field('사건 ID', event.id);
      }
      for (const item of event?.evidence ?? []) field('근거 ID', item?.id);
      field('조치 actionId', actionId);
      field('실제 대상 target.id', target?.id);
      field('대상 세대 target.generation', target?.generation);

      const differentEvent = present(receipt?.eventId) && present(event?.id) && receipt.eventId !== event.id;
      const differentAction = present(receipt?.actionId) && present(actionId) && receipt.actionId !== actionId;
      if (differentEvent || differentAction) {
        line('접수 정보가 현재 사건 또는 조치와 일치하지 않습니다.');
        unknown();
        return root;
      }
      if (present(receipt?.requestId)) {
        root.setAttribute('data-student-action-request', String(receipt.requestId));
        field('요청 ID requestId', receipt.requestId);
      }
      field('접수 ID receiptId', receipt?.receiptId);
      field('접수 버전 version', receipt?.version);
      if (receipt?.replayed === true) line('기존 요청의 응답입니다. 같은 조치를 중복 요청하지 마세요.');

      switch (status) {
        case 'idle':
          line('아직 미실행(idle). AI 제안만으로 조치가 실행되지 않습니다.');
          if (Array.isArray(event?.supportedActions) && event.supportedActions.length === 0) {
            line('연동 시스템이 지원하는 조치가 없어 ‘조치 준비’ 버튼이 표시되지 않는 것이 정상입니다.');
          }
          break;
        case 'loading':
          line('조치 준비 또는 결과 조회 중(loading)');
          break;
        case 'prepared':
          line('준비됨 · 미실행(prepared)');
          field('확인 기한', confirmationExpiresAt);
          line('실제 대상과 조치를 사람이 직접 확인해야 합니다. 집행하려면 제공 화면의 ‘대상과 조치를 확인했으며 집행합니다’ 버튼을 사용하세요.');
          break;
        case 'executing':
          line('서버에 전달 중(executing). 결과는 아직 확인되지 않았습니다.');
          line('같은 요청을 다시 보내지 마세요.');
          break;
        case 'pending':
          line('서버 접수·처리 중(pending)');
          line('접수 응답(ACK)은 서버가 요청을 받았다는 뜻입니다. 조치 효과는 아직 확인되지 않았습니다.');
          line('같은 요청을 다시 보내지 말고 제공 화면의 ‘연동 시스템 결과만 재조회’를 사용하세요.');
          break;
        case 'succeeded':
          if (observation?.effectApplied === true) {
            line('효과 확인(succeeded)');
            field('관측 시각', observation.observedAt);
            line('effectApplied: true');
          } else {
            unknown();
          }
          break;
        case 'denied':
          line('연동 시스템에서 조치 요청을 거절했습니다. 거절(denied)');
          field('거절 사유', safe(message) || safe(error?.message));
          break;
        case 'failed':
          line('조치 처리 실패(failed)');
          field('실패 사유', safe(message) || safe(error?.message));
          break;
        case 'expired':
          line('확인 기한 지남(expired). 제공 화면에서 조치를 다시 준비하세요.');
          field('확인 기한', confirmationExpiresAt);
          break;
        case 'error':
          line('요청이 처리되지 않았습니다(error).');
          field('오류 코드', safe(error?.code));
          field('오류 메시지', safe(error?.message) || safe(message));
          break;
        case 'unknown':
        default:
          unknown();
      }
      if (['executing', 'pending', 'unknown', 'succeeded'].includes(status)) {
        line('‘조치 화면 취소’는 이미 서버에 전달된 조치의 효과를 되돌리지 않습니다.');
      }
      return root;
    },
  };
}
