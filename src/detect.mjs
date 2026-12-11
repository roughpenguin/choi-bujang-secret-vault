// 9단계에서 학생이 채우는 탐지 함수입니다. 이 기본값은 어떤 접속도 회수하지 않습니다.
// 반 엔진이 검증한 사건만 전달해야 하며, 브라우저가 보낸 사용자 번호는 받지 않습니다.
export function readDetectionEvents(events) {
  if (!Array.isArray(events)) throw new TypeError('invalid_detection_events');

  const records = [];
  for (const event of events) {
    const at = typeof event?.at === 'string' ? Date.parse(event.at) : NaN;
    const method = event?.method;
    const subject = event?.identity?.sub;

    if (Number.isFinite(at) && typeof method === 'string' && method
        && typeof subject === 'string' && subject.trim()) {
      records.push({ at, method, subject });
    }
  }
  return records;
}
export function findBurstRead(records) {
  const timesBySubject = new Map();

  for (const { at, method, subject } of records) {
    if (method !== 'GET') continue;
    if (!timesBySubject.has(subject)) timesBySubject.set(subject, []);
    timesBySubject.get(subject).push(at);
  }

  const windowMs = 10 * 60 * 1000;
  const readLimit = 120;

  for (const [subject, times] of timesBySubject) {
    times.sort((a, b) => a - b);

    for (let end = readLimit; end < times.length; end++) {
      if (times[end] - times[end - readLimit] <= windowMs) return subject;
    }
  }

  return null;
}
export function detect(events) {
  const subject = findBurstRead(readDetectionEvents(events));

  if (subject === null) return { action: 'observe' };

  return { action: 'propose_revocation', reasonCode: 'burst_read', subject };
}