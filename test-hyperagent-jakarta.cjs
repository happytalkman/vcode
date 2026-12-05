const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { HyperAgentCore } = require('./hyperagent-data/extensions/hyperagent-core/agentCore');
const { EgovEngine } = require('./hyperagent-data/extensions/hyperagent-core/egovEngine');

async function run() {
	const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'hyperagent-jakarta-'));
	const agent = new HyperAgentCore();
	agent.setWorkspace(workspace);
	try {
		const engine = new EgovEngine(workspace);
		assert.throws(() => engine.scaffoldCrud({}), /domainName and koreanTitle are required/);
		assert.throws(() => engine.scaffoldMsaService({}), /domainName and koreanTitle are required/);
		assert.throws(() => engine.generateMsaUnitTests({}), /domainName and koreanTitle are required/);
		engine.scaffoldCrud({
			domainName: 'CitizenProfile',
			koreanTitle: '국민정보',
			subPackage: 'citizenprofile',
			outputDir: 'generated'
		});

		const generatedFiles = [
			'generated/src/main/java/egovframework/let/citizenprofile/service/impl/EgovCitizenProfileServiceImpl.java',
			'generated/src/main/java/egovframework/let/citizenprofile/web/EgovCitizenProfileController.java'
		];
		const generatedJava = generatedFiles
			.map(file => fs.readFileSync(path.join(workspace, file), 'utf8'))
			.join('\n');
		assert.ok(generatedJava.includes('import jakarta.annotation.Resource;'));
		assert.ok(!generatedJava.includes('import javax.'));

		await agent.executeTool('egov_scaffold_msa', {
			domain_name: 'CitizenProfile',
			korean_title: '국민정보',
			service_port: 8099,
			output_dir: 'msa'
		});
		const msaConfig = fs.readFileSync(path.join(workspace, 'msa/src/main/resources/application-msa.yml'), 'utf8');
		assert.ok(msaConfig.includes('  port: 8099'));

		const originalFetch = global.fetch;
		let completionCount = 0;
		global.fetch = async () => {
			completionCount++;
			const message = completionCount === 1
				? {
					role: 'assistant',
					content: '',
					tool_calls: [{
						id: 'call_crud',
						type: 'function',
						function: {
							name: 'egov_scaffold_crud',
							arguments: JSON.stringify({
								domain_name: 'CitizenProfile',
								korean_title: '국민정보',
								output_dir: 'natural-language'
							})
						}
					}]
				}
				: { role: 'assistant', content: '요청한 전자정부 CRUD를 생성했습니다.' };
			return { ok: true, status: 200, json: async () => ({ choices: [{ message }] }) };
		};
		try {
			const codingAgent = new HyperAgentCore();
			codingAgent.setWorkspace(workspace);
			let scaffoldCalled = false;
			await codingAgent.runUserMessage('전자정부 4.2 기반 국민정보 CRUD를 만들어줘', {
				onToolStart: tool => { scaffoldCalled = tool.name === 'egov_scaffold_crud'; }
			});
			assert.strictEqual(scaffoldCalled, true);
			assert.strictEqual(completionCount, 2);
			const generatedService = fs.readFileSync(path.join(workspace,
				'natural-language/src/main/java/egovframework/let/citizenprofile/service/impl/EgovCitizenProfileServiceImpl.java'), 'utf8');
			assert.ok(generatedService.includes('import jakarta.annotation.Resource;'));
		} finally {
			global.fetch = originalFetch;
		}

		let toolStarted = false;
		const message = await agent._executeLocalAutonomousFallback(
			"egov_scaffold_crud domain_name='FallbackDomain' korean_title='오프라인요청' 생성해줘",
			{ onToolStart: () => { toolStarted = true; } }
		);
		assert.ok(message.includes('오프라인요청') && message.includes('FallbackDomain'));
		assert.strictEqual(toolStarted, true);
		const fallbackService = fs.readFileSync(path.join(workspace,
			'egov-generated/fallbackdomain/src/main/java/egovframework/let/fallbackdomain/service/impl/EgovFallbackDomainServiceImpl.java'), 'utf8');
		assert.ok(fallbackService.includes('import jakarta.annotation.Resource;'));
	} finally {
		// 체크포인트가 작업 폴더에서 git 을 돌리는 동안에는 폴더를 지울 수 없다 (Windows EPERM)
		await agent.whenIdle();
		fs.rmSync(workspace, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
	}
}

run().then(() => {
	console.log('PASS: Jakarta CRUD generation and no fabricated offline coding.');
}).catch(error => {
	console.error(error);
	process.exitCode = 1;
});