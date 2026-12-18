import test from 'node:test';
import assert from 'node:assert/strict';
import SessionManager from '../utils/sessionManager.js';

function fixture() {
    const code = { targets: [{ isStage: true, blocks: { first: { opcode: 'event_whenflagclicked' } } }] };
    const changes = Array.from({ length: 24 }, (_, index) => ({
        meta: 'vm.blockListen', event: { blockId: `code-${index}` },
    }));
    const manager = SessionManager.fromJSON({
        lastId: 13,
        livescratch: {
            13: {
                id: '13', owner: 'Alice', sharedWith: ['Bob'], linkedWith: [{ scratchId: '10', owner: 'Alice' }],
                projectJson: code, jsonVersion: -1,
                project: { version: 23, changes },
            },
        },
    });
    manager.getProject = id => manager.projects[String(id)];
    return { manager, project: manager.projects['13'], code, changes };
}

test('failed snapshot commit leaves the confirmed snapshot and unsaved edits available', () => {
    const { manager, project, code, changes } = fixture();
    manager.persistProject = () => false;
    manager.archiveProject = () => {};
    const candidate = { targets: [{ isStage: true, blocks: { second: {} } }] };

    assert.deepEqual(manager.saveProjectSnapshot(project, candidate, 10), { ok: false });
    assert.equal(project.projectJson, code);
    assert.equal(project.jsonVersion, -1);
    assert.deepEqual(project.project.getChangesSinceVersion(-1), changes);
});

test('idle offload preserves all changes after the saved snapshot, including more than 20', () => {
    const { manager, project, changes } = fixture();
    manager.persistProject = id => {
        assert.equal(id, '13');
        assert.deepEqual(project.project.getChangesSinceVersion(-1), changes);
        return true;
    };
    manager.offloadProjectIfStale('13');
    assert.equal(manager.projects['13'], undefined);
});

test('an obsolete index entry cannot reopen a detached Scratch project', () => {
    const { manager, project } = fixture();
    const indexEntry = { owner: 'Alice', lsId: '13' };
    assert.equal(manager.getScratchToLSProject('10', indexEntry), project);
    project.linkedWith = [];
    assert.equal(manager.getScratchToLSProject('10', indexEntry), null);
});

test('failed publication of a link restores the project record', () => {
    const { manager, project } = fixture();
    manager.getScratchProjectEntry = () => null;
    manager.makeScratchProjectEntry = () => false;
    const persisted = [];
    manager.persistProject = () => {
        persisted.push(project.linkedWith.map(link => link.scratchId));
        return true;
    };
    assert.equal(manager.linkProject('13', '11', 'Bob').ok, false);
    assert.deepEqual(persisted, [['10', '11'], ['10']]);
});

test('costume history retains earlier edits even when the same index is reused', () => {
    const { project } = fixture();
    const first = { meta: 'vm.updateBitmap', target: 'Sprite1', costumeIndex: 0, data: 'first' };
    const second = { meta: 'vm.updateBitmap', target: 'Sprite1', costumeIndex: 0, data: 'second' };
    project.project.recordChange(first);
    project.project.recordChange({ meta: 'sprite.proxy', data: { name: 'deletecostume' } });
    project.project.recordChange(second);
    assert.equal(project.project.getChangesSinceVersion(23)[0], first);
});

test('a smaller snapshot archives previous code and pending edits before committing', () => {
    const { manager, project, changes } = fixture();
    project.projectJson.targets[0].blocks.second = { opcode: 'motion_move' };
    const order = [];
    manager.archiveProject = (record, options) => {
        assert.equal(options.reason, 'snapshot-replaced-code');
        assert.ok(record.projectJson.targets[0].blocks.second);
        assert.deepEqual(record.project.changes, changes);
        assert.equal(record.jsonVersion, -1);
        order.push('archive');
    };
    manager.persistProject = () => { order.push('save'); return true; };

    const candidate = { targets: [{ isStage: true, blocks: { first: {} } }] };
    assert.deepEqual(manager.saveProjectSnapshot(project, candidate, 10), { ok: true });
    assert.deepEqual(order, ['archive', 'save']);
    assert.equal(project.jsonVersion, 10);
    assert.equal(project.project.changes.length, 13);
});

test('recovery prefers the newer committed generation over a stale mirror', async() => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const { readRedundantJson, writeRedundantJson } = await import('../utils/redundantStorage.js');
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'coblocks-recovery-order-'));
    try {
        assert.equal(writeRedundantJson('projects', '13', '{"version":1}', { root }), true);
        assert.equal(writeRedundantJson('projects', '13', '{"version":2}', { root }), true);
        fs.writeFileSync(path.join(root, 'mirrors', 'projects', '13'), '{"version":1}');
        assert.deepEqual(JSON.parse(readRedundantJson('projects', '13', { root })), { version: 2 });
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});
