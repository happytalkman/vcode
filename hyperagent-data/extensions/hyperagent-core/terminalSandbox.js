const path = require('path');

class TerminalSandbox {
    constructor() {
        this.dangerousPatterns = [
            { regex: /\brm\s+(-[rRfF]+\b|-[rRfF]\s+-[rRfF]\b)/i, reason: 'Recursive forced deletion (rm -rf / rm -r -f)' },
            { regex: /\brmdir\s+\/[sS]\b/i, reason: 'Windows recursive directory deletion (rmdir /s)' },
            { regex: /\bdel\s+(\/[fFsSqQ]\s*){2,}/i, reason: 'Windows recursive forced deletion (del /f /s)' },
            { regex: /\bformat\s+[a-zA-Z]:/i, reason: 'Disk format command' },
            { regex: /\bmkfs(\.[a-zA-Z0-9]+)?\b/i, reason: 'Filesystem creation command' },
            { regex: /\b(curl|wget)\b.*\|\s*(ba|z|pw)?sh/i, reason: 'Remote script execution via pipe' },
            { regex: /\b(Remove-Item|ri|del|erase|rmdir)\b(?=[\s\S]*-(Recurse|r)\b)(?=[\s\S]*-(Force|f)\b)/i, reason: 'PowerShell forced recursive removal' },
            { regex: /\bdrop\s+(database|table|schema)\b/i, reason: 'Database destructive drop command' },
            { regex: /\btruncate\s+table\b/i, reason: 'Database destructive truncate command' },
            { regex: /\bpowershell(\.exe)?\b.*-(e|enc|encodedcommand)\b/i, reason: 'Obfuscated PowerShell encoded command' },
            { regex: /\breg\s+delete\b/i, reason: 'Windows Registry deletion command' },
            { regex: /\bshutdown\s+(\/[sSrR]|-h|-r)\b/i, reason: 'System shutdown/reboot command' },
            { regex: /\bgit\s+reset\s+--hard\b/i, reason: 'Destructive Git hard reset (git reset --hard)' },
            { regex: /\bgit\s+clean\s+-[a-zA-Z]*f[a-zA-Z]*d/i, reason: 'Destructive Git untracked clean (git clean -fd)' },
            { regex: /:\(\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/, reason: 'Shell fork bomb detected' },
            { regex: /\bdd\s+if=/i, reason: 'Low-level raw block device write (dd if=)' }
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
