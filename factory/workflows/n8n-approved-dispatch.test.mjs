import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import { buildWorkflow, code } from './build-n8n-approved-dispatch.mjs';

const directory = fileURLToPath(new URL('.', import.meta.url));
const workflow = buildWorkflow();
const issue = (number, state = 'Approved', created_at = '2026-12-01T10:00:00Z') => ({
  number, state: 'open', created_at, comments: 0,
  labels: [{name: state}, {name: 'enhancement'}],
});
const response = (body, statusCode = 200) => ({body, statusCode});

function run(name, input, previous = {}) {
  const items = input.map(json => ({json}));
  const result = runInNewContext('(function () { ' + code[name] + '\n})()', {
    $input: {first: () => items[0], all: () => items},
    $: nodeName => ({first: () => ({json: previous[nodeName]})}),
  });
  return JSON.parse(JSON.stringify(result));
}

test('export is deterministic, inactive, connected, and has no credential values', () => {
  const exported = JSON.parse(readFileSync(directory + 'n8n-approved-dispatch-workflow.json', 'utf8'));
  assert.deepEqual(exported, workflow);
  assert.equal(exported.active, false);
  assert.equal(exported.nodes.length, 19);
  assert.equal(new Set(exported.nodes.map(node => node.id)).size, exported.nodes.length);
  for (const node of exported.nodes.slice(0, -1)) assert.ok(exported.connections[node.name]);
  assert.equal(exported.connections['Needs Handoff Comment?'].main.length, 2);
  for (const node of exported.nodes.filter(node => node.onError === 'continueErrorOutput')) {
    assert.equal(exported.connections[node.name].main[1][0].node, 'Prepare Failure Comment');
  }
  assert.ok(exported.nodes.filter(node => node.type === 'n8n-nodes-base.httpRequest')
    .every(node => !node.credentials));
});

test('chooses oldest Approved issue, excludes PRs, and blocks when Building exists', () => {
  const approved = [
    issue(14, 'Approved', '2026-12-02T10:00:00Z'),
    issue(12), issue(11), {...issue(9), pull_request: {}},
  ];
  const previous = {'List Approved': response(approved)};
  assert.equal(run('selectCandidate', [response([])], previous)[0].json.number, 11);
  assert.deepEqual(run('selectCandidate', [response([issue(4, 'Building')])], previous), []);
  assert.throws(() => run('selectCandidate', [response([], 503)], previous), /Could not list Building/);
  assert.throws(() => run('selectCandidate', [response([])],
    {'List Approved': response(Array.from({length: 100}, (_, index) => issue(index + 1))) }),
  /pagination is required/);
});

test('re-read rejects changed and mixed state before any write', () => {
  const selected = {'Select Candidate': {number: 11}};
  assert.deepEqual(run('verifyCandidate', [response(issue(11))], selected), [{json: {number: 11}}]);
  assert.throws(() => run('verifyCandidate', [response(issue(11, 'Building'))], selected),
    /changed or has an invalid state/);
  assert.throws(() => run('verifyCandidate', [response({...issue(11),
    labels: [{name: 'Approved'}, {name: 'Ideas'}]})], selected), /invalid state/);
  assert.throws(() => run('verifyCandidate', [response(null, 404)], selected), /Could not re-read/);
});

test('handoff marker suppresses duplicate comments; failed comment blocks transition', () => {
  const previous = {'Verify Candidate': {number: 11}};
  const handoff = run('prepareHandoff', [response([])], previous)[0].json;
  assert.equal(handoff.needsComment, true);
  assert.match(handoff.commentBody, /bsf-manual-handoff-v1 issue:11/);
  assert.match(handoff.commentBody, /issue-11/);
  assert.equal(run('prepareHandoff', [response([{body: handoff.commentBody}])], previous)[0]
    .json.needsComment, false);
  assert.throws(() => run('verifyPostedComment', [response({}, 403)],
    {'Prepare Handoff': handoff}), /Could not post handoff/);
  assert.deepEqual(run('verifyPostedComment', [response({id: 55}, 201)],
    {'Prepare Handoff': handoff}), [{json: {number: 11}}]);
});

test('Building transition preserves non-state labels and checks the response', () => {
  const previous = {'Prepare Handoff': {number: 11}};
  assert.deepEqual(run('prepareBuilding', [response(issue(11))], previous)[0].json,
    {number: 11, labels: ['enhancement', 'Building']});
  assert.throws(() => run('prepareBuilding', [response(issue(11, 'Building'))], previous),
    /changed state/);
  assert.throws(() => run('prepareBuilding', [response(null, 503)], previous), /Could not re-read/);
  assert.deepEqual(run('verifyBuilding', [response(issue(11, 'Building'))],
    {'Prepare Building': {number: 11}}), [{json: {number: 11, status: 'Building'}}]);
  assert.throws(() => run('verifyBuilding', [response(issue(11))],
    {'Prepare Building': {number: 11}}), /did not end in Building/);
});

test('a selected Issue gets a bounded failure comment before the execution fails', () => {
  const failure = run('prepareFailure', [{error: {message: 'sensitive API detail'}}],
    {'Select Candidate': {number: 11}})[0].json;
  assert.equal(failure.number, 11);
  assert.match(failure.commentBody, /Automatic dispatch failed/);
  assert.doesNotMatch(failure.commentBody, /sensitive API detail/);
  assert.throws(() => run('failExecution', [], {'Prepare Failure Comment': failure}),
    /Dispatch failed for issue #11/);
});
