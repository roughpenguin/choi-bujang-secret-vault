export const RULE_IDS = Object.freeze(['starter.deny', 'device_registered']);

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

  const isNoteRead = request.service === 'notes'
    && request.method === 'GET'
    && request.route === 'GET /notes/:id';

  if (typeof request.subjectId === 'string' && request.subjectId.trim() && isNoteRead) {
    return result('allow', 'approved', 'device_registered');
  }

  return result('deny', 'starter_not_ready', 'starter.deny');
}