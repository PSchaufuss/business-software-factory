import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const name = 'BSF - Review Pull Request';
export const repository = 'PSchaufuss/business-software-factory';
const api = 'https://api.github.com/repos/' + repository;
const prompt = readFileSync(new URL('./pr-review-prompt.md', import.meta.url), 'utf8')
  .replace(/\r\n/g, '\n').trim();

const contextTrigger = node('Receive Context Request', 'n8n-nodes-base.executeWorkflowTrigger',
  1.1, {inputSource: 'passthrough'}, 0);
const returnContext = node('Return Context', 'n8n-nodes-base.set', 3.4, {
  mode: 'raw', options: {},
}, 220);
const embeddedContext = {
  name: 'Return PR Review Context',
  nodes: [contextTrigger, returnContext],
  connections: { [contextTrigger.name]: {main: [[{node: returnContext.name, type: 'main', index: 0}]]} },
  settings: {executionOrder: 'v1'},
};

const reviewMarker = String.raw`
const reviewMarker = (number, sha) => '<!-- bsf-ai-review-v1 pr:' + number + ' head:' + sha + ' -->';
const hasReview = (comments, number, sha) =>
  comments.some(comment => typeof comment.body === 'string' &&
    comment.body.split('\n', 1)[0].trimEnd() === reviewMarker(number, sha));
`;

export const code = {
  candidates: String.raw`
const {statusCode, body, headers} = $input.first().json;
const repo = ${JSON.stringify(repository)};
if (statusCode !== 200 || !Array.isArray(body) || /rel="next"/.test(headers?.link || ''))
  throw new Error('Could not read the complete open PR list.');
return body.filter(pr => pr.state === 'open' && pr.draft === false &&
  Number.isSafeInteger(pr.number) && pr.number > 0 &&
  /^issue-[1-9][0-9]*$/.test(pr.head?.ref || '') &&
  /^[0-9a-f]{40}$/.test(pr.head?.sha || '') &&
  pr.head?.repo?.full_name === repo && pr.base?.repo?.full_name === repo && pr.base?.ref === 'main'
).map(pr => ({json: {prNumber: pr.number, headSha: pr.head.sha}}));`,
  eligibleCandidates: String.raw`
return $input.all().flatMap(({json: {statusCode, body: pr}}, index) => {
  const {prNumber, headSha} = $('Find Review Candidates').itemMatching(index).json;
  if (statusCode !== 200 || pr?.number !== prNumber)
    throw new Error('Could not read the candidate PR.');
  if (pr.state !== 'open' || pr.draft !== false || pr.head?.sha !== headSha ||
      !Number.isInteger(pr.changed_files) || pr.changed_files < 1 || pr.changed_files > 20)
    return [];
  return [{json: {prNumber, headSha}, pairedItem: {item: index}}];
});`,
  selectUnreviewed: reviewMarker + String.raw`
for (const [index, item] of $input.all().entries()) {
  const {statusCode, body, headers} = item.json;
  if (statusCode !== 200 || !Array.isArray(body) || /rel="next"/.test(headers?.link || ''))
    throw new Error('Could not check the complete PR comment history for duplicate reviews.');
  const {prNumber, headSha} = $('Filter Small PRs').itemMatching(index).json;
  if (!hasReview(body, prNumber, headSha))
    return [{json: {prNumber, headSha, postReview: true}, pairedItem: {item: index}}];
}
return [];`,
  validateSelection: String.raw`
const {prNumber, confirmSynthetic} = $input.first().json;
if (!Number.isSafeInteger(prNumber) || prNumber < 1)
  throw new Error('Set prNumber in Select PR to a positive integer.');
if (confirmSynthetic !== true)
  throw new Error('Confirm the Issue, discussion and PR contain only synthetic review data.');
return [{json: {prNumber, postReview: false}}];`,
  linkIssue: String.raw`
const {prNumber, headSha, postReview} = $('Review Selection').first().json;
const pr = $input.first().json.body;
const repo = ${JSON.stringify(repository)};
const issueRef = /^issue-([1-9][0-9]*)$/.exec(pr?.head?.ref || '');
const issueNumber = Number(issueRef?.[1]);
if (pr?.number !== prNumber || !Number.isSafeInteger(issueNumber) ||
    pr.head?.repo?.full_name !== repo || pr.base?.repo?.full_name !== repo || pr.base?.ref !== 'main')
  throw new Error('Select a same-repository PR from issue-N into main.');
if (postReview && (pr.state !== 'open' || pr.draft !== false || pr.head.sha !== headSha ||
    !Number.isInteger(pr.changed_files) || pr.changed_files < 1 || pr.changed_files > 20))
  return [];
if (!Number.isInteger(pr.changed_files) || pr.changed_files < 1 || pr.changed_files > 20)
  throw new Error('Select a small PR with 1 to 20 changed files.');
if (!/^[0-9a-f]{40}$/i.test(pr.head.sha) || !/^[0-9a-f]{40}$/i.test(pr.base.sha))
  throw new Error('Could not identify the PR source and base revisions.');
return [{json: {issueNumber, prNumber}}];`,
  prepareContext: String.raw`
const {issueNumber, prNumber} = $('Link Issue').first().json;
const {postReview} = $('Review Selection').first().json;
const issue = $('Read Issue').first().json.body;
const comments = $('Read Issue Comments').first().json.body;
const files = $('Read PR Files').first().json.body;
const pr = $('Read PR').first().json.body;
const latest = $input.first().json.body;
if (issue?.number !== issueNumber || issue.pull_request)
  throw new Error('The branch does not point to a readable task Issue.');
if (!Array.isArray(comments) || comments.length >= 100)
  throw new Error('Issue discussion exceeds the supported review size.');
if (postReview && (latest?.state !== 'open' || latest.draft !== false))
  return [];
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
// Build plain JSON here. The tool parameter only reads the resulting string.
const embedded = ${JSON.stringify(embeddedContext)};
embedded.nodes[1].parameters.jsonOutput = JSON.stringify(reviewContext);
return [{json: {issueNumber, prNumber, headSha: pr.head.sha, reviewContext,
  toolWorkflowJson: JSON.stringify(embedded)}}];`,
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
  preparePost: reviewMarker + String.raw`
const report = $('Review Report').first().json;
const {pullRequestNumber, headSha} = report;
const original = $('Read PR').first().json.body;
const {statusCode, body: latest} = $input.first().json;
if (statusCode !== 200 || latest?.number !== pullRequestNumber)
  throw new Error('Could not verify the PR before posting.');
if (latest.state !== 'open' || latest.draft !== false ||
    latest.head?.sha !== headSha || latest.base?.sha !== original.base.sha)
  return [];
const comments = $('Recheck PR Comments').first().json;
if (comments.statusCode !== 200 || !Array.isArray(comments.body) || /rel="next"/.test(comments.headers?.link || ''))
  throw new Error('Could not recheck the complete PR comment history.');
if (hasReview(comments.body, pullRequestNumber, headSha)) return [];
const review = report.review.trim().replace(/<!--/g, '&lt;!--').replace(/@/g, '@\u200b');
const body = reviewMarker(pullRequestNumber, headSha) + '\n## AI review\n\n' +
  'Commit ' + headSha + '. This review is advisory.\n\n' + review;
return [{json: {pullRequestNumber, body}}];`,
  verifyPost: String.raw`
const expected = $('Prepare Review Comment').first().json;
const {statusCode, body} = $input.first().json;
if (statusCode !== 201 || !Number.isSafeInteger(body?.id) || body.body !== expected.body)
  throw new Error('GitHub did not confirm the review comment. Check the PR before retrying.');
return [{json: {
  pullRequestNumber: expected.pullRequestNumber,
  headSha: $('Review Report').first().json.headSha,
  commentId: body.id, commentUrl: body.html_url, status: 'posted',
}}];`,
};

function node(label, type, typeVersion, parameters, x, y = 0) {
  const hash = createHash('sha1').update(name + ':' + label).digest('hex');
  const id = [hash.slice(0, 8), hash.slice(8, 12), '5' + hash.slice(13, 16),
    'a' + hash.slice(17, 20), hash.slice(20, 32)].join('-');
  return {id, name: label, type, typeVersion, parameters, position: [x, y]};
}

const github = (label, url, x, y = 0, overrides = {}) => node(label, 'n8n-nodes-base.httpRequest', 4.2, {
  method: 'GET', url, authentication: 'predefinedCredentialType', nodeCredentialType: 'githubApi',
  options: {timeout: 15000, response: {response: {fullResponse: true, responseFormat: 'json'}}},
  ...overrides,
}, x, y);
const script = (label, jsCode, x, y = 0) => node(label, 'n8n-nodes-base.code', 2, {
  mode: 'runOnceForAllItems', jsCode,
}, x, y);
const prUrl = '={{ ' + JSON.stringify(api + '/pulls/') + ' + ';
const prCommentsUrl = '={{ ' + JSON.stringify(api + '/issues/') + ' + ';
const issueUrl = '={{ ' + JSON.stringify(api + '/issues/') + ' + $(\'Link Issue\').first().json.issueNumber';
const selectedPr = '$(\'Link Issue\').first().json.prNumber';
const lang = '@n8n/n8n-nodes-langchain.';
const manual = [
  node('Manual test', 'n8n-nodes-base.manualTrigger', 1, {}, -220, 240),
  script('Select PR', 'return [{json: {prNumber: 0, confirmSynthetic: false}}];', 0, 240),
  script('Validate Selection', code.validateSelection, 220, 240),
];
const scheduled = [
  node('Every 5 minutes', 'n8n-nodes-base.scheduleTrigger', 1.2,
    {rule: {interval: [{field: 'minutes', minutesInterval: 5}]}}, -880),
  github('List Open PRs', api + '/pulls?state=open&base=main&sort=updated&direction=asc&per_page=100', -660),
  script('Find Review Candidates', code.candidates, -440),
  github('Read Candidate PRs', prUrl + '$json.prNumber }}', -220),
  script('Filter Small PRs', code.eligibleCandidates, 0),
  github('Read PR Comments', prCommentsUrl + "$json.prNumber + '/comments?per_page=100' }}", 220),
  script('Select Unreviewed PR', code.selectUnreviewed, 440),
];
const main = [
  script('Review Selection', 'return $input.all();', 550, 120),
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
const publishReview = [
  script('Only Scheduled Reviews', "return $('Review Selection').first().json.postReview ? $input.all() : [];", 2780),
  github('Recheck PR Comments', prCommentsUrl + "$json.pullRequestNumber + '/comments?per_page=100' }}", 3000),
  github('Recheck PR Head', prUrl + "$('Review Report').first().json.pullRequestNumber }}", 3220),
  script('Prepare Review Comment', code.preparePost, 3440),
  github('Post Review Comment', prCommentsUrl + "$json.pullRequestNumber + '/comments' }}", 3660, 0, {
    method: 'POST', sendBody: true, specifyBody: 'json', jsonBody: '={{ {body: $json.body} }}',
  }),
  script('Verify Review Comment', code.verifyPost, 3880),
];

const model = node('OpenAI Review Model', lang + 'lmChatOpenAi', 1.3, {
  model: {__rl: true, value: 'gpt-6.1-terra', mode: 'list'},
  responsesApiEnabled: true,
  options: {maxTokens: 3000, maxRetries: 0, timeout: 90000},
}, 2200, 240);
const tool = node('read_review_context', lang + 'toolWorkflow', 2.2, {
  description: 'Read the validated, fixed context for this run, including Issue, PR, changed files and limitations. Input may be an empty string.',
  source: 'parameter',
  workflowJson: "={{ $('Prepare Review Context').first().json.toolWorkflowJson }}",
}, 2390, 240);

const connections = {};
for (const path of [[...manual, main[0]], [...scheduled, main[0]], [...main, ...publishReview]]) {
  path.slice(0, -1).forEach((current, index) => {
    connections[current.name] = {main: [[{node: path[index + 1].name, type: 'main', index: 0}]]};
  });
}
for (const [source, type] of [[model, 'ai_languageModel'], [tool, 'ai_tool']])
  connections[source.name] = {[type]: [[{node: 'PR Review Agent', type, index: 0}]]};

export const workflow = {name, active: false,
  nodes: [...manual, ...scheduled, ...main, ...publishReview, model, tool], connections,
  settings: {executionOrder: 'v1', timezone: 'Europe/Copenhagen', executionTimeout: 240}, pinData: {}, tags: []};
writeFileSync(new URL('./n8n-pr-review-workflow.json', import.meta.url),
  JSON.stringify(workflow, null, 2) + '\n');
