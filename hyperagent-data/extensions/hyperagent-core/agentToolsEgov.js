/**
 * 전자정부 표준프레임워크 도구 (검색 · 생성 · 점검 · 빌드).
 * agentCore.js 의 executeTool 에서 떼어 낸 것이다: 도구 이름 → (agent, args) => 결과 문자열.
 * agent 는 AgentCore (workspaceRoot · egovEngine 등을 쓴다). 여기 있는 도구는 agentCore 의 다른 상태를 건드리지 않는다.
 */
const { RULE_CATALOG } = require('./egovGuide');
const { getLocalServerRunner } = require('./localServerRunner');

const egovTools = {
    egov_search_component: async (agent, args) => {
        const res = agent.egovEngine.searchComponents(args.query || '', args.category || '');
        const topItems = res.results.slice(0, 15).map(c =>
            `• [${c.id}] ${c.title} (${c.javaPackage}) - ${c.desc}\n` +
            `  Controllers: ${c.controllers.map(x => x.path).join(', ') || 'N/A'}\n` +
            `  Services: ${c.services.slice(0, 3).map(x => x.path).join(', ') || 'N/A'}\n` +
            `  SQL XMLs: ${c.sqlXmls.slice(0, 3).map(x => x.path).join(', ') || 'N/A'}`
        ).join('\n');
        return `[eGovFrame 253 공통컴포넌트 검색 결과: 총 ${res.totalMatched}건 매칭 (전체 패키지 ${res.stats.totalComponents}개 / 컨트롤러 ${res.stats.totalControllers}개 / 서비스 ${res.stats.totalServices}개 / SQL ${res.stats.totalSqlXmls}개)]\n${topItems || '조건에 맞는 공통컴포넌트가 없습니다.'}`;
    },

    egov_scaffold_crud: async (agent, args) => {
        if (!String(args.domain_name || '').trim() || !String(args.korean_title || '').trim()) {
            return 'CRUD 생성을 위해 domain_name과 korean_title이 필요합니다. 사용자의 자연어 요청에서 값을 확인하거나 추가로 질문하세요.';
        }
        const res = agent.egovEngine.scaffoldCrud({
            domainName: args.domain_name,
            koreanTitle: args.korean_title,
            basePackage: args.base_package || 'egovframework.let',
            subPackage: args.sub_package || '',
            tableName: args.table_name || '',
            columns: args.columns || '',
            outputDir: args.output_dir || ''
        });
        return `Successfully generated ${res.generatedCount} eGovFrame 4.x Standard CRUD files for [${res.koreanTitle} (${res.domainName})] in package [${res.fullPackage}]:\n` +
            res.generatedFiles.map(f => `- ${f}`).join('\n');
    },

    egov_import_component: async (agent, args) => {
        try {
            const res = agent.egovEngine.importComponent(args.pkg_or_id, args.target_dir || 'egov-imported');
            return `Successfully imported ${res.copiedCount} source files from eGovFrame component [${res.component.id}: ${res.component.title}]:\n` +
                res.copiedFiles.map(f => `- ${f}`).join('\n');
        } catch (err) {
            return `Error importing eGovFrame component: ${err.message}`;
        }
    },

    egov_security_audit: async (agent, args) => {
        const res = agent.egovEngine.auditStandardAndSecurity(args.target_path || '');
        const findingLines = res.findings.slice(0, 25).map(f =>
            `[${f.severity}] ${f.ruleId} | ${f.file}:${f.line}\n  코드: ${f.snippet}\n  권고: ${f.message}`
        ).join('\n');
        return `[행정안전부 시큐어코딩 & 전자정부 표준 준수 감사 리포트]\n` +
            `- 검사 대상: ${res.scannedPath} (파일 ${res.scannedFiles}개)\n` +
            `- 종합 점수: ${res.score}/100점 (${res.grade})\n` +
            `- 위반 요약: CRITICAL ${res.summary.critical}건, WARNING ${res.summary.warning}건, RECOMMENDATION ${res.summary.recommendation}건\n` +
            (findingLines ? `\n상세 내역:\n${findingLines}` : '\n✅ 점검 규칙에 해당하는 위반 사항이 없습니다.') +
            `\n\n※ 자동 점검 규칙 ${RULE_CATALOG.length}종 기준 결과이며, 행안부 「소프트웨어 개발보안 가이드」 전 항목 점검을 대체하지 않습니다.`;
    },

    egov_scaffold_msa: async (agent, args) => {
        if (!String(args.domain_name || '').trim() || !String(args.korean_title || '').trim()) {
            return 'MSA 생성을 위해 domain_name과 korean_title이 필요합니다. 사용자의 자연어 요청에서 값을 확인하거나 추가로 질문하세요.';
        }
        const res = agent.egovEngine.scaffoldMsaService({
            domainName: args.domain_name,
            koreanTitle: args.korean_title,
            basePackage: args.base_package || 'egovframework.msa',
            subPackage: args.sub_package || '',
            port: args.service_port || 8081,
            tableName: args.table_name || '',
            columns: args.columns || '',
            outputDir: args.output_dir || ''
        });
        return `Successfully generated ${res.generatedCount} Cloud-Native eGovFrame 4.x MSA & K-PaaS files for [${res.koreanTitle} (${res.serviceId})] in package [${res.fullPackage}]:\n` +
            `- Architecture: ${res.architecture.join(' | ')}\n` +
            res.generatedFiles.map(f => `- ${f}`).join('\n');
    },

    egov_monolith_to_msa: async (agent, args) => {
        const res = agent.egovEngine.analyzeMonolithToMsa(args.target_path || '');
        const ctxLines = res.boundedContexts.map(c =>
            `• [${c.serviceId}] (포트 ${c.recommendedPort}) | 컨트롤러: ${c.controllers.join(', ') || 'N/A'} | 서비스: ${c.services.join(', ') || 'N/A'} | 전용 테이블: ${c.tables.join(', ') || 'N/A'} | 패턴: ${c.pattern}`
        ).join('\n');
        const cplLines = res.crossDomainCouplings.map(cp =>
            `⚠️ 공유 테이블 결합: [${cp.table}] ← (${cp.domains.join(' ↔ ')})\n   해결 전략: ${cp.remediation}`
        ).join('\n');
        return `[모놀리식 → 전자정부 클라우드 MSA 도메인 분리(Bounded Context) 설계 리포트]\n` +
            `- 스캔 경로: ${res.scannedPath} (Java ${res.totalJavaFiles}개, SQL XML ${res.totalXmlFiles}개)\n` +
            `- 도출된 마이크로서비스 후보 (${res.boundedContexts.length}개):\n${ctxLines}\n` +
            (cplLines ? `\n- 도메인 간 DB 결합 진단:\n${cplLines}\n` : '\n- 도메인 간 DB 직접 결합 없음 (독립 Database-per-Service 즉시 분리 가능)\n') +
            `\n- Strangler-Fig 전환 전략:\n  1) ${res.migrationStrategy.phase1}\n  2) ${res.migrationStrategy.phase2}\n  3) ${res.migrationStrategy.phase3}\n  4) ${res.migrationStrategy.phase4}\n` +
            `\n\`\`\`mermaid\n${res.mermaidDiagram}\n\`\`\``;
    },

    analyze_code_graph: async (agent, args) => {
        const res = agent.egovEngine.analyzeCodeGraph(args.target_path || '.');
        const hubLines = res.hubs.map(h => `• ${h.id} (${h.kind}, ${h.file}) — 연결도: ${h.degree}`).join('\n');
        return `[AST / Repo-Map 코드 의존성 그래프 분석 결과]\n` +
            `- 스캔 경로: ${res.scannedPath} (노드 ${res.totalNodes}개, 의존성 엣지 ${res.totalEdges}개)\n` +
            `- 핵심 허브 컴포넌트 Top ${res.hubs.length}:\n${hubLines || 'N/A'}\n` +
            `\n\`\`\`mermaid\n${res.mermaidGraph}\n\`\`\``;
    },

    egov_auto_heal_security: async (agent, args) => {
        const res = agent.egovEngine.autoHealSecurityAndStandard(args.target_path || '');
        const fixLines = res.appliedFixes.map(f => `• [${f.ruleId}] ${f.file}: ${f.fix}`).join('\n');
        return `[행안부 시큐어코딩 & 전자정부 4.2 표준 자동 패치(Auto-Heal) 리포트]\n` +
            `- 패치된 파일 수: ${res.healedFileCount}개\n` +
            `- 보안·표준 점수 변화: ${res.scoreBefore}점 → ${res.scoreAfter}점 (${res.gradeAfter})\n` +
            (fixLines ? `\n적용된 자동 패치 내역:\n${fixLines}` : '\n✅ 이미 모든 파일이 시큐어코딩 및 표준 규격을 준수하고 있습니다.');
    },

    egov_generate_deliverables: async (agent, args) => {
        const res = agent.egovEngine.generatePublicSiDeliverables(args.target_path || '', args.output_file || 'deliverables/egov-si-deliverables.md');
        return `Successfully generated Public SI Standard Deliverables (${res.outputFile}):\n` +
            `- 프로그램 목록서: ${res.programCount}본\n` +
            `- 클래스 상세설계서: ${res.classCount}개\n` +
            `- REST/URL 인터페이스 명세서: ${res.apiCount}개\n` +
            `- DB 테이블 정의서: ${res.tableCount}개\n` +
            `- 클라우드 MSA 아키텍처 정의서(Mermaid) 포함`;
    },

    egov_scaffold_msa_cluster: async (agent, args) => {
        const res = agent.egovEngine.scaffoldMsaCluster({
            clusterName: args.cluster_name || 'egov-kpaas-cluster',
            outputDir: args.output_dir || ''
        });
        return `Successfully generated ${res.generatedCount} Cloud-Native eGovFrame MSA Cluster & K-PaaS Helm files in [${res.outputDir}]:\n` +
            res.generatedFiles.map(f => `- ${f}`).join('\n');
    },

    egov_generate_msa_tests: async (agent, args) => {
        if (!String(args.domain_name || '').trim() || !String(args.korean_title || '').trim()) {
            return '테스트 생성을 위해 domain_name과 korean_title이 필요합니다. 사용자의 자연어 요청에서 값을 확인하거나 추가로 질문하세요.';
        }
        const res = agent.egovEngine.generateMsaUnitTests({
            domainName: args.domain_name,
            koreanTitle: args.korean_title,
            subPackage: args.sub_package || '',
            outputDir: args.output_dir || ''
        });
        return `Successfully generated ${res.generatedCount} JUnit 5 + MockMvc + Mockito Test & Public SI Test Report files for [${res.koreanTitle} (${res.domainName})]:\n` +
            res.generatedFiles.map(f => `- ${f}`).join('\n');
    },

    egov_list_official_repos: async (agent, args) => {
        const res = agent.egovEngine.listOfficialRepos(args.query || '', args.category || '전체');
        const list = res.results || [];
        return `Found ${list.length} official eGovFramework repositories (Total: ${res.totalOfficialRepos}, Query: "${args.query || ''}", Category: "${args.category || '전체'}"):\n` +
            list.map(r => `• [${r.name}] (${r.stars}★) [${r.categoryLabel || r.category}] - ${r.title}\n  URL: ${r.url}\n  Stack: ${Array.isArray(r.stack) ? r.stack.join(', ') : r.stack}\n  Starter: ${r.starterType}`).join('\n\n');
    },

    egov_init_official_repo: async (agent, args) => {
        const res = await agent.egovEngine.initOfficialRepoTemplate({
            repoName: args.repo_name,
            domainName: args.domain_name,
            koreanTitle: args.korean_title,
            shallowClone: !!args.shallow_clone
        });
        const fileList = res.generatedFiles || res.files || [];
        if (res.mode === 'clone-and-demo') {
            return `Successfully cloned and ran Archify (${res.title}):\n` +
                `- Repository: ${res.targetDir}\n` +
                `- Demo output: ${res.demoDir}\n` +
                `- Generated files:\n` + fileList.map(f => `  • ${f}`).join('\n');
        }
        return `Successfully initialized official eGovFramework repository [${res.repoName}] (${res.title}):\n` +
            `- Mode: ${res.mode || '1-Click Multi-Domain Scaffolding'}\n` +
            `- Starter Type: ${res.starterType}\n` +
            `- Target Path: ${res.targetDir || res.targetPath || 'egov-starters'}\n` +
            `- Generated/Cloned Files: ${res.generatedCount || fileList.length}\n` +
            fileList.slice(0, 15).map(f => `  • ${f}`).join('\n') +
            (fileList.length > 15 ? `\n  ... and ${fileList.length - 15} more files.` : '');
    },

    egov_vibe_app: async (agent, args) => {
        try {
            let domains = args.domains;
            if (typeof domains === 'string') {
                try { domains = JSON.parse(domains); } catch (_) { domains = []; }
            }
            if (!Array.isArray(domains) || domains.length === 0) {
                domains = args.domain_name ? [{ domain_name: args.domain_name, korean_title: args.korean_title, columns: args.columns }] : [];
            }
            const res = await agent.egovEngine.vibeApp({ projectDir: args.project_dir, projectName: args.project_name, domains });
            const lines = [`[전자정부 바이브 코딩] 프로젝트: ${res.projectDir}`];
            for (const s of res.steps) {
                const mark = s.ok ? '✔' : '✖';
                if (s.step === 'create_project') lines.push(`${mark} 프로젝트 생성 (${s.mode === 'clone' ? '공식 egovframe-boot-sample-java-config' : '내장 골격'}${s.basePackage ? `, 패키지 ${s.basePackage}` : ''})`);
                else if (s.step === 'use_project') lines.push(`${mark} 기존 프로젝트 사용`);
                else if (s.step === 'add_domain' && s.existing) {
                    lines.push(`${mark} 이미 있는 업무: ${s.koreanTitle ? `${s.koreanTitle} (${s.domainName})` : s.domainName} — 그대로 둠${s.entryUrl ? `, 화면 ${s.entryUrl}` : ''}. 항목을 바꾸려면 egov_modify_domain 을 쓰세요.`);
                } else if (s.step === 'add_domain') {
                    lines.push(s.ok ? `${mark} 업무 생성: ${s.koreanTitle} (${s.domainName}) — 파일 ${s.files}개${s.entryUrl ? `, 화면 ${s.entryUrl}` : ''}${s.apiUrl ? `, API ${s.apiUrl}` : ''}` : `${mark} 업무 생성 실패: ${s.domainName} — ${s.reason}`);
                    for (const t of s.todos || []) lines.push(`    - 남은 작업: ${t}`);
                } else if (s.step === 'build') {
                    lines.push(s.ok ? `${mark} 컴파일 성공 (${s.command})` : `${mark} 컴파일 실패${s.reason ? `: ${s.reason}` : ''}`);
                    for (const e of (s.errors || []).slice(0, 30)) lines.push(`    ${e.file}:${e.line} ${e.message}`);
                    if (!s.ok && !(s.errors || []).length && s.outputTail) lines.push(s.outputTail);
                } else if (s.step === 'audit') {
                    lines.push(`${mark} 표준/보안 점검: ${s.score}점 (CRITICAL ${s.summary.critical}, WARNING ${s.summary.warning}, 권고 ${s.summary.recommendation})`);
                    for (const f of (s.findings || []).slice(0, 10)) lines.push(`    [${f.severity}] ${f.ruleId} ${f.file}:${f.line}`);
                }
            }
            if (!res.ok) {
                lines.push(`중단: ${res.reason}. 오류를 수정한 뒤 egov_build 로 다시 검증하세요.`);
                return lines.join('\n');
            }
            if (args.run) {
                const runner = getLocalServerRunner(agent.workspaceRoot);
                const run = await runner.startServer({ port: args.port || 8080, targetDir: res.projectDir, openBrowser: args.open_browser !== false, entryPath: (res.entryUrls || [])[0] });
                if (run.status === 'running') {
                    lines.push(`✔ 실행 중: ${run.entryUrl || run.url} (종료: stop_local_server port=${run.port})`);
                } else {
                    lines.push(`✖ 실행 실패 (${run.status}): ${run.message}`);
                    if (run.outputTail) lines.push(run.outputTail);
                }
            } else {
                lines.push(`다음 단계: run_local_server(target_dir="${res.projectDir}") 로 실행하세요.${(res.entryUrls || []).length ? ` 화면: ${res.entryUrls.join(', ')}` : ''}`);
            }
            return lines.join('\n');
        } catch (e) {
            return `Error in egov_vibe_app: ${e.message}`;
        }
    },

    egov_create_project: async (agent, args) => {
        try {
            const res = await agent.egovEngine.createProject({
                projectName: args.project_name,
                targetDir: args.target_dir,
                domainName: args.domain_name,
                koreanTitle: args.korean_title
            });
            return `[전자정부 프로젝트 생성] ${res.projectDir}\n` +
                `- 기준: ${res.stack}\n` +
                (res.mode === 'clone'
                    ? `- 방식: 공식 ${res.sourceRepo} 내려받기\n`
                    : `- 방식: 내장 코드 골격 (공식 저장소 내려받기 실패: ${res.cloneError})\n`) +
                `- 기본 패키지: ${res.basePackage || '(감지 실패)'}\n` +
                `- 빌드 파일: ${res.buildable ? '있음 → egov_build 로 검증 가능' : '없음 → 이 상태로는 egov_build 불가. pom.xml 을 직접 구성해야 합니다.'}\n` +
                `다음 단계: egov_add_domain(project_dir="${res.projectDir}") 으로 업무를 추가하세요.`;
        } catch (e) {
            return `Error creating eGov project: ${e.message}`;
        }
    },

    egov_add_domain: async (agent, args) => {
        try {
            const res = agent.egovEngine.addDomain({
                projectDir: args.project_dir,
                domainName: args.domain_name,
                koreanTitle: args.korean_title,
                basePackage: args.base_package,
                subPackage: args.sub_package,
                tableName: args.table_name,
                columns: args.columns
            });
            return `[업무 골격 추가] ${res.koreanTitle} (${res.domainName}) → ${res.projectDir}\n` +
                `- 패키지: ${res.fullPackage}\n- 테이블: ${res.tableName}\n` +
                (res.entryUrl ? `- 화면 URL: ${res.entryUrl}\n` : '') +
                (res.apiUrl ? `- REST API: ${res.apiUrl} (GET 목록·단건, POST, PUT, DELETE)\n` : '') +
                (res.hasTest ? `- 단위 테스트: egov_build(goal="test") 로 실행\n` : '') +
                `- 생성 파일 ${res.generatedCount}개:\n` +
                res.generatedFiles.map(f => `  • ${f}`).join('\n') +
                (res.modifiedFiles && res.modifiedFiles.length ? `\n- 반영한 기존 파일:\n${res.modifiedFiles.map(f => `  • ${f}`).join('\n')}` : '') +
                (res.todos && res.todos.length ? `\n남은 작업:\n${res.todos.map(t => `  - ${t}`).join('\n')}` : '') +
                `\n골격은 출발점입니다. 요구사항에 맞게 수정한 뒤 egov_build 로 컴파일을 검증하세요.`;
        } catch (e) {
            return `Error adding eGov domain: ${e.message}`;
        }
    },

    egov_modify_domain: async (agent, args) => {
        try {
            const projectDir = args.project_dir || (agent.egovEngine.findBootProjects()[0] || '.');
            const res = agent.egovEngine.modifyDomain({
                projectDir,
                domainName: args.domain_name,
                addColumns: args.add_columns,
                removeColumns: args.remove_columns,
                changeColumns: args.change_columns,
                koreanTitle: args.korean_title,
                force: args.force === true
            });
            const c = res.changes || {};
            const notes = [
                c.added && c.added.length ? `- 추가: ${c.added.join(', ')}` : '',
                c.removed && c.removed.length ? `- 삭제: ${c.removed.join(', ')}` : '',
                c.changed && c.changed.length ? `- 변경: ${c.changed.join(', ')}` : '',
                c.notFound && c.notFound.length ? `- 찾지 못한 항목: ${c.notFound.join(', ')}` : '',
                c.skipped && c.skipped.length ? `- 건너뜀: ${c.skipped.join(', ')}` : ''
            ].filter(Boolean).join('\n');
            if (!res.changed) {
                return `[업무 변경 없음] ${res.koreanTitle} (${res.domainName})\n${notes || '- 바꿀 내용이 없습니다.'}\n현재 컬럼: ${(res.columns || []).join(', ')}`;
            }
            return `[업무 변경] ${res.koreanTitle} (${res.domainName}) → ${res.projectDir}\n${notes}\n` +
                `- 현재 컬럼: ${res.columns.map(col => `${col.javaName}(${col.comment})`).join(', ')}\n` +
                `- 다시 만든 파일 ${res.generatedCount}개, 반영한 기존 파일 ${res.modifiedFiles.length}개\n` +
                (res.overwrittenEdits && res.overwrittenEdits.length ? `- 직접 수정했던 파일을 덮어썼습니다: ${res.overwrittenEdits.join(', ')}\n` : '') +
                (res.todos && res.todos.length ? `남은 작업:\n${res.todos.map(t => `  - ${t}`).join('\n')}\n` : '') +
                `egov_build 로 컴파일을 검증하세요. 실행 중인 서버는 다시 실행해야 반영됩니다.`;
        } catch (e) {
            return `[업무 변경 실패] ${e.message}`;
        }
    },

    egov_list_domains: async (agent, args) => {
        try {
            const projects = args.project_dir ? [args.project_dir] : agent.egovEngine.findBootProjects();
            if (!projects.length) return '워크스페이스에 Spring Boot(전자정부 Boot) 프로젝트가 없습니다. egov_vibe_app 으로 먼저 만드세요.';
            return projects.map(projectDir => {
                const list = agent.egovEngine.listDomains(projectDir);
                return `[${projectDir}] 생성한 업무 ${list.length}개` + (list.length ? '\n' + list.map(dm =>
                    `• ${dm.domainName} (${dm.koreanTitle}) — 테이블 ${dm.tableName}, 화면 ${dm.entryUrl}${dm.apiUrl ? `, API ${dm.apiUrl}` : ''}\n  컬럼: ${dm.columns.join(', ')}`).join('\n') : '');
            }).join('\n\n');
        } catch (e) {
            return `Error listing domains: ${e.message}`;
        }
    },

    egov_build: async (agent, args) => {
        try {
            const res = await agent.egovEngine.buildProject({ projectDir: args.project_dir || '.', goal: args.goal, testFilter: args.test_filter });
            if (res.success) {
                return `[${res.goal === 'test' ? '테스트 통과' : '빌드 성공'}] ${res.projectDir} (${res.command})${res.testSummary ? `\n- ${res.testSummary}` : ''}`;
            }
            if (res.goal === 'test' && res.testFailures && res.testFailures.length && !res.errors.length) {
                return `[테스트 실패] ${res.projectDir} (${res.command})\n` +
                    (res.testSummary ? `- ${res.testSummary}\n` : '') +
                    (res.testRootCauses && res.testRootCauses.length ? `- 근본 원인:\n${res.testRootCauses.slice(0, 5).map(c => `  (${c.count}건) ${c.message}`).join('\n')}\n` : '') +
                    `- 실패한 테스트 ${res.testFailures.length}건${res.testFailures.length > 30 ? ' (앞 30건만 표시)' : ''}:\n` +
                    res.testFailures.slice(0, 30).map(f => `  ${f.test}${f.line ? ':' + f.line : ''} ${f.message}`).join('\n');
            }
            const errLines = res.errors.slice(0, 30).map(e => `  ${e.file}:${e.line}${e.column ? ':' + e.column : ''} ${e.message}`).join('\n');
            return `[빌드 실패] ${res.projectDir}${res.command ? ` (${res.command}, exit ${res.exitCode})` : ''}\n` +
                (res.reason ? `- 원인: ${res.reason}\n` : '') +
                (errLines ? `- 컴파일 오류 ${res.errors.length}건:\n${errLines}\n` : '') +
                (!errLines && res.outputTail ? `- 출력(마지막 부분):\n${res.outputTail}` : '');
        } catch (e) {
            return `Error building project: ${e.message}`;
        }
    }
};

module.exports = { egovTools };
