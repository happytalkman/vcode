/**
 * 에이전트 실행 체크포인트 읽기 (Electron 없이 동작).
 *
 * 확장(shadowGit.js)은 Act 모드 실행을 시작할 때 `.hyperagent/checkpoints/<id>/` 를 만들고,
 * 그 실행에서 파일을 고치기 직전에 원래 내용을 `files/<상대 경로>` 에 남긴다 (manifest.json 의 files 에 기록).
 * 여기서는 그 가장 최근 체크포인트를 "이번 에이전트 실행 전" 내용으로 읽기만 한다. 형식을 바꾸지 않는다.
 */
const fs = require('fs');
const path = require('path');

const MAX_TEXT = 2 * 1024 * 1024;

/** 가장 최근 체크포인트 { id, timestamp, description, dir, files } 또는 null. */
function latestCheckpoint(workspaceRoot) {
    const root = path.join(workspaceRoot, '.hyperagent', 'checkpoints');
    let index;
    try { index = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8')); } catch (e) { return null; }
    if (!Array.isArray(index) || !index.length) return null;
    const sorted = index.filter(c => c && c.id).sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')));
    for (const entry of sorted.slice(0, 3)) {
        // index 의 backupDir 은 절대 경로라 폴더를 옮기면 틀린다 → id 로 다시 찾는다
        const dir = path.join(root, path.basename(String(entry.id)));
        try {
            const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
            return { id: entry.id, timestamp: entry.timestamp || manifest.timestamp || '', description: entry.description || manifest.description || '', dir, files: manifest.files && typeof manifest.files === 'object' ? manifest.files : {} };
        } catch (e) { /* 다음 후보 */ }
    }
    return null;
}

const normalize = (rel) => String(rel).replace(/\\/g, '/').replace(/^\.\//, '');

function findEntry(checkpoint, rel) {
    const want = normalize(rel);
    if (checkpoint.files[want]) return [want, checkpoint.files[want]];
    const low = want.toLowerCase();
    for (const key of Object.keys(checkpoint.files)) if (normalize(key).toLowerCase() === low) return [key, checkpoint.files[key]];
    return null;
}

/** 체크포인트 안의 백업 파일 경로 (체크포인트 폴더를 벗어나면 null). */
function backupPath(checkpoint, key) {
    const base = path.join(checkpoint.dir, 'files');
    const abs = path.resolve(base, key);
    const rel = path.relative(base, abs);
    return rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? abs : null;
}

/**
 * 파일의 "이번 실행 전" 내용.
 *   { text, checkpoint }   실행 전에 있던 파일
 *   { isNew: true, checkpoint }   이번 실행에서 새로 생긴 파일
 *   null   체크포인트가 없거나 이 파일을 다루지 않았다
 */
function runBase(workspaceRoot, file) {
    const checkpoint = latestCheckpoint(workspaceRoot);
    if (!checkpoint) return null;
    const found = findEntry(checkpoint, path.relative(workspaceRoot, file));
    if (!found) return null;
    const info = { id: checkpoint.id, timestamp: checkpoint.timestamp, description: checkpoint.description };
    if (!found[1] || found[1].existed === false) return { isNew: true, checkpoint: info };
    const backup = backupPath(checkpoint, found[0]);
    try {
        if (!backup || fs.statSync(backup).size > MAX_TEXT) return null;
        const buf = fs.readFileSync(backup);
        if (buf.subarray(0, 8000).includes(0)) return null;
        return { text: buf.toString('utf8'), checkpoint: info };
    } catch (e) { return null; }
}

/** 가장 최근 실행이 바꾼 파일: [{ path, rel, status: 'M'|'U'|'D' }] (내용이 실행 전과 같으면 빼놓는다). */
function runChanges(workspaceRoot) {
    const checkpoint = latestCheckpoint(workspaceRoot);
    if (!checkpoint) return { checkpoint: null, changes: [] };
    const changes = [];
    for (const key of Object.keys(checkpoint.files).slice(0, 500)) {
        const rel = normalize(key);
        const abs = path.resolve(workspaceRoot, rel);
        const inside = path.relative(workspaceRoot, abs);
        if (!inside || inside.startsWith('..') || path.isAbsolute(inside)) continue;
        const entry = checkpoint.files[key];
        const exists = fs.existsSync(abs);
        if (!entry || entry.existed === false) { if (exists) changes.push({ path: abs, rel, status: 'U' }); continue; }
        if (!exists) { changes.push({ path: abs, rel, status: 'D' }); continue; }
        const backup = backupPath(checkpoint, key);
        try {
            if (!backup) continue;
            const a = fs.readFileSync(backup), b = fs.readFileSync(abs);
            if (!a.equals(b)) changes.push({ path: abs, rel, status: 'M' });
        } catch (e) { /* 읽을 수 없으면 건너뛴다 */ }
    }
    return { checkpoint: { id: checkpoint.id, timestamp: checkpoint.timestamp, description: checkpoint.description }, changes };
}

/** 파일을 "이번 실행 전" 내용으로 되돌린다. 새로 생긴 파일이면 { isNew: true } 를 돌려주고 지우지는 않는다. */
function runRevert(workspaceRoot, file) {
    const checkpoint = latestCheckpoint(workspaceRoot);
    if (!checkpoint) return { error: '체크포인트가 없습니다.' };
    const found = findEntry(checkpoint, path.relative(workspaceRoot, file));
    if (!found) return { error: '이 파일은 가장 최근 실행의 체크포인트에 없습니다.' };
    if (!found[1] || found[1].existed === false) return { isNew: true };
    const backup = backupPath(checkpoint, found[0]);
    if (!backup || !fs.existsSync(backup)) return { error: '체크포인트의 백업 파일이 없습니다.' };
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.copyFileSync(backup, file);
    return { ok: true };
}

module.exports = { latestCheckpoint, runBase, runChanges, runRevert };
