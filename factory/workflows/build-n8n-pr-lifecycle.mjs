import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFileSync } from 'node:fs';

const directory = dirname(fileURLToPath(import.meta.url));
const repository = 'PSchaufuss/business-software-factory';
const api = `https://api.github.com/repos/${repository}`;
const states = ['Ideas', 'Refining', 'Ready for approval', 'Approved', 'Building',
  'Waiting for you', 'Stuck', 'Your QA', 'Done'];

export const code = {
  selectQa: String.raw`
const issues = $('List Building').first().json;
const prs = $input.first().json;
for (const [name, response] of [['Building Issues', issues], ['open pull requests', prs]]) {
  if (response.statusCode !== 200 || !Array.isArray(response.body))
    throw new Error('Could not list ' + name + '; no QA state was changed.');
  if (response.body.length >= 100)
    throw new Error(name + ' reached 100 records; pagination is required.');
}
const states = ${JSON.stringify(states)};
const repo = ${JSON.stringify(repository)};
const labelsOf = issue => (issue.labels || []).map(label => typeof label === 'string' ? label : label.name);
const matches = (pr, number) => pr.state === 'open' && !pr.draft &&
  pr.head?.ref === 'issue-' + number && pr.head?.repo?.full_name === repo &&
  pr.base?.ref === 'main' && pr.base?.repo?.full_name === repo;
const candidates = [];
for (const issue of issues.body) {
  if (!Number.isInteger(issue.number) || issue.state !== 'open' || issue.pull_request ||
      !labelsOf(issue).includes('Building')) continue;
  const linked = prs.body.filter(pr => matches(pr, issue.number));
  if (!linked.length) continue;
  if (labelsOf(issue).filter(label => states.includes(label)).join(',') !== 'Building')
    throw new Error('Issue #' + issue.number + ' has multiple factory states.');
  if (linked.length !== 1) throw new Error('Issue #' + issue.number + ' has multiple matching open PRs.');
  if (!Number.isFinite(Date.parse(issue.created_at)))
    throw new Error('Issue #' + issue.number + ' has an invalid creation time.');
  candidates.push({number: issue.number, prNumber: linked[0].number, created: Date.parse(issue.created_at)});
}
candidates.sort((a, b) => a.created - b.created || a.number - b.number);
return candidates.length ? [{json: candidates[0]}] : [];`,
  verifyBuilding: String.raw`
const selected = $('Select QA Candidate').first().json;
const response = $input.first().json;
if (response.statusCode !== 200 || !response.body)
  throw new Error('Could not re-read issue #' + selected.number + '.');
const issue = response.body;
const states = ${JSON.stringify(states)};
const labels = (issue.labels || []).map(label => typeof label === 'string' ? label : label.name);
if (issue.number !== selected.number || issue.state !== 'open' || issue.pull_request ||
    labels.filter(label => states.includes(label)).join(',') !== 'Building')
  throw new Error('Issue #' + selected.number + ' is no longer solely Building.');
return [{json: {number: selected.number, prNumber: selected.prNumber}}];`,
  verifyOpenPr: String.raw`
const selected = $('Select QA Candidate').first().json;
const response = $input.first().json;
const repo = ${JSON.stringify(repository)};
if (response.statusCode !== 200 || !response.body)
  throw new Error('Could not re-read PR #' + selected.prNumber + '.');
const pr = response.body;
if (pr.number !== selected.prNumber || pr.state !== 'open' || pr.draft ||
    pr.head?.ref !== 'issue-' + selected.number || pr.head?.repo?.full_name !== repo ||
    pr.base?.ref !== 'main' || pr.base?.repo?.full_name !== repo ||
    typeof pr.body !== 'string' || !pr.body.trim())
  throw new Error('PR #' + selected.prNumber + ' is not a ready, summarized issue branch PR.');
return [{json: {number: selected.number, prNumber: selected.prNumber}}];`,
  prepareQa: String.raw`
const selected = $('Select QA Candidate').first().json;
const response = $input.first().json;
if (response.statusCode !== 200 || !response.body)
  throw new Error('Could not re-read issue #' + selected.number + ' before QA.');
const issue = response.body;
const states = ${JSON.stringify(states)};
const labels = (issue.labels || []).map(label => typeof label === 'string' ? label : label.name);
if (issue.number !== selected.number || issue.state !== 'open' || issue.pull_request ||
    labels.filter(label => states.includes(label)).join(',') !== 'Building')
  throw new Error('Issue #' + selected.number + ' changed before QA; no labels were written.');
return [{json: {number: selected.number, prNumber: selected.prNumber,
  labels: [...labels.filter(label => !states.includes(label)), 'Your QA']}}];`,
  verifyQa: String.raw`
const selected = $('Select QA Candidate').first().json;
const response = $input.first().json;
const states = ${JSON.stringify(states)};
const labels = (response.body?.labels || []).map(label => typeof label === 'string' ? label : label.name);
if (response.statusCode !== 200 || response.body?.number !== selected.number ||
    labels.filter(label => states.includes(label)).join(',') !== 'Your QA')
  throw new Error('Issue #' + selected.number + ' did not end solely in Your QA.');
return [{json: {number: selected.number, prNumber: selected.prNumber, status: 'Your QA'}}];`,
  selectDone: String.raw`
const issues = $('List QA Issues').first().json;
const prs = $input.first().json;
for (const [name, response] of [['QA Issues', issues], ['pull requests', prs]]) {
  if (response.statusCode !== 200 || !Array.isArray(response.body))
    throw new Error('Could not list ' + name + '; no Done state was changed.');
  if (response.body.length >= 100)
    throw new Error(name + ' reached 100 records; pagination is required.');
}
const states = ${JSON.stringify(states)};
const repo = ${JSON.stringify(repository)};
const labelsOf = issue => (issue.labels || []).map(label => typeof label === 'string' ? label : label.name);
const matches = (pr, number) => pr.head?.ref === 'issue-' + number &&
  pr.head?.repo?.full_name === repo && pr.base?.ref === 'main' && pr.base?.repo?.full_name === repo;
const candidates = [];
for (const issue of issues.body) {
  if (!Number.isInteger(issue.number) || issue.pull_request || !labelsOf(issue).includes('Your QA')) continue;
  const related = prs.body.filter(pr => matches(pr, issue.number));
  if (issue.state !== 'closed' && (issue.state !== 'open' ||
      related.some(pr => pr.state === 'open') || !related.some(pr => pr.state === 'closed'))) continue;
  if (labelsOf(issue).filter(label => states.includes(label)).join(',') !== 'Your QA')
    throw new Error('Issue #' + issue.number + ' has multiple factory states.');
  if (!Number.isFinite(Date.parse(issue.created_at)))
    throw new Error('Issue #' + issue.number + ' has an invalid creation time.');
  const closedPr = related.filter(pr => pr.state === 'closed').sort((a, b) =>
    Date.parse(b.closed_at || 0) - Date.parse(a.closed_at || 0))[0];
  candidates.push({number: issue.number, prNumber: closedPr?.number || null,
    wasClosed: issue.state === 'closed', created: Date.parse(issue.created_at)});
}
candidates.sort((a, b) => a.created - b.created || a.number - b.number);
return candidates.length ? [{json: candidates[0]}] : [];`,
  verifyDoneCandidate: String.raw`
const selected = $('Select Done Candidate').first().json;
const response = $input.first().json;
if (response.statusCode !== 200 || !response.body)
  throw new Error('Could not re-read issue #' + selected.number + '.');
const issue = response.body;
const states = ${JSON.stringify(states)};
const labels = (issue.labels || []).map(label => typeof label === 'string' ? label : label.name);
if (issue.number !== selected.number || issue.pull_request ||
    labels.filter(label => states.includes(label)).join(',') !== 'Your QA' ||
    (selected.wasClosed ? issue.state !== 'closed' : issue.state !== 'open'))
  throw new Error('Issue #' + selected.number + ' changed before Done.');
return [{json: {number: selected.number, prNumber: selected.prNumber,
  wasClosed: selected.wasClosed}}];`,
  verifyClosedPr: String.raw`
const selected = $('Select Done Candidate').first().json;
const response = $input.first().json;
const repo = ${JSON.stringify(repository)};
if (response.statusCode !== 200 || !response.body)
  throw new Error('Could not re-read PR #' + selected.prNumber + '.');
const pr = response.body;
if (pr.number !== selected.prNumber || pr.state !== 'closed' ||
    pr.head?.ref !== 'issue-' + selected.number || pr.head?.repo?.full_name !== repo ||
    pr.base?.ref !== 'main' || pr.base?.repo?.full_name !== repo)
  throw new Error('PR #' + selected.prNumber + ' is not a closed issue branch PR.');
return [{json: {number: selected.number, prNumber: selected.prNumber}}];`,
  prepareDone: String.raw`
const selected = $('Select Done Candidate').first().json;
const response = $input.first().json;
if (response.statusCode !== 200 || !response.body)
  throw new Error('Could not re-read issue #' + selected.number + ' before Done.');
const issue = response.body;
const states = ${JSON.stringify(states)};
const labels = (issue.labels || []).map(label => typeof label === 'string' ? label : label.name);
if (issue.number !== selected.number || issue.pull_request ||
    labels.filter(label => states.includes(label)).join(',') !== 'Your QA' ||
    (selected.wasClosed ? issue.state !== 'closed' : issue.state !== 'open'))
  throw new Error('Issue #' + selected.number + ' changed before Done; no labels were written.');
return [{json: {number: selected.number,
  labels: [...labels.filter(label => !states.includes(label)), 'Done']}}];`,
  verifyDone: String.raw`
const selected = $('Select Done Candidate').first().json;
const response = $input.first().json;
const states = ${JSON.stringify(states)};
const labels = (response.body?.labels || []).map(label => typeof label === 'string' ? label : label.name);
if (response.statusCode !== 200 || response.body?.number !== selected.number ||
    labels.filter(label => states.includes(label)).join(',') !== 'Done')
  throw new Error('Issue #' + selected.number + ' did not end solely in Done.');
return [{json: {number: selected.number, status: 'Done'}}];`,
};

function node(workflow, name, type, typeVersion, parameters, position) {
  const hash = createHash('sha1').update(workflow + ':' + name).digest('hex');
  const id = [hash.slice(0, 8), hash.slice(8, 12), '5' + hash.slice(13, 16),
    'a' + hash.slice(17, 20), hash.slice(20, 32)].join('-');
  return {id, name, type, typeVersion, parameters, position};
}

function request(workflow, name, method, url, position, jsonBody) {
  const parameters = {method, url, authentication: 'predefinedCredentialType',
    nodeCredentialType: 'githubApi',
    options: {response: {response: {fullResponse: true, responseFormat: 'json'}}}};
  if (jsonBody) Object.assign(parameters, {sendBody: true, specifyBody: 'json', jsonBody});
  return node(workflow, name, 'n8n-nodes-base.httpRequest', 4.2, parameters, position);
}

function codeNode(workflow, name, jsCode, position) {
  return node(workflow, name, 'n8n-nodes-base.code', 2,
    {mode: 'runOnceForAllItems', jsCode}, position);
}

function workflow(name, nodes, linear) {
  const connections = {};
  const link = (from, to) => { connections[from] = {main: [[{node: to, type: 'main', index: 0}]]}; };
  link('Every 5 minutes', linear[0]);
  link('Manual test', linear[0]);
  for (let index = 0; index < linear.length - 1; index++) link(linear[index], linear[index + 1]);
  return {name, active: false, nodes, connections,
    settings: {executionOrder: 'v1', timezone: 'Europe/Copenhagen', saveDataErrorExecution: 'all'},
    pinData: {}, tags: []};
}

export function buildQaWorkflow() {
  const name = 'BSF - PR to Your QA';
  const nodes = [
    node(name, 'Every 5 minutes', 'n8n-nodes-base.scheduleTrigger', 1.2,
      {rule: {interval: [{field: 'minutes', minutesInterval: 5}]}}, [0, 0]),
    node(name, 'Manual test', 'n8n-nodes-base.manualTrigger', 1, {}, [0, 180]),
    request(name, 'List Building', 'GET', `${api}/issues?state=open&labels=Building&per_page=100`, [220, 90]),
    request(name, 'List Open PRs', 'GET', `${api}/pulls?state=open&per_page=100`, [440, 90]),
    codeNode(name, 'Select QA Candidate', code.selectQa, [660, 90]),
    request(name, 'Re-read Building', 'GET', `={{ '${api}/issues/' + $json.number }}`, [880, 90]),
    codeNode(name, 'Verify Building', code.verifyBuilding, [1100, 90]),
    request(name, 'Re-read Open PR', 'GET', `={{ '${api}/pulls/' + $json.prNumber }}`, [1320, 90]),
    codeNode(name, 'Verify Open PR', code.verifyOpenPr, [1540, 90]),
    request(name, 'Re-read Before QA', 'GET', `={{ '${api}/issues/' + $json.number }}`, [1760, 90]),
    codeNode(name, 'Prepare QA', code.prepareQa, [1980, 90]),
    request(name, 'Set Your QA', 'PATCH', `={{ '${api}/issues/' + $json.number }}`, [2200, 90],
      '={{ JSON.stringify({labels: $json.labels}) }}'),
    codeNode(name, 'Verify Your QA', code.verifyQa, [2420, 90]),
  ];
  return workflow(name, nodes, nodes.slice(2).map(item => item.name));
}

export function buildDoneWorkflow() {
  const name = 'BSF - QA to Done';
  const nodes = [
    node(name, 'Every 5 minutes', 'n8n-nodes-base.scheduleTrigger', 1.2,
      {rule: {interval: [{field: 'minutes', minutesInterval: 5}]}}, [0, 0]),
    node(name, 'Manual test', 'n8n-nodes-base.manualTrigger', 1, {}, [0, 180]),
    request(name, 'List QA Issues', 'GET', `${api}/issues?state=all&labels=Your%20QA&per_page=100`, [220, 90]),
    request(name, 'List All PRs', 'GET', `${api}/pulls?state=all&per_page=100`, [440, 90]),
    codeNode(name, 'Select Done Candidate', code.selectDone, [660, 90]),
    request(name, 'Re-read QA Issue', 'GET', `={{ '${api}/issues/' + $json.number }}`, [880, 90]),
    codeNode(name, 'Verify QA Issue', code.verifyDoneCandidate, [1100, 90]),
    node(name, 'Issue Closed?', 'n8n-nodes-base.if', 2, {
      conditions: {options: {caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2},
        combinator: 'and', conditions: [{id: 'issue-closed', leftValue: '={{ $json.wasClosed }}',
          rightValue: true, operator: {type: 'boolean', operation: 'equals'}}]},
    }, [1320, 90]),
    request(name, 'Re-read Closed PR', 'GET',
      `={{ '${api}/pulls/' + $json.prNumber }}`, [1540, 180]),
    codeNode(name, 'Verify Closed PR', code.verifyClosedPr, [1760, 180]),
    request(name, 'Re-read Before Done', 'GET',
      `={{ '${api}/issues/' + $('Select Done Candidate').first().json.number }}`, [1980, 90]),
    codeNode(name, 'Prepare Done', code.prepareDone, [2200, 90]),
    request(name, 'Set Done', 'PATCH', `={{ '${api}/issues/' + $json.number }}`, [2420, 90],
      '={{ JSON.stringify({labels: $json.labels}) }}'),
    codeNode(name, 'Verify Done', code.verifyDone, [2640, 90]),
  ];
  const result = workflow(name, nodes, nodes.slice(2, 8).map(item => item.name));
  result.connections['Issue Closed?'] = {main: [
    [{node: 'Re-read Before Done', type: 'main', index: 0}],
    [{node: 'Re-read Closed PR', type: 'main', index: 0}],
  ]};
  const link = (from, to) => { result.connections[from] = {main: [[{node: to, type: 'main', index: 0}]]}; };
  link('Re-read Closed PR', 'Verify Closed PR');
  link('Verify Closed PR', 'Re-read Before Done');
  link('Re-read Before Done', 'Prepare Done');
  link('Prepare Done', 'Set Done');
  link('Set Done', 'Verify Done');
  return result;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(join(directory, 'n8n-pr-to-qa-workflow.json'),
    JSON.stringify(buildQaWorkflow(), null, 2) + '\n');
  writeFileSync(join(directory, 'n8n-qa-to-done-workflow.json'),
    JSON.stringify(buildDoneWorkflow(), null, 2) + '\n');
}
