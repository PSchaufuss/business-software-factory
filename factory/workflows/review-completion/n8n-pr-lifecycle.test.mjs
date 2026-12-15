import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import { buildQaWorkflow, buildDoneWorkflow, code } from './build-n8n-pr-lifecycle.mjs';

const directory = fileURLToPath(new URL('.', import.meta.url));
const repo = 'PSchaufuss/business-software-factory';
const response = (body, statusCode = 200) => ({body, statusCode});
const issue = (number, state, open = true, created_at = '2026-12-01T10:00:00Z') => ({
  number, state: open ? 'open' : 'closed', created_at,
  labels: [{name: state}, {name: 'enhancement'}],
});
const pr = (number, issueNumber, state = 'open') => ({
  number, state, draft: false, body: 'Summary and test results',
  closed_at: state === 'closed' ? '2026-12-08T10:00:00Z' : null,
  head: {ref: `issue-${issueNumber}`, repo: {full_name: repo}},
  base: {ref: 'main', repo: {full_name: repo}},
});

function run(name, input, previous = {}) {
  const result = runInNewContext('(function () { ' + code[name] + '\n})()', {
    $input: {first: () => ({json: input})},
    $: nodeName => ({first: () => ({json: previous[nodeName]})}),
  });
  return JSON.parse(JSON.stringify(result));
}

test('both exports are inactive, deterministic, connected, and omit credentials', () => {
  for (const [file, build] of [
    ['n8n-pr-to-qa-workflow.json', buildQaWorkflow],
    ['n8n-qa-to-done-workflow.json', buildDoneWorkflow],
  ]) {
    const exported = JSON.parse(readFileSync(directory + file, 'utf8'));
    assert.deepEqual(exported, build());
    assert.equal(exported.active, false);
    assert.equal(new Set(exported.nodes.map(node => node.id)).size, exported.nodes.length);
    for (const node of exported.nodes.slice(0, -1)) assert.ok(exported.connections[node.name]);
    assert.ok(exported.nodes.filter(node => node.type === 'n8n-nodes-base.httpRequest')
      .every(node => !node.credentials));
  }
  assert.equal(buildDoneWorkflow().connections['Issue Closed?'].main.length, 2);
});

test('QA selects only the oldest Building issue with a ready same-repo PR', () => {
  const issues = [issue(16, 'Building', true, '2026-12-03T10:00:00Z'),
    issue(15, 'Building'), issue(14, 'Building')];
  const prs = [pr(20, 16), {...pr(21, 15), draft: true},
    {...pr(22, 14), head: {ref: 'issue-14', repo: {full_name: 'other/repo'}}}];
  assert.equal(run('selectQa', response(prs), {'List Building': response(issues)})[0].json.number, 16);
  assert.deepEqual(run('selectQa', response([]), {'List Building': response(issues)}), []);
  assert.throws(() => run('selectQa', response(prs, 403),
    {'List Building': response(issues)}), /Could not list open pull requests/);
  assert.throws(() => run('selectQa', response(Array(100).fill(pr(20, 16))),
    {'List Building': response(issues)}), /pagination is required/);
});

test('QA rechecks issue and PR, preserves ordinary labels, and verifies state', () => {
  const selected = {'Select QA Candidate': {number: 16, prNumber: 20}};
  assert.equal(run('verifyBuilding', response(issue(16, 'Building')), selected)[0].json.prNumber, 20);
  assert.throws(() => run('verifyBuilding', response(issue(16, 'Approved')), selected), /no longer solely Building/);
  assert.equal(run('verifyOpenPr', response(pr(20, 16)), selected)[0].json.number, 16);
  assert.throws(() => run('verifyOpenPr', response({...pr(20, 16), body: ''}), selected), /not a ready/);
  assert.deepEqual(run('prepareQa', response(issue(16, 'Building')), selected)[0].json.labels,
    ['enhancement', 'Your QA']);
  assert.equal(run('verifyQa', response(issue(16, 'Your QA')), selected)[0].json.status, 'Your QA');
});

test('Done requires a closed issue or closed PR, and an open PR blocks closure', () => {
  const issues = [issue(16, 'Your QA'), issue(15, 'Your QA', false), issue(14, 'Your QA')];
  const prs = [pr(20, 16), pr(21, 14, 'closed')];
  const previous = {'List QA Issues': response(issues)};
  assert.equal(run('selectDone', response(prs), previous)[0].json.number, 14);
  assert.equal(run('selectDone', response([]),
    {'List QA Issues': response([issues[1]])})[0].json.number, 15);
  assert.equal(run('selectDone', response([pr(21, 14, 'closed')]),
    {'List QA Issues': response([issues[0], issues[2]])})[0].json.number, 14);
  assert.deepEqual(run('selectDone', response([pr(20, 16)]),
    {'List QA Issues': response([issues[0]])}), []);
  assert.deepEqual(run('selectDone', response([pr(21, 14, 'closed'), pr(22, 14)]),
    {'List QA Issues': response([issues[2]])}), []);
});

test('Done rechecks both sources and preserves ordinary labels', () => {
  const selected = {'Select Done Candidate': {number: 14, prNumber: 21, wasClosed: false}};
  assert.equal(run('verifyDoneCandidate', response(issue(14, 'Your QA')), selected)[0].json.number, 14);
  assert.throws(() => run('verifyDoneCandidate', response(issue(14, 'Building')), selected),
    /changed before Done/);
  assert.equal(run('verifyClosedPr', response(pr(21, 14, 'closed')), selected)[0].json.prNumber, 21);
  assert.throws(() => run('verifyClosedPr', response(pr(21, 14)), selected), /not a closed/);
  assert.deepEqual(run('prepareDone', response(issue(14, 'Your QA')), selected)[0].json.labels,
    ['enhancement', 'Done']);
  assert.equal(run('verifyDone', response(issue(14, 'Done')), selected)[0].json.status, 'Done');
});
