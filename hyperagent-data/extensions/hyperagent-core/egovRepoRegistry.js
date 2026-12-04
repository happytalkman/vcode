const fs = require('fs');
const path = require('path');
const cp = require('child_process');

/**
 * 🌐 전자정부 표준프레임워크(eGovFramework) 공식 GitHub 24개 전체 레포지토리 통합 레지스트리
 * 출처: https://github.com/orgs/eGovFramework/repositories
 */
const EGOV_OFFICIAL_REPOS = [
	// 1. 실행환경 (Runtime Environment - 2종)
	{
		name: 'egovframe-runtime',
		category: 'runtime',
		categoryLabel: '⚙️ 실행환경 (Runtime)',
		title: '전자정부 표준프레임워크 실행환경 코어 (6대 레이어)',
		url: 'https://github.com/eGovFramework/egovframe-runtime',
		cloneUrl: 'https://github.com/eGovFramework/egovframe-runtime.git',
		stars: 49,
		stack: 'Java 17 · Spring 6 · eGovFrame 4.x (fdl / bsl / psl / ptl / itl / bat)',
		desc: '소프트웨어 애플리케이션 구동을 위한 6대 공통 실행환경 모듈 (공통기반 fdl, 업무처리 bsl, 데이터처리 psl, 화면처리 ptl, 연계통합 itl, 배치처리 bat).',
		starterType: 'runtime-module'
	},
	{
		name: 'egovframe-ex-cloud-data-stream',
		category: 'runtime',
		categoryLabel: '⚙️ 실행환경 (Runtime)',
		title: '실행환경 Spring Cloud Data Stream 실시간 스트리밍·배치 예제',
		url: 'https://github.com/eGovFramework/egovframe-ex-cloud-data-stream',
		cloneUrl: 'https://github.com/eGovFramework/egovframe-ex-cloud-data-stream.git',
		stars: 1,
		stack: 'Spring Cloud Stream · Spring Cloud Data Flow · Kafka/RabbitMQ · eGov Batch',
		desc: '대용량 공공 데이터를 실시간 스트리밍 파이프라인(Source → Processor → Sink)으로 처리하는 클라우드 데이터 스트림 실행환경 예제.',
		starterType: 'cloud-stream'
	},

	// 2. 공통컴포넌트 (Common Components - 2종)
	{
		name: 'egovframe-common-components',
		category: 'common',
		categoryLabel: '📦 공통컴포넌트 (253종)',
		title: '전자정부 253개 재사용 표준 공통컴포넌트 (모놀리식/표준 웹)',
		url: 'https://github.com/eGovFramework/egovframe-common-components',
		cloneUrl: 'https://github.com/eGovFramework/egovframe-common-components.git',
		stars: 78,
		stack: 'eGovFrame 4.x · Spring MVC · MyBatis · JSP · 253 Common Functions',
		desc: '사용자디렉토리/인증(uat), 보안/권한(sec), 협업/게시판(cop), 시스템/공통코드(sym), 사용자지원(uss), 통계(sts), 요소기술(utl) 등 253개 공통기능 전체 소스.',
		starterType: 'common-crud'
	},
	{
		name: 'egovframe-msa-common-components',
		category: 'common',
		categoryLabel: '📦 공통컴포넌트 (253종)',
		title: '전자정부 MSA 전용 경량 공통컴포넌트',
		url: 'https://github.com/eGovFramework/egovframe-msa-common-components',
		cloneUrl: 'https://github.com/eGovFramework/egovframe-msa-common-components.git',
		stars: 13,
		stack: 'Spring Boot 3 · Spring Cloud · JPA/MyBatis · REST API',
		desc: '마이크로서비스 아키텍처(MSA) 환경에서 독립 배포 및 서비스 간 연계가 가능하도록 재설계된 MSA 전용 공통컴포넌트.',
		starterType: 'cloud-msa'
	},

	// 3. 클라우드 네이티브 & MSA 운영환경 (Cloud MSA & Istio/OTel - 2종)
	{
		name: 'egovframe-msa-edu',
		category: 'msa',
		categoryLabel: '☁️ 클라우드 MSA & 메시',
		title: '[EgovFrame MSA Template] 클라우드 네이티브 행정·공공기관 MSA 표준 템플릿',
		url: 'https://github.com/eGovFramework/egovframe-msa-edu',
		cloneUrl: 'https://github.com/eGovFramework/egovframe-msa-edu.git',
		stars: 166,
		stack: 'Spring Boot · Spring Cloud Config · Eureka · Gateway · OpenFeign · Resilience4j · RabbitMQ/Kafka',
		desc: '클라우드 네이티브 기반 행정·공공기관 서비스 확산 지원 사업 공식 MSA 템플릿 (apigateway, discovery, config, board, portal, user, reserve 서비스).',
		starterType: 'cloud-msa'
	},
	{
		name: 'egovframe-operating-environment-msa',
		category: 'msa',
		categoryLabel: '☁️ 클라우드 MSA & 메시',
		title: 'Istio 서비스 메시 & OpenTelemetry 분산 추적 클라우드 운영환경',
		url: 'https://github.com/eGovFramework/egovframe-operating-environment-msa',
		cloneUrl: 'https://github.com/eGovFramework/egovframe-operating-environment-msa.git',
		stars: 3,
		stack: 'Kubernetes (K-PaaS) · Istio Service Mesh · OpenTelemetry · Jaeger · Prometheus · Grafana',
		desc: 'K-PaaS/쿠버네티스 상에서 Istio 기반 트래픽 제어(Canary/mTLS)와 OpenTelemetry 기반 마이크로서비스 전 구간 분산 추적(Observability)을 구성하는 표준 가이드.',
		starterType: 'istio-otel'
	},

	// 4. 표준 프로젝트 템플릿 (Standard Project Templates - 8종)
	{
		name: 'egovframe-template-simple-react',
		category: 'template',
		categoryLabel: '🎨 표준 템플릿 (React/Boot/포털)',
		title: '전자정부 표준 React 프론트엔드 심플 홈페이지 템플릿',
		url: 'https://github.com/eGovFramework/egovframe-template-simple-react',
		cloneUrl: 'https://github.com/eGovFramework/egovframe-template-simple-react.git',
		stars: 262,
		stack: 'React 18 · Vite/CRA · React Router · Axios · JWT Auth',
		desc: '전자정부 GitHub 스타 1위(262★) 템플릿! egovframe-template-simple-backend와 REST API(JWT)로 연동되는 표준 React SPA 프론트엔드 템플릿.',
		starterType: 'react-fullstack'
	},
	{
		name: 'egovframe-template-simple-backend',
		category: 'template',
		categoryLabel: '🎨 표준 템플릿 (React/Boot/포털)',
		title: '전자정부 표준 Spring Boot REST API 백엔드 심플 템플릿',
		url: 'https://github.com/eGovFramework/egovframe-template-simple-backend',
		cloneUrl: 'https://github.com/eGovFramework/egovframe-template-simple-backend.git',
		stars: 97,
		stack: 'Spring Boot 3 · Spring Security JWT · Swagger OpenAPI 3 · MyBatis',
		desc: 'React/Vue 프론트엔드 및 모바일 앱과 연동하기 위한 전자정부 표준 RESTful API 백엔드 템플릿 (JWT 인증 및 Swagger UI 기본 내장).',
		starterType: 'react-fullstack'
	},
	{
		name: 'egovframe-boot-sample-java-config',
		category: 'template',
		categoryLabel: '🎨 표준 템플릿 (React/Boot/포털)',
		title: 'Spring Boot 기반 심플 게시판 표준 샘플 (100% Java Config)',
		url: 'https://github.com/eGovFramework/egovframe-boot-sample-java-config',
		cloneUrl: 'https://github.com/eGovFramework/egovframe-boot-sample-java-config.git',
		stars: 10,
		stack: 'Spring Boot 3 · Java Configuration (@Configuration) · Thymeleaf/JSP · MyBatis',
		desc: '기존 XML 설정을 완전히 제거하고 순수 Java Config(@Configuration)와 Spring Boot 기반으로 구현한 전자정부 표준 게시판 샘플.',
		starterType: 'common-crud'
	},
	{
		name: 'egovframe-web-sample',
		category: 'template',
		categoryLabel: '🎨 표준 템플릿 (React/Boot/포털)',
		title: '전통적 웹 기반 심플 게시판 샘플 (Spring XML 설정)',
		url: 'https://github.com/eGovFramework/egovframe-web-sample',
		cloneUrl: 'https://github.com/eGovFramework/egovframe-web-sample.git',
		stars: 9,
		stack: 'Spring MVC · context-*.xml · eGovFrame 4.x · JSP',
		desc: '공공기관 레거시 및 표준 웹 프로젝트에서 가장 널리 쓰이는 XML 설정(context-datasource.xml, context-mapper.xml 등) 기반 표준 게시판 샘플.',
		starterType: 'common-crud'
	},
	{
		name: 'egovframe-simple-homepage-template',
		category: 'template',
		categoryLabel: '🎨 표준 템플릿 (React/Boot/포털)',
		title: '표준 심플 홈페이지 템플릿 (Simple Homepage Template)',
		url: 'https://github.com/eGovFramework/egovframe-simple-homepage-template',
		cloneUrl: 'https://github.com/eGovFramework/egovframe-simple-homepage-template.git',
		stars: 14,
		stack: 'eGovFrame 4.x · Spring MVC · JSP · 공지사항/자유게시판/FAQ/약관',
		desc: '대민 홍보 및 기관 대표 홈페이지 구축을 위한 표준 심플 홈페이지 템플릿.',
		starterType: 'portal-enterprise'
	},
	{
		name: 'egovframe-portal-site-template',
		category: 'template',
		categoryLabel: '🎨 표준 템플릿 (React/Boot/포털)',
		title: '공공 포털 사이트 템플릿 (Portal Site Template - PST)',
		url: 'https://github.com/eGovFramework/egovframe-portal-site-template',
		cloneUrl: 'https://github.com/eGovFramework/egovframe-portal-site-template.git',
		stars: 14,
		stack: 'eGovFrame 4.x · 배너관리 · 설문조사 · 통합검색 · 포털 메뉴/권한관리',
		desc: '대국민 행정 포털 사이트 구축 시 필요한 배너, 팝업, 설문, 커뮤니티, 마이페이지가 통합된 표준 포털 템플릿.',
		starterType: 'portal-enterprise'
	},
	{
		name: 'egovframe-enterprise-business-template',
		category: 'template',
		categoryLabel: '🎨 표준 템플릿 (React/Boot/포털)',
		title: '내부업무 엔터프라이즈 비즈니스 템플릿 (Enterprise Business Template - EBT)',
		url: 'https://github.com/eGovFramework/egovframe-enterprise-business-template',
		cloneUrl: 'https://github.com/eGovFramework/egovframe-enterprise-business-template.git',
		stars: 15,
		stack: 'eGovFrame 4.x · 결재/일정/사용자관리/롤권한/로그관리 · 업무시스템 표준',
		desc: '행정기관 내부 업무시스템(인트라넷/ERP/전자결재/일정관리/권한관리) 구축을 위한 표준 엔터프라이즈 템플릿.',
		starterType: 'portal-enterprise'
	},
	{
		name: 'egovframe-templates-download',
		category: 'template',
		categoryLabel: '🎨 표준 템플릿 (React/Boot/포털)',
		title: 'VS Code Initializr용 버전별 전자정부 템플릿 아카이브',
		url: 'https://github.com/eGovFramework/egovframe-templates-download',
		cloneUrl: 'https://github.com/eGovFramework/egovframe-templates-download.git',
		stars: 1,
		stack: 'eGovFrame 3.x / 4.x Versioned ZIP Templates · VS Code Initializr 연동',
		desc: '레거시 전자정부 3.x부터 최신 4.x까지 버전별 프로젝트 초기 생성 압축 아카이브를 제공하는 공식 저장소.',
		starterType: 'common-crud'
	},

	// 5. AI & MCP 지능형 전자정부 (AI RAG & MCP - 2종)
	{
		name: 'egovframe-ai-rag',
		category: 'ai-mcp',
		categoryLabel: '🤖 AI · RAG & MCP',
		title: 'Spring AI 및 LangChain4j 기반 전자정부 AI RAG(검색증강생성) 표준 샘플',
		url: 'https://github.com/eGovFramework/egovframe-ai-rag',
		cloneUrl: 'https://github.com/eGovFramework/egovframe-ai-rag.git',
		stars: 19,
		stack: 'Spring Boot 3 · Spring AI · LangChain4j · VectorDB (PGVector/Chroma) · Ollama/OpenAI',
		desc: '공공기관 법령·민원 매뉴얼·행정문서를 임베딩하여 벡터 DB에 저장하고, LLM과 연동해 할루시네이션 없는 AI 질의응답을 구현하는 공식 RAG 샘플.',
		starterType: 'ai-rag'
	},
	{
		name: 'egovframe-mcp-search-upload-data',
		category: 'ai-mcp',
		categoryLabel: '🤖 AI · RAG & MCP',
		title: '전자정부 MCP(Model Context Protocol) 개발자 지식베이스(Q&A·FAQ·호환성) 아카이브',
		url: 'https://github.com/eGovFramework/egovframe-mcp-search-upload-data',
		cloneUrl: 'https://github.com/eGovFramework/egovframe-mcp-search-upload-data.git',
		stars: 1,
		stack: 'Model Context Protocol (MCP) · eGovFrame Q&A / FAQ / 호환성 데이터셋',
		desc: 'AI 코딩 에이전트가 MCP를 통해 전자정부 공식 Q&A, FAQ, 버전별 호환성 가이드를 검색할 수 있도록 제공하는 지식 데이터 아카이브.',
		starterType: 'ai-rag'
	},

	// 6. 모바일 디바이스 API (Flutter & Hybrid Mobile - 2종)
	{
		name: 'egovframe-mobile-device-api',
		category: 'mobile',
		categoryLabel: '📱 모바일 (Flutter/앱)',
		title: 'Flutter 기반 차세대 모바일 전자정부 디바이스 API 표준 예제',
		url: 'https://github.com/eGovFramework/egovframe-mobile-device-api',
		cloneUrl: 'https://github.com/eGovFramework/egovframe-mobile-device-api.git',
		stars: 2,
		stack: 'Flutter 3 · Dart · Android/iOS 크로스플랫폼 · 카메라/GPS/생체인증/파일/네트워크 API',
		desc: '차세대 모바일 대민/현장행정 앱 개발을 위해 Flutter 기반으로 구현된 전자정부 모바일 디바이스 API 표준 예제.',
		starterType: 'mobile-flutter'
	},
	{
		name: 'egovframe-mobile-device-api-legacy',
		category: 'mobile',
		categoryLabel: '📱 모바일 (Flutter/앱)',
		title: 'Android & iOS 하이브리드 모바일 전자정부 디바이스 API (레거시 지원)',
		url: 'https://github.com/eGovFramework/egovframe-mobile-device-api-legacy',
		cloneUrl: 'https://github.com/eGovFramework/egovframe-mobile-device-api-legacy.git',
		stars: 5,
		stack: 'Android · iOS · Cordova/Hybrid WebView · 모바일 전자정부 표준',
		desc: '기존 공공기관 모바일 하이브리드 앱(Android/iOS) 유지보수 및 호환성을 위한 모바일 디바이스 API 예제.',
		starterType: 'mobile-flutter'
	},

	// 7. 개발환경 & VS Code 확장 (DevTools & Initializr - 3종)
	{
		name: 'egovframe-vscode-initializr',
		category: 'devtools',
		categoryLabel: '🛠️ 개발도구 & Initializr',
		title: 'Visual Studio Code용 전자정부 표준프레임워크 Initializr 확장',
		url: 'https://github.com/eGovFramework/egovframe-vscode-initializr',
		cloneUrl: 'https://github.com/eGovFramework/egovframe-vscode-initializr.git',
		stars: 10,
		stack: 'VS Code Extension · TypeScript · eGovFrame Project Generator',
		desc: 'VS Code 계열 에디터에서 전자정부 표준프레임워크 템플릿 프로젝트와 공통컴포넌트를 생성하는 공식 확장 프로그램.',
		starterType: 'common-crud'
	},
	{
		name: 'egovframe-development',
		category: 'devtools',
		categoryLabel: '🛠️ 개발도구 & Initializr',
		title: '전자정부 표준프레임워크 개발환경 도구 모음 (Eclipse 플러그인 & 메이븐 도구)',
		url: 'https://github.com/eGovFramework/egovframe-development',
		cloneUrl: 'https://github.com/eGovFramework/egovframe-development.git',
		stars: 31,
		stack: 'Eclipse IDE Plugin · Maven Archetype · DBIO / CodeGen / Batch IDE',
		desc: '전자정부 실행환경 기반 애플리케이션 개발을 지원하는 공식 개발도구(CodeGen, DBIO, UML, Batch, Maven 플러그인) 소스.',
		starterType: 'runtime-module'
	},
	{
		name: 'homebrew-egovframe',
		category: 'devtools',
		categoryLabel: '🛠️ 개발도구 & Initializr',
		title: 'macOS / Linux용 전자정부 표준프레임워크 Homebrew Tap',
		url: 'https://github.com/eGovFramework/homebrew-egovframe',
		cloneUrl: 'https://github.com/eGovFramework/homebrew-egovframe.git',
		stars: 4,
		stack: 'Homebrew Formula · macOS / Linux CLI Setup',
		desc: 'macOS 및 Linux 개발 환경에서 brew 명령으로 전자정부 개발도구를 간편하게 설치할 수 있는 공식 Homebrew 저장소.',
		starterType: 'runtime-module'
	},

	// 8. 공식 가이드 문서 & 오픈소스 생태계 (Docs, Hands-On & Awesome Community - 3종)
	{
		name: 'egovframe-docs',
		category: 'docs',
		categoryLabel: '📚 공식 문서 & 커뮤니티',
		title: '전자정부 표준프레임워크 포털 공식 개발자 가이드 문서 전체',
		url: 'https://github.com/eGovFramework/egovframe-docs',
		cloneUrl: 'https://github.com/eGovFramework/egovframe-docs.git',
		stars: 31,
		stack: 'Markdown · 실행환경/개발환경/공통컴포넌트/MSA/업그레이드 공식 가이드',
		desc: '표준프레임워크 포털(egovframe.go.kr)에서 제공하는 실행환경, 개발환경, 공통컴포넌트, 클라우드 MSA, 버전 업그레이드 공식 매뉴얼 저장소.',
		starterType: 'docs-guide'
	},
	{
		name: 'egovframe-hands-on-guide',
		category: 'docs',
		categoryLabel: '📚 공식 문서 & 커뮤니티',
		title: '전자정부 표준프레임워크 단계별 실습(Hands-On) 가이드',
		url: 'https://github.com/eGovFramework/egovframe-hands-on-guide',
		cloneUrl: 'https://github.com/eGovFramework/egovframe-hands-on-guide.git',
		stars: 1,
		stack: 'Step-by-Step Tutorials · 입문자 실습 · 클라우드/부트/MSA 따라하기',
		desc: '초보자와 신규 참여자가 처음부터 끝까지 따라 하며 전자정부 프레임워크를 익힐 수 있는 단계별 핸즈온 튜토리얼.',
		starterType: 'docs-guide'
	},
	{
		name: 'awesome-egovframe',
		category: 'docs',
		categoryLabel: '📚 공식 문서 & 커뮤니티',
		title: 'Awesome eGovFrame — 오픈소스 개발자 기여 및 우수 프로젝트 큐레이션 허브',
		url: 'https://github.com/eGovFramework/awesome-egovframe',
		cloneUrl: 'https://github.com/eGovFramework/awesome-egovframe.git',
		stars: 2,
		stack: 'Open-Source Contribution · Community Showcase · PR Guide',
		desc: '전자정부 표준프레임워크를 기반으로 개발자가 직접 신규 개발하거나 고도화한 유용한 오픈소스 프로젝트를 공유하고 참여하는 공식 허브.',
		starterType: 'docs-guide'
	}
];

/**
 * 24개 공식 전자정부 레포지토리 검색 및 필터링
 */
function searchOfficialRepos(query = '', category = '') {
	const q = (query || '').trim().toLowerCase();
	const cat = (category || '').trim().toLowerCase();
	const isAllCategory = !cat || cat === '전체' || cat === 'all' || cat === '*';

	const matched = EGOV_OFFICIAL_REPOS.filter(r => {
		if (!isAllCategory) {
			const matchCategory = r.category.toLowerCase() === cat ||
				(r.categoryLabel && r.categoryLabel.toLowerCase().includes(cat));
			if (!matchCategory) return false;
		}
		if (!q) return true;
		return (
			r.name.toLowerCase().includes(q) ||
			r.title.toLowerCase().includes(q) ||
			r.stack.toLowerCase().includes(q) ||
			r.desc.toLowerCase().includes(q)
		);
	});

	const categoryCounts = {};
	for (const r of EGOV_OFFICIAL_REPOS) {
		categoryCounts[r.category] = (categoryCounts[r.category] || 0) + 1;
	}

	return {
		totalOfficialRepos: EGOV_OFFICIAL_REPOS.length,
		matchedCount: matched.length,
		categoryCounts,
		results: matched
	};
}

/**
 * 24개 공식 레포지토리 중 선택한 레포지토리의 아키텍처에 맞는 풀스택 스타터/클론을 즉시 생성
 * - mode === 'clone': 실제 GitHub에서 git clone --depth 1 수행
 * - mode === 'starter' (기본값): 오프라인/즉시 실행 가능한 해당 레포지토리 표준 풀스택 스타터 코드 생성
 */
function initFromOfficialRepo(workspaceRoot, shadowGit, options = {}) {
	const repoName = (options.repoName || 'egovframe-template-simple-react').trim();
	const domainPascal = ((options.domainName || 'CitizenService').trim()).replace(/^[a-z]/, c => c.toUpperCase());
	const domainCamel = domainPascal.charAt(0).toLowerCase() + domainPascal.slice(1);
	const koreanTitle = (options.koreanTitle || '대민행정통합서비스').trim();
	const isArchify = ['archify', 'tt-a1i/archify'].includes(repoName.toLowerCase());
	const mode = (options.mode || (options.shallowClone ? 'clone' : 'starter')).trim(); // 'starter' | 'clone'
	const archifyRepo = {
		name: 'archify',
		title: 'Archify interactive architecture diagrams',
		url: 'https://github.com/tt-a1i/archify',
		cloneUrl: 'https://github.com/tt-a1i/archify.git',
		starterType: 'archify-cli'
	};
	const repoInfo = isArchify ? archifyRepo : EGOV_OFFICIAL_REPOS.find(r => r.name.toLowerCase() === repoName.toLowerCase());
	if (!repoInfo) throw new Error(`Unknown eGovFramework repository: ${repoName}`);
	const defaultTarget = isArchify ? 'vendor/archify' : `egov-starters/${repoInfo.name}-${domainCamel}`;
	const targetRelDir = (options.targetDir || defaultTarget).replace(/\\/g, '/');
	const targetAbsDir = path.resolve(workspaceRoot, targetRelDir);

	if (mode === 'clone') {
		fs.mkdirSync(path.dirname(targetAbsDir), { recursive: true });
		if (!fs.existsSync(targetAbsDir)) {
			const cloneArgs = ['clone', '--depth', '1'];
			if (isArchify) cloneArgs.push('--filter=blob:none', '--sparse');
			cloneArgs.push(repoInfo.cloneUrl, targetAbsDir);
			cp.execFileSync('git', cloneArgs, {
				cwd: workspaceRoot,
				timeout: 180000
			});
			if (isArchify) {
				cp.execFileSync('git', ['sparse-checkout', 'set', 'archify'], {
					cwd: targetAbsDir,
					timeout: 45000
				});
			}
		}
		if (isArchify) {
			const demoRelDir = `${targetRelDir}/archify-demo`;
			cp.execFileSync('node', [path.join('archify', 'bin', 'archify.mjs'), 'demo', path.join(targetAbsDir, 'archify-demo')], {
				cwd: targetAbsDir,
				timeout: 120000
			});
			return {
				repoName: repoInfo.name,
				title: repoInfo.title,
				mode: 'clone-and-demo',
				starterType: repoInfo.starterType,
				targetDir: targetRelDir,
				demoDir: demoRelDir,
				generatedCount: 2,
				generatedFiles: [targetRelDir, demoRelDir]
			};
		}
		return {
			repoName: repoInfo.name,
			title: repoInfo.title,
			mode: 'clone',
			targetDir: targetRelDir,
			generatedCount: 1,
			generatedFiles: [targetRelDir]
		};
	}

	// Starter generation covering all 24 official repository archetypes!
	const filesToWrite = [];
	const sType = repoInfo.starterType;

	if (sType === 'react-fullstack') {
		// egovframe-template-simple-react + egovframe-template-simple-backend
		filesToWrite.push({
			rel: `${targetRelDir}/frontend-react/src/pages/Egov${domainPascal}Page.jsx`,
			content: `import React, { useState, useEffect } from 'react';
import { fetch${domainPascal}List, create${domainPascal}Item } from '../api/egov${domainPascal}Api';

/**
 * [${repoInfo.name}] 전자정부 표준 React 18 프론트엔드 페이지 (${koreanTitle})
 * 백엔드(egovframe-template-simple-backend)와 JWT + REST API로 통신합니다.
 */
export default function Egov${domainPascal}Page() {
  const [items, setItems] = useState([]);
  const [pageIndex, setPageIndex] = useState(1);
  const [titleInput, setTitleInput] = useState('');

  useEffect(() => {
    fetch${domainPascal}List(pageIndex).then(res => setItems(res.resultList || []));
  }, [pageIndex]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!titleInput.trim()) return;
    await create${domainPascal}Item({ title: titleInput });
    setTitleInput('');
    const updated = await fetch${domainPascal}List(pageIndex);
    setItems(updated.resultList || []);
  };

  return (
    <div className="egov-container">
      <h2>🏛️ ${koreanTitle} (eGovFrame React + Spring Boot REST 템플릿)</h2>
      <form onSubmit={handleCreate}>
        <input value={titleInput} onChange={e => setTitleInput(e.target.value)} placeholder="${koreanTitle} 제목 입력" />
        <button type="submit">등록</button>
      </form>
      <ul>
        {items.map((item, idx) => (
          <li key={item.id || idx}>{item.title} — {item.regDate}</li>
        ))}
      </ul>
    </div>
  );
}
`
		});
		filesToWrite.push({
			rel: `${targetRelDir}/frontend-react/src/api/egov${domainPascal}Api.js`,
			content: `const BACKEND_URL = process.env.VITE_EGOV_API_URL || 'http://localhost:8080';

export async function fetch${domainPascal}List(pageIndex = 1) {
  const token = localStorage.getItem('egov_jwt_token') || '';
  const res = await fetch(\`\${BACKEND_URL}/api/v1/${domainCamel}?pageIndex=\${pageIndex}\`, {
    headers: { 'Authorization': \`Bearer \${token}\`, 'Accept': 'application/json' }
  });
  return res.json();
}

export async function create${domainPascal}Item(payload) {
  const token = localStorage.getItem('egov_jwt_token') || '';
  const res = await fetch(\`\${BACKEND_URL}/api/v1/${domainCamel}\`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': \`Bearer \${token}\`
    },
    body: JSON.stringify(payload)
  });
  return res.json();
}
`
		});
		filesToWrite.push({
			rel: `${targetRelDir}/backend-boot/src/main/java/egovframework/let/${domainCamel}/web/Egov${domainPascal}SimpleApiController.java`,
			content: `package egovframework.let.${domainCamel}.web;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import org.egovframe.rte.ptl.mvc.tags.ui.pagination.PaginationInfo;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * [egovframe-template-simple-backend] ${koreanTitle} JWT REST API 컨트롤러
 */
@Tag(name = "${koreanTitle} Simple Backend API", description = "egovframe-template-simple-react 연동 표준 REST API")
@RestController
@RequestMapping("/api/v1/${domainCamel}")
public class Egov${domainPascal}SimpleApiController {

    private static final Logger LOGGER = LoggerFactory.getLogger(Egov${domainPascal}SimpleApiController.class);

    @Operation(summary = "${koreanTitle} 목록 조회 (React SPA 연동)")
    @GetMapping
    public ResponseEntity<Map<String, Object>> selectList(@RequestParam(defaultValue = "1") int pageIndex) {
        LOGGER.info("Select ${domainPascal} list page={}", pageIndex);
        PaginationInfo paginationInfo = new PaginationInfo();
        paginationInfo.setCurrentPageNo(pageIndex);
        paginationInfo.setRecordCountPerPage(10);
        paginationInfo.setPageSize(10);
        paginationInfo.setTotalRecordCount(1);

        Map<String, Object> response = new HashMap<>();
        response.put("resultCode", 200);
        response.put("resultList", Collections.singletonList(Collections.singletonMap("title", "${koreanTitle} 샘플 데이터")));
        response.put("paginationInfo", paginationInfo);
        return ResponseEntity.ok(response);
    }

    @Operation(summary = "${koreanTitle} 신규 등록 (JWT 인증)")
    @PostMapping
    public ResponseEntity<Map<String, Object>> insertItem(@RequestBody Map<String, Object> body) {
        LOGGER.info("Insert ${domainPascal} item");
        Map<String, Object> response = new HashMap<>();
        response.put("resultCode", 201);
        response.put("resultMessage", "등록 성공");
        return ResponseEntity.ok(response);
    }
}
`
		});
	} else if (sType === 'ai-rag') {
		// egovframe-ai-rag + egovframe-mcp-search-upload-data
		filesToWrite.push({
			rel: `${targetRelDir}/src/main/java/egovframework/ai/${domainCamel}/service/impl/Egov${domainPascal}AiRagServiceImpl.java`,
			content: `package egovframework.ai.${domainCamel}.service.impl;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.egovframe.rte.fdl.cmmn.EgovAbstractServiceImpl;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * [${repoInfo.name}] Spring AI & LangChain4j 기반 전자정부 RAG(검색증강생성) 서비스 구현체
 * EgovAbstractServiceImpl 표준 상속 및 벡터 검색 기반 민원/법령 질의응답 수행
 */
@Service("${domainCamel}AiRagService")
public class Egov${domainPascal}AiRagServiceImpl extends EgovAbstractServiceImpl {

    private static final Logger LOGGER = LoggerFactory.getLogger(Egov${domainPascal}AiRagServiceImpl.class);

    public Map<String, Object> queryWithRag(String question, List<String> retrievedDocs) {
        LOGGER.info("eGov AI RAG Query executed for domain=${domainPascal}");
        String contextBlock = String.join("\\n---\\n", retrievedDocs);
        String systemPrompt = "당신은 전자정부 표준프레임워크 공식 AI 행정관입니다. 아래 참고 문서를 근거로 정확히 답변하세요:\\n" + contextBlock;

        Map<String, Object> result = new HashMap<>();
        result.put("domain", "${koreanTitle}");
        result.put("question", question);
        result.put("systemPromptUsed", systemPrompt);
        result.put("retrievedCount", retrievedDocs.size());
        result.put("answer", "[eGovFrame AI-RAG 응답] 제공된 행정 문서(" + retrievedDocs.size() + "건) 기반 검증된 답변입니다.");
        return result;
    }
}
`
		});
		filesToWrite.push({
			rel: `${targetRelDir}/src/main/java/egovframework/ai/${domainCamel}/web/Egov${domainPascal}AiRagController.java`,
			content: `package egovframework.ai.${domainCamel}.web;

import jakarta.annotation.Resource;
import java.util.Arrays;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import egovframework.ai.${domainCamel}.service.impl.Egov${domainPascal}AiRagServiceImpl;

/**
 * [${repoInfo.name}] 전자정부 AI RAG & MCP 지식 검색 컨트롤러
 */
@RestController
@RequestMapping("/api/v1/ai-rag/${domainCamel}")
public class Egov${domainPascal}AiRagController {

    private static final Logger LOGGER = LoggerFactory.getLogger(Egov${domainPascal}AiRagController.class);

    @Resource(name = "${domainCamel}AiRagService")
    private Egov${domainPascal}AiRagServiceImpl ${domainCamel}AiRagService;

    @PostMapping("/ask")
    public ResponseEntity<Map<String, Object>> askQuestion(@RequestBody Map<String, String> req) {
        String question = req.getOrDefault("question", "${koreanTitle} 절차 안내");
        LOGGER.info("Received AI RAG question");
        Map<String, Object> answer = ${domainCamel}AiRagService.queryWithRag(
            question,
            Arrays.asList("전자정부 표준프레임워크 4.2 호환성 가이드", "${koreanTitle} 업무 처리 지침 제1조")
        );
        return ResponseEntity.ok(answer);
    }
}
`
		});
		filesToWrite.push({
			rel: `${targetRelDir}/src/main/resources/application-ai-rag.yml`,
			content: `spring:
  application:
    name: egov-ai-rag-${domainCamel}
  ai:
    openai:
      base-url: \${EGOV_LLM_BASE_URL:http://localhost:11434}
      chat:
        options:
          model: \${EGOV_LLM_MODEL:qwen2.5-coder}
          temperature: 0.1
    vectorstore:
      pgvector:
        index-type: HNSW
        distance-type: COSINE_DISTANCE
        dimensions: 1536
`
		});
	} else if (sType === 'istio-otel') {
		// egovframe-operating-environment-msa (Istio Service Mesh + OpenTelemetry)
		filesToWrite.push({
			rel: `${targetRelDir}/istio/istio-service-mesh-${domainCamel}.yaml`,
			content: `apiVersion: security.istio.io/v1beta1
kind: PeerAuthentication
metadata:
  name: egov-${domainCamel}-mtls-strict
  namespace: egov-cloud-msa
spec:
  mtls:
    mode: STRICT
---
apiVersion: networking.istio.io/v1alpha3
kind: VirtualService
metadata:
  name: egov-${domainCamel}-virtualservice
  namespace: egov-cloud-msa
spec:
  hosts:
    - ${domainCamel}-service
  http:
    - route:
        - destination:
            host: ${domainCamel}-service
            subset: v1-stable
          weight: 90
        - destination:
            host: ${domainCamel}-service
            subset: v2-canary
          weight: 10
      timeout: 5s
      retries:
        attempts: 3
        perTryTimeout: 2s
---
apiVersion: networking.istio.io/v1alpha3
kind: DestinationRule
metadata:
  name: egov-${domainCamel}-circuitbreaker
  namespace: egov-cloud-msa
spec:
  host: ${domainCamel}-service
  trafficPolicy:
    connectionPool:
      tcp:
        maxConnections: 100
      http:
        http1MaxPendingRequests: 50
    outlierDetection:
      consecutive5xxErrors: 5
      interval: 10s
      baseEjectionTime: 30s
  subsets:
    - name: v1-stable
      labels:
        version: v1
    - name: v2-canary
      labels:
        version: v2
`
		});
		filesToWrite.push({
			rel: `${targetRelDir}/opentelemetry/otel-collector-egov.yaml`,
			content: `receivers:
  otlp:
    protocols:
      grpc:
        endpoint: 0.0.0.0:4317
      http:
        endpoint: 0.0.0.0:4318

processors:
  batch:
    timeout: 5s
    send_batch_size: 1024

exporters:
  otlp/jaeger:
    endpoint: jaeger-collector.egov-cloud-msa.svc.cluster.local:4317
    tls:
      insecure: true
  prometheus:
    endpoint: "0.0.0.0:8889"

service:
  pipelines:
    traces:
      receivers: [otlp]
      processors: [batch]
      exporters: [otlp/jaeger]
    metrics:
      receivers: [otlp]
      processors: [batch]
      exporters: [prometheus]
`
		});
	} else if (sType === 'mobile-flutter') {
		// egovframe-mobile-device-api (Flutter Cross-Platform Device API)
		filesToWrite.push({
			rel: `${targetRelDir}/lib/screens/egov_${domainCamel}_mobile_screen.dart`,
			content: `import 'package:flutter/material.dart';

/// [${repoInfo.name}] 전자정부 모바일 디바이스 API (Flutter 3 표준 화면: ${koreanTitle})
/// 카메라, GPS 위치정보, 생체인증, 푸시알림, 전자정부 REST 서버 통신 연동
class Egov${domainPascal}MobileScreen extends StatefulWidget {
  const Egov${domainPascal}MobileScreen({super.key});

  @override
  State<Egov${domainPascal}MobileScreen> createState() => _Egov${domainPascal}MobileScreenState();
}

class _Egov${domainPascal}MobileScreenState extends State<Egov${domainPascal}MobileScreen> {
  String _deviceStatus = '디바이스 API 대기 중';

  Future<void> _invokeGpsDeviceApi() async {
    setState(() {
      _deviceStatus = '📍 [eGov GPS API] 위도 36.4800, 경도 127.2890 (정부세종청사) 수신 완료';
    });
  }

  Future<void> _invokeCameraDeviceApi() async {
    setState(() {
      _deviceStatus = '📷 [eGov Camera API] 현장행정 증빙 사진 촬영 및 암호화 임시저장 완료';
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('📱 전자정부 모바일: ${koreanTitle}')),
      body: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Card(
              child: Padding(
                padding: const EdgeInsets.all(12.0),
                child: Text(_deviceStatus),
              ),
            ),
            const SizedBox(height: 12),
            ElevatedButton(
              onPressed: _invokeGpsDeviceApi,
              child: const Text('📍 GPS 위치정보 디바이스 API 호출'),
            ),
            ElevatedButton(
              onPressed: _invokeCameraDeviceApi,
              child: const Text('📷 카메라 현장촬영 디바이스 API 호출'),
            ),
          ],
        ),
      ),
    );
  }
}
`
		});
		filesToWrite.push({
			rel: `${targetRelDir}/pubspec.yaml`,
			content: `name: egov_${domainCamel}_mobile
description: eGovFrame Flutter Mobile Device API Application (${koreanTitle})
version: 4.2.0+1
environment:
  sdk: ">=3.2.0 <4.0.0"
dependencies:
  flutter:
    sdk: flutter
  http: ^1.2.0
  geolocator: ^11.0.0
  image_picker: ^1.0.7
  local_auth: ^2.2.0
`
		});
	} else if (sType === 'cloud-stream') {
		// egovframe-ex-cloud-data-stream
		filesToWrite.push({
			rel: `${targetRelDir}/src/main/java/egovframework/stream/${domainCamel}/Egov${domainPascal}StreamProcessor.java`,
			content: `package egovframework.stream.${domainCamel};

import java.util.Map;
import java.util.function.Function;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * [${repoInfo.name}] 전자정부 실행환경 Spring Cloud Data Stream 실시간 스트리밍 프로세서
 */
@Configuration
public class Egov${domainPascal}StreamProcessor {

    private static final Logger LOGGER = LoggerFactory.getLogger(Egov${domainPascal}StreamProcessor.class);

    @Bean
    public Function<Map<String, Object>, Map<String, Object>> process${domainPascal}Event() {
        return event -> {
            LOGGER.info("Processing Cloud Data Stream event for ${koreanTitle}");
            event.put("processedBy", "Egov${domainPascal}StreamProcessor");
            event.put("status", "STREAM_VERIFIED");
            return event;
        };
    }
}
`
		});
	} else {
		// runtime-module / portal-enterprise / docs-guide / common-crud
		filesToWrite.push({
			rel: `${targetRelDir}/src/main/java/egovframework/rte/${domainCamel}/service/impl/Egov${domainPascal}TemplateServiceImpl.java`,
			content: `package egovframework.rte.${domainCamel}.service.impl;

import java.util.Collections;
import java.util.Map;
import org.egovframe.rte.fdl.cmmn.EgovAbstractServiceImpl;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * [${repoInfo.name}] ${repoInfo.title} 기반 표준 비즈니스 서비스 (${koreanTitle})
 */
@Service("${domainCamel}TemplateService")
public class Egov${domainPascal}TemplateServiceImpl extends EgovAbstractServiceImpl {

    private static final Logger LOGGER = LoggerFactory.getLogger(Egov${domainPascal}TemplateServiceImpl.class);

    public Map<String, Object> executeStandardOperation(String paramId) {
        LOGGER.info("Executing [${repoInfo.name}] standard operation for id={}", paramId);
        return Collections.singletonMap("repository", "${repoInfo.name}");
    }
}
`
		});
	}

	// Always include a beginner-friendly README.md inside the generated starter folder
	filesToWrite.push({
		rel: `${targetRelDir}/README-EGOV-STARTER.md`,
		content: `# 🏛️ [${repoInfo.name}] ${koreanTitle} (${domainPascal}) 스타터 프로젝트

- **기반 공식 레포지토리**: [${repoInfo.name}](${repoInfo.url}) (${repoInfo.categoryLabel})
- **기술 스택**: \`${repoInfo.stack}\`
- **설명**: ${repoInfo.desc}

## 🚀 빠른 시작 및 AI 코딩 참여 가이드
1. **HyperAgent IDE에서 AI로 기능 확장하기**:
   - 좌측 \`💻 AI 코딩\` 탭에서 \`@egov\` 또는 \`@msa\` 칩을 클릭하고 다음과 같이 입력해 보세요:
     > \`@egov 현재 생성된 ${targetRelDir} 프로젝트에 권한 검증 로직과 예외 처리를 추가해줘.\`
2. **행안부 시큐어코딩 47개 항목 감사 실행**:
   \`\`\`bash
   node bin/hyperagent-cli.js --egov-audit ${targetRelDir}
   \`\`\`
3. **원본 공식 저장소 전체 클론이 필요한 경우**:
   \`\`\`bash
   git clone ${repoInfo.cloneUrl}
   \`\`\`
`
	});

	const generatedFiles = [];
	for (const f of filesToWrite) {
		if (shadowGit) shadowGit.recordFileBeforeEdit(f.rel);
		const abs = path.join(workspaceRoot, f.rel);
		fs.mkdirSync(path.dirname(abs), { recursive: true });
		fs.writeFileSync(abs, f.content, 'utf8');
		generatedFiles.push(f.rel);
	}

	if (shadowGit) {
		shadowGit.createCheckpoint(`eGov 공식 레포지토리 스타터 생성: ${repoInfo.name} (${koreanTitle})`);
	}

	return {
		repoName: repoInfo.name,
		category: repoInfo.category,
		categoryLabel: repoInfo.categoryLabel,
		title: repoInfo.title,
		stack: repoInfo.stack,
		starterType: sType,
		targetDir: targetRelDir,
		generatedCount: generatedFiles.length,
		generatedFiles
	};
}

module.exports = {
	EGOV_OFFICIAL_REPOS,
	searchOfficialRepos,
	initFromOfficialRepo
};

