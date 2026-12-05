/**
 * BackgroundShell - 오래 걸리는 명령을 뒤에서 돌리고, 출력을 나눠 읽고, 종료시키는 관리자.
 *
 * 개발 서버·watch 빌드·긴 테스트처럼 끝나기를 기다리면 에이전트 루프가 멈추는 명령에 쓴다.
 *  - start(command)            → id 를 바로 돌려준다
 *  - read(id, { waitMs })      → 지난번 읽은 뒤에 새로 나온 출력 + 상태
 *  - stop(id) / stopAll()      → 프로세스 트리 종료
 *
 * 출력은 명령마다 최근 MAX_BUFFER 바이트만 보관한다.
 */

const cp = require('child_process');
const { StringDecoder } = require('string_decoder');

const MAX_BUFFER = 1024 * 1024;
const MAX_RUNNING = 8;
const MAX_KEPT = 24;

function killTree(child) {
    try {
        if (process.platform === 'win32' && child.pid) {
            cp.spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => { });
        } else if (child.pid) {
            try { process.kill(-child.pid, 'SIGKILL'); } catch (e) { child.kill('SIGKILL'); }
        }
    } catch (e) { /* 이미 종료됨 */ }
}

class BackgroundShell {
    constructor() {
        this.jobs = new Map();
        this.counter = 0;
        this._exitHook = null;
    }

    _installExitHook() {
        if (this._exitHook) return;
        this._exitHook = () => this.stopAll();
        process.once('exit', this._exitHook);
    }

    runningCount() {
        let n = 0;
        for (const job of this.jobs.values()) if (job.status === 'running') n++;
        return n;
    }

    /** 반환: { ok, id, error } */
    start(command, options = {}) {
        const cmd = String(command || '').trim();
        if (!cmd) return { ok: false, error: 'command is empty.' };
        if (this.runningCount() >= MAX_RUNNING) {
            return { ok: false, error: `${MAX_RUNNING} background commands are already running. Stop one with stop_command first.` };
        }
        let child;
        try {
            child = cp.spawn(cmd, {
                cwd: options.cwd || process.cwd(),
                shell: true,
                windowsHide: true,
                env: process.env,
                detached: process.platform !== 'win32' // POSIX: 프로세스 그룹째 종료할 수 있게
            });
        } catch (err) {
            return { ok: false, error: `failed to start: ${err.message}` };
        }
        const id = `bg_${++this.counter}`;
        const job = {
            id,
            command: cmd,
            child,
            status: 'running',
            exitCode: null,
            startedAt: Date.now(),
            endedAt: 0,
            buffer: '',
            dropped: 0,   // 버퍼 앞에서 잘려 나간 문자 수
            readOffset: 0, // 지금까지 읽어 간 누적 문자 위치
            waiters: []
        };
        // 스트림마다 디코더를 따로 둔다: 여러 바이트 문자(한글 등)가 청크 경계에서 잘려도 깨지지 않는다.
        const onData = (decoder) => (d) => {
            job.buffer += decoder.write(d);
            if (job.buffer.length > MAX_BUFFER) {
                const cut = job.buffer.length - MAX_BUFFER;
                job.buffer = job.buffer.slice(cut);
                job.dropped += cut;
            }
        };
        child.stdout.on('data', onData(new StringDecoder('utf8')));
        child.stderr.on('data', onData(new StringDecoder('utf8')));
        const finish = (code, errMsg) => {
            if (job.status !== 'running') return;
            job.status = job.stopRequested ? 'stopped' : 'exited';
            job.exitCode = code === null || code === undefined ? (job.stopRequested ? null : 1) : code;
            job.endedAt = Date.now();
            if (errMsg) job.buffer += `\n[failed to start: ${errMsg}]`;
            const waiters = job.waiters;
            job.waiters = [];
            for (const w of waiters) w();
        };
        child.on('error', (err) => finish(1, err.message));
        child.on('close', (code) => finish(code));
        // 'close' 는 출력 파이프까지 닫혀야 온다. 명령은 끝났는데 파이프가 늦게 닫히거나
        // (바쁜 PC, 파이프를 물려받은 손자 프로세스) 안 닫히면 계속 "실행 중"으로 보인다.
        // 프로세스가 끝나면 남은 출력을 잠깐 기다린 뒤 끝난 것으로 처리한다.
        child.on('exit', (code) => {
            const t = setTimeout(() => finish(code), 1000);
            if (t.unref) t.unref();
        });
        this.jobs.set(id, job);
        this._installExitHook();
        this._prune();
        return { ok: true, id };
    }

    /** 끝난 작업이 너무 쌓이면 오래된 것부터 버린다. */
    _prune() {
        if (this.jobs.size <= MAX_KEPT) return;
        for (const [id, job] of this.jobs) {
            if (this.jobs.size <= MAX_KEPT) break;
            if (job.status !== 'running') this.jobs.delete(id);
        }
    }

    _snapshot(job, maxChars) {
        const start = Math.max(job.readOffset, job.dropped);
        const skipped = start - job.readOffset;
        let text = job.buffer.slice(start - job.dropped);
        job.readOffset = job.dropped + job.buffer.length;
        let clipped = 0;
        if (maxChars && text.length > maxChars) {
            clipped = text.length - maxChars;
            text = text.slice(-maxChars);
        }
        return {
            ok: true,
            id: job.id,
            command: job.command,
            status: job.status,
            exitCode: job.exitCode,
            runtimeMs: (job.endedAt || Date.now()) - job.startedAt,
            output: text,
            skippedChars: skipped + clipped
        };
    }

    /**
     * 새 출력과 상태를 읽는다. waitMs > 0 이면 명령이 끝날 때까지(최대 waitMs) 기다린다.
     * 반환(Promise): { ok, id, command, status, exitCode, runtimeMs, output, skippedChars } 또는 { ok: false, error }
     */
    read(id, options = {}) {
        const job = this.jobs.get(String(id || ''));
        if (!job) return Promise.resolve({ ok: false, error: `no background command with id "${id}". Known ids: ${this.list().map(j => j.id).join(', ') || '(none)'}.` });
        const waitMs = Math.max(0, Number(options.waitMs) || 0);
        const maxChars = options.maxChars || 0;
        if (waitMs === 0 || job.status !== 'running') {
            // 이미 도착했지만 아직 처리되지 않은 출력을 먼저 받는다.
            // 이벤트 루프가 동기 작업으로 막혀 있다가 풀린 직후에는 파이프 데이터보다 호출자가 먼저 실행될 수 있다.
            return new Promise((resolve) => {
                setImmediate(() => setImmediate(() => resolve(this._snapshot(job, maxChars))));
            });
        }
        return new Promise((resolve) => {
            let done = false;
            const signal = options.signal;
            const finish = () => {
                if (done) return;
                done = true;
                clearTimeout(timer);
                if (signal) signal.removeEventListener('abort', finish);
                resolve(this._snapshot(job, maxChars));
            };
            const timer = setTimeout(finish, waitMs);
            job.waiters.push(finish);
            if (signal) {
                if (signal.aborted) finish();
                else signal.addEventListener('abort', finish, { once: true });
            }
        });
    }

    /** 반환: { ok, error, alreadyEnded } */
    stop(id) {
        const job = this.jobs.get(String(id || ''));
        if (!job) return { ok: false, error: `no background command with id "${id}".` };
        if (job.status !== 'running') return { ok: true, alreadyEnded: true };
        job.stopRequested = true;
        killTree(job.child);
        return { ok: true, alreadyEnded: false };
    }

    stopAll() {
        for (const job of this.jobs.values()) {
            if (job.status === 'running') { job.stopRequested = true; killTree(job.child); }
        }
    }

    list() {
        return Array.from(this.jobs.values()).map(j => ({
            id: j.id,
            command: j.command,
            status: j.status,
            exitCode: j.exitCode,
            runtimeMs: (j.endedAt || Date.now()) - j.startedAt
        }));
    }
}

module.exports = { BackgroundShell };
