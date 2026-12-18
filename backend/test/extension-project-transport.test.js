import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import vm from 'node:vm';

const background = fs.readFileSync(new URL('../../extension/background.js', import.meta.url), 'utf8');
const section = (start, end) => background.slice(background.indexOf(start), background.indexOf(end));

test('same-browser tabs receive a collaboration edit only after the server acknowledges its version', async () => {
    const sent = [];
    const received = [];
    const context = vm.createContext({
        ports: [], projectPorts: {}, portProjects: {}, lastPortId: 0,
        isTrustedScratchSender: () => true, currentCoBlocksToken: 'token', uname: 'Tester', upk: 1, console,
        socket: { connected: true, send: (message, ack) => sent.push({ message, ack }), timeout() { return this; } },
    });
    vm.runInContext(section('    function playChange(', '    //////// INIT SOCKET'), context);
    vm.runInContext(section('    function connectScratchEditor(', '    chrome.runtime.onConnectExternal'), context);
    const createPort = () => {
        const port = {
            onMessage: { addListener: listener => { port.receive = listener; } },
            onDisconnect: { addListener() {} },
            postMessage: message => received.push({ port, message }),
        };
        context.connectScratchEditor(port);
        return port;
    };
    const first = createPort();
    const second = createPort();
    await first.receive({ meta: 'myId', id: 11 });
    await second.receive({ meta: 'myId', id: '11' });
    await first.receive({ meta: 'joinSession' });
    await first.receive({ meta: 'vm.blockListen', event: { blockId: 'block' } });
    assert.deepEqual(sent.map(({ message }) => message.type), ['joinSession', 'projectChange']);
    assert.equal(received.length, 0);
    sent[1].ack(null, 0);
    assert.equal(received[0].port, second);
    assert.equal(received[0].message.version, 0);
    assert.equal(received[1].port, first);
    assert.equal(received[1].message.meta, 'yourVersion');
    assert.equal(received[1].message.version, 0);
    context.socket.connected = false;
    await first.receive({ meta: 'vm.blockListen', event: { blockId: 'offline-block' } });
    assert.equal(sent.length, 2);
    assert.equal(received[2].port, first);
    assert.equal(received[2].message.meta, 'syncUnavailable');

});

test('unlink replies with failure when server archive cannot be written', async () => {
    const context = vm.createContext({
        isTrustedScratchSender: () => true, refreshUsername: async () => 'Tester', currentCoBlocksToken: 'token',
        apiUrl: 'https://example.test/apiv2',
        authenticatedFetch: async () => ({ ok: false, status: 503, json: async () => ({ err: 'Archive unavailable' }) }), console,
    });
    vm.runInContext(section('    function handleScratchMessage(', '    chrome.runtime.onMessageExternal.addListener(handleScratchMessage)'), context);
    const response = await new Promise(resolve => context.handleScratchMessage({ meta: 'leaveScratchId', scratchId: '123' }, {}, resolve));
    assert.equal(response.ok, false);
    assert.equal(response.status, 503);
    assert.equal(response.error, 'Archive unavailable');
});

test('successful backup is acknowledged only when the transaction commits and unchanged saves retain past revisions', async () => {
    let transaction;
    let written;
    let opened;
    const previous = { key: 'tester:123', json: '{"targets":[]}', version: 1, savedAt: 10, history: [{ json: '{"original":true}', version: 0, savedAt: 0 }] };
    const context = vm.createContext({
        recoveryIdentity: () => 'tester',
        openRecoveryDb: async () => ({
            close() {},
            transaction() {
                opened = { result: previous };
                transaction = { objectStore: () => ({ get: () => opened, put: value => { written = value; } }) };
                return transaction;
            },
        }),
    });
    vm.runInContext(section('async function recoveryPut(', 'async function saveLocalProjectSnapshot('), context);
    const write = context.recoveryPut('projects', { ...previous, savedAt: 20 });
    await setImmediate();
    opened.onsuccess();
    let committed = false;
    write.then(() => { committed = true; });
    await Promise.resolve();
    assert.equal(committed, false);
    transaction.oncomplete();
    assert.equal(await write, true);
    assert.deepEqual(written.history, previous.history);
});

test('Scratch pages can read chat without receiving the CoBlocks account token', async () => {
    const messages = [{ sender: 'Tester', text: 'Hello' }];
    const context = vm.createContext({
        isTrustedScratchSender: () => true, refreshUsername: async () => 'Tester', currentCoBlocksToken: 'token',
        apiUrl: 'https://example.test/apiv2', uname: 'Tester', signedin: true,
        authenticatedFetch: async (url, options) => {
            assert.equal(url, 'https://example.test/apiv2/chat/123');
            assert.equal(options.headers.authorization, 'token');
            return { ok: true, json: async () => messages };
        }, console,
    });
    vm.runInContext(section('    function handleScratchMessage(', '    chrome.runtime.onMessageExternal.addListener(handleScratchMessage)'), context);
    function request(message) {
        return new Promise(resolve => context.handleScratchMessage(message, {}, resolve));
    }
    const account = await request({ meta: 'getUsernamePlus' });
    assert.equal(account.authorized, true);
    assert.equal(Object.values(account).includes('token'), false);
    const chat = await request({ meta: 'getChatHistory', lsId: '123' });
    assert.equal(chat.ok, true);
    assert.equal(chat.username, 'Tester');
    assert.deepEqual(chat.messages, messages);
});
