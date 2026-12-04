let vscode;
try {
    vscode = require('vscode');
} catch (e) {
    vscode = {
        Range: class { constructor(a, b) { this.start = a; this.end = b; } },
        Position: class { constructor(l, c) { this.line = l; this.character = c; } },
        Selection: class { constructor(a, b) { this.anchor = a; this.active = b; } },
        InlineCompletionItem: class { constructor(t, r) { this.insertText = t; this.range = r; } },
        InlineCompletionList: class { constructor(items) { this.items = items; } }
    };
}

class HyperAgentInlineCompletionProvider {
    constructor(agentCore) {
        this.agentCore = agentCore;
        this.debounceMs = 260;
        this.enabled = true;
        this.cache = new Map();
        this.maxCacheSize = 60;
        this.activeTimer = null;
        this.activeAbortController = null;
        this.lastPredictedLocation = null;
        this.onPredictionUpdated = null; // Optional callback: (prediction) => void
    }

    _getCached(key) {
        if (!this.cache.has(key)) return null;
        const val = this.cache.get(key);
        this.cache.delete(key);
        this.cache.set(key, val);
        return val;
    }

    _setCached(key, val) {
        if (this.cache.size >= this.maxCacheSize) {
            const oldestKey = this.cache.keys().next().value;
            this.cache.delete(oldestKey);
        }
        this.cache.set(key, val);
    }

    /**
     * Next-Edit Prediction (NEP): Finds the next logical edit target in the document
     * such as TODO/FIXME markers, unimplemented stubs, empty blocks, or nearby LSP diagnostics.
     */
    predictNextEditLocation(document, currentPosition) {
        if (!document || typeof document.lineCount !== 'number') return null;
        const startLine = currentPosition ? currentPosition.line : 0;
        const maxScan = Math.min(document.lineCount, startLine + 80);

        const patterns = [
            { regex: /\/\/\s*(TODO|FIXME|NEXT_EDIT|IMPLEMENT)/i, reason: 'TODO/FIXME marker' },
            { regex: /#\s*(TODO|FIXME|NEXT_EDIT)/i, reason: 'Comment TODO marker' },
            { regex: /throw new Error\(['"]Not implemented/i, reason: 'Unimplemented method stub' },
            { regex: /\b(pass|return\s+null;\s*\/\/\s*stub)\b/i, reason: 'Placeholder stub' }
        ];

        // 1. Scan forward from current cursor position
        for (let i = startLine + 1; i < maxScan; i++) {
            const text = document.lineAt(i).text;
            for (const pat of patterns) {
                if (pat.regex.test(text)) {
                    const pred = {
                        line: i,
                        character: text.length,
                        preview: text.trim(),
                        reason: pat.reason
                    };
                    this.lastPredictedLocation = pred;
                    if (typeof this.onPredictionUpdated === 'function') {
                        this.onPredictionUpdated(pred);
                    }
                    return pred;
                }
            }
        }

        // 2. Wrap-around scan from top of file up to startLine
        for (let i = 0; i < startLine; i++) {
            const text = document.lineAt(i).text;
            for (const pat of patterns) {
                if (pat.regex.test(text)) {
                    const pred = {
                        line: i,
                        character: text.length,
                        preview: text.trim(),
                        reason: pat.reason
                    };
                    this.lastPredictedLocation = pred;
                    if (typeof this.onPredictionUpdated === 'function') {
                        this.onPredictionUpdated(pred);
                    }
                    return pred;
                }
            }
        }

        // 3. Check VS Code LSP diagnostics on this document if available
        if (vscode && vscode.languages && typeof vscode.languages.getDiagnostics === 'function' && document.uri) {
            try {
                const diags = vscode.languages.getDiagnostics(document.uri) || [];
                const errDiag = diags.find(d => (d.severity === 0 || d.severity === 1) && d.range && d.range.start.line !== startLine);
                if (errDiag) {
                    const targetLine = errDiag.range.start.line;
                    const text = document.lineAt(targetLine).text;
                    const pred = {
                        line: targetLine,
                        character: errDiag.range.start.character || text.length,
                        preview: `[Diagnostic] ${errDiag.message}`,
                        reason: 'LSP diagnostic issue'
                    };
                    this.lastPredictedLocation = pred;
                    if (typeof this.onPredictionUpdated === 'function') {
                        this.onPredictionUpdated(pred);
                    }
                    return pred;
                }
            } catch (e) {}
        }

        return null;
    }

    /**
     * Moves the active VS Code editor cursor directly to the next predicted edit location.
     */
    jumpToNextEdit(editor) {
        if (!editor || !editor.document) return null;
        const currentPos = editor.selection ? editor.selection.active : new vscode.Position(0, 0);
        const target = this.predictNextEditLocation(editor.document, currentPos);
        if (!target) return null;

        const pos = new vscode.Position(target.line, target.character);
        if (vscode.Selection) {
            editor.selection = new vscode.Selection(pos, pos);
        }
        if (typeof editor.revealRange === 'function') {
            editor.revealRange(new vscode.Range(pos, pos));
        }
        return target;
    }

    _waitDebounce(ms, token) {
        if (this.activeTimer) {
            clearTimeout(this.activeTimer);
            this.activeTimer = null;
        }
        if (this.activeAbortController) {
            try { this.activeAbortController.abort(); } catch (e) {}
            this.activeAbortController = null;
        }

        return new Promise((resolve) => {
            if (token && token.isCancellationRequested) {
                return resolve(false);
            }
            const timer = setTimeout(() => {
                this.activeTimer = null;
                resolve(true);
            }, ms);
            this.activeTimer = timer;

            if (token && typeof token.onCancellationRequested === 'function') {
                token.onCancellationRequested(() => {
                    clearTimeout(timer);
                    if (this.activeAbortController) {
                        try { this.activeAbortController.abort(); } catch (e) {}
                    }
                    resolve(false);
                });
            }
        });
    }

    async provideInlineCompletionItems(document, position, context, token) {
        if (!this.enabled) {
            return null;
        }

        // Update Next-Edit Prediction in the background when typing
        try {
            this.predictNextEditLocation(document, position);
        } catch (e) {}

        const line = document.lineAt(position.line).text;
        if (line.trim().length < 2) {
            return null;
        }

        const prefixRange = new vscode.Range(
            new vscode.Position(Math.max(0, position.line - 30), 0),
            position
        );
        const suffixRange = new vscode.Range(
            position,
            new vscode.Position(Math.min(document.lineCount - 1, position.line + 15), 0)
        );

        const prefix = document.getText(prefixRange);
        const suffix = document.getText(suffixRange);
        const cacheKey = `${prefix.slice(-250)}|CURSOR|${suffix.slice(0, 120)}`;

        const cached = this._getCached(cacheKey);
        if (cached) {
            const item = new vscode.InlineCompletionItem(cached, new vscode.Range(position, position));
            return new vscode.InlineCompletionList([item]);
        }

        const shouldProceed = await this._waitDebounce(this.debounceMs, token);
        if (!shouldProceed || (token && token.isCancellationRequested)) {
            return null;
        }

        this.activeAbortController = new AbortController();

        try {
            const llmCfg = typeof this.agentCore.resolveLlmEndpointConfig === 'function'
                ? this.agentCore.resolveLlmEndpointConfig()
                : {
                    provider: 'zero-key',
                    endpoint: 'https://text.pollinations.ai/openai',
                    model: 'openai',
                    headers: { 'Content-Type': 'application/json' }
                };

            const prompt = `You are a low-latency FIM (Fill-In-the-Middle) code completion engine. Output ONLY the raw code continuation that fits between <PREFIX> and <SUFFIX>. Do not repeat the prefix, and do not output markdown fences or explanations.\n\n<PREFIX>\n${prefix}\n</PREFIX>\n<SUFFIX>\n${suffix}\n</SUFFIX>`;

            const res = await fetch(llmCfg.endpoint, {
                method: 'POST',
                headers: llmCfg.headers,
                signal: this.activeAbortController.signal,
                body: JSON.stringify({
                    model: llmCfg.model,
                    messages: [{ role: 'user', content: prompt }],
                    temperature: 0.05,
                    max_tokens: 80
                })
            });

            if (!res.ok || (token && token.isCancellationRequested)) return null;

            const data = await res.json();
            const text = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
            if (!text) return null;

            const cleanText = text.replace(/^```[a-zA-Z0-9_-]*\r?\n?/i, '').replace(/\r?\n?```$/i, '');
            if (!cleanText.trim()) return null;

            this._setCached(cacheKey, cleanText);

            const item = new vscode.InlineCompletionItem(cleanText, new vscode.Range(position, position));
            return new vscode.InlineCompletionList([item]);

        } catch (e) {
            return null;
        } finally {
            this.activeAbortController = null;
        }
    }
}

module.exports = HyperAgentInlineCompletionProvider;
