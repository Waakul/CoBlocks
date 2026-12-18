import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { isScratchProjectJson } from '../utils/projectSnapshot.js';
import SessionManager from '../utils/sessionManager.js';
const editor = readFileSync(new URL('../../extension/scripts/editor.js', import.meta.url), 'utf8');
const background = readFileSync(new URL('../../extension/background.js', import.meta.url), 'utf8');
const section = (source, start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
const handler = section(background, '    function handleScratchMessage(', '    chrome.runtime.onMessageExternal');
async function request(meta, fetcher) {
    const ctx = vm.createContext({ console, isTrustedScratchSender: () => true, authenticatedFetch: fetcher, apiUrl: 'https://example.test', uname: 'alice', currentCoBlocksToken: 'test', isValidProjectJson: isScratchProjectJson, getLocalProjectLink: () => { throw Error('Must not load cached link'); }, getLocalProjectSnapshot: () => { throw Error('Must not auto-load local backup'); }, recoveryPut: async() => {}, recoveryKey: x => x, recoveryIdentity: () => 'alice' });
    vm.runInContext(handler, ctx);
    return new Promise(resolve => ctx.handleScratchMessage({ meta, scratchId: '10', lsId: '1' }, {}, resolve));
}
for (const status of [401, 403, 404, 500]) {
    test(`HTTP ${status} cannot resurrect a cached project link or replace open code`, async() => {
        const fetcher = async() => ({ ok: false, status, json: async() => ({ noaccess: true }) });
        assert.equal(await request('getLsId', fetcher), '');
        assert.ok((await request('getJson', fetcher)).err);
    });
}
test('unlinked and offline projects never auto-load a cached collaboration', async() => {
    assert.equal(await request('getLsId', async() => ({ ok: true, text: async() => 'null' })), '');
    assert.equal(await request('getLsId', async() => { throw Error('offline'); }), '');
    assert.ok((await request('getJson', async() => { throw Error('offline'); })).err);
});
test('empty snapshots and snapshots with no stage are rejected', () => {
    for (const targets of [[], [{ isStage: false, blocks: {} }], [{ isStage: true }, { isStage: true }]])assert.equal(isScratchProjectJson({ targets }), false);
});
const guard = section(editor, '    function isBadToRun(event, target)', '    // Interface with ScratchBlocks');
test('same-sprite edits cannot reference deleted blocks or create parent cycles', () => {
    const ctx = vm.createContext({});vm.runInContext(guard, ctx);
    const blocks = { a: { id: 'a', parent: null }, b: { id: 'b', parent: 'a' } };
    const target = { blocks: { getBlock: id => blocks[id] } };
    assert.equal(ctx.isBadToRun({ type: 'change', blockId: 'deleted' }, target), true);
    assert.equal(ctx.isBadToRun({ type: 'move', blockId: 'a', newParentId: 'b' }, target), true);
    assert.equal(ctx.isBadToRun({ type: 'move', blockId: 'a', newParentId: 'deleted' }, target), true);
    assert.equal(ctx.isBadToRun({ type: 'change', blockId: 'a' }, target), false);
});
test('deleted remote target leaves the selected sprite untouched', () => {
    const selected = { id: 'selected' };let paused = 0;
    const ctx = vm.createContext({ vm: { editingTarget: selected }, nameToTarget: () => null, pauseWorkspaceUpdating: () => paused++ });
    vm.runInContext(section(editor, '    function onBlockRecieve(d)', '    const oldTargUp'), ctx);
    ctx.onBlockRecieve({ target: 'deleted', event: {}, json: {} });
    assert.equal(ctx.vm.editingTarget, selected);assert.equal(paused, 0);
});
test('missing shadow parent restores VM target and workspace updating', () => {
    const selected = { id: 'selected' }, remote = { id: 'remote', blocks: { getBlock: () => undefined } };let resumed = 0;
    const ctx = vm.createContext({ vm: { editingTarget: selected, runtime: { getTargetById: () => selected } }, nameToTarget: () => remote, pauseWorkspaceUpdating: () => {}, continueWorkspaceUpdating: () => resumed++, isWorkspaceAccessable: () => false, console });
    vm.runInContext(section(editor, '    function onBlockRecieve(d)', '    const oldTargUp'), ctx);
    ctx.onBlockRecieve({ type: 'change', target: 'remote', event: {}, json: {}, extrargs: { fieldTag: 'VALUE', parentId: 'gone' } });
    assert.equal(ctx.vm.editingTarget, selected);assert.equal(ctx.vm.runtime._editingTarget, selected);assert.equal(resumed, 1);
});
test('remote edits execute serially even when the first operation is asynchronous', async() => {
    const order = [];let release;const gate = new Promise(r => release = r);
    const ctx = vm.createContext({ console });
    vm.runInContext(section(editor, 'let collaborationListener;', 'const registerChromePortListeners'), ctx);
    ctx.first = async() => { order.push('start');await gate;order.push('finish'); };ctx.second = () => order.push('second');
    vm.runInContext('collaborationListener = msg => msg === 1 ? first() : second()', ctx);
    const one = ctx.enqueueCollaborationMessage(1);const two = ctx.enqueueCollaborationMessage(2);
    await Promise.resolve();assert.deepEqual(order, ['start']);release();await Promise.all([one, two]);assert.deepEqual(order, ['start', 'finish', 'second']);
});
test('snapshot cannot claim a future version and discard retained changes', () => {
    const manager = SessionManager.fromJSON({ lastId: 1, livescratch: { 1: { id: '1', owner: 'alice', projectJson: { targets: [{ isStage: true, blocks: {} }] }, jsonVersion: 0, project: { version: 2, changes: [{ meta: 'version++' }, { meta: 'version++' }] } } } });
    const p = manager.projects['1'];const original = p.projectJson;
    assert.equal(p.scratchSavedJSON({ targets: [{ isStage: true, blocks: {} }] }, 100), false);
    assert.equal(p.projectJson, original);assert.equal(p.project.changes.length, 2);
    assert.equal(p.scratchSavedJSON({ targets: [{ isStage: true, blocks: {} }] }, 2), true);
});

test('server retains a nonempty snapshot when a client submits an empty one', () => {
    const saved = { targets: [{ isStage: true, blocks: { code: { id: 'code' } } }] };
    const manager = SessionManager.fromJSON({ lastId: 1, livescratch: { 1: { id: '1', projectJson: saved, jsonVersion: 0, project: { version: 2, changes: [{ meta: 'version++' }] } } } });
    const project = manager.projects['1'];
    assert.equal(project.scratchSavedJSON({ targets: [{ isStage: true, blocks: {} }] }, 2), false);
    assert.equal(project.projectJson, saved);
    assert.equal(project.project.changes.length, 1);
});

for (const [label, inpoint] of [
    ['empty server copy', { json: { targets: [{ isStage: true, blocks: {} }] } }],
    ['automatic local recovery', { json: { targets: [{ isStage: true, blocks: { a: {} } }] }, recoveredLocally: true }],
    ['failed server lookup', { err: 'unavailable' }],
]) {
    test(`${label} never calls loadProject on a populated editor`, async() => {
        let loads = 0;
        const context = vm.createContext({
            startBLLoadingAnimation() {}, finishBLLoadingAnimation() {}, getJson: async() => inpoint,
            scratchId: '10', vm: { toJSON: () => JSON.stringify({ targets: [{ isStage: true, blocks: { a: {} } }] }), loadProject: () => loads++, refreshWorkspace() {} },
            port: { disconnect() {} }, removeCoBlocksButtons() {}, alert() {},
        });
        vm.runInContext(section(editor, 'function inspectProjectSnapshot(', 'function unlinkCoBlocks()'), context);
        await context.joinExistingCoBlocks('1');
        assert.equal(loads, 0);
        assert.equal(context.coblocksDisabled, true);
    });
}

test('empty block replacement and failed block installation preserve the original code', () => {
    const original = { a: { id: 'a', opcode: 'motion_movesteps' } };
    const blocks = { _blocks: { ...original }, deleteBlock(id) { delete this._blocks[id]; }, createBlock(block) { if (block.id === 'bad') throw Error('bad block'); this._blocks[block.id] = block; } };
    const target = { blocks };
    const context = vm.createContext({ nameToTarget: () => target, targetToName: () => 'Sprite', vm: { editingTarget: target, emitWorkspaceUpdate() {} } });
    vm.runInContext(section(editor, '    function replaceBlockly(msg)', '    proxyActions = {};'), context);
    context.replaceBlockly({ target: 'Sprite', blocks: {} });
    assert.deepEqual(blocks._blocks, original);
    assert.throws(() => context.replaceBlockly({ target: 'Sprite', blocks: { bad: { id: 'bad', opcode: 'test' } } }));
    assert.deepEqual(JSON.parse(JSON.stringify(blocks._blocks)), original);
});

test('replacement is cancelled if the original project backup cannot be committed', async() => {
    let loads = 0;
    const project = { targets: [{ isStage: true, blocks: { a: {} } }] };
    const context = vm.createContext({
        startBLLoadingAnimation() {}, finishBLLoadingAnimation() {}, getJson: async() => ({ json: project, version: 1 }),
        scratchId: '10', lsVersion: 0,
        vm: { toJSON: () => JSON.stringify(project), loadProject: () => loads++, refreshWorkspace() {} },
        requestFromBackground: async() => ({ ok: false }),
        window: { coBlocksRuntime: { sendMessage: (_id, _message, done) => done({ ok: false }) } }, exId: 'test',
        port: { disconnect() {} }, removeCoBlocksButtons() {}, alert() {}, console,
    });
    vm.runInContext(section(editor, 'function inspectProjectSnapshot(', 'function unlinkCoBlocks()'), context);
    await context.joinExistingCoBlocks('1');
    assert.equal(loads, 0);
    assert.equal(context.coblocksDisabled, true);
});

test('replay restores event handling when a structural operation fails', async() => {
    const ctx = vm.createContext({
        pauseEventHandling: false, coblocksDisabled: false,
        collaborationListener: async() => { throw Error('failed edit'); },
        vm: { emitWorkspaceUpdate() {}, emitTargetsUpdate() {} },
    });
    vm.runInContext(section(editor, '    playChanges = async (changes)', '    let resyncInFlight'), ctx);
    await assert.rejects(ctx.playChanges([{}]), /failed edit/);
    assert.equal(ctx.pauseEventHandling, false);
});

test('incomplete history pauses sync instead of automatically reloading unsaved work', async() => {
    let reloads = 0;
    const ctx = vm.createContext({ location: { reload: () => reloads++ } });
    vm.runInContext(section(editor, '    playChanges = async (changes)', '    let resyncInFlight'), ctx);
    await assert.rejects(ctx.playChanges({ forceReload: true, length: 0 }), /Automatic reload cancelled/);
    assert.equal(reloads, 0);
    await assert.rejects(ctx.playChanges({ noauth: true }), /Invalid collaboration history/);
});

test('proxy callback failures are awaited and restore the selected sprite', async() => {
    const selected = { id: 'selected' }, remote = { id: 'remote' };
    const machine = { editingTarget: selected, runtime: { getTargetById: () => selected } };
    const ctx = vm.createContext({ vm: machine, proxyActions: {} });
    vm.runInContext(section(editor, '    function restoreProxyTarget(', '    function asyncEditingProxy('), ctx);
    const operation = ctx.anyproxy(machine, () => Promise.resolve('done'), 'test', null, null,
        () => { machine.editingTarget = remote; }, () => { throw Error('callback failed'); });
    await assert.rejects(operation('linguini', { args: [] }), /callback failed/);
    assert.equal(machine.editingTarget, selected);
    assert.equal(machine.runtime._editingTarget, selected);
});

test('a different project with the same block count cannot replace existing code', async() => {
    let loads = 0;
    const context = vm.createContext({
        startBLLoadingAnimation() {}, finishBLLoadingAnimation() {},
        getJson: async() => ({ json: { targets: [{ isStage: true, blocks: { unrelated: {} } }] } }),
        scratchId: '10', vm: { toJSON: () => JSON.stringify({ targets: [{ isStage: true, blocks: { original: {} } }] }), loadProject: () => loads++, refreshWorkspace() {} },
        port: { disconnect() {} }, removeCoBlocksButtons() {}, alert() {},
    });
    vm.runInContext(section(editor, 'function inspectProjectSnapshot(', 'function unlinkCoBlocks()'), context);
    await context.joinExistingCoBlocks('1');
    assert.equal(loads, 0);
});
