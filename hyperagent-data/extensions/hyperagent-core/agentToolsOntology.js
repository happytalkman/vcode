/**
 * 온톨로지 지식그래프 도구 (분석 · 파급도 · 내보내기 · 전자정부 연계).
 * agentCore.js 의 executeTool 에서 떼어 낸 것이다: 도구 이름 → (agent, args) => 결과 문자열.
 * agent 는 AgentCore (workspaceRoot · egovEngine 등을 쓴다). 여기 있는 도구는 agentCore 의 다른 상태를 건드리지 않는다.
 */
const fs = require('fs');
const path = require('path');
const terminalSandbox = require('./terminalSandbox');
const { getOntologyEngine } = require('./ontologyGraph');

const ontologyTools = {
    analyze_ontology_graph: async (agent, args) => {
        const engine = getOntologyEngine(agent.workspaceRoot);
        const res = engine.buildOntology(args.target_path || '');
        const sampleTriples = (res.triples || []).slice(0, 10).map(t =>
            `• [${t.layer.toUpperCase()}] ${t.subject} ➔ [${t.predicate}] ➔ ${t.object} (액션: ${t.action.name})`
        ).join('\n');
        const hubs = (res.stats.hubs || []).map(h =>
            `• ${h.label} (${h.layer}/${h.kind}) — 연결도(Degree): ${h.degree}`
        ).join('\n');

        return `[Palantir Foundry 온톨로지 3계층 & SPO 지식그래프 분석 결과]\n` +
            `- 스캔 대상: ${res.scannedPath}\n` +
            `- 온톨로지 노드: 총 ${res.stats.totalNodes}개 (🟣 시멘틱: ${res.stats.byLayer.semantic}개, 🟢 키네틱: ${res.stats.byLayer.kinetic}개, 🟠 다이나믹: ${res.stats.byLayer.dynamic}개)\n` +
            `- SPO(Subject-Predicate-Object) 링크: 총 ${res.stats.totalTriples}개\n` +
            `- 핵심 온톨로지 허브 Top 5:\n${hubs}\n\n` +
            `[주요 SPO 트리플 샘플 (Top 10)]:\n${sampleTriples}\n\n` +
            `💡 D3.js 대화형 시각화 뷰어: 브라우저에서 http://localhost:8080/ontology 에 접속하시면 3계층 스윔레인 뷰, D3 물리 포스 시뮬레이션, 실시간 코드 및 Palantir 액션 시뮬레이션을 조작하실 수 있습니다.`;
    },

    analyze_ontology_blast_radius: async (agent, args) => {
        const engine = getOntologyEngine(agent.workspaceRoot);
        const res = engine.calculateBlastRadius(args.target_node, args.max_hops || 3, args.target_path || '');
        if (res.status === 'NOT_FOUND') return res.message;

        const pathLines = (res.impactPaths || []).slice(0, 8).map(p => `  • [Hop ${p.hop}] ${p.pathString}`).join('\n');

        return `[Palantir Foundry 온톨로지 변경 파급도(Blast Radius) 분석 리포트]\n` +
            `- 분석 대상 노드: ${res.targetNode.label} (${res.targetNode.layer}/${res.targetNode.kind})\n` +
            `- 파급 심각도(Severity): ${res.severity}\n` +
            `- 총 영향받는 온톨로지 노드 수: ${res.totalImpactedCount}개\n` +
            `  • 🟠 Dynamic (REST 엔드포인트/카프카): ${res.impactedByLayer.dynamicCount}개\n` +
            `  • 🟢 Kinetic (연산·비즈니스 메서드): ${res.impactedByLayer.kineticCount}개\n` +
            `  • 🟣 Semantic (데이터 모델·테이블): ${res.impactedByLayer.semanticCount}개\n\n` +
            `[주요 인과 파급 경로 Top 8]:\n${pathLines}\n\n` +
            `⚠️ ${res.warningMessage}`;
    },

    export_ontology_graph: async (agent, args) => {
        const engine = getOntologyEngine(agent.workspaceRoot);
        const format = args.format || 'json-ld';
        const res = engine.exportOntology(format, args.target_path || '');

        if (args.output_file) {
            // 내보낼 파일은 작업 폴더 안에만 쓴다 (다른 파일 도구와 같은 규칙)
            const check = terminalSandbox.validateWorkspacePath(agent.workspaceRoot, args.output_file);
            if (!check.valid) return check.error;
            const outAbs = check.resolvedPath;
            fs.mkdirSync(path.dirname(outAbs), { recursive: true });
            fs.writeFileSync(outAbs, res.content, 'utf8');
            return `Successfully exported Palantir Ontology Knowledge Graph to [${args.output_file}] (Format: ${res.format}, Size: ${res.content.length} bytes).`;
        }

        return `[Palantir Ontology Graph Export (${res.format})]\n` +
            `- Format: ${res.format}\n` +
            `- MIME Type: ${res.mimeType}\n` +
            `- Size: ${res.content.length} bytes\n\n` +
            `\`\`\`${format === 'cypher' ? 'sql' : 'json'}\n${res.content.slice(0, 500)}...\n\`\`\``;
    },

    bridge_egov_ontology: async (agent, args) => {
        const engine = getOntologyEngine(agent.workspaceRoot);
        const res = engine.bridgeEgovFrameToOntology(args.project_path || '', {
            includeBlastRadius: args.include_blast_radius !== false
        });
        return `[전자정부 표준프레임워크 4.x ↔ Palantir Foundry 온톨로지 연계 분석 결과]\n` +
            `- 프로젝트: ${res.egovProject}\n` +
            `- 아키텍처 통합 점수: ${res.integrityScore}/100점 (등급: ${res.grade})\n` +
            `- 온톨로지 노드: 총 ${res.graph.nodes.length}개 | SPO 트리플: ${res.graph.triples.length}개\n` +
            `- 5계층 아키텍처 매핑 현황:\n` +
            `  • 1. 웹/프레젠테이션 (Dynamic): 컨트롤러 ${res.architectureTier.controllers.length}개, 엔드포인트 ${res.architectureTier.endpoints.length}개\n` +
            `  • 2. 비즈니스 로직 (Kinetic): 서비스 ${res.architectureTier.services.length}개, ServiceImpl ${res.architectureTier.serviceImpls.length}개\n` +
            `  • 3. 데이터 영속 계층 (Kinetic/Semantic): Mapper ${res.architectureTier.mappers.length}개, MyBatis SQL ${res.architectureTier.myBatisQueries.length}개\n` +
            `  • 4. 도메인/스키마 (Semantic): VO/DTO ${res.architectureTier.vos.length}개, DB 테이블 ${res.architectureTier.tables.length}개\n` +
            `  • 5. 클라우드 MSA (Dynamic): CircuitBreaker ${res.architectureTier.circuitBreakers.length}개, Kafka Topic ${res.architectureTier.kafkaTopics.length}개\n` +
            (res.blastRadiusSummary ? `\n- 주요 변경 영향도(Blast Radius): ${res.blastRadiusSummary}\n` : '') +
            `\n💡 브라우저 http://localhost:8080/ontology 에서 🏛️ 전자정부 모드 및 3계층 온톨로지 지식그래프를 실시간으로 확인하실 수 있습니다.`;
    }
};

module.exports = { ontologyTools };
