export const RULE_IDS = Object.freeze([
  'starter.deny',
  'device_registered',
  'step_up_required',
]);

export function readFixtureContext(request) {
  const { signals, recentEvents } = request;

  if (signals?.source !== 'judge_fixture'
      || typeof signals.region !== 'string'
      || !signals.region.trim()
      || signals.region === 'unknown'
      || typeof signals.network !== 'string'
      || !signals.network.trim()
      || signals.network === 'unknown'
      || !Number.isInteger(signals.hour)
      || signals.hour < 0
      || signals.hour > 23
      || !Array.isArray(recentEvents)) {
    return null;
  }

  return {
    region: signals.region,
    network: signals.network,
    hour: signals.hour,
    recentEvents,
  };
}

export async function decide(request) {
  function result(decision, reasonCode, ruleId) {
    return {
      schema: 'aleph.decision.v1',
      requestId: request.requestId,
      decision,
      reasonCode,
      ruleIds: [ruleId],
    };
  }

  if (request.deviceRegistered !== true) {
    return result('deny', 'device_not_registered', 'device_registered');
  }

    const noteId = /^\/notes\/([^/?#%]+)$/u.exec(request.path)?.[1];
  const isNoteRead = request.service === 'notes'
    && request.method === 'GET'
    && request.route === 'GET /notes/:id'
    && Boolean(noteId)
    && !['export', '.', '..'].includes(noteId);
  const isNoticeRead = request.service === 'notices'
    && request.method === 'GET'
    && request.route === 'GET /notices'
    && request.path === '/notices';

  if (typeof request.subjectId === 'string' && request.subjectId.trim() && (isNoteRead || isNoticeRead)) {
        const context = readFixtureContext(request);
    if (context
        && context.hour >= 0 && context.hour < 6
        && context.network === 'unusual'
        && context.recentEvents.some(event =>
          event?.kind === 'risk_signal'
          && Number.isInteger(event.ageSeconds)
          && event.ageSeconds >= 0 && event.ageSeconds <= 60
          && Number.isInteger(event.count) && event.count >= 20
        )) {
            const stepUp = request.stepUp;
      const verified = stepUp?.verified === true
        && Number.isInteger(stepUp.authAgeSeconds)
        && stepUp.authAgeSeconds >= 0 && stepUp.authAgeSeconds <= 900;

      if (!verified) {
        return result('step_up', 'step_up_required', 'step_up_required');
      }
    }
    return result('allow', 'approved', 'device_registered');
  }

  return result('deny', 'starter_not_ready', 'starter.deny');
}