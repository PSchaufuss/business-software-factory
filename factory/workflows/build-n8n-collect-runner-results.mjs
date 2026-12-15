import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const collectResults = `
const {statusCode, body} = $input.first().json;
if (statusCode !== 200 || !Array.isArray(body?.results) ||
    body.results.length > 50 || typeof body.truncated !== 'boolean')
  throw new Error('Runner did not return a valid result list.');
if (body.truncated)
  throw new Error('Runner result list is truncated. Inspect job history before relying on this snapshot.');
const seen = new Set();
return body.results.map(result => {
  const {issue, attempt, branch, status, pr, updated_at} = result;
  const positive = value => Number.isSafeInteger(value) && value > 0;
  if (!positive(issue) || !positive(attempt) || branch !== 'issue-' + issue ||
      typeof updated_at !== 'string' || !Number.isFinite(Date.parse(updated_at)) ||
      !['done', 'question', 'stuck'].includes(status) || seen.has(issue))
    throw new Error('Invalid runner result.');
  seen.add(issue);
  const output = {issue, attempt, branch, status, updatedAt: updated_at, resultKey: issue + ':' + attempt};
  if (status === 'done') {
    if (!positive(pr)) throw new Error('Done result is missing its pull request.');
    output.pr = pr;
  } else if (status === 'question') {
    if (typeof result.question !== 'string' || !result.question.trim() || result.question.length > 1000)
      throw new Error('Question result is missing its bounded question.');
    output.question = result.question;
  }
  return {json: output};
});`;

function node(id, name, type, typeVersion, parameters, position) {
  return {id: '994a4df4-c173-4cc7-a1ba-00000000000' + id, name,
    type: 'n8n-nodes-base.' + type, typeVersion, parameters, position};
}

export function buildWorkflow() {
  const nodes = [
    node(1, 'Every minute', 'scheduleTrigger', 1.2,
      {rule: {interval: [{field: 'minutes', minutesInterval: 1}]}}, [0, 0]),
    node(2, 'Manual test', 'manualTrigger', 1, {}, [0, 160]),
    node(3, 'Read Runner Results', 'httpRequest', 4.2, {
      method: 'GET', url: 'http://host.docker.internal:8765/results',
      authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
      options: {timeout: 5000,
        redirect: {redirect: {followRedirects: false}},
        response: {response: {fullResponse: true, responseFormat: 'json'}}},
    }, [240, 80]),
    node(4, 'Collect Results', 'code', 2, {jsCode: collectResults}, [480, 80]),
  ];
  const next = target => ({main: [[{node: target, type: 'main', index: 0}]]});
  return {name: 'BSF - Collect Runner Results', active: false, nodes,
    connections: {'Every minute': next('Read Runner Results'),
      'Manual test': next('Read Runner Results'), 'Read Runner Results': next('Collect Results')},
    settings: {executionOrder: 'v1', timezone: 'Europe/Copenhagen'}};
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(new URL('./n8n-collect-runner-results-workflow.json', import.meta.url),
    JSON.stringify(buildWorkflow(), null, 2) + '\n');
}
