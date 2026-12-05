const cp = require('child_process');
const path = require('path');
const fs = require('fs');

const IGNORED_DIRS = new Set([
    '.git',
    '.hyperagent',
    'node_modules',
    'vscodium',
    'out',
    'dist',
    'build'
]);

class ShadowGitService {
    constructor() {
        this.checkpoints = [];
        this.trackedFilesPerWorkspace = new Map();
        this.pending = new Set(); // 진행 중인 체크포인트 (기다리지 않고 호출되는 경우가 많다)
    }

    /**
     * 진행 중인 체크포인트가 모두 끝날 때까지 기다린다.
     * 체크포인트는 작업 폴더에서 git 을 실행하므로, 끝나기 전에는 그 폴더를 지우거나 옮길 수 없다 (Windows).
     */
    async whenIdle() {
        while (this.pending.size > 0) {
            await Promise.allSettled(Array.from(this.pending));
        }
    }

    createCheckpoint(workspaceRoot, description = 'Agent edit snapshot') {
        const run = this._createCheckpoint(workspaceRoot, description);
        this.pending.add(run);
        const forget = () => { this.pending.delete(run); };
        run.then(forget, forget);
        return run;
    }

    execGit(workspaceRoot, args, timeout = 3000) {
        return new Promise((resolve) => {
            // --no-optional-locks: 읽기 전용 명령(status 등)이 index.lock 을 잡지 않게 한다.
            // 큰 저장소에서 status 가 시간 제한에 걸려 강제 종료되면 잠금 파일이 남아 사용자의 git 작업이 막힌다.
            cp.execFile('git', ['--no-optional-locks', ...args], { cwd: workspaceRoot, encoding: 'utf8', timeout, windowsHide: true }, (err, stdout, stderr) => {
                if (err) {
                    return resolve({ success: false, error: stderr || err.message, stdout: stdout || '' });
                }
                resolve({ success: true, stdout: (stdout || '').trim(), stderr: (stderr || '').trim() });
            });
        });
    }

    getCheckpointsRoot(workspaceRoot) {
        return path.join(workspaceRoot, '.hyperagent', 'checkpoints');
    }

    getIndexFile(workspaceRoot) {
        return path.join(this.getCheckpointsRoot(workspaceRoot), 'index.json');
    }

    _loadPersistedCheckpoints(workspaceRoot) {
        if (!workspaceRoot) return this.checkpoints;
        const idxPath = this.getIndexFile(workspaceRoot);
        if (fs.existsSync(idxPath)) {
            try {
                const loaded = JSON.parse(fs.readFileSync(idxPath, 'utf8'));
                if (Array.isArray(loaded)) {
                    const existingIds = new Set(this.checkpoints.map(c => c.id));
                    for (const item of loaded) {
                        if (!existingIds.has(item.id)) {
                            this.checkpoints.push(item);
                        }
                    }
                }
            } catch (e) {}
        }
        return this.checkpoints;
    }

    _savePersistedCheckpoints(workspaceRoot) {
        if (!workspaceRoot) return;
        try {
            const root = this.getCheckpointsRoot(workspaceRoot);
            fs.mkdirSync(root, { recursive: true });
            const recent = this.checkpoints.slice(-50);
            fs.writeFileSync(this.getIndexFile(workspaceRoot), JSON.stringify(recent, null, 2), 'utf8');
        } catch (e) {}
    }

    /**
     * Called by AgentCore right before writing or editing a file so we always
     * have the exact pre-edit state in the latest checkpoint.
     */
    recordFileBeforeEdit(workspaceRoot, relFilePath) {
        if (!workspaceRoot || !relFilePath) return;
        const normalizedRel = relFilePath.replace(/\\/g, '/');
        const absFile = path.resolve(workspaceRoot, normalizedRel);
        const existed = fs.existsSync(absFile);
        const content = existed ? fs.readFileSync(absFile, 'utf8') : null;

        if (!this.trackedFilesPerWorkspace.has(workspaceRoot)) {
            this.trackedFilesPerWorkspace.set(workspaceRoot, new Map());
        }
        const map = this.trackedFilesPerWorkspace.get(workspaceRoot);
        if (!map.has(normalizedRel)) {
            map.set(normalizedRel, { existed, content });
        }

        // Also attach to the most recent checkpoint if one exists
        const latest = this.checkpoints[this.checkpoints.length - 1];
        if (latest && latest.backupDir) {
            try {
                const manifestPath = path.join(latest.backupDir, 'manifest.json');
                let manifest = { files: {} };
                if (fs.existsSync(manifestPath)) {
                    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
                }
                if (!manifest.files[normalizedRel]) {
                    manifest.files[normalizedRel] = { existed };
                    if (existed && content !== null) {
                        const dest = path.join(latest.backupDir, 'files', normalizedRel);
                        fs.mkdirSync(path.dirname(dest), { recursive: true });
                        fs.writeFileSync(dest, content, 'utf8');
                    }
                    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
                }
            } catch (e) {}
        }
    }

    async _createCheckpoint(workspaceRoot, description = 'Agent edit snapshot') {
        const timestamp = new Date().toISOString();
        const id = 'chk_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
        const backupDir = path.join(this.getCheckpointsRoot(workspaceRoot), id);
        const filesBackupDir = path.join(backupDir, 'files');

        try {
            fs.mkdirSync(filesBackupDir, { recursive: true });
        } catch (e) {
            return { success: false, error: e.message };
        }

        const manifest = {
            id,
            timestamp,
            description,
            headCommit: 'HEAD',
            files: {}
        };

        const headRes = await this.execGit(workspaceRoot, ['rev-parse', '--short', 'HEAD'], 1500);
        const isGit = headRes.success;
        if (isGit) {
            manifest.headCommit = headRes.stdout || 'HEAD';
            const statusRes = await this.execGit(workspaceRoot, ['status', '--porcelain', '-uno'], 2000);
            if (statusRes.success && statusRes.stdout) {
                const lines = statusRes.stdout.split(/\r?\n/).filter(Boolean);
                for (const line of lines.slice(0, 100)) {
                    const relPath = line.slice(3).trim().replace(/^"|"$/g, '').replace(/\\/g, '/');
                    const topSegment = relPath.split('/')[0];
                    if (IGNORED_DIRS.has(topSegment)) continue;

                    const absPath = path.resolve(workspaceRoot, relPath);
                    if (fs.existsSync(absPath)) {
                        try {
                            const stat = fs.statSync(absPath);
                            if (stat.isFile() && stat.size < 2 * 1024 * 1024) {
                                const dest = path.join(filesBackupDir, relPath);
                                fs.mkdirSync(path.dirname(dest), { recursive: true });
                                fs.copyFileSync(absPath, dest);
                                manifest.files[relPath] = { existed: true, size: stat.size };
                            }
                        } catch (e) {}
                    }
                }
            }
        }

        const trackedMap = this.trackedFilesPerWorkspace.get(workspaceRoot);
        if (trackedMap) {
            for (const [relPath, info] of trackedMap.entries()) {
                const absPath = path.resolve(workspaceRoot, relPath);
                if (fs.existsSync(absPath)) {
                    try {
                        const stat = fs.statSync(absPath);
                        if (stat.isFile() && stat.size < 2 * 1024 * 1024) {
                            const dest = path.join(filesBackupDir, relPath);
                            fs.mkdirSync(path.dirname(dest), { recursive: true });
                            fs.copyFileSync(absPath, dest);
                            manifest.files[relPath] = { existed: true, size: stat.size };
                        }
                    } catch (e) {}
                } else {
                    manifest.files[relPath] = { existed: false };
                }
            }
        }

        try {
            fs.writeFileSync(path.join(backupDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
        } catch (e) {}

        const checkpoint = {
            id,
            timestamp,
            description,
            type: isGit ? 'git-hybrid' : 'fs',
            commit: manifest.headCommit,
            backupDir,
            fileCount: Object.keys(manifest.files).length
        };

        this._loadPersistedCheckpoints(workspaceRoot);
        this.checkpoints.push(checkpoint);
        this._savePersistedCheckpoints(workspaceRoot);

        return { success: true, checkpoint };
    }

    async rollback(workspaceRoot, checkpointId = null) {
        this._loadPersistedCheckpoints(workspaceRoot);

        let target = null;
        if (checkpointId) {
            target = this.checkpoints.find(c => c.id === checkpointId);
        }
        if (!target && this.checkpoints.length > 0) {
            target = this.checkpoints[this.checkpoints.length - 1];
        }

        let restoredFiles = 0;
        let removedNewFiles = 0;

        if (target && target.backupDir && fs.existsSync(path.join(target.backupDir, 'manifest.json'))) {
            try {
                const manifest = JSON.parse(fs.readFileSync(path.join(target.backupDir, 'manifest.json'), 'utf8'));
                for (const [relPath, meta] of Object.entries(manifest.files || {})) {
                    const absPath = path.resolve(workspaceRoot, relPath);
                    if (meta.existed) {
                        const backupFile = path.join(target.backupDir, 'files', relPath);
                        if (fs.existsSync(backupFile)) {
                            fs.mkdirSync(path.dirname(absPath), { recursive: true });
                            fs.copyFileSync(backupFile, absPath);
                            restoredFiles++;
                        }
                    } else {
                        if (fs.existsSync(absPath)) {
                            fs.unlinkSync(absPath);
                            removedNewFiles++;
                        }
                    }
                }
            } catch (e) {
                return { success: false, error: `Checkpoint restore failed: ${e.message}` };
            }
        }

        const trackedMap = this.trackedFilesPerWorkspace.get(workspaceRoot);
        if (trackedMap && !checkpointId) {
            for (const [relPath, info] of trackedMap.entries()) {
                const absPath = path.resolve(workspaceRoot, relPath);
                if (!info.existed && fs.existsSync(absPath)) {
                    try {
                        fs.unlinkSync(absPath);
                        removedNewFiles++;
                    } catch (e) {}
                } else if (info.existed && info.content !== null) {
                    try {
                        fs.writeFileSync(absPath, info.content, 'utf8');
                        restoredFiles++;
                    } catch (e) {}
                }
            }
            trackedMap.clear();
        }

        return {
            success: true,
            checkpointId: target ? target.id : null,
            restoredFiles,
            removedNewFiles,
            message: `Workspace restored to checkpoint ${target ? target.id : 'latest'} (${restoredFiles} restored, ${removedNewFiles} cleaned).`
        };
    }

    /**
     * Generates a compact unified diff hunk between two strings
     */
    _computeUnifiedDiff(relPath, oldText, newText, maxHunkLines = 40) {
        const oldArr = (oldText || '').replace(/\r\n/g, '\n').split('\n');
        const newArr = (newText || '').replace(/\r\n/g, '\n').split('\n');
        const out = [`--- a/${relPath}`, `+++ b/${relPath}`];
        const maxLen = Math.max(oldArr.length, newArr.length);
        let diffLines = 0;

        for (let i = 0; i < maxLen; i++) {
            const oLine = i < oldArr.length ? oldArr[i] : undefined;
            const nLine = i < newArr.length ? newArr[i] : undefined;
            if (oLine !== nLine) {
                if (oLine !== undefined) {
                    out.push(`-${i + 1}: ${oLine}`);
                    diffLines++;
                }
                if (nLine !== undefined) {
                    out.push(`+${i + 1}: ${nLine}`);
                    diffLines++;
                }
                if (diffLines >= maxHunkLines) {
                    out.push(`... (truncated after ${maxHunkLines} diff lines)`);
                    break;
                }
            }
        }
        return out.join('\n');
    }

    getCheckpointDiff(workspaceRoot, checkpointId) {
        this._loadPersistedCheckpoints(workspaceRoot);
        const target = checkpointId
            ? this.checkpoints.find(c => c.id === checkpointId)
            : this.checkpoints[this.checkpoints.length - 1];

        if (!target || !target.backupDir) {
            return { success: false, diffs: [], message: 'Checkpoint not found.' };
        }

        const manifestPath = path.join(target.backupDir, 'manifest.json');
        if (!fs.existsSync(manifestPath)) {
            return { success: false, diffs: [], message: 'Checkpoint manifest not found.' };
        }

        try {
            const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
            const diffs = [];
            for (const [relPath, meta] of Object.entries(manifest.files || {})) {
                const absPath = path.resolve(workspaceRoot, relPath);
                const currentlyExists = fs.existsSync(absPath);
                if (!meta.existed && currentlyExists) {
                    diffs.push({ file: relPath, status: 'CREATED', absPath });
                } else if (meta.existed && !currentlyExists) {
                    const backupFile = path.join(target.backupDir, 'files', relPath);
                    diffs.push({ file: relPath, status: 'DELETED', backupFile });
                } else if (meta.existed && currentlyExists) {
                    const backupFile = path.join(target.backupDir, 'files', relPath);
                    if (fs.existsSync(backupFile)) {
                        const oldText = fs.readFileSync(backupFile, 'utf8');
                        const newText = fs.readFileSync(absPath, 'utf8');
                        if (oldText !== newText) {
                            diffs.push({
                                file: relPath,
                                status: 'MODIFIED',
                                oldLines: oldText.split('\n').length,
                                newLines: newText.split('\n').length,
                                backupFile,
                                absPath,
                                unifiedDiff: this._computeUnifiedDiff(relPath, oldText, newText)
                            });
                        }
                    }
                }
            }
            return {
                success: true,
                checkpoint: target,
                diffs
            };
        } catch (e) {
            return { success: false, diffs: [], error: e.message };
        }
    }

    getHistory(workspaceRoot) {
        if (workspaceRoot) {
            this._loadPersistedCheckpoints(workspaceRoot);
        }
        return [...this.checkpoints];
    }
}

module.exports = new ShadowGitService();
