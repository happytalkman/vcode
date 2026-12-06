/**
 * 파일에서 찾기를 작업 스레드에서 돌리고, 너무 오래 걸리면 끊는다.
 * - 한 번에 하나만 돈다: 새로 찾기 시작하면 앞의 것은 끊고 { cancelled: true } 로 끝낸다.
 * - 한도(timeoutMs)를 넘기면 스레드를 끝내고 오류로 알려 준다 (복잡한 정규식이 한 파일에서 끝나지 않는 경우).
 */
const path = require('path');
const { Worker } = require('worker_threads');

const EMPTY = { matches: [], files: 0, truncated: false };

function createSearchRunner({ timeoutMs = 15000, workerFile = path.join(__dirname, 'search-worker.cjs') } = {}) {
    let current = null;      // { worker, finish }
    function search(root, query, options = {}) {
        if (current) current.finish({ ...EMPTY, cancelled: true });
        return new Promise((resolve) => {
            let done = false, worker = null, timer = null;
            const self = {};
            const finish = (result) => {
                if (done) return;
                done = true;
                clearTimeout(timer);
                if (current === self) current = null;
                if (worker) worker.terminate().catch(() => {});
                resolve(result);
            };
            self.finish = finish;
            current = self;
            try {
                worker = new Worker(workerFile, { workerData: { root, query, options } });
            } catch (err) { finish({ ...EMPTY, error: `검색을 시작하지 못했습니다: ${err && err.message}` }); return; }
            self.worker = worker;
            timer = setTimeout(() => finish({ ...EMPTY, error: '검색이 너무 오래 걸려 멈췄습니다. 정규식을 더 단순하게 적어 주세요.', timedOut: true }), timeoutMs);
            worker.once('message', (result) => finish(result && typeof result === 'object' ? result : { ...EMPTY, error: '검색 결과를 읽지 못했습니다.' }));
            worker.once('error', (err) => finish({ ...EMPTY, error: String(err && err.message) }));
            worker.once('exit', () => finish({ ...EMPTY, error: '검색이 중간에 끝났습니다.' }));
        });
    }
    return { search, get busy() { return Boolean(current); } };
}

module.exports = { createSearchRunner };
