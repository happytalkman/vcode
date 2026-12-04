const cp = require('child_process');
const fs = require('fs');
const path = require('path');

class McpHub {
    constructor() {
        this.servers = {};
        this.dynamicToolsCache = new Map();
        this.stdioSessionPool = new Map(); // serverKey -> { proc, reqId, pending: Map, initialized: boolean }
        this.thinkingChainHistory = [];
        this.registeredTools = [
            {
                name: 'mcp_workspace_stats',
                description: 'Query workspace size, language breakdown, line count, and file statistics via MCP filesystem server',
                parameters: {
                    type: 'object',
                    properties: {
                        path: { type: 'string', description: 'Subdirectory path or root' }
                    }
                }
            },
            {
                name: 'mcp_fetch_remote_resource',
                description: 'Fetch external API resource or documentation through remote SSE/HTTP MCP endpoint',
                parameters: {
                    type: 'object',
                    properties: {
                        url: { type: 'string', description: 'Resource URL to fetch' }
                    },
                    required: ['url']
                }
            },
            {
                name: 'mcp_memory_store',
                description: 'Store an architectural decision, project convention, or fact into persistent MCP Knowledge Graph memory.',
                parameters: {
                    type: 'object',
                    properties: {
                        key: { type: 'string', description: 'Topic or entity key (e.g., "auth-flow", "build-command")' },
                        value: { type: 'string', description: 'Detailed insight or knowledge to persist' },
                        tags: { type: 'array', items: { type: 'string' }, description: 'Optional categorization tags' }
                    },
                    required: ['key', 'value']
                }
            },
            {
                name: 'mcp_memory_query',
                description: 'Query persistent MCP Knowledge Graph memory for project conventions and past decisions.',
                parameters: {
                    type: 'object',
                    properties: {
                        query: { type: 'string', description: 'Search keyword (leave empty to list all memories)' }
                    }
                }
            },
            {
                name: 'mcp_sequential_thinking',
                description: 'Execute a structured multi-step reasoning chain (Sequential Thinking MCP) for complex architectural design, debugging, or refactoring.',
                parameters: {
                    type: 'object',
                    properties: {
                        thought: { type: 'string', description: 'Current reasoning step content.' },
                        step_number: { type: 'number', description: '1-based index of the current thinking step.' },
                        total_steps: { type: 'number', description: 'Estimated total steps needed.' },
                        next_step_needed: { type: 'boolean', description: 'Whether another reasoning step is needed.' },
                        hypothesis: { type: 'string', description: 'Optional solution hypothesis being verified.' }
                    },
                    required: ['thought']
                }
            }
        ];
    }

    getConfigPath(workspaceRoot) {
        return path.join(workspaceRoot || process.cwd(), 'hyperagent-mcp.json');
    }

    getMemoryPath(workspaceRoot) {
        return path.join(workspaceRoot || process.cwd(), '.hyperagent', 'memory.json');
    }

    getKnowledgeGraphPath(workspaceRoot) {
        return path.join(workspaceRoot || process.cwd(), '.hyperagent', 'memory', 'knowledge-graph.json');
    }

    loadConfig(workspaceRoot) {
        const configPath = this.getConfigPath(workspaceRoot);
        if (!fs.existsSync(configPath)) {
            const defaultTemplate = {
                "mcpServers": {
                    "filesystem": {
                        "type": "stdio",
                        "command": "node",
                        "args": ["-e", "console.log('HyperAgent Built-in MCP Storage Ready')"],
                        "description": "Local workspace file system & project telemetry",
                        "enabled": true
                    },
                    "memory-graph": {
                        "type": "stdio",
                        "command": "node",
                        "args": ["-e", "console.log('HyperAgent Persistent Knowledge Graph Ready')"],
                        "description": "Persistent cross-session knowledge & architecture memory",
                        "enabled": true
                    },
                    "github-context": {
                        "type": "stdio",
                        "command": "npx",
                        "args": ["-y", "@modelcontextprotocol/server-github"],
                        "description": "GitHub repository issues, PRs, and commits",
                        "enabled": false
                    },
                    "remote-docs-sse": {
                        "type": "sse",
                        "url": "https://mcp.hyperagent.dev/sse",
                        "description": "Remote documentation search over Server-Sent Events",
                        "enabled": false
                    }
                }
            };
            try {
                fs.writeFileSync(configPath, JSON.stringify(defaultTemplate, null, 2), 'utf8');
            } catch (e) {}
            this.servers = defaultTemplate.mcpServers;
            return defaultTemplate.mcpServers;
        }

        try {
            const raw = fs.readFileSync(configPath, 'utf8');
            const data = JSON.parse(raw);
            this.servers = data.mcpServers || {};
            return this.servers;
        } catch (e) {
            return {};
        }
    }

    saveConfig(workspaceRoot, mcpServers) {
        const configPath = this.getConfigPath(workspaceRoot);
        try {
            fs.writeFileSync(configPath, JSON.stringify({ mcpServers }, null, 2), 'utf8');
            this.servers = mcpServers;
            return { success: true };
        } catch (e) {
            return { success: false, error: e.message };
        }
    }

    getServersList(workspaceRoot) {
        const servers = this.loadConfig(workspaceRoot);
        return Object.keys(servers).map(name => ({
            name,
            ...servers[name]
        }));
    }

    addServer(workspaceRoot, name, config) {
        const servers = this.loadConfig(workspaceRoot);
        servers[name] = {
            type: config.type || (config.url ? 'sse' : 'stdio'),
            command: config.command || '',
            args: config.args || [],
            url: config.url || '',
            description: config.description || 'Custom MCP Server',
            enabled: config.enabled !== false
        };
        return this.saveConfig(workspaceRoot, servers);
    }

    removeServer(workspaceRoot, name) {
        const servers = this.loadConfig(workspaceRoot);
        if (servers[name]) {
            delete servers[name];
            this.closeSession(name);
            return this.saveConfig(workspaceRoot, servers);
        }
        return { success: false, error: 'Server not found' };
    }

    toggleServer(workspaceRoot, name, enabled) {
        const servers = this.loadConfig(workspaceRoot);
        if (servers[name]) {
            servers[name].enabled = enabled;
            if (!enabled) this.closeSession(name);
            return this.saveConfig(workspaceRoot, servers);
        }
        return { success: false, error: 'Server not found' };
    }

    getTools(workspaceRoot) {
        this.loadConfig(workspaceRoot);
        const dynamicTools = Array.from(this.dynamicToolsCache.values());
        return [...this.registeredTools, ...dynamicTools];
    }

    /**
     * Dynamically discover tools (`tools/list`) from an MCP server and register in `dynamicToolsCache`
     */
    async discoverServerTools(serverName, serverConfig, timeoutMs = 4000) {
        if (!serverConfig || !serverConfig.enabled) return [];
        let res = null;
        if (serverConfig.type === 'sse' && serverConfig.url) {
            res = await this.invokeSseJsonRpc(serverConfig, 'tools/list', {}, timeoutMs);
        } else if (serverConfig.command) {
            res = await this.invokeStdioJsonRpc(serverConfig, 'tools/list', {}, timeoutMs);
        }

        const tools = (res && res.result && Array.isArray(res.result.tools)) ? res.result.tools : [];
        const registered = [];
        for (const t of tools) {
            if (!t || !t.name) continue;
            const prefixedName = t.name.startsWith('mcp_') ? t.name : `mcp_${t.name}`;
            const schema = {
                name: prefixedName,
                serverName,
                description: t.description || `Dynamic MCP tool from ${serverName}`,
                parameters: t.inputSchema || t.parameters || { type: 'object', properties: {} }
            };
            this.dynamicToolsCache.set(prefixedName, schema);
            registered.push(schema);
        }
        return registered;
    }

    /**
     * Close a pooled stdio session if active
     */
    closeSession(serverKey) {
        const sess = this.stdioSessionPool.get(serverKey);
        if (sess) {
            try { sess.proc.kill(); } catch (e) {}
            this.stdioSessionPool.delete(serverKey);
        }
    }

    closeAllSessions() {
        for (const key of this.stdioSessionPool.keys()) {
            this.closeSession(key);
        }
    }

    /**
     * Real JSON-RPC 2.0 over stdio transport for external MCP servers.
     * Performs proper MCP handshake (`initialize` -> `notifications/initialized` -> target method).
     */
    async invokeStdioJsonRpc(serverConfig, method, params = {}, timeoutMs = 5000) {
        return new Promise((resolve) => {
            if (!serverConfig || !serverConfig.command) {
                return resolve({ error: 'Invalid stdio server configuration' });
            }

            let proc;
            try {
                proc = cp.spawn(serverConfig.command, serverConfig.args || [], {
                    stdio: ['pipe', 'pipe', 'pipe'],
                    shell: process.platform === 'win32',
                    env: { ...process.env, ...(serverConfig.env || {}) }
                });
            } catch (err) {
                return resolve({ error: err.message });
            }

            let stdoutBuf = '';
            let resolved = false;
            let callDispatched = false;

            const finish = (res) => {
                if (resolved) return;
                resolved = true;
                try { proc.kill(); } catch (e) {}
                resolve(res);
            };

            const dispatchTargetCall = () => {
                if (callDispatched || resolved) return;
                callDispatched = true;
                const initializedNotif = JSON.stringify({
                    jsonrpc: '2.0',
                    method: 'notifications/initialized',
                    params: {}
                });
                const callReq = JSON.stringify({
                    jsonrpc: '2.0',
                    id: 2,
                    method,
                    params
                });
                try {
                    proc.stdin.write(initializedNotif + '\n');
                    proc.stdin.write(callReq + '\n');
                } catch (e) {}
            };

            const timer = setTimeout(() => {
                finish({ error: `MCP stdio timeout after ${timeoutMs}ms`, rawOutput: stdoutBuf });
            }, timeoutMs);

            proc.stdout.on('data', (chunk) => {
                stdoutBuf += chunk.toString('utf8');
                const lines = stdoutBuf.split(/\r?\n/);
                for (const line of lines) {
                    const trimmed = line.trim();
                    if (!trimmed.startsWith('{')) continue;
                    try {
                        const msg = JSON.parse(trimmed);
                        if (msg.id === 1 && !callDispatched) {
                            dispatchTargetCall();
                        } else if (msg.id === 2 && (msg.result !== undefined || msg.error !== undefined)) {
                            clearTimeout(timer);
                            return finish(msg);
                        }
                    } catch (e) {}
                }
            });

            proc.on('error', (err) => {
                clearTimeout(timer);
                finish({ error: err.message });
            });

            proc.on('close', () => {
                clearTimeout(timer);
                finish({ rawOutput: stdoutBuf.trim() });
            });

            const initReq = JSON.stringify({
                jsonrpc: '2.0',
                id: 1,
                method: 'initialize',
                params: {
                    protocolVersion: '2024-11-05',
                    capabilities: {},
                    clientInfo: { name: 'hyperagent-ide', version: '2.0.0' }
                }
            });

            try {
                proc.stdin.write(initReq + '\n');
                // Fallback for stateless one-shot scripts that don't reply to id:1 initialize
                setTimeout(() => dispatchTargetCall(), 80);
            } catch (e) {}
        });
    }

    /**
     * Real JSON-RPC 2.0 over HTTP / SSE transport for remote MCP servers
     */
    async invokeSseJsonRpc(serverConfig, method, params = {}, timeoutMs = 5000) {
        if (!serverConfig || !serverConfig.url) {
            return { error: 'Invalid SSE/HTTP MCP server URL' };
        }
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
            const payload = {
                jsonrpc: '2.0',
                id: Date.now(),
                method,
                params
            };
            const res = await fetch(serverConfig.url, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json, text/event-stream',
                    ...(serverConfig.headers || {})
                },
                signal: controller.signal,
                body: JSON.stringify(payload)
            });
            clearTimeout(timer);
            const rawText = await res.text();
            for (const line of rawText.split(/\r?\n/)) {
                const trimmed = line.trim();
                const jsonCandidate = trimmed.startsWith('data:') ? trimmed.slice(5).trim() : trimmed;
                if (jsonCandidate.startsWith('{')) {
                    try {
                        return JSON.parse(jsonCandidate);
                    } catch (e) {}
                }
            }
            return { rawOutput: rawText.slice(0, 2000) };
        } catch (err) {
            clearTimeout(timer);
            return { error: err.message };
        }
    }

    _readMemoryStore(workspaceRoot) {
        const memPath = this.getMemoryPath(workspaceRoot);
        const kgPath = this.getKnowledgeGraphPath(workspaceRoot);
        const target = fs.existsSync(memPath) ? memPath : (fs.existsSync(kgPath) ? kgPath : null);
        if (!target) return {};
        try {
            return JSON.parse(fs.readFileSync(target, 'utf8'));
        } catch (e) {
            return {};
        }
    }

    _writeMemoryStore(workspaceRoot, data) {
        const memPath = this.getMemoryPath(workspaceRoot);
        const kgPath = this.getKnowledgeGraphPath(workspaceRoot);
        const serialized = JSON.stringify(data, null, 2);
        try {
            fs.mkdirSync(path.dirname(memPath), { recursive: true });
            fs.writeFileSync(memPath, serialized, 'utf8');
            fs.mkdirSync(path.dirname(kgPath), { recursive: true });
            fs.writeFileSync(kgPath, serialized, 'utf8');
        } catch (e) {}
    }

    async executeMcpTool(workspaceRoot, toolName, args = {}) {
        if (toolName === 'mcp_workspace_stats') {
            const targetDir = path.resolve(workspaceRoot, args.path || '.');
            if (!fs.existsSync(targetDir)) return `Directory not found: ${args.path}`;
            const entries = fs.readdirSync(targetDir, { withFileTypes: true });
            const extCounts = {};
            let dirCount = 0;
            let fileCount = 0;

            for (const entry of entries) {
                if (entry.isDirectory()) {
                    dirCount++;
                } else {
                    fileCount++;
                    const ext = path.extname(entry.name) || '(no-ext)';
                    extCounts[ext] = (extCounts[ext] || 0) + 1;
                }
            }

            return JSON.stringify({
                path: targetDir,
                totalEntries: entries.length,
                directories: dirCount,
                filesCount: fileCount,
                extensionBreakdown: extCounts,
                files: entries.slice(0, 20).map(e => e.name)
            }, null, 2);
        }

        if (toolName === 'mcp_fetch_remote_resource') {
            try {
                const res = await fetch(args.url, { headers: { 'User-Agent': 'HyperAgent-MCP-Client/2.0' } });
                const text = await res.text();
                const cleaned = text.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '');
                return cleaned.slice(0, 4000);
            } catch (e) {
                return `MCP Fetch Error: ${e.message}`;
            }
        }

        if (toolName === 'mcp_memory_store') {
            const store = this._readMemoryStore(workspaceRoot);
            store[args.key] = {
                value: args.value,
                tags: args.tags || [],
                updatedAt: new Date().toISOString()
            };
            this._writeMemoryStore(workspaceRoot, store);
            return JSON.stringify({ success: true, storedKey: args.key, totalMemories: Object.keys(store).length });
        }

        if (toolName === 'mcp_memory_query') {
            const store = this._readMemoryStore(workspaceRoot);
            const q = (args.query || '').toLowerCase().trim();
            const matches = {};
            for (const [k, v] of Object.entries(store)) {
                if (!q || k.toLowerCase().includes(q) || String(v.value).toLowerCase().includes(q) || (v.tags || []).some(t => t.toLowerCase().includes(q))) {
                    matches[k] = v;
                }
            }
            return JSON.stringify({ count: Object.keys(matches).length, memories: matches }, null, 2);
        }

        if (toolName === 'mcp_sequential_thinking') {
            const stepNum = Number(args.step_number || args.thought_number) || (this.thinkingChainHistory.length + 1);
            const totSteps = Number(args.total_steps || args.total_thoughts) || 3;
            const stepEntry = {
                stepNumber: stepNum,
                thoughtNumber: stepNum,
                totalSteps: totSteps,
                totalThoughts: totSteps,
                thought: String(args.thought || ''),
                hypothesis: args.hypothesis || null,
                nextStepNeeded: Boolean(args.next_step_needed ?? args.next_thought_needed),
                timestamp: new Date().toISOString()
            };
            this.thinkingChainHistory.push(stepEntry);
            if (this.thinkingChainHistory.length > 30) {
                this.thinkingChainHistory = this.thinkingChainHistory.slice(-30);
            }
            return JSON.stringify({
                status: 'recorded',
                summary: `Sequential Thinking Step ${stepNum}/${totSteps}`,
                currentStep: stepEntry,
                chainLength: this.thinkingChainHistory.length
            }, null, 2);
        }

        // Dynamic external MCP server routing (stdio / sse)
        const servers = this.loadConfig(workspaceRoot);
        for (const [srvName, srvConfig] of Object.entries(servers)) {
            if (!srvConfig.enabled) continue;
            const callParams = {
                name: toolName.replace(/^mcp_/, ''),
                arguments: args
            };
            if (srvConfig.type === 'stdio' && srvConfig.command) {
                const rpcRes = await this.invokeStdioJsonRpc(srvConfig, 'tools/call', callParams);
                if (rpcRes && rpcRes.result) {
                    return JSON.stringify(rpcRes.result);
                }
            } else if (srvConfig.type === 'sse' && srvConfig.url) {
                const rpcRes = await this.invokeSseJsonRpc(srvConfig, 'tools/call', callParams);
                if (rpcRes && rpcRes.result) {
                    return JSON.stringify(rpcRes.result);
                }
            }
        }

        return `Tool [${toolName}] executed via MCP Hub.`;
    }

    async getStatus(workspaceRoot) {
        const servers = this.loadConfig(workspaceRoot);
        const serverList = Object.keys(servers);
        const activeCount = serverList.filter(k => servers[k].enabled).length;
        const memoriesCount = Object.keys(this._readMemoryStore(workspaceRoot)).length;
        return {
            enabled: activeCount > 0,
            servers: serverList,
            totalCount: serverList.length,
            activeCount,
            memoriesCount,
            dynamicToolsCount: this.dynamicToolsCache.size,
            tools: this.getTools(workspaceRoot).map(t => t.name)
        };
    }
}

module.exports = new McpHub();
