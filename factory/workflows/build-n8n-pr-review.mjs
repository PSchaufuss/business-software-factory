import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const name = 'BSF - Review Pull Request';
export const repository = 'PSchaufuss/business-software-factory';
const api = 'https://api.github.com/repos/' + repository;
const prompt = readFileSync(new URL('./pr-review-prompt.md', import.meta.url), 'utf8').trim();

export const code = {
  validateSelection: String.raw`
const {prNumber, confirmSynthetic} = $input.first().json;
if (!Number.isSafeInteger(prNumber) || prNumber < 1)
  throw new Error('Set prNumber in Select PR to a positive integer.');
if (confirmSynthetic !== true)
  throw new Error('Confirm the Issue, discussion and PR contain only synthetic review data.');
return [{json: {prNumber}}];`,
  linkIssue: String.raw`
const {prNumber} = $('Validate Selection').first().json;
const pr = $input.first().json.body;
const repo = ${JSON.stringify(repository)};
const issueRef = /^issue-([1-9][0-9]*)$/.exec(pr?.head?.ref || '');
const issueNumber = Number(issueRef?.[1]);
if (pr?.number !== prNumber || !Number.isSafeInteger(issueNumber) ||
    pr.head?.repo?.full_name !== repo || pr.base?.repo?.full_name !== repo || pr.base?.ref !== 'main')
  throw new Error('Select a same-repository PR from issue-N into main.');
if (!Number.isInteger(pr.changed_files) || pr.changed_files < 1 || pr.changed_files > 20)
  throw new Error('Select a small PR with 1 to 20 changed files.');
if (!/^[0-9a-f]{40}$/i.test(pr.head.sha) || !/^[0-9a-f]{40}$/i.test(pr.base.sha))
  throw new Error('Could not identify the PR source and base revisions.');
return [{json: {issueNumber, prNumber}}];`,
  prepareContext: String.raw`
const {issueNumber, prNumber} = $('Link Issue').first().json;
const issue = $('Read Issue').first().json.body;
const comments = $('Read Issue Comments').first().json.body;
const files = $('Read PR Files').first().json.body;
const pr = $('Read PR').first().json.body;
const latest = $input.first().json.body;
if (issue?.number !== issueNumber || issue.pull_request)
  throw new Error('The branch does not point to a readable task Issue.');
if (!Array.isArray(comments) || comments.length >= 100)
  throw new Error('Issue discussion exceeds the supported review size.');
if (!Array.isArray(files) || files.length !== pr.changed_files ||
    latest?.number !== prNumber || latest.head?.sha !== pr.head.sha ||
    latest.base?.sha !== pr.base.sha || latest.changed_files !== pr.changed_files)
  throw new Error('The PR changed during review or the file list is incomplete. Run again.');

const limitations = ['GitHub patches may omit binary changes or large diffs. No tests or CI checks were run by this workflow.'];
const limited = (value, max, label) => {
  const text = typeof value === 'string' ? value : '';
  if (text.length > max) limitations.push(label + ' was truncated.');
  return text.slice(0, max);
};
if (comments.length > 10) limitations.push('Only the last 10 Issue comments are included.');
let remainingPatch = 30000;
const changes = files.map(file => {
  const path = limited(file.filename, 300, 'File path');
  if (typeof file.patch !== 'string') limitations.push('Patch unavailable for ' + path + '.');
  const patch = limited(file.patch, Math.min(8000, remainingPatch), 'Patch for ' + path);
  remainingPatch -= patch.length;
  return {path, status: file.status, patch};
});
const reviewContext = {
  issue: {number: issueNumber, title: limited(issue.title, 300, 'Issue title'),
    body: limited(issue.body, 12000, 'Issue body'),
    comments: comments.slice(-10).map((comment, index) => ({
      author: limited(comment.user?.login, 100, 'Comment author'),
      body: limited(comment.body, 2200, 'Issue comment ' + (index + 1)),
    }))},
  pullRequest: {number: prNumber, state: pr.state, headSha: pr.head.sha,
    title: limited(pr.title, 300, 'PR title'), body: limited(pr.body, 5000, 'PR description')},
  changes,
  limitations,
};
return [{json: {issueNumber, prNumber, headSha: pr.head.sha, reviewContext}}];`,
  report: String.raw`
const context = $('Prepare Review Context').first().json;
const {output, intermediateSteps} = $input.first().json;
const expected = JSON.stringify(context.reviewContext);
const receivedContext = Array.isArray(intermediateSteps) && intermediateSteps.some(step => {
  if (step.action?.tool !== 'read_review_context' || typeof step.observation !== 'string')
    return false;
  try {
    const data = JSON.parse(step.observation);
    return Array.isArray(data) && data.length === 1 && JSON.stringify(data[0]) === expected;
  } catch {
    return false;
  }
});
if (!receivedContext)
  throw new Error('No successful review context tool result was recorded. Inspect read_review_context.');
if (typeof output !== 'string' || !output.trim())
  throw new Error('The review agent returned no report.');
return [{json: {
  issueNumber: context.issueNumber, pullRequestNumber: context.prNumber,
  headSha: context.headSha, limitations: context.reviewContext.limitations, review: output,
}}];`,
};

function node(label, type, typeVersion, parameters, x, y = 0) {
  const hash = createHash('sha1').update(name + ':' + label).digest('hex');
  const id = [hash.slice(0, 8), hash.slice(8, 12), '5' + hash.slice(13, 16),
    'a' + hash.slice(17, 20), hash.slice(20, 32)].join('-');
  return {id, name: label, type, typeVersion, parameters, position: [x, y]};
}

const github = (label, url, x) => node(label, 'n8n-nodes-base.httpRequest', 4.2, {
  method: 'GET', url, authentication: 'predefinedCredentialType', nodeCredentialType: 'githubApi',
  options: {timeout: 15000, response: {response: {fullResponse: true, responseFormat: 'json'}}},
}, x);
const script = (label, jsCode, x) => node(label, 'n8n-nodes-base.code', 2, {
  mode: 'runOnceForAllItems', jsCode,
}, x);
const prUrl = '={{ ' + JSON.stringify(api + '/pulls/') + ' + ';
const issueUrl = '={{ ' + JSON.stringify(api + '/issues/') + ' + $(\'Link Issue\').first().json.issueNumber';
const selectedPr = '$(\'Link Issue\').first().json.prNumber';
const lang = '@n8n/n8n-nodes-langchain.';
const main = [
  node('Manual test', 'n8n-nodes-base.manualTrigger', 1, {}, 0),
  script('Select PR', 'return [{json: {prNumber: 0, confirmSynthetic: false}}];', 220),
  script('Validate Selection', code.validateSelection, 440),
  github('Read PR', prUrl + '$json.prNumber }}', 660),
  script('Link Issue', code.linkIssue, 880),
  github('Read Issue', issueUrl + ' }}', 1100),
  github('Read Issue Comments', issueUrl + " + '/comments?per_page=100' }}", 1320),
  github('Read PR Files', prUrl + selectedPr + " + '/files?per_page=30' }}", 1540),
  github('Verify PR Snapshot', prUrl + selectedPr + ' }}', 1760),
  script('Prepare Review Context', code.prepareContext, 1980),
  node('PR Review Agent', lang + 'agent', 3.1, {
    promptType: 'define',
    text: 'Review the selected pull request. Read the review context with your tool first.',
    options: {systemMessage: prompt, maxIterations: 4, returnIntermediateSteps: true},
  }, 2220),
  script('Review Report', code.report, 2560),
];

const model = node('OpenAI Review Model', lang + 'lmChatOpenAi', 1.3, {
  model: {__rl: true, value: 'gpt-6.1-terra', mode: 'list'},
  responsesApiEnabled: true,
  options: {reasoningEffort: 'low', maxTokens: 3000, maxRetries: 0, timeout: 90000},
}, 2200, 240);
const contextTrigger = node('Receive Context Request', 'n8n-nodes-base.executeWorkflowTrigger',
  1.1, {inputSource: 'passthrough'}, 0);
const embeddedContext = {
  name: 'Return PR Review Context',
  nodes: [contextTrigger],
  connections: { [contextTrigger.name]: {main: [[{node: 'Return Context', type: 'main', index: 0}]]} },
  settings: {executionOrder: 'v1'},
};
const returnContext = node('Return Context', 'n8n-nodes-base.set', 3.4, {
  mode: 'raw', jsonOutput: '', options: {},
}, 220);
// The parent expression provides plain JSON to the embedded Set node.
// The tool receives no model-selected fields, paths, or URLs.
const tool = node('read_review_context', lang + 'toolWorkflow', 2.2, {
  description: 'Read the validated, fixed context for this run, including Issue, PR, changed files and limitations. Input may be an empty string.',
  source: 'parameter',
  workflowJson: '={{ JSON.stringify({ ...' + JSON.stringify(embeddedContext) +
    ', nodes: [' + JSON.stringify(contextTrigger) + ', { ...' + JSON.stringify(returnContext) +
    ', parameters: { mode: "raw", jsonOutput: JSON.stringify($("Prepare Review Context").first().json.reviewContext), options: {} } }] }) }}',
}, 2390, 240);

const connections = Object.fromEntries(main.slice(0, -1).map((current, index) =>
  [current.name, {main: [[{node: main[index + 1].name, type: 'main', index: 0}]]}]));
for (const [source, type] of [[model, 'ai_languageModel'], [tool, 'ai_tool']])
  connections[source.name] = {[type]: [[{node: 'PR Review Agent', type, index: 0}]]};

export const workflow = {name, active: false, nodes: [...main, model, tool], connections,
  settings: {executionOrder: 'v1', timezone: 'Europe/Copenhagen'}, pinData: {}, tags: []};
writeFileSync(new URL('./n8n-pr-review-workflow.json', import.meta.url),
  JSON.stringify(workflow, null, 2) + '\n');
