import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildWorkflow, prepareStart, selectIssue, verifyDispatch } from './build-n8n-start-building-job.mjs';

const issue = {number: 17, state: 'open', labels: [{name: 'Building'}, {name: 'enhancement'}],
  user: {login: 'PSchaufuss'}};
const select = body => new Function('$input', selectIssue)({
  first: () => ({json: {statusCode: 200, body}}),
});
const verify = (statusCode, body) => new Function('$input', '$', verifyDispatch)(
  {first: () => ({json: {statusCode, body}})},
  () => ({first: () => ({json: {number: 17}})}),
);

test('only one owner-created Building issue can reach the runner', () => {
  assert.deepEqual(select([]), []);
  assert.deepEqual(select([{...issue, pull_request: {}}]), []);
  assert.deepEqual(select([issue]), [{json: {number: 17}}]);
  assert.throws(() => select([issue, {...issue, number: 18}]), /only one/);
  assert.throws(() => select([{...issue, user: {login: 'someone-else'}}]), /owner/);
  assert.throws(() => select([{...issue, labels: [...issue.labels, {name: 'Approved'}]}]), /only factory state/);
});

test('acknowledgment is scoped to the requested issue and is not completion', () => {
  assert.deepEqual(verify(202, {issue: 17, status: 'accepted'}),
    [{json: {issue: 17, status: 'accepted', statusCode: 202}}]);
  assert.deepEqual(verify(200, {issue: 17, status: 'question'}),
    [{json: {issue: 17, status: 'question', statusCode: 200}}]);
  assert.throws(() => verify(202, {issue: 18, status: 'accepted'}), /did not acknowledge/);
  assert.throws(() => verify(409, {error: 'worker_busy'}), /HTTP 409/);
});

test('resume and retry requests use the exact previous attempt', () => {
  const prepare = (statusCode, body) => new Function('$input', '$', prepareStart)(
    {first: () => ({json: {statusCode, body}})},
    () => ({first: () => ({json: {number: 17}})}),
  );
  assert.deepEqual(prepare(404, {error: 'not_found'}), [{json: {path: '17'}}]);
  assert.deepEqual(prepare(200, {issue: 17, status: 'question', attempt: 2}),
    [{json: {path: '17/resume/2'}}]);
  assert.deepEqual(prepare(200, {issue: 17, status: 'stuck', attempt: 2}),
    [{json: {path: '17/retry/2'}}]);
  assert.deepEqual(prepare(200, {issue: 17, status: 'running'}), []);
  assert.throws(() => prepare(200, {issue: 18, status: 'question', attempt: 2}), /runner state/);
});

test('export is inactive and the POST is only downstream of candidate selection', () => {
  const exported = JSON.parse(readFileSync(new URL('./n8n-start-building-job-workflow.json', import.meta.url)));
  assert.deepEqual(exported, buildWorkflow());
  assert.equal(exported.active, false);
  const post = exported.nodes.filter(node => node.parameters.method === 'POST');
  assert.equal(post.length, 1);
  assert.match(post[0].parameters.url, /host\.docker\.internal:8765\/jobs\//);
  assert.equal(post[0].credentials, undefined);
  const incoming = Object.entries(exported.connections)
    .filter(([, output]) => output.main.flat().some(connection => connection.node === post[0].name));
  assert.deepEqual(incoming.map(([name]) => name), ['Prepare Start or Resume']);
});
