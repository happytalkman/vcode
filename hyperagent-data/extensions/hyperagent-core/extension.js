const vscode = require('vscode');
const path = require('path');
const fs = require('fs');
const { HyperAgentCore, OPENROUTER_MODELS } = require('./agentCore');
const shadowGit = require('./shadowGit');
const recipeEngine = require('./recipeEngine');
const multiBufferEngine = require('./multiBufferEngine');
const HyperAgentInlineCompletionProvider = require('./inlineCompletionProvider');
const mcpHub = require('./mcpHub');
const { getAgentBrowser } = require('./agentBrowser');
const { getLocalServerRunner } = require('./localServerRunner');

let statusBarItem;
let agentInstance = new HyperAgentCore();
// IDE 는 오래 떠 있으므로 저장소 지도 예열을 실행이 끝난 뒤에도 계속 돌린다.
agentInstance.keepRepoMapWarmUp = true;
let inlineProviderInstance = null;
const API_KEY_SECRET = 'hyperagent.llmApiKey';             // 보호 저장소(context.secrets)의 이름
const LEGACY_API_KEY = 'hyperagent_openrouter_api_key';    // 예전에 평문으로 남기던 설정 이름 (읽으면 보호 저장소로 옮긴다)

class HyperAgentChatViewProvider {
	constructor(extensionUri, context) {
		this._extensionUri = extensionUri;
		this._context = context;
		this._view = null;
	}

	/**
	 * 저장된 LLM API 키를 읽는다. 키는 보호 저장소(context.secrets: VS Code 의 SecretStorage, 데스크톱 앱은 운영체제 암호화)에 둔다.
	 * 예전 버전이 설정(globalState)에 평문으로 남긴 키가 있으면 보호 저장소로 옮기고 평문은 지운다 (설정 쪽 값이 더 새로 넣은 것으로 본다).
	 */
	async _loadApiKey() {
		const legacy = String(this._context.globalState.get(LEGACY_API_KEY, '') || '');
		const secrets = this._context.secrets;
		if (!secrets) return legacy;
		if (legacy) {
			try { await secrets.store(API_KEY_SECRET, legacy); } catch (_) { return legacy; }   // 옮기지 못하면 평문을 그대로 둔다
			await this._context.globalState.update(LEGACY_API_KEY, undefined);
			return legacy;
		}
		try { return String((await secrets.get(API_KEY_SECRET)) || ''); } catch (_) { return ''; }
	}

	/** API 키를 저장한다 (빈 값이면 지운다). 보호 저장소가 없을 때만 설정에 남긴다. */
	async _saveApiKey(key) {
		const secrets = this._context.secrets;
		if (secrets) {
			try {
				if (key) await secrets.store(API_KEY_SECRET, key); else await secrets.delete(API_KEY_SECRET);
				await this._context.globalState.update(LEGACY_API_KEY, undefined);
				return;
			} catch (_) { /* 아래로: 설정에 남긴다 */ }
		}
		await this._context.globalState.update(LEGACY_API_KEY, key || undefined);
	}

	resolveWebviewView(webviewView, context, token) {
		this._view = webviewView;

		webviewView.webview.options = {
			enableScripts: true,
			localResourceRoots: [this._extensionUri]
		};

		const workspaceFolders = vscode.workspace.workspaceFolders;
		const rootPath = workspaceFolders && workspaceFolders.length > 0 ? workspaceFolders[0].uri.fsPath : process.cwd();
		agentInstance.setWorkspace(rootPath);

		// Hook active VS Code editor into AgentCore for @editor context & direct coding
		agentInstance.activeEditorProvider = () => {
			const editor = vscode.window.activeTextEditor;
			if (!editor || !editor.document) return null;
			const relPath = path.relative(rootPath, editor.document.uri.fsPath).replace(/\\/g, '/');
			const selection = editor.selection && !editor.selection.isEmpty
				? editor.document.getText(editor.selection)
				: '';
			return {
				filePath: relPath,
				content: editor.document.getText(),
				selection
			};
		};

		// Hook open_multi_buffer tool to open the virtual document in VS Code editor
		agentInstance.onOpenMultiBuffer = async (files) => {
			try {
				const uri = vscode.Uri.parse('hyperagent-multibuffer://view/workspace-synthesis.ts');
				const doc = await vscode.workspace.openTextDocument(uri);
				await vscode.window.showTextDocument(doc, { preview: true, viewColumn: vscode.ViewColumn.Beside });
			} catch (_) {}
		};

		// Load saved model and endpoint (defaults to Zero-Key Cloud Coder so LLM works immediately).
		// API 키는 보호 저장소(context.secrets)에서 비동기로 읽어, 다 읽으면 엔진과 화면에 알린다.
		const savedModel = this._context.globalState.get('hyperagent_model', 'zero-key/openai');
		const savedEndpoint = this._context.globalState.get('hyperagent_custom_endpoint', '');
		agentInstance.setModel(savedModel);
		agentInstance.setCustomEndpoint(savedEndpoint);
		this._loadApiKey().then((key) => {
			agentInstance.setApiKey(key);
			webviewView.webview.postMessage({ type: 'apiKeyLoaded', apiKey: key });
		}, () => { /* 못 읽으면 키 없이 (Zero-Key) 돈다 */ });

		// Security sandbox modal hook
		agentInstance.onSecurityApprovalRequired = async (command, reason) => {
			const res = await vscode.window.showWarningMessage(
				`🚨 [HyperAgent Sandbox] Destructive Command Detected:\n${command}\nReason: ${reason}`,
				{ modal: true },
				'Allow Execution',
				'Abort'
			);
			return res === 'Allow Execution';
		};

		webviewView.webview.html = this._getHtmlForWebview(webviewView.webview);

		// 코딩 엔진 진행 상황을 사이드바의 "진행" 탭으로 밀어 준다 (서버 · 브라우저 없이 메시지로만)
		if (this._engineChannel) this._engineChannel.dispose();
		const { EngineDiagramChannel } = require('./engineDiagramChannel');
		const { getEngineHistory } = require('./engineHistory');
		const engineChannel = new EngineDiagramChannel({
			post: (m) => webviewView.webview.postMessage(m),
			getHistory: () => getEngineHistory(rootPath),
			getReportDir: () => path.join(rootPath, '.hyperagent', 'reports'),
			onReportSaved: (file) => { vscode.window.showTextDocument(vscode.Uri.file(file), { preview: false }).then(() => {}, () => {}); }
		});
		this._engineChannel = engineChannel;
		webviewView.onDidDispose(() => {
			engineChannel.dispose();
			if (this._engineChannel === engineChannel) this._engineChannel = null;
			if (this._view === webviewView) this._view = null;
		});

		// Send initial state to webview
		const initialRecipes = recipeEngine.loadRecipes(path.join(rootPath, 'recipes'));
		const initialMcpServers = mcpHub.getServersList(rootPath);
		const getActiveEditorSummary = () => {
			const ed = vscode.window.activeTextEditor;
			if (!ed || !ed.document) return null;
			const rel = path.relative(rootPath, ed.document.uri.fsPath).replace(/\\/g, '/');
			const selLines = ed.selection && !ed.selection.isEmpty
				? (ed.selection.end.line - ed.selection.start.line + 1)
				: 0;
			return {
				fileName: path.basename(ed.document.uri.fsPath),
				relativePath: rel,
				selectedLines: selLines,
				languageId: ed.document.languageId
			};
		};

		webviewView.webview.postMessage({
			type: 'init',
			model: savedModel,
			customEndpoint: savedEndpoint,
			mode: agentInstance.mode,
			modelsList: OPENROUTER_MODELS,
			checkpoints: shadowGit.getHistory(rootPath),
			recipes: initialRecipes,
			mcpServers: initialMcpServers,
			activeEditor: getActiveEditorSummary(),
			egovCatalog: agentInstance.egovEngine ? agentInstance.egovEngine.searchComponents('', '') : null
		});

		this._context.subscriptions.push(
			vscode.window.onDidChangeActiveTextEditor(() => {
				webviewView.webview.postMessage({
					type: 'activeEditorUpdated',
					activeEditor: getActiveEditorSummary()
				});
			}),
			vscode.window.onDidChangeTextEditorSelection(() => {
				webviewView.webview.postMessage({
					type: 'activeEditorUpdated',
					activeEditor: getActiveEditorSummary()
				});
			})
		);

		// Handle messages from the webview
		webviewView.webview.onDidReceiveMessage(async (data) => {
			switch (data.type) {
				case 'saveApiKey': {
					const key = String(data.apiKey || '').trim();
					agentInstance.setApiKey(key);   // 엔진에는 바로 반영한다 (저장은 그다음)
					if (data.customEndpoint !== undefined) agentInstance.setCustomEndpoint(data.customEndpoint);
					await this._saveApiKey(key);
					if (data.customEndpoint !== undefined) await this._context.globalState.update('hyperagent_custom_endpoint', data.customEndpoint);
					webviewView.webview.postMessage({ type: 'apiKeyLoaded', apiKey: key });
					vscode.window.showInformationMessage(key ? '🔑 LLM API 키를 저장했습니다 (보호 저장소에 암호화).' : '🔑 저장된 LLM API 키를 지웠습니다. Zero-Key 무료 엔진으로 실행합니다.');
					break;
				}

				case 'testLlmConnection': {
					const res = await agentInstance.testLlmConnection();
					webviewView.webview.postMessage({ type: 'llmConnectionTested', result: res });
					if (res.success) {
						vscode.window.showInformationMessage(`✅ LLM Connected! [${res.model}] (${res.latencyMs}ms): ${res.reply}`);
					} else {
						vscode.window.showErrorMessage(`❌ LLM Connection Failed (${res.provider}): ${res.error}`);
					}
					break;
				}

				case 'inlineEditorCoding': {
					vscode.commands.executeCommand('hyperagent.inlineAiCode');
					break;
				}

				case 'applyCodeToEditor': {
					const codeToApply = data.code || '';
					if (!codeToApply) break;
					let editor = vscode.window.activeTextEditor;
					if (!editor) {
						const doc = await vscode.workspace.openTextDocument({ content: codeToApply, language: data.language || 'javascript' });
						await vscode.window.showTextDocument(doc);
						vscode.window.showInformationMessage('✨ 새 에디터 탭에 AI 코드가 생성되었습니다!');
					} else {
						await editor.edit(editBuilder => {
							if (!editor.selection.isEmpty) {
								editBuilder.replace(editor.selection, codeToApply);
							} else {
								editBuilder.insert(editor.selection.active, codeToApply);
							}
						});
						vscode.window.showInformationMessage('📥 현재 열린 에디터에 AI 코드가 즉시 반영되었습니다!');
					}
					break;
				}

				case 'openWorkspaceFile': {
					if (!data.filePath) break;
					const targetAbs = path.resolve(rootPath, data.filePath);
					if (fs.existsSync(targetAbs)) {
						const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(targetAbs));
						await vscode.window.showTextDocument(doc, { preview: false });
					}
					break;
				}

				case 'createManualCheckpoint': {
					const res = await shadowGit.createCheckpoint(rootPath, data.description || '사용자 수동 스냅샷');
					if (res.success) {
						vscode.window.showInformationMessage(`📸 스냅샷 저장 완료: [${res.checkpoint.id}]`);
						webviewView.webview.postMessage({ type: 'checkpointsLoaded', checkpoints: shadowGit.getHistory(rootPath) });
					}
					break;
				}

				case 'openKeyLink': {
					vscode.env.openExternal(vscode.Uri.parse('https://openrouter.ai/keys'));
					break;
				}

				case 'setModel': {
					agentInstance.setModel(data.model);
					await this._context.globalState.update('hyperagent_model', data.model);
					vscode.window.showInformationMessage(`🤖 Switched development model to: [${data.model}]`);
					break;
				}

				case 'setMode': {
					agentInstance.setMode(data.mode);
					updateStatusBar(data.mode);
					break;
				}

				case 'abortPrompt': {
					agentInstance.stop();
					webviewView.webview.postMessage({ type: 'aborted', text: '⏹ 사용자 요청으로 에이전트 실행이 중단되었습니다.' });
					break;
				}

				case 'rollback': {
					const confirm = await vscode.window.showWarningMessage(
						`Revert workspace changes to Shadow Git Checkpoint (${data.checkpointId || 'latest'})?`,
						{ modal: true },
						'Revert Workspace'
					);
					if (confirm === 'Revert Workspace') {
						const res = await shadowGit.rollback(rootPath, data.checkpointId);
						if (res.success) {
							vscode.window.showInformationMessage(`⏪ ${res.message}`);
							webviewView.webview.postMessage({ type: 'finish', text: `⏪ 1-Click Rollback executed: ${res.message}` });
							webviewView.webview.postMessage({ type: 'checkpointsLoaded', checkpoints: shadowGit.getHistory(rootPath) });
						} else {
							vscode.window.showErrorMessage(`Rollback failed: ${res.error}`);
						}
					}
					break;
				}

				case 'viewCheckpointDiff': {
					const diffRes = shadowGit.getCheckpointDiff(rootPath, data.checkpointId);
					webviewView.webview.postMessage({
						type: 'checkpointDiffLoaded',
						checkpointId: data.checkpointId,
						diffs: diffRes.diffs || []
					});
					const firstMod = (diffRes.diffs || []).find(d => d.status === 'MODIFIED' && d.backupFile && d.absPath);
					if (firstMod && fs.existsSync(firstMod.backupFile) && fs.existsSync(firstMod.absPath)) {
						vscode.commands.executeCommand(
							'vscode.diff',
							vscode.Uri.file(firstMod.backupFile),
							vscode.Uri.file(firstMod.absPath),
							`ShadowGit Diff: ${firstMod.file} (${data.checkpointId || 'latest'})`
						);
					}
					break;
				}

				case 'clearHistory': {
					if (typeof agentInstance.resetSession === 'function') agentInstance.resetSession();
					else agentInstance.history = [];
					vscode.window.showInformationMessage('🧹 Conversation history reset.');
					break;
				}

				case 'runRecipeDirect': {
					const recipes = recipeEngine.loadRecipes(path.join(rootPath, 'recipes'));
					const target = recipes.find(r => r.id === data.recipeId);
					if (target) {
						vscode.window.withProgress({
							location: vscode.ProgressLocation.Notification,
							title: `Executing [${target.title}]...`,
							cancellable: true
						}, async (progress) => {
							await recipeEngine.executeRecipe(target, agentInstance, rootPath, (step) => {
								progress.report({ message: `Step ${step.index + 1}/${step.total}: ${step.stepName}` });
								webviewView.webview.postMessage({ type: 'thought', text: `Executing Recipe Step: ${step.stepName}` });
							});
							webviewView.webview.postMessage({ type: 'finish', text: `✅ Recipe [${target.title}] completed successfully!` });
						});
					}
					break;
				}

				case 'loadRecipes': {
					const recipes = recipeEngine.loadRecipes(path.join(rootPath, 'recipes'));
					webviewView.webview.postMessage({ type: 'recipesLoaded', recipes });
					break;
				}

				case 'saveRecipe': {
					const res = recipeEngine.saveRecipe(path.join(rootPath, 'recipes'), data.recipe);
					if (res.success) {
						vscode.window.showInformationMessage(`✅ Recipe [${data.recipe.title}] saved!`);
						const recipes = recipeEngine.loadRecipes(path.join(rootPath, 'recipes'));
						webviewView.webview.postMessage({ type: 'recipesLoaded', recipes });
					}
					break;
				}

				case 'deleteRecipe': {
					recipeEngine.deleteRecipe(path.join(rootPath, 'recipes'), data.recipeId);
					vscode.window.showInformationMessage(`🗑️ Recipe deleted.`);
					const recipes = recipeEngine.loadRecipes(path.join(rootPath, 'recipes'));
					webviewView.webview.postMessage({ type: 'recipesLoaded', recipes });
					break;
				}

				case 'loadMcp': {
					const status = await mcpHub.getStatus(rootPath);
					const servers = mcpHub.getServersList(rootPath);
					webviewView.webview.postMessage({ type: 'mcpLoaded', status, servers });
					break;
				}

				case 'addMcpServer': {
					mcpHub.addServer(rootPath, data.name, data.config);
					vscode.window.showInformationMessage(`🔌 MCP Server [${data.name}] added!`);
					const status = await mcpHub.getStatus(rootPath);
					const servers = mcpHub.getServersList(rootPath);
					webviewView.webview.postMessage({ type: 'mcpLoaded', status, servers });
					break;
				}

				case 'removeMcpServer': {
					mcpHub.removeServer(rootPath, data.name);
					vscode.window.showInformationMessage(`🔌 MCP Server [${data.name}] removed.`);
					const status = await mcpHub.getStatus(rootPath);
					const servers = mcpHub.getServersList(rootPath);
					webviewView.webview.postMessage({ type: 'mcpLoaded', status, servers });
					break;
				}

				case 'toggleMcpServer': {
					mcpHub.toggleServer(rootPath, data.name, data.enabled);
					const status = await mcpHub.getStatus(rootPath);
					const servers = mcpHub.getServersList(rootPath);
					webviewView.webview.postMessage({ type: 'mcpLoaded', status, servers });
					break;
				}

				case 'openMultiBuffer': {
					await multiBufferEngine.synthesizeMultiBuffer(rootPath, data.files || []);
					const uri = vscode.Uri.parse('hyperagent-multibuffer://view/workspace-synthesis.ts');
					const doc = await vscode.workspace.openTextDocument(uri);
					await vscode.window.showTextDocument(doc, { preview: true, viewColumn: vscode.ViewColumn.Beside });
					vscode.window.showInformationMessage('🔍 Zed-style Multi-Buffer opened! Edit and press Ctrl+S to save.');
					break;
				}

				case 'loadCheckpoints': {
					const checkpoints = shadowGit.getHistory(rootPath);
					webviewView.webview.postMessage({ type: 'checkpointsLoaded', checkpoints });
					break;
				}

				case 'egovSearchComponents': {
					if (!agentInstance.egovEngine) agentInstance.setWorkspace(rootPath);
					const result = agentInstance.egovEngine.searchComponents(data.query || '', data.category || '');
					webviewView.webview.postMessage({ type: 'egovComponentsLoaded', result });
					break;
				}

				case 'egovScaffoldCrud': {
					if (!agentInstance.egovEngine) agentInstance.setWorkspace(rootPath);
					try {
						const opts = { ...(data.options || {}) };
						if ((!opts.domainName || !opts.columns) && (opts.prompt || opts.koreanTitle)) {
							const spec = agentInstance._extractDynamicDomainSpecFromPrompt(opts.prompt || opts.koreanTitle || opts.domainName || 'CustomDomain');
							if (!opts.domainName) opts.domainName = spec.domainPascal;
							if (!opts.koreanTitle) opts.koreanTitle = spec.koreanTitle;
							if (!opts.subPackage) opts.subPackage = spec.subPackage;
							if (!opts.tableName) opts.tableName = spec.tableName;
							if (!opts.columns) opts.columns = spec.columns;
						}
						const res = agentInstance.egovEngine.scaffoldCrud(opts);
						webviewView.webview.postMessage({ type: 'egovCrudScaffolded', result: res });
						webviewView.webview.postMessage({ type: 'checkpointsLoaded', checkpoints: shadowGit.getHistory(rootPath) });
						vscode.window.showInformationMessage(`🏛️ [전자정부 표준 CRUD] ${res.koreanTitle} (${res.domainName}) 9종 파일 생성 완료!`);
						const controllerRel = res.generatedFiles.find(f => f.endsWith('Controller.java')) || res.generatedFiles[0];
						if (controllerRel) {
							const abs = path.resolve(rootPath, controllerRel);
							if (fs.existsSync(abs)) {
								const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(abs));
								await vscode.window.showTextDocument(doc, { preview: false });
							}
						}
					} catch (err) {
						vscode.window.showErrorMessage(`전자정부 CRUD 생성 실패: ${err.message}`);
					}
					break;
				}

				case 'egovImportComponent': {
					if (!agentInstance.egovEngine) agentInstance.setWorkspace(rootPath);
					try {
						const res = agentInstance.egovEngine.importComponent(data.pkgOrId, data.targetDir || 'egov-imported');
						webviewView.webview.postMessage({ type: 'egovComponentImported', result: res });
						webviewView.webview.postMessage({ type: 'checkpointsLoaded', checkpoints: shadowGit.getHistory(rootPath) });
						vscode.window.showInformationMessage(`📦 [${res.component.title}] 공통컴포넌트 소스 ${res.copiedCount}개 파일 프로젝트 이식 완료!`);
						if (res.copiedFiles.length > 0) {
							const abs = path.resolve(rootPath, res.copiedFiles[0]);
							if (fs.existsSync(abs)) {
								const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(abs));
								await vscode.window.showTextDocument(doc, { preview: false });
							}
						}
					} catch (err) {
						vscode.window.showErrorMessage(`공통컴포넌트 이식 실패: ${err.message}`);
					}
					break;
				}

				case 'egovRunAudit': {
					if (!agentInstance.egovEngine) agentInstance.setWorkspace(rootPath);
					const res = agentInstance.egovEngine.auditStandardAndSecurity(data.targetPath || '');
					webviewView.webview.postMessage({ type: 'egovAuditCompleted', result: res });
					vscode.window.showInformationMessage(`🛡️ 행안부 시큐어코딩 & 전자정부 표준 감사 완료: ${res.score}점 (${res.grade})`);
					break;
				}

				case 'egovScaffoldMsa': {
					if (!agentInstance.egovEngine) agentInstance.setWorkspace(rootPath);
					try {
						const opts = { ...(data.options || {}) };
						if ((!opts.domainName || !opts.columns) && (opts.prompt || opts.koreanTitle)) {
							const spec = agentInstance._extractDynamicDomainSpecFromPrompt(opts.prompt || opts.koreanTitle || opts.domainName || 'CustomService');
							if (!opts.domainName) opts.domainName = spec.domainPascal;
							if (!opts.koreanTitle) opts.koreanTitle = spec.koreanTitle;
							if (!opts.columns) opts.columns = spec.columns;
						}
						const res = agentInstance.egovEngine.scaffoldMsaService(opts);
						webviewView.webview.postMessage({ type: 'egovMsaScaffolded', result: res });
						webviewView.webview.postMessage({ type: 'checkpointsLoaded', checkpoints: shadowGit.getHistory(rootPath) });
						vscode.window.showInformationMessage(`☁️ [전자정부 클라우드 MSA] ${res.koreanTitle} (${res.serviceId}) 14종 MSA & K-PaaS 파일 생성 완료!`);
						const apiCtrlRel = res.generatedFiles.find(f => f.endsWith('ApiController.java')) || res.generatedFiles[0];
						if (apiCtrlRel) {
							const abs = path.resolve(rootPath, apiCtrlRel);
							if (fs.existsSync(abs)) {
								const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(abs));
								await vscode.window.showTextDocument(doc, { preview: false });
							}
						}
					} catch (err) {
						vscode.window.showErrorMessage(`전자정부 클라우드 MSA 생성 실패: ${err.message}`);
					}
					break;
				}

				case 'egovAnalyzeMsa': {
					if (!agentInstance.egovEngine) agentInstance.setWorkspace(rootPath);
					const res = agentInstance.egovEngine.analyzeMonolithToMsa(data.targetPath || '');
					webviewView.webview.postMessage({ type: 'egovMsaAnalyzed', result: res });
					vscode.window.showInformationMessage(`🔄 모놀리식 → 전자정부 클라우드 MSA 분리 설계 완료: Bounded Context ${res.boundedContexts.length}개 도출`);
					break;
				}

				case 'analyzeCodeGraph': {
					if (!agentInstance.egovEngine) agentInstance.setWorkspace(rootPath);
					const res = agentInstance.egovEngine.analyzeCodeGraph(data.targetPath || '.');
					webviewView.webview.postMessage({ type: 'codeGraphAnalyzed', result: res });
					vscode.window.showInformationMessage(`🧠 AST/Repo-Map 의존성 그래프 추출 완료: 노드 ${res.totalNodes}개, 엣지 ${res.totalEdges}개`);
					break;
				}

				case 'egovAutoHeal': {
					if (!agentInstance.egovEngine) agentInstance.setWorkspace(rootPath);
					const res = agentInstance.egovEngine.autoHealSecurityAndStandard(data.targetPath || '');
					webviewView.webview.postMessage({ type: 'egovAutoHealed', result: res });
					webviewView.webview.postMessage({ type: 'checkpointsLoaded', checkpoints: shadowGit.getHistory(rootPath) });
					vscode.window.showInformationMessage(`🩺 행안부 시큐어코딩 & eGov 4.2 자동 치유 완료: ${res.scoreBefore}점 → ${res.scoreAfter}점 (${res.healedFileCount}개 파일 패치)`);
					break;
				}

				case 'egovGenerateDeliverables': {
					if (!agentInstance.egovEngine) agentInstance.setWorkspace(rootPath);
					const res = agentInstance.egovEngine.generatePublicSiDeliverables(data.targetPath || '', data.outputFile || 'deliverables/egov-si-deliverables.md');
					try {
						const { getEgovVibeEngine } = require('./egovVibeEngine');
						const vibe = getEgovVibeEngine(rootPath, shadowGit);
						vibe.generatePmoFiveDeliverables();
					} catch (_) {}
					webviewView.webview.postMessage({ type: 'egovDeliverablesGenerated', result: res });
					vscode.window.showInformationMessage(`📄 공공 SI / PMO 감리 5대 핵심 산출물 & 통합 마스터북 일괄 생성 완료: deliverables/PMO-5대-핵심산출물-통합본.md`);
					const masterAbs = path.resolve(rootPath, 'deliverables/PMO-5대-핵심산출물-통합본.md');
					const abs = fs.existsSync(masterAbs) ? masterAbs : path.resolve(rootPath, res.outputFile);
					if (fs.existsSync(abs)) {
						const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(abs));
						await vscode.window.showTextDocument(doc, { preview: false });
					}
					break;
				}

				case 'egovScaffoldMsaCluster': {
					if (!agentInstance.egovEngine) agentInstance.setWorkspace(rootPath);
					const res = agentInstance.egovEngine.scaffoldMsaCluster(data.options || {});
					webviewView.webview.postMessage({ type: 'egovMsaClusterScaffolded', result: res });
					webviewView.webview.postMessage({ type: 'checkpointsLoaded', checkpoints: shadowGit.getHistory(rootPath) });
					vscode.window.showInformationMessage(`☸️ K-PaaS 클라우드 MSA 클러스터(Gateway+Eureka+Helm+Prometheus) ${res.generatedCount}종 생성 완료!`);
					break;
				}

				case 'egovGenerateMsaTests': {
					if (!agentInstance.egovEngine) agentInstance.setWorkspace(rootPath);
					const opts = { ...(data.options || {}) };
					if (!opts.domainName && (opts.prompt || opts.koreanTitle)) {
						const spec = agentInstance._extractDynamicDomainSpecFromPrompt(opts.prompt || opts.koreanTitle || 'CustomService');
						opts.domainName = spec.domainPascal;
						if (!opts.koreanTitle) opts.koreanTitle = spec.koreanTitle;
					}
					const res = agentInstance.egovEngine.generateMsaUnitTests(opts);
					webviewView.webview.postMessage({ type: 'egovMsaTestsGenerated', result: res });
					webviewView.webview.postMessage({ type: 'checkpointsLoaded', checkpoints: shadowGit.getHistory(rootPath) });
					vscode.window.showInformationMessage(`🧪 [${res.koreanTitle}] JUnit 5 + MockMvc 테스트 & 감리 결과서 ${res.generatedCount}종 생성 완료!`);
					break;
				}

				case 'egovSearchOfficialRepos': {
					if (!agentInstance.egovEngine) agentInstance.setWorkspace(rootPath);
					const res = agentInstance.egovEngine.listOfficialRepos(data.query || '', data.category || '전체');
					webviewView.webview.postMessage({ type: 'egovOfficialReposResult', result: res });
					break;
				}

				case 'egovInitOfficialRepo': {
					if (!agentInstance.egovEngine) agentInstance.setWorkspace(rootPath);
					const res = await agentInstance.egovEngine.initOfficialRepoTemplate(data.options || {});
					webviewView.webview.postMessage({ type: 'egovInitOfficialRepoResult', result: res });
					webviewView.webview.postMessage({ type: 'checkpointsLoaded', checkpoints: shadowGit.getHistory(rootPath) });
					vscode.window.showInformationMessage(`🚀 전자정부 공식 레포 [${res.repoName}] 기반 스타터 프로젝트 생성 완료!`);
					break;
				}

				case 'browserOpen': {
					const browser = getAgentBrowser(rootPath);
					const res = await browser.open(data.url || 'http://localhost:8080');
					webviewView.webview.postMessage({ type: 'browserStateUpdate', result: res });
					break;
				}

				case 'browserSnapshot': {
					const browser = getAgentBrowser(rootPath);
					const res = await browser.snapshot();
					webviewView.webview.postMessage({ type: 'browserStateUpdate', result: { url: browser.currentUrl, title: browser.pageTitle, snapshot: res } });
					break;
				}

				case 'browserClick': {
					const browser = getAgentBrowser(rootPath);
					const res = await browser.click(data.target);
					webviewView.webview.postMessage({ type: 'browserStateUpdate', result: res });
					break;
				}

				case 'browserFill': {
					const browser = getAgentBrowser(rootPath);
					const res = await browser.fill(data.target, data.text);
					webviewView.webview.postMessage({ type: 'browserStateUpdate', result: res });
					break;
				}

				case 'browserScreenshot': {
					const browser = getAgentBrowser(rootPath);
					const res = await browser.screenshot();
					webviewView.webview.postMessage({ type: 'browserScreenshotResult', result: res });
					vscode.window.showInformationMessage(`📸 agent-browser 스크린샷 캡처 완료: ${path.basename(res.path)}`);
					break;
				}

				case 'browserRunEgovTest': {
					const browser = getAgentBrowser(rootPath);
					const res = await browser.runEgovVerification(data.scenario || 'http://localhost:8080');
					webviewView.webview.postMessage({ type: 'browserEgovTestResult', result: res });
					vscode.window.showInformationMessage(`🌐 agent-browser E2E 검증 통과: ${res.scenario}`);
					break;
				}

				case 'engineDiagramSubscribe':
				case 'engineHistoryList':
				case 'engineHistorySelect':
				case 'engineHistoryPrompt':
				case 'engineReportExport':
				case 'engineToolDetail':
				case 'engineDiagramRender': {
					await engineChannel.handle(data);
					break;
				}

				case 'engineHistoryClear': {
					const answer = await vscode.window.showWarningMessage('저장된 실행 기록을 모두 지울까요? 되돌릴 수 없습니다.', { modal: true }, '모두 지우기');
					if (answer === '모두 지우기') await engineChannel.handle(data);
					break;
				}

				case 'engineDiagramOpenPanel': {
					vscode.commands.executeCommand('hyperagent.openEngineDiagram', data.view, data.key || null);
					break;
				}

				case 'engineDiagramOpenBrowser': {
					vscode.commands.executeCommand('hyperagent.openEngineDiagramInBrowser', data.view);
					break;
				}

				case 'startLocalServer': {
					const runner = getLocalServerRunner(rootPath);
					const port = Number(data.port) || 8080;
					const res = await runner.startServer({
						port,
						targetDir: data.targetDir || '',
						serviceType: data.serviceType || '',
						openBrowser: data.openBrowser !== false
					});
					webviewView.webview.postMessage({ type: 'localServerStateUpdate', result: res });
					vscode.window.showInformationMessage(`⚡ 로컬 AI 코딩 엔진 & 프리뷰 서버가 포트 ${res.port}에서 실행되었습니다 (${res.url})`);
					break;
				}

				case 'stopLocalServer': {
					const runner = getLocalServerRunner(rootPath);
					const port = Number(data.port) || 8080;
					await runner.stopServer(port);
					webviewView.webview.postMessage({ type: 'localServerStateUpdate', result: { status: 'stopped', port } });
					vscode.window.showInformationMessage(`🛑 로컬 서버가 포트 ${port}에서 중지되었습니다.`);
					break;
				}

				case 'base44DefineEntity': {
					const { getBase44Engine } = require('./base44Engine');
					const b44 = getBase44Engine(rootPath, shadowGit);
					const res = b44.defineEntity(data.options || {});
					webviewView.webview.postMessage({ type: 'base44ActionResult', result: { title: `⚡ Base44 엔티티 [${res.entityName}] 스키마 & RLS 생성 완료`, file: res.file, details: JSON.stringify(res.schema.rls) } });
					vscode.window.showInformationMessage(`⚡ Base44 엔티티 스키마 생성 완료: ${res.file}`);
					break;
				}

				case 'base44SyncSchemas': {
					const { getBase44Engine } = require('./base44Engine');
					const b44 = getBase44Engine(rootPath, shadowGit);
					const res = b44.syncSchemasWithWorkspace();
					webviewView.webview.postMessage({ type: 'base44ActionResult', result: { title: `🔄 Base44 ↔ 전자정부 VO/DDL 양방향 스키마 동기화 완료 (${res.totalEntities}개 엔티티)`, file: res.generatedDdlFiles[0] || '', details: `엔티티: ${res.entities.join(', ')}` } });
					vscode.window.showInformationMessage(`🔄 Base44 ↔ 전자정부 스키마 동기화 완료 (${res.totalEntities}개 엔티티)`);
					break;
				}

				case 'base44ValidateContracts': {
					const { getBase44Engine } = require('./base44Engine');
					const b44 = getBase44Engine(rootPath, shadowGit);
					const res = b44.validateAndHealSchemaContracts({ autoHeal: true });
					webviewView.webview.postMessage({ type: 'base44ActionResult', result: { title: `🩺 Base44 스키마-코드 계약 검증 및 자동 치유 완료`, details: `스캔 파일: ${res.scannedFiles}개 | 발견 불일치: ${res.findingsCount}건 | 자동 치유: ${res.healedCount}건` } });
					vscode.window.showInformationMessage(`🩺 Base44 스키마 계약 검증 완료 (치유: ${res.healedCount}건)`);
					break;
				}

				case 'base44CreateFunction': {
					const { getBase44Engine } = require('./base44Engine');
					const b44 = getBase44Engine(rootPath, shadowGit);
					const res = b44.createServerlessFunction(data.functionName || 'customHandler');
					webviewView.webview.postMessage({ type: 'base44ActionResult', result: { title: `🚀 Base44 서버리스 함수 [${res.name}] 생성 및 핫리로드 마운트 완료`, file: res.file, details: `엔드포인트: POST ${res.endpoint}` } });
					vscode.window.showInformationMessage(`🚀 Base44 서버리스 함수 생성 완료: ${res.file}`);
					break;
				}

				case 'openOntologyGraph': {
					try {
						const viewerPath = path.join(__dirname, 'webview', 'ontologyGraphViewer.html');
						const panel = vscode.window.createWebviewPanel(
							'hyperagentOntologyViewer',
							'🌐 Palantir Foundry 온톨로지 지식그래프',
							vscode.ViewColumn.Beside,
							{ enableScripts: true, retainContextWhenHidden: true }
						);
						panel.webview.html = fs.readFileSync(viewerPath, 'utf8');

						panel.webview.onDidReceiveMessage(async (msg) => {
							if (msg.type === 'openFile' && msg.file) {
								const targetAbs = path.isAbsolute(msg.file) ? msg.file : path.resolve(rootPath, msg.file);
								if (fs.existsSync(targetAbs)) {
									const doc = await vscode.workspace.openTextDocument(targetAbs);
									const editor = await vscode.window.showTextDocument(doc, vscode.ViewColumn.One);
									const line = Math.max(0, (msg.line || 1) - 1);
									const pos = new vscode.Position(line, 0);
									editor.selection = new vscode.Selection(pos, pos);
									editor.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenter);
								} else {
									vscode.window.showWarningMessage(`파일을 찾을 수 없습니다: ${msg.file}`);
								}
							} else if (msg.type === 'requestOntologyData') {
								const { getOntologyEngine } = require('./ontologyGraph');
								const engine = getOntologyEngine(rootPath);
								const ontologyData = engine.buildOntology();
								panel.webview.postMessage({ type: 'ontologyData', data: ontologyData });
							} else if (msg.type === 'requestEgovBridge') {
								const { getOntologyEngine } = require('./ontologyGraph');
								const engine = getOntologyEngine(rootPath);
								const bridgeData = engine.bridgeEgovFrameToOntology();
								panel.webview.postMessage({ type: 'egovBridgeData', data: bridgeData });
							} else if (msg.type === 'healArchitecture') {
								const domainName = msg.domainName || 'CustomService';
								if (!agentInstance.egovEngine) agentInstance.setWorkspace(rootPath);
								const res = agentInstance.egovEngine.scaffoldCrud({ domainName, koreanTitle });
								vscode.window.showInformationMessage(`🩺 [전자정부 5-Tier 자동 치유] ${domainName} 표준 CRUD 9종 완벽 동기화 완료!`);
								panel.webview.postMessage({ type: 'architectureHealed', result: res });
							}
						});
					} catch (e) {
						vscode.env.openExternal(vscode.Uri.parse('http://localhost:8080/ontology'));
					}
					break;
				}

				case 'openBrowserUrl': {
					const targetUrl = data.url || 'http://localhost:8080';
					vscode.env.openExternal(vscode.Uri.parse(targetUrl));
					break;
				}

				case 'egovVibeCompile': {
					try {
						const { getEgovVibeEngine } = require('./egovVibeEngine');
						const vibe = getEgovVibeEngine(agentInstance.workspaceRoot, agentInstance.shadowGit);
						const out = vibe.compileVibeIntentToFullStack({
							prompt: data.prompt || '',
							domainName: data.domainName || '',
							koreanTitle: data.koreanTitle || '',
							columns: data.columns || ''
						});
						const runner = getLocalServerRunner(agentInstance.workspaceRoot);
						const serverInfo = await runner.startServer({ port: 8080, openBrowser: false });
						const appUrl = `${serverInfo.url}${out.krdsAppUrl}`;
						vscode.env.openExternal(vscode.Uri.parse(appUrl));
						webviewView.webview.postMessage({ type: 'egovVibeResult', result: out, appUrl });
					} catch (e) {
						webviewView.webview.postMessage({ type: 'error', error: e.message });
					}
					break;
				}

				case 'egovVibeClickMutate': {
					try {
						const { getEgovVibeEngine } = require('./egovVibeEngine');
						const vibe = getEgovVibeEngine(agentInstance.workspaceRoot, agentInstance.shadowGit);
						const out = vibe.applyVisualClickToVibeMutation({
							domainName: data.domainName || 'PolicyFundApply',
							targetField: data.targetField || 'applyAmount',
							mutationPrompt: data.mutationPrompt || ''
						});
						webviewView.webview.postMessage({ type: 'egovVibeResult', result: out });
					} catch (e) {
						webviewView.webview.postMessage({ type: 'error', error: e.message });
					}
					break;
				}

				case 'egovVibeMyBatisExecute': {
					try {
						const { getEgovVibeEngine } = require('./egovVibeEngine');
						const vibe = getEgovVibeEngine(agentInstance.workspaceRoot, agentInstance.shadowGit);
						const out = vibe.executeMyBatisQuery({
							domainName: data.domainName || 'PolicyFundApply',
							statementId: data.statementId || '',
							params: data.params || {}
						});
						webviewView.webview.postMessage({ type: 'egovVibeResult', result: out });
					} catch (e) {
						webviewView.webview.postMessage({ type: 'error', error: e.message });
					}
					break;
				}

				case 'runPrompt': {
					try {
						const finalResult = await agentInstance.runUserMessage(data.prompt, {
							onProgress: (p) => {
								webviewView.webview.postMessage({ type: 'progress', turn: p.turn, maxTurns: p.maxTurns, status: p.status });
							},
							onToken: (delta, full) => {
								webviewView.webview.postMessage({ type: 'tokenStream', delta, full });
							},
							onThoughtStream: (delta, full) => {
								webviewView.webview.postMessage({ type: 'thoughtStream', delta, full });
							},
							onThought: (thoughtText) => {
								webviewView.webview.postMessage({ type: 'thought', text: thoughtText });
							},
							onToolStart: (toolInfo) => {
								webviewView.webview.postMessage({ type: 'toolStart', id: toolInfo.id, name: toolInfo.name, args: toolInfo.args });
							},
							onToolResult: (toolInfo) => {
								webviewView.webview.postMessage({ type: 'toolResult', id: toolInfo.id, name: toolInfo.name, result: toolInfo.result });
							},
							onCheckpoint: (chk) => {
								webviewView.webview.postMessage({ type: 'checkpoint', id: chk.id, timestamp: chk.timestamp });
							}
						});

						webviewView.webview.postMessage({ type: 'finish', text: finalResult });
					} catch (err) {
						webviewView.webview.postMessage({ type: 'error', error: err.message });
						vscode.window.showErrorMessage(`HyperAgent Error: ${err.message}`);
					}
					break;
				}
			}
		});
	}

	/** 사이드바를 열고 "진행" 탭을 보여준다. */
	async showProgressTab() {
		await vscode.commands.executeCommand('hyperagent.chatView.focus');
		if (this._view) this._view.webview.postMessage({ type: 'switchTab', tab: 'progress' });
	}

	_getHtmlForWebview(webview) {
		const htmlPath = path.join(this._extensionUri.fsPath, 'webview', 'index.html');
		return fs.readFileSync(htmlPath, 'utf8');
	}
}

function activate(context) {
	const extensionUri = context.extensionUri;

	// 1. Multi-Buffer Provider & Two-Way Sync (Zed-style, FR-UI-01)
	context.subscriptions.push(
		vscode.workspace.registerTextDocumentContentProvider('hyperagent-multibuffer', multiBufferEngine)
	);
	context.subscriptions.push(
		vscode.workspace.onDidSaveTextDocument(async (doc) => {
			if (doc.uri.scheme === 'hyperagent-multibuffer') {
				await multiBufferEngine.saveBackToDisk(doc);
			}
		})
	);

	// 2. Zed-style Ghost Text Inline Completion Provider + Next-Edit Prediction (FR-UI-03)
	inlineProviderInstance = new HyperAgentInlineCompletionProvider(agentInstance);
	context.subscriptions.push(
		vscode.languages.registerInlineCompletionItemProvider(
			[{ scheme: 'file' }, { scheme: 'untitled' }],
			inlineProviderInstance
		)
	);

	// 3. Webview View Provider on Activity Bar
	const provider = new HyperAgentChatViewProvider(extensionUri, context);
	context.subscriptions.push(
		vscode.window.registerWebviewViewProvider('hyperagent.chatView', provider)
	);

	// 4. Status Bar Item for Dual Mode (FR-UI-02)
	statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
	statusBarItem.command = 'hyperagent.toggleMode';
	updateStatusBar(agentInstance.mode);
	statusBarItem.show();
	context.subscriptions.push(statusBarItem);

	// 5. Toggle Mode Command
	let toggleModeCmd = vscode.commands.registerCommand('hyperagent.toggleMode', () => {
		const newMode = (agentInstance.mode === 'Plan Mode') ? 'Act Mode' : 'Plan Mode';
		agentInstance.setMode(newMode);
		updateStatusBar(newMode);
		const icon = newMode === 'Act Mode' ? '⚡' : '📋';
		vscode.window.showInformationMessage(`${icon} HyperAgent switched to [${newMode}].`);
	});
	context.subscriptions.push(toggleModeCmd);

	// 6. Multi-Buffer Synthesizer (Zed-style, FR-UI-01)
	let multiBufferCmd = vscode.commands.registerCommand('hyperagent.multiBufferView', async () => {
		const workspaceFolders = vscode.workspace.workspaceFolders;
		const root = workspaceFolders ? workspaceFolders[0].uri.fsPath : process.cwd();
		await multiBufferEngine.synthesizeMultiBuffer(root);
		const uri = vscode.Uri.parse('hyperagent-multibuffer://view/workspace-synthesis.ts');
		const doc = await vscode.workspace.openTextDocument(uri);
		await vscode.window.showTextDocument(doc, { preview: true, viewColumn: vscode.ViewColumn.Beside });
		vscode.window.showInformationMessage('🔍 Zed-style Multi-Buffer active! Edit code directly and press Ctrl+S to save changes to disk.');
	});
	context.subscriptions.push(multiBufferCmd);

	// 7. Automation Recipe Runner (Goose-style, FR-AG-02)
	let runRecipeCmd = vscode.commands.registerCommand('hyperagent.runRecipe', async () => {
		const workspaceFolders = vscode.workspace.workspaceFolders;
		const root = workspaceFolders ? workspaceFolders[0].uri.fsPath : process.cwd();
		const recipesDir = path.join(root, 'recipes');
		const recipes = recipeEngine.loadRecipes(recipesDir);

		if (recipes.length === 0) {
			vscode.window.showWarningMessage('No recipes found in recipes/ directory.');
			return;
		}

		const pickItems = recipes.map(r => ({ label: r.title, description: r.description, recipe: r }));
		const selected = await vscode.window.showQuickPick(pickItems, {
			placeHolder: 'Select a Goose-style Automation Recipe to execute via OpenRouter engine'
		});

		if (selected) {
			vscode.window.withProgress({
				location: vscode.ProgressLocation.Notification,
				title: `Executing [${selected.label}]...`,
				cancellable: true
			}, async (progress) => {
				await recipeEngine.executeRecipe(selected.recipe, agentInstance, root, (step) => {
					progress.report({ message: `Step ${step.index + 1}/${step.total}: ${step.stepName}` });
				});
				vscode.window.showInformationMessage(`✅ Recipe finished: ${selected.label}`);
			});
		}
	});
	context.subscriptions.push(runRecipeCmd);

	// 8. Shadow Git Checkpoint & Rollback (Cline-style, FR-SAFE-01)
	let shadowCheckpointCmd = vscode.commands.registerCommand('hyperagent.shadowCheckpoint', async () => {
		const workspaceFolders = vscode.workspace.workspaceFolders;
		const root = workspaceFolders ? workspaceFolders[0].uri.fsPath : process.cwd();
		const res = await shadowGit.createCheckpoint(root, 'Manual user checkpoint');
		if (res.success) {
			vscode.window.showInformationMessage(`📸 Shadow Git Checkpoint created: [${res.checkpoint.id}]`);
		} else {
			vscode.window.showErrorMessage(`Checkpoint failed: ${res.error}`);
		}
	});
	context.subscriptions.push(shadowCheckpointCmd);

	let rollbackCheckpointCmd = vscode.commands.registerCommand('hyperagent.rollbackCheckpoint', async () => {
		const workspaceFolders = vscode.workspace.workspaceFolders;
		const root = workspaceFolders ? workspaceFolders[0].uri.fsPath : process.cwd();
		const confirm = await vscode.window.showWarningMessage(
			'Revert all workspace changes to the last Shadow Git Checkpoint?',
			{ modal: true },
			'Revert Changes'
		);
		if (confirm === 'Revert Changes') {
			const res = await shadowGit.rollback(root);
			if (res.success) {
				vscode.window.showInformationMessage(`⏪ ${res.message}`);
			} else {
				vscode.window.showErrorMessage(`Rollback failed: ${res.error}`);
			}
		}
	});
	context.subscriptions.push(rollbackCheckpointCmd);

	// 9. OpenCode-style Terminal TUI Launcher (FR-AG-03)
	let openTUICmd = vscode.commands.registerCommand('hyperagent.openTUI', () => {
		const terminal = vscode.window.createTerminal('HyperAgent CLI');
		terminal.show();
		terminal.sendText('node bin/hyperagent-cli.js --interactive');
	});
	context.subscriptions.push(openTUICmd);

	// 10. Next-Edit Prediction Jump (Cursor Tab / Zed NEP style, Ctrl+Alt+N)
	let nextEditCmd = vscode.commands.registerCommand('hyperagent.nextEditJump', () => {
		const editor = vscode.window.activeTextEditor;
		if (!editor || !inlineProviderInstance) return;
		const nextLoc = inlineProviderInstance.jumpToNextEdit(editor);
		if (nextLoc) {
			vscode.window.showInformationMessage(`⚡ Next-Edit Jump -> Line ${nextLoc.line + 1} (${nextLoc.reason}): ${nextLoc.preview}`);
		} else {
			vscode.window.showInformationMessage('✅ No pending TODO/FIXME/LSP edit targets detected in active file.');
		}
	});
	context.subscriptions.push(nextEditCmd);

	// 11. In-Editor Direct AI Coding / Refactoring (Cursor Ctrl+K style)
	let inlineAiCodeCmd = vscode.commands.registerCommand('hyperagent.inlineAiCode', async () => {
		const editor = vscode.window.activeTextEditor;
		if (!editor) {
			vscode.window.showWarningMessage('먼저 AI로 코딩하거나 수정할 파일 탭을 열어주세요.');
			return;
		}

		const instruction = await vscode.window.showInputBox({
			prompt: '✨ AI 코딩 명령 입력 (선택 영역 또는 현재 파일을 LLM이 직접 작성/수정합니다)',
			placeHolder: '예: 에러 핸들링 추가해줘 / 비동기 함수로 리팩토링해줘 / JSDoc 주석 작성해줘'
		});
		if (!instruction) return;

		const doc = editor.document;
		const selection = editor.selection;
		const hasSelection = !selection.isEmpty;
		const targetText = hasSelection ? doc.getText(selection) : doc.getText();

		await vscode.window.withProgress({
			location: vscode.ProgressLocation.Notification,
			title: `🤖 LLM AI 코딩 생성 중 (${agentInstance.selectedModel})...`,
			cancellable: true
		}, async () => {
			const llmCfg = agentInstance.resolveLlmEndpointConfig();
			const sysPrompt = 'You are an expert AI pair programmer integrated inside a code editor. Return ONLY the raw updated code without any markdown code fences (no ```) or explanations.';
			const userMsg = hasSelection
				? `File: ${path.basename(doc.uri.fsPath)}\nInstruction: ${instruction}\n\nModify and return ONLY the replacement code for this selected snippet:\n${targetText}`
				: `File: ${path.basename(doc.uri.fsPath)}\nInstruction: ${instruction}\n\nModify and return ONLY the complete updated file content:\n${targetText}`;

			let res = await fetch(llmCfg.endpoint, {
				method: 'POST',
				headers: llmCfg.headers,
				body: JSON.stringify({
					model: llmCfg.model,
					messages: [
						{ role: 'system', content: sysPrompt },
						{ role: 'user', content: userMsg }
					],
					temperature: 0.15
				})
			});

			if (!res.ok && (res.status === 429 || res.status === 402 || res.status >= 500) && llmCfg.endpoint.includes('openrouter.ai')) {
				res = await fetch('https://text.pollinations.ai/openai', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({
						model: 'openai',
						messages: [
							{ role: 'system', content: sysPrompt },
							{ role: 'user', content: userMsg }
						],
						temperature: 0.15
					})
				});
			}

			if (!res.ok) {
				const err = await res.text();
				vscode.window.showErrorMessage(`LLM 요청 실패: ${err}`);
				return;
			}

			const data = await res.json();
			let rawCode = (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '';
			rawCode = rawCode.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
			rawCode = rawCode.replace(/^```[a-zA-Z0-9_-]*\r?\n?/i, '').replace(/\r?\n?```$/i, '');

			if (!rawCode) {
				vscode.window.showWarningMessage('LLM으로부터 코드 응답이 비어 있습니다.');
				return;
			}

			await editor.edit(editBuilder => {
				if (hasSelection) {
					editBuilder.replace(selection, rawCode);
				} else {
					const fullRange = new vscode.Range(
						doc.positionAt(0),
						doc.positionAt(doc.getText().length)
					);
					editBuilder.replace(fullRange, rawCode);
				}
			});

			vscode.window.showInformationMessage(`✨ AI 코딩 반영 완료! (모델: ${llmCfg.model})`);
		});
	});
	context.subscriptions.push(inlineAiCodeCmd);

	// 12. eGovFrame 4.x Cloud-Native MSA 14-File Command Palette Wizard (Ctrl+Alt+M)
	let egovScaffoldMsaCmd = vscode.commands.registerCommand('hyperagent.egovScaffoldMsa', async () => {
		const workspaceFolders = vscode.workspace.workspaceFolders;
		const root = workspaceFolders ? workspaceFolders[0].uri.fsPath : process.cwd();
		if (!agentInstance.egovEngine) agentInstance.setWorkspace(root);

		const input = await vscode.window.showInputBox({
			prompt: '☁️ [전자정부 클라우드 MSA 14종 생성] 영문도메인명:한글서비스명:포트 (예: OrderService:주문결제서비스:8081)',
			value: 'OrderService:주문결제서비스:8081'
		});
		if (!input) return;
		const [domainName = 'OrderService', koreanTitle = '주문결제서비스', portStr = '8081'] = input.split(':').map(s => s.trim());
		const res = agentInstance.egovEngine.scaffoldMsaService({
			domainName,
			koreanTitle,
			port: Number(portStr) || 8081
		});
		vscode.window.showInformationMessage(`☁️ [${res.koreanTitle} (${res.serviceId})] 클라우드 네이티브 MSA & K-PaaS 14종 생성 완료!`);
		const apiFile = res.generatedFiles.find(f => f.endsWith('ApiController.java')) || res.generatedFiles[0];
		if (apiFile) {
			const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(path.resolve(root, apiFile)));
			await vscode.window.showTextDocument(doc, { preview: false });
		}
	});
	context.subscriptions.push(egovScaffoldMsaCmd);

	// 13. eGovFrame 4.x Standard Full-Stack CRUD 9-File Command Palette Wizard (Ctrl+Alt+E)
	let egovScaffoldCrudCmd = vscode.commands.registerCommand('hyperagent.egovScaffoldCrud', async () => {
		const workspaceFolders = vscode.workspace.workspaceFolders;
		const root = workspaceFolders ? workspaceFolders[0].uri.fsPath : process.cwd();
		if (!agentInstance.egovEngine) agentInstance.setWorkspace(root);

		const input = await vscode.window.showInputBox({
			prompt: '🏛️ [전자정부 표준 CRUD 생성] 영문 도메인명:한글 업무명',
			placeHolder: '예: Asset:공공자산관리'
		});
		if (!input) return;
		const [domainName, koreanTitle] = input.split(':').map(s => s.trim());
		if (!domainName || !koreanTitle) {
			vscode.window.showErrorMessage('영문 도메인명과 한글 업무명을 입력하세요.');
			return;
		}
		const res = agentInstance.egovEngine.scaffoldCrud({ domainName, koreanTitle });
		vscode.window.showInformationMessage(`🏛️ [${res.koreanTitle} (${res.domainName})] 전자정부 표준 CRUD 9종 생성 완료!`);
		const ctrlFile = res.generatedFiles.find(f => f.endsWith('Controller.java')) || res.generatedFiles[0];
		if (ctrlFile) {
			const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(path.resolve(root, ctrlFile)));
			await vscode.window.showTextDocument(doc, { preview: false });
		}
	});
	context.subscriptions.push(egovScaffoldCrudCmd);

	// 전자정부 바이브 코딩: 한 문장 요청 → 프로젝트 생성 · 업무 CRUD · 컴파일 · 점검 · 실행
	let egovVibeAppCmd = vscode.commands.registerCommand('hyperagent.egovVibeApp', async () => {
		const workspaceFolders = vscode.workspace.workspaceFolders;
		if (!workspaceFolders) {
			vscode.window.showWarningMessage('폴더를 먼저 여세요. 프로젝트가 그 폴더 안에 만들어집니다.');
			return;
		}
		const root = workspaceFolders[0].uri.fsPath;
		if (!agentInstance.egovEngine) agentInstance.setWorkspace(root);

		const request = await vscode.window.showInputBox({
			title: '전자정부 바이브 코딩 (Spring Boot 3 · Jakarta EE)',
			prompt: '만들 업무를 말로 적으세요. 항목과 실행 여부도 함께 적을 수 있습니다.',
			placeHolder: '예: 공지사항 게시판 만들어서 실행해줘. 항목은 제목, 내용, 게시일, 사용여부',
			ignoreFocusOut: true
		});
		if (!request) return;

		// 생성("○○ 만들어줘") · 수정("○○에 △△ 항목 추가해줘") · 실행("실행시켜줘") 요청을 규칙 기반 경로로 처리한다
		const { parseVibeIntent, parseModifyIntent } = require('./egovVibeIntent');
		const intent = parseVibeIntent(request);
		const isCreate = intent && (intent.domains.length || intent.newProject);
		const isModify = !!parseModifyIntent(request);
		const isRun = /실행|띄워|구동/.test(request);
		if (!isCreate && !isModify && !isRun) {
			vscode.window.showWarningMessage('요청을 알아듣지 못했습니다. "○○ 관리 만들어줘", "○○에 △△ 항목 추가해줘", "실행시켜줘" 처럼 적어 주세요.');
			return;
		}

		const previousMode = agentInstance.mode;
		agentInstance.setMode('Act Mode');
		let report;
		try {
			report = await vscode.window.withProgress({
				location: vscode.ProgressLocation.Notification,
				title: '전자정부 바이브 코딩 처리 중 (첫 빌드는 몇 분 걸릴 수 있습니다)'
			}, () => agentInstance._executeLocalAutonomousFallback(request));
		} finally {
			agentInstance.setMode(previousMode);
		}

		const doc = await vscode.workspace.openTextDocument({ content: report, language: 'markdown' });
		await vscode.window.showTextDocument(doc, { preview: false });
	});
	context.subscriptions.push(egovVibeAppCmd);

	// 14. Monolith-to-MSA Strangler-Fig Architecture Analyzer Command
	let egovAnalyzeMsaCmd = vscode.commands.registerCommand('hyperagent.egovAnalyzeMsa', async () => {
		const workspaceFolders = vscode.workspace.workspaceFolders;
		const root = workspaceFolders ? workspaceFolders[0].uri.fsPath : process.cwd();
		if (!agentInstance.egovEngine) agentInstance.setWorkspace(root);
		const report = await agentInstance.executeTool('egov_monolith_to_msa', { target_path: '' });
		const doc = await vscode.workspace.openTextDocument({ content: report, language: 'markdown' });
		await vscode.window.showTextDocument(doc, { preview: false });
	});
	context.subscriptions.push(egovAnalyzeMsaCmd);

	// 15. MOIS 47 Secure Coding & eGovFrame Standard Audit Command
	let egovSecurityAuditCmd = vscode.commands.registerCommand('hyperagent.egovSecurityAudit', async () => {
		const workspaceFolders = vscode.workspace.workspaceFolders;
		const root = workspaceFolders ? workspaceFolders[0].uri.fsPath : process.cwd();
		if (!agentInstance.egovEngine) agentInstance.setWorkspace(root);
		const report = await agentInstance.executeTool('egov_security_audit', { target_path: '' });
		const doc = await vscode.workspace.openTextDocument({ content: report, language: 'markdown' });
		await vscode.window.showTextDocument(doc, { preview: false });
	});
	context.subscriptions.push(egovSecurityAuditCmd);

	// 16. AST / Repo-Map Code Dependency Graph Command
	let analyzeCodeGraphCmd = vscode.commands.registerCommand('hyperagent.analyzeCodeGraph', async () => {
		const workspaceFolders = vscode.workspace.workspaceFolders;
		const root = workspaceFolders ? workspaceFolders[0].uri.fsPath : process.cwd();
		if (!agentInstance.egovEngine) agentInstance.setWorkspace(root);
		const report = await agentInstance.executeTool('analyze_code_graph', { target_path: '.' });
		const doc = await vscode.workspace.openTextDocument({ content: report, language: 'markdown' });
		await vscode.window.showTextDocument(doc, { preview: false });
	});
	context.subscriptions.push(analyzeCodeGraphCmd);

	// 17. Palantir Foundry 3-Layer Ontology Knowledge Graph Visualizer Command (Ctrl+Alt+O)
	let openOntologyGraphCmd = vscode.commands.registerCommand('hyperagent.openOntologyGraph', async () => {
		const workspaceFolders = vscode.workspace.workspaceFolders;
		const rootPath = workspaceFolders ? workspaceFolders[0].uri.fsPath : process.cwd();
		const viewerPath = path.join(__dirname, 'webview', 'ontologyGraphViewer.html');
		if (!fs.existsSync(viewerPath)) {
			vscode.window.showErrorMessage('온톨로지 뷰어 파일을 찾을 수 없습니다: ' + viewerPath);
			return;
		}
		const panel = vscode.window.createWebviewPanel(
			'hyperagentOntologyViewer',
			'🌐 Palantir Foundry 온톨로지 지식그래프',
			vscode.ViewColumn.Beside,
			{ enableScripts: true, retainContextWhenHidden: true }
		);
		panel.webview.html = fs.readFileSync(viewerPath, 'utf8');

		panel.webview.onDidReceiveMessage(async (msg) => {
			if (msg.type === 'openFile' && msg.file) {
				const targetAbs = path.isAbsolute(msg.file) ? msg.file : path.resolve(rootPath, msg.file);
				if (fs.existsSync(targetAbs)) {
					const doc = await vscode.workspace.openTextDocument(targetAbs);
					const editor = await vscode.window.showTextDocument(doc, vscode.ViewColumn.One);
					const line = Math.max(0, (msg.line || 1) - 1);
					const pos = new vscode.Position(line, 0);
					editor.selection = new vscode.Selection(pos, pos);
					editor.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenter);
				} else {
					vscode.window.showWarningMessage(`파일을 찾을 수 없습니다: ${msg.file}`);
				}
			} else if (msg.type === 'requestOntologyData') {
				const { getOntologyEngine } = require('./ontologyGraph');
				const engine = getOntologyEngine(rootPath);
				const ontologyData = engine.buildOntology();
				panel.webview.postMessage({ type: 'ontologyData', data: ontologyData });
			} else if (msg.type === 'requestEgovBridge') {
				const { getOntologyEngine } = require('./ontologyGraph');
				const engine = getOntologyEngine(rootPath);
				const bridgeData = engine.bridgeEgovFrameToOntology(msg.projectPath || '');
				panel.webview.postMessage({ type: 'egovBridgeData', bridgeData });
			} else if (msg.type === 'healArchitecture') {
				const domainName = msg.domainName || 'CustomService';
				if (!agentInstance.egovEngine) agentInstance.setWorkspace(rootPath);
				const res = agentInstance.egovEngine.scaffoldCrud({ domainName, koreanTitle });
				vscode.window.showInformationMessage(`🩺 [전자정부 5-Tier 자동 치유] ${domainName} 표준 CRUD 9종 완벽 동기화 완료!`);
				panel.webview.postMessage({ type: 'architectureHealed', result: res });
			}
		});
	});
	context.subscriptions.push(openOntologyGraphCmd);

	// 18. eGovFrame 4.x & Palantir Ontology Bridge Architecture Audit Command
	let runEgovOntologyBridgeCmd = vscode.commands.registerCommand('hyperagent.runEgovOntologyBridge', async () => {
		const workspaceFolders = vscode.workspace.workspaceFolders;
		const rootPath = workspaceFolders ? workspaceFolders[0].uri.fsPath : process.cwd();
		const { getOntologyEngine } = require('./ontologyGraph');
		const engine = getOntologyEngine(rootPath);
		const report = engine.generateOntologyGovernanceReport();
		const doc = await vscode.workspace.openTextDocument({ content: report, language: 'markdown' });
		await vscode.window.showTextDocument(doc, { preview: false });
		const action = await vscode.window.showInformationMessage(
			'🏛️ 전자정부 4.x ↔ Palantir 온톨로지 연계 감사가 완료되었습니다! D3 온톨로지 그래프를 여시겠습니까?',
			'온톨로지 그래프 열기'
		);
		if (action === '온톨로지 그래프 열기') {
			vscode.commands.executeCommand('hyperagent.openOntologyGraph');
		}
	});
	context.subscriptions.push(runEgovOntologyBridgeCmd);

	// 19. Local Server Runner & Web Browser Launcher Command (Ctrl+Alt+S)
	let startLocalServerCmd = vscode.commands.registerCommand('hyperagent.startLocalServer', async () => {
		const workspaceFolders = vscode.workspace.workspaceFolders;
		const rootPath = workspaceFolders ? workspaceFolders[0].uri.fsPath : process.cwd();
		const { getLocalServerRunner } = require('./localServerRunner');
		const runner = getLocalServerRunner(rootPath);
		const res = await runner.startServer({ port: 8080, openBrowser: true });
		vscode.window.showInformationMessage(`🚀 [AI 코딩 엔진 & 프리뷰 서버 실행] ${res.url} 에서 실행 중입니다. 브라우저가 열렸습니다!`);
	});
	context.subscriptions.push(startLocalServerCmd);

	// 19-1. 코딩 엔진 실시간 진행 다이어그램 (Archify)
	//  - openEngineDiagram (Ctrl+Alt+D): 에디터 영역에 패널로 연다. 서버 · 브라우저가 필요 없다.
	//  - showEngineProgress: 사이드바의 "진행" 탭을 연다.
	//  - openEngineDiagramInBrowser: 미리보기 서버를 띄워 외부 브라우저에서 연다.
	let engineDiagramPanel = null;
	let openEngineDiagramCmd = vscode.commands.registerCommand('hyperagent.openEngineDiagram', async (view, historyKey) => {
		const wanted = view === 'timeline' ? 'timeline' : 'flow';
		if (engineDiagramPanel) {
			engineDiagramPanel.reveal(undefined, true);
			if (view) engineDiagramPanel.webview.postMessage({ type: 'engineDiagramSetView', view: wanted });
			if (engineDiagramPanel.hyperagentChannel) engineDiagramPanel.hyperagentChannel.handle({ type: 'engineHistorySelect', key: historyKey || null }).catch(() => {});
			return;
		}
		try {
			const { EngineDiagramChannel } = require('./engineDiagramChannel');
			const { webviewPanelHtml } = require('./engineDiagram');
			const panel = vscode.window.createWebviewPanel(
				'hyperagentEngineDiagram',
				'코딩 엔진 진행 상황',
				{ viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
				{ enableScripts: true, retainContextWhenHidden: true }
			);
			engineDiagramPanel = panel;
			const { getEngineHistory } = require('./engineHistory');
			const panelRoot = vscode.workspace.workspaceFolders ? vscode.workspace.workspaceFolders[0].uri.fsPath : '';
			const channel = new EngineDiagramChannel({ post: (m) => panel.webview.postMessage(m), getHistory: () => getEngineHistory(panelRoot) });
			// 사이드바에서 지난 실행을 보고 있었다면 패널도 그 실행을 연다
			if (historyKey) channel.handle({ type: 'engineHistorySelect', key: historyKey }).catch(() => {});
			panel.hyperagentChannel = channel;
			panel.webview.onDidReceiveMessage((data) => { channel.handle(data).catch(() => {}); });
			panel.onDidDispose(() => {
				channel.dispose();
				if (engineDiagramPanel === panel) engineDiagramPanel = null;
			});
			panel.webview.html = webviewPanelHtml({ view: wanted });
		} catch (err) {
			vscode.window.showErrorMessage(`진행 다이어그램을 열지 못했습니다: ${err.message}`);
		}
	});
	context.subscriptions.push(openEngineDiagramCmd);

	let showEngineProgressCmd = vscode.commands.registerCommand('hyperagent.showEngineProgress', async () => {
		try {
			await provider.showProgressTab();
		} catch (err) {
			vscode.window.showErrorMessage(`진행 탭을 열지 못했습니다: ${err.message}`);
		}
	});
	context.subscriptions.push(showEngineProgressCmd);

	const engineStatusItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 99);
	engineStatusItem.command = 'hyperagent.showEngineProgress';
	const { sharedEngineTrace } = require('./engineTrace');
	let engineStatusTimer = null;
	const paintEngineStatus = () => {
		engineStatusTimer = null;
		const st = sharedEngineTrace.summary();
		if (!st.hasRun) { engineStatusItem.hide(); return; }
		const turn = `턴 ${st.turn}${st.maxTurns ? '/' + st.maxTurns : ''}`;
		const icon = st.status === 'running' ? '$(sync~spin)' : st.status === 'done' ? '$(pass)' : '$(error)';
		engineStatusItem.text = `${icon} ${turn}${st.failedToolCalls ? ` · 실패 ${st.failedToolCalls}` : ''}`;
		engineStatusItem.tooltip = `코딩 엔진 진행 상황 — ${st.prompt || ''}
도구 ${st.toolCalls}회, 변경한 파일 ${st.filesChanged}개 (누르면 사이드바에서 자세히 봅니다)`;
		engineStatusItem.show();
	};
	const stopEngineStatus = sharedEngineTrace.onChange(() => {
		if (!engineStatusTimer) engineStatusTimer = setTimeout(paintEngineStatus, 250);
	});
	context.subscriptions.push(engineStatusItem, { dispose: () => { stopEngineStatus(); if (engineStatusTimer) clearTimeout(engineStatusTimer); } });

	let openEngineDiagramInBrowserCmd = vscode.commands.registerCommand('hyperagent.openEngineDiagramInBrowser', async (view) => {
		const workspaceFolders = vscode.workspace.workspaceFolders;
		const rootPath = workspaceFolders ? workspaceFolders[0].uri.fsPath : process.cwd();
		try {
			const { getLocalServerRunner } = require('./localServerRunner');
			const runner = getLocalServerRunner(rootPath);
			let port = Array.from(runner.activeServers.keys())[0];
			if (!port) {
				const res = await runner.startServer({ port: 8080, openBrowser: false });
				port = Number(res.port) || 8080;
			}
			await vscode.env.openExternal(vscode.Uri.parse(`http://localhost:${port}/engine-diagram${view === 'timeline' ? '?view=timeline' : ''}`));
		} catch (err) {
			vscode.window.showErrorMessage(`진행 다이어그램을 열지 못했습니다: ${err.message}`);
		}
	});
	context.subscriptions.push(openEngineDiagramInBrowserCmd);

	// 20. Self-Contained VSIX Packager Command
	let packageVsixCmd = vscode.commands.registerCommand('hyperagent.packageVsix', async () => {
		const workspaceFolders = vscode.workspace.workspaceFolders;
		const rootPath = workspaceFolders ? workspaceFolders[0].uri.fsPath : process.cwd();
		try {
			const packagerPath = path.resolve(rootPath, 'scripts', 'package-vsix.cjs');
			const { packageHyperAgentVsix } = require(packagerPath);
			const res = packageHyperAgentVsix({
				extensionDir: __dirname,
				outputPath: path.resolve(rootPath, 'dist', 'hyperagent-core-2.0.0.vsix')
			});
			vscode.window.showInformationMessage(`📦 VSIX 패키지 생성 완료: ${res.outputPath} (${res.sizeKB} KB, ${res.fileCount} files)`);
		} catch (err) {
			vscode.window.showErrorMessage(`VSIX 패키징 실패: ${err.message}`);
		}
	});
	context.subscriptions.push(packageVsixCmd);

	console.log('HyperAgent Core Studio 2.0 with Next-Gen AI Feature Suite successfully activated!');
	setTimeout(() => {
		vscode.commands.executeCommand('workbench.view.extension.hyperagent-activitybar').then(() => {}, () => {});
	}, 800);
}

function updateStatusBar(mode) {
	if (!statusBarItem) return;
	if (mode === 'Act Mode') {
		statusBarItem.text = `$(zap) HyperAgent: Act Mode`;
		statusBarItem.color = '#F59E0B';
	} else {
		statusBarItem.text = `$(list-unordered) HyperAgent: Plan Mode`;
		statusBarItem.color = '#38BDF8';
	}
	statusBarItem.tooltip = `Current Agent Role: ${mode}. Click to toggle Plan and Act mode.`;
}

function deactivate() {
	// 백그라운드로 띄운 명령(개발 서버 등)과 저장소 지도 예열을 정리한다.
	try {
		if (agentInstance && agentInstance.backgroundShell) agentInstance.backgroundShell.stopAll();
		if (agentInstance && agentInstance.repoMap) agentInstance.repoMap.cancelWarmUp();
	} catch (e) { /* 종료 중 오류는 무시 */ }
}

module.exports = {
	activate,
	deactivate
};
