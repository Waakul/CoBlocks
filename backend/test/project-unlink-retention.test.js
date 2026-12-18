import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { archiveProjectRecord } from '../utils/fileStorage.js';
import SessionManager from '../utils/sessionManager.js';

function fixture() {
    const record = {
        id: '13', owner: 'Alice', sharedWith: [], linkedWith: [{ scratchId: '10', owner: 'Alice' }],
        projectJson: { targets: [{ isStage: true, blocks: { savedCode: { id: 'savedCode' } } }] },
        project: { version: 3, changes: [{ meta: 'vm.blockListen', event: { blockId: 'newCode' } }] }, jsonVersion: 2,
    };
    const manager = SessionManager.fromJSON({ lastId: 13, livescratch: { 13: record } });
    manager.getProject = () => manager.projects['13'];
    manager.persistProject = () => true;
    return { manager, project: manager.projects['13'] };
}

test('project archives preserve full code and pending changes across successive writes', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'coblocks-project-archive-'));
    try {
        const { project } = fixture();
        const first = archiveProjectRecord(project, { directory });
        project.projectJson.targets[0].blocks.moreCode = { id: 'moreCode' };
        const second = archiveProjectRecord(project, { directory });
        assert.notEqual(first, second);
        const saved = JSON.parse(fs.readFileSync(first, 'utf8'));
        assert.equal(saved.project.owner, 'Alice');
        assert.ok(saved.project.projectJson.targets[0].blocks.savedCode);
        assert.equal(saved.project.projectJson.targets[0].blocks.moreCode, undefined);
        assert.equal(saved.project.project.changes[0].event.blockId, 'newCode');
        assert.equal(fs.readdirSync(directory).length, 2);
    } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('unlink archives before changing access and retains the inactive project', () => {
    const { manager, project } = fixture();
    const order = [];
    manager.archiveProject = value => { assert.equal(value.owner, 'Alice'); assert.equal(value.linkedWith.length, 1); order.push('archive'); };
    manager.persistProject = () => { order.push('persist-access'); return true; };
    manager.deleteScratchProjectEntry = () => order.push('detach-link');
    manager.offloadProject = () => { order.push('persist-inactive'); assert.equal(project.owner, ''); };
    manager.unshareProject('13', 'Alice');
    assert.deepEqual(order, ['archive', 'persist-access', 'detach-link', 'persist-inactive']);
    assert.ok(project.projectJson.targets[0].blocks.savedCode);
    assert.equal(manager.canUserAccessProject('Alice', '13'), false);
});

test('failed archive stops unlinking before any access or link changes', () => {
    const { manager, project } = fixture();
    manager.archiveProject = () => { throw new Error('Disk full'); };
    manager.deleteScratchProjectEntry = () => assert.fail('Link must remain intact');
    manager.offloadProject = () => assert.fail('Project must remain intact');
    assert.throws(() => manager.unshareProject('13', 'Alice'), /Disk full/);
    assert.equal(project.owner, 'Alice');
    assert.equal(project.linkedWith.length, 1);
    assert.ok(project.projectJson.targets[0].blocks.savedCode);
});

test('failed persistence retains the original owner and links', () => {
    const { manager, project } = fixture();
    manager.archiveProject = () => {};
    manager.persistProject = () => false;
    manager.deleteScratchProjectEntry = () => assert.fail('Link must not be detached');
    assert.throws(() => manager.unshareProject('13', 'Alice'), /Could not persist/);
    assert.equal(project.owner, 'Alice');
    assert.equal(project.linkedWith.length, 1);
    assert.ok(project.projectJson.targets[0].blocks.savedCode);
});
