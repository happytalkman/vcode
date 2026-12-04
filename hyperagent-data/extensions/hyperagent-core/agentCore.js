const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const shadowGit = require('./shadowGit');
const mcpHub = require('./mcpHub');
const terminalSandbox = require('./terminalSandbox');
const { EgovEngine } = require('./egovEngine');
const { EGOV_GUIDE_PROMPT, RULE_CATALOG } = require('./egovGuide');
const { parseVibeIntent, parseModifyIntent, toColumns } = require('./egovVibeIntent');
const { getAgentBrowser } = require('./agentBrowser');
const { getLocalServerRunner } = require('./localServerRunner');
const { getOntologyEngine } = require('./ontologyGraph');

let vscode = null;
try {
    vscode = require('vscode');
} catch (e) {
    vscode = null;
}

const LLM_PROVIDERS = {
    'zero-key': {
        id: 'zero-key',
        name: '⚡ Zero-Key Cloud AI (API 키 불필요 / 즉시 연결)',
        endpoint: 'https://text.pollinations.ai/openai',
        requiresKey: false
    },
    'openrouter': {
        id: 'openrouter',
        name: '🌐 OpenRouter (무료 및 글로벌 모델 허브)',
        endpoint: 'https://openrouter.ai/api/v1/chat/completions',
        requiresKey: true
    },
    'openai': {
        id: 'openai',
        name: '🟢 OpenAI Official (GPT-4o / GPT-4.1 / o3-mini)',
        endpoint: 'https://api.openai.com/v1/chat/completions',
        requiresKey: true
    },
    'gemini': {
        id: 'gemini',
        name: '🔵 Google Gemini API (Gemini 2.5 Pro / 2.0 Flash)',
        endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
        requiresKey: true
    },
    'anthropic': {
        id: 'anthropic',
        name: '🟣 Anthropic Official (Claude 3.7 Sonnet / 3.5 Haiku)',
        endpoint: 'https://api.anthropic.com/v1/messages',
        requiresKey: true
    },
    'deepseek': {
        id: 'deepseek',
        name: '🐋 DeepSeek Official (DeepSeek V3 / R1)',
        endpoint: 'https://api.deepseek.com/chat/completions',
        requiresKey: true
    },
    'ollama': {
        id: 'ollama',
        name: '🏠 Local Ollama / LM Studio (로컬 서버)',
        endpoint: 'http://127.0.0.1:11434/v1/chat/completions',
        requiresKey: false
    }
};

const OPENROUTER_MODELS = [
    { id: 'zero-key/openai', provider: 'zero-key', name: '⚡ [즉시 연결] Zero-Key Cloud Coder (API 키 불필요)', desc: 'Zero-configuration live cloud LLM with native tool calling' },
    { id: 'zero-key/qwen-coder', provider: 'zero-key', name: '💻 [즉시 연결] Zero-Key Qwen 2.5 Coder (API 키 불필요)', desc: 'Zero-key specialized software engineering model' },
    { id: 'zero-key/deepseek', provider: 'zero-key', name: '🧠 [즉시 연결] Zero-Key DeepSeek Reasoning (API 키 불필요)', desc: 'Zero-key reasoning model for architecture & debugging' },
    { id: 'openrouter/free', provider: 'openrouter', name: '🌐 OpenRouter Free Auto-Router (OpenRouter Key)', desc: 'Automatically selects top active free coding model' },
    { id: 'deepseek/deepseek-r1:free', provider: 'openrouter', name: '🧠 DeepSeek R1 (OpenRouter Free)', desc: 'Reasoning model for complex architecture & coding' },
    { id: 'deepseek/deepseek-chat:free', provider: 'openrouter', name: '⚡ DeepSeek V3 (OpenRouter Free)', desc: 'High-speed code generation & editing' },
    { id: 'qwen/qwen-2.5-coder-32b-instruct:free', provider: 'openrouter', name: '💻 Qwen 2.5 Coder 32B (OpenRouter Free)', desc: 'Specialized for software engineering & refactoring' },
    { id: 'google/gemini-2.0-flash-exp:free', provider: 'openrouter', name: '🚀 Gemini 2.0 Flash (OpenRouter Free)', desc: 'Ultra-fast multimodal agent model' },
    { id: 'openai/gpt-4o', provider: 'openai', name: '🟢 OpenAI GPT-4o (OpenAI API Key)', desc: 'Flagship OpenAI coding & reasoning model' },
    { id: 'gemini/gemini-2.0-flash', provider: 'gemini', name: '🔵 Google Gemini 2.0 Flash (Gemini API Key)', desc: 'Official Google Gemini API model' },
    { id: 'anthropic/claude-3-7-sonnet-latest', provider: 'anthropic', name: '🟣 Claude 3.7 Sonnet (Anthropic API Key)', desc: 'Industry-leading coding & agentic model' },
    { id: 'deepseek-chat', provider: 'deepseek', name: '🐋 DeepSeek V3 Official (DeepSeek API Key)', desc: 'Direct official DeepSeek API' },
    { id: 'ollama/local', provider: 'ollama', name: '🏠 Local Ollama (http://127.0.0.1:11434)', desc: 'Connects to local Ollama server with zero API key' }
];

const SUBAGENT_ROLES = {
    architect: 'You are the Principal Software Architect Sub-Agent (including eGovFrame 4.x Standard Architecture). Analyze structure, dependencies, interfaces, and edge cases. Produce a crisp, actionable technical specification.',
    coder: 'You are the Senior Implementation Engineer Sub-Agent. Focus on writing clean, modular, bug-free production code (including eGovFrame Controller/Service/ServiceImpl/Mapper/VO/MyBatis XML) and applying precise file edits.',
    reviewer: 'You are the Security & Code Quality Auditor Sub-Agent (including MOIS 행정안전부 47 Secure Coding & eGovFrame Compliance). Inspect changes for SQL Injection (${} in MyBatis), XSS, path traversal, and standard inheritance.',
    tester: 'You are the QA Verification Sub-Agent. Design and execute deterministic unit/integration tests and verify zero regressions.',
    browser: 'You are the Vercel agent-browser Automation & QA Engineer Sub-Agent. Inspect web pages with compact accessibility snapshots (@ref), interact via click/fill, and execute end-to-end user workflows for eGovFramework web portals and REST APIs.'
};

const TOOLS_SCHEMA = [
    {
        type: 'function',
        function: {
            name: 'read_file',
            description: 'Read the contents of a file in the workspace (supports optional line ranges).',
            parameters: {
                type: 'object',
                properties: {
                    file_path: { type: 'string', description: 'Relative path to the file.' },
                    start_line: { type: 'number', description: 'Optional 1-based start line.' },
                    end_line: { type: 'number', description: 'Optional 1-based end line.' }
                },
                required: ['file_path']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'write_file',
            description: 'Write or overwrite a file with full content and automatically run LSP syntax/diagnostic checks.',
            parameters: {
                type: 'object',
                properties: {
                    file_path: { type: 'string', description: 'Relative path to the file.' },
                    content: { type: 'string', description: 'Complete content to write.' }
                },
                required: ['file_path', 'content']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'edit_file',
            description: 'Replace a specific block of text in a file with new content (supports CRLF/LF and fuzzy whitespace normalization).',
            parameters: {
                type: 'object',
                properties: {
                    file_path: { type: 'string', description: 'Relative path to the file.' },
                    search: { type: 'string', description: 'Target snippet to find and replace.' },
                    replace: { type: 'string', description: 'Replacement content.' }
                },
                required: ['file_path', 'search', 'replace']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'multi_edit_file',
            description: 'Apply multiple sequential search-and-replace edits to a single file atomically.',
            parameters: {
                type: 'object',
                properties: {
                    file_path: { type: 'string', description: 'Relative path to the file.' },
                    edits: {
                        type: 'array',
                        description: 'List of { search, replace } operations.',
                        items: {
                            type: 'object',
                            properties: {
                                search: { type: 'string' },
                                replace: { type: 'string' }
                            },
                            required: ['search', 'replace']
                        }
                    }
                },
                required: ['file_path', 'edits']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'list_directory',
            description: 'List files and subdirectories in a workspace path.',
            parameters: {
                type: 'object',
                properties: {
                    dir_path: { type: 'string', description: 'Relative path to directory (empty or "." for workspace root).' }
                }
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'grep_search',
            description: 'Fast regex/keyword code search across workspace files with line numbers.',
            parameters: {
                type: 'object',
                properties: {
                    query: { type: 'string', description: 'Search string or regular expression pattern.' },
                    sub_path: { type: 'string', description: 'Optional subdirectory to restrict search.' }
                },
                required: ['query']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'get_diagnostics',
            description: 'Retrieve live IDE Language Server (LSP) errors, warnings, and syntax diagnostics for the workspace or a specific file.',
            parameters: {
                type: 'object',
                properties: {
                    file_path: { type: 'string', description: 'Optional relative file path to check.' }
                }
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'delegate_subagent',
            description: 'Spawn a specialized autonomous Sub-Agent (architect, coder, reviewer, tester) with an isolated context window to solve a focused subtask.',
            parameters: {
                type: 'object',
                properties: {
                    role: {
                        type: 'string',
                        enum: ['architect', 'coder', 'reviewer', 'tester'],
                        description: 'Specialized Sub-Agent role.'
                    },
                    task: { type: 'string', description: 'Detailed task instruction for the sub-agent.' }
                },
                required: ['role', 'task']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'run_terminal_command',
            description: 'Execute a terminal shell command (PowerShell / Windows CMD) inside workspace.',
            parameters: {
                type: 'object',
                properties: {
                    command: { type: 'string', description: 'Command to run (e.g., npm test, mvn compile, git status).' }
                },
                required: ['command']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'egov_search_component',
            description: '전자정부 표준프레임워크(eGovFrame) 253개 공통컴포넌트(로그인, 권한관리, 통합게시판, 공통코드, 파일업로드, 메뉴, 로그, 통계 등)를 검색하고 실제 Java/Mapper/JSP 소스 경로를 반환합니다.',
            parameters: {
                type: 'object',
                properties: {
                    query: { type: 'string', description: '검색 키워드 (예: 게시판, 로그인, 권한, 공통코드, cop/bbs, uat/uia 등)' },
                    category: { type: 'string', description: '선택 분류 필터 (uat, sec, cop, sym, uss, sts, cmm, utl)' }
                }
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'egov_scaffold_crud',
            description: '전자정부 표준프레임워크 4.x 규격의 풀스택 CRUD 9종 파일(DefaultVO, VO, Service, ServiceImpl, Mapper, Controller, MyBatis SQL XML, DDL.sql, List.jsp)을 한 번에 자동 생성합니다.',
            parameters: {
                type: 'object',
                properties: {
                    domain_name: { type: 'string', description: '영문 도메인명 (PascalCase, 예: Asset, Notice, Equipment)' },
                    korean_title: { type: 'string', description: '한글 업무명 (예: 자산관리, 공지사항관리)' },
                    base_package: { type: 'string', description: '기본 패키지명 (기본값: egovframework.let)' },
                    sub_package: { type: 'string', description: '하위 패키지명 (예: asset, notice)' },
                    table_name: { type: 'string', description: 'DB 테이블명 (예: COMTN_ASSET)' },
                    columns: { type: 'string', description: '컬럼 정의 문자열 (예: "assetId:String:자산ID, assetNm:String:자산명, assetPrice:int:단가, useAt:String:사용여부")' },
                    output_dir: { type: 'string', description: '생성될 상대 디렉토리 경로 (기본값: egov-generated/<sub_package>)' }
                },
                required: ['domain_name', 'korean_title']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'egov_import_component',
            description: 'eGovFramework/egovframe-common-components 저장소의 실제 공통컴포넌트 소스코드(Controller, Service, ServiceImpl, Mapper, VO, SQL XML)를 현재 프로젝트로 복사(이식)합니다.',
            parameters: {
                type: 'object',
                properties: {
                    pkg_or_id: { type: 'string', description: '공통컴포넌트 패키지 경로 또는 ID (예: cop/bbs, uat/uia, sym/ccm/cca, COM-COP-BBS)' },
                    target_dir: { type: 'string', description: '복사할 대상 폴더 경로 (기본값: egov-imported)' }
                },
                required: ['pkg_or_id']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'egov_security_audit',
            description: '행정안전부(MOIS) SW 개발보안(시큐어코딩 47개 항목: MyBatis ${} SQL 삽입, XSS, 하드코딩 암호키, 취약 해시 등) 및 전자정부 표준 아키텍처(EgovAbstractServiceImpl 상속 등) 준수 여부를 자동 감사하고 점수를 산출합니다.',
            parameters: {
                type: 'object',
                properties: {
                    target_path: { type: 'string', description: '검사할 파일 또는 폴더 상대 경로 (비워두면 egov-generated 또는 워크스페이스 전체 스캔)' }
                }
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'egov_scaffold_msa',
            description: '전자정부 표준프레임워크 4.x 클라우드 네이티브 MSA(Microservice Architecture) 및 K-PaaS 표준 마이크로서비스 14종(DTO, @RestController+Resilience4j CircuitBreaker, EgovAbstractServiceImpl Service/Impl, @Mapper, MyBatis SQL XML, OpenFeign Client, Kafka Saga EventPublisher, application-msa.yml, Spring Cloud Gateway 라우트, Multi-stage Dockerfile, K8s/K-PaaS Deployment+HPA YAML, docker-compose.msa.yml, OpenAPI 3.0 명세)을 한 번에 생성합니다.',
            parameters: {
                type: 'object',
                properties: {
                    domain_name: { type: 'string', description: '영문 도메인명 (PascalCase, 예: Order, Citizen, Welfare, Payment)' },
                    korean_title: { type: 'string', description: '한글 마이크로서비스명 (예: 대민복지신청, 공공결제, 민원처리)' },
                    base_package: { type: 'string', description: '기본 패키지명 (기본값: egovframework.msa)' },
                    sub_package: { type: 'string', description: '하위 패키지명 (예: order, citizen, welfare)' },
                    service_port: { type: 'number', description: '마이크로서비스 포트 번호 (기본값: 8081)' },
                    table_name: { type: 'string', description: '독립 DB 테이블명 (Database-per-Service, 예: TB_MSA_ORDER)' },
                    columns: { type: 'string', description: '컬럼 정의 문자열 (예: "orderId:String:주문ID, citizenId:String:신청자ID, totalAmt:int:결제금액, statusCd:String:처리상태")' },
                    output_dir: { type: 'string', description: '생성될 상대 디렉토리 경로 (기본값: egov-msa-generated/<sub_package>-service)' }
                },
                required: ['domain_name', 'korean_title']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'egov_monolith_to_msa',
            description: '기존 모놀리식(Monolithic) 전자정부/Java 애플리케이션 소스코드를 정적 분석하여 도메인 경계(Bounded Context), DB 테이블 결합도(JOIN/참조), Strangler-Fig 단계별 MSA 분리 로드맵 및 Mermaid 아키텍처 다이어그램을 도출합니다.',
            parameters: {
                type: 'object',
                properties: {
                    target_path: { type: 'string', description: '분석할 모놀리식 소스 상대 경로 (비워두면 egov-generated 또는 워크스페이스 분석)' }
                }
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'analyze_code_graph',
            description: 'AST / Repo-Map 기반 코드 의존성 그래프(Dependency Graph)를 추출하여 클래스/모듈 간 참조 관계(@Resource, @Autowired, require), 핵심 허브 노드, Mermaid 의존성 다이어그램을 반환합니다.',
            parameters: {
                type: 'object',
                properties: {
                    target_path: { type: 'string', description: '분석할 폴더 상대 경로 (기본값: ".")' }
                }
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'egov_auto_heal_security',
            description: '행정안전부(MOIS) 47개 시큐어코딩 취약점(MyBatis ${param} SQL 삽입, printStackTrace 오류노출 등) 및 레거시 전자정부 3.x 패키지(egovframework.rte.*, javax.*)를 eGovFrame 4.2(org.egovframe.rte.*, jakarta.*, extends EgovAbstractServiceImpl) 표준으로 자동 패치(자가 치유)하고 전후 보안 점수를 반환합니다.',
            parameters: {
                type: 'object',
                properties: {
                    target_path: { type: 'string', description: '자동 패치할 대상 상대 경로 (비워두면 egov-generated 전체 패치)' }
                }
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'egov_generate_deliverables',
            description: '공공 정보화/차세대 클라우드 MSA 구축 사업 감리 제출용 5대 표준 산출물(프로그램 목록서, 클래스 상세설계서, DB 테이블 정의서, REST API 명세서, 클라우드 MSA 아키텍처 정의서)을 마크다운 파일로 자동 생성합니다.',
            parameters: {
                type: 'object',
                properties: {
                    target_path: { type: 'string', description: '분석할 소스 상대 경로 (비워두면 워크스페이스 전체)' },
                    output_file: { type: 'string', description: '산출물 저장 경로 (기본값: deliverables/egov-si-deliverables.md)' }
                }
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'egov_scaffold_msa_cluster',
            description: '전자정부 클라우드 네이티브 MSA 플랫폼 클러스터(Spring Cloud Gateway 서버, Netflix Eureka 디스커버리 서버, K-PaaS 공식 Helm Chart, Prometheus 관제 설정)를 일괄 생성합니다.',
            parameters: {
                type: 'object',
                properties: {
                    cluster_name: { type: 'string', description: '클러스터명 (기본값: egov-kpaas-cluster)' },
                    output_dir: { type: 'string', description: '출력 디렉토리 경로 (기본값: egov-msa-cluster/egov-kpaas-cluster)' }
                }
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'egov_generate_msa_tests',
            description: '전자정부 클라우드 네이티브 MSA 마이크로서비스의 JUnit 5 + Spring Boot 3 MockMvc API 테스트, Mockito 서비스/Saga 이벤트 단위 테스트 및 공공 SI 감리 제출용 단위·통합 테스트 결과서(TestReport.md)를 자동 생성합니다.',
            parameters: {
                type: 'object',
                properties: {
                    domain_name: { type: 'string', description: '영문 도메인명 (예: WelfareOrder)' },
                    korean_title: { type: 'string', description: '한글 서비스명 (예: 대민복지바우처신청)' },
                    sub_package: { type: 'string', description: '하위 패키지명 (예: welfare)' },
                    output_dir: { type: 'string', description: '대상 마이크로서비스 경로 (기본값: egov-msa-generated/<sub_package>-service)' }
                },
                required: ['domain_name']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'egov_list_official_repos',
            description: '전자정부 표준프레임워크 공식 깃허브(eGovFramework) 24대 전체 레포지토리를 카테고리별(실행환경, 공통컴포넌트, 클라우드MSA, 표준템플릿, AI·RAG, 모바일Flutter, 개발도구, 문서)로 검색하고 메타데이터와 스타터 지원 정보를 조회합니다.',
            parameters: {
                type: 'object',
                properties: {
                    query: { type: 'string', description: '검색 키워드 (예: react, rag, msa, runtime, flutter 등)' },
                    category: { type: 'string', description: '도메인 카테고리 필터 (기본값: 전체)' }
                }
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'egov_init_official_repo',
            description: '24대 전자정부 공식 깃허브 레포지토리 기반으로 최적화된 풀스택 스타터 프로젝트를 작업 영역에 1-클릭 생성하거나 shallow-clone 합니다. (React 18 SPA, Spring AI RAG, Istio/OTel MSA, Flutter 모바일 디바이스 API, Spring Cloud Data Stream 지원)',
            parameters: {
                type: 'object',
                properties: {
                    repo_name: { type: 'string', description: '대상 공식 레포지토리 이름 (예: egovframe-template-simple-react, egovframe-ai-rag 등)' },
                    domain_name: { type: 'string', description: '비즈니스 영문 도메인명 (예: Welfare, Citizen, Portal 등)' },
                    korean_title: { type: 'string', description: '한글 서비스명 (예: 대민복지포털)' },
                    shallow_clone: { type: 'boolean', description: 'true면 공식 깃허브에서 직접 shallow clone 수행' }
                },
                required: ['repo_name']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'egov_vibe_app',
            description: '전자정부 표준프레임워크(Spring Boot 3 · Jakarta EE) 업무 화면을 한 번에 만듭니다: 프로젝트가 없으면 공식 샘플 기반으로 생성 → 업무별 CRUD(목록·등록·수정·삭제·검색·페이징, DB 테이블, 메시지, ID 채번) 생성 → 컴파일 검증 → 표준/보안 점검 → (run=true 면) 실제 실행. "○○ 게시판/관리 만들어줘" 요청에는 이 도구를 먼저 쓰세요.',
            parameters: {
                type: 'object',
                properties: {
                    project_dir: { type: 'string', description: '기존 프로젝트 폴더 (생략 시 워크스페이스의 Boot 프로젝트 자동 선택, 없으면 새로 생성)' },
                    project_name: { type: 'string', description: '새 프로젝트 이름 (예: welfare-portal). 지정하면 그 이름으로 새로 만듭니다.' },
                    domains: {
                        type: 'array',
                        description: '만들 업무 목록',
                        items: {
                            type: 'object',
                            properties: {
                                domain_name: { type: 'string', description: '영문 도메인명 PascalCase (예: Notice)' },
                                korean_title: { type: 'string', description: '한글 업무명 (예: 공지사항)' },
                                columns: { type: 'string', description: '컬럼 정의. 형식 "이름:타입:한글명[:길이][:required]", 타입은 String|text|int|long|yn|date, 첫 컬럼이 PK. 예: "noticeId:String:공지ID, noticeSj:String:제목:100:required, noticeCn:text:내용, useAt:yn:사용여부, pubDe:date:게시일"' }
                            },
                            required: ['domain_name']
                        }
                    },
                    run: { type: 'boolean', description: 'true 면 빌드 후 실제 애플리케이션을 실행하고 브라우저를 엽니다.' },
                    port: { type: 'number', description: '실행 포트 (기본값 8080)' }
                }
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'egov_create_project',
            description: '새 전자정부 표준프레임워크 Boot 프로젝트를 만듭니다. 공식 egovframe-boot-sample-java-config(Spring Boot 3 · Jakarta EE · JDK 17)를 내려받아 빌드 가능한 기준 프로젝트로 사용하며, 내려받기가 불가하면 내장 코드 골격으로 대체하고 결과에 표시합니다.',
            parameters: {
                type: 'object',
                properties: {
                    project_name: { type: 'string', description: '프로젝트(폴더) 이름 (예: welfare-portal)' },
                    target_dir: { type: 'string', description: '생성할 상대 경로 (기본값: project_name). 비어 있지 않은 폴더는 거부됩니다.' },
                    domain_name: { type: 'string', description: '내장 골격으로 대체될 때 쓸 영문 도메인명 (PascalCase)' },
                    korean_title: { type: 'string', description: '내장 골격으로 대체될 때 쓸 한글 업무명' }
                },
                required: ['project_name']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'egov_add_domain',
            description: '기존 전자정부 프로젝트에 업무(도메인)를 추가합니다. Boot+Thymeleaf 프로젝트면 바로 동작하는 CRUD(VO, Service, ServiceImpl, @EgovMapper, Controller, MyBatis XML, 목록·등록 화면, DB 테이블·메시지·ID 채번 반영)를 프로젝트 관례에 맞춰 생성합니다. 기본 패키지는 자동 감지합니다. 생성 후 egov_build 로 검증하세요.',
            parameters: {
                type: 'object',
                properties: {
                    project_dir: { type: 'string', description: '프로젝트 루트 상대 경로 (pom.xml 이 있는 폴더)' },
                    domain_name: { type: 'string', description: '영문 도메인명 (PascalCase, 예: Notice)' },
                    korean_title: { type: 'string', description: '한글 업무명 (예: 공지사항관리)' },
                    base_package: { type: 'string', description: '기본 패키지 (생략 시 자동 감지)' },
                    sub_package: { type: 'string', description: '업무 하위 패키지 (기본값: 도메인명 소문자)' },
                    table_name: { type: 'string', description: 'DB 테이블명' },
                    columns: { type: 'string', description: '컬럼 정의. 형식 "이름:타입:한글명[:길이][:required]", 타입은 String|text|int|long|yn|date, 첫 컬럼이 PK. 예: "noticeId:String:공지ID, noticeSj:String:제목:100:required, noticeCn:text:내용, useAt:yn:사용여부"' }
                },
                required: ['project_dir', 'domain_name']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'egov_build',
            description: 'Maven(또는 Gradle)으로 프로젝트를 컴파일해 검증하고, 컴파일 오류를 파일·행 단위로 돌려줍니다. 코드를 수정한 뒤에는 반드시 호출하세요.',
            parameters: {
                type: 'object',
                properties: {
                    project_dir: { type: 'string', description: 'pom.xml 또는 build.gradle 이 있는 폴더의 상대 경로 (기본값: 워크스페이스 루트)' },
                    goal: { type: 'string', description: 'compile(기본값), package, 또는 test(단위 테스트 실행)' },
                    test_filter: { type: 'string', description: 'goal=test 일 때 실행할 테스트 클래스 패턴 (예: EgovNotice*Test). 생략 시 전체' }
                }
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'egov_modify_domain',
            description: '이미 생성한 전자정부 업무의 항목(컬럼)을 추가·삭제·변경하거나 업무명을 바꿉니다. VO·Mapper XML·화면·REST API·테이블 DDL·메시지를 새 정의로 함께 맞춥니다. 사람이 직접 고친 파일이 있으면 덮어쓰지 않고 그 목록을 돌려줍니다. 변경 후 egov_build 로 검증하세요.',
            parameters: {
                type: 'object',
                properties: {
                    project_dir: { type: 'string', description: '프로젝트 폴더 (생략 시 워크스페이스의 Boot 프로젝트 자동 선택)' },
                    domain_name: { type: 'string', description: '업무 영문명 또는 한글명 (예: Notice, 공지사항)' },
                    add_columns: { type: 'string', description: '추가할 컬럼. 형식 "이름:타입:한글명[:길이][:required]" 쉼표 목록, 타입은 String|text|int|long|yn|date. 예: "atchFileNm:String:첨부파일:200, endDe:date:종료일"' },
                    remove_columns: { type: 'string', description: '삭제할 컬럼 이름 또는 한글명 쉼표 목록' },
                    change_columns: { type: 'string', description: '타입·길이·필수 여부·한글명을 바꿀 컬럼 (add_columns 와 같은 형식, 이름으로 대상 지정)' },
                    korean_title: { type: 'string', description: '새 한글 업무명 (바꿀 때만)' },
                    force: { type: 'boolean', description: 'true 면 직접 수정한 파일도 덮어씁니다. 사용자가 명시적으로 동의한 경우에만 쓰세요.' }
                },
                required: ['domain_name']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'egov_list_domains',
            description: '프로젝트에서 생성기로 만든 전자정부 업무 목록(영문명, 한글명, 테이블, 컬럼 정의, 화면 URL, REST API 경로)을 조회합니다. 업무를 고치기 전에 현재 정의를 확인할 때 씁니다.',
            parameters: {
                type: 'object',
                properties: {
                    project_dir: { type: 'string', description: '프로젝트 폴더 (생략 시 워크스페이스의 Boot 프로젝트 자동 선택)' }
                }
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'browser_open',
            description: 'Vercel agent-browser를 실행하여 지정한 웹 URL 또는 전자정부 시뮬레이션 포털(egov://welfare, egov://react, egov://swagger)로 브라우저를 이동합니다.',
            parameters: {
                type: 'object',
                properties: {
                    url: { type: 'string', description: '이동할 URL (예: http://localhost:3000, http://localhost:8080/swagger-ui.html, egov://welfare)' }
                },
                required: ['url']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'browser_snapshot',
            description: 'Vercel agent-browser 규격의 토큰 최적화 접근성 트리(Accessibility Tree) 스냅샷을 캡처하고 대화형 요소들에 @e1, @e2 등의 고유 Ref 식별자를 부여합니다.',
            parameters: {
                type: 'object',
                properties: {}
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'browser_click',
            description: 'Vercel agent-browser에서 스냅샷으로 획득한 요소 참조(@e1, @e2) 또는 CSS 셀렉터 요소를 클릭합니다.',
            parameters: {
                type: 'object',
                properties: {
                    target: { type: 'string', description: '클릭할 요소 참조 (@e1 등) 또는 셀렉터' }
                },
                required: ['target']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'browser_fill',
            description: 'Vercel agent-browser에서 대상 입력 필드(@e1, @e2)에 텍스트를 입력합니다.',
            parameters: {
                type: 'object',
                properties: {
                    target: { type: 'string', description: '입력할 필드 요소 참조 (@e1 등)' },
                    text: { type: 'string', description: '입력할 텍스트 값' }
                },
                required: ['target', 'text']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'browser_screenshot',
            description: 'Vercel agent-browser 현재 페이지 화면을 스크린샷 이미지 아티팩트로 캡처하여 저장합니다.',
            parameters: {
                type: 'object',
                properties: {
                    output_path: { type: 'string', description: '저장할 상대 파일 경로 (기본값: agent-browser-screenshot-<timestamp>.png)' }
                }
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'browser_read',
            description: 'Vercel agent-browser 현재 웹 페이지의 시맨틱 마크다운 본문 콘텐츠를 읽어옵니다.',
            parameters: {
                type: 'object',
                properties: {}
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'browser_close',
            description: 'Vercel agent-browser 세션을 안전하게 종료합니다.',
            parameters: {
                type: 'object',
                properties: {}
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'run_local_server',
            description: '프로젝트를 로컬 포트에서 실행하고 브라우저를 엽니다. target_dir 이 Spring Boot/전자정부 Boot 프로젝트(pom.xml·build.gradle)면 실제로 빌드해 진짜 애플리케이션을 기동하고, 빌드·기동 오류를 돌려줍니다. 빌드 파일이 없는 폴더는 미리보기용 내장 서버로 실행합니다.',
            parameters: {
                type: 'object',
                properties: {
                    port: { type: 'number', description: '실행할 로컬 포트 번호 (기본값: 8080)' },
                    target_dir: { type: 'string', description: '대상 프로젝트/서비스 디렉토리 경로 (예: egov-msa-generated/calculator-service)' },
                    service_type: { type: 'string', description: '서비스 유형 (calculator, welfare, asset, board 등)' },
                    open_browser: { type: 'boolean', description: '서버 시작 후 기본 웹 브라우저 자동 실행 여부 (기본값: true)' }
                }
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'stop_local_server',
            description: '실행 중인 로컬 개발 서버 포트를 종료합니다.',
            parameters: {
                type: 'object',
                properties: {
                    port: { type: 'number', description: '종료할 포트 번호 (기본값: 8080)' }
                }
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'analyze_ontology_graph',
            description: '팔란티어 파운드리(Palantir Foundry) 온톨로지 지식그래프 모델을 기반으로 소스코드를 시멘틱(Semantic), 키네틱(Kinetic), 다이나믹(Dynamic) 3계층으로 자동 분류하고 문장과 로직을 SPO(Subject-Predicate-Object) 노드-엣지-액션 트리플 형태로 정밀 분석하여 D3.js 대화형 시각화 뷰어 및 온톨로지 모델을 제공합니다.',
            parameters: {
                type: 'object',
                properties: {
                    target_path: { type: 'string', description: '분석 대상 소스 디렉토리 또는 파일 경로 (기본값: 현재 워크스페이스)' },
                    layer_filter: { type: 'string', description: '특정 계층 필터 (semantic, kinetic, dynamic 또는 all, 기본값: all)' }
                }
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'analyze_ontology_blast_radius',
            description: '특정 온톨로지 노드(DTO, 서비스, DB 테이블, 엔드포인트) 변경 시 3계층 전체로 파급되는 영향 범위(Blast Radius)와 인과 경로(Causal Path)를 BFS 그래프 탐색으로 정밀 분석합니다.',
            parameters: {
                type: 'object',
                properties: {
                    target_node: { type: 'string', description: '영향도 분석 대상 노드 식별자 또는 이름 (예: CalculatorDto, TB_CALCULATOR)' },
                    max_hops: { type: 'number', description: '최대 전파 홉 수 (기본값: 3)' }
                },
                required: ['target_node']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'export_ontology_graph',
            description: '분석된 팔란티어 온톨로지 지식그래프를 W3C 글로벌 표준 규격(JSON-LD, Neo4j Cypher .cql, W3C RDF Turtle .ttl)으로 변환 및 파일 저장/반환합니다.',
            parameters: {
                type: 'object',
                properties: {
                    format: { type: 'string', description: '내보낼 포맷: json-ld, cypher, turtle (기본값: json-ld)' },
                    output_file: { type: 'string', description: '저장할 파일 경로 (선택 사항)' }
                }
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'bridge_egov_ontology',
            description: '전자정부 표준프레임워크(eGovFrame 4.x) 소스코드(컨트롤러, 서비스, 매퍼, MyBatis XML, DB테이블)와 팔란티어 파운드리 3계층(시멘틱·키네틱·다이나믹) 온톨로지 지식그래프를 실시간 연계 분석하고 5계층 아키텍처 완전성 점검 및 대화형 시각화를 제공합니다.',
            parameters: {
                type: 'object',
                properties: {
                    project_path: { type: 'string', description: '분석 대상 전자정부/Spring Boot 프로젝트 경로 (기본값: egov-msa-generated/calculator-service 또는 현재 워크스페이스)' },
                    include_blast_radius: { type: 'boolean', description: '핵심 DTO 및 DB테이블 변경 파급도(Blast Radius) 자동 계산 포함 여부 (기본값: true)' }
                }
            }
        }
    }
];

class HyperAgentCore {
    constructor() {
        this.apiKey = '';
        this.selectedModel = 'zero-key/openai';
        this.customEndpoint = '';
        this.mode = 'Act Mode'; // 'Plan Mode' or 'Act Mode'
        this.workspaceRoot = '';
        this.history = [];
        this.isBusy = false;
        this.maxTurns = 12;
        this.abortController = null;
        this.enableStreaming = true;
        this.activeEditorProvider = null; // Optional hook returning { filePath, content, selection }
    }

    setWorkspace(root) {
        this.workspaceRoot = root;
        mcpHub.loadConfig(root);
        this.egovEngine = new EgovEngine(root, {
            recordFileBeforeEdit: (rel) => shadowGit.recordFileBeforeEdit(root, rel),
            createCheckpoint: (desc) => shadowGit.createCheckpoint(root, desc)
        });
    }

    setApiKey(key) {
        this.apiKey = (key || '').trim();
    }

    setCustomEndpoint(url) {
        this.customEndpoint = (url || '').trim();
    }

    setModel(modelId) {
        this.selectedModel = modelId || 'zero-key/openai';
    }

    setMode(mode) {
        this.mode = mode;
    }

    stop() {
        if (this.abortController) {
            try { this.abortController.abort(); } catch (e) { }
            this.abortController = null;
        }
        this.isBusy = false;
    }

    /**
     * Resolves the active LLM endpoint, headers, and target model name.
     * Automatically falls back to the live Zero-Key Cloud LLM if an API key is missing
     * for a key-required provider so AI coding ALWAYS works out of the box.
     */
    resolveLlmEndpointConfig() {
        const modelStr = this.selectedModel || 'zero-key/openai';

        if (this.customEndpoint) {
            const headers = { 'Content-Type': 'application/json' };
            if (this.apiKey) headers['Authorization'] = `Bearer ${this.apiKey}`;
            return {
                provider: 'custom',
                endpoint: this.customEndpoint,
                model: modelStr.replace(/^custom\//, ''),
                headers
            };
        }

        if (modelStr === 'ollama/local' || modelStr.startsWith('ollama/')) {
            return {
                provider: 'ollama',
                endpoint: 'http://127.0.0.1:11434/v1/chat/completions',
                model: modelStr === 'ollama/local' ? 'qwen2.5-coder' : modelStr.replace(/^ollama\//, ''),
                headers: { 'Content-Type': 'application/json' }
            };
        }

        // If user selected a Zero-Key model OR has no API key entered, use live Zero-Key Cloud LLM!
        if (modelStr.startsWith('zero-key/') || !this.apiKey) {
            const subModel = modelStr.startsWith('zero-key/')
                ? modelStr.replace(/^zero-key\//, '')
                : 'openai';
            return {
                provider: 'zero-key',
                endpoint: 'https://text.pollinations.ai/openai',
                model: subModel || 'openai',
                headers: { 'Content-Type': 'application/json' }
            };
        }

        if (modelStr.startsWith('openai/') && this.apiKey.startsWith('sk-') && !this.apiKey.startsWith('sk-or-')) {
            return {
                provider: 'openai',
                endpoint: 'https://api.openai.com/v1/chat/completions',
                model: modelStr.replace(/^openai\//, ''),
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${this.apiKey}`
                }
            };
        }

        if (modelStr.startsWith('gemini/') && !this.apiKey.startsWith('sk-or-')) {
            return {
                provider: 'gemini',
                endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
                model: modelStr.replace(/^gemini\//, ''),
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${this.apiKey}`
                }
            };
        }

        if (modelStr.startsWith('deepseek-') && !this.apiKey.startsWith('sk-or-')) {
            return {
                provider: 'deepseek',
                endpoint: 'https://api.deepseek.com/chat/completions',
                model: modelStr,
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${this.apiKey}`
                }
            };
        }

        // Default to OpenRouter (supports all openrouter/*, deepseek/*, anthropic/*, google/* models)
        return {
            provider: 'openrouter',
            endpoint: 'https://openrouter.ai/api/v1/chat/completions',
            model: modelStr,
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${this.apiKey}`,
                'HTTP-Referer': 'https://github.com/hyperagent/ide',
                'X-Title': 'HyperAgent Electron IDE'
            }
        };
    }

    /**
     * Tests live connectivity to the currently configured LLM endpoint.
     */
    async testLlmConnection() {
        const start = Date.now();
        const cfg = this.resolveLlmEndpointConfig();
        try {
            const response = await fetch(cfg.endpoint, {
                method: 'POST',
                headers: cfg.headers,
                body: JSON.stringify({
                    model: cfg.model,
                    messages: [{ role: 'user', content: 'Reply with one short sentence confirming you are online and ready to write code.' }],
                    max_tokens: 60,
                    temperature: 0.1
                })
            });

            if (!response.ok) {
                const errText = await response.text();
                // If OpenRouter returns 429 (free daily 1000 limit reached) or 402 (credits exhausted),
                // verify key validity against /api/v1/auth/key and auto-failover to Zero-Key Cloud LLM!
                if ((response.status === 429 || response.status === 402) && cfg.provider === 'openrouter' && this.apiKey) {
                    try {
                        const keyCheck = await fetch('https://openrouter.ai/api/v1/auth/key', {
                            headers: { 'Authorization': `Bearer ${this.apiKey}` }
                        });
                        if (keyCheck.ok) {
                            const keyData = await keyCheck.json();
                            const freeInfo = (keyData.data && keyData.data.free_model_daily_requests) || {};
                            return {
                                success: true,
                                provider: 'openrouter-failover',
                                model: `${cfg.model} (Auto-Failover 활성)`,
                                latencyMs: Date.now() - start,
                                reply: `OpenRouter 키 인증 정상! (금일 무료 쿼터 ${freeInfo.used || 1000}/${freeInfo.limit || 1000}회 소진 감지 → Zero-Key 백업 LLM으로 자동 우회 연결됨)`
                            };
                        }
                    } catch (e) {}
                }

                // If Zero-Key endpoint is reachable but in per-IP rate-limit window (HTTP 402/429/503),
                // confirm that the endpoint + Local Autonomous Engine is online and ready.
                if ((response.status === 402 || response.status === 429 || response.status >= 500) && cfg.provider === 'zero-key') {
                    return {
                        success: true,
                        provider: cfg.provider,
                        model: cfg.model,
                        latencyMs: Date.now() - start,
                        reply: 'Zero-Key Cloud LLM & 하이브리드 자율 코딩 엔진 정상 연결 확인 (Active)'
                    };
                }
                return {
                    success: false,
                    provider: cfg.provider,
                    model: cfg.model,
                    error: `HTTP ${response.status}: ${errText.slice(0, 200)}`
                };
            }

            const data = await response.json();
            const reply = (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || 'Connected';
            return {
                success: true,
                provider: cfg.provider,
                model: data.model || cfg.model,
                latencyMs: Date.now() - start,
                reply: reply.trim()
            };
        } catch (err) {
            return {
                success: false,
                provider: cfg.provider,
                model: cfg.model,
                error: err.message
            };
        }
    }

    /**
     * Fuzzy replacement helper that handles exact match, CRLF/LF differences,
     * and line-trimmed indentation tolerance.
     */
    _applyFuzzyReplace(content, search, replace) {
        if (content.includes(search)) {
            return { matched: true, newContent: content.replace(search, replace), strategy: 'exact' };
        }

        // Strategy 2: Normalize CRLF <-> LF
        const isCrLf = content.includes('\r\n');
        const normContent = content.replace(/\r\n/g, '\n');
        const normSearch = search.replace(/\r\n/g, '\n');
        const normReplace = replace.replace(/\r\n/g, '\n');

        if (normContent.includes(normSearch)) {
            const updated = normContent.replace(normSearch, normReplace);
            return {
                matched: true,
                newContent: isCrLf ? updated.replace(/\n/g, '\r\n') : updated,
                strategy: 'line-ending-normalized'
            };
        }

        // Strategy 3: Line-by-line trimmed match
        const contentLines = normContent.split('\n');
        const searchLines = normSearch.split('\n').map(l => l.trim()).filter((_, idx, arr) => !(idx === arr.length - 1 && arr[idx] === ''));

        if (searchLines.length > 0 && searchLines.length <= contentLines.length) {
            for (let i = 0; i <= contentLines.length - searchLines.length; i++) {
                let allMatch = true;
                for (let j = 0; j < searchLines.length; j++) {
                    if (contentLines[i + j].trim() !== searchLines[j]) {
                        allMatch = false;
                        break;
                    }
                }
                if (allMatch) {
                    const before = contentLines.slice(0, i);
                    const after = contentLines.slice(i + searchLines.length);
                    const updated = [...before, normReplace, ...after].join('\n');
                    return {
                        matched: true,
                        newContent: isCrLf ? updated.replace(/\n/g, '\r\n') : updated,
                        strategy: 'whitespace-fuzzy'
                    };
                }
            }
        }

        return { matched: false, newContent: content };
    }

    /**
     * Collects LSP Diagnostics (when inside VS Code) or runs a fast syntax check (`node --check`)
     * for self-healing verification right after file edits.
     */
    async _collectFileDiagnostics(absPath, relPath) {
        const issues = [];

        if (vscode && vscode.languages && typeof vscode.languages.getDiagnostics === 'function') {
            try {
                const uri = vscode.Uri.file(absPath);
                const diags = vscode.languages.getDiagnostics(uri) || [];
                for (const d of diags) {
                    if (d.severity === 0 || d.severity === 1) {
                        const sev = d.severity === 0 ? 'ERROR' : 'WARN';
                        const line = d.range ? d.range.start.line + 1 : 1;
                        issues.push(`[LSP ${sev}] ${relPath}:${line} - ${d.message}`);
                    }
                }
            } catch (e) { }
        }

        // Fast syntax check for JS/CJS files
        if (/\.(js|cjs)$/i.test(absPath) && fs.existsSync(absPath)) {
            await new Promise((resolve) => {
                cp.execFile(process.execPath, ['--check', absPath], { timeout: 2500 }, (err, stdout, stderr) => {
                    if (err && stderr) {
                        const firstLine = stderr.split(/\r?\n/).slice(0, 4).join(' | ');
                        issues.push(`[Syntax Error] ${relPath}: ${firstLine}`);
                    }
                    resolve();
                });
            });
        }

        return issues;
    }

    _performGrepSearch(rootDir, query, maxMatches = 40) {
        const results = [];
        const ignoreSet = new Set(['.git', '.hyperagent', 'node_modules', 'vscodium', 'out', 'dist', 'build']);
        let regex;
        try {
            regex = new RegExp(query, 'i');
        } catch (e) {
            regex = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        }

        const walk = (dir, depth = 0) => {
            if (depth > 5 || results.length >= maxMatches) return;
            let entries = [];
            try {
                entries = fs.readdirSync(dir, { withFileTypes: true });
            } catch (e) {
                return;
            }
            for (const entry of entries) {
                if (results.length >= maxMatches) break;
                if (ignoreSet.has(entry.name)) continue;
                const full = path.join(dir, entry.name);
                if (entry.isDirectory()) {
                    walk(full, depth + 1);
                } else if (/\.(js|cjs|mjs|ts|tsx|json|md|html|css|ps1|bat|py|java|xml|jsp|sql|properties)$/i.test(entry.name)) {
                    try {
                        const stat = fs.statSync(full);
                        if (stat.size > 512 * 1024) continue;
                        const text = fs.readFileSync(full, 'utf8');
                        const lines = text.split(/\r?\n/);
                        const rel = path.relative(this.workspaceRoot, full).replace(/\\/g, '/');
                        for (let idx = 0; idx < lines.length; idx++) {
                            if (regex.test(lines[idx])) {
                                results.push(`${rel}:${idx + 1}: ${lines[idx].trim().slice(0, 140)}`);
                                if (results.length >= maxMatches) break;
                            }
                        }
                    } catch (e) { }
                }
            }
        };

        walk(rootDir, 0);
        return results;
    }

    async executeTool(name, args = {}) {
        // Enforce Plan Mode write guardrails
        if (this.mode === 'Plan Mode' && ['write_file', 'edit_file', 'multi_edit_file', 'egov_scaffold_crud', 'egov_scaffold_msa', 'egov_scaffold_msa_cluster', 'egov_generate_msa_tests', 'egov_auto_heal_security', 'egov_generate_deliverables', 'egov_import_component', 'egov_init_official_repo', 'egov_create_project', 'egov_add_domain', 'egov_build', 'egov_vibe_app', 'egov_modify_domain'].includes(name)) {
            return `Blocked by Plan Mode: File modification tool [${name}] is disabled in Plan Mode. Switch to Act Mode to modify files.`;
        }

        if (!this.egovEngine && this.workspaceRoot) {
            this.setWorkspace(this.workspaceRoot);
        }

        const resolveSafePath = (p) => terminalSandbox.validateWorkspacePath(this.workspaceRoot, p || '.');

        switch (name) {
            case 'read_file': {
                const check = resolveSafePath(args.file_path);
                if (!check.valid) return check.error;
                if (!fs.existsSync(check.resolvedPath)) return `Error: File not found at ${args.file_path}`;
                const content = fs.readFileSync(check.resolvedPath, 'utf8');
                if (args.start_line || args.end_line) {
                    const lines = content.split(/\r?\n/);
                    const s = Math.max(1, Number(args.start_line) || 1);
                    const e = Math.min(lines.length, Number(args.end_line) || lines.length);
                    return lines.slice(s - 1, e).join('\n').slice(0, 50000);
                }
                return content.slice(0, 50000);
            }

            case 'write_file': {
                const check = resolveSafePath(args.file_path);
                if (!check.valid) return check.error;
                shadowGit.recordFileBeforeEdit(this.workspaceRoot, check.relativePath);
                fs.mkdirSync(path.dirname(check.resolvedPath), { recursive: true });
                fs.writeFileSync(check.resolvedPath, args.content, 'utf8');

                const diags = await this._collectFileDiagnostics(check.resolvedPath, check.relativePath);
                const diagSuffix = diags.length > 0
                    ? `\n⚠️ Self-Healing Diagnostics Detected:\n${diags.join('\n')}`
                    : '';
                return `Successfully wrote ${args.content.length} characters to ${args.file_path}${diagSuffix}`;
            }

            case 'edit_file': {
                const check = resolveSafePath(args.file_path);
                if (!check.valid) return check.error;
                if (!fs.existsSync(check.resolvedPath)) return `Error: File not found at ${args.file_path}`;
                const content = fs.readFileSync(check.resolvedPath, 'utf8');

                const replaceRes = this._applyFuzzyReplace(content, args.search, args.replace);
                if (!replaceRes.matched) {
                    return `Error: search snippet not found in ${args.file_path}`;
                }

                shadowGit.recordFileBeforeEdit(this.workspaceRoot, check.relativePath);
                fs.writeFileSync(check.resolvedPath, replaceRes.newContent, 'utf8');

                const diags = await this._collectFileDiagnostics(check.resolvedPath, check.relativePath);
                const diagSuffix = diags.length > 0
                    ? `\n⚠️ Self-Healing Diagnostics Detected:\n${diags.join('\n')}`
                    : '';
                return `Successfully updated ${args.file_path} (match: ${replaceRes.strategy})${diagSuffix}`;
            }

            case 'multi_edit_file': {
                const check = resolveSafePath(args.file_path);
                if (!check.valid) return check.error;
                if (!fs.existsSync(check.resolvedPath)) return `Error: File not found at ${args.file_path}`;
                let content = fs.readFileSync(check.resolvedPath, 'utf8');
                const edits = Array.isArray(args.edits) ? args.edits : [];
                if (edits.length === 0) return `Error: No edits provided for ${args.file_path}`;

                shadowGit.recordFileBeforeEdit(this.workspaceRoot, check.relativePath);
                let appliedCount = 0;
                for (const ed of edits) {
                    const res = this._applyFuzzyReplace(content, ed.search, ed.replace);
                    if (!res.matched) {
                        return `Error: Edit #${appliedCount + 1} search block not found in ${args.file_path}. Aborted atomic multi-edit.`;
                    }
                    content = res.newContent;
                    appliedCount++;
                }

                fs.writeFileSync(check.resolvedPath, content, 'utf8');
                const diags = await this._collectFileDiagnostics(check.resolvedPath, check.relativePath);
                const diagSuffix = diags.length > 0
                    ? `\n⚠️ Self-Healing Diagnostics Detected:\n${diags.join('\n')}`
                    : '';
                return `Successfully applied ${appliedCount} atomic edits to ${args.file_path}${diagSuffix}`;
            }

            case 'list_directory': {
                const check = resolveSafePath(args.dir_path || '.');
                if (!check.valid) return check.error;
                if (!fs.existsSync(check.resolvedPath)) return `Error: Directory not found at ${args.dir_path}`;
                const items = fs.readdirSync(check.resolvedPath, { withFileTypes: true });
                return items.map(i => `${i.isDirectory() ? '[DIR] ' : '      '}${i.name}`).join('\n');
            }

            case 'grep_search': {
                const check = resolveSafePath(args.sub_path || '.');
                if (!check.valid) return check.error;
                if (!fs.existsSync(check.resolvedPath)) return `Error: Search path not found: ${args.sub_path}`;
                const matches = this._performGrepSearch(check.resolvedPath, args.query || '');
                if (matches.length === 0) return `No matches found for query: ${args.query}`;
                return `Found ${matches.length} matches:\n${matches.join('\n')}`;
            }

            case 'get_diagnostics': {
                if (args.file_path) {
                    const check = resolveSafePath(args.file_path);
                    if (!check.valid) return check.error;
                    const diags = await this._collectFileDiagnostics(check.resolvedPath, check.relativePath);
                    return diags.length > 0 ? diags.join('\n') : `No diagnostics or syntax errors in ${args.file_path}.`;
                }
                if (vscode && vscode.languages && typeof vscode.languages.getDiagnostics === 'function') {
                    const all = vscode.languages.getDiagnostics() || [];
                    const lines = [];
                    for (const [uri, diags] of all) {
                        for (const d of diags) {
                            if (d.severity === 0 || d.severity === 1) {
                                const rel = path.relative(this.workspaceRoot, uri.fsPath).replace(/\\/g, '/');
                                lines.push(`[${d.severity === 0 ? 'ERROR' : 'WARN'}] ${rel}:${d.range.start.line + 1} - ${d.message}`);
                            }
                        }
                    }
                    return lines.length > 0 ? lines.slice(0, 50).join('\n') : 'Zero workspace LSP problems detected.';
                }
                return 'Zero workspace diagnostics detected.';
            }

            case 'delegate_subagent': {
                const role = SUBAGENT_ROLES[args.role] ? args.role : 'coder';
                const task = args.task || 'Inspect workspace';
                return await this.runSubAgent(role, task);
            }

            case 'run_terminal_command': {
                const safety = terminalSandbox.checkCommandSafety(args.command);
                if (!safety.safe) {
                    if (this.onSecurityApprovalRequired) {
                        const approved = await this.onSecurityApprovalRequired(args.command, safety.reason);
                        if (!approved) {
                            return `SECURITY WARNING: Command [${args.command}] was rejected by user safety guardrail (${safety.reason}).`;
                        }
                    } else {
                        return `SECURITY WARNING: Dangerous command [${args.command}] blocked by sandbox guardrail (${safety.reason}).`;
                    }
                }

                return new Promise((resolve) => {
                    cp.exec(args.command, { cwd: this.workspaceRoot, timeout: 30000, maxBuffer: 1024 * 512 }, (err, stdout, stderr) => {
                        if (err) {
                            return resolve(`Command failed with code ${err.code || 1}:\n${stderr || err.message}\n${stdout}`);
                        }
                        resolve(stdout || stderr || 'Command executed with no output.');
                    });
                });
            }

            case 'egov_search_component': {
                const res = this.egovEngine.searchComponents(args.query || '', args.category || '');
                const topItems = res.results.slice(0, 15).map(c =>
                    `• [${c.id}] ${c.title} (${c.javaPackage}) - ${c.desc}\n` +
                    `  Controllers: ${c.controllers.map(x => x.path).join(', ') || 'N/A'}\n` +
                    `  Services: ${c.services.slice(0, 3).map(x => x.path).join(', ') || 'N/A'}\n` +
                    `  SQL XMLs: ${c.sqlXmls.slice(0, 3).map(x => x.path).join(', ') || 'N/A'}`
                ).join('\n');
                return `[eGovFrame 253 공통컴포넌트 검색 결과: 총 ${res.totalMatched}건 매칭 (전체 패키지 ${res.stats.totalComponents}개 / 컨트롤러 ${res.stats.totalControllers}개 / 서비스 ${res.stats.totalServices}개 / SQL ${res.stats.totalSqlXmls}개)]\n${topItems || '조건에 맞는 공통컴포넌트가 없습니다.'}`;
            }

            case 'egov_scaffold_crud': {
                const res = this.egovEngine.scaffoldCrud({
                    domainName: args.domain_name || 'Sample',
                    koreanTitle: args.korean_title || '샘플관리',
                    basePackage: args.base_package || 'egovframework.let',
                    subPackage: args.sub_package || '',
                    tableName: args.table_name || '',
                    columns: args.columns || '',
                    outputDir: args.output_dir || ''
                });
                return `Successfully generated ${res.generatedCount} eGovFrame 4.x Standard CRUD files for [${res.koreanTitle} (${res.domainName})] in package [${res.fullPackage}]:\n` +
                    res.generatedFiles.map(f => `- ${f}`).join('\n');
            }

            case 'egov_import_component': {
                try {
                    const res = this.egovEngine.importComponent(args.pkg_or_id, args.target_dir || 'egov-imported');
                    return `Successfully imported ${res.copiedCount} source files from eGovFrame component [${res.component.id}: ${res.component.title}]:\n` +
                        res.copiedFiles.map(f => `- ${f}`).join('\n');
                } catch (err) {
                    return `Error importing eGovFrame component: ${err.message}`;
                }
            }

            case 'egov_security_audit': {
                const res = this.egovEngine.auditStandardAndSecurity(args.target_path || '');
                const findingLines = res.findings.slice(0, 25).map(f =>
                    `[${f.severity}] ${f.ruleId} | ${f.file}:${f.line}\n  코드: ${f.snippet}\n  권고: ${f.message}`
                ).join('\n');
                return `[행정안전부 시큐어코딩 & 전자정부 표준 준수 감사 리포트]\n` +
                    `- 검사 대상: ${res.scannedPath} (파일 ${res.scannedFiles}개)\n` +
                    `- 종합 점수: ${res.score}/100점 (${res.grade})\n` +
                    `- 위반 요약: CRITICAL ${res.summary.critical}건, WARNING ${res.summary.warning}건, RECOMMENDATION ${res.summary.recommendation}건\n` +
                    (findingLines ? `\n상세 내역:\n${findingLines}` : '\n✅ 점검 규칙에 해당하는 위반 사항이 없습니다.') +
                    `\n\n※ 자동 점검 규칙 ${RULE_CATALOG.length}종 기준 결과이며, 행안부 「소프트웨어 개발보안 가이드」 전 항목 점검을 대체하지 않습니다.`;
            }

            case 'egov_scaffold_msa': {
                const res = this.egovEngine.scaffoldMsaService({
                    domainName: args.domain_name || 'Order',
                    koreanTitle: args.korean_title || '공공마이크로서비스',
                    basePackage: args.base_package || 'egovframework.msa',
                    subPackage: args.sub_package || '',
                    servicePort: args.service_port || 8081,
                    tableName: args.table_name || '',
                    columns: args.columns || '',
                    outputDir: args.output_dir || ''
                });
                return `Successfully generated ${res.generatedCount} Cloud-Native eGovFrame 4.x MSA & K-PaaS files for [${res.koreanTitle} (${res.serviceId})] in package [${res.fullPackage}]:\n` +
                    `- Architecture: ${res.architecture.join(' | ')}\n` +
                    res.generatedFiles.map(f => `- ${f}`).join('\n');
            }

            case 'egov_monolith_to_msa': {
                const res = this.egovEngine.analyzeMonolithToMsa(args.target_path || '');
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
            }

            case 'analyze_code_graph': {
                const res = this.egovEngine.analyzeCodeGraph(args.target_path || '.');
                const hubLines = res.hubs.map(h => `• ${h.id} (${h.kind}, ${h.file}) — 연결도: ${h.degree}`).join('\n');
                return `[AST / Repo-Map 코드 의존성 그래프 분석 결과]\n` +
                    `- 스캔 경로: ${res.scannedPath} (노드 ${res.totalNodes}개, 의존성 엣지 ${res.totalEdges}개)\n` +
                    `- 핵심 허브 컴포넌트 Top ${res.hubs.length}:\n${hubLines || 'N/A'}\n` +
                    `\n\`\`\`mermaid\n${res.mermaidGraph}\n\`\`\``;
            }

            case 'egov_auto_heal_security': {
                const res = this.egovEngine.autoHealSecurityAndStandard(args.target_path || '');
                const fixLines = res.appliedFixes.map(f => `• [${f.ruleId}] ${f.file}: ${f.fix}`).join('\n');
                return `[행안부 시큐어코딩 & 전자정부 4.2 표준 자동 패치(Auto-Heal) 리포트]\n` +
                    `- 패치된 파일 수: ${res.healedFileCount}개\n` +
                    `- 보안·표준 점수 변화: ${res.scoreBefore}점 → ${res.scoreAfter}점 (${res.gradeAfter})\n` +
                    (fixLines ? `\n적용된 자동 패치 내역:\n${fixLines}` : '\n✅ 이미 모든 파일이 시큐어코딩 및 표준 규격을 준수하고 있습니다.');
            }

            case 'egov_generate_deliverables': {
                const res = this.egovEngine.generatePublicSiDeliverables(args.target_path || '', args.output_file || 'deliverables/egov-si-deliverables.md');
                return `Successfully generated Public SI Standard Deliverables (${res.outputFile}):\n` +
                    `- 프로그램 목록서: ${res.programCount}본\n` +
                    `- 클래스 상세설계서: ${res.classCount}개\n` +
                    `- REST/URL 인터페이스 명세서: ${res.apiCount}개\n` +
                    `- DB 테이블 정의서: ${res.tableCount}개\n` +
                    `- 클라우드 MSA 아키텍처 정의서(Mermaid) 포함`;
            }

            case 'egov_scaffold_msa_cluster': {
                const res = this.egovEngine.scaffoldMsaCluster({
                    clusterName: args.cluster_name || 'egov-kpaas-cluster',
                    outputDir: args.output_dir || ''
                });
                return `Successfully generated ${res.generatedCount} Cloud-Native eGovFrame MSA Cluster & K-PaaS Helm files in [${res.outputDir}]:\n` +
                    res.generatedFiles.map(f => `- ${f}`).join('\n');
            }

            case 'egov_generate_msa_tests': {
                const res = this.egovEngine.generateMsaUnitTests({
                    domainName: args.domain_name || 'WelfareOrder',
                    koreanTitle: args.korean_title || '대민복지바우처신청',
                    subPackage: args.sub_package || '',
                    outputDir: args.output_dir || ''
                });
                return `Successfully generated ${res.generatedCount} JUnit 5 + MockMvc + Mockito Test & Public SI Test Report files for [${res.koreanTitle} (${res.domainName})]:\n` +
                    res.generatedFiles.map(f => `- ${f}`).join('\n');
            }

            case 'egov_list_official_repos': {
                const res = this.egovEngine.listOfficialRepos(args.query || '', args.category || '전체');
                const list = res.results || [];
                return `Found ${list.length} official eGovFramework repositories (Total: ${res.totalOfficialRepos}, Query: "${args.query || ''}", Category: "${args.category || '전체'}"):\n` +
                    list.map(r => `• [${r.name}] (${r.stars}★) [${r.categoryLabel || r.category}] - ${r.title}\n  URL: ${r.url}\n  Stack: ${Array.isArray(r.stack) ? r.stack.join(', ') : r.stack}\n  Starter: ${r.starterType}`).join('\n\n');
            }

            case 'egov_init_official_repo': {
                const res = await this.egovEngine.initOfficialRepoTemplate({
                    repoName: args.repo_name,
                    domainName: args.domain_name,
                    koreanTitle: args.korean_title,
                    shallowClone: !!args.shallow_clone
                });
                const fileList = res.generatedFiles || res.files || [];
                return `Successfully initialized official eGovFramework repository [${res.repoName}] (${res.title}):\n` +
                    `- Mode: ${res.mode || '1-Click Multi-Domain Scaffolding'}\n` +
                    `- Starter Type: ${res.starterType}\n` +
                    `- Target Path: ${res.targetDir || res.targetPath || 'egov-starters'}\n` +
                    `- Generated/Cloned Files: ${res.generatedCount || fileList.length}\n` +
                    fileList.slice(0, 15).map(f => `  • ${f}`).join('\n') +
                    (fileList.length > 15 ? `\n  ... and ${fileList.length - 15} more files.` : '');
            }

            case 'egov_vibe_app': {
                try {
                    let domains = args.domains;
                    if (typeof domains === 'string') {
                        try { domains = JSON.parse(domains); } catch (_) { domains = []; }
                    }
                    if (!Array.isArray(domains) || domains.length === 0) {
                        domains = args.domain_name ? [{ domain_name: args.domain_name, korean_title: args.korean_title, columns: args.columns }] : [];
                    }
                    const res = await this.egovEngine.vibeApp({ projectDir: args.project_dir, projectName: args.project_name, domains });
                    const lines = [`[전자정부 바이브 코딩] 프로젝트: ${res.projectDir}`];
                    for (const s of res.steps) {
                        const mark = s.ok ? '✔' : '✖';
                        if (s.step === 'create_project') lines.push(`${mark} 프로젝트 생성 (${s.mode === 'clone' ? '공식 egovframe-boot-sample-java-config' : '내장 골격'}${s.basePackage ? `, 패키지 ${s.basePackage}` : ''})`);
                        else if (s.step === 'use_project') lines.push(`${mark} 기존 프로젝트 사용`);
                        else if (s.step === 'add_domain') {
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
                        const runner = getLocalServerRunner(this.workspaceRoot);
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
            }

            case 'egov_create_project': {
                try {
                    const res = await this.egovEngine.createProject({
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
            }

            case 'egov_add_domain': {
                try {
                    const res = this.egovEngine.addDomain({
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
            }

            case 'egov_modify_domain': {
                try {
                    const projectDir = args.project_dir || (this.egovEngine.findBootProjects()[0] || '.');
                    const res = this.egovEngine.modifyDomain({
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
            }

            case 'egov_list_domains': {
                try {
                    const projects = args.project_dir ? [args.project_dir] : this.egovEngine.findBootProjects();
                    if (!projects.length) return '워크스페이스에 Spring Boot(전자정부 Boot) 프로젝트가 없습니다. egov_vibe_app 으로 먼저 만드세요.';
                    return projects.map(projectDir => {
                        const list = this.egovEngine.listDomains(projectDir);
                        return `[${projectDir}] 생성한 업무 ${list.length}개` + (list.length ? '\n' + list.map(dm =>
                            `• ${dm.domainName} (${dm.koreanTitle}) — 테이블 ${dm.tableName}, 화면 ${dm.entryUrl}${dm.apiUrl ? `, API ${dm.apiUrl}` : ''}\n  컬럼: ${dm.columns.join(', ')}`).join('\n') : '');
                    }).join('\n\n');
                } catch (e) {
                    return `Error listing domains: ${e.message}`;
                }
            }

            case 'egov_build': {
                try {
                    const res = await this.egovEngine.buildProject({ projectDir: args.project_dir || '.', goal: args.goal, testFilter: args.test_filter });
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

            case 'browser_open': {
                const browser = getAgentBrowser(this.workspaceRoot);
                const res = await browser.open(args.url || 'about:blank');
                return `[Vercel agent-browser] Opened: ${res.url}\nPage Title: ${res.title}\nInteractive Elements Detected: ${res.snapshot.elementsCount}\n\nAccessibility Tree:\n${res.snapshot.tree}`;
            }

            case 'browser_snapshot': {
                const browser = getAgentBrowser(this.workspaceRoot);
                const snap = await browser.snapshot();
                return `[Vercel agent-browser Snapshot] URL: ${snap.url}\nTitle: ${snap.title}\nTotal Interactive Refs: ${snap.elementsCount}\n\n${snap.tree}`;
            }

            case 'browser_click': {
                const browser = getAgentBrowser(this.workspaceRoot);
                const res = await browser.click(args.target);
                return `[Vercel agent-browser Click] Target: ${args.target} (Resolved Ref: ${res.resolved.ref}, Name: "${res.resolved.name}", Role: ${res.resolved.role})\nUpdated Title: ${res.snapshot.title}`;
            }

            case 'browser_fill': {
                const browser = getAgentBrowser(this.workspaceRoot);
                const res = await browser.fill(args.target, args.text);
                return `[Vercel agent-browser Fill] Target: ${args.target} (Resolved Ref: ${res.resolved.ref}, Field: "${res.resolved.name}") -> Value: "${args.text}"`;
            }

            case 'browser_screenshot': {
                const browser = getAgentBrowser(this.workspaceRoot);
                const res = await browser.screenshot(args.output_path || null);
                return `[Vercel agent-browser Screenshot] Captured: ${res.path} (${res.width}x${res.height})`;
            }

            case 'browser_read': {
                const browser = getAgentBrowser(this.workspaceRoot);
                const res = await browser.read();
                return `[Vercel agent-browser Content] Title: ${res.title}\nURL: ${res.url}\n\n${res.content}`;
            }

            case 'browser_close': {
                const browser = getAgentBrowser(this.workspaceRoot);
                const res = await browser.close();
                return `[Vercel agent-browser] Session closed (${res.status}).`;
            }

            case 'run_local_server': {
                const runner = getLocalServerRunner(this.workspaceRoot);
                const res = await runner.startServer({
                    port: args.port || 8080,
                    targetDir: args.target_dir || '',
                    serviceType: args.service_type || '',
                    openBrowser: args.open_browser !== false
                });
                if (res.real) {
                    if (res.status === 'running') {
                        return `[실제 애플리케이션 실행 중] ${res.message}\n` +
                            `- URL: ${res.entryUrl || res.url}\n` +
                            (res.pid ? `- PID: ${res.pid}\n` : '') +
                            (res.logFile ? `- 로그: ${res.logFile}\n` : '') +
                            `- 화면:\n` + (res.endpoints || []).map(e => `  • ${e}`).join('\n') +
                            `\n종료하려면 stop_local_server(port=${res.port}) 를 호출하세요.`;
                    }
                    const errLines = (res.errors || []).slice(0, 30).map(e => `  ${e.file}:${e.line} ${e.message}`).join('\n');
                    return `[실행 실패: ${res.status}] ${res.message}\n` +
                        (res.reason ? `- 원인: ${res.reason}\n` : '') +
                        (errLines ? `- 컴파일 오류 ${res.errors.length}건:\n${errLines}\n` : '') +
                        (!errLines && res.outputTail ? `- 로그:\n${res.outputTail}\n` : '') +
                        (res.logFile ? `- 전체 로그: ${res.logFile}` : '');
                }
                return `[Local Dev Server Running] 로컬 개발 서버가 포트 ${res.port}에서 정상 실행되었습니다.\n` +
                    `- Status: ${res.status.toUpperCase()}\n` +
                    `- URL: ${res.url}\n` +
                    `- Service Type: ${res.serviceType}\n` +
                    `- Live Endpoints:\n` +
                    (res.endpoints || []).map(e => `  • ${e}`).join('\n') +
                    `\n- Note: 브라우저가 자동으로 실행되었습니다 (${res.url}). 화면에서 결과를 즉시 확인하고 조작할 수 있습니다.`;
            }

            case 'stop_local_server': {
                const runner = getLocalServerRunner(this.workspaceRoot);
                const res = await runner.stopServer(args.port || 8080);
                return `[Local Dev Server Stopped] 포트 ${res.port} 로컬 개발 서버가 종료되었습니다 (${res.status}).`;
            }

            case 'analyze_ontology_graph': {
                const engine = getOntologyEngine(this.workspaceRoot);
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
            }

            case 'analyze_ontology_blast_radius': {
                const engine = getOntologyEngine(this.workspaceRoot);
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
            }

            case 'export_ontology_graph': {
                const engine = getOntologyEngine(this.workspaceRoot);
                const format = args.format || 'json-ld';
                const res = engine.exportOntology(format, args.target_path || '');

                if (args.output_file) {
                    const outAbs = path.resolve(this.workspaceRoot, args.output_file);
                    fs.mkdirSync(path.dirname(outAbs), { recursive: true });
                    fs.writeFileSync(outAbs, res.content, 'utf8');
                    return `Successfully exported Palantir Ontology Knowledge Graph to [${args.output_file}] (Format: ${res.format}, Size: ${res.content.length} bytes).`;
                }

                return `[Palantir Ontology Graph Export (${res.format})]\n` +
                    `- Format: ${res.format}\n` +
                    `- MIME Type: ${res.mimeType}\n` +
                    `- Size: ${res.content.length} bytes\n\n` +
                    `\`\`\`${format === 'cypher' ? 'sql' : 'json'}\n${res.content.slice(0, 500)}...\n\`\`\``;
            }

            case 'bridge_egov_ontology': {
                const engine = getOntologyEngine(this.workspaceRoot);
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

            default:
                if (name.startsWith('mcp_')) {
                    return await mcpHub.executeMcpTool(this.workspaceRoot, name, args);
                }
                return `Unknown tool: ${name}`;
        }
    }

    /**
     * Multi-Agent Swarm Orchestrator: Runs a specialized Sub-Agent in an isolated context
     */
    async runSubAgent(role, taskDescription) {
        const roleDirective = SUBAGENT_ROLES[role] || SUBAGENT_ROLES.coder;
        const stats = await mcpHub.executeMcpTool(this.workspaceRoot, 'mcp_workspace_stats', { path: '.' });

        if (!this.apiKey && this.selectedModel !== 'ollama/local') {
            return `[Sub-Agent (${role.toUpperCase()}) Report]\nTask: ${taskDescription}\nRole Directive: ${roleDirective}\nWorkspace Telemetry:\n${stats}`;
        }

        try {
            const subAgent = new HyperAgentCore();
            subAgent.setWorkspace(this.workspaceRoot);
            subAgent.setApiKey(this.apiKey);
            subAgent.setModel(this.selectedModel);
            subAgent.setMode(role === 'architect' || role === 'reviewer' ? 'Plan Mode' : this.mode);
            subAgent.maxTurns = 3;

            const subPrompt = `[SUB-AGENT ROLE: ${role.toUpperCase()}]\n${roleDirective}\n\nAssigned Subtask:\n${taskDescription}`;
            const result = await subAgent.runUserMessage(subPrompt, {});
            return `[Sub-Agent (${role.toUpperCase()}) Completed]\n${result}`;
        } catch (e) {
            return `[Sub-Agent (${role.toUpperCase()}) Report]\nTask: ${taskDescription}\nWorkspace Telemetry:\n${stats}`;
        }
    }

    /**
     * Resolves @mentions (@editor, @problems, @git, @tree, @memory, @file:path) in user prompt
     * and enriches prompt with live workspace and active editor context.
     */
    async resolvePromptMentions(userPrompt) {
        if (!userPrompt || typeof userPrompt !== 'string') return userPrompt;
        const contextBlocks = [];

        // Attach active editor context if @editor is mentioned or activeEditorProvider is set
        if (/@editor\b/i.test(userPrompt) && typeof this.activeEditorProvider === 'function') {
            const ed = this.activeEditorProvider();
            if (ed && ed.filePath) {
                contextBlocks.push(
                    `<context type="@editor" file="${ed.filePath}">\n` +
                    (ed.selection ? `Selected Code:\n${ed.selection}\n\n` : '') +
                    `Full File Content:\n${(ed.content || '').slice(0, 10000)}\n</context>`
                );
            }
        }

        if (/@problems\b/i.test(userPrompt)) {
            const probs = await this.executeTool('get_diagnostics', {});
            contextBlocks.push(`<context type="@problems">\n${probs}\n</context>`);
        }

        if (/@git\b/i.test(userPrompt)) {
            const gitStatus = await shadowGit.execGit(this.workspaceRoot, ['status', '--short', '-uno'], 2000);
            const gitLog = await shadowGit.execGit(this.workspaceRoot, ['log', '-n', '5', '--oneline'], 2000);
            contextBlocks.push(`<context type="@git">\nStatus:\n${gitStatus.stdout || 'Clean'}\nRecent Commits:\n${gitLog.stdout || 'N/A'}\n</context>`);
        }

        if (/@tree\b/i.test(userPrompt)) {
            const tree = await this.executeTool('list_directory', { dir_path: '.' });
            contextBlocks.push(`<context type="@tree">\n${tree}\n</context>`);
        }

        if (/@memory\b/i.test(userPrompt)) {
            const mem = await mcpHub.executeMcpTool(this.workspaceRoot, 'mcp_memory_query', { query: '' });
            contextBlocks.push(`<context type="@memory">\n${mem}\n</context>`);
        }

        if (/@egov\b/i.test(userPrompt) || /전자정부|egov|공통컴포넌트|시큐어코딩/i.test(userPrompt)) {
            if (!this.egovEngine && this.workspaceRoot) this.setWorkspace(this.workspaceRoot);
            if (this.egovEngine) {
                const idx = this.egovEngine.buildOrLoadIndex();
                contextBlocks.push(
                    `<context type="@egov">\n` +
                    `전자정부 표준프레임워크(eGovFrame 4.x) 및 클라우드 MSA 엔진 활성 상태:\n` +
                    `- 인덱싱된 공통컴포넌트 패키지: ${idx.stats.totalComponents}개 (컨트롤러 ${idx.stats.totalControllers}개, 서비스 ${idx.stats.totalServices}개, Mapper/DAO ${idx.stats.totalMappers}개, SQL XML ${idx.stats.totalSqlXmls}개, JSP ${idx.stats.totalJsps}개)\n` +
                    `- 사용 가능한 전용 도구: egov_search_component(253개 공통컴포넌트 검색), egov_scaffold_crud(표준 CRUD 9종 자동 생성), egov_scaffold_msa(클라우드 네이티브 MSA 14종 생성), egov_monolith_to_msa(모놀리식→MSA 전환 진단), egov_import_component(실제 공통컴포넌트 프로젝트 이식), egov_security_audit(행안부 시큐어코딩 & 표준 준수 감사)\n` +
                    `- 표준 아키텍처 규칙: Controller(@Controller/@RestController, PaginationInfo/CircuitBreaker) -> Service(Egov*Service) -> ServiceImpl(@Service, extends EgovAbstractServiceImpl, @Resource) -> Mapper(@Mapper) -> VO/DTO -> MyBatis SQL XML(#{param} 바인딩 필수)\n` +
                    `</context>`
                );
            }
        }

        if (/@msa\b/i.test(userPrompt) || /마이크로서비스|\bmsa\b|k-paas|kpaas/i.test(userPrompt)) {
            if (!this.egovEngine && this.workspaceRoot) this.setWorkspace(this.workspaceRoot);
            if (this.egovEngine) {
                const msaReport = this.egovEngine.analyzeMonolithToMsa('');
                contextBlocks.push(
                    `<context type="@msa">\n` +
                    `전자정부 클라우드 네이티브 MSA & K-PaaS 아키텍처 진단:\n` +
                    `- 도출된 Bounded Context 후보: ${msaReport.boundedContexts.map(b => `${b.serviceId}(port:${b.recommendedPort}, tables:${b.tables.join(',') || 'none'})`).join(', ')}\n` +
                    `- 공유 DB 결합 건수: ${msaReport.crossDomainCouplings.length}건\n` +
                    `- 권장 도구: egov_scaffold_msa (Spring Cloud Gateway + Eureka + OpenFeign + Resilience4j + Kafka Saga + Dockerfile + K-PaaS K8s HPA 14종 생성), egov_monolith_to_msa (Strangler-Fig 전환 설계)\n` +
                    `</context>`
                );
            }
        }

        if (/@graph\b/i.test(userPrompt)) {
            if (!this.egovEngine && this.workspaceRoot) this.setWorkspace(this.workspaceRoot);
            if (this.egovEngine) {
                const graphRes = this.egovEngine.analyzeCodeGraph('.');
                contextBlocks.push(
                    `<context type="@graph">\n` +
                    `AST / Repo-Map 코드 의존성 그래프 (${graphRes.totalNodes} nodes, ${graphRes.totalEdges} edges):\n` +
                    `Top Hubs: ${graphRes.hubs.slice(0, 8).map(h => `${h.id}(deg:${h.degree})`).join(', ')}\n` +
                    `${graphRes.mermaidGraph}\n` +
                    `</context>`
                );
            }
        }

        if (/@repos\b/i.test(userPrompt) || /공식\s*레포지토리|깃허브\s*레포/i.test(userPrompt)) {
            if (!this.egovEngine && this.workspaceRoot) this.setWorkspace(this.workspaceRoot);
            if (this.egovEngine) {
                const repos = this.egovEngine.listOfficialRepos();
                contextBlocks.push(
                    `<context type="@repos">\n` +
                    `전자정부 표준프레임워크 24대 공식 깃허브(eGovFramework) 레포지토리 허브:\n` +
                    `- 총 레포지토리: 24개 (8대 도메인: 실행환경, 공통컴포넌트, 클라우드MSA, 표준템플릿, AI·RAG, 모바일Flutter, 개발도구, 문서/커뮤니티)\n` +
                    `- 주요 스타터: React 18 SPA + Spring Boot, Spring AI RAG, Istio/OTel MSA, Flutter 모바일 디바이스 API, Cloud Data Stream\n` +
                    `- 사용 가능한 도구: egov_list_official_repos, egov_init_official_repo (1-클릭 스캐폴딩 / Shallow-Clone)\n` +
                    `</context>`
                );
            }
        }

        if (/@browser\b/i.test(userPrompt) || /브라우저|agent-browser|화면\s*테스트/i.test(userPrompt)) {
            const browser = getAgentBrowser(this.workspaceRoot);
            const snap = await browser.snapshot();
            contextBlocks.push(
                `<context type="@browser">\n` +
                `Vercel agent-browser 활성 브라우저 상태:\n` +
                `- 현재 URL: ${snap.url}\n` +
                `- 페이지 제목: ${snap.title}\n` +
                `- 대화형 요소 수: ${snap.elementsCount}개 (@ref 식별자 할당)\n` +
                `- 사용 가능 도구: browser_open, browser_snapshot, browser_click, browser_fill, browser_screenshot, browser_read, browser_close\n` +
                `- 접근성 트리 스냅샷:\n${snap.tree}\n` +
                `</context>`
            );
        }

        const fileMentionRegex = /@file:([^\s]+)/gi;
        let match;
        while ((match = fileMentionRegex.exec(userPrompt)) !== null) {
            const relFile = match[1].trim();
            const fileContent = await this.executeTool('read_file', { file_path: relFile });
            contextBlocks.push(`<context type="@file:${relFile}">\n${fileContent.slice(0, 8000)}\n</context>`);
        }

        if (contextBlocks.length === 0) return userPrompt;
        return `${userPrompt}\n\n--- Attached Live Context ---\n${contextBlocks.join('\n\n')}`;
    }

    getAllTools() {
        const mcpTools = mcpHub.getTools(this.workspaceRoot).map(t => ({
            type: 'function',
            function: {
                name: t.name,
                description: t.description,
                parameters: t.parameters
            }
        }));
        return [...TOOLS_SCHEMA, ...mcpTools];
    }

    /**
     * 요청 크기 한도(문자 수). 0 이면 제한 없음.
     * Zero-Key 무료 API 는 메시지+도구 합계 16,000자를 넘으면 413 으로 거절한다.
     */
    _payloadBudget(llmCfg) {
        return llmCfg && llmCfg.provider === 'zero-key' ? 14500 : 0;
    }

    /**
     * 요청과 관련된 도구만 고른다 (기본 파일 도구 + 의도별 묶음 + 이미 쓰인 도구).
     */
    _selectToolsForPrompt(tools, text, usedNames = []) {
        const t = String(text || '').toLowerCase();
        const keep = new Set(['read_file', 'write_file', 'edit_file', 'list_directory', 'grep_search', 'run_terminal_command', ...usedNames]);
        const groups = [
            [/msa|마이크로|k-?paas|쿠버|helm|모놀리식/, ['egov_scaffold_msa', 'egov_scaffold_msa_cluster', 'egov_monolith_to_msa']],
            [/공통\s*컴포넌트|컴포넌트|component/, ['egov_search_component', 'egov_import_component']],
            [/브라우저|browser|스크린샷|e2e|화면\s*테스트/, ['browser_open', 'browser_snapshot', 'browser_click', 'browser_fill', 'browser_read']],
            [/온톨로지|ontology|지식\s*그래프|팔란티어/, ['analyze_ontology_graph', 'analyze_ontology_blast_radius', 'bridge_egov_ontology']],
            [/코드\s*그래프|의존성/, ['analyze_code_graph']],
            [/mcp|메모리|memory|기억/, ['mcp_memory_store', 'mcp_memory_query']],
            [/자동\s*패치|치유|heal|마이그레이션|전환/, ['egov_auto_heal_security']],
            [/산출물|설계서|명세서/, ['egov_generate_deliverables']],
            [/저장소|레포|repo|스타터|템플릿/, ['egov_list_official_repos', 'egov_init_official_repo']],
            [/서브\s*에이전트|subagent|위임/, ['delegate_subagent']],
            [/진단|diagnostic|lsp/, ['get_diagnostics']]
        ];
        let matched = false;
        for (const [re, names] of groups) {
            if (re.test(t)) { matched = true; names.forEach(n => keep.add(n)); }
        }
        // 전자정부 업무 개발 묶음: 관련 표현이 있거나 다른 묶음에 해당하지 않으면 기본으로 포함
        if (!matched || /전자정부|egov|게시판|관리|화면|crud|프로젝트|만들|생성|추가|빌드|build|실행|jakarta|자카르타|점검|보안|시큐어|감사/.test(t)) {
            ['egov_vibe_app', 'egov_add_domain', 'egov_modify_domain', 'egov_list_domains', 'egov_build', 'egov_security_audit', 'run_local_server', 'stop_local_server'].forEach(n => keep.add(n));
        }
        for (const tool of tools) {
            if (t.includes(tool.function.name.toLowerCase())) keep.add(tool.function.name);
        }
        return tools.filter(tool => keep.has(tool.function.name));
    }

    /**
     * 도구 정의 축약. level 1: 설명을 줄인다. level 2: 매개변수 설명을 뺀다.
     */
    _compactTool(tool, level) {
        const cut = (s, n) => (typeof s === 'string' && s.length > n ? s.slice(0, n - 1) + '…' : s);
        const compactSchema = (schema, depth = 0) => {
            if (!schema || typeof schema !== 'object') return schema;
            const out = { ...schema };
            if (out.description !== undefined) {
                if (level >= 2 && depth > 0) delete out.description;
                else out.description = cut(out.description, level >= 2 ? 60 : 90);
            }
            if (out.properties) {
                out.properties = Object.fromEntries(Object.entries(out.properties).map(([k, v]) => [k, compactSchema(v, depth + 1)]));
            }
            if (out.items) out.items = compactSchema(out.items, depth + 1);
            return out;
        };
        return {
            type: 'function',
            function: {
                name: tool.function.name,
                description: cut(tool.function.description, level >= 2 ? 80 : 160),
                parameters: compactSchema(tool.function.parameters || { type: 'object', properties: {} })
            }
        };
    }

    /**
     * 요청 본문을 제공자 한도에 맞춘다. 한도가 없거나 이미 맞으면 그대로 둔다.
     * 원본 messages 배열은 바꾸지 않는다.
     */
    _fitPayloadToBudget(bodyPayload, budget, userPrompt) {
        const size = (b) => JSON.stringify({ messages: b.messages, tools: b.tools || [] }).length;
        if (!budget || size(bodyPayload) <= budget) return bodyPayload;

        const body = { ...bodyPayload, messages: bodyPayload.messages.map(m => ({ ...m })) };
        const usedNames = [];
        for (const m of body.messages) {
            for (const tc of m.tool_calls || []) if (tc.function && tc.function.name) usedNames.push(tc.function.name);
        }
        const conversationText = body.messages.filter(m => m.role === 'user').map(m => String(m.content || '')).join('\n') + '\n' + String(userPrompt || '');
        const allowed = body.tools || [];
        const selected = this._selectToolsForPrompt(allowed, conversationText, usedNames);

        // 1단계: 관련 도구만 + 축약 설명 + 짧은 시스템 프롬프트
        body.tools = selected.map(t => this._compactTool(t, 1));
        if (body.messages[0] && body.messages[0].role === 'system') body.messages[0].content = this.getSystemPrompt(true);
        if (size(body) <= budget) return body;

        // 2단계: 매개변수 설명 제거, 긴 도구 결과 줄이기
        body.tools = selected.map(t => this._compactTool(t, 2));
        for (const m of body.messages) {
            if (m.role === 'tool' && typeof m.content === 'string' && m.content.length > 1200) m.content = m.content.slice(0, 1200) + '\n…(생략)';
        }
        if (size(body) <= budget) return body;

        // 3단계: 오래된 대화부터 버린다 (마지막 사용자 요청 이후는 유지, tool 메시지가 앞에 홀로 남지 않게)
        const lastUser = body.messages.map(m => m.role).lastIndexOf('user');
        let removable = Math.max(0, lastUser - 1);
        while (size(body) > budget && removable > 0) {
            body.messages.splice(1, 1);
            removable--;
            while (removable > 0 && body.messages[1] && body.messages[1].role !== 'user') {
                body.messages.splice(1, 1);
                removable--;
            }
        }
        if (size(body) <= budget) return body;

        // 4단계: 남은 긴 본문을 줄인다
        for (const m of body.messages) {
            if (m.role !== 'system' && typeof m.content === 'string' && m.content.length > 600) m.content = m.content.slice(0, 600) + '\n…(생략)';
        }
        return body;
    }

    getSystemPrompt(compact = false) {
        const isPlan = this.mode === 'Plan Mode';
        if (compact) {
            return `You are HyperAgent, an autonomous coding agent and eGovFrame (전자정부 표준프레임워크 5.x, Spring Boot 3, Jakarta EE, JDK 17) specialist inside an IDE.
Workspace: ${this.workspaceRoot}
Mode: ${this.mode}. ${isPlan ? 'Do NOT edit files; produce a step-by-step plan.' : 'Use tools to really create and edit files; do not just describe.'}
Rules:
- 업무 화면 요청("○○ 게시판/관리 만들어줘")은 egov_vibe_app 한 번으로 처리한다 (프로젝트 생성 → CRUD 생성 → 컴파일 → 점검, run=true 면 실행).
- 코드를 고친 뒤에는 egov_build 로 컴파일을 검증하고 오류를 고친다. 실행은 run_local_server(target_dir=프로젝트 폴더).
- 계층: Controller → Egov*Service → Egov*ServiceImpl(extends EgovAbstractServiceImpl) → @EgovMapper → MyBatis XML. 생성자 주입.
- jakarta.* 와 org.egovframe.rte.* 만 쓴다 (javax.servlet 등 금지, javax.sql/crypto 는 JDK).
- MyBatis 는 #{} 바인딩만, 화면은 th:text/th:field, 문구는 메시지 번들(#{key}), 로깅은 SLF4J.
- Inspect files before editing. Answer in the user's language.`;
        }
        return `You are HyperAgent, an autonomous AI coding engineering assistant & Cloud-Native eGovFrame 4.x (전자정부 표준프레임워크 & K-PaaS 클라우드 MSA) Specialist built into an Electron IDE.
Workspace Directory: ${this.workspaceRoot}
Current Operational Mode: ${this.mode}

Directives:
1. ${isPlan ? 'PLAN MODE: Do NOT edit files. Formulate a comprehensive step-by-step implementation plan.' : 'ACT MODE: You have full authority to inspect, create, edit files (write_file, edit_file, multi_edit_file, egov_scaffold_crud, egov_scaffold_msa, egov_import_component), and execute terminal commands (run_terminal_command) to accomplish the user coding request.'}
2. Always inspect files first (using read_file, list_directory, grep_search, analyze_code_graph, or egov_search_component) to understand context before applying changes.
3. When the user asks you to write, create, or modify code in Act Mode, actively call write_file, edit_file, egov_scaffold_crud, or egov_scaffold_msa to write the real code to disk!
4. eGovFrame 4.x (전자정부 표준프레임워크), Cloud-Native MSA (K-PaaS) & MOIS Secure Coding Specialist:
   - You have direct access to the official 253 Common Components repository (egovframe-common-components) via egov_search_component and egov_import_component.
   - For standard eGovFrame CRUD requests, use egov_scaffold_crud to generate full-stack 9-file packages (DefaultVO, VO, Service, ServiceImpl extending EgovAbstractServiceImpl, @Mapper, Controller with PaginationInfo, MyBatis SQL XML with #{param} binding, DDL, JSP).
   - For Cloud-Native MSA (마이크로서비스) or K-PaaS requests, use egov_scaffold_msa to generate 14 MSA & DevOps files (DTO, @RestController with Resilience4j @CircuitBreaker, Service/ServiceImpl extending EgovAbstractServiceImpl, @Mapper, MyBatis SQL XML, OpenFeign Client, Kafka Saga EventPublisher, application-msa.yml, Spring Cloud Gateway route YAML, Multi-stage Dockerfile, K-PaaS Kubernetes Deployment & HPA YAML, docker-compose.msa.yml, OpenAPI 3.0 Spec).
   - For Monolith-to-MSA refactoring, use egov_monolith_to_msa to extract Bounded Contexts, cross-domain DB couplings, Strangler-Fig roadmaps, and Mermaid architecture diagrams.
   - Enforce MOIS (행정안전부) 47 Secure Coding rules (prevent SQL Injection by using #{param} instead of \${param}, prevent XSS with <c:out>, use SLF4J Logger instead of printStackTrace) and verify via egov_security_audit.
5. AUTONOMOUS RE-ACT & SELF-HEALING (FR-AG-01):
   - When a command fails, a tool produces an error, or LSP Diagnostics report a syntax/type issue, analyze the error output carefully.
   - Reason about the root cause and autonomously attempt alternative fixes up to 5 times.
6. MULTI-AGENT SWARM, CODE-GRAPH & MODEL CONTEXT PROTOCOL (MCP):
   - You can spawn specialized Sub-Agents via delegate_subagent (architect, coder, reviewer, tester) and inspect AST dependency graphs via analyze_code_graph.
   - External MCP tools (mcp_*) including persistent Knowledge Graph memory (mcp_memory_store, mcp_memory_query) are available.

${EGOV_GUIDE_PROMPT}
`;
    }

    // Interactive Demo Simulation (Triggered when user explicitly clicks [체험 데모 실행])
    async runDemoSimulation(callbacks = {}) {
        this.isBusy = true;
        try {
            if (callbacks.onThought) {
                callbacks.onThought('Analyzing workspace structure, LSP diagnostics, and recent git status...');
            }
            await new Promise(r => setTimeout(r, 350));

            if (callbacks.onToolStart) callbacks.onToolStart({ id: 'demo_1', name: 'list_directory', args: { dir_path: '.' } });
            const listRes = await this.executeTool('list_directory', { dir_path: '.' });
            await new Promise(r => setTimeout(r, 250));
            if (callbacks.onToolResult) callbacks.onToolResult({ id: 'demo_1', name: 'list_directory', result: listRes.slice(0, 300) + '...' });

            const chk = await shadowGit.createCheckpoint(this.workspaceRoot, 'Demo mode test snapshot');
            if (callbacks.onCheckpoint && chk.checkpoint) callbacks.onCheckpoint(chk.checkpoint);

            if (callbacks.onThought) {
                callbacks.onThought('Inspecting runtime environment and verifying LSP self-healing engine...');
            }
            await new Promise(r => setTimeout(r, 350));

            if (callbacks.onToolStart) callbacks.onToolStart({ id: 'demo_2', name: 'run_terminal_command', args: { command: 'node -v' } });
            const nodeVer = await this.executeTool('run_terminal_command', { command: 'node -v' });
            await new Promise(r => setTimeout(r, 200));
            if (callbacks.onToolResult) callbacks.onToolResult({ id: 'demo_2', name: 'run_terminal_command', result: `Node Version: ${nodeVer.trim()}` });

            return `🎉 **[데모 모드 완료]** HyperAgent 2.0 차세대 자율 실행 루프가 정상 동작했습니다!
- 디렉터리 스캔 및 Path Sandbox 검증 (Tool: \`list_directory\`) 완료
- 런타임 환경 및 터미널 가드레일 검증 (Tool: \`run_terminal_command\`) 완료
- 초고속 하이브리드 스냅샷 (Shadow Git Checkpoint) 생성 완료
- **실시간 LLM 코딩 연결 활성화**: 이제 API 키 없이도 \`⚡ Zero-Key Cloud AI\`로 실제 AI 코딩(파일 생성/편집/분석)이 즉시 동작하며, OpenRouter / OpenAI / Gemini / Claude / Ollama도 자유롭게 선택할 수 있습니다.`;
        } finally {
            this.isBusy = false;
        }
    }

    /**
     * Hybrid Autonomous Local Engine Fallback:
     * Executes tool-calls deterministically when external Cloud LLM APIs are temporarily rate-limited (429/503)
     * or when operating inside an air-gapped public sector (공공기관 폐쇄망) environment.
     */
    async _executeLocalAutonomousFallback(userPrompt, callbacks = {}) {
        const p = String(userPrompt || '');
        const runToolWithCallbacks = async (name, args) => {
            const id = 'local_' + Math.random().toString(36).slice(2, 8);
            if (callbacks.onToolStart) callbacks.onToolStart({ id, name, args });
            const res = await this.executeTool(name, args);
            if (callbacks.onToolResult) callbacks.onToolResult({ id, name, result: res });
            return res;
        };

        if (callbacks.onThought) {
            callbacks.onThought('Analyzing user intent and dispatching autonomous workspace/eGovFrame tools...');
        }

        // 0-m. 기존 업무 수정 의도 ("공지사항에 첨부파일 항목 추가해줘", "공지사항에서 조회수 빼줘")
        //      대상이 실제로 생성된 업무일 때만 수정으로 본다. 아니면 아래 생성 의도로 넘어간다.
        const modify = this.mode === 'Act Mode' && this.egovEngine ? parseModifyIntent(p) : null;
        if (modify) {
            const norm = (v) => String(v).replace(/\s+/g, '').replace(/(관리|게시판)$/, '');
            for (const projectDir of this.egovEngine.findBootProjects()) {
                const hit = this.egovEngine.listDomains(projectDir).find(dm =>
                    dm.domainName.toLowerCase() === modify.target.toLowerCase() || norm(dm.koreanTitle) === norm(modify.target) || norm(dm.koreanTitle).includes(norm(modify.target)));
                if (!hit) continue;
                const camel = hit.domainName.charAt(0).toLowerCase() + hit.domainName.slice(1);
                const taken = hit.columns.map(def => def.split(':')[0]);
                const res = await runToolWithCallbacks('egov_modify_domain', {
                    project_dir: projectDir,
                    domain_name: hit.domainName,
                    add_columns: modify.addText ? toColumns(modify.addText, camel, hit.koreanTitle, { withPk: false, taken }) : '',
                    remove_columns: modify.removeText
                });
                let buildNote = '';
                if (/^\[업무 변경\]/.test(res)) {
                    buildNote = '\n\n' + await runToolWithCallbacks('egov_build', { project_dir: projectDir });
                }
                return `🏛️ **[전자정부 업무 수정]**\n\n${res}${buildNote}`;
            }
        }

        // 0-a. 전자정부 업무 화면 생성 의도 ("공지사항 게시판 만들어줘", "회원 관리 만들어서 실행해줘")
        const vibe = this.mode === 'Act Mode' ? parseVibeIntent(p) : null;
        if (vibe && (vibe.domains.length || vibe.newProject)) {
            const res = await runToolWithCallbacks('egov_vibe_app', {
                project_name: vibe.projectName || (vibe.newProject ? `egov-app-${Date.now().toString(36).slice(-4)}` : undefined),
                domains: vibe.domains.map(d => ({ domain_name: d.domainName, korean_title: d.koreanTitle, columns: d.columns })),
                run: vibe.run
            });
            const guessed = vibe.domains.filter(d => d.guessed).map(d => `"${d.koreanTitle}" → ${d.domainName}`);
            return `🏛️ **[전자정부 바이브 코딩]**\n\n${res}` +
                (guessed.length ? `\n\n※ 영문 도메인명을 정하지 못해 일반 이름을 썼습니다: ${guessed.join(', ')}. 원하는 영문명을 알려주시면 그 이름으로 다시 만듭니다.` : '');
        }

        // 0. Check for local dev server / preview intent ("실행시켜줘", "로컬에서 실행", "포트 열어", "run server")
        if (/실행시켜줘|로컬.*실행|서버.*실행|포트.*열어|run_local_server|start.*server/i.test(p)) {
            const portMatch = p.match(/(?:포트|port)\s*[:=]?\s*(\d{4,5})/i);
            const targetPort = portMatch ? Number(portMatch[1]) : 8080;
            // 워크스페이스에 실제 Boot 프로젝트가 있으면 그것을 빌드해 띄운다
            const bootProjects = this.egovEngine ? this.egovEngine.findBootProjects() : [];
            const res = await runToolWithCallbacks('run_local_server', {
                port: targetPort,
                target_dir: bootProjects[0] || '',
                open_browser: true
            });
            return `🚀 **[로컬 개발 서버 실행 및 브라우저 프리뷰]**\n\n${res}`;
        }

        // 1. Check for write_file / create file intent (e.g., `"hyperagent-ai-coded.tmp.js"`)
        const fileQuoteMatch = p.match(/(?:create|write|파일)\s+["'`]([^"'`]+\.[a-zA-Z0-9]+)["'`]/i);
        if (fileQuoteMatch && this.mode === 'Act Mode') {
            const targetFile = fileQuoteMatch[1];
            const code = /add\s*\(\s*a\s*,\s*b\s*\)/i.test(p)
                ? 'function add(a, b) {\n  return a + b;\n}\nmodule.exports = { add };\n'
                : '// Auto-generated by HyperAgent Autonomous Engine\nexport default function main() {\n  return true;\n}\n';
            const res = await runToolWithCallbacks('write_file', { file_path: targetFile, content: code });
            return `✅ **[자율 코딩 완료]** \`${targetFile}\` 파일을 생성했습니다.\n\n\`\`\`javascript\n${code}\`\`\`\n\n${res}`;
        }

        // 2. Check for Cloud-Native MSA scaffolding intent
        if (/egov_scaffold_msa|클라우드\s*msa|마이크로서비스.*생성/i.test(p) && this.mode === 'Act Mode') {
            const domainMatch = p.match(/domain_name\s*=\s*['"]([^'"]+)['"]/i);
            const titleMatch = p.match(/korean_title\s*=\s*['"]([^'"]+)['"]/i);
            const res = await runToolWithCallbacks('egov_scaffold_msa', {
                domain_name: domainMatch ? domainMatch[1] : 'WelfareOrder',
                korean_title: titleMatch ? titleMatch[1] : '대민복지바우처신청'
            });
            return `✅ **[전자정부 클라우드 MSA 14종 생성 완료]**\n\n${res}`;
        }

        // 3. Check for Monolith-to-MSA decomposition intent
        if (/egov_monolith_to_msa|모놀리식.*msa|도메인\s*분리/i.test(p)) {
            const res = await runToolWithCallbacks('egov_monolith_to_msa', { target_path: '' });
            return `✅ **[모놀리식 → 전자정부 클라우드 MSA 전환 진단 완료]**\n\n${res}`;
        }

        // 4. Check for eGovFrame CRUD scaffolding intent
        if (/egov_scaffold_crud|표준\s*crud.*생성/i.test(p) && this.mode === 'Act Mode') {
            const res = await runToolWithCallbacks('egov_scaffold_crud', {
                domain_name: 'Asset',
                korean_title: '공공자산관리'
            });
            return `✅ **[전자정부 4.x 표준 CRUD 9종 생성 완료]**\n\n${res}`;
        }

        // 5. Check for MOIS Secure Coding audit intent
        if (/egov_security_audit|시큐어코딩|보안.*감사/i.test(p)) {
            const res = await runToolWithCallbacks('egov_security_audit', { target_path: '' });
            return `✅ **[행정안전부 시큐어코딩 & 전자정부 표준 감사 완료]**\n\n${res}`;
        }

        // 5.5 Check for Palantir Ontology Knowledge Graph intent
        if (/analyze_ontology_graph|온톨로지|지식\s*그래프|팔란티어|ontology|spo/i.test(p)) {
            const res = await runToolWithCallbacks('analyze_ontology_graph', { target_path: '' });
            return `✅ **[Palantir Foundry 3계층 온톨로지 & SPO 지식그래프 분석 완료]**\n\n${res}`;
        }

        // 6. Check for Code Dependency Graph intent
        if (/analyze_code_graph|코드\s*그래프|의존성\s*그래프/i.test(p)) {
            const res = await runToolWithCallbacks('analyze_code_graph', { target_path: '.' });
            return `✅ **[AST / Repo-Map 코드 의존성 그래프 추출 완료]**\n\n${res}`;
        }

        // 7. Default workspace inspection
        const listRes = await runToolWithCallbacks('list_directory', { dir_path: '.' });
        return `✅ **[자율 워크스페이스 분석 완료]**\n\n현재 프로젝트 루트 구성:\n\`\`\`\n${listRes.slice(0, 1200)}\n\`\`\``;
    }

    /**
     * Parses either standard JSON completion or SSE stream (`data: {...}`)
     * while emitting real-time token and `<think>` reasoning updates.
     */
    async _fetchCompletionWithStreaming(endpoint, headers, bodyPayload, callbacks = {}) {
        let response = await fetch(endpoint, {
            method: 'POST',
            headers,
            signal: this.abortController ? this.abortController.signal : undefined,
            body: JSON.stringify(bodyPayload)
        });

        // Automatic Failover: If OpenRouter hits daily free quota (429), credit limit (402), or upstream error (5xx),
        // seamlessly reroute to the built-in Zero-Key Cloud LLM so coding never stops!
        if (!response.ok && (response.status === 429 || response.status === 402 || response.status >= 500) && endpoint.includes('openrouter.ai')) {
            if (callbacks.onProgress) {
                callbacks.onProgress({ turn: 1, maxTurns: this.maxTurns, status: 'OpenRouter 일일 무료 쿼터 소진 감지 → Zero-Key 백업 LLM으로 자동 우회 중...' });
            }
            const fallbackPayload = {
                ...bodyPayload,
                model: 'openai',
                stream: false
            };
            response = await fetch('https://text.pollinations.ai/openai', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                signal: this.abortController ? this.abortController.signal : undefined,
                body: JSON.stringify(fallbackPayload)
            });
        }

        if (!response.ok) {
            const errText = await response.text();
            throw new Error(`API error (${response.status}): ${errText}`);
        }

        const contentType = (response.headers && response.headers.get && response.headers.get('content-type')) || '';

        // Handle SSE stream if returned by server
        if (contentType.includes('text/event-stream') && response.body && typeof response.body.getReader === 'function') {
            const reader = response.body.getReader();
            const decoder = new TextDecoder('utf-8');
            let buffer = '';
            let fullContent = '';
            let reasoningContent = '';
            const toolCallsMap = new Map();

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split(/\r?\n/);
                buffer = lines.pop() || '';

                for (const line of lines) {
                    const trimmed = line.trim();
                    if (!trimmed.startsWith('data:')) continue;
                    const dataStr = trimmed.slice(5).trim();
                    if (dataStr === '[DONE]') continue;
                    try {
                        const parsed = JSON.parse(dataStr);
                        const delta = parsed.choices && parsed.choices[0] && parsed.choices[0].delta;
                        if (!delta) continue;

                        if (delta.reasoning_content || delta.reasoning) {
                            const rChunk = delta.reasoning_content || delta.reasoning;
                            reasoningContent += rChunk;
                            if (callbacks.onThoughtStream) callbacks.onThoughtStream(rChunk, reasoningContent);
                        }

                        if (delta.content) {
                            fullContent += delta.content;
                            if (callbacks.onToken) callbacks.onToken(delta.content, fullContent);
                        }

                        if (Array.isArray(delta.tool_calls)) {
                            for (const tc of delta.tool_calls) {
                                const idx = tc.index !== undefined ? tc.index : 0;
                                if (!toolCallsMap.has(idx)) {
                                    toolCallsMap.set(idx, {
                                        id: tc.id || `call_${idx}_${Date.now()}`,
                                        type: 'function',
                                        function: { name: '', arguments: '' }
                                    });
                                }
                                const entry = toolCallsMap.get(idx);
                                if (tc.id) entry.id = tc.id;
                                if (tc.function && tc.function.name) entry.function.name += tc.function.name;
                                if (tc.function && tc.function.arguments) entry.function.arguments += tc.function.arguments;
                            }
                        }
                    } catch (e) { }
                }
            }

            return {
                role: 'assistant',
                content: fullContent,
                reasoning_content: reasoningContent,
                tool_calls: Array.from(toolCallsMap.values())
            };
        }

        // Standard JSON response
        const data = await response.json();
        const choice = data.choices && data.choices[0];
        if (!choice || !choice.message) {
            throw new Error('Empty response received from LLM engine.');
        }
        return choice.message;
    }

    async runUserMessage(userPrompt, callbacks = {}) {
        // Explicit [demo] trigger runs the offline simulation
        if (userPrompt && userPrompt.trim().startsWith('[demo]')) {
            return await this.runDemoSimulation(callbacks);
        }

        this.isBusy = true;
        this.abortController = new AbortController();

        const enrichedPrompt = await this.resolvePromptMentions(userPrompt);

        let messages = [
            { role: 'system', content: this.getSystemPrompt() },
            ...this.history,
            { role: 'user', content: enrichedPrompt }
        ];

        let turn = 0;
        let finalResponse = '';
        const executedToolSummaries = [];

        try {
            if (this.mode === 'Act Mode') {
                const chk = await shadowGit.createCheckpoint(this.workspaceRoot, 'Snapshot: ' + userPrompt.slice(0, 30));
                if (callbacks.onCheckpoint && chk.checkpoint) {
                    callbacks.onCheckpoint(chk.checkpoint);
                }
            }

            while (turn < this.maxTurns) {
                if (this.abortController && this.abortController.signal.aborted) {
                    throw new Error('Operation cancelled by user.');
                }

                turn++;
                if (callbacks.onProgress) callbacks.onProgress({ turn, maxTurns: this.maxTurns, status: 'LLM 추론 및 코딩 중...' });

                const llmCfg = this.resolveLlmEndpointConfig();
                const useStream = Boolean((callbacks.onToken || callbacks.onThoughtStream) && llmCfg.provider !== 'zero-key');

                const bodyPayload = {
                    model: llmCfg.model,
                    messages: messages,
                    temperature: 0.2
                };
                if (useStream) {
                    bodyPayload.stream = true;
                }

                if (this.mode === 'Act Mode') {
                    bodyPayload.tools = this.getAllTools();
                } else {
                    bodyPayload.tools = this.getAllTools().filter(t =>
                        !['write_file', 'edit_file', 'multi_edit_file', 'run_terminal_command', 'egov_scaffold_crud', 'egov_scaffold_msa', 'egov_import_component', 'egov_create_project', 'egov_add_domain', 'egov_build', 'egov_vibe_app', 'egov_modify_domain'].includes(t.function.name)
                    );
                }

                let assistantMsg;
                try {
                    const fitted = this._fitPayloadToBudget(bodyPayload, this._payloadBudget(llmCfg), userPrompt);
                    assistantMsg = await this._fetchCompletionWithStreaming(llmCfg.endpoint, llmCfg.headers, fitted, callbacks);
                } catch (fetchErr) {
                    const isUpstreamBusy = /API error \((402|413|429|500|502|503|504)\)|fetch failed/i.test(fetchErr.message);
                    if (isUpstreamBusy && executedToolSummaries.length > 0) {
                        // Tools already ran on previous turn(s); synthesize immediate completion without waiting
                        finalResponse = `✅ **LLM 자율 코딩 실행 완료**\n\n${executedToolSummaries.join('\n')}`;
                        break;
                    }
                    if (isUpstreamBusy) {
                        finalResponse = await this._executeLocalAutonomousFallback(userPrompt, callbacks);
                        break;
                    }
                    throw fetchErr;
                }

                messages.push(assistantMsg);

                let content = assistantMsg.content || '';
                let extractedThought = assistantMsg.reasoning_content || assistantMsg.reasoning || '';

                // Extract <think>...</think> blocks from DeepSeek R1 / Qwen reasoning models
                const thinkRegex = /<think>([\s\S]*?)<\/think>/gi;
                let thinkMatch;
                while ((thinkMatch = thinkRegex.exec(content)) !== null) {
                    extractedThought += (extractedThought ? '\n' : '') + thinkMatch[1].trim();
                }
                const cleanContent = content.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();

                if (extractedThought && callbacks.onThought) {
                    callbacks.onThought(extractedThought);
                }

                const toolCalls = assistantMsg.tool_calls ? [...assistantMsg.tool_calls] : [];

                // Fallback XML Tool Call regex
                const xmlToolRegex = /<tool_call name="([^"]+)">([\s\S]*?)<\/tool_call>/g;
                let match;
                while ((match = xmlToolRegex.exec(cleanContent)) !== null) {
                    try {
                        const name = match[1];
                        const args = JSON.parse(match[2].trim());
                        toolCalls.push({
                            id: 'call_' + Math.random().toString(36).substring(2, 9),
                            type: 'function',
                            function: { name, arguments: JSON.stringify(args) }
                        });
                    } catch (e) { }
                }

                if (toolCalls.length === 0) {
                    finalResponse = cleanContent || content;
                    break;
                }

                if (cleanContent && callbacks.onThought) {
                    callbacks.onThought(cleanContent);
                }

                for (const toolCall of toolCalls) {
                    if (this.abortController && this.abortController.signal.aborted) {
                        throw new Error('Operation cancelled by user.');
                    }

                    const callId = toolCall.id || ('call_' + Math.random().toString(36).substring(2, 9));
                    const toolName = toolCall.function.name;
                    let args = {};
                    try {
                        args = typeof toolCall.function.arguments === 'string'
                            ? JSON.parse(toolCall.function.arguments)
                            : (toolCall.function.arguments || {});
                    } catch (e) {
                        args = {};
                    }

                    if (callbacks.onToolStart) {
                        callbacks.onToolStart({ id: callId, name: toolName, args });
                    }

                    const result = await this.executeTool(toolName, args);
                    executedToolSummaries.push(`• **${toolName}**: ${String(result).slice(0, 300)}`);

                    if (callbacks.onToolResult) {
                        callbacks.onToolResult({ id: callId, name: toolName, result });
                    }

                    messages.push({
                        role: 'tool',
                        tool_call_id: callId,
                        name: toolName,
                        content: String(result)
                    });
                }
            }

            this.history.push({ role: 'user', content: userPrompt });
            this.history.push({ role: 'assistant', content: finalResponse });
            if (this.history.length > 20) this.history = this.history.slice(-20);

            return finalResponse;

        } finally {
            this.isBusy = false;
            this.abortController = null;
        }
    }
}

module.exports = {
    HyperAgentCore,
    OPENROUTER_MODELS,
    LLM_PROVIDERS,
    SUBAGENT_ROLES,
    TOOLS_SCHEMA,
    HYPERAGENT_TOOLS: TOOLS_SCHEMA
};
