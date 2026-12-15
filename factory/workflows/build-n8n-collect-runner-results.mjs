import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const api = 'https://api.github.com/repos/PSchaufuss/business-software-factory/issues';
const owner = 'pschaufuss';
const states = ['Ideas', 'Refining', 'Ready for approval', 'Approved',
  'Building', 'Waiting for you', 'Stuck', 'Your QA', 'Done'];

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

export const planQuestion = `
const {statusCode, body} = $input.first().json;
const {questions} = $('Find Questions').first().json;
if (statusCode !== 200 || !Array.isArray(body) || body.length >= 100)
  throw new Error('Could not read the complete Building list.');
const building = body.filter(issue => !issue.pull_request);
if (building.length === 0) return [];
if (building.length !== 1) throw new Error('Expected only one Building Issue.');
const issue = building[0];
const question = questions.find(result => result.issue === issue.number);
if (!question) return [];
const stateLabels = issue.labels?.map(label => label.name)
  .filter(label => ${JSON.stringify(states)}.includes(label));
if (issue.state !== 'open' || issue.user?.login?.toLowerCase() !== ${JSON.stringify(owner)} ||
    stateLabels?.join(',') !== 'Building')
  throw new Error('Pending question does not belong to an eligible Building Issue.');
return [{json: question}];`;

export const planComment = `
const {statusCode, body} = $input.first().json;
const {issue, attempt, question} = $('Match Building Issue').first().json;
if (statusCode !== 200 || !Array.isArray(body) || body.length >= 100)
  throw new Error('Could not read the complete issue discussion.');
const marker = '<!-- bsf-runner-question issue:' + issue + ' attempt:' + attempt + ' -->';
const authored = body.filter(comment => comment.user?.login?.toLowerCase() === ${JSON.stringify(owner)});
const posted = authored.filter(comment => comment.body?.startsWith(marker + '\\n'));
if (posted.length > 1) throw new Error('Multiple matching runner questions.');
if (posted.length && authored.some(comment => comment.id > posted[0].id &&
    /^BSF answer:\\s*\\S/.test(comment.body?.trim() || ''))) return [];
const quoted = question.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('@', '&#64;').split(/\\r?\\n/).map(line => '> ' + line).join('\\n');
const comment = marker + '\\n' + quoted +
  '\\n\\nStart your reply with BSF answer: and add your choice. Then replace Waiting for you with Approved.';
return [{json: {issue, marker, comment, needsComment: posted.length === 0}}];`;

export const prepareWaiting = `
const {statusCode, body} = $input.first().json;
const {issue} = $('Plan Question Comment').first().json;
if (statusCode !== 200 || body?.number !== issue || body.state !== 'open' || body.pull_request ||
    body.user?.login?.toLowerCase() !== ${JSON.stringify(owner)})
  throw new Error('Could not re-read the question Issue.');
const states = ${JSON.stringify(states)};
const labels = body.labels.map(label => label.name);
if (labels.filter(label => states.includes(label)).join(',') !== 'Building') return [];
return [{json: {issue, labels: [...labels.filter(label => !states.includes(label)), 'Waiting for you']}}];`;

function node(id, name, type, typeVersion, parameters, position) {
  return {id: '994a4df4-c173-4cc7-a1ba-' + String(id).padStart(12, '0'), name,
    type: 'n8n-nodes-base.' + type, typeVersion, parameters, position};
}

function github(id, name, method, url, position, body) {
  return node(id, name, 'httpRequest', 4.2, {
    method, url, authentication: 'predefinedCredentialType', nodeCredentialType: 'githubApi',
    options: {timeout: 10000, response: {response: {fullResponse: true, responseFormat: 'json'}}},
    ...(body ? {sendBody: true, specifyBody: 'json', jsonBody: body} : {}),
  }, position);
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
    node(5, 'Find Questions', 'code', 2, {jsCode: `
const questions = $input.all().map(item => item.json).filter(result => result.status === 'question');
return questions.length ? [{json: {questions}}] : [];`}, [700, 80]),
    github(6, 'List Building Issues', 'GET', api + '?state=open&labels=Building&per_page=100', [920, 80]),
    node(7, 'Match Building Issue', 'code', 2, {jsCode: planQuestion}, [1140, 80]),
    github(8, 'Read Question Comments', 'GET',
      `={{ '${api}/' + $json.issue + '/comments?per_page=100' }}`, [1360, 80]),
    node(9, 'Plan Question Comment', 'code', 2, {jsCode: planComment}, [1580, 80]),
    node(10, 'Needs Question Comment?', 'if', 2, {
      conditions: {options: {caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2},
        combinator: 'and', conditions: [{id: 'question-required', leftValue: '={{ $json.needsComment }}',
          rightValue: true, operator: {type: 'boolean', operation: 'equals'}}]},
    }, [1800, 80]),
    github(11, 'Post Question', 'POST', `={{ '${api}/' + $json.issue + '/comments' }}`, [2020, 0],
      '={{ JSON.stringify({body: $json.comment}) }}'),
    node(12, 'Verify Question Comment', 'code', 2, {jsCode: `
const {statusCode, body} = $input.first().json;
const {marker, issue} = $('Plan Question Comment').first().json;
if (statusCode !== 201 || !Number.isSafeInteger(body?.id) ||
    body.user?.login?.toLowerCase() !== ${JSON.stringify(owner)} || !body.body?.startsWith(marker + '\\n'))
  throw new Error('GitHub did not confirm the owner question comment.');
return [{json: {issue}}];`}, [2240, 0]),
    github(13, 'Re-read Before Waiting', 'GET',
      `={{ '${api}/' + $('Plan Question Comment').first().json.issue }}`, [2460, 80]),
    node(14, 'Prepare Waiting State', 'code', 2, {jsCode: prepareWaiting}, [2680, 80]),
    github(15, 'Set Waiting for You', 'PATCH', `={{ '${api}/' + $json.issue }}`, [2900, 80],
      '={{ JSON.stringify({labels: $json.labels}) }}'),
    node(16, 'Verify Waiting State', 'code', 2, {jsCode: `
const {statusCode, body} = $input.first().json;
const {issue} = $('Prepare Waiting State').first().json;
const states = ${JSON.stringify(states)};
if (statusCode !== 200 || body?.number !== issue ||
    body.labels?.map(label => label.name).filter(label => states.includes(label)).join(',') !== 'Waiting for you')
  throw new Error('GitHub did not confirm Waiting for you.');
return [{json: {issue, status: 'Waiting for you'}}];`}, [3120, 80]),
  ];
  const connections = {};
  const next = target => [{node: target, type: 'main', index: 0}];
  connections['Every minute'] = {main: [next('Read Runner Results')]};
  connections['Manual test'] = {main: [next('Read Runner Results')]};
  for (let index = 2; index < nodes.length - 1; index++)
    connections[nodes[index].name] = {main: [next(nodes[index + 1].name)]};
  connections['Needs Question Comment?'].main.push(next('Re-read Before Waiting'));
  return {name: 'BSF - Collect Runner Results', active: false, nodes,
    connections,
    settings: {executionOrder: 'v1', timezone: 'Europe/Copenhagen'}};
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(new URL('./n8n-collect-runner-results-workflow.json', import.meta.url),
    JSON.stringify(buildWorkflow(), null, 2) + '\n');
}
