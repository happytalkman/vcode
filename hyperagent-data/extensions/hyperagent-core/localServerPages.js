/**
 * 로컬 실행 서버(localServerRunner)가 내주는 HTML 화면: AI 코딩 스튜디오와 Swagger 풍 API 문서.
 * 상태가 없는 템플릿이라 서버 코드와 떼어 두었다 (meta 는 introspectWorkspace() 결과, port 는 서버 포트).
 */
'use strict';

function codingStudioHtml(meta, port) {
        const initialMetaJson = JSON.stringify(meta).replace(/</g, '\\u003c');
        return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>⚡ HyperAgent AI Coding Engine & Dynamic Live Studio (Port ${port})</title>
  <script src="/sdk/base44-sdk.js"></script>
  <style>
    :root {
      --bg: #0f172a;
      --card-bg: rgba(30, 41, 59, 0.85);
      --border: rgba(255, 255, 255, 0.12);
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
      padding: 20px 16px;
    }
    .header-bar {
      width: 100%;
      max-width: 1180px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: var(--card-bg);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 14px 20px;
      margin-bottom: 20px;
    }
    .badge {
      background: rgba(16, 185, 129, 0.2);
      color: #34d399;
      padding: 5px 12px;
      border-radius: 20px;
      font-size: 12px;
      font-weight: 700;
      border: 1px solid rgba(16, 185, 129, 0.35);
    }
    .container {
      width: 100%;
      max-width: 1180px;
      display: grid;
      grid-template-columns: 1.05fr 0.95fr;
      gap: 20px;
    }
    @media (max-width: 900px) { .container { grid-template-columns: 1fr; } }
    .card {
      background: var(--card-bg);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 20px;
      box-shadow: 0 10px 25px rgba(0,0,0,0.4);
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    h2 { font-size: 16px; color: var(--primary); display: flex; align-items: center; gap: 8px; }
    label { font-size: 12px; color: var(--text-sub); font-weight: 600; display: block; margin-bottom: 4px; }
    input, select, textarea {
      width: 100%;
      background: #020617;
      border: 1px solid #334155;
      color: var(--text);
      border-radius: 8px;
      padding: 10px 12px;
      font-size: 13px;
    }
    textarea { min-height: 84px; font-family: Consolas, monospace; resize: vertical; }
    .row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .btn-row { display: flex; flex-wrap: wrap; gap: 8px; }
    button.btn {
      background: #0284c7;
      color: white;
      border: none;
      padding: 10px 14px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
      transition: background 0.15s;
    }
    button.btn:hover { background: #0369a1; }
    button.btn.accent { background: #059669; }
    button.btn.accent:hover { background: #10b981; }
    button.btn.secondary { background: #334155; }
    button.btn.secondary:hover { background: #475569; }
    .ep-list {
      max-height: 170px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .ep-item {
      background: #020617;
      border: 1px solid #334155;
      border-radius: 6px;
      padding: 8px 10px;
      font-size: 12px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      cursor: pointer;
    }
    .ep-item:hover { border-color: var(--primary); }
    .method-tag {
      font-weight: 800;
      font-size: 11px;
      padding: 2px 6px;
      border-radius: 4px;
      background: #0369a1;
      color: #fff;
      margin-right: 8px;
    }
    .method-tag.POST { background: #059669; }
    .method-tag.DELETE { background: #be123c; }
    .api-log {
      background: #020617;
      border: 1px solid #334155;
      border-radius: 8px;
      padding: 12px;
      font-family: Consolas, monospace;
      font-size: 12px;
      color: #cbd5e1;
      height: 250px;
      overflow-y: auto;
      white-space: pre-wrap;
    }
    .nav-links { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
    .nav-btn {
      background: #334155;
      color: #f8fafc;
      text-decoration: none;
      padding: 7px 12px;
      border-radius: 6px;
      font-size: 12px;
      font-weight: 600;
    }
    .nav-btn:hover { background: #475569; }
  </style>
</head>
<body>
  <div class="header-bar">
    <div>
      <h1 style="font-size: 18px; font-weight: 800;">⚡ HyperAgent AI Coding Engine & Dynamic Live Studio</h1>
      <span style="font-size: 12px; color: var(--text-sub);">사용자 요구사항 기반 실시간 코드 생성 · 동적 REST API · 온톨로지 통합 서버 (Port <strong>${port}</strong>)</span>
    </div>
    <div class="badge">🟢 Coding Engine Active</div>
  </div>

  <div class="container">
    <!-- Left Pane: On-Demand AI Coding Engine -->
    <div class="card">
      <h2>🤖 사용자 요구사항 AI 코딩 엔진 (Prompt-to-Code)</h2>
      <div>
        <label>자연어 코딩 지시사항 (원하는 기능, API, 화면, 파일 수정을 자유롭게 입력하세요)</label>
        <textarea id="codingPrompt" placeholder="예: 재고관리(Inventory) 클라우드 MSA 마이크로서비스를 생성해줘 / 또는: order-service.js 파일을 만들어서 주문 처리 함수를 작성해줘"></textarea>
      </div>
      <div class="row">
        <div>
          <label>도메인명 (PascalCase, 스캐폴딩 시 사용)</label>
          <input id="domainNameInput" type="text" value="${meta.primaryDomain || 'CustomOrder'}" placeholder="예: Inventory, Payment, Board" />
        </div>
        <div>
          <label>한글 서비스명</label>
          <input id="koreanTitleInput" type="text" value="맞춤형업무서비스" placeholder="예: 실시간재고관리, 통합결제" />
        </div>
      </div>
      <div>
        <label>데이터 스키마 컬럼 정의 (필드명:타입:설명)</label>
        <input id="columnsInput" type="text" value="itemId:String:항목ID, itemName:String:항목명, quantity:int:수량, statusCd:String:상태코드" />
      </div>
      <div class="btn-row">
        <button class="btn accent" onclick="runEgovVibeFullStack()">✨ eGov-Vibe 원프롬프트 풀스택 + KRDS 앱 생성</button>
        <button class="btn" onclick="runCodingEngine('prompt')">⚡ AI 자율 코딩 실행</button>
        <button class="btn" onclick="runCodingEngine('egov-msa')">☁️ 클라우드 MSA 14종 생성</button>
        <button class="btn" onclick="runCodingEngine('egov-crud')">🏛️ 표준 CRUD 9종 생성</button>
        <button class="btn secondary" onclick="refreshWorkspace()">🔄 워크스페이스 재스캔</button>
      </div>

      <h2 style="margin-top: 6px;">📂 워크스페이스에서 자동 감지된 REST 엔드포인트 (<span id="epCount">${meta.endpoints.length}</span>개)</h2>
      <div id="endpointList" class="ep-list"></div>

      <div class="nav-links">
        <a class="nav-btn" href="/voice" target="_blank" style="border-color:#a855f7;color:#e9d5ff;">🎙️ Sesame CSM 음성 대화형 바이브코딩 스튜디오</a>
        <a class="nav-btn" href="/pmo" target="_blank">📘 PMO 5대 산출물 마스터북 & 데모</a>
        <a class="nav-btn" href="/vibe/PolicyFundApply" target="_blank">🏛️ eGov-Vibe KRDS 라이브 앱 열기</a>
        <a class="nav-btn" href="/ontology" target="_blank">🌐 Palantir 3계층 온톨로지 뷰어</a>
        <a class="nav-btn" href="/swagger-ui.html" target="_blank">📑 동적 OpenAPI 3.0 명세서</a>
        <a class="nav-btn" href="/sdk/base44-sdk.js" target="_blank">🧱 Base44 Client SDK (/sdk/base44-sdk.js)</a>
        <a class="nav-btn" href="/actuator/health" target="_blank">🩺 Actuator Health</a>
      </div>

      <h2 style="margin-top: 10px;">🧱 Base44 Full-Stack BaaS 라이브 워크벤치 (Entities + RLS + SDK + Serverless)</h2>
      <div class="row">
        <div>
          <label>Base44 엔티티명 (entities/*.json)</label>
          <input id="b44EntityName" type="text" value="${meta.primaryDomain || 'Order'}" />
        </div>
        <div>
          <label>서버리스 함수명 (functions/*.js)</label>
          <input id="b44FnName" type="text" value="calculateTax" />
        </div>
      </div>
      <div class="btn-row">
        <button class="btn accent" onclick="testBase44EntitySdk()">📦 SDK 엔티티 생성 & 조회</button>
        <button class="btn" onclick="testBase44InvokeLlm()">🤖 Core.InvokeLLM (JSON 스키마)</button>
        <button class="btn" onclick="testBase44ServerlessFn()">⚡ 서버리스 함수 생성 & 호출</button>
        <button class="btn secondary" onclick="testBase44SyncAndHeal()">🩹 eGov 동기화 & 스키마 자가치유</button>
      </div>
    </div>

    <!-- Right Pane: Dynamic REST API Tester & Live Execution Console -->
    <div class="card">
      <h2>🚀 동적 REST API & 비즈니스 로직 실시간 테스트 워크벤치</h2>
      <div class="row" style="grid-template-columns: 110px 1fr;">
        <div>
          <label>HTTP Method</label>
          <select id="reqMethod">
            <option value="POST">POST</option>
            <option value="GET">GET</option>
            <option value="PUT">PUT</option>
            <option value="DELETE">DELETE</option>
          </select>
        </div>
        <div>
          <label>엔드포인트 경로 (클릭 또는 직접 입력)</label>
          <input id="reqPath" type="text" value="/api/v1/${(meta.primaryDomain || 'custom').toLowerCase()}" />
        </div>
      </div>
      <div>
        <label>요청 JSON 페이로드 (도메인 데이터 또는 수식/파라미터)</label>
        <textarea id="reqBody">{
  "title": "사용자 요구사항 기반 동적 데이터 테스트",
  "status": "ACTIVE"
}</textarea>
      </div>
      <div class="btn-row">
        <button class="btn accent" onclick="sendDynamicApiRequest()">▶ API 요청 전송</button>
        <button class="btn secondary" onclick="clearLog()">🧹 로그 지우기</button>
      </div>

      <h2>📡 코딩 엔진 & 실시간 API 실행 로그</h2>
      <div id="apiLog" class="api-log">// HyperAgent 동적 코딩 엔진이 포트 ${port}에서 준비되었습니다.
// 좌측에서 자연어로 코딩을 지시하거나, 감지된 엔드포인트를 클릭해 즉시 호출해 보세요.</div>
    </div>
  </div>

  <script>
    let workspaceMeta = ${initialMetaJson};
    const logBox = document.getElementById('apiLog');

    function log(msg) {
      logBox.innerText += '\\n' + msg;
      logBox.scrollTop = logBox.scrollHeight;
    }

    function clearLog() {
      logBox.innerText = '// 로그가 초기화되었습니다.';
    }

    function renderEndpoints() {
      const container = document.getElementById('endpointList');
      const countEl = document.getElementById('epCount');
      const eps = workspaceMeta.endpoints || [];
      countEl.innerText = eps.length;
      if (eps.length === 0) {
        container.innerHTML = '<div style="font-size:12px;color:#94a3b8;padding:8px;">감지된 컨트롤러가 없습니다. 위 코딩 엔진으로 새 서비스를 생성하거나 임의의 /api/v1/&lt;도메인&gt; 경로로 호출하세요.</div>';
        return;
      }
      container.innerHTML = eps.map(ep => \`
        <div class="ep-item" onclick="selectEndpoint('\${ep.method}', '\${ep.path}')">
          <div><span class="method-tag \${ep.method}">\${ep.method}</span><code>\${ep.path}</code></div>
          <span style="color:#94a3b8;font-size:11px;">\${ep.sourceFile.split('/').pop()}</span>
        </div>
      \`).join('');
    }

    function selectEndpoint(method, pathStr) {
      document.getElementById('reqMethod').value = method;
      document.getElementById('reqPath').value = pathStr.replace(/\\{[^}]+\\}/g, '1');
    }

    async function refreshWorkspace() {
      const res = await fetch('/api/v1/coding-engine/workspace');
      const data = await res.json();
      if (data.workspace) {
        workspaceMeta = data.workspace;
        renderEndpoints();
        log('🔄 워크스페이스 컨트롤러/엔드포인트 재스캔 완료 (' + workspaceMeta.endpoints.length + '개 엔드포인트)');
      }
    }

    async function runCodingEngine(actionType) {
      const prompt = document.getElementById('codingPrompt').value;
      const domainName = document.getElementById('domainNameInput').value || 'CustomService';
      const koreanTitle = document.getElementById('koreanTitleInput').value || domainName;
      const columns = document.getElementById('columnsInput').value;

      log('>> [AI Coding Engine 실행 요청] Mode=' + actionType + ', Domain=' + domainName);
      try {
        const res = await fetch('/api/v1/coding-engine/execute', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ actionType, prompt, domainName, koreanTitle, columns })
        });
        const data = await res.json();
        log('<< [AI Coding Engine 완료]:\\n' + (data.reply || JSON.stringify(data, null, 2)));
        if (data.workspace) {
          workspaceMeta = data.workspace;
          renderEndpoints();
        }
      } catch (err) {
        log('<< [ERROR]: ' + err.message);
      }
    }

    async function sendDynamicApiRequest() {
      const method = document.getElementById('reqMethod').value;
      const targetPath = document.getElementById('reqPath').value || '/api/v1/custom';
      const rawBody = document.getElementById('reqBody').value;

      log('>> ' + method + ' ' + targetPath);
      try {
        const opts = { method, headers: { 'Content-Type': 'application/json' } };
        if (method !== 'GET' && method !== 'DELETE') {
          opts.body = rawBody;
        }
        const res = await fetch(targetPath, opts);
        const data = await res.json();
        log('<< HTTP ' + res.status + ':\\n' + JSON.stringify(data, null, 2));
      } catch (err) {
        log('<< ERROR: ' + err.message);
      }
    }

    async function testBase44EntitySdk() {
      const entityName = (document.getElementById('b44EntityName').value || 'Order').trim();
      log('>> [Base44 SDK] base44.entities.' + entityName + '.create(...) & .list() 실행');
      try {
        await fetch('/api/v1/base44/entities', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: entityName,
            properties: {
              title: { type: 'string', description: '제목' },
              amount: { type: 'number', description: '금액' },
              status: { type: 'string', description: '상태' }
            }
          })
        });
        const created = await window.base44.entities[entityName].create({
          title: entityName + ' 샘플 레코드',
          amount: 125000,
          status: 'ACTIVE'
        });
        const list = await window.base44.entities[entityName].list('-created_date', 10);
        log('<< [Base44 SDK 완료] 생성된 ID=' + created.id + ', 전체 레코드 수=' + list.length + '\\n' + JSON.stringify(created, null, 2));
      } catch (err) {
        log('<< [Base44 SDK 오류]: ' + err.message);
      }
    }

    async function testBase44InvokeLlm() {
      log('>> [Base44 Core.InvokeLLM] 정형 JSON 스키마 추론 요청');
      try {
        const res = await window.base44.integrations.Core.InvokeLLM({
          prompt: '현재 워크스페이스의 아키텍처 요약 및 품질 점수를 JSON 스키마에 맞춰 반환하세요.',
          response_json_schema: {
            type: 'object',
            properties: {
              summary: { type: 'string' },
              qualityScore: { type: 'number' },
              approved: { type: 'boolean' }
            }
          }
        });
        log('<< [Core.InvokeLLM 응답]:\\n' + JSON.stringify(res, null, 2));
      } catch (err) {
        log('<< [Core.InvokeLLM 오류]: ' + err.message);
      }
    }

    async function testBase44ServerlessFn() {
      const fnName = (document.getElementById('b44FnName').value || 'calculateTax').trim();
      log('>> [Base44 Serverless] functions/' + fnName + '.js 생성 및 즉시 호출');
      try {
        await fetch('/api/v1/functions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: fnName })
        });
        const res = await window.base44.functions.invoke(fnName, { amount: 250000, currency: 'KRW' });
        log('<< [Base44 Serverless 응답]:\\n' + JSON.stringify(res, null, 2));
      } catch (err) {
        log('<< [Base44 Serverless 오류]: ' + err.message);
      }
    }

    async function runEgovVibeFullStack() {
      const prompt = document.getElementById('codingPrompt').value;
      const domainName = document.getElementById('domainNameInput').value || 'PolicyFundApply';
      const koreanTitle = document.getElementById('koreanTitleInput').value || '소상공인 정책자금 신청·심사';
      const columns = document.getElementById('columnsInput').value;
      log('>> [eGov-Vibe 6대 풀스택 컴파일러 실행] Domain=' + domainName + ' (' + koreanTitle + ')');
      try {
        const res = await fetch('/api/v1/vibe/compile', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt, domainName, koreanTitle, columns })
        });
        const out = await res.json();
        log('<< [eGov-Vibe 컴파일 완료]\\n- KRDS 라이브 앱: ' + out.krdsAppUrl + '\\n- 시드 데이터: ' + out.seededCount + '건\\n- 가드레일: ' + (out.guardrail ? out.guardrail.badgeText : '') + '\\n- SI 산출물: ' + (out.deliverables ? out.deliverables.deliverableFile : ''));
        await refreshWorkspace();
        window.open(out.krdsAppUrl, '_blank');
      } catch (err) {
        log('<< [eGov-Vibe 오류]: ' + err.message);
      }
    }

    async function testBase44SyncAndHeal() {
      log('>> [Base44 Sync & Contract Healer] eGov 스키마 동기화 및 계약 검증 실행');
      try {
        const syncRes = await fetch('/api/v1/base44/sync-schema', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).then(r => r.json());
        const healRes = await fetch('/api/v1/base44/validate-contracts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ autoHeal: true }) }).then(r => r.json());
        log('<< [Base44 Sync & Healer 완료]:\\n' + JSON.stringify({ sync: syncRes, contracts: healRes }, null, 2));
      } catch (err) {
        log('<< [Base44 Sync 오류]: ' + err.message);
      }
    }

    renderEndpoints();
  </script>
</body>
</html>`;
}

function swaggerHtml(meta, port) {
        const epRows = (meta.endpoints.length > 0 ? meta.endpoints : [
            { method: 'POST', path: '/api/v1/coding-engine/execute', summary: '자연어 요구사항 기반 AI 자율 코딩 & 스캐폴딩 실행' },
            { method: 'GET', path: '/api/v1/coding-engine/workspace', summary: '현재 워크스페이스 컨트롤러/모델/엔드포인트 인트로스펙션' },
            { method: 'GET', path: '/actuator/health', summary: '마이크로서비스 상태 점검 (Health Check)' }
        ]).map(ep => `
    <div class="ep">
      <span class="badge ${ep.method.toLowerCase()}">${ep.method}</span>
      <code>${ep.path}</code>
      <span>${ep.summary || ''}</span>
    </div>`).join('\n');

        return `<!DOCTYPE html>
<html>
<head>
  <title>Swagger UI - Dynamic OpenAPI 3.0 Specification</title>
  <meta charset="utf-8"/>
  <style>
    body { font-family: sans-serif; background: #0f172a; color: #f8fafc; padding: 24px; }
    .box { background: #1e293b; border-radius: 8px; padding: 20px; max-width: 900px; margin: 0 auto; }
    .ep { background: #334155; padding: 12px; border-radius: 6px; margin: 8px 0; display: flex; align-items: center; gap: 12px; }
    .badge { background: #0284c7; padding: 4px 8px; border-radius: 4px; font-weight: bold; font-size: 12px; min-width: 60px; text-align: center; }
    .badge.post { background: #059669; }
    .badge.put { background: #d97706; }
    .badge.delete { background: #be123c; }
    code { font-family: monospace; color: #38bdf8; font-size: 14px; }
  </style>
</head>
<body>
  <div class="box">
    <h1>📑 OpenAPI 3.0 명세서 (${meta.primaryDomain} & Dynamic Workspace API)</h1>
    <p style="color:#94a3b8; margin-bottom: 16px;">워크스페이스 소스코드 및 컨트롤러에서 실시간 추출된 동적 RESTful 엔드포인트 명세 (총 ${meta.endpoints.length}개)</p>
    ${epRows}
    <p style="margin-top: 16px;"><a href="/" style="color:#38bdf8;">← AI 코딩 스튜디오로 돌아가기</a></p>
  </div>
</body>
</html>`;
}

module.exports = { codingStudioHtml, swaggerHtml };
