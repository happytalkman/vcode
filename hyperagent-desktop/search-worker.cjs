/**
 * 파일에서 찾기를 따로 떨어진 스레드에서 돌린다 (search-runner.cjs 가 띄운다).
 * 오래 걸리는 정규식이 프로그램 전체를 멈추지 않게 하려는 것으로, 한도를 넘기면 띄운 쪽이 이 스레드를 끝낸다.
 */
const { parentPort, workerData } = require('worker_threads');
const { searchFiles } = require('./workspace-files.cjs');

searchFiles(workerData.root, workerData.query, workerData.options || {}).then(
    (result) => parentPort.postMessage(result),
    (err) => parentPort.postMessage({ matches: [], files: 0, truncated: false, error: String(err && err.message) })
);
