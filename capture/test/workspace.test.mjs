import assert from 'node:assert/strict';
import test from 'node:test';
import { answerWorkspaceRequest, baseWorkspaces, isWorkspaceRequest, OPERATIONS_TABS, snappedWindows } from '../src/workspace.mjs';
import { stepsBefore } from '../src/capture.mjs';

const request = (method, url, body) => ({ method: () => method, url: () => url, postData: () => (body ? JSON.stringify(body) : null) });

test('only the workspace endpoints are answered', () => {
    assert.ok(isWorkspaceRequest('http://proxy/int/v1/workspaces'));
    assert.ok(isWorkspaceRequest('http://proxy/int/v1/workspaces/showcase-operations/tabs'));
    assert.ok(isWorkspaceRequest('http://proxy/int/v1/workspaces?limit=5'));
    assert.ok(!isWorkspaceRequest('http://proxy/int/v1/workspaces-settings'));
    assert.ok(!isWorkspaceRequest('http://proxy/int/v1/orders'));
    assert.ok(!isWorkspaceRequest('not a url'));
});

test('the list is the fixture, with one active default workspace', () => {
    const answer = answerWorkspaceRequest(request('GET', 'http://proxy/int/v1/workspaces'), baseWorkspaces());
    const { workspaces } = JSON.parse(answer.body);
    assert.equal(answer.status, 200);
    assert.equal(workspaces.filter((ws) => ws.is_active).length, 1);
    assert.equal(workspaces.filter((ws) => ws.is_default).length, 1);
    assert.deepEqual(workspaces[0].tabs.map((tab) => tab.url), OPERATIONS_TABS.map((tab) => tab.url));
});

test('writes are acknowledged and change nothing', () => {
    const workspaces = baseWorkspaces();
    const put = answerWorkspaceRequest(request('PUT', 'http://proxy/int/v1/workspaces/showcase-operations/tabs', { tabs: [] }), workspaces);
    assert.equal(put.status, 200);
    assert.equal(workspaces[0].tabs.length, OPERATIONS_TABS.length);
    const post = answerWorkspaceRequest(request('POST', 'http://proxy/int/v1/workspaces', { name: 'Night shift' }), workspaces);
    assert.equal(post.status, 201);
    assert.equal(JSON.parse(post.body).workspace.name, 'Night shift');
    assert.equal(workspaces.length, 3);
});

test('each entry gets its own copy', () => {
    const a = baseWorkspaces();
    a[0].tabs.length = 0;
    assert.equal(baseWorkspaces()[0].tabs.length, OPERATIONS_TABS.length);
});

test('a record opens over its list in the window UI, and by its own URL before it', () => {
    const entry = { id: 'order', over: ['/lists', ({ publicId }) => `/lists/${publicId}/orders`] };
    const ids = { order: 'abc' };
    assert.deepEqual(stepsBefore(entry, ids, 'canvas'), ['/lists', '/lists/abc/orders']);
    assert.deepEqual(stepsBefore({ ...entry, over: '/lists' }, ids, 'canvas'), ['/lists']);
    assert.deepEqual(stepsBefore(entry, ids, 'classic'), []);
    assert.deepEqual(stepsBefore({ id: 'list' }, ids, 'canvas'), []);
});

test('only windows on screen that do not fill the area count as snapped', async () => {
    const zones = (list) => {
        // The function runs in the page; here `document` stands in for it.
        globalThis.document = { querySelectorAll: () => list.map((zone) => ({ dataset: { zone } })) };
        return snappedWindows({ evaluate: async (fn) => fn() }).finally(() => delete globalThis.document);
    };
    assert.deepEqual(await zones(['max']), []);
    assert.deepEqual(await zones(['left-half']), ['left-half']);
    assert.deepEqual(await zones([]), []);
});
