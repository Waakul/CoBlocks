import assert from 'node:assert/strict';
import test from 'node:test';

import SessionManager from '../utils/sessionManager.js';

test('session manager preserves the legacy storage field while using clear internal names', () => {
    const manager = SessionManager.fromJSON({ lastId: 12, livescratch: {} });

    assert.deepEqual(manager.projects, {});
    assert.deepEqual(manager.toJSON(), { lastId: 12, livescratch: {} });
});

test('project history trimming clears changes already included in the saved snapshot', () => {
    const manager = SessionManager.fromJSON({
        lastId: 1,
        livescratch: {
            1: {
                id: '1',
                scratchId: '10',
                owner: 'owner',
                sharedWith: [],
                linkedWith: [],
                backpack: [],
                chat: [],
                jsonVersion: 1,
                projectJson: { targets: [{ isStage: true }] },
                project: {
                    title: 'Test',
                    version: 1,
                    changes: [{ meta: 'version++' }, { meta: 'version++' }],
                },
            },
        },
    });

    manager.projects['1'].trimChanges();

    assert.deepEqual(manager.projects['1'].project.changes, []);
});

function historyFixture(jsonVersion, version, changes) {
    const manager = SessionManager.fromJSON({ lastId: 1, livescratch: { 1: {
        id: '1', projectJson: { targets: [{ isStage: true, blocks: {} }] }, jsonVersion,
        project: { version, changes },
    } } });
    return manager.projects['1'];
}

test('history replay excludes the last edit already included in the snapshot', () => {
    const project = historyFixture(2, 4, [{ id: 0 }, { id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }]);
    assert.deepEqual(project.project.getChangesSinceVersion(2), [{ id: 3 }, { id: 4 }]);
    assert.deepEqual(project.project.getChangesSinceVersion(4), []);
});

test('legacy initial snapshot labelled zero still replays its first edit', () => {
    const project = historyFixture(0, 0, [{ id: 0 }]);
    assert.equal(project.jsonVersion, -1);
    assert.deepEqual(project.project.getChangesSinceVersion(project.jsonVersion), [{ id: 0 }]);
});

test('legacy initial snapshot migration includes every retained edit exactly once', () => {
    const project = historyFixture(0, 2, [{ id: 0 }, { id: 1 }, { id: 2 }]);
    assert.equal(project.jsonVersion, -1);
    assert.deepEqual(project.project.getChangesSinceVersion(project.jsonVersion), [{ id: 0 }, { id: 1 }, { id: 2 }]);
    assert.deepEqual(project.project.getChangesSinceVersion(1), [{ id: 2 }]);
});
