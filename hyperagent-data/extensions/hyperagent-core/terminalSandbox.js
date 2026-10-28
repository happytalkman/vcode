const path = require('path');

class TerminalSandbox {
    constructor() {
        this.dangerousPatterns = [
            { regex: /\brm\s+-(rf|fr|r)\b/i, reason: 'Recursive forced deletion (rm -rf)' },
            { regex: /\brmdir\s+\/[sS]\b/i, reason: 'Windows recursive directory deletion (rmdir /s)' },
            { regex: /\bdel\s+\/[fF]\s+\/[sS]\b/i, reason: 'Windows recursive forced deletion (del /f /s)' },
            { regex: /\bformat\s+[a-zA-Z]:/i, reason: 'Disk format command' },
            { regex: /\bmkfs\b/i, reason: 'Filesystem creation command' },
            { regex: /\b(curl|wget)\b.*\|\s*(ba|z|pw)?sh/i, reason: 'Remote script execution via pipe' },
            { regex: /\bRemove-Item\b.*-Recurse.*-Force/i, reason: 'PowerShell forced recursive removal' },
            { regex: /\bdrop\s+(database|table)\b/i, reason: 'Database destructive drop command' },
            { regex: /\bpowershell(\.exe)?\b.*-(e|enc|encodedcommand)\b/i, reason: 'Obfuscated PowerShell encoded command' },
            { regex: /\breg\s+delete\b/i, reason: 'Windows Registry deletion command' },
            { regex: /\bshutdown\s+(\/[sSrR]|-h|-r)\b/i, reason: 'System shutdown/reboot command' }
        ];
    }

    checkCommandSafety(command) {
        if (!command || typeof command !== 'string') {
            return { safe: true };
        }

        for (const pattern of this.dangerousPatterns) {
            if (pattern.regex.test(command)) {
                return {
                    safe: false,
                    reason: pattern.reason,
                    command
                };
            }
        }

        return { safe: true };
    }

    /**
     * Validates that a target path stays strictly inside the workspace root
     * to prevent path traversal (../../) vulnerabilities.
     */
    validateWorkspacePath(workspaceRoot, relativeOrAbsPath) {
        if (!workspaceRoot) {
            return { valid: false, error: 'Workspace root is not configured.' };
        }
        const resolvedRoot = path.resolve(workspaceRoot);
        const resolvedTarget = path.resolve(resolvedRoot, relativeOrAbsPath || '.');

        const rootWithSep = resolvedRoot.endsWith(path.sep) ? resolvedRoot : resolvedRoot + path.sep;
        const isInside =
            resolvedTarget === resolvedRoot ||
            resolvedTarget.startsWith(rootWithSep) ||
            resolvedTarget.toLowerCase() === resolvedRoot.toLowerCase() ||
            resolvedTarget.toLowerCase().startsWith(rootWithSep.toLowerCase());

        if (!isInside) {
            return {
                valid: false,
                error: `Security Guardrail: Path traversal blocked (${relativeOrAbsPath} resolves outside workspace root).`,
                resolvedPath: resolvedTarget
            };
        }

        return {
            valid: true,
            resolvedPath: resolvedTarget,
            relativePath: path.relative(resolvedRoot, resolvedTarget).replace(/\\/g, '/')
        };
    }
}

module.exports = new TerminalSandbox();
