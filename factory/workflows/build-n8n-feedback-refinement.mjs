import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { code as ideaCode } from './build-n8n-idea-refinement.mjs';

const directory = dirname(fileURLToPath(import.meta.url));
const repository = 'PSchaufuss/business-software-factory';
const api = `https://api.github.com/repos/${repository}/issues`;
const states = ['Ideas', 'Refining', 'Ready for approval', 'Approved', 'Building',
  'Waiting for you', 'Stuck', 'Your QA', 'Done'];

const draftMarker = String.raw`new RegExp('^<!-- bsf-refinement-v(?:1|2) issue:' + number + '(?: feedback:[0-9]+)? -->')`;
const commentSelection = String.raw`
const drafts = comments.filter(comment => typeof comment.body === 'string' &&
  ${draftMarker}.test(comment.body) && Number.isInteger(comment.id));
if (!drafts.length) return null;
drafts.sort((a, b) => a.id - b.id);
const latestDraft = drafts.at(-1);
const ownerComments = comments.filter(comment => Number.isInteger(comment.id) &&
  comment.id > latestDraft.id && comment.user?.login?.toLowerCase() === 'pschaufuss' &&
  typeof comment.body === 'string' && !comment.body.includes('<!-- bsf-'));
if (!ownerComments.length) return null;
ownerComments.sort((a, b) => a.id - b.id);
if (ownerComments.length > 5 || ownerComments.some(comment => comment.body.length > 4000))
  throw new Error('Issue #' + number + ' has too much owner feedback for bounded refinement.');
return {latestDraft, ownerComments, feedbackId: ownerComments.at(-1).id};`;

const contextNode = "$('Select Feedback')";
const buildRequest = ideaCode.buildRequest
  .replaceAll("$('Check Comments')", contextNode)
  .replace('owner_comments: issue.ownerComments,',
    'owner_comments: issue.ownerComments, latest_draft: issue.latestDraft,');
const renderComment = ideaCode.renderComment
  .replaceAll("$('Check Comments')", contextNode)
  .replace('const response = $input.first().json;',
    "const response = $('Refine with OpenAI').first().json;")
  .replace("'<!-- bsf-refinement-v1 issue:' + issue.number + ' -->'",
    "'<!-- bsf-refinement-v2 issue:' + issue.number + ' feedback:' + issue.feedbackId + ' -->'")
  .replace('Draft for owner review. This comment does not approve the task.',
    'Revised draft for owner review. This comment does not approve the task.');
if (!buildRequest.includes('latest_draft: issue.latestDraft') ||
    !renderComment.includes("' feedback:' + issue.feedbackId")) {
  throw new Error('The approved refinement builder changed; review the feedback workflow adapter.');
}

export const code = {
  listCandidates: String.raw`
const rows = $input.all().flatMap(item => Array.isArray(item.json) ? item.json : [item.json]);
const states = ${JSON.stringify(states)};
if (rows.length === 100)
  throw new Error('Ready for approval list reached 100 Issues; pagination is required.');
const eligible = rows.filter(issue => {
  if (!Number.isInteger(issue.number) || issue.pull_request || issue.state !== 'open') return false;
  const labels = (issue.labels || []).map(label => typeof label === 'string' ? label : label.name);
  return labels.filter(label => states.includes(label)).join(',') === 'Ready for approval';
});
eligible.sort((a, b) => {
  const first = Date.parse(a.created_at), second = Date.parse(b.created_at);
  if (!Number.isFinite(first) || !Number.isFinite(second))
    throw new Error('Ready Issue has an invalid creation time.');
  return first - second || a.number - b.number;
});
return eligible.map(issue => ({json: {
  number: issue.number, title: issue.title, body: issue.body, url: issue.html_url,
  comments: issue.comments || 0,
}}));`,
  selectFeedback: String.raw`
const issues = $('List Candidates').all().map(item => item.json);
const grouped = new Map();
for (const [index, item] of $input.all().entries()) {
  const issue = $('List Candidates').itemMatching(index).json;
  if (item.json.statusCode !== 200 || !Array.isArray(item.json.body))
    throw new Error('Could not read comments on issue #' + issue.number);
  const comments = grouped.get(issue.number) || [];
  comments.push(...item.json.body);
  grouped.set(issue.number, comments);
}
for (const issue of issues) {
  if (issue.comments > 100) throw new Error('Issue #' + issue.number + ' has more than 100 comments.');
  if (typeof issue.title !== 'string' || typeof issue.body !== 'string' || issue.body.length > 12000)
    throw new Error('Issue #' + issue.number + ' needs a title and body of at most 12000 characters.');
  const comments = grouped.get(issue.number);
  if (!comments) throw new Error('Comments were not checked for issue #' + issue.number);
  const number = issue.number;
  const found = (() => { ${commentSelection} })();
  if (!found) continue;
  if (found.latestDraft.body.length > 15000)
    throw new Error('Issue #' + number + ' has an oversized draft.');
  return [{json: {
    ...issue, feedbackId: found.feedbackId, latestDraftId: found.latestDraft.id,
    latestDraft: {url: found.latestDraft.html_url, body: found.latestDraft.body},
    ownerComments: found.ownerComments.map(comment => ({
      id: comment.id, url: comment.html_url, body: comment.body,
    })),
  }}];
}
return [];`,
  verifyReady: String.raw`
const response = $input.first().json;
const selected = $('Select Feedback').first().json;
const states = ${JSON.stringify(states)};
if (response.statusCode !== 200 || !response.body)
  throw new Error('Could not re-read issue #' + selected.number + ' before refinement.');
const issue = response.body;
const labels = (issue.labels || []).map(label => typeof label === 'string' ? label : label.name);
if (issue.number !== selected.number || issue.state !== 'open' || issue.pull_request ||
    labels.filter(label => states.includes(label)).join(',') !== 'Ready for approval')
  throw new Error('Issue #' + selected.number + ' changed state; no labels were written.');
return [{json: {number: selected.number}}];`,
  verifyFeedback: String.raw`
const response = $input.first().json;
const selected = $('Select Feedback').first().json;
if (response.statusCode !== 200 || !Array.isArray(response.body))
  throw new Error('Could not re-read feedback on issue #' + selected.number);
const comments = response.body;
const number = selected.number;
const found = (() => { ${commentSelection} })();
if (!found || found.latestDraft.id !== selected.latestDraftId ||
    found.feedbackId !== selected.feedbackId ||
    found.ownerComments.map(comment => comment.id).join(',') !==
      selected.ownerComments.map(comment => comment.id).join(','))
  throw new Error('Feedback changed on issue #' + number + '; no labels were written.');
return [{json: {number}}];`,
  prepareRefining: String.raw`
const response = $input.first().json;
const selected = $('Select Feedback').first().json;
const states = ${JSON.stringify(states)};
if (response.statusCode !== 200 || !response.body)
  throw new Error('Could not re-read issue #' + selected.number + ' before state change.');
const issue = response.body;
const labels = (issue.labels || []).map(label => typeof label === 'string' ? label : label.name);
if (issue.number !== selected.number || issue.state !== 'open' || issue.pull_request ||
    labels.filter(label => states.includes(label)).join(',') !== 'Ready for approval')
  throw new Error('Issue #' + selected.number + ' changed state; no labels were written.');
return [{json: {number: selected.number,
  labels: [...labels.filter(label => !states.includes(label)), 'Refining']}}];`,
  buildRequest,
  verifyRefining: String.raw`
const response = $input.first().json;
const selected = $('Select Feedback').first().json;
const states = ${JSON.stringify(states)};
if (response.statusCode !== 200 || !response.body)
  throw new Error('Could not re-read issue #' + selected.number + ' before posting.');
const issue = response.body;
const labels = (issue.labels || []).map(label => typeof label === 'string' ? label : label.name);
if (issue.number !== selected.number || issue.state !== 'open' || issue.pull_request ||
    labels.filter(label => states.includes(label)).join(',') !== 'Refining')
  throw new Error('Issue #' + selected.number + ' changed state; no draft was posted.');
return [{json: {number: selected.number}}];`,
  renderComment,
  prepareReady: String.raw`
const response = $input.first().json;
const selected = $('Select Feedback').first().json;
const states = ${JSON.stringify(states)};
if (response.statusCode !== 200 || !response.body)
  throw new Error('Could not re-read issue #' + selected.number + ' before Ready.');
const issue = response.body;
const labels = (issue.labels || []).map(label => typeof label === 'string' ? label : label.name);
if (issue.number !== selected.number || issue.state !== 'open' || issue.pull_request ||
    labels.filter(label => states.includes(label)).join(',') !== 'Refining')
  throw new Error('Issue #' + selected.number + ' changed state; Ready was not set.');
return [{json: {number: selected.number,
  labels: [...labels.filter(label => !states.includes(label)), 'Ready for approval']}}];`,
};

function node(name, type, typeVersion, parameters, position, extra = {}) {
  const hash = createHash('sha1').update('bsf-feedback-refinement:' + name).digest('hex');
  const id = [hash.slice(0, 8), hash.slice(8, 12), '5' + hash.slice(13, 16),
    'a' + hash.slice(17, 20), hash.slice(20, 32)].join('-');
  return {id, name, type, typeVersion, parameters, position, ...extra};
}

function request(name, method, url, position, jsonBody, options = {}) {
  const parameters = {
    method, url, authentication: 'predefinedCredentialType', nodeCredentialType: 'githubApi', options,
  };
  if (jsonBody) Object.assign(parameters, {sendBody: true, specifyBody: 'json', jsonBody});
  return node(name, 'n8n-nodes-base.httpRequest', 4.2, parameters, position);
}

function codeNode(name, jsCode, position) {
  return node(name, 'n8n-nodes-base.code', 2, {mode: 'runOnceForAllItems', jsCode}, position);
}

export function buildWorkflow() {
  const nodes = [
    node('Every 5 minutes', 'n8n-nodes-base.scheduleTrigger', 1.2,
      {rule: {interval: [{field: 'minutes', minutesInterval: 5}]}}, [0, 0]),
    node('Manual test', 'n8n-nodes-base.manualTrigger', 1, {}, [0, 200]),
    request('List Ready Issues', 'GET', `${api}?state=open&labels=Ready%20for%20approval&per_page=100`,
      [220, 100]),
    codeNode('List Candidates', code.listCandidates, [440, 100]),
    request('List Candidate Comments', 'GET',
      `={{ '${api}/' + $json.number + '/comments?per_page=100' }}`, [660, 100], undefined,
      {response: {response: {fullResponse: true, responseFormat: 'json'}}}),
    codeNode('Select Feedback', code.selectFeedback, [880, 100]),
    request('Re-read Ready', 'GET', `={{ '${api}/' + $json.number }}`, [1100, 100], undefined,
      {response: {response: {fullResponse: true, responseFormat: 'json'}}}),
    codeNode('Verify Ready', code.verifyReady, [1320, 100]),
    request('Re-read Comments', 'GET',
      `={{ '${api}/' + $json.number + '/comments?per_page=100' }}`, [1540, 100], undefined,
      {response: {response: {fullResponse: true, responseFormat: 'json'}}}),
    codeNode('Verify Feedback', code.verifyFeedback, [1760, 100]),
    request('Re-read Before Refining', 'GET',
      `={{ '${api}/' + $json.number }}`, [1980, 100], undefined,
      {response: {response: {fullResponse: true, responseFormat: 'json'}}}),
    codeNode('Prepare Refining', code.prepareRefining, [2200, 100]),
    request('Set Refining', 'PATCH', `={{ '${api}/' + $json.number }}`, [2420, 100],
      '={{ JSON.stringify({labels: $json.labels}) }}'),
    codeNode('Build OpenAI Request', code.buildRequest, [2640, 100]),
    node('Refine with OpenAI', 'n8n-nodes-base.httpRequest', 4.2, {
      method: 'POST', url: 'https://api.openai.com/v1/responses',
      authentication: 'predefinedCredentialType', nodeCredentialType: 'openAiApi',
      sendBody: true, specifyBody: 'json', jsonBody: '={{ JSON.stringify($json.request) }}',
      options: {timeout: 120000},
    }, [2860, 100]),
    request('Re-read Before Draft', 'GET',
      `={{ '${api}/' + $('Select Feedback').first().json.number }}`, [3080, 100], undefined,
      {response: {response: {fullResponse: true, responseFormat: 'json'}}}),
    codeNode('Verify Refining', code.verifyRefining, [3300, 100]),
    codeNode('Validate and Render', code.renderComment, [3520, 100]),
    request('Post Revised Draft', 'POST',
      `={{ '${api}/' + $json.number + '/comments' }}`, [3740, 100],
      '={{ JSON.stringify({body: $json.commentBody}) }}'),
    request('Re-read Before Ready', 'GET',
      `={{ '${api}/' + $('Select Feedback').first().json.number }}`, [3960, 100], undefined,
      {response: {response: {fullResponse: true, responseFormat: 'json'}}}),
    codeNode('Prepare Ready', code.prepareReady, [4180, 100]),
    request('Set Ready for Approval', 'PATCH', `={{ '${api}/' + $json.number }}`,
      [4400, 100], '={{ JSON.stringify({labels: $json.labels}) }}'),
  ];
  const connections = {};
  for (let index = 2; index < nodes.length - 1; index++) {
    connections[nodes[index].name] = {main: [[{
      node: nodes[index + 1].name, type: 'main', index: 0,
    }]]};
  }
  for (const trigger of nodes.slice(0, 2)) {
    connections[trigger.name] = {main: [[{node: 'List Ready Issues', type: 'main', index: 0}]]};
  }
  return {
    name: 'BSF - Refine Owner Feedback', active: false, nodes, connections,
    settings: {executionOrder: 'v1', timezone: 'Europe/Copenhagen', saveDataErrorExecution: 'all'},
    pinData: {}, tags: [],
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(join(directory, 'n8n-feedback-refinement-workflow.json'),
    JSON.stringify(buildWorkflow(), null, 2) + '\n');
}
