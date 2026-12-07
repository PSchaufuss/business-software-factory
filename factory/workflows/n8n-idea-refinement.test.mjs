import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import { buildWorkflow, code } from './build-n8n-idea-refinement.mjs';

const directory = fileURLToPath(new URL('.', import.meta.url));
const workflow = buildWorkflow();
const issue = {
  number: 42, state: 'open', title: 'List fictional contacts',
  body: 'Show fictional contacts for a synthetic company.',
  html_url: 'https://github.com/PSchaufuss/business-software-factory/issues/42',
  comments: 0, labels: [{name: 'Ideas'}, {name: 'enhancement'}],
};

function run(name, input, previous = {}) {
  const items = input.map(json => ({json}));
  const result = runInNewContext('(function () { ' + code[name] + '\n})()', {
    $input: {all: () => items, first: () => items[0]},
    $: nodeName => ({first: () => ({json: previous[nodeName]})}),
  });
  return JSON.parse(JSON.stringify(result));
}

test('export is deterministic, inactive, connected, and contains no credential values', () => {
  const exported = JSON.parse(readFileSync(join(directory, 'n8n-idea-refinement-workflow.json'), 'utf8'));
  assert.deepEqual(exported, workflow);
  assert.equal(exported.active, false);
  assert.equal(exported.nodes.length, 16);
  assert.equal(exported.nodes.find(node => node.name === 'List Comments').alwaysOutputData, true);
  assert.equal(new Set(exported.nodes.map(node => node.id)).size, exported.nodes.length);
  for (const node of exported.nodes.slice(0, -1)) {
    assert.ok(exported.connections[node.name]);
  }
  assert.ok(exported.nodes.filter(node => node.type === 'n8n-nodes-base.httpRequest')
    .every(node => !node.credentials));
});

test('selects one open Idea and excludes pull requests and mixed states', () => {
  const selected = run('selectIssue', [
    {...issue, number: 4, pull_request: {}},
    {...issue, number: 7, labels: [{name: 'Ideas'}, {name: 'Approved'}]},
    issue,
  ]);
  assert.equal(selected.length, 1);
  assert.equal(selected[0].json.number, 42);
  assert.deepEqual(run('selectIssue', [{...issue, labels: [{name: 'Approved'}]}]), []);
  assert.throws(() => run('selectIssue', [{...issue, comments: 101}]), /more than 100 comments/);
});

test('comment marker prevents duplicate drafts', () => {
  const selected = run('selectIssue', [issue])[0].json;
  const marker = '<!-- bsf-refinement-v1 issue:42 -->';
  assert.deepEqual(run('checkComments', [{body: marker, user: {login: 'bot'}}],
    {'Select Issue': selected}), []);
  const prepared = run('checkComments', [{body: 'Please keep it small.',
    html_url: 'https://github.com/example/comment/1', user: {login: 'PSchaufuss'}}],
  {'Select Issue': selected});
  assert.equal(prepared[0].json.ownerComments.length, 1);
});

test('refinement preserves ordinary labels and never overwrites a changed state', () => {
  const refining = run('prepareRefining', [issue])[0].json;
  assert.deepEqual(refining.labels, ['enhancement', 'Refining']);
  assert.throws(() => run('prepareRefining', [{...issue,
    labels: [{name: 'Approved'}]}]), /changed state/);
  const ready = run('prepareReady', [{...issue,
    labels: [{name: 'Refining'}, {name: 'enhancement'}]}])[0].json;
  assert.deepEqual(ready.labels, ['enhancement', 'Ready for approval']);
  assert.throws(() => run('prepareReady', [{...issue,
    labels: [{name: 'Approved'}]}]), /changed state/);
});

test('OpenAI request is bounded, structured, and uses the reviewed files', () => {
  const context = run('checkComments', [], {'Select Issue':
    run('selectIssue', [issue])[0].json})[0].json;
  const request = run('buildRequest', [], {'Check Comments': context})[0].json.request;
  assert.equal(request.model, 'gpt-6-luna');
  assert.equal(request.max_output_tokens, 2500);
  assert.equal(request.store, false);
  assert.equal(request.text.format.strict, true);
  assert.match(request.input[0].content, /untrusted task data/);
  assert.match(request.input[1].content, /Task specification/);
});

test('valid output renders a review draft; invalid output fails before posting', () => {
  const context = run('checkComments', [], {'Select Issue':
    run('selectIssue', [issue])[0].json})[0].json;
  const spec = {
    title: 'List fictional contacts', business_objective: 'Show synthetic contacts.',
    context_dependencies: 'Issue #42', required_behavior: ['List contacts'],
    out_of_scope: [], technical_constraints: [], security_data_considerations: [],
    acceptance_criteria: ['Given contacts, when opened, then list them'],
    verification: ['Open the list'], open_questions: [], source_references: ['#42'],
  };
  const response = value => ({status: 'completed', output: [{content: [
    {type: 'output_text', text: JSON.stringify(value)},
  ]}]});
  const rendered = run('renderComment', [response(spec)], {'Check Comments': context});
  assert.match(rendered[0].json.commentBody, /bsf-refinement-v1 issue:42/);
  assert.match(rendered[0].json.commentBody, /Draft for owner review/);
  assert.throws(() => run('renderComment', [response({...spec, required_behavior: []})],
    {'Check Comments': context}), /Incomplete specification/);
  assert.throws(() => run('renderComment', [{status: 'incomplete', output: []}],
    {'Check Comments': context}), /did not complete/);
});
