/**
 * AgentToolsSchema - Modularized LLM Providers, Models, Roles, Plan Mode Guardrails & Tool Schemas
 * Extracted from agentCore.js for maintainability and clean separation of concerns.
 */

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

/**
 * Unified list of tools blocked when operating in read-only Plan Mode
 */
const PLAN_MODE_BLOCKED_TOOLS = new Set([
    'write_file',
    'edit_file',
    'multi_edit_file',
    'run_terminal_command',
    'egov_scaffold_crud',
    'egov_scaffold_msa',
    'egov_scaffold_msa_cluster',
    'egov_generate_msa_tests',
    'egov_auto_heal_security',
    'egov_generate_deliverables',
    'egov_import_component',
    'egov_init_official_repo'
]);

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
            name: 'open_multi_buffer',
            description: 'Synthesize multiple workspace files into a single Zed-style Multi-Buffer virtual canvas for simultaneous inspection and two-way editing.',
            parameters: {
                type: 'object',
                properties: {
                    file_paths: {
                        type: 'array',
                        items: { type: 'string' },
                        description: 'List of relative file paths to combine into the multi-buffer canvas.'
                    }
                },
                required: ['file_paths']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'delegate_subagent',
            description: 'Spawn a specialized autonomous Sub-Agent (architect, coder, reviewer, tester, browser) with an isolated context window to solve a focused subtask.',
            parameters: {
                type: 'object',
                properties: {
                    role: {
                        type: 'string',
                        enum: ['architect', 'coder', 'reviewer', 'tester', 'browser'],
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
            description: '로컬 개발 포트(예: 8080, 3000, 8081)를 열어 방금 개발된 전자정부/Spring Boot 마이크로서비스 또는 웹 프론트엔드를 즉시 실행하고 웹 브라우저를 띄워 실시간 UI와 REST API를 확인합니다.',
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
                    project_path: { type: 'string', description: '분석 대상 전자정부/Spring Boot 프로젝트 경로 (기본값: 현재 워크스페이스)' },
                    include_blast_radius: { type: 'boolean', description: '핵심 DTO 및 DB테이블 변경 파급도(Blast Radius) 자동 계산 포함 여부 (기본값: true)' }
                }
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'base44_manage_entity',
            description: 'Base44 선언형 엔티티 스키마(entities/<Name>.json) 및 Row-Level Security(RLS) 규칙을 생성·조회·동기화하거나 엔티티 데이터를 CRUD 조작합니다.',
            parameters: {
                type: 'object',
                properties: {
                    action: { type: 'string', description: 'define | list | create_record | query_records | sync', enum: ['define', 'list', 'create_record', 'query_records', 'sync'] },
                    entity_name: { type: 'string', description: '엔티티명 (PascalCase, 예: Order, Customer, Task)' },
                    title: { type: 'string', description: '엔티티 한글명/제목' },
                    columns: { type: 'string', description: '필드 명세 (예: title:string:제목, amount:number:금액, status:string:상태)' },
                    rls: { type: 'object', description: 'Row-Level Security 규칙 ({ read, create, update, delete })' },
                    payload: { type: 'object', description: '레코드 생성 또는 필터링 조건 객체' }
                },
                required: ['action']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'base44_invoke_function',
            description: 'Base44 스타일의 핫리로드 서버리스 백엔드 함수(functions/<name>.js)를 생성하거나 즉시 호출합니다.',
            parameters: {
                type: 'object',
                properties: {
                    action: { type: 'string', description: 'create | invoke | list', enum: ['create', 'invoke', 'list'] },
                    function_name: { type: 'string', description: '서버리스 함수 이름 (예: calculateOrderDiscount)' },
                    code: { type: 'string', description: '생성할 함수 JavaScript 소스코드 (action=create 시)' },
                    payload: { type: 'object', description: '함수 실행 인자 객체 (action=invoke 시)' }
                },
                required: ['action']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'base44_core_integration',
            description: 'Base44 Core Integrations(InvokeLLM 구조화 JSON 출력, UploadFile, ExtractDataFromUploadedFile, SendEmail, GenerateImage)를 실행합니다.',
            parameters: {
                type: 'object',
                properties: {
                    integration: { type: 'string', description: 'InvokeLLM | UploadFile | ExtractDataFromUploadedFile | SendEmail | GenerateImage' },
                    params: { type: 'object', description: '통합 모듈 호출 파라미터 (prompt, response_json_schema, file_url, json_schema, to, subject, body 등)' }
                },
                required: ['integration']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'base44_validate_contracts',
            description: 'Base44 Skills 패턴에 따라 프론트엔드/백엔드 코드의 entities.<Name> 호출과 entities/<Name>.json 스키마 간 정합성을 검사하고 누락된 엔티티/필드를 자동 치유(Self-Heal)합니다.',
            parameters: {
                type: 'object',
                properties: {
                    auto_heal: { type: 'boolean', description: '누락된 스키마/필드 자동 보완 여부 (기본값: true)' }
                }
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'egov_vibe_compile',
            description: '전자정부프레임워크(eGovFrame 4.x) 특화 바이브코딩 원프롬프트 풀스택 컴파일러: 자연어 요구사항 한 줄로 eGov 백엔드(Controller/ServiceImpl/Mapper/MyBatis XML/VO/DDL) + 대한민국 범정부 UI/UX(KRDS) 웹 앱 + 한국어 시드 데이터 + 행안부 47개 시큐어코딩 가드레일 + 공공 SI 5대 산출물을 원스톱 생성합니다.',
            parameters: {
                type: 'object',
                properties: {
                    prompt: { type: 'string', description: '자연어 바이브코딩 요구사항 (예: 소상공인 정책자금 신청 및 심사 워크플로우 만들어줘)' },
                    domain_name: { type: 'string', description: '도메인명 (PascalCase, 예: PolicyFundApply)' },
                    korean_title: { type: 'string', description: '한글 서비스명 (예: 소상공인 정책자금 신청·심사)' },
                    columns: { type: 'string', description: '컬럼 명세 (예: reqId:String:신청번호, applicantNm:String:신청자명, applyAmount:int:신청금액)' }
                },
                required: ['prompt']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'egov_vibe_click_mutate',
            description: 'Visual Click-to-Vibe 6계층 동시 수정기: 화면의 특정 컬럼/필드를 지정해 검증 규칙(@Max 등)이나 파생 자동계산 컬럼을 지시하면 KRDS UI, Java VO/DTO, ServiceImpl, MyBatis XML, SQL DDL, Base44 Entity를 단일 트랜잭션으로 동시 수정합니다.',
            parameters: {
                type: 'object',
                properties: {
                    domain_name: { type: 'string', description: '대상 도메인명 (예: PolicyFundApply)' },
                    target_field: { type: 'string', description: '클릭/선택한 대상 필드명 (예: applyAmount)' },
                    mutation_prompt: { type: 'string', description: '바이브 수정 지시어 (예: 1억 원 상한 검증을 추가하고 부가세 10% 자동계산 컬럼 vatAmount를 추가해줘)' }
                },
                required: ['domain_name', 'target_field', 'mutation_prompt']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'egov_vibe_mybatis_emulator',
            description: '무설치 MyBatis Dynamic SQL (*_SQL_Mapper.xml) 실시간 해석 및 실행 에뮬레이터: XML 내 <select>/<insert>/<update>/<delete> 및 <if test="..."> 동적 쿼리와 #{param} 바인딩을 실시간 파싱·실행하고 SQL 텔레메트리를 반환합니다.',
            parameters: {
                type: 'object',
                properties: {
                    domain_name: { type: 'string', description: '도메인명 (예: PolicyFundApply)' },
                    statement_id: { type: 'string', description: '실행할 MyBatis 구문 ID (예: selectPolicyFundApplyList)' },
                    params: { type: 'object', description: '바인딩 파라미터 객체 (예: { searchKeyword: "스마트", statusCd: "APPROVED" })' }
                }
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'egov_vibe_compose_block',
            description: '전자정부 253개 공통컴포넌트 레고 블록 조합기: COM-UAT-UIA(표준 로그인/RLS), COM-SYM-CCM-CCA(공통코드), COM-CML-FUP(첨부파일), COM-COP-APV(행정결재 상태머신), COM-COP-BBS(통합게시판) 블록을 대상 도메인 서비스에 즉시 장착합니다.',
            parameters: {
                type: 'object',
                properties: {
                    domain_name: { type: 'string', description: '대상 도메인명 (예: PolicyFundApply)' },
                    block_code: { type: 'string', description: '공통컴포넌트 블록 코드 (COM-UAT-UIA | COM-SYM-CCM-CCA | COM-CML-FUP | COM-COP-APV | COM-COP-BBS)' }
                },
                required: ['domain_name', 'block_code']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'sesame_voice_turn',
            description: 'SesameAILabs/csm (sesame/csm-1b, 24kHz Mimi RVQ) 기반 음성 대화형 바이브코딩 턴을 실행합니다. 사용자의 음성 발화(transcript)를 대화 컨텍스트 Segment(speaker, text, audio)에 기록하고, 의도에 맞는 풀스택 개발/수정/쿼리/산출물 액션을 즉시 실행한 뒤 자연스러운 한국어 음성 응답과 24kHz WAV 오디오를 생성합니다.',
            parameters: {
                type: 'object',
                properties: {
                    transcript: { type: 'string', description: '사용자 음성 발화 텍스트 (예: 공공시설 대관 예약 서비스 만들어줘)' },
                    speaker_id: { type: 'number', description: '발화자 ID (0=개발자, 1=아키텍트, 기본값: 0)' },
                    current_domain: { type: 'string', description: '현재 활성 도메인명 (선택)' }
                },
                required: ['transcript']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'sesame_voice_status',
            description: '설치된 SesameAILabs/csm 오픈소스(vendor/sesame-csm) 상태, 코덱 정보(24kHz Mimi RVQ), 멀티턴 음성 대화 컨텍스트 Segment 이력을 조회합니다.',
            parameters: {
                type: 'object',
                properties: {}
            }
        }
    }
];

module.exports = {
    LLM_PROVIDERS,
    OPENROUTER_MODELS,
    SUBAGENT_ROLES,
    PLAN_MODE_BLOCKED_TOOLS,
    TOOLS_SCHEMA
};
