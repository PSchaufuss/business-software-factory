import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const repository = 'PSchaufuss/business-software-factory';
const owner = repository.split('/')[0].toLowerCase();
const runnerUrl = 'http://host.docker.internal:8765/jobs/';
const factoryStates = ['Ideas', 'Refining', 'Ready for approval', 'Approved',
  'Building', 'Waiting for you', 'Stuck', 'Your QA', 'Done'];

export const selectIssue = `
const {statusCode, body} = $input.first().json;
if (statusCode !== 200 || !Array.isArray(body) || body.length >= 100)
  throw new Error('Could not read the complete Building list.');
const issues = body.filter(issue => !issue.pull_request);
if (issues.length === 0) return [];
if (issues.length !== 1) throw new Error('Expected only one Building Issue.');
const issue = issues[0];
const states = ${JSON.stringify(factoryStates)};
const issueStates = issue.labels?.map(label => label.name).filter(label => states.includes(label));
if (!Number.isSafeInteger(issue.number) || issue.number < 1 || issue.number > 9999999999 ||
    issue.state !== 'open' || issueStates?.join(',') !== 'Building')
  throw new Error('Expected an open Issue with Building as its only factory state.');
if (issue.user?.login?.toLowerCase() !== ${JSON.stringify(owner)})
  throw new Error('Building Issue was not created by the repository owner.');
return [{json: {number: issue.number}}];`;

export const verifyDispatch = `
const {number} = $('Select Building Issue').first().json;
const {statusCode, body} = $input.first().json;
const allowed = statusCode === 202 ? ['accepted', 'running'] :
  statusCode === 200 ? ['running', 'done', 'question', 'stuck'] : [];
if (body?.issue !== number || !allowed.includes(body.status))
  throw new Error('Runner did not acknowledge issue #' + number + ' (HTTP ' + statusCode + ').');
return [{json: {issue: number, status: body.status, statusCode}}];`;

export const prepareStart = `
const {number} = $('Select Building Issue').first().json;
const {statusCode, body} = $input.first().json;
if (statusCode === 404 && body?.error === 'not_found') return [{json: {path: String(number)}}];
if (statusCode !== 200 || body?.issue !== number)
  throw new Error('Could not read the runner state for issue #' + number + '.');
if (['running', 'done'].includes(body.status)) return [];
const action = {question: 'resume', stuck: 'retry'}[body.status];
if (!action || !Number.isSafeInteger(body.attempt) || body.attempt < 1)
  throw new Error('Runner returned an invalid previous attempt.');
return [{json: {path: number + '/' + action + '/' + body.attempt}}];`;

function node(id, name, type, typeVersion, parameters, position) {
  return {id: '33129d03-4866-483a-8407-00000000000' + id, name,
    type: 'n8n-nodes-base.' + type, typeVersion, parameters, position};
}

export function buildWorkflow() {
  const response = {response: {fullResponse: true, responseFormat: 'json'}};
  const nodes = [
    node(1, 'Every minute', 'scheduleTrigger', 1.2,
      {rule: {interval: [{field: 'minutes', minutesInterval: 1}]}}, [0, 0]),
    node(2, 'Manual test', 'manualTrigger', 1, {}, [0, 160]),
    node(3, 'List Building Issues', 'httpRequest', 4.2, {
      method: 'GET', url: `https://api.github.com/repos/${repository}/issues?state=open&labels=Building&per_page=100`,
      authentication: 'predefinedCredentialType', nodeCredentialType: 'githubApi',
      options: {timeout: 10000, response},
    }, [240, 80]),
    node(4, 'Select Building Issue', 'code', 2, {jsCode: selectIssue}, [480, 80]),
    node(7, 'Read Prior Runner Job', 'httpRequest', 4.2, {
      method: 'GET', url: `={{ '${runnerUrl}' + $json.number }}`,
      authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
      options: {timeout: 5000,
        redirect: {redirect: {followRedirects: false}},
        response: {response: {...response.response, neverError: true}}},
    }, [720, 80]),
    node(8, 'Prepare Start or Resume', 'code', 2, {jsCode: prepareStart}, [960, 80]),
    node(5, 'Start Runner Job', 'httpRequest', 4.2, {
      method: 'POST', url: `={{ '${runnerUrl}' + $json.path }}`,
      authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
      options: {timeout: 5000,
        redirect: {redirect: {followRedirects: false}},
        response: {response: {...response.response, neverError: true}}},
    }, [1200, 80]),
    node(6, 'Verify Runner Acknowledgment', 'code', 2, {jsCode: verifyDispatch}, [1440, 80]),
  ];
  const connections = {};
  const link = (from, to) => {
    connections[from.name] = {main: [[{node: to.name, type: 'main', index: 0}]]};
  };
  link(nodes[0], nodes[2]);
  link(nodes[1], nodes[2]);
  for (let index = 2; index < nodes.length - 1; index++) link(nodes[index], nodes[index + 1]);
  return {name: 'BSF - Start Building Job', active: false, nodes, connections,
    settings: {executionOrder: 'v1', timezone: 'Europe/Copenhagen'}};
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(new URL('./n8n-start-building-job-workflow.json', import.meta.url),
    JSON.stringify(buildWorkflow(), null, 2) + '\n');
}
