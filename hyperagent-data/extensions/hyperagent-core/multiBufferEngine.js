let vscode;
try {
    vscode = require('vscode');
} catch (e) {
    vscode = {
        EventEmitter: class { constructor() { this.event = () => {}; } fire() {} },
        Uri: { parse: (s) => ({ fsPath: s }) },
        workspace: { findFiles: async () => [] },
        window: { showInformationMessage: () => {}, showErrorMessage: () => {} }
    };
}
const fs = require('fs');
const path = require('path');

class MultiBufferContentProvider {
    constructor() {
        this.onDidChangeEmitter = new vscode.EventEmitter();
        this.onDidChange = this.onDidChangeEmitter.event;
        this.content = '// Multi-Buffer Virtual Canvas (Zed-Style)\n';
        this.activeFiles = [];
        this.workspaceRoot = '';
    }

    provideTextDocumentContent(uri) {
        return this.content;
    }

    async synthesizeMultiBuffer(workspaceRoot, filePaths = []) {
        this.workspaceRoot = workspaceRoot;
        let buffer = `// =====================================================================\n`;
        buffer += `//  [Zed-Style Multi-Buffer Virtual Canvas - Two-Way Sync Enabled]\n`;
        buffer += `//  Edit code directly in any section and press Ctrl+S to save changes to disk.\n`;
        buffer += `// =====================================================================\n\n`;

        if (filePaths.length === 0) {
            const files = await vscode.workspace.findFiles('**/*.{ts,js,json,md}', '**/node_modules/**', 5);
            filePaths = files.map(f => path.relative(workspaceRoot, f.fsPath));
        }
        this.activeFiles = filePaths;

        for (const relPath of filePaths) {
            const absPath = path.resolve(workspaceRoot, relPath);
            if (!fs.existsSync(absPath)) continue;

            const content = fs.readFileSync(absPath, 'utf8');

            buffer += `// ──────────────── FILE_START: ${relPath} ────────────────\n`;
            buffer += content.trimEnd() + '\n';
            buffer += `// ──────────────── FILE_END: ${relPath} ────────────────\n\n`;
        }

        this.content = buffer;
        this.onDidChangeEmitter.fire(vscode.Uri.parse('hyperagent-multibuffer://view/workspace-synthesis.ts'));
    }

    // Two-Way Sync: parse blocks and write back to actual files on disk
    async saveBackToDisk(document) {
        if (!this.workspaceRoot) return;
        const text = document.getText();
        const blockRegex = /\/\/ ──────────────── FILE_START: (.+?) ────────────────\r?\n([\s\S]*?)\/\/ ──────────────── FILE_END: \1 ────────────────/g;

        let match;
        let updatedCount = 0;

        while ((match = blockRegex.exec(text)) !== null) {
            const relPath = match[1].trim();
            const newContent = match[2];
            const absPath = path.resolve(this.workspaceRoot, relPath);

            try {
                if (fs.existsSync(absPath)) {
                    fs.writeFileSync(absPath, newContent, 'utf8');
                    updatedCount++;
                }
            } catch (e) {
                vscode.window.showErrorMessage(`Multi-Buffer Sync failed for ${relPath}: ${e.message}`);
            }
        }

        if (updatedCount > 0) {
            vscode.window.showInformationMessage(`💾 [Multi-Buffer Sync] Successfully saved ${updatedCount} files to disk!`);
        }
    }
}

module.exports = new MultiBufferContentProvider();
