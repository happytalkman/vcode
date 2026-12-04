/**
 * 전자정부 표준프레임워크 개발가이드 규칙 모듈
 *
 * - 기준 스택: 공식 egovframe-boot-sample-java-config (egovframe-boot-starter-parent 5.1.0, JDK 17, Jakarta EE)
 * - 에이전트 시스템 프롬프트에 주입되는 개발가이드 요약(EGOV_GUIDE_PROMPT)
 * - javax → jakarta 마이그레이션 규칙
 * - 표준 준수 / 시큐어코딩 추가 점검 규칙 (정규식 기반 정적 점검)
 *
 * 주의: 이 점검은 행안부 「소프트웨어 개발보안 가이드」 전 항목을 대체하지 않는다.
 *       자동 점검 가능한 항목만 다루며, RULE_CATALOG 에 실제 구현된 규칙만 나열한다.
 */

const EGOV_STACK = {
	bootParentGroup: 'org.egovframe.boot',
	bootParentArtifact: 'egovframe-boot-starter-parent',
	bootParentVersion: '5.1.0',
	javaVersion: '17',
	mavenRepo: 'https://maven.egovframe.go.kr/maven/',
	label: '전자정부 표준프레임워크 5.x (Spring Boot 3 · Jakarta EE · JDK 17)'
};

const EGOV_GUIDE_PROMPT = `[전자정부 표준프레임워크 개발가이드 — 반드시 준수]
기준: ${EGOV_STACK.label}, 부모 POM ${EGOV_STACK.bootParentArtifact}:${EGOV_STACK.bootParentVersion}.
1. 계층: Controller → Service 인터페이스(Egov*Service) → ServiceImpl(extends EgovAbstractServiceImpl) → Mapper(@EgovMapper 인터페이스) → MyBatis XML. Controller 가 Mapper/DAO 를 직접 호출하면 안 된다.
2. 패키지/명명: <base>.<업무>.{web, service, service.impl}. 클래스 Egov<Domain>Controller, Egov<Domain>Service, Egov<Domain>ServiceImpl, <Domain>Mapper, <Domain>VO. 메서드 insert*/update*/delete*/select*, 목록 select*List, 건수 select*ListTotCnt. 화면 URL 은 *.do, REST 는 /api/v1/...
3. Jakarta: jakarta.servlet / jakarta.annotation / jakarta.validation / jakarta.persistence 와 org.egovframe.rte.* 만 사용한다. javax.servlet 등 구 패키지와 egovframework.rte.* 는 금지(javax.sql, javax.crypto, javax.naming 은 JDK 이므로 그대로).
4. 공통 서비스: 페이징 PaginationInfo, ID 채번 EgovIdGnrService, 설정 EgovPropertyService, 업무 예외 processException()/EgovBizException, 메시지 MessageSource, 로깅 SLF4J(System.out, printStackTrace 금지).
5. 시큐어코딩: MyBatis 는 #{} 바인딩만(\${} 금지, 정렬 컬럼은 화이트리스트 검증). 화면 출력은 th:text / <c:out> 이스케이프(th:utext 금지). 입력값은 @Valid + Bean Validation. 비밀번호·키 하드코딩 금지. MD5/SHA-1 금지. 오류 응답에 스택·내부 정보 노출 금지. 난수는 SecureRandom.
6. 트랜잭션은 service.impl 계층에 적용한다(txAdvice AOP 또는 @Transactional).
7. 화면: Thymeleaf 는 th:text / th:field 로 출력하고, 화면 문구는 메시지 번들(#{key})에 둔다(템플릿에 한글 리터럴을 직접 쓰면 인코딩 설정에 따라 깨진다). 의존성 주입은 생성자 주입을 쓴다.
8. 작업 순서: "○○ 만들어줘" 같은 업무 화면 요청은 egov_vibe_app 한 번으로 처리한다(프로젝트 생성 → 업무 CRUD 생성 → 컴파일 검증 → 점검 → 실행). 세부 제어가 필요하면 egov_create_project, egov_add_domain 을 따로 쓴다. 이미 만든 업무의 항목 추가·삭제·변경은 egov_modify_domain 을 쓴다(현재 정의는 egov_list_domains). 직접 수정한 파일 때문에 거부되면 그 파일을 직접 편집한다. 단위 테스트는 egov_build(goal="test") 로 실행한다. REST API 는 /api/v1/<업무> 로 함께 생성된다. 생성된 코드를 요구사항에 맞게 고친 뒤에는 반드시 egov_build 로 컴파일을 검증하고, 오류가 있으면 고쳐서 다시 빌드한다. 마지막에 egov_security_audit 로 점검하고, 실행 요청에는 run_local_server(target_dir=프로젝트 폴더)를 쓴다.`;

// javax → jakarta 로 옮겨간 Jakarta EE 패키지 (JDK 에 남은 javax.* 는 제외)
const JAKARTA_PREFIXES = [
	'servlet', 'validation', 'persistence', 'inject', 'mail', 'ws\\.rs', 'xml\\.bind', 'websocket',
	'ejb', 'jms', 'json', 'el', 'faces', 'activation', 'interceptor', 'enterprise', 'batch', 'resource',
	'annotation\\.(?:Resource|Resources|PostConstruct|PreDestroy|Priority|Generated|ManagedBean|security|sql)',
	'transaction\\.(?!xa\\b)'
];
const JAVAX_IMPORT_RE = new RegExp(`\\bjavax\\.(?=(?:${JAKARTA_PREFIXES.join('|')})\\b)`, 'g');
// transaction\.(?!xa) 는 뒤에 \b 를 붙일 수 없어 별도 처리
const JAVAX_TX_RE = /\bjavax\.transaction\.(?!xa\b)/g;

function migrateJavaxToJakarta(content) {
	let count = 0;
	let out = content.replace(JAVAX_TX_RE, () => { count++; return 'jakarta.transaction.'; });
	out = out.replace(JAVAX_IMPORT_RE, () => { count++; return 'jakarta.'; });
	return { content: out, count };
}

function hasLegacyJavax(content) {
	JAVAX_IMPORT_RE.lastIndex = 0;
	JAVAX_TX_RE.lastIndex = 0;
	return JAVAX_IMPORT_RE.test(content) || JAVAX_TX_RE.test(content);
}

const RULE_CATALOG = [
	{ id: 'MOIS-SEC-01', title: 'SQL 삽입 (MyBatis ${} 치환)', severity: 'CRITICAL' },
	{ id: 'MOIS-SEC-02', title: '크로스사이트 스크립트 (JSP 파라미터 직접 출력)', severity: 'CRITICAL' },
	{ id: 'MOIS-SEC-04', title: '오류 메시지 정보노출 (printStackTrace)', severity: 'WARNING' },
	{ id: 'MOIS-SEC-05', title: '하드코드된 중요정보', severity: 'CRITICAL' },
	{ id: 'MOIS-SEC-06', title: '취약한 암호화 알고리즘 (MD5/SHA-1)', severity: 'CRITICAL' },
	{ id: 'MOIS-SEC-07', title: '적절하지 않은 난수 사용', severity: 'RECOMMENDATION' },
	{ id: 'MOIS-SEC-08', title: '운영체제 명령어 실행', severity: 'WARNING' },
	{ id: 'MOIS-SEC-09', title: 'SQL 삽입 (Java 문자열 결합 쿼리)', severity: 'CRITICAL' },
	{ id: 'MOIS-SEC-10', title: '오류상황 대응 부재 (빈 catch)', severity: 'WARNING' },
	{ id: 'MOIS-SEC-11', title: '크로스사이트 스크립트 (th:utext / 스크립틀릿 출력)', severity: 'WARNING' },
	{ id: 'MOIS-SEC-12', title: '설정 파일 내 평문 비밀번호', severity: 'WARNING' },
	{ id: 'MOIS-SEC-13', title: '과도한 CORS 허용', severity: 'RECOMMENDATION' },
	{ id: 'EGOV-STD-01', title: 'ServiceImpl 의 EgovAbstractServiceImpl 미상속', severity: 'WARNING' },
	{ id: 'EGOV-STD-02', title: '표준 로거 미사용 (System.out)', severity: 'RECOMMENDATION' },
	{ id: 'EGOV-STD-03', title: 'Controller 의 Mapper/DAO 직접 참조', severity: 'WARNING' },
	{ id: 'EGOV-JKT-01', title: 'Jakarta EE 미전환 (javax.* 사용)', severity: 'WARNING' },
	{ id: 'EGOV-MIG-01', title: '구 실행환경 패키지 (egovframework.rte.*)', severity: 'WARNING' }
];

/**
 * 추가 표준/보안 규칙 점검. egovEngine 의 기본 점검(SEC-01/02/04/05/06, STD-01/02)을 보완한다.
 * @returns {Array<{ruleId,severity,file,line,snippet,message}>}
 */
function inspectGuideRules(relPath, content) {
	const findings = [];
	const lines = content.split(/\r?\n/);
	const add = (ruleId, severity, idx, message) => findings.push({
		ruleId, severity, file: relPath, line: idx + 1, snippet: (lines[idx] || '').trim().slice(0, 200), message
	});
	const lower = relPath.toLowerCase();

	if (lower.endsWith('.java')) {
		const isController = /Controller\.java$/.test(relPath);
		lines.forEach((line, idx) => {
			const t = line.trim();
			if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;
			if (/^import\s+(static\s+)?javax\./.test(t) && hasLegacyJavax(t)) {
				add('EGOV-JKT-01 (Jakarta EE 미전환)', 'WARNING', idx, 'Spring Boot 3 / 전자정부 표준프레임워크 4.3 이상은 jakarta.* 패키지를 사용합니다. javax.* 임포트를 jakarta.* 로 전환하세요.');
			}
			if (/^import\s+egovframework\.rte\./.test(t)) {
				add('EGOV-MIG-01 (구 실행환경 패키지)', 'WARNING', idx, 'egovframework.rte.* 는 3.x 이하 패키지입니다. org.egovframe.rte.* 로 전환하세요.');
			}
			if (isController && /^(private|protected|public)?\s*(final\s+)?[A-Z]\w*(Mapper|DAO|Dao)\s+\w+\s*[;=]/.test(t)) {
				add('EGOV-STD-03 (계층 위반)', 'WARNING', idx, 'Controller 가 Mapper/DAO 를 직접 참조합니다. Service 인터페이스를 통해 호출하세요.');
			}
			if (/\bnew\s+(?:java\.util\.)?Random\s*\(|\bMath\.random\s*\(/.test(t)) {
				add('MOIS-SEC-07 (적절하지 않은 난수)', 'RECOMMENDATION', idx, '보안 목적의 난수에는 java.security.SecureRandom 을 사용하세요.');
			}
			if (/Runtime\.getRuntime\(\)\.exec\s*\(|\bnew\s+ProcessBuilder\s*\(/.test(t)) {
				add('MOIS-SEC-08 (운영체제 명령어 실행)', 'WARNING', idx, '외부 입력이 명령어에 포함되지 않는지 확인하고, 허용 목록으로 검증하세요.');
			}
			if (/"\s*(SELECT|INSERT\s+INTO|UPDATE|DELETE\s+FROM)\b[^"]*"\s*\+/i.test(t)) {
				add('MOIS-SEC-09 (SQL 삽입)', 'CRITICAL', idx, 'SQL 문자열을 결합해 만들고 있습니다. MyBatis #{} 바인딩 또는 PreparedStatement 를 사용하세요.');
			}
			if (/@CrossOrigin\s*(\(\s*("\*"|origins\s*=\s*"\*")|$|\s*$)|allowedOrigins\s*\(\s*"\*"\s*\)/.test(t)) {
				add('MOIS-SEC-13 (과도한 CORS 허용)', 'RECOMMENDATION', idx, '모든 출처(*)를 허용하고 있습니다. 필요한 출처만 명시하세요.');
			}
		});
		const emptyCatch = /catch\s*\([^)]*\)\s*\{\s*\}/g;
		let m;
		while ((m = emptyCatch.exec(content)) !== null) {
			const idx = content.slice(0, m.index).split(/\r?\n/).length - 1;
			add('MOIS-SEC-10 (오류상황 대응 부재)', 'WARNING', idx, '빈 catch 블록입니다. 예외를 로깅하거나 업무 예외로 전환하세요.');
		}
	}

	if (lower.endsWith('.html')) {
		lines.forEach((line, idx) => {
			if (/\bth:utext\s*=/.test(line)) {
				add('MOIS-SEC-11 (XSS)', 'WARNING', idx, 'th:utext 는 이스케이프하지 않습니다. 사용자 입력이 섞일 수 있으면 th:text 를 사용하세요.');
			}
		});
	}

	if (lower.endsWith('.jsp')) {
		lines.forEach((line, idx) => {
			if (/<%=\s*request\.getParameter/.test(line)) {
				add('MOIS-SEC-11 (XSS)', 'CRITICAL', idx, '요청 파라미터를 스크립틀릿으로 직접 출력합니다. <c:out> 으로 이스케이프하세요.');
			}
		});
	}

	if (/\.(properties|ya?ml)$/.test(lower)) {
		lines.forEach((line, idx) => {
			const t = line.trim();
			if (t.startsWith('#')) return;
			const m = t.match(/^[\w.\-]*(password|passwd|secret)[\w.\-]*\s*[:=]\s*(.+)$/i);
			if (m) {
				const value = m[2].trim().replace(/^["']|["']$/g, '');
				if (value.length >= 4 && !/^\$\{|^ENC\(|^\{cipher\}/.test(value)) {
					add('MOIS-SEC-12 (평문 비밀번호)', 'WARNING', idx, '설정 파일에 비밀번호가 평문으로 들어 있습니다. 환경변수(${...}) 또는 암호화 설정으로 분리하세요.');
				}
			}
		});
	}

	return findings;
}

module.exports = {
	EGOV_STACK,
	EGOV_GUIDE_PROMPT,
	RULE_CATALOG,
	migrateJavaxToJakarta,
	hasLegacyJavax,
	inspectGuideRules
};
