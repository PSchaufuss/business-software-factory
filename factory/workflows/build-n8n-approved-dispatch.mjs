import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFileSync } from 'node:fs';

const directory = dirname(fileURLToPath(import.meta.url));
const repository = 'PSchaufuss/business-software-factory';
const api = `https://api.github.com/repos/${repository}/issues`;
const states = ['Ideas', 'Refining', 'Ready for approval', 'Approved', 'Building',
  'Waiting for you', 'Stuck', 'Your QA', 'Done'];

export const code = {
  selectCandidate: String.raw`
const states = ${JSON.stringify(states)};
const approved = $('List Approved').first().json;
const building = $input.first().json;
for (const [name, response] of [['Approved', approved], ['Building', building]]) {
  if (response.statusCode !== 200 || !Array.isArray(response.body))
    throw new Error('Could not list ' + name + ' Issues; no task was dispatched.');
  if (response.body.length === 100)
    throw new Error(name + ' list reached 100 Issues; pagination is required before dispatch.');
}
const isIssue = issue => Number.isInteger(issue.number) && issue.state === 'open' && !issue.pull_request;
const labelsOf = issue => (issue.labels || []).map(label => typeof label === 'string' ? label : label.name);
if (building.body.some(issue => isIssue(issue) && labelsOf(issue).includes('Building'))) return [];
const candidates = approved.body.filter(issue => isIssue(issue) && labelsOf(issue).includes('Approved'));
candidates.sort((a, b) => {
  const first = Date.parse(a.created_at);
  const second = Date.parse(b.created_at);
  if (!Number.isFinite(first) || !Number.isFinite(second))
    throw new Error('Approved Issue has an invalid creation time; no task was dispatched.');
  return first - second || a.number - b.number;
});
if (!candidates.length) return [];
return [{json: {number: candidates[0].number}}];`,
  verifyCandidate: String.raw`
const response = $input.first().json;
const selected = $('Select Candidate').first().json;
if (response.statusCode !== 200 || !response.body)
  throw new Error('Could not re-read issue #' + selected.number + '; no state was changed.');
const issue = response.body;
const states = ${JSON.stringify(states)};
const labels = (issue.labels || []).map(label => typeof label === 'string' ? label : label.name);
if (issue.number !== selected.number || issue.state !== 'open' || issue.pull_request ||
    labels.filter(label => states.includes(label)).join(',') !== 'Approved')
  throw new Error('Issue #' + selected.number + ' changed or has an invalid state; no task was dispatched.');
if (issue.comments > 100)
  throw new Error('Issue #' + selected.number + ' has more than 100 comments; manual review is required.');
return [{json: {number: selected.number}}];`,
  prepareHandoff: String.raw`
const response = $input.first().json;
const number = $('Verify Candidate').first().json.number;
if (response.statusCode !== 200 || !Array.isArray(response.body))
  throw new Error('Could not read comments on issue #' + number + '; no state was changed.');
const marker = '<!-- bsf-manual-handoff-v1 issue:' + number + ' -->';
const existing = response.body.some(comment => typeof comment.body === 'string' && comment.body.includes(marker));
const commentBody = marker + '\nTask selected for Building. Branch: issue-' + number +
  '. Owner action: start the coding agent manually.';
return [{json: {number, needsComment: !existing, commentBody}}];`,
  verifyPostedComment: String.raw`
const response = $input.first().json;
const number = $('Prepare Handoff').first().json.number;
if (response.statusCode !== 201 || !response.body?.id)
  throw new Error('Could not post handoff comment on issue #' + number + '; no state was changed.');
return [{json: {number}}];`,
  prepareBuilding: String.raw`
const response = $input.first().json;
const number = $('Prepare Handoff').first().json.number;
if (response.statusCode !== 200 || !response.body)
  throw new Error('Could not re-read issue #' + number + ' before Building; no state was changed.');
const issue = response.body;
const states = ${JSON.stringify(states)};
const labels = (issue.labels || []).map(label => typeof label === 'string' ? label : label.name);
if (issue.number !== number || issue.state !== 'open' || issue.pull_request ||
    labels.filter(label => states.includes(label)).join(',') !== 'Approved')
  throw new Error('Issue #' + number + ' changed state before Building; no labels were written.');
return [{json: {number, labels: [...labels.filter(label => !states.includes(label)), 'Building']}}];`,
  verifyBuilding: String.raw`
const response = $input.first().json;
const number = $('Prepare Building').first().json.number;
if (response.statusCode !== 200 || !response.body)
  throw new Error('Could not move issue #' + number + ' to Building; inspect its labels before retrying.');
const labels = (response.body.labels || []).map(label => typeof label === 'string' ? label : label.name);
if (response.body.number !== number || !labels.includes('Building') || labels.includes('Approved'))
  throw new Error('Issue #' + number + ' did not end in Building; inspect it before retrying.');
return [{json: {number, status: 'Building'}}];`,
  prepareFailure: String.raw`
const number = $('Select Candidate').first().json.number;
if (!Number.isInteger(number)) throw new Error('Dispatch failed before an Issue was selected.');
return [{json: {
  number,
  commentBody: '<!-- bsf-dispatch-failure-v1 issue:' + number + ' -->\n' +
    'Automatic dispatch failed. Review the failed n8n execution and the current Issue state before retrying.',
}}];`,
  failExecution: String.raw`
const number = $('Prepare Failure Comment').first().json.number;
throw new Error('Dispatch failed for issue #' + number + '. A failure comment was posted; inspect this execution.');`,
};

function node(name, type, typeVersion, parameters, position, extra = {}) {
  const hash = createHash('sha1').update('bsf-approved-dispatch:' + name).digest('hex');
  const id = [hash.slice(0, 8), hash.slice(8, 12), '5' + hash.slice(13, 16),
    'a' + hash.slice(17, 20), hash.slice(20, 32)].join('-');
  return {id, name, type, typeVersion, parameters, position, ...extra};
}

function request(name, method, url, position, jsonBody) {
  const parameters = {
    method, url, authentication: 'predefinedCredentialType', nodeCredentialType: 'githubApi',
    options: {response: {response: {fullResponse: true, responseFormat: 'json'}}},
  };
  if (jsonBody) Object.assign(parameters, {sendBody: true, specifyBody: 'json', jsonBody});
  const onError = ['List Approved', 'List Building', 'Post Failure Comment'].includes(name)
    ? {} : {onError: 'continueErrorOutput'};
  return node(name, 'n8n-nodes-base.httpRequest', 4.2, parameters, position, onError);
}

function codeNode(name, jsCode, position) {
  const onError = ['Select Candidate', 'Prepare Failure Comment', 'Fail Execution'].includes(name)
    ? {} : {onError: 'continueErrorOutput'};
  return node(name, 'n8n-nodes-base.code', 2, {mode: 'runOnceForAllItems', jsCode}, position,
    onError);
}

export function buildWorkflow() {
  const nodes = [
    node('Every 5 minutes', 'n8n-nodes-base.scheduleTrigger', 1.2,
      {rule: {interval: [{field: 'minutes', minutesInterval: 5}]}}, [0, 0]),
    node('Manual test', 'n8n-nodes-base.manualTrigger', 1, {}, [0, 200]),
    request('List Approved', 'GET', `${api}?state=open&labels=Approved&per_page=100`, [220, 100]),
    request('List Building', 'GET', `${api}?state=open&labels=Building&per_page=100`, [440, 100]),
    codeNode('Select Candidate', code.selectCandidate, [660, 100]),
    request('Re-read Approved', 'GET', `={{ '${api}/' + $json.number }}`, [880, 100]),
    codeNode('Verify Candidate', code.verifyCandidate, [1100, 100]),
    request('List Handoff Comments', 'GET',
      `={{ '${api}/' + $json.number + '/comments?per_page=100' }}`, [1320, 100]),
    codeNode('Prepare Handoff', code.prepareHandoff, [1540, 100]),
    node('Needs Handoff Comment?', 'n8n-nodes-base.if', 2, {
      conditions: {options: {caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2},
        combinator: 'and', conditions: [{id: 'handoff-required', leftValue: '={{ $json.needsComment }}',
          rightValue: true, operator: {type: 'boolean', operation: 'equals'}}]},
    }, [1760, 100]),
    request('Post Handoff Comment', 'POST', `={{ '${api}/' + $json.number + '/comments' }}`,
      [1980, 0], '={{ JSON.stringify({body: $json.commentBody}) }}'),
    codeNode('Verify Posted Comment', code.verifyPostedComment, [2200, 0]),
    request('Re-read Before Building', 'GET',
      `={{ '${api}/' + $('Prepare Handoff').first().json.number }}`, [2420, 100]),
    codeNode('Prepare Building', code.prepareBuilding, [2640, 100]),
    request('Set Building', 'PATCH', `={{ '${api}/' + $json.number }}`, [2860, 100],
      '={{ JSON.stringify({labels: $json.labels}) }}'),
    codeNode('Verify Building', code.verifyBuilding, [3080, 100]),
    codeNode('Prepare Failure Comment', code.prepareFailure, [1760, 360]),
    request('Post Failure Comment', 'POST',
      `={{ '${api}/' + $json.number + '/comments' }}`, [1980, 360],
      '={{ JSON.stringify({body: $json.commentBody}) }}'),
    codeNode('Fail Execution', code.failExecution, [2200, 360]),
  ];
  const connections = {};
  const link = (from, to, index = 0) => {
    connections[from] ??= {main: [[]]};
    connections[from].main[index] = [{node: to, type: 'main', index: 0}];
  };
  for (const trigger of nodes.slice(0, 2)) link(trigger.name, 'List Approved');
  const linear = nodes.slice(2, 9).map(item => item.name);
  for (let index = 0; index < linear.length - 1; index++) link(linear[index], linear[index + 1]);
  link('Prepare Handoff', 'Needs Handoff Comment?');
  link('Needs Handoff Comment?', 'Post Handoff Comment', 0);
  link('Needs Handoff Comment?', 'Re-read Before Building', 1);
  link('Post Handoff Comment', 'Verify Posted Comment');
  link('Verify Posted Comment', 'Re-read Before Building');
  link('Re-read Before Building', 'Prepare Building');
  link('Prepare Building', 'Set Building');
  link('Set Building', 'Verify Building');
  for (const source of nodes.filter(item => item.onError === 'continueErrorOutput')) {
    link(source.name, 'Prepare Failure Comment', 1);
  }
  link('Prepare Failure Comment', 'Post Failure Comment');
  link('Post Failure Comment', 'Fail Execution');
  return {
    name: 'BSF - Dispatch Approved', active: false, nodes, connections,
    settings: {executionOrder: 'v1', timezone: 'Europe/Copenhagen', saveDataErrorExecution: 'all'},
    pinData: {}, tags: [],
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(join(directory, 'n8n-approved-dispatch-workflow.json'),
    JSON.stringify(buildWorkflow(), null, 2) + '\n');
}
