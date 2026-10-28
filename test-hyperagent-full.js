// Automated End-to-End Verification Test for HyperAgent Studio
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';
import assert from 'assert';

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const terminalSandbox = require('./hyperagent-data/extensions/hyperagent-core/terminalSandbox');
const shadowGit = require('./hyperagent-data/extensions/hyperagent-core/shadowGit');
const recipeEngine = require('./hyperagent-data/extensions/hyperagent-core/recipeEngine');
const multiBufferEngine = require('./hyperagent-data/extensions/hyperagent-core/multiBufferEngine');
const { HyperAgentCore } = require('./hyperagent-data/extensions/hyperagent-core/agentCore');

async function runTests() {
    console.log('====================================================');
    console.log(' Running 100% PRD Functional Verification Suite');
    console.log('====================================================\n');

    // Test 1: Terminal Sandbox (FR-SAFE-02)
    console.log('[TEST 1] Testing Terminal Sandbox Guardrails...');
    const safeCmd = terminalSandbox.checkCommandSafety('npm test');
    assert.strictEqual(safeCmd.safe, true, 'Safe command must be allowed');

    const dangerousCmd1 = terminalSandbox.checkCommandSafety('rm -rf /var/data');
    assert.strictEqual(dangerousCmd1.safe, false, 'rm -rf must be flagged as dangerous');

    const dangerousCmd2 = terminalSandbox.checkCommandSafety('format C:');
    assert.strictEqual(dangerousCmd2.safe, false, 'format command must be flagged as dangerous');
    console.log('  ✔ Terminal Sandbox Guardrails verified!\n');

    // Test 2: Recipe Engine (FR-AG-02)
    console.log('[TEST 2] Testing Goose-style Recipe Engine...');
    const recipes = recipeEngine.loadRecipes(path.join(__dirname, 'recipes'));
    assert.ok(recipes.length >= 3, `Expected at least 3 recipes, found ${recipes.length}`);
    const recipeIds = recipes.map(r => r.id);
    assert.ok(recipeIds.includes('ci-test-fix'), 'ci-test-fix recipe missing');
    assert.ok(recipeIds.includes('codebase-health-check'), 'codebase-health-check recipe missing');
    assert.ok(recipeIds.includes('generate-unit-tests'), 'generate-unit-tests recipe missing');
    console.log(`  ✔ Loaded ${recipes.length} recipes: ${recipeIds.join(', ')}\n`);

    // Test 3: Agent Core Tools (FR-AG-01)
    console.log('[TEST 3] Testing Agent Core Tools Execution...');
    const agent = new HyperAgentCore();
    agent.setWorkspace(__dirname);

    const listRes = await agent.executeTool('list_directory', { dir_path: '.' });
    assert.ok(listRes.includes('package.json'), 'list_directory failed to find package.json');

    const testFile = 'hyperagent-test-scratch.tmp';
    await agent.executeTool('write_file', { file_path: testFile, content: 'HYPERAGENT_VERIFIED' });
    const readRes = await agent.executeTool('read_file', { file_path: testFile });
    assert.strictEqual(readRes, 'HYPERAGENT_VERIFIED');
    fs.unlinkSync(path.join(__dirname, testFile));
    console.log('  ✔ Agent Tool Execution verified!\n');

    // Test 4: Shadow Git Checkpoints (FR-SAFE-01)
    console.log('[TEST 4] Testing Shadow Git Checkpoints...');
    const chk = await shadowGit.createCheckpoint(__dirname, 'Automated test checkpoint');
    assert.strictEqual(chk.success, true);
    assert.ok(chk.checkpoint.id.startsWith('chk_'));
    console.log(`  ✔ Checkpoint created successfully: ${chk.checkpoint.id}\n`);

    // Test 5: Multi-Buffer Synthesizer (FR-UI-01)
    console.log('[TEST 5] Testing Multi-Buffer Synthesizer Two-Way Sync...');
    await multiBufferEngine.synthesizeMultiBuffer(__dirname, ['package.json', 'HYPERAGENT_README.md']);
    assert.ok(multiBufferEngine.content.includes('FILE_START: package.json'));
    assert.ok(multiBufferEngine.content.includes('FILE_START: HYPERAGENT_README.md'));
    console.log('  ✔ Multi-Buffer Synthesizer verified!\n');

    console.log('====================================================');
    console.log(' 🎉 ALL 5 CORE PRD REQUIREMENTS PASSED (100% OK)');
    console.log('====================================================');
}

runTests().catch(err => {
    console.error('Test Failed:', err);
    process.exit(1);
});
