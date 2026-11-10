#!/usr/bin/env node
/**
 * HyperAgent CLI - OpenCode-Style Headless Terminal AI Coding Agent (FR-AG-03)
 * Supports:
 *   hyperagent --tui                     # Launch full OpenCode-style TUI
 *   hyperagent "Your task description"   # Headless one-shot execution
 *   hyperagent --recipe <recipe-id>      # Execute Goose automation recipe
 *   hyperagent --model <model-id>        # Switch OpenRouter Free model
 *   hyperagent --package-vsix            # Package HyperAgent Core extension into .vsix
 *   hyperagent --serve [port]            # Launch Live AI Coding Engine & Preview Server
 */

const readline = require('readline');
const path = require('path');
const fs = require('fs');
const { HyperAgentCore, OPENROUTER_MODELS } = require('../hyperagent-data/extensions/hyperagent-core/agentCore');
const recipeEngine = require('../hyperagent-data/extensions/hyperagent-core/recipeEngine');
const shadowGit = require('../hyperagent-data/extensions/hyperagent-core/shadowGit');

const colors = {
    cyan: (s) => `\x1b[36m${s}\x1b[0m`,
    green: (s) => `\x1b[32m${s}\x1b[0m`,
    yellow: (s) => `\x1b[33m${s}\x1b[0m`,
    magenta: (s) => `\x1b[35m${s}\x1b[0m`,
    red: (s) => `\x1b[31m${s}\x1b[0m`,
    dim: (s) => `\x1b[2m${s}\x1b[0m`,
    bold: (s) => `\x1b[1m${s}\x1b[0m`,
    blue: (s) => `\x1b[34m${s}\x1b[0m`
};

function printBanner() {
    console.log(colors.cyan(`
╔══════════════════════════════════════════════════════════════════════╗
║               ⚡  H Y P E R A G E N T   C L I  /  T U I               ║
║      OpenCode Headless Terminal + Goose Recipes + Cline ReAct        ║
║         Powered by OpenRouter Free Tier & Local Ollama ($0)          ║
╚══════════════════════════════════════════════════════════════════════╝`));
}

async function resolveApiKey(workspaceRoot) {
    if (process.env.OPENROUTER_API_KEY) {
        return process.env.OPENROUTER_API_KEY.trim();
    }

    const localSettingsPath = path.join(workspaceRoot, 'hyperagent-settings.json');
    if (fs.existsSync(localSettingsPath)) {
        try {
            const data = JSON.parse(fs.readFileSync(localSettingsPath, 'utf8'));
            if (data.apiKey) return data.apiKey.trim();
        } catch (e) { }
    }

    return '';
}

async function main() {
    const workspaceRoot = process.cwd();
    const agent = new HyperAgentCore();
    agent.setWorkspace(workspaceRoot);

    const args = process.argv.slice(2);
    let apiKey = await resolveApiKey(workspaceRoot);

    printBanner();
    console.log(colors.dim(`📁 Workspace Root: ${workspaceRoot}`));

    // Handle --package-vsix flag
    if (args.includes('--package-vsix')) {
        const { packageHyperAgentVsix } = require('../scripts/package-vsix.cjs');
        const res = packageHyperAgentVsix();
        console.log(colors.cyan(`\n📦 [Self-Contained VSIX Extension Packager]`));
        console.log(colors.green(`  ✔ VSIX Created: ${res.outputPath}`));
        console.log(colors.dim(`  ✔ Extension:    ${res.publisher}.${res.name}@${res.version} (${res.fileCount} files, ${res.sizeKB} KB)`));
        return;
    }

    // Handle --recipe flag
    const recipeIndex = args.indexOf('--recipe');
    if (recipeIndex !== -1 && args[recipeIndex + 1]) {
        const recipeId = args[recipeIndex + 1];
        const recipesDir = path.join(workspaceRoot, 'recipes');
        const recipes = recipeEngine.loadRecipes(recipesDir);
        const target = recipes.find(r => r.id === recipeId);

        if (!target) {
            console.error(colors.red(`\n❌ Recipe [${recipeId}] not found in recipes/ directory.`));
            console.log(colors.yellow(`Available recipes: ${recipes.map(r => r.id).join(', ')}`));
            process.exit(1);
        }

        console.log(colors.cyan(`\n📜 Executing Goose Recipe: [${target.title}]`));
        console.log(colors.dim(target.description));

        await recipeEngine.executeRecipe(target, agent, workspaceRoot, (step) => {
            console.log(colors.yellow(`\n▶ [Step ${step.index + 1}/${step.total}] ${step.stepName}`));
        });

        console.log(colors.green(`\n✅ Recipe Execution Complete!`));
        return;
    }

    // Handle --egov-msa flag (Cloud-Native eGovFrame 4.x MSA 14-file generator)
    const msaIndex = args.indexOf('--egov-msa');
    if (msaIndex !== -1) {
        const spec = args[msaIndex + 1] || 'OrderService:주문결제서비스:8081';
        const [domainName = 'OrderService', koreanTitle = '주문결제서비스', portStr = '8081', outputDir = ''] = spec.split(':');
        const out = await agent.executeTool('egov_scaffold_msa', {
            domain_name: domainName,
            korean_title: koreanTitle,
            service_port: Number(portStr) || 8081,
            output_dir: outputDir
        });
        console.log(colors.cyan(`\n☁️ [Cloud-Native eGovFrame MSA 14-File Generator]`));
        console.log(colors.green(out));
        return;
    }

    // Handle --egov-crud flag (Standard eGovFrame 4.x 9-file CRUD generator)
    const crudIndex = args.indexOf('--egov-crud');
    if (crudIndex !== -1) {
        const spec = args[crudIndex + 1] || 'Asset:공공자산관리';
        const [domainName = 'Asset', koreanTitle = '공공자산관리', outputDir = ''] = spec.split(':');
        const out = await agent.executeTool('egov_scaffold_crud', {
            domain_name: domainName,
            korean_title: koreanTitle,
            output_dir: outputDir
        });
        console.log(colors.cyan(`\n🏛️ [eGovFrame 4.x Standard 9-File CRUD Generator]`));
        console.log(colors.green(out));
        return;
    }

    // Handle --egov-monolith-to-msa flag
    const monoIndex = args.indexOf('--egov-monolith-to-msa');
    if (monoIndex !== -1) {
        const targetPath = (args[monoIndex + 1] && !args[monoIndex + 1].startsWith('--')) ? args[monoIndex + 1] : '';
        const out = await agent.executeTool('egov_monolith_to_msa', { target_path: targetPath });
        console.log(colors.cyan(`\n🔄 [Monolith to Cloud-Native MSA Strangler-Fig Decomposer]`));
        console.log(out);
        return;
    }

    // Handle --egov-audit flag
    const auditIndex = args.indexOf('--egov-audit');
    if (auditIndex !== -1) {
        const targetPath = (args[auditIndex + 1] && !args[auditIndex + 1].startsWith('--')) ? args[auditIndex + 1] : '';
        const out = await agent.executeTool('egov_security_audit', { target_path: targetPath });
        console.log(colors.cyan(`\n🛡️ [MOIS 47 Secure Coding & eGovFrame Standard Audit]`));
        console.log(out);
        return;
    }

    // Handle --code-graph flag
    const graphIndex = args.indexOf('--code-graph');
    if (graphIndex !== -1) {
        const targetPath = (args[graphIndex + 1] && !args[graphIndex + 1].startsWith('--')) ? args[graphIndex + 1] : '.';
        const out = await agent.executeTool('analyze_code_graph', { target_path: targetPath });
        console.log(colors.cyan(`\n🕸️ [AST / Repo-Map Code Dependency Graph]`));
        console.log(out);
        return;
    }

    // Handle --egov-heal flag (MOIS Secure Coding & eGov 4.2 Auto-Healer)
    const healIndex = args.indexOf('--egov-heal');
    if (healIndex !== -1) {
        const targetPath = (args[healIndex + 1] && !args[healIndex + 1].startsWith('--')) ? args[healIndex + 1] : '';
        const out = await agent.executeTool('egov_auto_heal_security', { target_path: targetPath });
        console.log(colors.cyan(`\n🩺 [MOIS 47 Secure Coding & eGovFrame 4.2 Auto-Healer]`));
        console.log(colors.green(out));
        return;
    }

    // Handle --egov-deliverables flag (Public SI 5 Standard Deliverables Generator)
    const delivIndex = args.indexOf('--egov-deliverables');
    if (delivIndex !== -1) {
        const targetPath = (args[delivIndex + 1] && !args[delivIndex + 1].startsWith('--')) ? args[delivIndex + 1] : '';
        const out = await agent.executeTool('egov_generate_deliverables', { target_path: targetPath });
        console.log(colors.cyan(`\n📄 [Public SI Standard Deliverables Generator]`));
        console.log(colors.green(out));
        return;
    }

    // Handle --egov-msa-cluster flag (K-PaaS MSA Cluster & Helm Chart Generator)
    const clusterIndex = args.indexOf('--egov-msa-cluster');
    if (clusterIndex !== -1) {
        const clusterName = (args[clusterIndex + 1] && !args[clusterIndex + 1].startsWith('--')) ? args[clusterIndex + 1] : 'egov-kpaas-cluster';
        const out = await agent.executeTool('egov_scaffold_msa_cluster', { cluster_name: clusterName });
        console.log(colors.cyan(`\n☸️ [Cloud-Native eGovFrame MSA Cluster & K-PaaS Helm Generator]`));
        console.log(colors.green(out));
        return;
    }

    // Handle --egov-test flag (JUnit 5 + MockMvc + Mockito Test & Public SI Test Report Generator)
    const testGenIndex = args.indexOf('--egov-test');
    if (testGenIndex !== -1) {
        const spec = (args[testGenIndex + 1] && !args[testGenIndex + 1].startsWith('--')) ? args[testGenIndex + 1] : 'OrderService:주문결제서비스';
        const [domainName = 'OrderService', koreanTitle = '주문결제서비스', outputDir = ''] = spec.split(':');
        const out = await agent.executeTool('egov_generate_msa_tests', {
            domain_name: domainName,
            korean_title: koreanTitle,
            output_dir: outputDir
        });
        console.log(colors.cyan(`\n🧪 [JUnit 5 + MockMvc Test & Public SI Test Report Generator]`));
        console.log(colors.green(out));
        return;
    }

    // Handle --egov-repos flag (Official 24-Repository Ecosystem Registry)
    const reposIndex = args.indexOf('--egov-repos');
    if (reposIndex !== -1) {
        const query = (args[reposIndex + 1] && !args[reposIndex + 1].startsWith('--')) ? args[reposIndex + 1] : '';
        const out = await agent.executeTool('egov_list_official_repos', { query });
        console.log(colors.cyan(`\n🌐 [eGovFramework 24 Official GitHub Repositories]`));
        console.log(out);
        return;
    }

    // Handle --egov-init flag (1-Click Official Repo Starter Initializr)
    const initIndex = args.indexOf('--egov-init');
    if (initIndex !== -1) {
        const spec = args[initIndex + 1] || 'egovframe-template-simple-react:Portal:공공데이터포털';
        const [repoName = 'egovframe-template-simple-react', domainName = 'Portal', koreanTitle = '공공데이터포털', shallow = 'false'] = spec.split(':');
        const out = await agent.executeTool('egov_init_official_repo', {
            repo_name: repoName,
            domain_name: domainName,
            korean_title: koreanTitle,
            shallow_clone: shallow === 'true'
        });
        console.log(colors.cyan(`\n🚀 [Official Repository Starter Initializr]`));
        console.log(colors.green(out));
        return;
    }

    // Handle --browser-open flag (Vercel agent-browser Automation)
    const bOpenIndex = args.indexOf('--browser-open');
    if (bOpenIndex !== -1) {
        const url = (args[bOpenIndex + 1] && !args[bOpenIndex + 1].startsWith('--')) ? args[bOpenIndex + 1] : 'http://localhost:8080';
        const out = await agent.executeTool('browser_open', { url });
        console.log(colors.cyan(`\n🌐 [Vercel agent-browser Open]`));
        console.log(out);
        return;
    }

    // Handle --browser-snapshot flag
    const bSnapIndex = args.indexOf('--browser-snapshot');
    if (bSnapIndex !== -1) {
        const out = await agent.executeTool('browser_snapshot', {});
        console.log(colors.cyan(`\n📸 [Vercel agent-browser Accessibility Snapshot]`));
        console.log(out);
        return;
    }

    // Handle --browser-test flag (eGov E2E Automated Verification)
    const bTestIndex = args.indexOf('--browser-test');
    if (bTestIndex !== -1) {
        const scenario = (args[bTestIndex + 1] && !args[bTestIndex + 1].startsWith('--')) ? args[bTestIndex + 1] : 'http://localhost:8080';
        const { getAgentBrowser } = require('../hyperagent-data/extensions/hyperagent-core/agentBrowser');
        const browser = getAgentBrowser(workspaceRoot);
        const res = await browser.runEgovVerification(scenario);
        console.log(colors.cyan(`\n🧪 [Vercel agent-browser E2E Verification]`));
        console.log(colors.green(`Status: ${res.status.toUpperCase()} | Verified: ${res.verified} | Scenario: ${res.scenario}`));
        console.log(colors.dim(`Final Page: ${res.finalTitle}`));
        console.log(colors.yellow(`Execution Steps:`));
        res.executionLog.forEach(l => console.log(`  ✔ ${l.step} ${l.value || l.ref || ''}`));
        console.log(`\nFinal Snapshot Tree:\n${res.snapshotTree}`);
        return;
    }

    // Handle --browser-screenshot flag
    const bShotIndex = args.indexOf('--browser-screenshot');
    if (bShotIndex !== -1) {
        const targetPath = (args[bShotIndex + 1] && !args[bShotIndex + 1].startsWith('--')) ? args[bShotIndex + 1] : null;
        const out = await agent.executeTool('browser_screenshot', { output_path: targetPath });
        console.log(colors.cyan(`\n🖼️ [Vercel agent-browser Screenshot]`));
        console.log(colors.green(out));
        return;
    }

    // Handle --serve flag (Live AI Coding Engine & Preview Server)
    const serveIndex = args.indexOf('--serve');
    if (serveIndex !== -1) {
        const portStr = (args[serveIndex + 1] && !args[serveIndex + 1].startsWith('--')) ? args[serveIndex + 1] : '8080';
        const port = Number(portStr) || 8080;
        const out = await agent.executeTool('run_local_server', { port, open_browser: true });
        console.log(colors.cyan(`\n⚡ [HyperAgent Dynamic AI Coding Engine & Live Preview Server]`));
        console.log(colors.green(out));
        return;
    }

    // Handle --ontology flag (Palantir Foundry 3-Layer Ontology SPO Knowledge Graph)
    const ontologyIndex = args.indexOf('--ontology');
    if (ontologyIndex !== -1) {
        const targetPath = (args[ontologyIndex + 1] && !args[ontologyIndex + 1].startsWith('--')) ? args[ontologyIndex + 1] : '';
        const out = await agent.executeTool('analyze_ontology_graph', { target_path: targetPath });
        console.log(colors.cyan(`\n🌐 [Palantir Foundry 3-Layer Ontology & SPO Knowledge Graph]`));
        console.log(colors.green(out));
        return;
    }

    // Handle --egov-ontology flag (eGovFrame 4.x & Palantir Ontology 5-Tier Bridge)
    const egovOntoIndex = args.indexOf('--egov-ontology');
    if (egovOntoIndex !== -1) {
        const projectPath = (args[egovOntoIndex + 1] && !args[egovOntoIndex + 1].startsWith('--')) ? args[egovOntoIndex + 1] : '';
        const out = await agent.executeTool('bridge_egov_ontology', { project_path: projectPath });
        console.log(colors.cyan(`\n🏛️ [eGovFrame 4.x & Palantir Ontology 5-Tier Bridge Engine]`));
        console.log(colors.green(out));
        return;
    }

    // Handle --ontology-blast flag (Palantir Blast Radius Ripple Impact Analyzer)
    const blastIndex = args.indexOf('--ontology-blast');
    if (blastIndex !== -1) {
        const targetNode = (args[blastIndex + 1] && !args[blastIndex + 1].startsWith('--')) ? args[blastIndex + 1] : 'OrderService';
        const hopsStr = (args[blastIndex + 2] && !args[blastIndex + 2].startsWith('--')) ? args[blastIndex + 2] : '3';
        const out = await agent.executeTool('analyze_ontology_blast_radius', { target_node: targetNode, max_hops: Number(hopsStr) || 3 });
        console.log(colors.cyan(`\n💥 [Palantir Ontology Blast Radius & Ripple Impact]`));
        console.log(colors.green(out));
        return;
    }

    // Handle --ontology-export flag (W3C JSON-LD, Neo4j Cypher, Turtle Exporter)
    const exportIndex = args.indexOf('--ontology-export');
    if (exportIndex !== -1) {
        const format = (args[exportIndex + 1] && !args[exportIndex + 1].startsWith('--')) ? args[exportIndex + 1] : 'json-ld';
        const outFile = (args[exportIndex + 2] && !args[exportIndex + 2].startsWith('--')) ? args[exportIndex + 2] : '';
        const out = await agent.executeTool('export_ontology_graph', { format, output_file: outFile });
        console.log(colors.cyan(`\n💾 [Palantir Global Knowledge Graph Exporter]`));
        console.log(colors.green(out));
        return;
    }

    // Handle --entity-create flag (Base44 Declarative Entity + RLS Generator)
    const entityCreateIdx = args.indexOf('--entity-create');
    if (entityCreateIdx !== -1) {
        const spec = (args[entityCreateIdx + 1] && !args[entityCreateIdx + 1].startsWith('--')) ? args[entityCreateIdx + 1] : 'Order:주문관리';
        const [entityName = 'Order', title = `${entityName} 관리`, columns = ''] = spec.split(':');
        const out = await agent.executeTool('base44_manage_entity', {
            action: 'define',
            entity_name: entityName,
            title,
            columns
        });
        console.log(colors.cyan(`\n⚡ [Base44 Declarative Entity & RLS Schema]`));
        console.log(colors.green(out));
        return;
    }

    // Handle --sync-schema flag (Base44 <-> eGovFrame Two-Way Schema Sync)
    if (args.includes('--sync-schema')) {
        const out = await agent.executeTool('base44_manage_entity', { action: 'sync' });
        console.log(colors.cyan(`\n🔄 [Base44 <-> eGovFrame Two-Way Schema Synchronization]`));
        console.log(colors.green(out));
        return;
    }

    // Handle --function-create flag (Base44 Hot-Reload Serverless Function)
    const fnCreateIdx = args.indexOf('--function-create');
    if (fnCreateIdx !== -1) {
        const fnName = (args[fnCreateIdx + 1] && !args[fnCreateIdx + 1].startsWith('--')) ? args[fnCreateIdx + 1] : 'customFunction';
        const out = await agent.executeTool('base44_invoke_function', { action: 'create', function_name: fnName });
        console.log(colors.cyan(`\n⚡ [Base44 Serverless Function Created]`));
        console.log(colors.green(out));
        return;
    }

    // Handle --function-invoke flag
    const fnInvokeIdx = args.indexOf('--function-invoke');
    if (fnInvokeIdx !== -1) {
        const fnName = (args[fnInvokeIdx + 1] && !args[fnInvokeIdx + 1].startsWith('--')) ? args[fnInvokeIdx + 1] : 'customFunction';
        const rawPayload = (args[fnInvokeIdx + 2] && !args[fnInvokeIdx + 2].startsWith('--')) ? args[fnInvokeIdx + 2] : '{}';
        let payload = {};
        try { payload = JSON.parse(rawPayload); } catch (_) {}
        const out = await agent.executeTool('base44_invoke_function', { action: 'invoke', function_name: fnName, payload });
        console.log(colors.cyan(`\n🚀 [Base44 Serverless Function Executed]`));
        console.log(colors.green(out));
        return;
    }

    // Handle --validate-contracts flag (Base44 Skills Schema-Contract Self-Healer)
    if (args.includes('--validate-contracts')) {
        const out = await agent.executeTool('base44_validate_contracts', { auto_heal: true });
        console.log(colors.cyan(`\n🩺 [Base44 Schema-Contract Validator & Self-Healer]`));
        console.log(colors.green(out));
        return;
    }

    // Handle --vibe flag (eGovFrame 4.x One-Prompt Vibe Coding Full-Stack Compiler)
    const vibeIdx = args.indexOf('--vibe');
    if (vibeIdx !== -1) {
        const vibePrompt = (args[vibeIdx + 1] && !args[vibeIdx + 1].startsWith('--'))
            ? args[vibeIdx + 1]
            : '소상공인 정책자금 신청 및 심사 워크플로우 만들어줘';
        const out = await agent.executeTool('egov_vibe_compile', { prompt: vibePrompt });
        console.log(colors.cyan(`\n✨ [eGov-Vibe One-Prompt Full-Stack Compiler]`));
        console.log(colors.green(out));
        return;
    }

    // Handle --vibe-mutate flag (Visual Click-to-Vibe 6-Layer Atomic Mutator)
    const vibeMutateIdx = args.indexOf('--vibe-mutate');
    if (vibeMutateIdx !== -1) {
        const specStr = (args[vibeMutateIdx + 1] && !args[vibeMutateIdx + 1].startsWith('--'))
            ? args[vibeMutateIdx + 1]
            : 'PolicyFundApply:applyAmount:1억 원 상한 검증 및 부가세 10% 자동계산 컬럼 추가';
        const [domain_name, target_field, ...rest] = specStr.split(':');
        const out = await agent.executeTool('egov_vibe_click_mutate', {
            domain_name: domain_name || 'PolicyFundApply',
            target_field: target_field || 'applyAmount',
            mutation_prompt: rest.join(':') || '1억 원 상한 검증 및 부가세 10% 자동계산 컬럼 추가'
        });
        console.log(colors.cyan(`\n🎯 [Visual Click-to-Vibe 6-Layer Atomic Mutator]`));
        console.log(colors.green(out));
        return;
    }

    // Handle --vibe-mybatis flag (MyBatis Dynamic SQL Emulator)
    const vibeMybatisIdx = args.indexOf('--vibe-mybatis');
    if (vibeMybatisIdx !== -1) {
        const specStr = (args[vibeMybatisIdx + 1] && !args[vibeMybatisIdx + 1].startsWith('--'))
            ? args[vibeMybatisIdx + 1]
            : 'PolicyFundApply';
        const [domain_name, statement_id] = specStr.split(':');
        const out = await agent.executeTool('egov_vibe_mybatis_emulator', {
            domain_name: domain_name || 'PolicyFundApply',
            statement_id: statement_id || ''
        });
        console.log(colors.cyan(`\n🗄️  [MyBatis Dynamic SQL Live Emulator]`));
        console.log(colors.green(out));
        return;
    }

    // Handle --pmo-deliverables flag (PMO 5 Major Public/Enterprise SI Deliverables)
    if (args.includes('--pmo-deliverables')) {
        const { getEgovVibeEngine } = require('../hyperagent-data/extensions/hyperagent-core/egovVibeEngine');
        const vibe = getEgovVibeEngine(workspaceRoot, agent.shadowGit);
        const out = vibe.generatePmoFiveDeliverables();
        console.log(colors.cyan(`\n🏛️  [PMO 5대 핵심 산출물 생성 완료]`));
        console.log(colors.green(`  ✔ 통합 마스터북: ${out.masterBook}`));
        for (const f of out.files) {
            console.log(colors.green(`  ✔ 산출물 파일: ${f}`));
        }
        return;
    }

    // Handle --voice-status flag (SesameAILabs/csm installation & context status)
    if (args.includes('--voice-status')) {
        const out = await agent.executeTool('sesame_voice_status', {});
        console.log(colors.cyan(`\n🎙️  [SesameAILabs/csm Conversational Speech Model Status]`));
        console.log(colors.green(out));
        return;
    }

    // Handle --voice flag (SesameAILabs/csm Voice-Driven Vibe Coding Turn)
    const voiceIdx = args.indexOf('--voice');
    if (voiceIdx !== -1) {
        const transcript = (args[voiceIdx + 1] && !args[voiceIdx + 1].startsWith('--'))
            ? args[voiceIdx + 1]
            : '소상공인 정책자금 신청 및 심사 워크플로우 만들어줘';
        const out = await agent.executeTool('sesame_voice_turn', { transcript });
        console.log(colors.cyan(`\n🎙️  [SesameAILabs/csm Voice Pair-Programming Turn]`));
        console.log(colors.green(out));
        return;
    }

    if (!apiKey) {
        agent.setModel('zero-key/openai');
        console.log(colors.green(`⚡ Connected to Live Zero-Key Cloud LLM (Engine: zero-key/openai - No API Key Required)`));
    } else {
        agent.setApiKey(apiKey);
        agent.setModel('openrouter/free');
        console.log(colors.green(`🔑 API Key authenticated. Engine: openrouter/free`));
    }

    const callbacks = {
        onThought: (text) => {
            console.log(colors.magenta(`\n💭 Reasoning:\n`) + colors.dim(text.slice(0, 400) + (text.length > 400 ? '...' : '')));
        },
        onToolStart: (tool) => {
            console.log(colors.yellow(`\n🛠️  Tool: ${tool.name}`) + ` (${JSON.stringify(tool.args)})`);
        },
        onToolResult: (tool) => {
            console.log(colors.green(`   ✔ Output: `) + colors.dim(String(tool.result).slice(0, 200)));
        },
        onCheckpoint: (chk) => {
            console.log(colors.blue(`\n📸 Shadow Git Checkpoint: [${chk.id}] created.`));
        }
    };

    const initialPrompt = args.filter(a => !a.startsWith('--')).join(' ');

    if (initialPrompt) {
        console.log(colors.bold(`\nExecuting Task: ${initialPrompt}`));
        try {
            const result = await agent.runUserMessage(initialPrompt, callbacks);
            console.log(colors.green(`\n✅ Task Output:\n`) + result);
        } catch (e) {
            console.error(colors.red(`\n❌ Execution Error: ${e.message}`));
        }
        return;
    }

    // Interactive TUI REPL
    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout
    });

    console.log(colors.green(`\n🚀 Interactive TUI Session Ready. Commands:`));
    console.log(colors.dim(`  /mode           - Toggle Plan Mode vs Act Mode (Current: ${agent.mode})`));
    console.log(colors.dim(`  /recipes        - List and run automated Goose recipes`));
    console.log(colors.dim(`  /rollback       - Revert workspace changes via Shadow Git`));
    console.log(colors.dim(`  /exit           - Exit terminal session\n`));

    const promptUser = () => {
        const modeBadge = agent.mode === 'Act Mode' ? colors.yellow('[ACT]') : colors.cyan('[PLAN]');
        rl.question(`${modeBadge} ${colors.bold('HyperAgent > ')}`, async (input) => {
            const query = input.trim();
            if (!query || query.toLowerCase() === '/exit' || query.toLowerCase() === 'exit') {
                rl.close();
                console.log(colors.cyan('\n👋 Session closed. Goodbye!'));
                return;
            }

            if (query === '/mode') {
                const nextMode = agent.mode === 'Act Mode' ? 'Plan Mode' : 'Act Mode';
                agent.setMode(nextMode);
                console.log(colors.green(`Operational Mode switched to: [${nextMode}]`));
                promptUser();
                return;
            }

            if (query === '/rollback') {
                console.log(colors.yellow('Reverting workspace to last Shadow Git Checkpoint...'));
                const res = await shadowGit.rollback(workspaceRoot);
                console.log(colors.green(res.message || 'Rollback finished.'));
                promptUser();
                return;
            }

            if (query === '/recipes') {
                const recipesDir = path.join(workspaceRoot, 'recipes');
                const recipes = recipeEngine.loadRecipes(recipesDir);
                console.log(colors.cyan('\nAvailable Goose Automation Recipes:'));
                recipes.forEach((r, idx) => {
                    console.log(`  [${idx + 1}] ${colors.bold(r.id)} - ${r.title}`);
                });
                console.log(colors.dim(`  Run directly via: node bin/hyperagent-cli.js --recipe <id>\n`));
                promptUser();
                return;
            }

            try {
                const result = await agent.runUserMessage(query, callbacks);
                console.log(colors.green(`\n✔ Result:\n`) + result + '\n');
            } catch (e) {
                console.error(colors.red(`\n❌ Error: ${e.message}\n`));
            }
            promptUser();
        });
    };

    promptUser();
}

main().catch(err => {
    console.error(colors.red('Fatal Error: ' + err.message));
    process.exit(1);
});
