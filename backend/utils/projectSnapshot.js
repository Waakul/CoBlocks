export function normalizeScratchProjectJson(value) {
    let parsed = value;
    if (typeof value === 'string') {
        try { parsed = JSON.parse(value); } catch { return null; }
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || !Array.isArray(parsed.targets)) return null;
    if (parsed.targets.filter(target => target?.isStage === true).length !== 1) return null;
    if (!parsed.targets.every(target => target && typeof target === 'object' && typeof target.isStage === 'boolean')) return null;
    return parsed;
}

export function isScratchProjectJson(value) {
    return !!normalizeScratchProjectJson(value);
}

export function countProjectBlocks(value) {
    const project = normalizeScratchProjectJson(value);
    if (!project) return null;
    return project.targets.reduce((count, target) => count + Object.keys(target.blocks || {}).length, 0);
}

// Replacements may legitimately delete or rename code. Before accepting them,
// retain the preceding record whenever any actual block ID would disappear.
export function snapshotDropsCode(previous, next) {
    const original = normalizeScratchProjectJson(previous);
    const replacement = normalizeScratchProjectJson(next);
    if (!original || !replacement) return false;
    const replacementIds = new Set(replacement.targets.flatMap(target => Object.keys(target.blocks || {})));
    return original.targets.some(target => Object.entries(target.blocks || {})
        .some(([id, block]) => !block?.shadow && !replacementIds.has(id)));
}
