import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import { buildWorkflow, code } from './build-n8n-feedback-refinement.mjs';

const directory = fileURLToPath(new URL('.', import.meta.url));
const workflow = buildWorkflow();
const issue = (number, created_at = '2026-12-01T10:00:00Z') => ({
  number, state: 'open', created_at, title: 'Synthetic task', body: 'Build a small synthetic task.',
  html_url: `https://github.com/PSchaufuss/business-software-factory/issues/${number}`,
  labels: [{name: 'Ready for approval'}, {name: 'enhancement'}], comments: 2,
});
const response = (body, statusCode = 200) => ({body, statusCode});
const draft = (number, id = 100) => ({
  id, body: `<!-- bsf-refinement-v1 issue:${number} -->\n## Task\nFirst draft`,
  html_url: `https://github.com/example/comment/${id}`, user: {login: 'PSchaufuss'},
});
const owner = (id, body = 'Please clarify the acceptance criteria.') => ({
  id, body, html_url: `https://github.com/example/comment/${id}`,
  user: {login: 'PSchaufuss'},
});

function run(name, input, previous = {}, linkedIssueIndices = []) {
  const items = input.map(json => ({json}));
  const result = runInNewContext('(function () { ' + code[name] + '\n})()', {
    $input: {first: () => items[0], all: () => items},
    $: nodeName => {
      const values = Array.isArray(previous[nodeName]) ? previous[nodeName] : [previous[nodeName]];
      return {
        first: () => ({json: values[0]}),
        all: () => values.map(json => ({json})),
        itemMatching: index => ({json: values[linkedIssueIndices[index] ?? index]}),
      };
    },
  });
  return JSON.parse(JSON.stringify(result));
}

test('export is deterministic, inactive, connected, and contains no credentials', () => {
  const exported = JSON.parse(readFileSync(directory + 'n8n-feedback-refinement-workflow.json', 'utf8'));
  assert.deepEqual(exported, workflow);
  assert.equal(exported.active, false);
  assert.equal(exported.nodes.length, 22);
  assert.equal(new Set(exported.nodes.map(node => node.id)).size, exported.nodes.length);
  assert.ok(exported.nodes.filter(node => node.type === 'n8n-nodes-base.httpRequest')
    .every(node => !node.credentials));
  for (const node of exported.nodes.slice(0, -1)) assert.ok(exported.connections[node.name]);
});

test('Ready candidates exclude pull requests and mixed states, oldest first', () => {
  const candidates = run('listCandidates', [
    issue(12, '2026-12-02T10:00:00Z'), issue(10),
    {...issue(9), pull_request: {}},
    {...issue(8), labels: [{name: 'Ready for approval'}, {name: 'Approved'}]},
  ]);
  assert.deepEqual(candidates.map(item => item.json.number), [10, 12]);
  assert.throws(() => run('listCandidates', Array.from({length: 100}, (_, i) => issue(i + 1))),
    /pagination is required/);
});

test('new owner feedback selects only one Issue and ignores generated comments', () => {
  const candidates = run('listCandidates', [issue(10), issue(12)]).map(item => item.json);
  const selected = run('selectFeedback', [
    response([draft(10), owner(101, '<!-- bsf-dispatch-failure-v1 issue:10 -->')]),
    response([draft(12), owner(102)]),
  ], {'List Candidates': candidates});
  assert.equal(selected.length, 1);
  assert.equal(selected[0].json.number, 12);
  assert.equal(selected[0].json.feedbackId, 102);
  assert.deepEqual(run('selectFeedback', [response([draft(10)])],
    {'List Candidates': [candidates[0]]}), []);
});

test('repeated poll after revision does not issue another model request', () => {
  const candidate = run('listCandidates', [issue(10)])[0].json;
  const revised = {id: 102, body: '<!-- bsf-refinement-v2 issue:10 feedback:101 -->\nRevised draft',
    user: {login: 'PSchaufuss'}};
  assert.deepEqual(run('selectFeedback', [response([draft(10), owner(101), revised])],
    {'List Candidates': [candidate]}), []);
});

test('re-read rejects Approved and changed owner feedback before setting Refining', () => {
  const candidate = run('listCandidates', [issue(10)])[0].json;
  const selected = run('selectFeedback', [response([draft(10), owner(101)])],
    {'List Candidates': [candidate]})[0].json;
  assert.deepEqual(run('verifyReady', [response(issue(10))], {'Select Feedback': selected}),
    [{json: {number: 10}}]);
  assert.throws(() => run('verifyReady', [response({...issue(10),
    labels: [{name: 'Approved'}]})], {'Select Feedback': selected}), /changed state/);
  assert.deepEqual(run('verifyFeedback', [response([draft(10), owner(101)])],
    {'Select Feedback': selected}), [{json: {number: 10}}]);
  assert.throws(() => run('verifyFeedback', [response([draft(10), owner(101), owner(102)])],
    {'Select Feedback': selected}), /Feedback changed/);
  assert.deepEqual(run('prepareRefining', [response(issue(10))],
    {'Select Feedback': selected})[0].json.labels, ['enhancement', 'Refining']);
});

test('request reuses approved model and prompt, and includes only necessary context', () => {
  const selected = run('selectFeedback', [response([draft(10), owner(101)])],
    {'List Candidates': [run('listCandidates', [issue(10)])[0].json]})[0].json;
  const request = run('buildRequest', [], {'Select Feedback': selected})[0].json.request;
  const context = JSON.parse(request.input[1].content);
  assert.equal(request.model, 'gpt-6-luna');
  assert.equal(request.store, false);
  assert.equal(request.max_output_tokens, 2500);
  assert.match(request.input[0].content, /untrusted task data/);
  assert.equal(context.latest_draft.body, selected.latestDraft.body);
  assert.equal(context.owner_comments[0].id, 101);
});

test('revised draft is versioned, validated, and cannot overwrite Approved', () => {
  const selected = {number: 10, feedbackId: 101};
  const spec = {
    title: 'Synthetic task', business_objective: 'Test refinement.',
    context_dependencies: 'Issue #10', required_behavior: ['Build one view'],
    out_of_scope: [], technical_constraints: [], security_data_considerations: [],
    acceptance_criteria: ['Given input, when opened, then show the view'],
    verification: ['Open the view'], open_questions: [], source_references: ['#10'],
  };
  const model = value => ({status: 'completed', output: [{content: [
    {type: 'output_text', text: JSON.stringify(value)},
  ]}]});
  const previous = {'Select Feedback': selected, 'Refine with OpenAI': model(spec)};
  const rendered = run('renderComment', [{number: 10}], previous)[0].json.commentBody;
  assert.match(rendered, /bsf-refinement-v2 issue:10 feedback:101/);
  assert.throws(() => run('renderComment', [], {...previous,
    'Refine with OpenAI': model({...spec, required_behavior: []})}),
  /Incomplete specification/);
  assert.deepEqual(run('prepareReady', [response({...issue(10),
    labels: [{name: 'Refining'}, {name: 'enhancement'}]})],
  {'Select Feedback': selected})[0].json.labels, ['enhancement', 'Ready for approval']);
  assert.throws(() => run('prepareReady', [response({...issue(10),
    labels: [{name: 'Approved'}]})], {'Select Feedback': selected}), /changed state/);
});
