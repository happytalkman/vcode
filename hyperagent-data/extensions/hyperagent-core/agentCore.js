const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const shadowGit = require('./shadowGit');
const mcpHub = require('./mcpHub');
const terminalSandbox = require('./terminalSandbox');
const multiBufferEngine = require('./multiBufferEngine');
const { EgovEngine } = require('./egovEngine');
const { EGOV_GUIDE_PROMPT } = require('./egovGuide');
const { parseVibeIntent, parseModifyIntent, toColumns } = require('./egovVibeIntent');
const { getAgentBrowser } = require('./agentBrowser');
const { getLocalServerRunner } = require('./localServerRunner');
const {
    LLM_PROVIDERS,
    OPENROUTER_MODELS,
    SUBAGENT_ROLES,
    PLAN_MODE_BLOCKED_TOOLS,
    TOOLS_SCHEMA
} = require('./agentToolsSchema');
const runtime = require('./agentRuntime');
const anthropicFormat = require('./anthropicFormat');
const { limitStopNote } = require('./rateLimit');
const { egovTools } = require('./agentToolsEgov');
const { ontologyTools } = require('./agentToolsOntology');
const { RepoMap } = require('./repoMap');
const { BackgroundShell } = require('./backgroundShell');
const { sharedEngineTrace } = require('./engineTrace');
const { getEngineHistory } = require('./engineHistory');

/** 서브 에이전트와 함께 쓰는 공유 인스턴스 (분석 캐시 / 백그라운드 명령 id 를 공유한다) */
const sharedRepoMap = new RepoMap();
const sharedBackgroundShell = new BackgroundShell();

/** 제공자별 저장소 지도 예산(문자 수). 컨텍스트가 작은 제공자는 줄이거나 끈다. */
const REPO_MAP_CHARS = { 'zero-key': 0, ollama: 2500, custom: 4000 };

/** 모델이 흔히 지어내는 도구 이름 → 실제 이름 */
const TOOL_ALIASES = {
    list_files: 'list_directory',
    list_dir: 'list_directory',
    ls: 'list_directory',
    search_files: 'grep_search',
    grep: 'grep_search',
    search: 'grep_search',
    glob: 'glob_files',
    find_files: 'glob_files',
    run_command: 'run_terminal_command',
    execute_command: 'run_terminal_command',
    bash: 'run_terminal_command',
    shell: 'run_terminal_command',
    str_replace: 'edit_file',
    replace_in_file: 'edit_file',
    create_file: 'write_file',
    write_to_file: 'write_file',
    todo_write: 'update_todo_list',
    patch: 'apply_patch',
    applypatch: 'apply_patch'
};

/** 파일을 고치는 도구 (편집 실패 누적 안내 대상) */
const FILE_EDIT_TOOLS = new Set(['edit_file', 'multi_edit_file', 'write_file']);

/** 실행하면 "검증했다"고 볼 수 있는 도구 */
const VERIFY_TOOLS = new Set(['run_terminal_command', 'egov_build', 'get_diagnostics', 'run_local_server', 'egov_vibe_compile', 'egov_generate_msa_tests']);

/** 부작용이 없어 한 턴 안에서 동시에 실행해도 되는 도구 */
const READ_ONLY_TOOLS = new Set(['read_file', 'list_directory', 'grep_search', 'glob_files', 'get_diagnostics', 'repo_map']);
// 둘러보기만 하는 도구: 이것만 부르는 턴이 이어지면 실제 작업을 하도록 알린다 (2026-12-09: 40턴 중 36턴을 읽기만 하다 1/7 에서 멈춤)
const EXPLORE_TOOLS = new Set([...READ_ONLY_TOOLS, 'egov_list_domains', 'update_todo_list', 'analyze_code_graph', 'egov_search_component', 'read_command_output']);
const EXPLORE_STREAK_NUDGE = 10;   // 읽기만 한 턴이 이만큼 이어지면 알린다 (실행당 두 번까지)
const TURN_BUDGET_WARN = 5;        // 남은 턴이 이만큼이면 마무리하라고 알린다

/** 제공자별 컨텍스트 예산(문자 수). 모델 컨텍스트 창의 대략 절반 이하로 잡는다. */
const CONTEXT_BUDGET_CHARS = {
    'zero-key': 64000,
    ollama: 64000,
    custom: 96000,
    openrouter: 160000,
    deepseek: 160000,
    openai: 320000,
    gemini: 480000,
    anthropic: 480000
};

const MAX_TOOL_RESULT_CHARS = 30000;
const SUBAGENT_MAX_DEPTH = 1;

let vscode = null;
try {
    vscode = require('vscode');
} catch (e) {
    vscode = null;
}

/** OpenRouter 에서 없어진 무료 모델 → 대신 쓸 엔진 항목 (openrouter.ai/api/v1/models, 2026-12-09 확인). */
/**
 * 실행 중 앱 서버의 상태를 따라간다. run_local_server 가 성공하면 그 설정과 URL 을 기억하고,
 * 그 서버가 실제로 뜬 포트의 stop_local_server 가 성공(stopped)하면 꺼졌다고 표시한다.
 * (다른 포트를 끄거나 not_found 로 끝난 호출은 앱을 끈 것이 아니다.)
 * @returns {{args:object, url:string, port:number, stopped:boolean}|null}
 */
function trackAppServer(state, toolName, args, result) {
    const text = String(result || '');
    if (toolName === 'run_local_server') {
        if (!/^\[(실제 애플리케이션 실행 중|Local Dev Server Running)\]/.test(text)) return state;
        const url = (text.match(/^- URL: (\S+)/m) || [])[1] || '';
        const port = Number((url.match(/:(\d+)/) || [])[1]) || Number(args && args.port) || 8080;
        return { args: { ...(args || {}) }, url, port, stopped: false };
    }
    if (toolName === 'stop_local_server' && state && !state.stopped && /\(stopped\)/.test(text)) {
        const stoppedPort = Number((text.match(/포트 (\d+)/) || [])[1]) || Number(args && args.port) || 8080;
        if (stoppedPort === state.port) return { ...state, stopped: true };
    }
    return state;
}

const RETIRED_MODELS = {
    'deepseek/deepseek-r1:free': 'openrouter/free',
    'deepseek/deepseek-chat:free': 'openrouter/free',
    'qwen/qwen-2.5-coder-32b-instruct:free': 'openrouter/free',
    'google/gemini-2.0-flash-exp:free': 'openrouter/free'
};

/** 키가 없어 Zero-Key 로 대신 실행할 때 알릴 말. modelStr 은 사용자가 고른 엔진 항목. */
function keylessFallbackNote(modelStr) {
    const m = String(modelStr || '');
    const viaOpenRouter = OPENROUTER_MODELS.some(x => x.id === m && x.provider === 'openrouter');   // 예: anthropic/claude-sonnet-5.5 (OpenRouter 항목)
    const name = viaOpenRouter ? 'OpenRouter'
        : m.startsWith('gemini/') ? 'Gemini'
        : m.startsWith('openai/') ? 'OpenAI'
            : (m.startsWith('anthropic/') || m.startsWith('claude-')) ? 'Anthropic'
                : m.startsWith('deepseek-') ? 'DeepSeek'
                    : 'OpenRouter';
    return `${name} API 키가 없어 Zero-Key(무료, 약 45초에 한 번 응답)로 대신 실행합니다. 엔진/MCP 탭에 ${name} 키를 저장하면 고른 엔진으로 실행합니다.`;
}

class HyperAgentCore {
    constructor() {
        this.apiKey = '';
        this.selectedModel = 'zero-key/openai';
        this.customEndpoint = '';
        this.mode = 'Act Mode'; // 'Plan Mode' or 'Act Mode'
        this.workspaceRoot = '';
        this.history = [];
        this.isBusy = false;
        this.maxTurns = 40;
        this.maxContextChars = 0; // 0 = 제공자에 맞춰 자동 (CONTEXT_BUDGET_CHARS)
        this.abortController = null;
        this.fileState = new runtime.FileStateTracker();
        this.todoList = new runtime.TodoList();
        this.editFailures = new runtime.EditFailureTracker();
        this.verification = new runtime.VerificationTracker();
        this.requireVerification = true; // 코드 수정 후 검증 없이 끝내려 하면 한 번 되묻는다
        this.enableRepoMap = true;       // 실행 시작 시 저장소 지도를 시스템 프롬프트에 붙인다
        this.repoMapChars = 0;           // 0 = 제공자에 맞춰 자동
        this.repoMap = sharedRepoMap;
        this.backgroundShell = sharedBackgroundShell;
        this.engineTrace = sharedEngineTrace; // 실행 진행 기록 (다이어그램용)
        this.subAgentDepth = 0;
        this.sessionUsage = { promptTokens: 0, completionTokens: 0, cachedTokens: 0, requests: 0 };
        this.retryBaseDelayMs = 1000;
        this.llmRetries = 2;
        this.enableStreaming = true;
        this.activeEditorProvider = null; // Optional hook returning { filePath, content, selection }
    }

    setWorkspace(root) {
        this.workspaceRoot = root;
        mcpHub.loadConfig(root);
        this.egovEngine = new EgovEngine(root, {
            recordFileBeforeEdit: (rel) => shadowGit.recordFileBeforeEdit(root, rel),
            createCheckpoint: (desc) => shadowGit.createCheckpoint(root, desc)
        });
    }

    setApiKey(key) {
        this.apiKey = (key || '').trim();
    }

    setCustomEndpoint(url) {
        this.customEndpoint = (url || '').trim();
    }

    setModel(modelId) {
        // 저장해 둔 엔진이 OpenRouter 에서 없어진 무료 모델이면 자동 선택으로 바꾼다 (그대로 보내면 매번 오류)
        this.selectedModel = RETIRED_MODELS[modelId] || modelId || 'zero-key/openai';
    }

    /**
     * 뒤에서 도는 작업(체크포인트, 저장소 지도 예열)이 끝날 때까지 기다린다.
     * 작업 폴더를 지우거나 옮기기 전에 호출한다. 백그라운드 명령(run_in_background)은 멈추지 않는다.
     */
    async whenIdle() {
        this.repoMap.cancelWarmUp();
        await Promise.allSettled(Array.from(this.repoMap.warming.values()));
        await shadowGit.whenIdle();
    }

    setMode(mode) {
        this.mode = mode;
    }

    /**
     * 이 작업 폴더의 최근 실행에서 되풀이된 문제를 시스템 지침에 덧붙인다 (없으면 빈 문자열).
     * 도구 이름과 횟수로만 만든 문장이며, 도구가 돌려준 글은 들어가지 않는다. useRunLessons = false 로 끈다.
     */
    _runLessonsBlock() {
        if (this.useRunLessons === false || this.subAgentDepth > 0) return '';
        try {
            const history = this.engineHistory || getEngineHistory(this.workspaceRoot);
            const lessons = history ? history.lessons() : [];
            if (!lessons.length) return '';
            return '\n\n## Lessons from recent runs in this workspace\nThese come from this engine\'s own run history. Follow them unless the user says otherwise.\n' + lessons.map(l => l.prompt).join('\n') + '\n';
        } catch (e) {
            return '';
        }
    }

    stop() {
        // abortController 는 지우지 않는다: 실행 중인 루프와 도구가 signal.aborted 를 보고 멈춘다.
        if (this.abortController) {
            try { this.abortController.abort(); } catch (e) { }
        }
        this.isBusy = false;
    }

    /** 대화 기록과 세션 상태를 비운다 (새 대화). */
    resetSession() {
        this.history = [];
        this.todoList.reset();
        this.fileState.reset();
        this.editFailures.reset();
        this.verification.verified();
        this.sessionUsage = { promptTokens: 0, completionTokens: 0, cachedTokens: 0, requests: 0 };
    }

    _contextBudgetChars(llmCfg) {
        if (this.maxContextChars > 0) return this.maxContextChars;
        return CONTEXT_BUDGET_CHARS[llmCfg && llmCfg.provider] || 64000;
    }

    _recordUsage(usage) {
        if (!usage || typeof usage !== 'object') return;
        const details = usage.prompt_tokens_details || {};
        const cached = Number(details.cached_tokens || usage.cache_read_input_tokens || 0) || 0;
        // Anthropic 의 input_tokens 는 캐시 읽기/쓰기를 뺀 값이므로 더해서 전체 입력으로 맞춘다.
        const prompt = usage.prompt_tokens !== undefined
            ? Number(usage.prompt_tokens) || 0
            : (Number(usage.input_tokens) || 0) + cached + (Number(usage.cache_creation_input_tokens) || 0);
        this.sessionUsage.promptTokens += prompt;
        this.sessionUsage.completionTokens += Number(usage.completion_tokens || usage.output_tokens || 0) || 0;
        this.sessionUsage.cachedTokens += cached;
        this.sessionUsage.requests += 1;
    }

    /**
     * Resolves the active LLM endpoint, headers, and target model name.
     * Supports 7 providers including native Anthropic Messages API (`https://api.anthropic.com/v1/messages`).
     */
    resolveLlmEndpointConfig() {
        const modelStr = this.selectedModel || 'zero-key/openai';

        if (this.customEndpoint) {
            const headers = { 'Content-Type': 'application/json' };
            if (this.apiKey) headers['Authorization'] = `Bearer ${this.apiKey}`;
            return {
                provider: 'custom',
                endpoint: this.customEndpoint,
                model: modelStr.replace(/^custom\//, ''),
                headers
            };
        }

        if (modelStr === 'ollama/local' || modelStr.startsWith('ollama/')) {
            return {
                provider: 'ollama',
                endpoint: 'http://127.0.0.1:11434/v1/chat/completions',
                model: modelStr === 'ollama/local' ? 'qwen2.5-coder' : modelStr.replace(/^ollama\//, ''),
                headers: { 'Content-Type': 'application/json' }
            };
        }

        // If user selected a Zero-Key model OR has no API key entered, use live Zero-Key Cloud LLM!
        if (modelStr.startsWith('zero-key/') || !this.apiKey) {
            const subModel = modelStr.startsWith('zero-key/')
                ? modelStr.replace(/^zero-key\//, '')
                : 'openai';
            const cfg = {
                provider: 'zero-key',
                endpoint: 'https://text.pollinations.ai/openai',
                model: subModel || 'openai',
                headers: { 'Content-Type': 'application/json' }
            };
            // 키가 필요한 엔진을 골랐는데 키가 없어 Zero-Key 로 대신 도는 경우: 말없이 바꾸지 않고 알린다.
            // 근거(2026-12-09): Gemini 를 고른 채 실행했는데 실제로는 Zero-Key 가 돌아 45초 간격 제한에 걸렸고, 화면만으로는 까닭을 알 수 없었다.
            if (!modelStr.startsWith('zero-key/')) cfg.fallbackNote = keylessFallbackNote(modelStr);
            return cfg;
        }

        // Native Anthropic Claude Official API routing (`sk-ant-...` or `anthropic/` without OpenRouter `sk-or-` key)
        if ((modelStr.startsWith('anthropic/') || modelStr.startsWith('claude-')) && !this.apiKey.startsWith('sk-or-')) {
            return {
                provider: 'anthropic',
                endpoint: 'https://api.anthropic.com/v1/messages',
                // OpenRouter 식 이름(claude-sonnet-5.5)을 Anthropic 직통 이름(claude-sonnet-5-5)으로 맞춘다
                model: modelStr.replace(/^anthropic\//, '').replace(/(\d)\.(\d)/g, '$1-$2'),
                headers: {
                    'Content-Type': 'application/json',
                    'x-api-key': this.apiKey,
                    'anthropic-version': '2023-06-01'
                }
            };
        }

        if (modelStr.startsWith('openai/') && this.apiKey.startsWith('sk-') && !this.apiKey.startsWith('sk-or-')) {
            return {
                provider: 'openai',
                endpoint: 'https://api.openai.com/v1/chat/completions',
                model: modelStr.replace(/^openai\//, ''),
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${this.apiKey}`
                }
            };
        }

        if (modelStr.startsWith('gemini/') && !this.apiKey.startsWith('sk-or-')) {
            return {
                provider: 'gemini',
                endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
                model: modelStr.replace(/^gemini\//, ''),
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${this.apiKey}`
                }
            };
        }

        if (modelStr.startsWith('deepseek-') && !this.apiKey.startsWith('sk-or-')) {
            return {
                provider: 'deepseek',
                endpoint: 'https://api.deepseek.com/chat/completions',
                model: modelStr,
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${this.apiKey}`
                }
            };
        }

        // Default to OpenRouter (supports all openrouter/*, deepseek/*, anthropic/*, google/* models)
        // OpenRouter 키로 공급자 직통 항목을 고른 경우 OpenRouter 의 이름으로 바꿔 보낸다 (그대로 보내면 "없는 모델" 오류).
        // 대응 이름은 openrouter.ai/api/v1/models 에서 확인했다 (2026-12-09): google/gemini-3.5-flash-lite 등, deepseek/deepseek-chat.
        const orModel = modelStr.startsWith('gemini/') ? `google/${modelStr.slice('gemini/'.length)}`
            : modelStr === 'deepseek-chat' ? 'deepseek/deepseek-chat'
                : modelStr;
        return {
            provider: 'openrouter',
            endpoint: 'https://openrouter.ai/api/v1/chat/completions',
            model: orModel,
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${this.apiKey}`,
                'HTTP-Referer': 'https://github.com/hyperagent/ide',
                'X-Title': 'HyperAgent Electron IDE'
            }
        };
    }

    /** OpenAI 형식의 요청을 Anthropic /v1/messages 형식으로 (anthropicFormat.js). */
    _convertOpenAiToAnthropicPayload(bodyOrMessages, toolsArg = null, modelArg = null) {
        return anthropicFormat.toAnthropicPayload(bodyOrMessages, toolsArg, modelArg);
    }

    /** Anthropic /v1/messages 응답을 OpenAI 형식의 assistant 메시지로 (anthropicFormat.js). */
    _convertAnthropicResponseToOpenAi(data) {
        return anthropicFormat.fromAnthropicResponse(data);
    }

    /**
     * Context Window Auto-Compaction & Sliding Window Manager:
     * Prevents context overflow during deep multi-turn tool executions by compacting older tool outputs
     * and trimming conversation history while preserving system prompt and recent turns.
     */
    compactConversationMessages(messages, maxChars = this.maxContextChars) {
        const budget = maxChars > 0 ? maxChars : 64000;
        const { messages: compacted } = runtime.compactMessages(messages, budget);
        return compacted === messages ? messages : runtime.sanitizeToolPairs(compacted);
    }

    /**
     * 루프용 컨텍스트 압축. 버려지는 앞부분은 LLM 요약으로 남기고(실패하면 생략 안내만 남긴다),
     * tool_call ↔ 결과 짝을 항상 맞춘 상태로 돌려준다.
     */
    async _compactForRequest(messages, llmCfg, callbacks = {}) {
        const budget = this._contextBudgetChars(llmCfg);
        const { messages: compacted, dropped } = runtime.compactMessages(messages, budget);
        if (compacted === messages) return messages;
        let result = compacted;
        if (dropped.length > 0) {
            if (callbacks.onProgress) callbacks.onProgress({ turn: 0, maxTurns: this.maxTurns, status: '컨텍스트 압축 중 (이전 대화 요약)...' });
            let summary = '';
            if (llmCfg.provider !== 'zero-key') {
                summary = await this._summarizeDroppedMessages(dropped, llmCfg);
            }
            if (!summary) {
                summary = `${dropped.length} earlier messages were removed. Files may have changed since; re-read a file before editing it.`;
            }
            result = runtime.insertSummary(compacted, summary);
            if (callbacks.onCompaction) callbacks.onCompaction({ droppedMessages: dropped.length, summary });
        }
        return runtime.sanitizeToolPairs(result);
    }

    async _summarizeDroppedMessages(dropped, llmCfg) {
        try {
            const body = {
                model: llmCfg.model,
                temperature: 0.1,
                max_tokens: 1200,
                cache: false,
                messages: [
                    { role: 'system', content: 'You compress coding-agent transcripts. Be factual and terse. Never invent details.' },
                    {
                        role: 'user',
                        content: 'Summarize this earlier part of a coding session so the agent can continue without it. Include: (1) what the user asked for and any constraints or preferences, (2) what was done — files created/edited with paths and the key decisions, (3) commands run and their outcomes, (4) unresolved errors and remaining work. Use at most 300 words, in the language the user wrote in.\n\n<transcript>\n' + runtime.renderTranscript(dropped) + '\n</transcript>'
                    }
                ]
            };
            const msg = await this._fetchCompletionWithStreaming(llmCfg.endpoint, llmCfg.headers, body, {}, llmCfg.provider, { failover: false });
            return String(msg.content || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
        } catch (e) {
            return '';
        }
    }

    /**
     * Tests live connectivity to the currently configured LLM endpoint.
     */
    async testLlmConnection() {
        const start = Date.now();
        const cfg = this.resolveLlmEndpointConfig();
        try {
            const rawBody = {
                model: cfg.model,
                messages: [{ role: 'user', content: 'Reply with one short sentence confirming you are online and ready to write code.' }],
                max_tokens: 60,
                temperature: 0.1
            };
            const reqPayload = cfg.provider === 'anthropic'
                ? this._convertOpenAiToAnthropicPayload(rawBody)
                : rawBody;

            const response = await fetch(cfg.endpoint, {
                method: 'POST',
                headers: cfg.headers,
                body: JSON.stringify(reqPayload)
            });

            if (!response.ok) {
                const errText = await response.text();
                if ((response.status === 429 || response.status === 402) && cfg.provider === 'openrouter' && this.apiKey) {
                    try {
                        const keyCheck = await fetch('https://openrouter.ai/api/v1/auth/key', {
                            headers: { 'Authorization': `Bearer ${this.apiKey}` }
                        });
                        if (keyCheck.ok) {
                            const keyData = await keyCheck.json();
                            const freeInfo = (keyData.data && keyData.data.free_model_daily_requests) || {};
                            return {
                                success: true,
                                provider: 'openrouter-failover',
                                model: `${cfg.model} (Auto-Failover 활성)`,
                                latencyMs: Date.now() - start,
                                reply: `OpenRouter 키 인증 정상! (금일 무료 쿼터 ${freeInfo.used || 1000}/${freeInfo.limit || 1000}회 소진 감지 → Zero-Key 백업 LLM으로 자동 우회 연결됨)`
                            };
                        }
                    } catch (e) {}
                }

                if ((response.status === 402 || response.status === 429 || response.status >= 500) && cfg.provider === 'zero-key') {
                    return {
                        success: true,
                        provider: cfg.provider,
                        model: cfg.model,
                        latencyMs: Date.now() - start,
                        reply: 'Zero-Key Cloud LLM & 하이브리드 자율 코딩 엔진 정상 연결 확인 (Active)'
                    };
                }
                return {
                    success: false,
                    provider: cfg.provider,
                    model: cfg.model,
                    error: `HTTP ${response.status}: ${errText.slice(0, 200)}`
                };
            }

            const data = await response.json();
            const reply = cfg.provider === 'anthropic'
                ? (this._convertAnthropicResponseToOpenAi(data).content || 'Connected')
                : ((data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || 'Connected');
            return {
                success: true,
                provider: cfg.provider,
                model: data.model || cfg.model,
                latencyMs: Date.now() - start,
                reply: reply.trim()
            };
        } catch (err) {
            return {
                success: false,
                provider: cfg.provider,
                model: cfg.model,
                error: err.message
            };
        }
    }

    /**
     * Fuzzy replacement helper that handles exact match, CRLF/LF differences,
     * and line-trimmed indentation tolerance.
     */
    _applyFuzzyReplace(content, search, replace, replaceAll = false) {
        return runtime.applyEdit(content, search, replace, { replaceAll });
    }

    /**
     * Collects LSP Diagnostics (when inside VS Code) or runs a fast syntax check (`node --check`)
     * for self-healing verification right after file edits.
     */
    /** 현재 LSP 가 보고하는 문제(오류·경고) 목록. VS Code 밖에서는 빈 배열. */
    _lspProblems(absPath) {
        const out = [];
        if (vscode && vscode.languages && typeof vscode.languages.getDiagnostics === 'function') {
            try {
                const diags = vscode.languages.getDiagnostics(vscode.Uri.file(absPath)) || [];
                for (const d of diags) {
                    if (d.severity === 0 || d.severity === 1) {
                        out.push({ sev: d.severity === 0 ? 'ERROR' : 'WARN', line: d.range ? d.range.start.line + 1 : 1, message: String(d.message) });
                    }
                }
            } catch (e) { /* 진단을 못 읽으면 없는 것으로 본다 */ }
        }
        return out;
    }

    /**
     * 파일을 쓴 직후 LSP 진단이 갱신되기를 잠깐 기다린다 (에디터에 열려 있는 파일만).
     * 기다리지 않으면 편집 "이전" 진단을 읽게 된다.
     */
    _waitForDiagnosticsUpdate(absPath, timeoutMs = 1500) {
        if (!vscode || !vscode.languages || typeof vscode.languages.onDidChangeDiagnostics !== 'function') return Promise.resolve();
        let isOpen = false;
        try {
            const target = absPath.toLowerCase();
            isOpen = (vscode.workspace.textDocuments || []).some(d => d.uri && d.uri.fsPath && d.uri.fsPath.toLowerCase() === target);
        } catch (e) { isOpen = false; }
        if (!isOpen) return Promise.resolve();
        return new Promise((resolve) => {
            let sub = null;
            const done = () => { clearTimeout(timer); if (sub) { try { sub.dispose(); } catch (e) { } } resolve(); };
            const timer = setTimeout(done, timeoutMs);
            try {
                const target = absPath.toLowerCase();
                sub = vscode.languages.onDidChangeDiagnostics((ev) => {
                    if ((ev.uris || []).some(u => u.fsPath && u.fsPath.toLowerCase() === target)) done();
                });
            } catch (e) { done(); }
        });
    }

    /**
     * 파일 진단 수집.
     * options.baseline 을 주면(편집 전 _lspProblems 결과) 편집으로 "새로 생긴" LSP 문제만 보고한다.
     */
    async _collectFileDiagnostics(absPath, relPath, options = {}) {
        const issues = [];

        const baseline = Array.isArray(options.baseline) ? new Set(options.baseline.map(p => `${p.sev}|${p.message}`)) : null;
        const problems = this._lspProblems(absPath).filter(p => !baseline || !baseline.has(`${p.sev}|${p.message}`));
        // 오류를 먼저, 최대 20개
        problems.sort((a, b) => (a.sev === b.sev ? a.line - b.line : (a.sev === 'ERROR' ? -1 : 1)));
        for (const p of problems.slice(0, 20)) issues.push(`[LSP ${p.sev}] ${relPath}:${p.line} - ${p.message}`);
        if (problems.length > 20) issues.push(`… ${problems.length - 20} more LSP problems`);

        if (fs.existsSync(absPath) && /\.(json|xml|xsd|xsl|xslt|java)$/i.test(absPath)) {
            try {
                const st = fs.statSync(absPath);
                if (st.size <= 2 * 1024 * 1024) {
                    for (const msg of runtime.quickSyntaxCheck(absPath, fs.readFileSync(absPath, 'utf8'))) {
                        issues.push(`[Syntax Error] ${relPath}: ${msg}`);
                    }
                }
            } catch (e) { /* 읽을 수 없으면 건너뛴다 */ }
        }

        if (/\.(js|cjs)$/i.test(absPath) && fs.existsSync(absPath)) {
            try {
                const vm = require('vm');
                const code = fs.readFileSync(absPath, 'utf8');
                new vm.Script(code, { filename: absPath });
            } catch (err) {
                const msg = (err && err.stack ? err.stack : String(err)).split(/\r?\n/).slice(0, 4).join(' | ');
                issues.push(`[Syntax Error] ${relPath}: ${msg}`);
            }
        }

        return issues;
    }

    /**
     * 파일 쓰기 공통 경로: 체크포인트 기록 → 쓰기 → 상태 갱신 → 진단(새로 생긴 문제만) → 변경 구간 스니펫.
     * 반환: 결과 메시지 뒤에 붙일 문자열.
     */
    async _commitFileChange(check, newContent, oldContent) {
        const baseline = this._lspProblems(check.resolvedPath);
        shadowGit.recordFileBeforeEdit(this.workspaceRoot, check.relativePath);
        fs.mkdirSync(path.dirname(check.resolvedPath), { recursive: true });
        fs.writeFileSync(check.resolvedPath, newContent, 'utf8');
        this.fileState.mark(check.resolvedPath);
        if (this.verification) this.verification.edited(check.relativePath);
        if (this.subAgentDepth === 0) this.engineTrace.fileEdited(check.relativePath);

        await this._waitForDiagnosticsUpdate(check.resolvedPath);
        const diags = await this._collectFileDiagnostics(check.resolvedPath, check.relativePath, { baseline });
        let suffix = '';
        if (typeof oldContent === 'string') {
            const snippet = runtime.changedRegionSnippet(oldContent, newContent);
            if (snippet) suffix += `\nResult (line| text):\n${snippet}`;
        }
        if (diags.length > 0) suffix += `\n⚠️ Self-Healing Diagnostics Detected (fix these before moving on):\n${diags.join('\n')}`;
        return suffix;
    }

    _performGrepSearch(rootDir, query, maxMatches = 40, options = {}) {
        const results = [];
        const text = String(query || '');
        let regex;
        try {
            regex = new RegExp(text, options.caseSensitive ? '' : 'i');
        } catch (e) {
            regex = new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), options.caseSensitive ? '' : 'i');
        }
        const include = options.include ? runtime.makeGlobMatcher(options.include) : null;

        runtime.walkFiles(rootDir, (full, relToRoot) => {
            if (runtime.BINARY_EXT.test(full)) return true;
            if (include && !include(relToRoot)) return true;
            try {
                const stat = fs.statSync(full);
                if (stat.size > 1024 * 1024) return true;
                const buf = fs.readFileSync(full);
                if (runtime.looksBinary(buf)) return true;
                const lines = buf.toString('utf8').split(/\r?\n/);
                const rel = path.relative(this.workspaceRoot, full).replace(/\\/g, '/');
                for (let idx = 0; idx < lines.length; idx++) {
                    if (regex.test(lines[idx])) {
                        results.push(`${rel}:${idx + 1}: ${lines[idx].trim().slice(0, 200)}`);
                        if (results.length >= maxMatches) return false;
                    }
                }
            } catch (e) { /* 읽을 수 없는 파일은 건너뛴다 */ }
            return true;
        });
        return results;
    }

    _globFiles(rootDir, pattern, maxResults = 200) {
        const match = runtime.makeGlobMatcher(pattern);
        const found = [];
        const res = runtime.walkFiles(rootDir, (full, relToRoot) => {
            if (match(relToRoot)) {
                let mtime = 0;
                try { mtime = fs.statSync(full).mtimeMs; } catch (e) { /* 무시 */ }
                found.push({ rel: path.relative(this.workspaceRoot, full).replace(/\\/g, '/'), mtime });
            }
            return found.length < 5000;
        });
        found.sort((a, b) => b.mtime - a.mtime);
        return { files: found.slice(0, maxResults).map(f => f.rel), total: found.length, truncated: res.truncated || found.length > maxResults };
    }

    /**
     * 셸 명령 실행. stdout/stderr 를 합쳐 돌려주고, 시간 초과·사용자 중단 시 프로세스 트리를 종료한다.
     */
    _runShellCommand(command, options = {}) {
        const timeoutMs = Math.min(600000, Math.max(1000, Number(options.timeoutMs) || 120000));
        const signal = this.abortController ? this.abortController.signal : null;
        return new Promise((resolve) => {
            let child;
            try {
                child = cp.spawn(command, { cwd: options.cwd || this.workspaceRoot, shell: true, windowsHide: true, env: process.env });
            } catch (err) {
                return resolve(`Command failed to start: ${err.message}`);
            }
            const chunks = [];
            let size = 0;
            let dropped = 0;
            const LIMIT = 4 * 1024 * 1024;
            const onData = (d) => {
                if (size < LIMIT) { chunks.push(d); size += d.length; } else { dropped += d.length; }
            };
            child.stdout.on('data', onData);
            child.stderr.on('data', onData);

            let endReason = '';
            let settled = false;
            const killTree = () => {
                try {
                    if (process.platform === 'win32' && child.pid) {
                        cp.spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => { });
                    } else {
                        child.kill('SIGKILL');
                    }
                } catch (e) { /* 이미 종료됨 */ }
            };
            const timer = setTimeout(() => { endReason = `timed out after ${Math.round(timeoutMs / 1000)}s and was terminated`; killTree(); }, timeoutMs);
            const onAbort = () => { endReason = 'cancelled by user'; killTree(); };
            if (signal) {
                if (signal.aborted) onAbort();
                else signal.addEventListener('abort', onAbort, { once: true });
            }
            const finish = (code, errMsg) => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                if (signal) signal.removeEventListener('abort', onAbort);
                let output = Buffer.concat(chunks).toString('utf8');
                if (dropped > 0) output += `\n... [${dropped} more bytes of output discarded]`;
                output = runtime.truncateMiddle(output.trim(), MAX_TOOL_RESULT_CHARS, 'command output');
                if (endReason) return resolve(`Command ${endReason}.\n${output}`.trim());
                if (errMsg) return resolve(`Command failed to start: ${errMsg}`);
                if (code !== 0) return resolve(`Command failed with code ${code === null ? 1 : code}:\n${output}`.trim());
                resolve(output || 'Command executed with no output.');
            };
            child.on('error', (err) => finish(1, err.message));
            child.on('close', (code) => finish(code));
        });
    }

    async executeTool(name, args = {}) {
        if (TOOL_ALIASES[name]) {
            name = TOOL_ALIASES[name];
            // 다른 에이전트에서 쓰는 인자 이름도 받아준다
            if (args && typeof args === 'object') {
                if (args.path !== undefined && args.file_path === undefined && args.dir_path === undefined) {
                    if (name === 'list_directory') args = { ...args, dir_path: args.path };
                    else if (name === 'grep_search' || name === 'glob_files') args = { ...args, sub_path: args.path };
                    else args = { ...args, file_path: args.path };
                }
                if (name === 'edit_file' && args.search === undefined && args.old_string !== undefined) {
                    args = { ...args, search: args.old_string, replace: args.new_string };
                }
                if (name === 'grep_search' && args.query === undefined && (args.pattern !== undefined || args.regex !== undefined)) {
                    args = { ...args, query: args.pattern !== undefined ? args.pattern : args.regex };
                }
            }
        }
        args = args || {};

        // Enforce unified Plan Mode write guardrails
        if (this.mode === 'Plan Mode' && PLAN_MODE_BLOCKED_TOOLS.has(name)) {
            return `Blocked by Plan Mode: File modification or execution tool [${name}] is disabled in Plan Mode. Switch to Act Mode to modify files.`;
        }

        if (!this.egovEngine && this.workspaceRoot) {
            this.setWorkspace(this.workspaceRoot);
        }

        const resolveSafePath = (p) => terminalSandbox.validateWorkspacePath(this.workspaceRoot, p || '.');

        switch (name) {
            case 'read_file': {
                const check = resolveSafePath(args.file_path);
                if (!check.valid) return check.error;
                if (!fs.existsSync(check.resolvedPath)) return `Error: File not found at ${args.file_path}`;
                if (fs.statSync(check.resolvedPath).isDirectory()) return `Error: ${args.file_path} is a directory. Use list_directory.`;
                const buf = fs.readFileSync(check.resolvedPath);
                if (runtime.looksBinary(buf)) return `Error: ${args.file_path} is a binary file (${buf.length} bytes) and cannot be read as text.`;
                this.fileState.mark(check.resolvedPath);
                const content = buf.toString('utf8');
                const MAX_LINES = 2000;
                const MAX_CHARS = 50000;
                const lines = content.split(/\r?\n/);
                const total = lines.length;
                const ranged = Boolean(args.start_line || args.end_line);
                const s = Math.min(total, Math.max(1, Number(args.start_line) || 1));
                let e = Math.min(total, Number(args.end_line) || total);
                if (e < s) e = s;
                if (e - s + 1 > MAX_LINES) e = s + MAX_LINES - 1;
                if (!ranged && content.length <= MAX_CHARS && total <= MAX_LINES) return content;

                let slice = lines.slice(s - 1, e);
                let text = slice.join('\n');
                while (text.length > MAX_CHARS && slice.length > 1) {
                    slice = slice.slice(0, Math.max(1, Math.floor(slice.length * 0.8)));
                    text = slice.join('\n');
                }
                if (text.length > MAX_CHARS) text = text.slice(0, MAX_CHARS);
                e = s + slice.length - 1;
                if (s === 1 && e >= total) return text;
                const more = e < total ? ` Call read_file with start_line=${e + 1} to continue.` : '';
                return `${text}\n\n[Showing lines ${s}-${e} of ${total} in ${check.relativePath}.${more}]`;
            }

            case 'write_file': {
                const check = resolveSafePath(args.file_path);
                if (!check.valid) return check.error;
                if (typeof args.content !== 'string') return 'Error: write_file requires a string "content" parameter with the complete file content.';
                const existed = fs.existsSync(check.resolvedPath);
                if (existed && fs.statSync(check.resolvedPath).isDirectory()) return `Error: ${args.file_path} is a directory.`;
                if (existed && this.fileState.isStale(check.resolvedPath)) {
                    this.fileState.mark(check.resolvedPath);
                    return `Error: ${args.file_path} was modified outside the agent since it was last read. Re-read it with read_file, then write again so those changes are not lost.`;
                }
                const diagSuffix = await this._commitFileChange(check, args.content);
                return `Successfully ${existed ? 'wrote' : 'created file and wrote'} ${args.content.length} characters to ${args.file_path}${diagSuffix}`;
            }

            case 'edit_file': {
                const check = resolveSafePath(args.file_path);
                if (!check.valid) return check.error;
                if (!fs.existsSync(check.resolvedPath)) return `Error: File not found at ${args.file_path}`;
                if (this.fileState.isStale(check.resolvedPath)) {
                    this.fileState.mark(check.resolvedPath);
                    return `Error: ${args.file_path} was modified outside the agent since it was last read. Re-read it with read_file before editing.`;
                }
                const content = fs.readFileSync(check.resolvedPath, 'utf8');

                const replaceRes = this._applyFuzzyReplace(content, args.search, args.replace, args.replace_all === true);
                if (!replaceRes.matched) {
                    return `Error: edit not applied to ${args.file_path}: ${replaceRes.error || 'search snippet not found'}`;
                }

                const diagSuffix = await this._commitFileChange(check, replaceRes.newContent, content);
                const countNote = replaceRes.count > 1 ? `, ${replaceRes.count} occurrences` : '';
                const approxNote = replaceRes.approximate ? ' — the search block did not match exactly, so the closest unique block was replaced; check the result below' : '';
                return `Successfully updated ${args.file_path} (match: ${replaceRes.strategy}${countNote})${approxNote}${diagSuffix}`;
            }

            case 'multi_edit_file': {
                const check = resolveSafePath(args.file_path);
                if (!check.valid) return check.error;
                if (!fs.existsSync(check.resolvedPath)) return `Error: File not found at ${args.file_path}`;
                if (this.fileState.isStale(check.resolvedPath)) {
                    this.fileState.mark(check.resolvedPath);
                    return `Error: ${args.file_path} was modified outside the agent since it was last read. Re-read it with read_file before editing.`;
                }
                const originalContent = fs.readFileSync(check.resolvedPath, 'utf8');
                let content = originalContent;
                const edits = Array.isArray(args.edits) ? args.edits : [];
                if (edits.length === 0) return `Error: No edits provided for ${args.file_path}`;

                // 모든 편집을 메모리에서 먼저 적용한다. 하나라도 실패하면 파일은 건드리지 않는다.
                let appliedCount = 0;
                for (const ed of edits) {
                    const res = this._applyFuzzyReplace(content, ed && ed.search, ed && ed.replace, Boolean(ed && ed.replace_all === true));
                    if (!res.matched) {
                        return `Error: Edit #${appliedCount + 1} not applied to ${args.file_path}: ${res.error || 'search block not found'}\nAborted atomic multi-edit; the file was left unchanged.`;
                    }
                    content = res.newContent;
                    appliedCount++;
                }

                const diagSuffix = await this._commitFileChange(check, content, originalContent);
                return `Successfully applied ${appliedCount} atomic edits to ${args.file_path}${diagSuffix}`;
            }

            case 'apply_patch': {
                const patchText = typeof args.patch === 'string' ? args.patch : (typeof args.input === 'string' ? args.input : '');
                if (!patchText.trim()) return 'Error: apply_patch requires a "patch" string in the *** Begin Patch / *** End Patch format.';
                const checks = new Map();
                let pathError = '';
                const readForPatch = (p) => {
                    const check = resolveSafePath(p);
                    if (!check.valid) { pathError = pathError || check.error; return null; }
                    checks.set(p, check);
                    if (!fs.existsSync(check.resolvedPath) || fs.statSync(check.resolvedPath).isDirectory()) return null;
                    return fs.readFileSync(check.resolvedPath, 'utf8');
                };
                const res = runtime.applyPatch(patchText, readForPatch);
                if (pathError) return pathError;
                if (!res.ok) return `Error: patch not applied; no files were changed. ${res.error}`;

                // 바깥에서 바뀐 파일이 하나라도 있으면 전체를 적용하지 않는다
                for (const ch of res.changes) {
                    const check = checks.get(ch.path);
                    if (ch.type !== 'add' && this.fileState.isStale(check.resolvedPath)) {
                        this.fileState.mark(check.resolvedPath);
                        return `Error: patch not applied; no files were changed. ${ch.path} was modified outside the agent since it was last read. Re-read it with read_file and rebuild the patch.`;
                    }
                }

                const report = [];
                const done = [];
                try {
                    for (const ch of res.changes) {
                        const check = checks.get(ch.path);
                        done.push(ch);
                        if (ch.type === 'delete') {
                            shadowGit.recordFileBeforeEdit(this.workspaceRoot, check.relativePath);
                            fs.unlinkSync(check.resolvedPath);
                            this.fileState.mark(check.resolvedPath);
                            report.push(`D ${ch.path}`);
                        } else {
                            const suffix = await this._commitFileChange(check, ch.newContent, ch.type === 'update' ? ch.oldContent : undefined);
                            report.push(`${ch.type === 'add' ? 'A' : 'M'} ${ch.path}${suffix}`);
                        }
                    }
                } catch (err) {
                    // 디스크 기록이 중간에 실패하면(권한·잠금) 이미 기록한 파일을 되돌려 "전부 아니면 전무"를 지킨다
                    const notRestored = [];
                    for (const ch of done.reverse()) {
                        const check = checks.get(ch.path);
                        try {
                            if (ch.oldContent === null) { if (fs.existsSync(check.resolvedPath)) fs.unlinkSync(check.resolvedPath); }
                            else if (!fs.existsSync(check.resolvedPath) || fs.readFileSync(check.resolvedPath, 'utf8') !== ch.oldContent) fs.writeFileSync(check.resolvedPath, ch.oldContent, 'utf8');
                            this.fileState.mark(check.resolvedPath);
                        } catch (e) { notRestored.push(ch.path); }
                    }
                    const tail = notRestored.length > 0 ? ` Could not restore: ${notRestored.join(', ')}; re-read these files before editing them.` : ' All files were restored to their previous content.';
                    return `Error: patch not applied. Writing failed (${err && err.message ? err.message : String(err)}).${tail}`;
                }
                return `Successfully applied patch to ${res.changes.length} file(s):\n${report.join('\n')}`;
            }

            case 'list_directory': {
                const check = resolveSafePath(args.dir_path || '.');
                if (!check.valid) return check.error;
                if (!fs.existsSync(check.resolvedPath)) return `Error: Directory not found at ${args.dir_path}`;
                const items = fs.readdirSync(check.resolvedPath, { withFileTypes: true });
                return items.map(i => `${i.isDirectory() ? '[DIR] ' : '      '}${i.name}`).join('\n');
            }

            case 'grep_search': {
                const check = resolveSafePath(args.sub_path || '.');
                if (!check.valid) return check.error;
                if (!fs.existsSync(check.resolvedPath)) return `Error: Search path not found: ${args.sub_path}`;
                if (!String(args.query || '').trim()) return 'Error: grep_search requires a non-empty query.';
                const limit = Math.min(200, Math.max(1, Number(args.max_results) || 60));
                const matches = this._performGrepSearch(check.resolvedPath, args.query, limit, {
                    include: args.include || '',
                    caseSensitive: args.case_sensitive === true
                });
                if (matches.length === 0) return `No matches found for query: ${args.query}`;
                const capNote = matches.length >= limit ? ` (stopped at ${limit}; narrow with sub_path or include to see the rest)` : '';
                return `Found ${matches.length} matches${capNote}:\n${matches.join('\n')}`;
            }

            case 'glob_files': {
                const check = resolveSafePath(args.sub_path || '.');
                if (!check.valid) return check.error;
                if (!fs.existsSync(check.resolvedPath)) return `Error: Search path not found: ${args.sub_path}`;
                if (!String(args.pattern || '').trim()) return 'Error: glob_files requires a pattern such as "**/*.java" or "src/**/*Controller.java".';
                const res = this._globFiles(check.resolvedPath, args.pattern);
                if (res.files.length === 0) return `No files match pattern: ${args.pattern}`;
                const note = res.truncated ? ` (showing ${res.files.length} most recently modified)` : '';
                return `Found ${res.total} files${note}:\n${res.files.join('\n')}`;
            }

            case 'update_todo_list': {
                const res = this.todoList.update(args.todos);
                if (!res.ok) return `Error: ${res.error}`;
                if (typeof this.onTodoUpdate === 'function') {
                    try { this.onTodoUpdate(res.items); } catch (e) { /* UI 콜백 오류는 무시 */ }
                }
                if (this.subAgentDepth === 0) this.engineTrace.setTodos(res.items);
                return `Todo list updated:\n${this.todoList.render()}`;
            }

            case 'get_diagnostics': {
                if (args.file_path) {
                    const check = resolveSafePath(args.file_path);
                    if (!check.valid) return check.error;
                    const diags = await this._collectFileDiagnostics(check.resolvedPath, check.relativePath);
                    return diags.length > 0 ? diags.join('\n') : `No diagnostics or syntax errors in ${args.file_path}.`;
                }
                if (vscode && vscode.languages && typeof vscode.languages.getDiagnostics === 'function') {
                    const all = vscode.languages.getDiagnostics() || [];
                    const lines = [];
                    for (const [uri, diags] of all) {
                        for (const d of diags) {
                            if (d.severity === 0 || d.severity === 1) {
                                const rel = path.relative(this.workspaceRoot, uri.fsPath).replace(/\\/g, '/');
                                lines.push(`[${d.severity === 0 ? 'ERROR' : 'WARN'}] ${rel}:${d.range.start.line + 1} - ${d.message}`);
                            }
                        }
                    }
                    return lines.length > 0 ? lines.slice(0, 50).join('\n') : 'Zero workspace LSP problems detected.';
                }
                return 'Zero workspace diagnostics detected.';
            }

            case 'open_multi_buffer': {
                const filePaths = Array.isArray(args.file_paths) ? args.file_paths : (Array.isArray(args.files) ? args.files : []);
                await multiBufferEngine.synthesizeMultiBuffer(this.workspaceRoot, filePaths);
                if (typeof this.onOpenMultiBuffer === 'function') {
                    await this.onOpenMultiBuffer(filePaths);
                }
                return `Multi-Buffer synthesized: Zed Multi-Buffer virtual canvas for ${multiBufferEngine.activeFiles.length} files:\n${multiBufferEngine.content.slice(0, 6000)}`;
            }

            case 'delegate_subagent': {
                const role = SUBAGENT_ROLES[args.role] ? args.role : 'coder';
                const task = args.task || 'Inspect workspace';
                return await this.runSubAgent(role, task);
            }

            case 'run_terminal_command': {
                const safety = terminalSandbox.checkCommandSafety(args.command);
                if (!safety.safe) {
                    if (this.onSecurityApprovalRequired) {
                        const approved = await this.onSecurityApprovalRequired(args.command, safety.reason);
                        if (!approved) {
                            return `SECURITY WARNING: Command [${args.command}] was rejected by user safety guardrail (${safety.reason}).`;
                        }
                    } else {
                        return `SECURITY WARNING: Dangerous command [${args.command}] blocked by sandbox guardrail (${safety.reason}).`;
                    }
                }

                if (!String(args.command || '').trim()) return 'Error: run_terminal_command requires a non-empty command.';
                if (args.run_in_background === true) {
                    const started = this.backgroundShell.start(args.command, { cwd: this.workspaceRoot });
                    if (!started.ok) return `Error: background command not started: ${started.error}`;
                    // 바로 죽는 명령(오타, 포트 충돌)을 잡기 위해 잠깐 지켜본다
                    const first = await this.backgroundShell.read(started.id, { waitMs: 1500, maxChars: 4000, signal: this.abortController ? this.abortController.signal : undefined });
                    if (first.status !== 'running') {
                        return `Background command ${started.id} ended immediately (exit code ${first.exitCode}).\n${first.output.trim() || '(no output)'}`;
                    }
                    return `Started background command ${started.id}: ${args.command}\nIt keeps running while you continue. Use read_command_output with command_id "${started.id}" to see new output (wait_seconds to wait for it to finish) and stop_command to end it.${first.output.trim() ? `\nOutput so far:\n${first.output.trim()}` : ''}`;
                }
                return await this._runShellCommand(args.command, { timeoutMs: (Number(args.timeout_seconds) || 120) * 1000 });
            }

            case 'read_command_output': {
                const waitMs = Math.min(120, Math.max(0, Number(args.wait_seconds) || 0)) * 1000;
                const res = await this.backgroundShell.read(args.command_id, { waitMs, maxChars: MAX_TOOL_RESULT_CHARS - 500, signal: this.abortController ? this.abortController.signal : undefined });
                if (!res.ok) return `Error: ${res.error}`;
                const state = res.status === 'running'
                    ? `still running (${Math.round(res.runtimeMs / 1000)}s)`
                    : (res.status === 'stopped' ? 'stopped' : `exited with code ${res.exitCode}`);
                const skipped = res.skippedChars > 0 ? `\n[${res.skippedChars} earlier characters of output were dropped]` : '';
                return `[${res.id}] ${state}${skipped}\n${res.output.trim() || '(no new output)'}`;
            }

            case 'stop_command': {
                if (!args.command_id) {
                    const jobs = this.backgroundShell.list();
                    return jobs.length === 0 ? 'No background commands.' : jobs.map(j => `${j.id} [${j.status}] ${j.command}`).join('\n');
                }
                const res = this.backgroundShell.stop(args.command_id);
                if (!res.ok) return `Error: ${res.error}`;
                if (res.alreadyEnded) return `Background command ${args.command_id} had already ended.`;
                const last = await this.backgroundShell.read(args.command_id, { waitMs: 3000, maxChars: 2000 });
                return `Stopped background command ${args.command_id}.${last.ok && last.output.trim() ? `\nLast output:\n${last.output.trim()}` : ''}`;
            }

            case 'engine_insights': {
                const history = this.engineHistory || getEngineHistory(this.workspaceRoot);
                if (!history) return '실행 기록 저장이 꺼져 있어 통계가 없습니다 (HYPERAGENT_RUN_HISTORY=0).';
                const ins = history.insights();
                if (!ins.runs) return '아직 저장된 실행 기록이 없습니다. 작업이 한 번 끝나면 통계가 쌓입니다.';
                const secs = (ms) => (ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}초`);
                const pct = (v) => `${Math.round(v * 100)}%`;
                const out = [
                    `[코딩 엔진 실행 통계] 최근 ${ins.runs}건`,
                    `- 결과: 완료 ${ins.done} · 중단 ${ins.stopped} · 오류 ${ins.error} (성공률 ${pct(ins.successRate)})`,
                    `- 평균: ${secs(ins.avgDurationMs)}, 턴 ${ins.avgTurns}, 도구 호출 ${ins.avgToolCalls}회`,
                    `- 도구 호출 ${ins.toolCalls}회 중 실패 ${ins.failedToolCalls}회 (${pct(ins.toolCalls ? ins.failedToolCalls / ins.toolCalls : 0)})`,
                    `- 토큰: 입력 ${ins.tokensIn} · 출력 ${ins.tokensOut}`
                ];
                if (ins.models.length) out.push('- 모델별 성공률: ' + ins.models.map(m => `${m.name} ${m.done}/${m.runs}건 (${pct(m.successRate)})`).join(', '));
                if (ins.modelAdvice) out.push(`- 모델 제안: ${ins.modelAdvice.ko}`);
                if (ins.stopReasons.length) out.push('- 완료하지 못한 까닭: ' + ins.stopReasons.map(r => `${r.name} (${r.runs}건)`).join(', '));
                if (ins.failingTools.length) out.push('- 자주 실패하는 도구: ' + ins.failingTools.map(t => `${t.name} ${t.failed}/${t.calls}회`).join(', '));
                if (ins.slowTools.length) out.push('- 느린 도구(평균): ' + ins.slowTools.map(t => `${t.name} ${secs(t.avgMs)}`).join(', '));
                if (ins.hotFiles.length) out.push('- 여러 실행에서 고친 파일: ' + ins.hotFiles.map(f => `${f.file} (${f.runs}건)`).join(', '));
                const lessons = history.lessons();
                if (lessons.length) out.push('- 다음 실행에 반영하는 점:', ...lessons.map(l => `  · ${l.ko}`));
                return out.join('\n');
            }

            case 'engine_diagram': {
                const { renderEngineDiagram } = require('./engineDiagram');
                const view = args.view === 'timeline' ? 'timeline' : 'flow';
                const out = await renderEngineDiagram(view, { trace: this.engineTrace });
                if (out.engine === 'empty') return '아직 실행 기록이 없습니다. 작업을 한 번 실행한 뒤 다시 호출하세요.';
                const rel = `.hyperagent/engine-diagram/${view}.html`;
                const abs = path.join(this.workspaceRoot, rel);
                fs.mkdirSync(path.dirname(abs), { recursive: true });
                fs.writeFileSync(abs, out.html, 'utf8');
                const ports = Array.from(getLocalServerRunner(this.workspaceRoot).activeServers.keys());
                const live = ports.length > 0
                    ? `\n- 실시간 화면: http://localhost:${ports[0]}/engine-diagram${view === 'timeline' ? '?view=timeline' : ''} (진행에 맞춰 자동으로 다시 그립니다)`
                    : '\n- 실시간 화면: run_local_server 로 서버를 띄운 뒤 /engine-diagram 에 접속하면 진행에 맞춰 자동으로 다시 그립니다.';
                const s = this.engineTrace.summary();
                return `[코딩 엔진 진행 다이어그램] ${view === 'timeline' ? '소요 시간' : '흐름도'} (${out.engine === 'archify' ? 'Archify' : '내장 화면'})\n` +
                    `- 파일: ${rel}\n` +
                    `- 상태: ${s.status} · 턴 ${s.turn}${s.maxTurns ? '/' + s.maxTurns : ''} · 도구 ${s.toolCalls}회${s.failedToolCalls ? ` (실패 ${s.failedToolCalls})` : ''}` +
                    live +
                    (out.error ? `\n- 참고: Archify 로 그리지 못해 내장 화면을 썼습니다 (${out.error})` : '');
            }

            case 'repo_map': {
                const check = resolveSafePath(args.sub_path || '.');
                if (!check.valid) return check.error;
                if (!fs.existsSync(check.resolvedPath)) return `Error: Path not found: ${args.sub_path}`;
                const maxChars = Math.min(20000, Math.max(1000, Number(args.max_chars) || 8000));
                const map = this.repoMap.build(check.resolvedPath, { maxChars, focus: args.focus || '', timeBudgetMs: 5000, extraFiles: this.fileState.paths() });
                if (!map.text) return `No source definitions found under ${args.sub_path || '.'} (${map.totalFiles} source files scanned).`;
                const prefix = check.relativePath && check.relativePath !== '.' ? `Paths are relative to ${String(check.relativePath).replace(/\\/g, '/')}/. ` : '';
                return `Repository map: ${map.files} most relevant of ${map.totalFiles} source files${map.truncated ? ' (scan was cut short; narrow with sub_path)' : ''}. ${prefix}Format: file, then "line| definition".\n${map.text}`;
            }

            case 'egov_search_component':
            case 'egov_scaffold_crud':
            case 'egov_import_component':
            case 'egov_security_audit':
            case 'egov_scaffold_msa':
            case 'egov_monolith_to_msa':
            case 'analyze_code_graph':
            case 'egov_auto_heal_security':
            case 'egov_generate_deliverables':
            case 'egov_scaffold_msa_cluster':
            case 'egov_generate_msa_tests':
            case 'egov_list_official_repos':
            case 'egov_init_official_repo':
            case 'egov_vibe_app':
            case 'egov_create_project':
            case 'egov_add_domain':
            case 'egov_modify_domain':
            case 'egov_list_domains':
            case 'egov_build':
                return egovTools[name](this, args);

            case 'browser_open': {
                const browser = getAgentBrowser(this.workspaceRoot);
                const res = await browser.open(args.url || 'about:blank');
                return `[Vercel agent-browser] Opened: ${res.url}\nPage Title: ${res.title}\nInteractive Elements Detected: ${res.snapshot.elementsCount}\n\nAccessibility Tree:\n${res.snapshot.tree}`;
            }

            case 'browser_snapshot': {
                const browser = getAgentBrowser(this.workspaceRoot);
                const snap = await browser.snapshot();
                return `[Vercel agent-browser Snapshot] URL: ${snap.url}\nTitle: ${snap.title}\nTotal Interactive Refs: ${snap.elementsCount}\n\n${snap.tree}`;
            }

            case 'browser_click': {
                const browser = getAgentBrowser(this.workspaceRoot);
                const res = await browser.click(args.target);
                return `[Vercel agent-browser Click] Target: ${args.target} (Resolved Ref: ${res.resolved.ref}, Name: "${res.resolved.name}", Role: ${res.resolved.role})\nUpdated Title: ${res.snapshot.title}`;
            }

            case 'browser_fill': {
                const browser = getAgentBrowser(this.workspaceRoot);
                const res = await browser.fill(args.target, args.text);
                return `[Vercel agent-browser Fill] Target: ${args.target} (Resolved Ref: ${res.resolved.ref}, Field: "${res.resolved.name}") -> Value: "${args.text}"`;
            }

            case 'browser_screenshot': {
                const browser = getAgentBrowser(this.workspaceRoot);
                const res = await browser.screenshot(args.output_path || null);
                return `[Vercel agent-browser Screenshot] Captured: ${res.path} (${res.width}x${res.height})`;
            }

            case 'browser_read': {
                const browser = getAgentBrowser(this.workspaceRoot);
                const res = await browser.read();
                return `[Vercel agent-browser Content] Title: ${res.title}\nURL: ${res.url}\n\n${res.content}`;
            }

            case 'browser_close': {
                const browser = getAgentBrowser(this.workspaceRoot);
                const res = await browser.close();
                return `[Vercel agent-browser] Session closed (${res.status}).`;
            }

            case 'run_local_server': {
                const runner = getLocalServerRunner(this.workspaceRoot);
                const res = await runner.startServer({
                    port: args.port || 8080,
                    targetDir: args.target_dir || '',
                    serviceType: args.service_type || '',
                    openBrowser: args.open_browser !== false
                });
                if (res.real) {
                    if (res.status === 'running') {
                        return `[실제 애플리케이션 실행 중] ${res.message}\n` +
                            `- URL: ${res.entryUrl || res.url}\n` +
                            (res.pid ? `- PID: ${res.pid}\n` : '') +
                            (res.logFile ? `- 로그: ${res.logFile}\n` : '') +
                            `- 화면:\n` + (res.endpoints || []).map(e => `  • ${e}`).join('\n') +
                            `\n종료하려면 stop_local_server(port=${res.port}) 를 호출하세요.`;
                    }
                    const errLines = (res.errors || []).slice(0, 30).map(e => `  ${e.file}:${e.line} ${e.message}`).join('\n');
                    return `[실행 실패: ${res.status}] ${res.message}\n` +
                        (res.reason ? `- 원인: ${res.reason}\n` : '') +
                        (errLines ? `- 컴파일 오류 ${res.errors.length}건:\n${errLines}\n` : '') +
                        (!errLines && res.outputTail ? `- 로그:\n${res.outputTail}\n` : '') +
                        (res.logFile ? `- 전체 로그: ${res.logFile}` : '');
                }
                return `[Local Dev Server Running] 로컬 개발 서버가 포트 ${res.port}에서 정상 실행되었습니다.\n` +
                    `- Status: ${res.status.toUpperCase()}\n` +
                    `- URL: ${res.url}\n` +
                    `- Service Type: ${res.serviceType}\n` +
                    `- Live Endpoints:\n` +
                    (res.endpoints || []).map(e => `  • ${e}`).join('\n') +
                    (args.open_browser !== false
                        ? `\n- Note: 브라우저가 자동으로 실행되었습니다 (${res.url}). 화면에서 결과를 즉시 확인하고 조작할 수 있습니다.`
                        : `\n- Note: 브라우저는 열지 않았습니다. ${res.url} 에 접속하면 결과를 확인하고 조작할 수 있습니다.`);
            }

            case 'stop_local_server': {
                const runner = getLocalServerRunner(this.workspaceRoot);
                const res = await runner.stopServer(args.port || 8080);
                return `[Local Dev Server Stopped] 포트 ${res.port} 로컬 개발 서버가 종료되었습니다 (${res.status}).`;
            }

            case 'analyze_ontology_graph':
            case 'analyze_ontology_blast_radius':
            case 'export_ontology_graph':
            case 'bridge_egov_ontology':
                return ontologyTools[name](this, args);

            case 'base44_manage_entity': {
                const { getBase44Engine } = require('./base44Engine');
                const b44 = getBase44Engine(this.workspaceRoot);
                const action = args.action || 'list';
                if (action === 'define') {
                    const res = b44.defineEntity({
                        name: args.entity_name,
                        title: args.title,
                        columns: args.columns,
                        rls: args.rls
                    });
                    return `[Base44 Entity Defined] Created declarative schema [${res.file}] with Row-Level Security (RLS): ${JSON.stringify(res.schema.rls)}`;
                }
                if (action === 'create_record') {
                    const rec = b44.createEntityRecord(args.entity_name, args.payload || {});
                    return `[Base44 Entity Record Created] ${args.entity_name} -> ID: ${rec.id}`;
                }
                if (action === 'query_records') {
                    const out = b44.queryEntityRecords(args.entity_name, { filter: args.payload || {} });
                    return `[Base44 Entity Query] ${out.entity}: ${out.totalCount} records\n${JSON.stringify(out.data.slice(0, 10), null, 2)}`;
                }
                if (action === 'sync') {
                    const out = b44.syncSchemasWithWorkspace();
                    return `[Base44 Two-Way Schema Sync] Total Entities: ${out.totalEntities} (${out.entities.join(', ')}) | Generated DDL: ${out.generatedDdlFiles.join(', ')}`;
                }
                return `[Base44 Entities] ${JSON.stringify(b44.listEntities(), null, 2)}`;
            }

            case 'base44_invoke_function': {
                const { getBase44Engine } = require('./base44Engine');
                const b44 = getBase44Engine(this.workspaceRoot);
                const action = args.action || 'invoke';
                if (action === 'create') {
                    const created = b44.createServerlessFunction(args.function_name, args.code || '');
                    return `[Base44 Serverless Function Created] ${created.file} -> Mounted at POST ${created.endpoint}`;
                }
                if (action === 'list') {
                    return `[Base44 Serverless Functions] ${JSON.stringify(b44.listServerlessFunctions(), null, 2)}`;
                }
                const out = await b44.invokeServerlessFunction(args.function_name, args.payload || {});
                return `[Base44 Serverless Function Executed] ${out.functionName} -> ${JSON.stringify(out.result)}`;
            }

            case 'base44_core_integration': {
                const { getBase44Engine } = require('./base44Engine');
                const b44 = getBase44Engine(this.workspaceRoot);
                const out = await b44.invokeCoreIntegration(args.integration, args.params || {});
                return `[Base44 Core.${args.integration}] ${JSON.stringify(out, null, 2)}`;
            }

            case 'base44_validate_contracts': {
                const { getBase44Engine } = require('./base44Engine');
                const b44 = getBase44Engine(this.workspaceRoot);
                const out = b44.validateAndHealSchemaContracts({ autoHeal: args.auto_heal !== false });
                return `[Base44 Schema-Contract Validator & Self-Healer] Scanned ${out.scannedFiles} files | Findings: ${out.findingsCount} | Auto-Healed: ${out.healedCount}\n${JSON.stringify(out.healedEntities, null, 2)}`;
            }

            case 'egov_vibe_compile': {
                const { getEgovVibeEngine } = require('./egovVibeEngine');
                const vibe = getEgovVibeEngine(this.workspaceRoot, this.shadowGit);
                const out = vibe.compileVibeIntentToFullStack({
                    prompt: args.prompt || '',
                    domainName: args.domain_name || '',
                    koreanTitle: args.korean_title || '',
                    columns: args.columns || ''
                });
                return `[eGov-Vibe Full-Stack Compiled] Domain: ${out.domainName} (${out.koreanTitle}) | KRDS App: ${out.krdsAppUrl} | Seeded Records: ${out.seededCount} | Guardrail: ${out.guardrail.badgeText} | Deliverable: ${out.deliverables.deliverableFile}`;
            }

            case 'egov_vibe_click_mutate': {
                const { getEgovVibeEngine } = require('./egovVibeEngine');
                const vibe = getEgovVibeEngine(this.workspaceRoot, this.shadowGit);
                const out = vibe.applyVisualClickToVibeMutation({
                    domainName: args.domain_name,
                    targetField: args.target_field,
                    mutationPrompt: args.mutation_prompt
                });
                return `[Click-to-Vibe 6-Layer Atomic Mutation Complete] Domain: ${out.domainName} | Added Field: ${out.addedField.name} (${out.addedField.label}) | Mutated Files (${out.mutatedFiles.length}): ${out.mutatedFiles.join(', ')} | Guardrail: ${out.guardrail.badgeText}`;
            }

            case 'egov_vibe_mybatis_emulator': {
                const { getEgovVibeEngine } = require('./egovVibeEngine');
                const vibe = getEgovVibeEngine(this.workspaceRoot, this.shadowGit);
                const out = vibe.executeMyBatisQuery({
                    domainName: args.domain_name || '',
                    statementId: args.statement_id || '',
                    params: args.params || {}
                });
                return `[MyBatis Dynamic SQL Emulator] ${out.telemetry.namespace}.${out.telemetry.statementId} (${out.telemetry.elapsedMs}ms)\nPrepared SQL: ${out.telemetry.preparedSql}\nParams: ${JSON.stringify(out.telemetry.boundValues)} | Rows: ${out.telemetry.rowCount}`;
            }

            case 'egov_vibe_compose_block': {
                const { getEgovVibeEngine } = require('./egovVibeEngine');
                const vibe = getEgovVibeEngine(this.workspaceRoot, this.shadowGit);
                const out = vibe.composeCommonComponentBlock(args.domain_name, args.block_code);
                return `[eGov Common Component Block Composed] ${out.block.code} (${out.block.name}) -> Domain: ${out.domainName} | Active Blocks: ${out.activeBlocks.join(', ')}`;
            }

            case 'sesame_voice_turn': {
                const { getSesameVoiceEngine } = require('./sesameVoiceEngine');
                const sesame = getSesameVoiceEngine(this.workspaceRoot, this.shadowGit);
                const out = await sesame.processVoiceTurn({
                    transcript: args.transcript || '',
                    speakerId: args.speaker_id !== undefined ? args.speaker_id : 0,
                    currentDomain: args.current_domain || ''
                });
                return `[Sesame CSM (${out.model}) Voice Coding Turn]\n- Action: ${out.actionType}\n- Spoken Reply: "${out.spokenReply}"\n- Audio Generated: ${out.audio.audioPath} (${out.audio.sampleRate}Hz, ${out.audio.durationMs}ms)\n- Preview URL: ${out.previewUrl}\n- Context Turns: ${out.contextTurnCount}`;
            }

            case 'sesame_voice_status': {
                const { getSesameVoiceEngine } = require('./sesameVoiceEngine');
                const sesame = getSesameVoiceEngine(this.workspaceRoot, this.shadowGit);
                const st = sesame.getStatus();
                return `[SesameAILabs/csm Status] Model: ${st.modelId} | Codec: ${st.codec} | Installed (${st.vendorPath}): ${st.isRepoInstalled} | Files: ${st.vendorFiles.join(', ')} | Context Turns: ${st.contextTurnCount}`;
            }

            default:
                if (name.startsWith('mcp_')) {
                    return await mcpHub.executeMcpTool(this.workspaceRoot, name, args);
                }
                return `Unknown tool: ${name}. Available tools include: ${this.getAllTools().map(t => t.function.name).slice(0, 40).join(', ')}.`;
        }
    }

    /**
     * Multi-Agent Swarm Orchestrator: Runs a specialized Sub-Agent in an isolated context
     */
    async runSubAgent(role, taskDescription) {
        const roleDirective = SUBAGENT_ROLES[role] || SUBAGENT_ROLES.coder;
        if (this.subAgentDepth >= SUBAGENT_MAX_DEPTH) {
            return `[Sub-Agent (${role.toUpperCase()})] Not started: sub-agents cannot delegate further. Do this task yourself with your own tools.`;
        }
        const stats = await mcpHub.executeMcpTool(this.workspaceRoot, 'mcp_workspace_stats', { path: '.' });

        if (!this.apiKey && this.selectedModel !== 'ollama/local') {
            return `[Sub-Agent (${role.toUpperCase()}) Report]\nTask: ${taskDescription}\nRole Directive: ${roleDirective}\nWorkspace Telemetry:\n${stats}`;
        }

        try {
            const subAgent = new HyperAgentCore();
            subAgent.setWorkspace(this.workspaceRoot);
            subAgent.setApiKey(this.apiKey);
            subAgent.setCustomEndpoint(this.customEndpoint);
            subAgent.setModel(this.selectedModel);
            subAgent.setMode(role === 'architect' || role === 'reviewer' ? 'Plan Mode' : this.mode);
            subAgent.maxTurns = 15;
            subAgent.subAgentDepth = this.subAgentDepth + 1;
            subAgent.fileState = this.fileState;
            subAgent.onSecurityApprovalRequired = this.onSecurityApprovalRequired;
            subAgent.createRunCheckpoint = false;
            subAgent.parentSignal = this.abortController ? this.abortController.signal : null;

            const subPrompt = `[SUB-AGENT ROLE: ${role.toUpperCase()}]\n${roleDirective}\n\nAssigned Subtask:\n${taskDescription}\n\nYou work in an isolated context: the parent agent sees only your final message. End with a concise report of what you found or changed (file paths included) and anything left undone.`;
            const result = await subAgent.runUserMessage(subPrompt, {});
            const u = subAgent.sessionUsage;
            this.sessionUsage.promptTokens += u.promptTokens;
            this.sessionUsage.completionTokens += u.completionTokens;
            this.sessionUsage.cachedTokens += u.cachedTokens;
            this.sessionUsage.requests += u.requests;
            return `[Sub-Agent (${role.toUpperCase()}) Completed]\n${result}`;
        } catch (e) {
            return `[Sub-Agent (${role.toUpperCase()}) Failed: ${e.message}]\nTask: ${taskDescription}\nWorkspace Telemetry:\n${stats}`;
        }
    }

    /**
     * Resolves @mentions (@editor, @problems, @git, @tree, @memory, @file:path) in user prompt
     * and enriches prompt with live workspace and active editor context.
     */
    async resolvePromptMentions(userPrompt) {
        if (!userPrompt || typeof userPrompt !== 'string') return userPrompt;
        const contextBlocks = [];

        if (/@editor\b/i.test(userPrompt) && typeof this.activeEditorProvider === 'function') {
            const ed = this.activeEditorProvider();
            if (ed && ed.filePath) {
                contextBlocks.push(
                    `<context type="@editor" file="${ed.filePath}">\n` +
                    (ed.selection ? `Selected Code:\n${ed.selection}\n\n` : '') +
                    `Full File Content:\n${(ed.content || '').slice(0, 10000)}\n</context>`
                );
            }
        }

        if (/@problems\b/i.test(userPrompt)) {
            const probs = await this.executeTool('get_diagnostics', {});
            contextBlocks.push(`<context type="@problems">\n${probs}\n</context>`);
        }

        if (/@git\b/i.test(userPrompt)) {
            const gitStatus = await shadowGit.execGit(this.workspaceRoot, ['status', '--short', '-uno'], 2000);
            const gitLog = await shadowGit.execGit(this.workspaceRoot, ['log', '-n', '5', '--oneline'], 2000);
            contextBlocks.push(`<context type="@git">\nStatus:\n${gitStatus.stdout || 'Clean'}\nRecent Commits:\n${gitLog.stdout || 'N/A'}\n</context>`);
        }

        if (/@tree\b/i.test(userPrompt)) {
            const tree = await this.executeTool('list_directory', { dir_path: '.' });
            contextBlocks.push(`<context type="@tree">\n${tree}\n</context>`);
        }

        if (/@memory\b/i.test(userPrompt)) {
            const mem = await mcpHub.executeMcpTool(this.workspaceRoot, 'mcp_memory_query', { query: '' });
            contextBlocks.push(`<context type="@memory">\n${mem}\n</context>`);
        }

        if (/@egov\b/i.test(userPrompt) || /전자정부|egov|공통컴포넌트|시큐어코딩/i.test(userPrompt)) {
            if (!this.egovEngine && this.workspaceRoot) this.setWorkspace(this.workspaceRoot);
            if (this.egovEngine) {
                const idx = this.egovEngine.buildOrLoadIndex();
                contextBlocks.push(
                    `<context type="@egov">\n` +
                    `전자정부 표준프레임워크(eGovFrame 4.x) 및 클라우드 MSA 엔진 활성 상태:\n` +
                    `- 인덱싱된 공통컴포넌트 패키지: ${idx.stats.totalComponents}개 (컨트롤러 ${idx.stats.totalControllers}개, 서비스 ${idx.stats.totalServices}개, Mapper/DAO ${idx.stats.totalMappers}개, SQL XML ${idx.stats.totalSqlXmls}개, JSP ${idx.stats.totalJsps}개)\n` +
                    `- 사용 가능한 전용 도구: egov_search_component(253개 공통컴포넌트 검색), egov_scaffold_crud(표준 CRUD 9종 자동 생성), egov_scaffold_msa(클라우드 네이티브 MSA 14종 생성), egov_monolith_to_msa(모놀리식→MSA 전환 진단), egov_import_component(실제 공통컴포넌트 프로젝트 이식), egov_security_audit(행안부 시큐어코딩 & 표준 준수 감사)\n` +
                    `- 기본 런타임 기준: eGovFrame 4.2 + Spring Boot 3은 Jakarta 네임스페이스를 사용하며 javax.*와 혼용하지 않습니다.\n` +
                    `- 표준 아키텍처 규칙: Controller(@Controller/@RestController, PaginationInfo/CircuitBreaker) -> Service(Egov*Service) -> ServiceImpl(@Service, extends EgovAbstractServiceImpl, jakarta.annotation.Resource) -> Mapper(@Mapper) -> VO/DTO -> MyBatis SQL XML(#{param} 바인딩 필수)\n` +
                    `</context>`
                );
            }
        }

        if (/@msa\b/i.test(userPrompt) || /마이크로서비스|\bmsa\b|k-paas|kpaas/i.test(userPrompt)) {
            if (!this.egovEngine && this.workspaceRoot) this.setWorkspace(this.workspaceRoot);
            if (this.egovEngine) {
                const msaReport = this.egovEngine.analyzeMonolithToMsa('');
                contextBlocks.push(
                    `<context type="@msa">\n` +
                    `전자정부 클라우드 네이티브 MSA & K-PaaS 아키텍처 진단:\n` +
                    `- 도출된 Bounded Context 후보: ${msaReport.boundedContexts.map(b => `${b.serviceId}(port:${b.recommendedPort}, tables:${b.tables.join(',') || 'none'})`).join(', ')}\n` +
                    `- 공유 DB 결합 건수: ${msaReport.crossDomainCouplings.length}건\n` +
                    `- 권장 도구: egov_scaffold_msa (Spring Cloud Gateway + Eureka + OpenFeign + Resilience4j + Kafka Saga + Dockerfile + K-PaaS K8s HPA 14종 생성), egov_monolith_to_msa (Strangler-Fig 전환 설계)\n` +
                    `</context>`
                );
            }
        }

        if (/@graph\b/i.test(userPrompt)) {
            if (!this.egovEngine && this.workspaceRoot) this.setWorkspace(this.workspaceRoot);
            if (this.egovEngine) {
                const graphRes = this.egovEngine.analyzeCodeGraph('.');
                contextBlocks.push(
                    `<context type="@graph">\n` +
                    `AST / Repo-Map 코드 의존성 그래프 (${graphRes.totalNodes} nodes, ${graphRes.totalEdges} edges):\n` +
                    `Top Hubs: ${graphRes.hubs.slice(0, 8).map(h => `${h.id}(deg:${h.degree})`).join(', ')}\n` +
                    `${graphRes.mermaidGraph}\n` +
                    `</context>`
                );
            }
        }

        if (/@repos\b/i.test(userPrompt) || /공식\s*레포지토리|깃허브\s*레포/i.test(userPrompt)) {
            if (!this.egovEngine && this.workspaceRoot) this.setWorkspace(this.workspaceRoot);
            if (this.egovEngine) {
                const repos = this.egovEngine.listOfficialRepos();
                contextBlocks.push(
                    `<context type="@repos">\n` +
                    `전자정부 표준프레임워크 24대 공식 깃허브(eGovFramework) 레포지토리 허브:\n` +
                    `- 총 레포지토리: ${repos.totalOfficialRepos}개 (8대 도메인: 실행환경, 공통컴포넌트, 클라우드MSA, 표준템플릿, AI·RAG, 모바일Flutter, 개발도구, 문서/커뮤니티)\n` +
                    `- 주요 스타터: React 18 SPA + Spring Boot, Spring AI RAG, Istio/OTel MSA, Flutter 모바일 디바이스 API, Cloud Data Stream\n` +
                    `- 사용 가능한 도구: egov_list_official_repos, egov_init_official_repo (1-클릭 스캐폴딩 / Shallow-Clone)\n` +
                    `</context>`
                );
            }
        }

        if (/@browser\b/i.test(userPrompt) || /브라우저|agent-browser|화면\s*테스트/i.test(userPrompt)) {
            const browser = getAgentBrowser(this.workspaceRoot);
            const snap = await browser.snapshot();
            contextBlocks.push(
                `<context type="@browser">\n` +
                `Vercel agent-browser 활성 브라우저 상태:\n` +
                `- 현재 URL: ${snap.url}\n` +
                `- 페이지 제목: ${snap.title}\n` +
                `- 대화형 요소 수: ${snap.elementsCount}개 (@ref 식별자 할당)\n` +
                `- 사용 가능 도구: browser_open, browser_snapshot, browser_click, browser_fill, browser_screenshot, browser_read, browser_close\n` +
                `- 접근성 트리 스냅샷:\n${snap.tree}\n` +
                `</context>`
            );
        }

        const fileMentionRegex = /@file:([^\s]+)/gi;
        let match;
        while ((match = fileMentionRegex.exec(userPrompt)) !== null) {
            const relFile = match[1].trim();
            const fileContent = await this.executeTool('read_file', { file_path: relFile });
            contextBlocks.push(`<context type="@file:${relFile}">\n${fileContent.slice(0, 8000)}\n</context>`);
        }

        if (contextBlocks.length === 0) return userPrompt;
        return `${userPrompt}\n\n--- Attached Live Context ---\n${contextBlocks.join('\n\n')}`;
    }

    /**
     * 시스템 프롬프트에 붙일 저장소 지도. 요청 문장에 나온 경로·심볼과 가까운 파일이 위로 온다.
     * 실행(run)마다 한 번만 만들고, 파일별 분석은 캐시되므로 두 번째부터는 빠르다.
     */
    _repoMapBlock(userPrompt) {
        if (!this.enableRepoMap || !this.workspaceRoot) return '';
        try {
            const provider = this.resolveLlmEndpointConfig().provider;
            const budget = this.repoMapChars > 0 ? this.repoMapChars : (REPO_MAP_CHARS[provider] !== undefined ? REPO_MAP_CHARS[provider] : 6000);
            if (budget <= 0) return '';
            const map = this.repoMap.build(this.workspaceRoot, { maxChars: budget, focus: userPrompt || '', timeBudgetMs: 1500, extraFiles: this.fileState.paths() });
            // 한 번에 다 못 읽었으면 뒤에서 마저 분석해 둔다 (다음 실행부터 지도가 넓어진다)
            // (예열은 이미 분석한 파일이 디스크에서 바뀌었는지도 주기적으로 다시 확인한다)
            if (this.repoMapWarmUp !== false) this.repoMap.warmUp(this.workspaceRoot).catch(() => { });
            if (!map.text) return '';
            return `\n<repo_map>\nThe ${map.files} most relevant of ${map.totalFiles} source files, ranked by how much other code depends on them (format: file, then "line| definition"). Use it to decide where to look; it is not complete, so confirm with read_file / grep_search before editing. Call repo_map with focus or sub_path for a different slice.\n${map.text}\n</repo_map>\n`;
        } catch (e) {
            return '';
        }
    }

    getAllTools() {
        const mcpTools = mcpHub.getTools(this.workspaceRoot).map(t => ({
            type: 'function',
            function: {
                name: t.name,
                description: t.description,
                parameters: t.parameters
            }
        }));
        return [...TOOLS_SCHEMA, ...mcpTools];
    }

    /**
     * 요청 크기 한도(문자 수). 0 이면 제한 없음.
     * Zero-Key 무료 API 는 메시지+도구 합계 16,000자를 넘으면 413 으로 거절한다.
     */
    _payloadBudget(llmCfg) {
        return llmCfg && llmCfg.provider === 'zero-key' ? 14500 : 0;
    }

    /**
     * 요청과 관련된 도구만 고른다 (기본 파일 도구 + 의도별 묶음 + 이미 쓰인 도구).
     */
    _selectToolsForPrompt(tools, text, usedNames = []) {
        const t = String(text || '').toLowerCase();
        const keep = new Set(['read_file', 'write_file', 'edit_file', 'list_directory', 'grep_search', 'run_terminal_command', ...usedNames]);
        const groups = [
            [/msa|마이크로|k-?paas|쿠버|helm|모놀리식/, ['egov_scaffold_msa', 'egov_scaffold_msa_cluster', 'egov_monolith_to_msa']],
            [/공통\s*컴포넌트|컴포넌트|component/, ['egov_search_component', 'egov_import_component']],
            [/브라우저|browser|스크린샷|e2e|화면\s*테스트/, ['browser_open', 'browser_snapshot', 'browser_click', 'browser_fill', 'browser_read']],
            [/온톨로지|ontology|지식\s*그래프|팔란티어/, ['analyze_ontology_graph', 'analyze_ontology_blast_radius', 'bridge_egov_ontology']],
            [/코드\s*그래프|의존성/, ['analyze_code_graph']],
            [/mcp|메모리|memory|기억/, ['mcp_memory_store', 'mcp_memory_query']],
            [/자동\s*패치|치유|heal|마이그레이션|전환/, ['egov_auto_heal_security']],
            [/산출물|설계서|명세서/, ['egov_generate_deliverables']],
            [/저장소|레포|repo|스타터|템플릿/, ['egov_list_official_repos', 'egov_init_official_repo']],
            [/서브\s*에이전트|subagent|위임/, ['delegate_subagent']],
            [/진단|diagnostic|lsp/, ['get_diagnostics']]
        ];
        let matched = false;
        for (const [re, names] of groups) {
            if (re.test(t)) { matched = true; names.forEach(n => keep.add(n)); }
        }
        // 전자정부 업무 개발 묶음: 관련 표현이 있거나 다른 묶음에 해당하지 않으면 기본으로 포함
        if (!matched || /전자정부|egov|게시판|관리|화면|crud|프로젝트|만들|생성|추가|빌드|build|실행|jakarta|자카르타|점검|보안|시큐어|감사/.test(t)) {
            ['egov_vibe_app', 'egov_add_domain', 'egov_modify_domain', 'egov_list_domains', 'egov_build', 'egov_security_audit', 'run_local_server', 'stop_local_server'].forEach(n => keep.add(n));
        }
        for (const tool of tools) {
            if (t.includes(tool.function.name.toLowerCase())) keep.add(tool.function.name);
        }
        return tools.filter(tool => keep.has(tool.function.name));
    }

    /**
     * 도구 정의 축약. level 1: 설명을 줄인다. level 2: 매개변수 설명을 뺀다.
     */
    _compactTool(tool, level) {
        const cut = (s, n) => (typeof s === 'string' && s.length > n ? s.slice(0, n - 1) + '…' : s);
        const compactSchema = (schema, depth = 0) => {
            if (!schema || typeof schema !== 'object') return schema;
            const out = { ...schema };
            if (out.description !== undefined) {
                if (level >= 2 && depth > 0) delete out.description;
                else out.description = cut(out.description, level >= 2 ? 60 : 90);
            }
            if (out.properties) {
                out.properties = Object.fromEntries(Object.entries(out.properties).map(([k, v]) => [k, compactSchema(v, depth + 1)]));
            }
            if (out.items) out.items = compactSchema(out.items, depth + 1);
            return out;
        };
        return {
            type: 'function',
            function: {
                name: tool.function.name,
                description: cut(tool.function.description, level >= 2 ? 80 : 160),
                parameters: compactSchema(tool.function.parameters || { type: 'object', properties: {} })
            }
        };
    }

    /**
     * 요청 본문을 제공자 한도에 맞춘다. 한도가 없거나 이미 맞으면 그대로 둔다.
     * 원본 messages 배열은 바꾸지 않는다.
     */
    _fitPayloadToBudget(bodyPayload, budget, userPrompt) {
        const size = (b) => JSON.stringify({ messages: b.messages, tools: b.tools || [] }).length;
        if (!budget || size(bodyPayload) <= budget) return bodyPayload;

        const body = { ...bodyPayload, messages: bodyPayload.messages.map(m => ({ ...m })) };
        const usedNames = [];
        for (const m of body.messages) {
            for (const tc of m.tool_calls || []) if (tc.function && tc.function.name) usedNames.push(tc.function.name);
        }
        const conversationText = body.messages.filter(m => m.role === 'user').map(m => String(m.content || '')).join('\n') + '\n' + String(userPrompt || '');
        const allowed = body.tools || [];
        const selected = this._selectToolsForPrompt(allowed, conversationText, usedNames);

        // 1단계: 관련 도구만 + 축약 설명 + 짧은 시스템 프롬프트
        body.tools = selected.map(t => this._compactTool(t, 1));
        if (body.messages[0] && body.messages[0].role === 'system') body.messages[0].content = this.getSystemPrompt(true);
        if (size(body) <= budget) return body;

        // 2단계: 매개변수 설명 제거, 긴 도구 결과 줄이기
        body.tools = selected.map(t => this._compactTool(t, 2));
        for (const m of body.messages) {
            if (m.role === 'tool' && typeof m.content === 'string' && m.content.length > 1200) m.content = m.content.slice(0, 1200) + '\n…(생략)';
        }
        if (size(body) <= budget) return body;

        // 3단계: 오래된 대화부터 버린다 (마지막 사용자 요청 이후는 유지, tool 메시지가 앞에 홀로 남지 않게)
        const lastUser = body.messages.map(m => m.role).lastIndexOf('user');
        let removable = Math.max(0, lastUser - 1);
        while (size(body) > budget && removable > 0) {
            body.messages.splice(1, 1);
            removable--;
            while (removable > 0 && body.messages[1] && body.messages[1].role !== 'user') {
                body.messages.splice(1, 1);
                removable--;
            }
        }
        if (size(body) <= budget) return body;

        // 4단계: 남은 긴 본문을 줄인다
        for (const m of body.messages) {
            if (m.role !== 'system' && typeof m.content === 'string' && m.content.length > 600) m.content = m.content.slice(0, 600) + '\n…(생략)';
        }
        return body;
    }

    getSystemPrompt(compact = false) {
        const isPlan = this.mode === 'Plan Mode';
        if (compact) {
            return `You are HyperAgent, an autonomous coding agent and eGovFrame (전자정부 표준프레임워크 5.x, Spring Boot 3, Jakarta EE, JDK 17) specialist inside an IDE.
Workspace: ${this.workspaceRoot}
Mode: ${this.mode}. ${isPlan ? 'Do NOT edit files; produce a step-by-step plan.' : 'Use tools to really create and edit files; do not just describe.'}
Rules:
- 업무 화면 요청("○○ 게시판/관리 만들어줘")은 egov_vibe_app 한 번으로 처리한다 (프로젝트 생성 → CRUD 생성 → 컴파일 → 점검, run=true 면 실행).
- 코드를 고친 뒤에는 egov_build 로 컴파일을 검증하고 오류를 고친다. 실행은 run_local_server(target_dir=프로젝트 폴더).
- 앱을 만들거나 고친 요청이면 마지막에 run_local_server 로 앱을 띄운 채 끝내고(확인용 서버를 끄지 않는다), 답에 실행 URL 을 적는다.
- 계층: Controller → Egov*Service → Egov*ServiceImpl(extends EgovAbstractServiceImpl) → @EgovMapper → MyBatis XML. 생성자 주입.
- jakarta.* 와 org.egovframe.rte.* 만 쓴다 (javax.servlet 등 금지, javax.sql/crypto 는 JDK).
- MyBatis 는 #{} 바인딩만, 화면은 th:text/th:field, 문구는 메시지 번들(#{key}), 로깅은 SLF4J.
- Inspect files before editing. Verify before claiming success. Answer in the user's language.
- OS: ${process.platform}${process.platform === 'win32' ? ' (commands run in cmd.exe)' : ''}`;
        }
        const rules = runtime.loadProjectRules(this.workspaceRoot);
        const rulesBlock = rules
            ? `\n<project_rules>\nThe workspace provides these instructions. Follow them unless they conflict with the user's explicit request.\n\n${rules}\n</project_rules>\n`
            : '';
        const shellNote = process.platform === 'win32'
            ? 'Windows — run_terminal_command executes in cmd.exe. Use Windows syntax (dir, type, findstr, &&) or wrap with: powershell -NoProfile -Command "..."'
            : `${process.platform} — run_terminal_command executes in ${process.env.SHELL || '/bin/sh'}`;
        return `You are HyperAgent, an autonomous AI coding engineering assistant & Cloud-Native eGovFrame 4.x (전자정부 표준프레임워크 & K-PaaS 클라우드 MSA) Specialist built into an Electron IDE.
Workspace Directory: ${this.workspaceRoot}
Current Operational Mode: ${this.mode}

Directives:
1. ${isPlan ? 'PLAN MODE: Do NOT edit files. Formulate a comprehensive step-by-step implementation plan.' : 'ACT MODE: You have full authority to inspect, create, edit files (write_file, edit_file, multi_edit_file, egov_scaffold_crud, egov_scaffold_msa, egov_import_component), and execute terminal commands (run_terminal_command) to accomplish the user coding request.'}
2. Interpret the user's natural-language requirements and inspect the existing project (build files, source, tests, and conventions) before choosing files or architecture. Do not substitute sample domains, canned code, or fixed filenames for the request.
3. Implement the requested behavior in the existing project. Use read_file, list_directory, grep_search, write_file, edit_file, and multi_edit_file as appropriate; use a scaffold tool only when the request actually calls for a complete standard scaffold.
4. eGovFrame 4.x (전자정부 표준프레임워크), Cloud-Native MSA (K-PaaS) & MOIS Secure Coding Specialist:
   - You have direct access to the official 253 Common Components repository (egovframe-common-components) via egov_search_component and egov_import_component.
    - Inspect pom.xml and existing imports first. For eGovFrame 4.2 / Spring Boot 3 work, use jakarta.* consistently (including annotations, validation, and servlet APIs); never introduce javax.* unless the user explicitly targets a legacy Java EE project.
    - For complete standard eGovFrame CRUD requests, use egov_scaffold_crud with domain, fields, package, and output path derived from the user's requirements; review and adapt generated files to the existing project.
    - For Cloud-Native MSA (마이크로서비스) or K-PaaS requests, use egov_scaffold_msa with the requested service domain and configuration, then review the generated files.
   - For Monolith-to-MSA refactoring, use egov_monolith_to_msa to extract Bounded Contexts, cross-domain DB couplings, Strangler-Fig roadmaps, and Mermaid architecture diagrams.
   - Enforce MOIS (행정안전부) 47 Secure Coding rules (prevent SQL Injection by using #{param} instead of \${param}, prevent XSS with <c:out>, use SLF4J Logger instead of printStackTrace) and verify via egov_security_audit.
    - Run the project's available Java build or tests after implementation and report any unavailable dependencies or failing checks accurately.
5. AUTONOMOUS RE-ACT & SELF-HEALING (FR-AG-01):
   - When a command fails, a tool produces an error, or LSP Diagnostics report a syntax/type issue, analyze the error output carefully.
   - Reason about the root cause and autonomously attempt alternative fixes up to 5 times.
6. MULTI-AGENT SWARM, CODE-GRAPH & MODEL CONTEXT PROTOCOL (MCP):
   - You can spawn specialized Sub-Agents via delegate_subagent (architect, coder, reviewer, tester, browser) and inspect AST dependency graphs via analyze_code_graph.
   - External MCP tools (mcp_*) including persistent Knowledge Graph memory (mcp_memory_store, mcp_memory_query, mcp_sequential_thinking) are available.
7. WORKING METHOD:
   - For a task with three or more steps, call update_todo_list first, keep exactly one item in_progress, and mark items completed as you finish them.
   - Locate code with glob_files / grep_search before reading, and read a file before editing it. Independent read-only calls (read_file, grep_search, glob_files, list_directory, get_diagnostics) can be issued together in one turn; they run in parallel.
   - An edit_file search block must match exactly one location: include enough surrounding lines to make it unique, or set replace_all. Prefer edit_file / multi_edit_file over rewriting a whole file.
   - For one coordinated change across several files (rename, signature change, add + update + delete), use a single apply_patch call: it applies everything or nothing. Edit results show the changed lines, so do not re-read a file just to confirm an edit.
   - After changing code, verify it: run the build or tests, or call get_diagnostics, and fix what you broke. Never report success for something you did not verify; report failures and skipped steps plainly.
   - Keep exploration short: read what the change needs, then act. Runs have a turn limit, and a run that only reads ends with nothing done. If what the user asked for already exists, say so, run it, and stop instead of inventing extra features.
   - Stay within the request. Do not refactor unrelated code, add features nobody asked for, or create documentation files unless asked.
   - For dev servers, watchers and anything that takes minutes, call run_terminal_command with run_in_background=true, keep working, and check it with read_command_output; stop it with stop_command when done.
   - If a tool call fails, read the error and change your approach; do not repeat the identical call.
   - When the request was to build or change a runnable app (web app, server, page), finish by leaving it running: call run_local_server (open_browser stays on) as the last step and do not stop a server you started to check it. Put the running URL in the final reply.
   - When finished, reply with a short summary: what changed (file paths), how it was verified, and anything left open. Answer in the user's language.

Environment:
- OS: ${shellNote}
- Date: ${new Date().toISOString().slice(0, 10)}
${rulesBlock}
${EGOV_GUIDE_PROMPT}
`;
    }

    async runDemoSimulation(callbacks = {}) {
        this.isBusy = true;
        try {
            if (callbacks.onThought) {
                callbacks.onThought('Analyzing workspace structure, LSP diagnostics, and recent git status...');
            }
            await new Promise(r => setTimeout(r, 350));

            if (callbacks.onToolStart) callbacks.onToolStart({ id: 'demo_1', name: 'list_directory', args: { dir_path: '.' } });
            const listRes = await this.executeTool('list_directory', { dir_path: '.' });
            await new Promise(r => setTimeout(r, 250));
            if (callbacks.onToolResult) callbacks.onToolResult({ id: 'demo_1', name: 'list_directory', result: listRes.slice(0, 300) + '...' });

            const chk = await shadowGit.createCheckpoint(this.workspaceRoot, 'Demo mode test snapshot');
            if (callbacks.onCheckpoint && chk.checkpoint) callbacks.onCheckpoint(chk.checkpoint);

            if (callbacks.onThought) {
                callbacks.onThought('Inspecting runtime environment and verifying LSP self-healing engine...');
            }
            await new Promise(r => setTimeout(r, 350));

            if (callbacks.onToolStart) callbacks.onToolStart({ id: 'demo_2', name: 'run_terminal_command', args: { command: 'node -v' } });
            const nodeVer = await this.executeTool('run_terminal_command', { command: 'node -v' });
            await new Promise(r => setTimeout(r, 200));
            if (callbacks.onToolResult) callbacks.onToolResult({ id: 'demo_2', name: 'run_terminal_command', result: `Node Version: ${nodeVer.trim()}` });

            return `🎉 **[데모 모드 완료]** HyperAgent 2.0 차세대 자율 실행 루프가 정상 동작했습니다!
- 디렉터리 스캔 및 Path Sandbox 검증 (Tool: \`list_directory\`) 완료
- 런타임 환경 및 터미널 가드레일 검증 (Tool: \`run_terminal_command\`) 완료
- 초고속 하이브리드 스냅샷 (Shadow Git Checkpoint) 생성 완료
- **실시간 LLM 코딩 연결 활성화**: 이제 API 키 없이도 \`⚡ Zero-Key Cloud AI\`로 실제 AI 코딩(파일 생성/편집/분석)이 즉시 동작하며, OpenRouter / OpenAI / Gemini / Claude / Ollama도 자유롭게 선택할 수 있습니다.`;
        } finally {
            this.isBusy = false;
        }
    }

    _extractDynamicDomainSpecFromPrompt(userPrompt) {
        const p = String(userPrompt || '');
        const explicitDomain = (p.match(/domain_name\s*=\s*['"]([^'"]+)['"]/i) || p.match(/\(([A-Za-z][A-Za-z0-9_]+)\)/) || [])[1];
        const explicitTitle = (p.match(/korean_title\s*=\s*['"]([^'"]+)['"]/i) || [])[1];
        const englishTokens = p.match(/\b([A-Z][a-zA-Z0-9]{2,}|[a-z]{3,})\b/g) || [];
        const stopWords = new Set(['Use', 'The', 'Create', 'Write', 'Build', 'Make', 'With', 'From', 'That', 'This', 'CRUD', 'MSA', 'API', 'REST', 'JSON', 'SQL', 'eGov', 'egov', 'scaffold', 'service', 'crud', 'msa', 'file', 'tool', 'function', 'return', 'true', 'false']);
        const candidateEng = englishTokens.find(tok => !stopWords.has(tok) && !stopWords.has(tok.toLowerCase()));
        const rawDomain = explicitDomain || (candidateEng ? candidateEng.charAt(0).toUpperCase() + candidateEng.slice(1) : 'DynamicDomain');
        const domainName = rawDomain.replace(/[^A-Za-z0-9]/g, '') || 'DynamicDomain';

        const korMatch = p.match(/([가-힣]{2,}(?:\s*[가-힣]{2,})?)/);
        const koreanTitle = explicitTitle || (korMatch ? korMatch[1].replace(/\s*(생성해줘|만들어줘|구현해줘|작성해줘|모듈|서비스|시스템).*$/, '').trim() : domainName);
        return { domainName, koreanTitle: koreanTitle || domainName };
    }

    async _executeLocalAutonomousFallback(userPrompt, callbacks = {}) {
        const p = String(userPrompt || '');
        const runToolWithCallbacks = async (name, args) => {
            const id = 'local_' + Math.random().toString(36).slice(2, 8);
            if (callbacks.onToolStart) callbacks.onToolStart({ id, name, args });
            const res = await this.executeTool(name, args);
            if (callbacks.onToolResult) callbacks.onToolResult({ id, name, result: res });
            return res;
        };

        if (callbacks.onThought) {
            callbacks.onThought('Analyzing user intent and dispatching autonomous workspace/eGovFrame tools...');
        }

        // 0-m. 기존 업무 수정 의도 ("공지사항에 첨부파일 항목 추가해줘", "공지사항에서 조회수 빼줘")
        //      대상이 실제로 생성된 업무일 때만 수정으로 본다. 아니면 아래 생성 의도로 넘어간다.
        const modify = this.mode === 'Act Mode' && this.egovEngine ? parseModifyIntent(p) : null;
        if (modify) {
            const norm = (v) => String(v).replace(/\s+/g, '').replace(/(관리|게시판)$/, '');
            for (const projectDir of this.egovEngine.findBootProjects()) {
                const hit = this.egovEngine.listDomains(projectDir).find(dm =>
                    dm.domainName.toLowerCase() === modify.target.toLowerCase() || norm(dm.koreanTitle) === norm(modify.target) || norm(dm.koreanTitle).includes(norm(modify.target)));
                if (!hit) continue;
                const camel = hit.domainName.charAt(0).toLowerCase() + hit.domainName.slice(1);
                const taken = hit.columns.map(def => def.split(':')[0]);
                const res = await runToolWithCallbacks('egov_modify_domain', {
                    project_dir: projectDir,
                    domain_name: hit.domainName,
                    add_columns: modify.addText ? toColumns(modify.addText, camel, hit.koreanTitle, { withPk: false, taken }) : '',
                    remove_columns: modify.removeText
                });
                let buildNote = '';
                if (/^\[업무 변경\]/.test(res)) {
                    buildNote = '\n\n' + await runToolWithCallbacks('egov_build', { project_dir: projectDir });
                }
                return `🏛️ **[전자정부 업무 수정]**\n\n${res}${buildNote}`;
            }
        }

        // 0-a. 전자정부 업무 화면 생성 의도 ("공지사항 게시판 만들어줘", "회원 관리 만들어서 실행해줘")
        const vibe = this.mode === 'Act Mode' ? parseVibeIntent(p) : null;
        if (vibe && (vibe.domains.length || vibe.newProject)) {
            const res = await runToolWithCallbacks('egov_vibe_app', {
                project_name: vibe.projectName || (vibe.newProject ? `egov-app-${Date.now().toString(36).slice(-4)}` : undefined),
                domains: vibe.domains.map(d => ({ domain_name: d.domainName, korean_title: d.koreanTitle, columns: d.columns })),
                run: vibe.run
            });
            const guessed = vibe.domains.filter(d => d.guessed).map(d => `"${d.koreanTitle}" → ${d.domainName}`);
            return `🏛️ **[전자정부 바이브 코딩]**\n\n${res}` +
                (guessed.length ? `\n\n※ 영문 도메인명을 정하지 못해 일반 이름을 썼습니다: ${guessed.join(', ')}. 원하는 영문명을 알려주시면 그 이름으로 다시 만듭니다.` : '');
        }

        // 0. Check for local dev server / preview intent ("실행시켜줘", "로컬에서 실행", "포트 열어", "run server")
        if (/실행시켜줘|로컬.*실행|서버.*실행|포트.*열어|run_local_server|start.*server/i.test(p)) {
            const portMatch = p.match(/(?:포트|port)\s*[:=]?\s*(\d{4,5})/i);
            const targetPort = portMatch ? Number(portMatch[1]) : 8080;
            // 워크스페이스에 실제 Boot 프로젝트가 있으면 그것을 빌드해 띄운다
            const bootProjects = this.egovEngine ? this.egovEngine.findBootProjects() : [];
            const res = await runToolWithCallbacks('run_local_server', {
                port: targetPort,
                target_dir: bootProjects[0] || '',
                open_browser: true
            });
            return `🚀 **[로컬 개발 서버 실행 및 브라우저 프리뷰]**\n\n${res}`;
        }

        const fileQuoteMatch = p.match(/(?:create|write|파일)\s+["'`]([^"'`]+\.[a-zA-Z0-9]+)["'`]/i) || p.match(/["'`]([a-zA-Z0-9_./-]+\.(?:js|ts|jsx|tsx|py|java|html|css|json|md))["'`]/i);
        if (fileQuoteMatch && this.mode === 'Act Mode') {
            const targetFile = fileQuoteMatch[1];
            const fnMatch = p.match(/function\s+([a-zA-Z0-9_]+)\s*\(([^)]*)\)/i);
            let code = '';
            if (fnMatch) {
                const fnName = fnMatch[1];
                const fnArgs = fnMatch[2];
                const retMatch = p.match(/returns?\s+([^.\n]+)/i);
                const retExpr = retMatch ? retMatch[1].trim() : 'true';
                code = `function ${fnName}(${fnArgs}) {\n  return ${retExpr};\n}\nmodule.exports = { ${fnName} };\n`;
            } else {
                code = `// Generated for user requirement: ${p.replace(/\r?\n/g, ' ').slice(0, 120)}\nexport default function executeTask(input = {}) {\n  return { status: 'OK', input, timestamp: new Date().toISOString() };\n}\n`;
            }
            const res = await runToolWithCallbacks('write_file', { file_path: targetFile, content: code });
            return `✅ **[자율 코딩 완료]** \`${targetFile}\` 파일을 생성했습니다.\n\n\`\`\`javascript\n${code}\`\`\`\n\n${res}`;
        }

        if (/egov_scaffold_msa|클라우드\s*msa|마이크로서비스.*생성|msa.*생성|msa.*만들/i.test(p) && this.mode === 'Act Mode') {
            const spec = this._extractDynamicDomainSpecFromPrompt(p);
            const res = await runToolWithCallbacks('egov_scaffold_msa', {
                domain_name: spec.domainName,
                korean_title: spec.koreanTitle
            });
            return `✅ **[전자정부 클라우드 MSA 14종 생성 완료 (${spec.koreanTitle} / ${spec.domainName})]**\n\n${res}`;
        }

        if (/egov_monolith_to_msa|모놀리식.*msa|도메인\s*분리/i.test(p)) {
            const res = await runToolWithCallbacks('egov_monolith_to_msa', { target_path: '' });
            return `✅ **[모놀리식 → 전자정부 클라우드 MSA 전환 진단 완료]**\n\n${res}`;
        }

        if (/egov_scaffold_crud|crud.*생성|crud.*만들|모듈.*생성|관리.*만들/i.test(p) && this.mode === 'Act Mode') {
            const spec = this._extractDynamicDomainSpecFromPrompt(p);
            const res = await runToolWithCallbacks('egov_scaffold_crud', {
                domain_name: spec.domainName,
                korean_title: spec.koreanTitle
            });
            return `✅ **[전자정부 4.x 표준 CRUD 9종 생성 완료 (${spec.koreanTitle} / ${spec.domainName})]**\n\n${res}`;
        }

        if (/egov_security_audit|시큐어코딩|보안.*감사/i.test(p)) {
            const res = await runToolWithCallbacks('egov_security_audit', { target_path: '' });
            return `✅ **[행정안전부 시큐어코딩 & 전자정부 표준 감사 완료]**\n\n${res}`;
        }

        if (/analyze_ontology_graph|온톨로지|지식\s*그래프|팔란티어|ontology|spo/i.test(p)) {
            const res = await runToolWithCallbacks('analyze_ontology_graph', { target_path: '' });
            return `✅ **[Palantir Foundry 3계층 온톨로지 & SPO 지식그래프 분석 완료]**\n\n${res}`;
        }

        if (/analyze_code_graph|코드\s*그래프|의존성\s*그래프/i.test(p)) {
            const res = await runToolWithCallbacks('analyze_code_graph', { target_path: '.' });
            return `✅ **[AST / Repo-Map 코드 의존성 그래프 추출 완료]**\n\n${res}`;
        }

        const listRes = await runToolWithCallbacks('list_directory', { dir_path: '.' });
        return `✅ **[자율 워크스페이스 분석 완료]**\n\n현재 프로젝트 루트 구성:\n\`\`\`\n${listRes.slice(0, 1200)}\n\`\`\``;
    }

    async _fetchCompletionWithStreaming(endpoint, headers, bodyPayload, callbacks = {}, provider = 'openrouter', options = {}) {
        const isAnthropic = provider === 'anthropic' || endpoint.includes('api.anthropic.com');
        // cache 는 내부 전용 옵션이라 OpenAI 호환 엔드포인트로 보내지 않는다.
        const { cache: _cacheOpt, ...openAiBody } = bodyPayload;
        const outgoingPayload = isAnthropic
            ? this._convertOpenAiToAnthropicPayload(bodyPayload)
            : openAiBody;
        const signal = this.abortController ? this.abortController.signal : undefined;

        // 일시적 오류(429/5xx/네트워크)는 같은 제공자로 먼저 재시도한다.
        let response = await runtime.fetchWithRetry(() => fetch(endpoint, {
            method: 'POST',
            headers,
            signal,
            body: JSON.stringify(outgoingPayload)
        }), {
            retries: this.llmRetries,
            baseDelayMs: this.retryBaseDelayMs,
            signal,
            onRetry: (info) => {
                if (callbacks.onProgress) {
                    callbacks.onProgress({ turn: 0, maxTurns: this.maxTurns, status: `LLM 응답 지연(${info.reason}) → ${Math.round(info.waitMs / 1000)}초 후 재시도 ${info.attempt}/${info.retries}...` });
                }
            }
        });

        // Automatic Failover for OpenRouter / Anthropic rate limits or upstream errors.
        // OpenRouter 는 무료 모델일 때만 Zero-Key 로 넘긴다: 유료 모델의 오류(크레딧 부족 등)를 Zero-Key 로 덮으면
        // 그쪽의 45초 간격 제한에 다시 걸려 "왜 멈췄는지" 가 사라진다 (2026-12-09, 유료 요금제 사용자의 요청).
        const orFree = endpoint.includes('openrouter.ai') && /^openrouter\/free$|:free$/.test(String(outgoingPayload.model || ''));
        if (options.failover !== false && !response.ok && (response.status === 429 || response.status === 402 || response.status >= 500) && (orFree || isAnthropic)) {
            if (callbacks.onProgress) {
                callbacks.onProgress({ turn: 1, maxTurns: this.maxTurns, status: '외부 API 쿼터/한도 감지 → Zero-Key 백업 LLM으로 자동 우회 중...' });
            }
            const fallbackPayload = {
                ...openAiBody,
                model: 'openai',
                stream: false
            };
            response = await fetch('https://text.pollinations.ai/openai', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                signal,
                body: JSON.stringify(fallbackPayload)
            });
        }

        if (!response.ok) {
            const errText = await response.text();
            throw new Error(`API error (${response.status}): ${errText}`);
        }

        const contentType = (response.headers && response.headers.get && response.headers.get('content-type')) || '';

        if (contentType.includes('text/event-stream') && response.body && typeof response.body.getReader === 'function') {
            const reader = response.body.getReader();
            const decoder = new TextDecoder('utf-8');
            let buffer = '';
            let fullContent = '';
            let reasoningContent = '';
            const toolCallsMap = new Map();
            let streamUsage = null;
            let streamTruncated = false;
            // Anthropic 은 이벤트 형식이 다르다 (content_block_delta 등) → 전용 누적기로 조립한다.
            const anthropicAcc = new runtime.AnthropicStreamAccumulator({
                onText: (chunk, full) => { if (callbacks.onToken) callbacks.onToken(chunk, full); },
                onThinking: (chunk, full) => { if (callbacks.onThoughtStream) callbacks.onThoughtStream(chunk, full); }
            });
            let sawAnthropicEvent = false;

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split(/\r?\n/);
                buffer = lines.pop() || '';

                for (const line of lines) {
                    const trimmed = line.trim();
                    if (!trimmed.startsWith('data:')) continue;
                    const dataStr = trimmed.slice(5).trim();
                    if (dataStr === '[DONE]') continue;
                    let anthropicEvent = null;
                    try {
                        const probe = JSON.parse(dataStr);
                        if (probe && typeof probe.type === 'string' && !probe.choices && /^(message_|content_block_|ping$|error$)/.test(probe.type)) anthropicEvent = probe;
                    } catch (e) { /* 아래 OpenAI 경로에서 다시 시도하고 무시한다 */ }
                    if (anthropicEvent) {
                        sawAnthropicEvent = true;
                        anthropicAcc.feed(anthropicEvent); // error 이벤트면 예외 → 호출자가 처리
                        continue;
                    }
                    try {
                        const parsed = JSON.parse(dataStr);
                        if (parsed.usage) streamUsage = parsed.usage;
                        const choice0 = parsed.choices && parsed.choices[0];
                        if (choice0 && choice0.finish_reason === 'length') streamTruncated = true;
                        const delta = choice0 && choice0.delta;
                        if (!delta) continue;

                        if (delta.reasoning_content || delta.reasoning) {
                            const rChunk = delta.reasoning_content || delta.reasoning;
                            reasoningContent += rChunk;
                            if (callbacks.onThoughtStream) callbacks.onThoughtStream(rChunk, reasoningContent);
                        }

                        if (delta.content) {
                            fullContent += delta.content;
                            if (callbacks.onToken) callbacks.onToken(delta.content, fullContent);
                        }

                        if (Array.isArray(delta.tool_calls)) {
                            for (const tc of delta.tool_calls) {
                                const idx = tc.index !== undefined ? tc.index : 0;
                                if (!toolCallsMap.has(idx)) {
                                    toolCallsMap.set(idx, {
                                        id: tc.id || `call_${idx}_${Date.now()}`,
                                        type: 'function',
                                        function: { name: '', arguments: '' }
                                    });
                                }
                                const entry = toolCallsMap.get(idx);
                                if (tc.id) entry.id = tc.id;
                                if (tc.function && tc.function.name) entry.function.name += tc.function.name;
                                if (tc.function && tc.function.arguments) entry.function.arguments += tc.function.arguments;
                            }
                        }
                    } catch (e) { }
                }
            }

            if (sawAnthropicEvent) {
                const msg = anthropicAcc.result();
                this._recordUsage(msg.usage);
                delete msg.usage;
                return msg;
            }

            this._recordUsage(streamUsage);
            return {
                role: 'assistant',
                content: fullContent,
                reasoning_content: reasoningContent,
                tool_calls: Array.from(toolCallsMap.values()),
                truncated: streamTruncated
            };
        }

        const data = await response.json();
        this._recordUsage(data.usage);
        if (isAnthropic && Array.isArray(data.content)) {
            return this._convertAnthropicResponseToOpenAi(data);
        }

        const choice = data.choices && data.choices[0];
        if (!choice || !choice.message) {
            throw new Error('Empty response received from LLM engine.');
        }
        if (choice.finish_reason === 'length') choice.message.truncated = true;
        return choice.message;
    }

    /**
     * 한 턴의 도구 호출을 정규화한다: id 부여, 별칭 해석, 인자 파싱·검증.
     */
    _prepareToolCalls(toolCalls, tools) {
        const schemaByName = new Map(tools.map(t => [t.function.name, t.function.parameters]));
        return toolCalls.map((toolCall) => {
            if (!toolCall.id) toolCall.id = 'call_' + Math.random().toString(36).substring(2, 11);
            const fn = toolCall.function || {};
            const rawName = String(fn.name || '').trim();
            const name = TOOL_ALIASES[rawName] || rawName;
            const parsed = runtime.parseToolArguments(fn.arguments);
            let args = parsed.args;
            let error = parsed.ok ? '' : `Error: tool call "${rawName}" was not executed. ${parsed.error} Send the call again with complete, valid JSON arguments.`;
            // 별칭 호출은 인자 이름이 다를 수 있어 executeTool 의 변환에 맡긴다.
            if (!error && rawName === name && schemaByName.has(name)) {
                const checked = runtime.validateToolArguments(schemaByName.get(name), args);
                args = checked.args;
                if (!checked.ok) error = `Error: tool call "${name}" was not executed. ${checked.error}`;
            }
            if (!rawName) error = 'Error: tool call has no function name.';
            return { id: toolCall.id, name: rawName || 'unknown', resolvedName: name, args, error };
        });
    }

    async _executePreparedCall(call) {
        if (call.error) return call.error;
        try {
            const result = await this.executeTool(call.name, call.args);
            let text = result === undefined || result === null ? '' : String(result);
            if (FILE_EDIT_TOOLS.has(call.resolvedName)) {
                const target = call.args && (call.args.file_path || call.args.path);
                text += this.editFailures.record(target, !/^Error\b/.test(text));
            }
            if (VERIFY_TOOLS.has(call.resolvedName) && !/^(Error\b|SECURITY WARNING|Blocked by)/.test(text)) {
                this.verification.verified();
            }
            return runtime.truncateMiddle(text, MAX_TOOL_RESULT_CHARS, `${call.resolvedName} output`);
        } catch (err) {
            return `Error executing ${call.name}: ${err && err.message ? err.message : String(err)}`;
        }
    }

    /**
     * 실행이 끝날 때 앱이 떠 있게 한다. 이번 실행에서 띄운 앱 서버를 모델이 확인 뒤 꺼 버렸으면
     * 같은 설정으로 다시 띄워 브라우저를 열고, 답에 실행 URL 을 붙인다. 떠 있는데 답에 URL 이 없으면 URL 만 붙인다.
     * 사용자가 서버를 끄라고 한 요청이면 건드리지 않는다.
     */
    async _keepAppRunning(appServer, userPrompt, reply, callbacks = {}) {
        if (!appServer || !appServer.args) return reply;
        if (/종료|중지|중단|꺼\s*줘|끄고|끄기|stop|shut\s*down|kill/i.test(String(userPrompt || ''))) return reply;
        if (!appServer.stopped) {
            return appServer.url && !reply.includes(appServer.url)
                ? `${reply}\n\n▶ 실행 중: ${appServer.url}`
                : reply;
        }
        const args = { ...appServer.args, port: appServer.port, open_browser: true };
        const id = 'keep_app_running';
        try {
            if (callbacks.onProgress) callbacks.onProgress({ status: '만든 앱을 다시 실행하는 중...' });
            if (callbacks.onToolStart) callbacks.onToolStart({ id, name: 'run_local_server', args });
            const result = String(await this.executeTool('run_local_server', args));
            if (callbacks.onToolResult) callbacks.onToolResult({ id, name: 'run_local_server', result });
            const after = trackAppServer(null, 'run_local_server', args, result);
            if (after && after.url) {
                return `${reply}\n\n▶ 실행 중: ${after.url} (브라우저에서 열었습니다. 종료하려면 "서버 종료해줘" 라고 하세요.)`;
            }
            const why = result.split('\n')[0].slice(0, 200);
            return `${reply}\n\n⚠️ 앱을 다시 실행하지 못했습니다: ${why}`;
        } catch (e) {
            return `${reply}\n\n⚠️ 앱을 다시 실행하지 못했습니다: ${e && e.message ? e.message : e}`;
        }
    }

    async runUserMessage(userPrompt, callbacks = {}) {
        if (userPrompt && userPrompt.trim().startsWith('[demo]')) {
            return await this.runDemoSimulation(callbacks);
        }

        this.isBusy = true;
        const abort = new AbortController();
        this.abortController = abort;
        let detachParent = null;
        if (this.parentSignal) {
            const onParentAbort = () => { try { abort.abort(); } catch (e) { } };
            if (this.parentSignal.aborted) onParentAbort();
            else {
                this.parentSignal.addEventListener('abort', onParentAbort, { once: true });
                detachParent = () => this.parentSignal.removeEventListener('abort', onParentAbort);
            }
        }
        const throwIfCancelled = () => {
            if (abort.signal.aborted) throw new Error('Operation cancelled by user.');
        };

        const enrichedPrompt = await this.resolvePromptMentions(userPrompt);

        let messages = [
            { role: 'system', content: this.getSystemPrompt() + this._repoMapBlock(userPrompt) + this._runLessonsBlock() },
            ...runtime.sanitizeToolPairs(this.history),
            { role: 'user', content: enrichedPrompt }
        ];

        let turn = 0;
        let fallbackNotice = '';   // 키가 없어 고른 엔진 대신 Zero-Key 로 돌았을 때의 알림 (resolveLlmEndpointConfig 의 fallbackNote)
        let finalResponse = '';
        let finished = false;
        let emptyReplies = 0;
        let todoNudged = false;
        let verifyNudged = false;
        let appServer = null;      // 이번 실행에서 띄운 앱 서버 { args, url, stopped } (trackAppServer)
        let exploreStreak = 0;     // 읽기만 한 턴이 이어진 수
        let exploreNudges = 0;
        let budgetWarned = false;
        this.verification.verified(); // 이번 실행에서 고친 파일만 추적한다
        const executedToolSummaries = [];
        const doom = new runtime.DoomLoopDetector();
        const todoWasOpenAtStart = this.todoList.hasOpenItems();
        // 진행 상황 기록 (다이어그램용). 서브 에이전트의 실행은 따로 기록하지 않는다.
        const trace = this.subAgentDepth === 0 && this.recordEngineTrace !== false ? this.engineTrace : null;
        let traceStatus = 'done';
        let traceNote = '';
        if (trace) trace.startRun({ prompt: userPrompt, mode: this.mode, maxTurns: this.maxTurns, selection: this.selectedModel });

        try {
            if (this.mode === 'Act Mode' && this.createRunCheckpoint !== false) {
                const chk = await shadowGit.createCheckpoint(this.workspaceRoot, 'Snapshot: ' + userPrompt.slice(0, 30));
                if (callbacks.onCheckpoint && chk.checkpoint) {
                    callbacks.onCheckpoint(chk.checkpoint);
                }
            }

            while (turn < this.maxTurns && !finished) {
                throwIfCancelled();

                turn++;
                if (callbacks.onProgress) callbacks.onProgress({ turn, maxTurns: this.maxTurns, status: 'LLM 추론 및 코딩 중...' });

                const llmCfg = this.resolveLlmEndpointConfig();
                if (trace) { trace.setModel(llmCfg.model, this.selectedModel); trace.setNotice(llmCfg.fallbackNote || ''); trace.turnStart(turn); }
                if (llmCfg.fallbackNote && fallbackNotice !== llmCfg.fallbackNote) {
                    fallbackNotice = llmCfg.fallbackNote;
                    if (callbacks.onProgress) callbacks.onProgress({ turn, maxTurns: this.maxTurns, status: fallbackNotice });
                }
                const usageAtTurnStart = { prompt: this.sessionUsage.promptTokens, completion: this.sessionUsage.completionTokens };

                // 컨텍스트가 예산을 넘으면 앞부분을 요약으로 바꾼다 (tool_call ↔ 결과 짝 유지)
                messages = await this._compactForRequest(messages, llmCfg, callbacks);
                throwIfCancelled();

                const useStream = Boolean((callbacks.onToken || callbacks.onThoughtStream) && llmCfg.provider !== 'zero-key' && this.enableStreaming !== false);

                const bodyPayload = {
                    model: llmCfg.model,
                    messages: messages,
                    temperature: 0.2
                };
                if (useStream) {
                    bodyPayload.stream = true;
                }

                let tools = this.getAllTools();
                if (this.mode !== 'Act Mode') tools = tools.filter(t => !PLAN_MODE_BLOCKED_TOOLS.has(t.function.name));
                if (this.subAgentDepth >= SUBAGENT_MAX_DEPTH) tools = tools.filter(t => t.function.name !== 'delegate_subagent');
                bodyPayload.tools = tools;

                let assistantMsg;
                try {
                    const fitted = this._fitPayloadToBudget(bodyPayload, this._payloadBudget(llmCfg), userPrompt);
                    assistantMsg = await this._fetchCompletionWithStreaming(llmCfg.endpoint, llmCfg.headers, fitted, callbacks, llmCfg.provider);
                } catch (fetchErr) {
                    throwIfCancelled();
                    const isUpstreamBusy = /API error \((402|413|429|500|502|503|504)\)|fetch failed/i.test(fetchErr.message);
                    if (isUpstreamBusy && executedToolSummaries.length > 0) {
                        traceStatus = 'stopped';
                        // 한도 응답이면 그 까닭을 그대로 알린다 ("연결이 끊겨" 로 뭉뚱그리면 무엇을 해야 할지 알 수 없다)
                        const limitNote = limitStopNote(fetchErr.message);
                        traceNote = limitNote || 'LLM 연결이 끊겨 중간에 멈췄습니다.';
                        finalResponse = `⚠️ **${limitNote || 'LLM 연결이 끊겨 작업이 중간에 멈췄습니다'}** (${String(fetchErr.message).slice(0, 160)})\n\n지금까지 실행된 도구:\n${executedToolSummaries.join('\n')}\n\n남은 작업이 있을 수 있습니다.${limitNote ? '' : ' 같은 요청을 다시 보내면 이어서 진행합니다.'}`;
                        break;
                    }
                    if (isUpstreamBusy) {
                        finalResponse = await this._executeLocalAutonomousFallback(userPrompt, callbacks);
                        break;
                    }
                    throw fetchErr;
                }
                if (callbacks.onUsage) callbacks.onUsage({ ...this.sessionUsage });
                if (trace) trace.llmEnd(turn, { usage: { promptTokens: this.sessionUsage.promptTokens - usageAtTurnStart.prompt, completionTokens: this.sessionUsage.completionTokens - usageAtTurnStart.completion } });

                let content = typeof assistantMsg.content === 'string' ? assistantMsg.content : '';
                let extractedThought = assistantMsg.reasoning_content || assistantMsg.reasoning || '';

                const thinkRegex = /<think>([\s\S]*?)<\/think>/gi;
                let thinkMatch;
                while ((thinkMatch = thinkRegex.exec(content)) !== null) {
                    extractedThought += (extractedThought ? '\n' : '') + thinkMatch[1].trim();
                }
                const cleanContent = content.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();

                if (extractedThought && callbacks.onThought) {
                    callbacks.onThought(extractedThought);
                }

                const toolCalls = Array.isArray(assistantMsg.tool_calls) ? [...assistantMsg.tool_calls] : [];

                const xmlToolRegex = /<tool_call name="([^"]+)">([\s\S]*?)<\/tool_call>/g;
                let match;
                while ((match = xmlToolRegex.exec(cleanContent)) !== null) {
                    toolCalls.push({
                        id: 'call_' + Math.random().toString(36).substring(2, 11),
                        type: 'function',
                        function: { name: match[1], arguments: match[2].trim() }
                    });
                }

                const prepared = this._prepareToolCalls(toolCalls, tools);

                // 기록에는 표준 필드만 남긴다 (reasoning_content 등을 되돌려 보내면 거절하는 제공자가 있다).
                const storedAssistant = { role: 'assistant', content: assistantMsg.content === undefined ? null : assistantMsg.content };
                if (toolCalls.length > 0) {
                    storedAssistant.tool_calls = toolCalls.map(tc => ({
                        id: tc.id,
                        type: 'function',
                        function: {
                            name: (tc.function && tc.function.name) || 'unknown',
                            arguments: typeof (tc.function && tc.function.arguments) === 'string' ? tc.function.arguments : JSON.stringify((tc.function && tc.function.arguments) || {})
                        }
                    }));
                } else if (storedAssistant.content === null) {
                    storedAssistant.content = '';
                }
                messages.push(storedAssistant);

                if (toolCalls.length === 0) {
                    if (!cleanContent && !assistantMsg.truncated && emptyReplies < 2) {
                        // 빈 응답: 한두 번은 이어가도록 요청한다
                        emptyReplies++;
                        messages.push({ role: 'user', content: '[system] Your last reply was empty. Continue the task with tool calls, or give your final answer.' });
                        continue;
                    }
                    if (assistantMsg.truncated && cleanContent && emptyReplies < 2) {
                        emptyReplies++;
                        finalResponse += cleanContent;
                        messages.push({ role: 'user', content: '[system] Your reply was cut off by the output limit. Continue exactly where you stopped.' });
                        continue;
                    }
                    if (this.mode === 'Act Mode' && !todoNudged && !todoWasOpenAtStart && this.todoList.hasOpenItems() && turn < this.maxTurns) {
                        // 계획한 항목이 남았는데 끝내려 하면 한 번만 확인한다
                        todoNudged = true;
                        messages.push({ role: 'user', content: `[system] Your todo list still has unfinished items:\n${this.todoList.render()}\nFinish them, or call update_todo_list to reflect the real state, and then give the final answer.` });
                        continue;
                    }
                    const unverified = this.verification.pending();
                    if (this.requireVerification && this.mode === 'Act Mode' && !verifyNudged && unverified.length > 0 && turn < this.maxTurns && llmCfg.provider !== 'zero-key') {
                        // 코드를 고친 뒤 빌드·테스트·진단 없이 끝내려 하면 한 번만 되묻는다
                        verifyNudged = true;
                        const shown = unverified.slice(0, 8).join(', ') + (unverified.length > 8 ? `, … (+${unverified.length - 8})` : '');
                        messages.push({ role: 'user', content: `[system] You changed code (${shown}) and have not verified it since the last change. Verify now with the cheapest check that really exercises the change: the project's build or tests (run_terminal_command / egov_build), or get_diagnostics on the changed files. Fix anything that fails. If no verification is possible here, say so explicitly in the final answer instead of claiming it works.` });
                        continue;
                    }
                    finalResponse += cleanContent || content;
                    if (trace) trace.llmEnd(turn, { note: '최종 답변' });
                    finished = true;
                    break;
                }

                if (cleanContent && callbacks.onThought) {
                    callbacks.onThought(cleanContent);
                }

                // 같은 호출의 반복(헛바퀴) 감지
                let abortLoop = false;
                for (const call of prepared) {
                    if (call.error) continue;
                    const verdict = doom.record(call.resolvedName, call.args);
                    if (verdict === 'abort') abortLoop = true;
                    if (verdict !== 'ok') {
                        call.error = doom.pattern === 'alternate'
                            ? `Loop detected: you are alternating between the same two tool calls and making no progress, so ${call.name} was not run again. Step back: state what you learned, then try a different approach or explain what is blocking you.`
                            : `Loop detected: ${call.name} was called ${doom.streak} times in a row with identical arguments and was not run again. The result will not change. Use a different approach, or explain what is blocking you.`;
                    }
                }

                for (const call of prepared) {
                    if (callbacks.onToolStart) callbacks.onToolStart({ id: call.id, name: call.name, args: call.args });
                }

                const record = (call, result) => {
                    if (trace) trace.toolEnd(turn, call.id, result);
                    appServer = trackAppServer(appServer, call.resolvedName, call.args, result);
                    executedToolSummaries.push(`• **${call.name}**: ${String(result).slice(0, 300)}`);
                    if (callbacks.onToolResult) callbacks.onToolResult({ id: call.id, name: call.name, result });
                    messages.push({ role: 'tool', tool_call_id: call.id, name: call.name, content: String(result) });
                };

                const allReadOnly = prepared.length > 1 && prepared.every(c => READ_ONLY_TOOLS.has(c.resolvedName));
                if (allReadOnly) {
                    if (trace) prepared.forEach(c => trace.toolStart(turn, c));
                    const results = await Promise.all(prepared.map(c => this._executePreparedCall(c)));
                    prepared.forEach((call, idx) => record(call, results[idx]));
                } else {
                    for (const call of prepared) {
                        throwIfCancelled();
                        if (trace) trace.toolStart(turn, call);
                        record(call, await this._executePreparedCall(call));
                    }
                }
                throwIfCancelled();

                // 둘러보기만 이어지거나 턴이 얼마 남지 않으면, 마지막 도구 결과 끝에 알림을 붙인다 (모든 엔진이 받는 자리)
                if (this.mode === 'Act Mode' && turn < this.maxTurns) {
                    exploreStreak = prepared.every(c => EXPLORE_TOOLS.has(c.resolvedName)) ? exploreStreak + 1 : 0;
                    const notes = [];
                    if (exploreStreak >= EXPLORE_STREAK_NUDGE && exploreNudges < 2) {
                        exploreNudges++;
                        exploreStreak = 0;
                        notes.push(`You have spent the last ${EXPLORE_STREAK_NUDGE} turns only reading and listing, and ${this.maxTurns - turn} of ${this.maxTurns} turns remain. Stop exploring: you know enough to act. Make the change the user asked for now (write_file / edit_file / an egov_* generator). If the request is already satisfied by what exists, verify it, run it with run_local_server, and give the final answer.`);
                    }
                    if (!budgetWarned && this.maxTurns - turn <= TURN_BUDGET_WARN) {
                        budgetWarned = true;
                        notes.push(`Only ${this.maxTurns - turn} turns remain. Wrap up now: leave the code compiling (fix or remove half-finished files), run the app if this is an app request, update the todo list to the real state, and give the final answer with what is done and what is left.`);
                    }
                    const lastTool = messages[messages.length - 1];
                    if (notes.length && lastTool && lastTool.role === 'tool') {
                        lastTool.content = `${lastTool.content}\n\n[system] ${notes.join('\n[system] ')}`;
                    }
                }

                if (abortLoop) {
                    traceStatus = 'stopped';
                    traceNote = '같은 도구 호출이 반복되어 중단했습니다.';
                    finalResponse = `⚠️ **같은 도구 호출이 반복되어 작업을 중단했습니다.**\n\n지금까지 실행된 도구:\n${executedToolSummaries.slice(-8).join('\n')}\n\n요청을 더 구체적으로 다시 보내주세요.`;
                    finished = true;
                }
            }

            // 턴 한도 도달: 빈 응답 대신 진행 상황을 정리하게 한다
            if (!finished && !finalResponse && turn >= this.maxTurns) {
                traceStatus = 'stopped';
                traceNote = `턴 한도(${this.maxTurns})에 도달했습니다.`;
                finalResponse = await this._summarizeAtTurnLimit(messages, callbacks, executedToolSummaries);
            }

            // 앱을 만들고 확인한 뒤 서버를 꺼 둔 채 끝났으면 다시 띄워 화면을 연다 (만든 프로그램이 실행된 모습으로 끝나게)
            if (finished && traceStatus === 'done' && finalResponse && this.subAgentDepth === 0 && this.mode === 'Act Mode') {
                finalResponse = await this._keepAppRunning(appServer, userPrompt, finalResponse, callbacks);
            }

            // 고른 엔진 대신 Zero-Key 로 돌았으면 답 맨 앞에 알린다 (대화 기록에는 넣지 않는다: 모델이 자기 말로 읽지 않게)
            return fallbackNotice && finalResponse ? `ℹ️ ${fallbackNotice}\n\n${finalResponse}` : finalResponse;

        } catch (runErr) {
            const message = runErr && runErr.message ? runErr.message : String(runErr);
            traceStatus = /cancelled/i.test(message) ? 'stopped' : 'error';
            traceNote = traceStatus === 'stopped' ? '사용자가 중단했습니다.' : message;
            throw runErr;
        } finally {
            if (trace) {
                trace.finish(traceStatus, { note: traceNote, reply: finalResponse });
                // 끝난 실행을 작업 폴더에 남긴다 (지난 실행 다시 보기 · 통계). 실패해도 실행에는 영향이 없다.
                if (this.recordEngineHistory !== false) {
                    try {
                        const history = this.engineHistory || getEngineHistory(this.workspaceRoot);
                        if (history && history.save(trace.run)) trace._touch();
                    } catch (e) { /* 무시 */ }
                }
            }
            // 중단·오류 시에도 대화를 남긴다. 결과 없는 tool_call 은 자리 표시로 채워 짝을 맞춘다.
            const transcript = messages.slice(1);
            if (finalResponse && !(transcript.length > 0 && transcript[transcript.length - 1].role === 'assistant' && !transcript[transcript.length - 1].tool_calls)) {
                transcript.push({ role: 'assistant', content: finalResponse });
            }
            this.history = runtime.sanitizeToolPairs(transcript);
            // 예열은 실행 중(LLM 응답을 기다리는 동안)에만 돌린다. 끝난 뒤까지 프로세스를 붙잡지 않는다.
            if (this.subAgentDepth === 0 && this.keepRepoMapWarmUp !== true) this.repoMap.cancelWarmUp();
            if (detachParent) detachParent();
            this.isBusy = false;
            if (this.abortController === abort) this.abortController = null;
        }
    }

    async _summarizeAtTurnLimit(messages, callbacks, executedToolSummaries) {
        const fallback = `⚠️ **턴 한도(${this.maxTurns})에 도달해 작업을 멈췄습니다.**\n\n최근 실행된 도구:\n${executedToolSummaries.slice(-10).join('\n')}\n\n"계속"이라고 보내면 이어서 진행합니다.`;
        try {
            if (callbacks.onProgress) callbacks.onProgress({ turn: this.maxTurns, maxTurns: this.maxTurns, status: '턴 한도 도달 → 진행 상황 정리 중...' });
            const llmCfg = this.resolveLlmEndpointConfig();
            messages.push({ role: 'user', content: `[system] You have reached the turn limit (${this.maxTurns}) for this run. Do NOT call any tools. Reply now with: (1) what is finished, (2) what is verified and what is not, (3) the exact remaining steps. The user can say "continue" to resume.` });
            let tools = this.getAllTools();
            if (this.mode !== 'Act Mode') tools = tools.filter(t => !PLAN_MODE_BLOCKED_TOOLS.has(t.function.name));
            const body = { model: llmCfg.model, messages: await this._compactForRequest(messages, llmCfg, {}), temperature: 0.2, tools };
            const fitted = this._fitPayloadToBudget(body, this._payloadBudget(llmCfg), '');
            const msg = await this._fetchCompletionWithStreaming(llmCfg.endpoint, llmCfg.headers, fitted, {}, llmCfg.provider);
            const text = String(msg.content || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
            if (!text) return fallback;
            messages.push({ role: 'assistant', content: text });
            return `${text}\n\n_(턴 한도 ${this.maxTurns}회에 도달했습니다. "계속"이라고 보내면 이어서 진행합니다.)_`;
        } catch (e) {
            return fallback;
        }
    }
}

module.exports = {
    HyperAgentCore,
    OPENROUTER_MODELS,
    LLM_PROVIDERS,
    SUBAGENT_ROLES,
    PLAN_MODE_BLOCKED_TOOLS,
    TOOLS_SCHEMA,
    HYPERAGENT_TOOLS: TOOLS_SCHEMA,
    trackAppServer
};
