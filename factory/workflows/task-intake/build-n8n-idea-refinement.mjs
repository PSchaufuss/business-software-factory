import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';

const directory = dirname(fileURLToPath(import.meta.url));
const prompt = readFileSync(join(directory, '..', '..', 'prompts', 'refine-task.md'), 'utf8').replace(/\r\n/g, '\n');
const template = readFileSync(join(directory, '..', '..', 'templates', 'task-specification.md'), 'utf8').replace(/\r\n/g, '\n');
const repository = 'PSchaufuss/business-software-factory';
const states = ['Ideas', 'Refining', 'Ready for approval', 'Approved', 'Building', 'Waiting for you', 'Stuck', 'Your QA', 'Done'];

export const code = {
  selectIssue: String.raw`
const rows = $input.all().flatMap(item => Array.isArray(item.json) ? item.json : [item.json]);
const states = ${JSON.stringify(states)};
const eligible = rows.filter(issue => {
  if (!Number.isInteger(issue.number) || issue.pull_request || issue.state !== 'open') return false;
  const labels = (issue.labels || []).map(label => typeof label === 'string' ? label : label.name);
  return labels.filter(label => states.includes(label)).length === 1 && labels.includes('Ideas');
});
eligible.sort((a, b) => a.number - b.number);
if (!eligible.length) return [];
return eligible.map(issue => ({json: {
  number: issue.number,
  title: issue.title,
  body: issue.body,
  url: issue.html_url,
  comments: issue.comments || 0,
  commentPage: 1,
}}));`,
  checkComments: String.raw`
const commentsByIssue = new Map();
for (const [index, item] of $input.all().entries()) {
  const issue = $('Select Issue').itemMatching(index).json;
  const comments = commentsByIssue.get(issue.number) || [];
  if (item.json.statusCode !== 200 || !Array.isArray(item.json.body)) {
    throw new Error('Comments request failed for issue #' + issue.number);
  }
  const rows = item.json.body;
  comments.push(...rows.filter(comment => typeof comment.body === 'string'));
  commentsByIssue.set(issue.number, comments);
}
for (const issue of $('Select Issue').all().map(item => item.json)) {
  const comments = commentsByIssue.get(issue.number);
  if (!comments) throw new Error('Comments were not checked for issue #' + issue.number);
  const marker = '<!-- bsf-refinement-v1 issue:' + issue.number + ' -->';
  if (comments.some(comment => comment.body.includes(marker))) continue;
  if (typeof issue.title !== 'string' || typeof issue.body !== 'string' || issue.body.length > 12000) {
    throw new Error('Issue #' + issue.number + ' needs a title and body of at most 12000 characters.');
  }
  if (issue.comments > 100) {
    throw new Error('Issue #' + issue.number + ' has more than 100 comments; manual review is required.');
  }
  const ownerComments = comments.filter(comment =>
    comment.user?.login?.toLowerCase() === 'pschaufuss' && !comment.body.includes('<!-- bsf-refinement-v1')
  );
  if (ownerComments.length > 5 || ownerComments.some(comment => comment.body.length > 4000)) {
    throw new Error('Issue #' + issue.number + ' has too many or too-long owner comments for bounded refinement.');
  }
  return [{json: {
  ...issue,
  ownerComments: ownerComments.map(comment => ({url: comment.html_url, body: comment.body})),
  }}];
}
return [];`,
  prepareRefining: String.raw`
const issue = $input.first().json;
const states = ${JSON.stringify(states)};
const labels = (issue.labels || []).map(label => typeof label === 'string' ? label : label.name);
if (issue.state !== 'open' || labels.filter(label => states.includes(label)).join(',') !== 'Ideas') {
  throw new Error('Issue #' + issue.number + ' changed state before refinement; no labels were written.');
}
return [{json: {
  number: issue.number,
  labels: [...labels.filter(label => !states.includes(label)), 'Refining'],
}}];`,
  buildRequest: String.raw`
const issue = $('Check Comments').first().json;
const prompt = ${JSON.stringify(prompt)};
const template = ${JSON.stringify(template)};
const fields = [
  'title', 'business_objective', 'context_dependencies', 'required_behavior',
  'out_of_scope', 'technical_constraints', 'security_data_considerations',
  'acceptance_criteria', 'verification', 'open_questions', 'source_references'
];
const stringFields = ['title', 'business_objective', 'context_dependencies'];
const properties = Object.fromEntries(fields.map(field => [field, stringFields.includes(field)
  ? {type: 'string'} : {type: 'array', items: {type: 'string'}}]));
const request = {
  model: 'gpt-6-luna',
  reasoning: {effort: 'low'},
  max_output_tokens: 2500,
  store: false,
  input: [
    {role: 'developer', content: prompt},
    {role: 'user', content: JSON.stringify({
      issue: {number: issue.number, title: issue.title, body: issue.body, url: issue.url},
      owner_comments: issue.ownerComments,
      task_specification_template: template,
    })},
  ],
  text: {format: {type: 'json_schema', name: 'task_specification', strict: true,
    schema: {type: 'object', properties, required: fields, additionalProperties: false}}},
};
return [{json: {request}}];`,
  renderComment: String.raw`
const response = $input.first().json;
const issue = $('Check Comments').first().json;
if (response.status !== 'completed') throw new Error('OpenAI response did not complete for issue #' + issue.number);
const parts = (response.output || []).flatMap(item => item.content || []);
if (parts.some(part => part.type === 'refusal')) throw new Error('OpenAI refused issue #' + issue.number);
const output = parts.filter(part => part.type === 'output_text').map(part => part.text).join('');
let spec;
try { spec = JSON.parse(output); } catch { throw new Error('Invalid JSON for issue #' + issue.number); }
const fields = [
  'title', 'business_objective', 'context_dependencies', 'required_behavior',
  'out_of_scope', 'technical_constraints', 'security_data_considerations',
  'acceptance_criteria', 'verification', 'open_questions', 'source_references'
];
const stringFields = ['title', 'business_objective', 'context_dependencies'];
if (!spec || typeof spec !== 'object' || Array.isArray(spec) ||
    Object.keys(spec).sort().join(',') !== [...fields].sort().join(',')) {
  throw new Error('Unexpected specification fields for issue #' + issue.number);
}
for (const field of fields) {
  const value = spec[field];
  if (stringFields.includes(field)) {
    if (typeof value !== 'string' || !value.trim() || value.length > 1000)
      throw new Error('Invalid field ' + field + ' for issue #' + issue.number);
  } else if (!Array.isArray(value) || value.length > 20 ||
             value.some(entry => typeof entry !== 'string' || !entry.trim() || entry.length > 1000)) {
    throw new Error('Invalid field ' + field + ' for issue #' + issue.number);
  }
}
if (!spec.required_behavior.length || !spec.acceptance_criteria.length || !spec.source_references.length)
  throw new Error('Incomplete specification for issue #' + issue.number);
const safe = value => value.replace(/@/g, '@\u200b');
const lines = values => values.length ? values.map(value => '- ' + safe(value)).join('\n') : '- None stated';
const numbered = values => values.map((value, index) => (index + 1) + '. ' + safe(value)).join('\n');
const commentBody = [
  '<!-- bsf-refinement-v1 issue:' + issue.number + ' -->',
  '## Task',
  '- Issue: #' + issue.number,
  '- Title: ' + safe(spec.title),
  '- Business objective: ' + safe(spec.business_objective),
  '- Context and dependencies: ' + safe(spec.context_dependencies),
  '', '## Scope',
  '- Required behavior:\n' + lines(spec.required_behavior),
  '- Out of scope:\n' + lines(spec.out_of_scope),
  '- Technical constraints:\n' + lines(spec.technical_constraints),
  '- Security and data considerations:\n' + lines(spec.security_data_considerations),
  '', '## Acceptance criteria', numbered(spec.acceptance_criteria),
  '', '## Verification', lines(spec.verification),
  '', '## Open questions', lines(spec.open_questions),
  '', '## Source references', lines(spec.source_references),
  '', 'Draft for owner review. This comment does not approve the task.',
].join('\n');
return [{json: {number: issue.number, commentBody}}];`,
  prepareReady: String.raw`
const issue = $input.first().json;
const states = ${JSON.stringify(states)};
const labels = (issue.labels || []).map(label => typeof label === 'string' ? label : label.name);
if (issue.state !== 'open' || labels.filter(label => states.includes(label)).join(',') !== 'Refining') {
  throw new Error('Issue #' + issue.number + ' changed state; Ready for approval was not set.');
}
return [{json: {
  number: issue.number,
  labels: [...labels.filter(label => !states.includes(label)), 'Ready for approval'],
}}];`,
};

function node(name, type, typeVersion, parameters, position, extra = {}) {
  const hash = createHash('sha1').update('bsf-idea-refinement:' + name).digest('hex');
  const id = [hash.slice(0, 8), hash.slice(8, 12), '5' + hash.slice(13, 16),
    'a' + hash.slice(17, 20), hash.slice(20, 32)].join('-');
  return {id, name, type, typeVersion, parameters, position, ...extra};
}

function githubRequest(name, method, url, position, jsonBody, options = {}) {
  const parameters = {
    method,
    url,
    authentication: 'predefinedCredentialType',
    nodeCredentialType: 'githubApi',
    options,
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
    githubRequest('List Ideas', 'GET',
      'https://api.github.com/repos/' + repository + '/issues?state=open&labels=Ideas&per_page=100', [240, 100]),
    codeNode('Select Issue', code.selectIssue, [460, 100]),
    githubRequest('List Comments', 'GET',
      "={{ 'https://api.github.com/repos/" + repository + "/issues/' + $json.number + '/comments?per_page=100&page=' + $json.commentPage }}",
      [680, 100], undefined, {response: {response: {fullResponse: true, responseFormat: 'json'}}}),
    codeNode('Check Comments', code.checkComments, [900, 100]),
    githubRequest('Re-read Idea', 'GET',
      "={{ 'https://api.github.com/repos/" + repository + "/issues/' + $json.number }}", [1120, 100]),
    codeNode('Prepare Refining', code.prepareRefining, [1340, 100]),
    githubRequest('Set Refining', 'PATCH',
      "={{ 'https://api.github.com/repos/" + repository + "/issues/' + $json.number }}", [1560, 100],
      '={{ JSON.stringify({labels: $json.labels}) }}'),
    codeNode('Build OpenAI Request', code.buildRequest, [1780, 100]),
    node('Refine with OpenAI', 'n8n-nodes-base.httpRequest', 4.2, {
      method: 'POST', url: 'https://api.openai.com/v1/responses',
      authentication: 'predefinedCredentialType', nodeCredentialType: 'openAiApi',
      sendBody: true, specifyBody: 'json', jsonBody: '={{ JSON.stringify($json.request) }}',
      options: {timeout: 120000},
    }, [2000, 100]),
    codeNode('Validate and Render', code.renderComment, [2220, 100]),
    githubRequest('Post Draft Comment', 'POST',
      "={{ 'https://api.github.com/repos/" + repository + "/issues/' + $json.number + '/comments' }}", [2440, 100],
      '={{ JSON.stringify({body: $json.commentBody}) }}'),
    githubRequest('Re-read Refining', 'GET',
      "={{ 'https://api.github.com/repos/" + repository + "/issues/' + $('Check Comments').first().json.number }}",
      [2660, 100]),
    codeNode('Prepare Ready', code.prepareReady, [2880, 100]),
    githubRequest('Set Ready for Approval', 'PATCH',
      "={{ 'https://api.github.com/repos/" + repository + "/issues/' + $json.number }}", [3100, 100],
      '={{ JSON.stringify({labels: $json.labels}) }}'),
  ];
  const connections = {};
  const next = names => {
    for (let i = 0; i < names.length - 1; i++) {
      connections[names[i]] = {main: [[{node: names[i + 1], type: 'main', index: 0}]]};
    }
  };
  next(nodes.slice(2).map(item => item.name));
  for (const trigger of nodes.slice(0, 2)) {
    connections[trigger.name] = {main: [[{node: 'List Ideas', type: 'main', index: 0}]]};
  }
  return {
    name: 'BSF - Refine Ideas',
    active: false,
    nodes,
    connections,
    settings: {executionOrder: 'v1', timezone: 'Europe/Copenhagen', saveDataErrorExecution: 'all'},
    pinData: {},
    tags: [],
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(join(directory, 'n8n-idea-refinement-workflow.json'), JSON.stringify(buildWorkflow(), null, 2) + '\n');
}
