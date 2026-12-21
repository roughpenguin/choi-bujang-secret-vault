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
    renderEvents() { return '학생 구현 대기: 본인 접속·XDR 기록을 연결하세요.'; },
    renderStatus() { return '학생 구현 대기: 기기·세션·알림과 연결 점검 상태를 구분하세요.'; },
    renderVulnerabilities() { return '학생 구현 대기: 정확한 설치 버전·OSV 출처·조회 시각·부분 결과·조회 실패를 구분하세요.'; },
    renderAiConnection() { return '학생 구현 대기: 모델 응답 점검과 실제 사건 설명을 구분하고 AI 오류·취소·수동 복구를 안내하세요.'; },
    renderExplanation() { return '학생 구현 대기: 선택한 사건의 근거·규칙·현재 상태와 AI 설명을 연결하세요. 제안은 자동 실행하지 않습니다.'; },
    renderAction() { return '학생 구현 대기: 현재 사건·조치·실제 대상·사람 확인·ACK와 원천 효과·unknown을 구분하세요.'; },
  };
}
