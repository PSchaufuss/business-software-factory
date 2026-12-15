import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildWorkflow, collectResults, planComment, planQuestion, prepareWaiting } from './build-n8n-collect-runner-results.mjs';

const row = {issue: 17, attempt: 2, branch: 'issue-17', updated_at: '2026-12-15T12:00:00Z'};
const collect = (results, truncated = false, statusCode = 200) =>
  new Function('$input', collectResults)({first: () => ({json: {statusCode, body: {results, truncated}}})});

test('simulated completed, question and stuck jobs produce their respective result data', () => {
  const jobs = collect([
    {...row, status: 'done', pr: 22},
    {...row, issue: 18, branch: 'issue-18', status: 'question', question: 'Which Danish sentence?'},
    {...row, issue: 19, branch: 'issue-19', status: 'stuck', detail: 'private error text'},
  ]).map(item => item.json);
  assert.deepEqual(jobs.map(job => job.status), ['done', 'question', 'stuck']);
  assert.equal(jobs[0].pr, 22);
  assert.equal(jobs[0].resultKey, '17:2');
  assert.equal(jobs[1].question, 'Which Danish sentence?');
  assert.equal(jobs[2].detail, undefined);
});

test('empty list is harmless; invalid, incomplete or truncated results fail visibly', () => {
  assert.deepEqual(collect([]), []);
  assert.throws(() => collect([], true), /truncated/);
  assert.throws(() => collect([], false, 401), /valid result list/);
  assert.throws(() => collect([{...row, status: 'running'}]), /Invalid/);
  assert.throws(() => collect([{...row, status: 'done'}]), /pull request/);
  assert.throws(() => collect([{...row, status: 'question', question: ' '}]), /bounded question/);
});

const run = (code, body, previous, statusCode = 200) =>
  new Function('$input', '$', code)({first: () => ({json: {body, statusCode}})},
    name => ({first: () => ({json: previous[name]})}));

test('question delivery checks the Building state, preserves other labels and skips answered questions', () => {
  const question = {issue: 17, attempt: 2, question: 'Choose A or B.'};
  const issue = {number: 17, state: 'open', user: {login: 'PSchaufuss'},
    labels: [{name: 'Building'}, {name: 'enhancement'}]};
  assert.deepEqual(run(planQuestion, [issue], {'Find Questions': {questions: [question]}}), [{json: question}]);
  const plan = run(planComment, [], {'Match Building Issue': question})[0].json;
  assert.equal(plan.needsComment, true);
  assert.match(plan.comment, /^<!-- bsf-runner-question issue:17 attempt:2 -->\n> Choose A or B\./);
  const posted = {id: 20, user: {login: 'PSchaufuss'}, body: plan.comment};
  assert.equal(run(planComment, [posted], {'Match Building Issue': question})[0].json.needsComment, false);
  assert.deepEqual(run(planComment, [posted, {id: 21, user: posted.user, body: 'BSF answer: B'}],
    {'Match Building Issue': question}), []);
  assert.deepEqual(run(prepareWaiting, issue, {'Plan Question Comment': plan}),
    [{json: {issue: 17, labels: ['enhancement', 'Waiting for you']}}]);
  assert.deepEqual(run(prepareWaiting, {...issue, labels: [{name: 'Approved'}]},
    {'Plan Question Comment': plan}), []);
});

test('inactive export reads the runner and routes GitHub writes through question-specific guards', () => {
  const exported = JSON.parse(readFileSync(new URL('./n8n-collect-runner-results-workflow.json', import.meta.url)));
  assert.deepEqual(exported, buildWorkflow());
  assert.equal(exported.active, false);
  const requests = exported.nodes.filter(node => node.parameters.url?.includes('host.docker.internal'));
  assert.equal(requests.length, 1);
  assert.equal(requests[0].parameters.method, 'GET');
  assert.equal(requests[0].parameters.url, 'http://host.docker.internal:8765/results');
  assert.equal(requests[0].parameters.genericAuthType, 'httpHeaderAuth');
  assert.equal(requests[0].credentials, undefined);
  assert.deepEqual(exported.connections['Needs Question Comment?'].main.map(output => output[0].node),
    ['Post Question', 'Re-read Before Waiting']);
  assert.equal(exported.connections['Prepare Waiting State'].main[0][0].node, 'Set Waiting for You');
});
