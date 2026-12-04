/**
 * LocalServerRunner - Instant Local Dev Server & Live Web Preview Runner for HyperAgent
 * 
 * Enables developers to say "실행시켜줘" (Run it!) and immediately:
 * 1. Opens a designated local port (e.g. 8080, 3000, 8081).
 * 2. Starts an instant live embedded HTTP/REST server serving:
 *    - Real Interactive Web App Frontend UI (HTML5, Tailwind/Modern CSS, JavaScript)
 *    - Live REST API Endpoints matching the generated eGovFrame / Spring Boot Controller
 *    - Interactive Swagger UI (/swagger-ui.html)
 *    - Spring Boot Actuator health endpoint (/actuator/health)
 * 3. Automatically pops up the user's default web browser (or Vercel agent-browser).
 * 4. Can also proxy or spawn real npm / maven processes when installed.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const { getOntologyEngine } = require('./ontologyGraph');

class LocalServerRunner {
    constructor(workspaceRoot = process.cwd()) {
        this.workspaceRoot = workspaceRoot;
        this.activeServers = new Map(); // port -> { server, info, process }
    }

    /**
     * Start a local server on the specified port
     */
    async startServer(options = {}) {
        const port = Number(options.port) || 8080;
        const targetDir = options.targetDir ? path.resolve(this.workspaceRoot, options.targetDir) : this.workspaceRoot;
        const serviceType = options.serviceType || this._detectServiceType(targetDir);
        const openBrowser = options.openBrowser !== false;

        // If a server is already running on this port, stop it first
        if (this.activeServers.has(port)) {
            await this.stopServer(port);
        }

        // 1. Check if real package.json with dev script exists
        const pkgPath = path.join(targetDir, 'package.json');
        if (fs.existsSync(pkgPath) && !options.preferEmbedded) {
            try {
                const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
                if (pkg.scripts && (pkg.scripts.dev || pkg.scripts.start)) {
                    return this._spawnNpmServer(targetDir, port, pkg, openBrowser);
                }
            } catch (e) { }
        }

        // 1-b. 실제 Spring Boot(전자정부 Boot) 프로젝트면 빌드해서 진짜 애플리케이션을 띄운다
        if (!options.preferEmbedded && this._isSpringBootProject(targetDir)) {
            return this._spawnSpringBoot(targetDir, port, openBrowser, options);
        }

        // 2. Launch Universal Instant Embedded HTTP/REST Preview Server
        return new Promise((resolve, reject) => {
            const server = http.createServer((req, res) => {
                // 처리 중 예외가 나도 연결을 끊지 않고 500 으로 응답한다
                try {
                    this._handleRequest(req, res, serviceType, port, targetDir);
                } catch (err) {
                    if (!res.headersSent) {
                        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
                    }
                    res.end(JSON.stringify({ status: 'error', message: String((err && err.message) || err) }));
                }
            });

            server.on('error', (err) => {
                if (err.code === 'EADDRINUSE') {
                    // Try next port if busy
                    const nextPort = port + 1;
                    return resolve(this.startServer({ ...options, port: nextPort }));
                }
                reject(err);
            });

            server.listen(port, () => {
                const liveUrl = `http://localhost:${port}`;
                const serverInfo = {
                    port,
                    url: liveUrl,
                    serviceType,
                    targetDir,
                    startedAt: new Date().toISOString()
                };

                this.activeServers.set(port, { server, info: serverInfo });

                // Auto-open browser
                if (openBrowser) {
                    this._openBrowser(liveUrl);
                }

                resolve({
                    status: 'running',
                    port,
                    url: liveUrl,
                    serviceType,
                    endpoints: [
                        `${liveUrl}/ (웹 대화형 UI)`,
                        `${liveUrl}/ontology (Palantir 3계층 온톨로지 지식그래프)`,
                        `${liveUrl}/swagger-ui.html (Swagger REST 명세서)`,
                        `${liveUrl}/api/v1/calculate (연산 REST API)`,
                        `${liveUrl}/api/v1/ontology (SPO 온톨로지 REST API)`,
                        `${liveUrl}/actuator/health (상태 점검)`
                    ],
                    message: `로컬 개발 서버가 포트 ${port}에서 정상 실행되었습니다. 웹 브라우저가 자동으로 열립니다.`
                });
            });
        });
    }

    /**
     * Stop a local server by port
     */
    async stopServer(port = 8080) {
        const item = this.activeServers.get(Number(port));
        if (!item) return { status: 'not_found', port };

        if (item.server) {
            // 응답이 끝난 유휴(keep-alive) 연결만 닫고, 처리 중인 요청은 끝까지 보낸다
            await new Promise(resolve => {
                item.server.close(() => resolve());
                if (typeof item.server.closeIdleConnections === 'function') item.server.closeIdleConnections();
                setTimeout(() => {
                    if (typeof item.server.closeAllConnections === 'function') item.server.closeAllConnections();
                    resolve();
                }, 2000).unref();
            });
        }
        if (item.process) {
            this._killProcessTree(item.process);
        }

        this.activeServers.delete(Number(port));
        return { status: 'stopped', port };
    }

    /**
     * Stop all running servers
     */
    async stopAll() {
        const ports = Array.from(this.activeServers.keys());
        for (const port of ports) {
            await this.stopServer(port);
        }
        return { status: 'all_stopped', count: ports.length };
    }

    /**
     * List all currently running servers
     */
    listRunningServers() {
        return Array.from(this.activeServers.values()).map(s => s.info);
    }

    // --- Internal Request Dispatcher ---

    _handleRequest(req, res, serviceType, port, targetDir) {
        // Enable CORS
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

        if (req.method === 'OPTIONS') {
            res.writeHead(200);
            return res.end();
        }

        const url = req.url.split('?')[0];

        // 1. Health check endpoint
        if (url === '/actuator/health') {
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify({
                status: 'UP',
                service: `${serviceType}-service`,
                port,
                framework: 'eGovFrame 4.x / Spring Boot 3 MSA',
                timestamp: new Date().toISOString()
            }, null, 2));
        }

        // 1.5 Palantir Foundry 3-Layer Ontology D3 Viewer & REST API
        if (url === '/ontology' || url === '/ontology-graph') {
            const viewerPath = path.join(__dirname, 'webview', 'ontologyGraphViewer.html');
            if (fs.existsSync(viewerPath)) {
                res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
                return res.end(fs.readFileSync(viewerPath, 'utf8'));
            }
        }

        if (url === '/api/v1/ontology') {
            const engine = getOntologyEngine(this.workspaceRoot);
            const data = engine.buildOntology(targetDir);
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify(data, null, 2));
        }

        if (url === '/api/v1/ontology/blast-radius') {
            const parsedUrl = new URL(req.url, `http://${req.headers.host}`);
            const node = parsedUrl.searchParams.get('node') || 'CalculatorDto';
            const hops = Number(parsedUrl.searchParams.get('hops')) || 3;
            const engine = getOntologyEngine(this.workspaceRoot);
            const data = engine.calculateBlastRadius(node, hops, targetDir);
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify(data, null, 2));
        }

        if (url === '/api/v1/ontology/governance') {
            const engine = getOntologyEngine(this.workspaceRoot);
            const data = engine.auditOntologyGovernance(targetDir);
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify(data, null, 2));
        }

        if (url === '/api/v1/ontology/egov-bridge') {
            const engine = getOntologyEngine(this.workspaceRoot);
            const data = engine.bridgeEgovFrameToOntology(targetDir, { includeBlastRadius: true });
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify(data, null, 2));
        }

        if (url === '/api/v1/ontology/export') {
            const parsedUrl = new URL(req.url, `http://${req.headers.host}`);
            const format = parsedUrl.searchParams.get('format') || 'json-ld';
            const engine = getOntologyEngine(this.workspaceRoot);
            const data = engine.exportOntology(format, targetDir);
            res.writeHead(200, { 'Content-Type': `${data.mimeType}; charset=utf-8` });
            return res.end(data.content);
        }

        // 2. Swagger OpenAPI 3.0 Documentation Page
        if (url === '/swagger-ui.html' || url === '/swagger') {
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            return res.end(this._generateSwaggerHtml(serviceType, port));
        }

        // 3. REST API: Calculator Calculation & CRUD
        if (url.startsWith('/api/v1/calculator') || url.startsWith('/api/v1/calculate')) {
            if (req.method === 'POST') {
                let body = '';
                req.on('data', chunk => { body += chunk; });
                req.on('end', () => {
                    let parsed = {};
                    try { parsed = JSON.parse(body || '{}'); } catch (e) { }
                    const expr = parsed.expression || parsed.formula || `${parsed.num1 || 10} + ${parsed.num2 || 20}`;
                    let calcResult = null;
                    try {
                        // Safe math evaluation
                        calcResult = this._safeEvalMath(expr);
                    } catch (e) {
                        calcResult = `Error: ${e.message}`;
                    }

                    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
                    return res.end(JSON.stringify({
                        status: 'SUCCESS',
                        expression: expr,
                        result: calcResult,
                        serviceName: 'EgovCalculatorMsaService',
                        operatorType: parsed.operatorType || 'SCIENTIFIC',
                        timestamp: new Date().toISOString()
                    }, null, 2));
                });
                return;
            } else {
                res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
                return res.end(JSON.stringify({
                    status: 'SUCCESS',
                    message: 'EgovCalculatorMsaService API is active. Send POST with { "expression": "12 + 34 * 2" }',
                    availableOperations: ['ADD', 'SUBTRACT', 'MULTIPLY', 'DIVIDE', 'POWER', 'SQRT']
                }, null, 2));
            }
        }

        // 4. REST API: Welfare Service Application
        if (url.startsWith('/api/v1/welfare')) {
            if (req.method === 'POST') {
                let body = '';
                req.on('data', chunk => { body += chunk; });
                req.on('end', () => {
                    let parsed = {};
                    try { parsed = JSON.parse(body || '{}'); } catch (e) { }
                    res.writeHead(201, { 'Content-Type': 'application/json; charset=utf-8' });
                    return res.end(JSON.stringify({
                        status: 'CREATED',
                        applicationId: `WLF-${Date.now()}`,
                        applicant: parsed.applicantName || '홍길동',
                        category: parsed.serviceCategory || '청년도약지원',
                        message: '대민복지서비스 신청서가 정상 접수되었습니다.'
                    }, null, 2));
                });
                return;
            }
        }

        // 5. Default Home: Interactive Modern Web App UI
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(this._generateWebUiHtml(serviceType, port));
    }

    _safeEvalMath(expr) {
        const cleaned = String(expr).replace(/[^0-9+\-*/().%^ \t]/g, '');
        if (!cleaned.trim()) return 0;
        // Evaluate safe arithmetic expression
        const fn = new Function(`return (${cleaned.replace(/\^/g, '**')});`);
        return fn();
    }

    _isSpringBootProject(dir) {
        for (const name of ['pom.xml', 'build.gradle', 'build.gradle.kts']) {
            try {
                if (/spring-boot|egovframe-boot/.test(fs.readFileSync(path.join(dir, name), 'utf8'))) return true;
            } catch (e) { /* 파일 없음 */ }
        }
        return false;
    }

    _isPortOpen(port, host = '127.0.0.1') {
        return new Promise((resolve) => {
            const socket = require('net').connect({ port, host });
            const done = (open) => { socket.destroy(); resolve(open); };
            socket.setTimeout(1000, () => done(false));
            socket.once('connect', () => done(true));
            socket.once('error', () => done(false));
        });
    }

    async _findFreePort(port) {
        let candidate = port;
        for (let i = 0; i < 20 && await this._isPortOpen(candidate); i++) candidate++;
        return candidate;
    }

    /**
     * 프로세스가 포트를 열 때까지 기다린다. 프로세스가 먼저 죽거나 시간이 지나면 false.
     */
    async _waitForPort(child, port, timeoutMs) {
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
            if (child.exitCode !== null) return false;
            if (await this._isPortOpen(port)) return true;
            await new Promise(r => setTimeout(r, 1000));
        }
        return false;
    }

    _killProcessTree(child) {
        if (!child || child.exitCode !== null) return;
        try {
            if (process.platform === 'win32') cp.spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true });
            else child.kill('SIGTERM');
        } catch (e) { /* 이미 종료됨 */ }
    }

    /**
     * 실제 Spring Boot / 전자정부 Boot 애플리케이션 빌드 & 기동
     */
    async _spawnSpringBoot(targetDir, requestedPort, openBrowser, options = {}) {
        const relDir = path.relative(this.workspaceRoot, targetDir).replace(/\\/g, '/') || '.';
        const { EgovEngine } = require('./egovEngine');
        const build = await new EgovEngine(this.workspaceRoot).buildProject({ projectDir: relDir, goal: 'package', timeoutMs: options.buildTimeoutMs });
        if (!build.success) {
            return {
                status: 'build_failed', real: true, port: requestedPort, url: '', serviceType: 'spring-boot', targetDir,
                errors: build.errors, reason: build.reason, outputTail: build.outputTail,
                message: '빌드에 실패해 서버를 실행하지 못했습니다. 컴파일 오류를 수정한 뒤 다시 실행하세요.'
            };
        }

        // 실행 가능한 산출물 (Maven: target, Gradle: build/libs)
        let artifact = '';
        for (const outDir of [path.join(targetDir, 'target'), path.join(targetDir, 'build', 'libs')]) {
            if (!fs.existsSync(outDir)) continue;
            const candidates = fs.readdirSync(outDir)
                .filter(f => /\.(jar|war)$/.test(f) && !/(-plain|-sources|-javadoc)\.jar$/.test(f) && !f.endsWith('.original'))
                .map(f => ({ f, t: fs.statSync(path.join(outDir, f)).mtimeMs }))
                .sort((a, b) => b.t - a.t);
            if (candidates.length) { artifact = path.join(outDir, candidates[0].f); break; }
        }
        if (!artifact) {
            return { status: 'build_failed', real: true, port: requestedPort, url: '', serviceType: 'spring-boot', targetDir, errors: [], reason: '빌드는 성공했지만 실행 가능한 jar/war 를 찾지 못했습니다.', message: '실행 가능한 산출물이 없습니다.' };
        }

        const port = await this._findFreePort(requestedPort);
        const logFile = path.join(path.dirname(artifact), 'hyperagent-run.log');
        const out = fs.openSync(logFile, 'w');
        const javaBin = process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin', 'java') : 'java';
        const child = cp.spawn(javaBin, ['-Dfile.encoding=UTF-8', '-jar', artifact, `--server.port=${port}`], { cwd: targetDir, stdio: ['ignore', out, out], windowsHide: true });
        child.on('error', () => { /* exitCode 로 판정 */ });

        const started = await this._waitForPort(child, port, Number(options.startTimeoutMs) || 180000);
        fs.closeSync(out);
        if (!started) {
            this._killProcessTree(child);
            let tail = '';
            try {
                const lines = fs.readFileSync(logFile, 'utf8').split(/\r?\n/);
                const causes = lines.filter(l => /Caused by|APPLICATION FAILED|Error creating bean|Description:|Action:/.test(l)).slice(0, 12);
                tail = (causes.length ? causes : lines.slice(-25)).join('\n');
            } catch (e) { /* 로그 없음 */ }
            return { status: 'start_failed', real: true, port, url: '', serviceType: 'spring-boot', targetDir, logFile, outputTail: tail, message: '애플리케이션이 기동하지 못했습니다. 로그의 원인을 확인하세요.' };
        }

        // 진입 화면 후보: 컨트롤러의 목록 URL
        const entryPaths = new Set(['/']);
        const walk = (dir, depth) => {
            if (depth > 12 || !fs.existsSync(dir) || entryPaths.size > 8) return;
            for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
                const full = path.join(dir, entry.name);
                if (entry.isDirectory()) walk(full, depth + 1);
                else if (entry.name.endsWith('Controller.java')) {
                    let src = '';
                    try { src = fs.readFileSync(full, 'utf8'); } catch (e) { continue; }
                    for (const m of src.matchAll(/"(\/[\w\/\-]*List\.do)"/g)) entryPaths.add(m[1]);
                }
            }
        };
        walk(path.join(targetDir, 'src', 'main', 'java'), 0);

        const liveUrl = `http://localhost:${port}`;
        const entry = options.entryPath || [...entryPaths].find(p => p !== '/') || '/';
        const info = { port, url: liveUrl, serviceType: 'spring-boot', targetDir, startedAt: new Date().toISOString(), pid: child.pid, logFile, real: true };
        this.activeServers.set(port, { process: child, info });
        child.once('exit', () => { if ((this.activeServers.get(port) || {}).process === child) this.activeServers.delete(port); });
        if (openBrowser) this._openBrowser(liveUrl + entry);

        return {
            status: 'running', real: true, port, url: liveUrl, serviceType: 'spring-boot', pid: child.pid, logFile,
            artifact: path.relative(this.workspaceRoot, artifact).replace(/\\/g, '/'),
            entryUrl: liveUrl + entry,
            endpoints: [...entryPaths].map(p => liveUrl + p),
            message: `실제 Spring Boot 애플리케이션이 포트 ${port}에서 실행 중입니다.`
        };
    }

    /**
     * package.json 의 dev/start 스크립트 실행
     */
    async _spawnNpmServer(targetDir, requestedPort, pkg, openBrowser) {
        const port = await this._findFreePort(requestedPort);
        const script = pkg.scripts.dev ? 'dev' : 'start';
        const child = cp.spawn(`npm run ${script}`, { cwd: targetDir, shell: true, windowsHide: true, stdio: 'ignore', env: { ...process.env, PORT: String(port) } });
        child.on('error', () => { /* exitCode 로 판정 */ });
        const started = await this._waitForPort(child, port, 90000);
        const liveUrl = `http://localhost:${port}`;
        if (!started) {
            this._killProcessTree(child);
            return { status: 'start_failed', real: true, port, url: '', serviceType: 'npm', targetDir, message: `npm run ${script} 가 포트 ${port} 를 열지 않았습니다. 스크립트가 PORT 환경변수를 쓰는지 확인하세요.` };
        }
        this.activeServers.set(port, { process: child, info: { port, url: liveUrl, serviceType: 'npm', targetDir, startedAt: new Date().toISOString(), pid: child.pid, real: true } });
        if (openBrowser) this._openBrowser(liveUrl);
        return { status: 'running', real: true, port, url: liveUrl, serviceType: 'npm', endpoints: [liveUrl], message: `npm run ${script} 가 포트 ${port}에서 실행 중입니다.` };
    }

    _detectServiceType(targetDir) {
        const dirStr = String(targetDir).toLowerCase();
        if (dirStr.includes('calc')) return 'calculator';
        if (dirStr.includes('welfare')) return 'welfare';
        if (dirStr.includes('asset')) return 'asset';
        if (dirStr.includes('notice') || dirStr.includes('board') || dirStr.includes('bbs')) return 'board';
        return 'egov-app';
    }

    _openBrowser(url) {
        const startCmd = process.platform === 'win32'
            ? `start "" "${url}"`
            : process.platform === 'darwin'
                ? `open "${url}"`
                : `xdg-open "${url}"`;
        cp.exec(startCmd, (err) => {
            if (err) console.error('Could not auto-open browser:', err.message);
        });
    }

    _generateWebUiHtml(serviceType, port) {
        const isCalc = serviceType.includes('calc');
        return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>⚡ HyperAgent Live Preview - ${isCalc ? '공학용 계산기 마이크로서비스' : '전자정부 실시간 프리뷰'}</title>
  <style>
    :root {
      --bg: #0f172a;
      --card-bg: rgba(30, 41, 59, 0.7);
      --border: rgba(255, 255, 255, 0.1);
      --primary: #38bdf8;
      --accent: #10b981;
      --text: #f8fafc;
      --text-sub: #94a3b8;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    body {
      background: radial-gradient(circle at top right, #1e1b4b, #0f172a 70%);
      color: var(--text);
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: 24px 16px;
    }
    .header-bar {
      width: 100%;
      max-width: 900px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: var(--card-bg);
      backdrop-filter: blur(12px);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 12px 20px;
      margin-bottom: 24px;
    }
    .badge {
      background: rgba(16, 185, 129, 0.2);
      color: #34d399;
      padding: 4px 10px;
      border-radius: 20px;
      font-size: 12px;
      font-weight: 700;
      border: 1px solid rgba(16, 185, 129, 0.3);
    }
    .container {
      width: 100%;
      max-width: 900px;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 20px;
    }
    @media (max-width: 768px) { .container { grid-template-columns: 1fr; } }
    .card {
      background: var(--card-bg);
      backdrop-filter: blur(12px);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 20px;
      box-shadow: 0 10px 25px rgba(0,0,0,0.4);
    }
    h2 { font-size: 18px; color: var(--primary); margin-bottom: 12px; display: flex; align-items: center; gap: 8px; }
    .display {
      background: #020617;
      border: 1px solid #334155;
      border-radius: 8px;
      padding: 16px;
      text-align: right;
      font-size: 26px;
      font-family: monospace;
      color: #38bdf8;
      min-height: 64px;
      word-break: break-all;
      margin-bottom: 16px;
    }
    .keypad {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 8px;
    }
    button.key {
      background: #1e293b;
      color: #f8fafc;
      border: 1px solid #334155;
      padding: 14px;
      font-size: 16px;
      font-weight: 600;
      border-radius: 8px;
      cursor: pointer;
      transition: all 0.15s;
    }
    button.key:hover { background: #334155; border-color: var(--primary); }
    button.key.op { background: #0369a1; color: white; }
    button.key.op:hover { background: #0284c7; }
    button.key.equal { background: #059669; color: white; grid-column: span 2; }
    button.key.equal:hover { background: #10b981; }
    button.key.clear { background: #be123c; color: white; }
    button.key.clear:hover { background: #e11d48; }

    .api-log {
      background: #020617;
      border: 1px solid #334155;
      border-radius: 8px;
      padding: 12px;
      font-family: Consolas, monospace;
      font-size: 12px;
      color: #cbd5e1;
      height: 280px;
      overflow-y: auto;
      white-space: pre-wrap;
    }
    .nav-links { display: flex; gap: 8px; margin-top: 14px; }
    .nav-btn {
      background: #334155;
      color: #f8fafc;
      text-decoration: none;
      padding: 8px 12px;
      border-radius: 6px;
      font-size: 12px;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .nav-btn:hover { background: #475569; }
  </style>
</head>
<body>
  <div class="header-bar">
    <div>
      <h1 style="font-size: 18px; font-weight: 800;">⚡ HyperAgent Live Preview Engine</h1>
      <span style="font-size: 12px; color: var(--text-sub);">실시간 구동 포트: <strong>http://localhost:${port}</strong></span>
    </div>
    <div class="badge">🟢 Live Server Running</div>
  </div>

  <div class="container">
    <!-- Interactive Web App -->
    <div class="card">
      <h2>🧮 ${isCalc ? '공학용 계산기 클라이언트 (EgovCalculator)' : '전자정부 대화형 서비스'}</h2>
      <div id="calcDisplay" class="display">0</div>
      <div class="keypad">
        <button class="key clear" onclick="clearCalc()">C</button>
        <button class="key op" onclick="press('(')">(</button>
        <button class="key op" onclick="press(')')">)</button>
        <button class="key op" onclick="press('/')">÷</button>

        <button class="key" onclick="press('7')">7</button>
        <button class="key" onclick="press('8')">8</button>
        <button class="key" onclick="press('9')">9</button>
        <button class="key op" onclick="press('*')">×</button>

        <button class="key" onclick="press('4')">4</button>
        <button class="key" onclick="press('5')">5</button>
        <button class="key" onclick="press('6')">6</button>
        <button class="key op" onclick="press('-')">-</button>

        <button class="key" onclick="press('1')">1</button>
        <button class="key" onclick="press('2')">2</button>
        <button class="key" onclick="press('3')">3</button>
        <button class="key op" onclick="press('+')">+</button>

        <button class="key" onclick="press('0')">0</button>
        <button class="key" onclick="press('.')">.</button>
        <button class="key equal" onclick="calculateServer()">= REST 연산 실행</button>
      </div>

      <div class="nav-links">
        <a class="nav-btn" href="/swagger-ui.html" target="_blank">📑 Swagger 명세서</a>
        <a class="nav-btn" href="/actuator/health" target="_blank">🩺 Health Check</a>
      </div>
    </div>

    <!-- Live REST API Logger -->
    <div class="card">
      <h2>📡 실시간 Spring Boot REST 통신 로그</h2>
      <div id="apiLog" class="api-log">// 서버가 로컬 포트 ${port}에서 정상 시작되었습니다.
// 계산기 버튼을 누르면 POST /api/v1/calculator/calculate 엔드포인트를 실시간 호출합니다.
</div>
    </div>
  </div>

  <script>
    let expr = '';
    const display = document.getElementById('calcDisplay');
    const logBox = document.getElementById('apiLog');

    function log(msg) {
      logBox.innerText += '\\n' + msg;
      logBox.scrollTop = logBox.scrollHeight;
    }

    function press(val) {
      if (expr === '0') expr = '';
      expr += val;
      display.innerText = expr;
    }

    function clearCalc() {
      expr = '';
      display.innerText = '0';
    }

    async function calculateServer() {
      if (!expr) return;
      log('>> POST /api/v1/calculator/calculate: ' + JSON.stringify({ expression: expr }));
      try {
        const res = await fetch('/api/v1/calculator/calculate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ expression: expr })
        });
        const data = await res.json();
        log('<< HTTP 200 OK: ' + JSON.stringify(data, null, 2));
        display.innerText = data.result;
        expr = String(data.result);
      } catch (err) {
        log('<< ERROR: ' + err.message);
      }
    }
  </script>
</body>
</html>`;
    }

    _generateSwaggerHtml(serviceType, port) {
        return `<!DOCTYPE html>
<html>
<head>
  <title>Swagger UI - eGovFrame MSA REST API</title>
  <meta charset="utf-8"/>
  <style>
    body { font-family: sans-serif; background: #0f172a; color: #f8fafc; padding: 24px; }
    .box { background: #1e293b; border-radius: 8px; padding: 20px; max-width: 800px; margin: 0 auto; }
    .ep { background: #334155; padding: 12px; border-radius: 6px; margin: 8px 0; display: flex; align-items: center; gap: 12px; }
    .badge { background: #0284c7; padding: 4px 8px; border-radius: 4px; font-weight: bold; font-size: 12px; }
    .badge.post { background: #059669; }
    code { font-family: monospace; color: #38bdf8; }
  </style>
</head>
<body>
  <div class="box">
    <h1>📑 OpenAPI 3.0 명세서 (${serviceType.toUpperCase()} Service)</h1>
    <p style="color:#94a3b8; margin-bottom: 16px;">Springdoc-OpenAPI 규격 전자정부 표준 RESTful 엔드포인트 명세</p>
    
    <div class="ep">
      <span class="badge post">POST</span>
      <code>/api/v1/calculator/calculate</code>
      <span>공학용 계산 연산 수행 및 DTO 반환</span>
    </div>
    <div class="ep">
      <span class="badge">GET</span>
      <code>/api/v1/calculator/{id}</code>
      <span>연산 이력 단건 조회</span>
    </div>
    <div class="ep">
      <span class="badge">GET</span>
      <code>/actuator/health</code>
      <span>Spring Boot 마이크로서비스 헬스체크</span>
    </div>
    <p style="margin-top: 16px;"><a href="/" style="color:#38bdf8;">← 웹 UI로 돌아가기</a></p>
  </div>
</body>
</html>`;
    }
}

let defaultRunner = null;
function getLocalServerRunner(workspaceRoot) {
    if (!defaultRunner || defaultRunner.workspaceRoot !== workspaceRoot) {
        defaultRunner = new LocalServerRunner(workspaceRoot);
    }
    return defaultRunner;
}

module.exports = {
    LocalServerRunner,
    getLocalServerRunner
};

