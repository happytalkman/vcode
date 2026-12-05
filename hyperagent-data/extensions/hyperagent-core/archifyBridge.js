/**
 * ArchifyBridge - Archify 다이어그램 렌더러 연동 (vscode 비의존)
 *
 * Archify (https://github.com/tt-a1i/archify, Apache-2.0) 는 JSON 명세를 받아
 * 혼자서 열리는 대화형 HTML 다이어그램을 만든다. 이 모듈은
 *   1) Archify 를 사용자 폴더에 한 번 내려받고 (고정한 커밋, 렌더러 폴더만)
 *   2) 명세를 넘겨 `archify render <type>` 로 HTML 을 받는다.
 *
 * 코드를 우리 저장소에 복사해 두지 않는다. 내려받을 수 없거나 렌더링이 실패하면
 * 호출부가 내장 대체 화면을 쓰도록 { ok: false, error } 를 돌려준다.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const crypto = require('crypto');

const ARCHIFY_REPO = 'https://github.com/tt-a1i/archify.git';
/** 내려받는 커밋을 고정한다. 내려받은 코드를 실행하므로, 검증한 버전만 쓴다. */
const ARCHIFY_COMMIT = 'a6bc02e150bc12c9394433d16fb063d03a046769';
const ARCHIFY_VERSION = '3.3.4';
const RENDER_TYPES = new Set(['workflow', 'waterfall', 'sequence', 'timeline', 'lifecycle', 'architecture', 'dataflow', 'tree', 'erd', 'class']);

function run(file, args, options = {}) {
    return new Promise((resolve) => {
        cp.execFile(file, args, { windowsHide: true, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, ...options }, (err, stdout, stderr) => {
            resolve({ ok: !err, code: err ? (err.code === undefined ? 1 : err.code) : 0, stdout: stdout || '', stderr: stderr || '', error: err ? err.message : '' });
        });
    });
}

class ArchifyBridge {
    constructor(options = {}) {
        this.home = options.home || process.env.HYPERAGENT_ARCHIFY_DIR || path.join(os.homedir(), '.hyperagent', 'vendor', 'archify');
        this.repoUrl = options.repoUrl || ARCHIFY_REPO;
        this.commit = options.commit || ARCHIFY_COMMIT;
        this.allowInstall = options.allowInstall !== false && process.env.HYPERAGENT_ARCHIFY_OFFLINE !== '1';
        this.renderTimeoutMs = options.renderTimeoutMs || 60000;
        this.installing = null;
        this.lastError = '';
        this.cache = new Map(); // `${type}:${해시}` → html
        this.inFlight = new Map(); // 같은 명세의 동시 렌더링은 한 번만 한다
    }

    get repoDir() { return path.join(this.home, 'repo'); }
    get binPath() { return path.join(this.repoDir, 'archify', 'bin', 'archify.mjs'); }
    get stampPath() { return path.join(this.home, 'installed.json'); }

    isInstalled() {
        if (!fs.existsSync(this.binPath)) return false;
        try {
            return JSON.parse(fs.readFileSync(this.stampPath, 'utf8')).commit === this.commit;
        } catch (e) {
            return false;
        }
    }

    status() {
        return {
            installed: this.isInstalled(),
            installing: Boolean(this.installing),
            home: this.home,
            commit: this.commit,
            version: ARCHIFY_VERSION,
            source: this.repoUrl,
            lastError: this.lastError
        };
    }

    /**
     * Archify 를 내려받는다 (이미 있으면 바로 끝난다). 동시에 여러 번 불러도 한 번만 실행한다.
     * 고정한 커밋의 archify/ 폴더만 받는다 (전체 저장소는 180MB 가 넘는다).
     * 반환: { ok, error }
     */
    ensureInstalled() {
        if (this.isInstalled()) return Promise.resolve({ ok: true });
        if (!this.allowInstall) return Promise.resolve({ ok: false, error: 'Archify 가 설치되어 있지 않고, 내려받기가 꺼져 있습니다.' });
        if (this.installing) return this.installing;
        this.installing = (async () => {
            try {
                const tmp = `${this.repoDir}.partial-${process.pid}`;
                fs.rmSync(tmp, { recursive: true, force: true });
                fs.mkdirSync(tmp, { recursive: true });
                const git = (args, timeout = 240000) => run('git', args, { cwd: tmp, timeout });
                const steps = [
                    ['init', '-q'],
                    ['remote', 'add', 'origin', this.repoUrl],
                    ['config', 'core.autocrlf', 'false'],
                    ['sparse-checkout', 'set', '--cone', 'archify'],
                    ['fetch', '-q', '--depth', '1', '--filter=blob:none', 'origin', this.commit],
                    ['checkout', '-q', '--detach', 'FETCH_HEAD']
                ];
                for (const args of steps) {
                    const res = await git(args);
                    if (!res.ok) throw new Error(`git ${args[0]} 실패: ${(res.stderr || res.error).trim().split(/\r?\n/).slice(-2).join(' ')}`);
                }
                const head = await git(['rev-parse', 'HEAD'], 20000);
                if (!head.ok || head.stdout.trim() !== this.commit) throw new Error(`받은 커밋이 고정한 커밋과 다릅니다 (${head.stdout.trim() || '알 수 없음'}).`);
                if (!fs.existsSync(path.join(tmp, 'archify', 'bin', 'archify.mjs'))) throw new Error('받은 저장소에 archify/bin/archify.mjs 가 없습니다.');

                fs.rmSync(this.repoDir, { recursive: true, force: true });
                fs.renameSync(tmp, this.repoDir);
                fs.writeFileSync(this.stampPath, JSON.stringify({ commit: this.commit, version: ARCHIFY_VERSION, source: this.repoUrl, installedAt: new Date().toISOString() }, null, 2), 'utf8');
                this.lastError = '';
                return { ok: true };
            } catch (e) {
                this.lastError = `Archify 내려받기 실패: ${e.message}`;
                try { fs.rmSync(`${this.repoDir}.partial-${process.pid}`, { recursive: true, force: true }); } catch (_) { /* 무시 */ }
                return { ok: false, error: this.lastError };
            } finally {
                this.installing = null;
            }
        })();
        return this.installing;
    }

    /**
     * 명세를 HTML 다이어그램으로 만든다.
     * 반환: { ok: true, html, cached } 또는 { ok: false, error }
     */
    async render(type, spec) {
        if (!RENDER_TYPES.has(type)) return { ok: false, error: `지원하지 않는 다이어그램 종류입니다: ${type}` };
        if (!spec || typeof spec !== 'object') return { ok: false, error: '다이어그램 명세가 없습니다.' };
        const json = JSON.stringify(spec);
        const key = `${type}:${crypto.createHash('sha1').update(json).digest('hex')}`;
        if (this.cache.has(key)) return { ok: true, html: this.cache.get(key), cached: true };
        if (this.inFlight.has(key)) return this.inFlight.get(key);

        const job = (async () => {
            const installed = await this.ensureInstalled();
            if (!installed.ok) return { ok: false, error: installed.error };

            const work = fs.mkdtempSync(path.join(os.tmpdir(), 'hyperagent-archify-'));
            try {
                const input = path.join(work, 'spec.json');
                const output = path.join(work, 'out.html');
                fs.writeFileSync(input, json, 'utf8');
                // VS Code 확장 호스트에서는 process.execPath 가 Electron 이므로 Node 로 동작하게 한다
                const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1' };
                const res = await run(process.execPath, [this.binPath, 'render', type, input, output], { cwd: work, timeout: this.renderTimeoutMs, env });
                if (!res.ok || !fs.existsSync(output)) {
                    const detail = (res.stderr || res.stdout || res.error).trim().split(/\r?\n/).filter(Boolean).slice(0, 6).join(' | ');
                    this.lastError = `Archify 렌더링 실패: ${detail.slice(0, 600)}`;
                    return { ok: false, error: this.lastError };
                }
                const html = fs.readFileSync(output, 'utf8');
                this.cache.set(key, html);
                while (this.cache.size > 6) this.cache.delete(this.cache.keys().next().value);
                this.lastError = '';
                return { ok: true, html, cached: false };
            } catch (e) {
                this.lastError = `Archify 렌더링 실패: ${e.message}`;
                return { ok: false, error: this.lastError };
            } finally {
                try { fs.rmSync(work, { recursive: true, force: true }); } catch (_) { /* 무시 */ }
            }
        })();
        this.inFlight.set(key, job);
        try {
            return await job;
        } finally {
            this.inFlight.delete(key);
        }
    }
}

let shared = null;
function getArchifyBridge() {
    if (!shared) shared = new ArchifyBridge();
    return shared;
}

module.exports = { ArchifyBridge, getArchifyBridge, ARCHIFY_REPO, ARCHIFY_COMMIT, ARCHIFY_VERSION };
