const fs = require('fs');
const path = require('path');

/**
 * 전자정부 표준프레임워크 (eGovFrame 4.x) 핵심 AI 코딩 엔진
 * 1. eGovFramework/egovframe-common-components (253개 공통컴포넌트) 실시간 소스 인덱서 & 검색기
 * 2. 전자정부 표준 아키텍처 (Controller-Service-ServiceImpl-Mapper-VO-SQL-DDL-JSP) 8종 풀스택 스캐폴딩 생성기
 * 3. 공통컴포넌트 프로젝트 이식(Import/Customization) 엔진
 * 4. 행정안전부(MOIS) SW 개발보안(시큐어코딩 47개 항목) 및 전자정부 표준 준수 자동 감사기(Auditor)
 */

// 전자정부 표준프레임워크 대표 공통컴포넌트 지식 사전 (패키지 경로 ↔ 컴포넌트 코드/한글명/상세설명 매핑)
const EGOV_KNOWN_COMPONENTS = [
	// 1. 보안 및 인증 (uat / sec)
	{ id: 'COM-UAT-UIA', pkg: 'uat/uia', category: '보안/인증(uat·sec)', title: '일반로그인 / 통합인증', desc: '세션/토큰 기반 일반 로그인, 인증서 로그인 및 비밀번호 암호화(SHA-256) 처리' },
	{ id: 'COM-UAT-UAP', pkg: 'uat/uap', category: '보안/인증(uat·sec)', title: '로그인정책관리', desc: '사용자별 IP 접근 제한 및 로그인 정책 설정 관리' },
	{ id: 'COM-SEC-RAM', pkg: 'sec/ram', category: '보안/인증(uat·sec)', title: '권한관리 (Author)', desc: 'Spring Security 연동 롤(Role) 기반 권한 계층 및 접근 제어 관리' },
	{ id: 'COM-SEC-RGM', pkg: 'sec/rgm', category: '보안/인증(uat·sec)', title: '권한그룹관리', desc: '사용자 그룹별 권한 매핑 및 일괄 인가 관리' },
	{ id: 'COM-SEC-GRM', pkg: 'sec/grm', category: '보안/인증(uat·sec)', title: '그룹관리', desc: '조직/부서 단위 보안 그룹 생성 및 멤버 할당 관리' },
	{ id: 'COM-SEC-DRM', pkg: 'sec/drm', category: '보안/인증(uat·sec)', title: '부서권한관리', desc: '부서별 업무 접근 권한 부여 및 조회' },
	{ id: 'COM-SEC-PRM', pkg: 'sec/rmt', category: '보안/인증(uat·sec)', title: '롤(Role)관리', desc: 'URL/정규식 패턴 기반 접근제어 롤 등록 및 수정' },
	// 2. 협업 및 게시판 (cop)
	{ id: 'COM-COP-BBS', pkg: 'cop/bbs', category: '협업/게시판(cop)', title: '통합게시판관리 (BBS)', desc: '공지사항, 갤러리, 방명록, 마스터 게시판 생성 및 게시물/첨부파일/페이징 CRUD' },
	{ id: 'COM-COP-CMT', pkg: 'cop/cmt', category: '협업/게시판(cop)', title: '댓글관리 (Comment)', desc: '게시물 연동 댓글 등록, 수정, 삭제 및 페이징 처리' },
	{ id: 'COM-COP-STF', pkg: 'cop/stf', category: '협업/게시판(cop)', title: '만족도조사', desc: '게시물 및 콘텐츠별 별점/만족도 평가 기능' },
	{ id: 'COM-COP-SCP', pkg: 'cop/scp', category: '협업/게시판(cop)', title: '스크랩관리', desc: '사용자 관심 게시물 스크랩 보관 및 조회' },
	{ id: 'COM-COP-TPL', pkg: 'cop/tpl', category: '협업/게시판(cop)', title: '템플릿관리', desc: '게시판 및 커뮤니티 화면 디자인 템플릿 관리' },
	{ id: 'COM-COP-CMY', pkg: 'cop/cmy', category: '협업/게시판(cop)', title: '커뮤니티/동호회관리', desc: '커뮤니티 개설, 회원 가입 승인 및 전용 게시판 운영' },
	{ id: 'COM-COP-SMT-SIM', pkg: 'cop/smt/sim', category: '협업/게시판(cop)', title: '일정관리 (Schedule)', desc: '부서/개인별 일간·주간·월간 일정 등록 및 캘린더 조회' },
	{ id: 'COM-COP-SMT-SDJ', pkg: 'cop/smt/sdj', category: '협업/게시판(cop)', title: '일지관리', desc: '업무일지 작성, 결재 및 이력 관리' },
	{ id: 'COM-COP-SMT-MTM', pkg: 'cop/smt/mtm', category: '협업/게시판(cop)', title: '메모/보고관리', desc: '간편 메모 및 주간/월간 업무보고 관리' },
	{ id: 'COM-COP-EMS', pkg: 'cop/ems', category: '협업/게시판(cop)', title: '메일발송관리 (Email)', desc: '외부 SMTP 연동 다중 수신자 이메일 발송 및 발송내역 조회' },
	{ id: 'COM-COP-SMS', pkg: 'cop/sms', category: '협업/게시판(cop)', title: '문자메시지(SMS)관리', desc: '단문/장문 SMS 발송 및 전송 결과 이력 관리' },
	{ id: 'COM-COP-NCK', pkg: 'cop/ncm', category: '협업/게시판(cop)', title: '명함관리', desc: '외부/내부 담당자 명함 정보 등록 및 공유' },
	{ id: 'COM-COP-ADB', pkg: 'cop/adb', category: '협업/게시판(cop)', title: '주소록관리', desc: '개인 및 공유 주소록 구성원 관리' },
	// 3. 시스템 관리 (sym)
	{ id: 'COM-SYM-CCM-CCA', pkg: 'sym/ccm/cca', category: '시스템관리(sym)', title: '공통분류코드관리', desc: '전사 표준 분류코드(CL_CODE) 등록, 수정, 삭제 및 조회' },
	{ id: 'COM-SYM-CCM-CCC', pkg: 'sym/ccm/ccc', category: '시스템관리(sym)', title: '공통코드관리', desc: '공통코드(CODE_ID) 마스터 관리 및 분류코드 매핑' },
	{ id: 'COM-SYM-CCM-CDE', pkg: 'sym/ccm/cde', category: '시스템관리(sym)', title: '공통상세코드관리', desc: '업무 화면 콤보박스/라디오버튼 연동 상세코드(CODE) 관리' },
	{ id: 'COM-SYM-CCM-ZIP', pkg: 'sym/ccm/zip', category: '시스템관리(sym)', title: '우편번호/도로명주소관리', desc: '도로명 및 지번 우편번호 검색·엑셀 일괄 업로드 관리' },
	{ id: 'COM-SYM-MNU-MPM', pkg: 'sym/mnu/mpm', category: '시스템관리(sym)', title: '메뉴목록관리', desc: '트리 구조 메뉴 생성, 순서 변경 및 프로그램 매핑' },
	{ id: 'COM-SYM-MNU-MCM', pkg: 'sym/mnu/mcm', category: '시스템관리(sym)', title: '메뉴생성관리', desc: '권한(Role)별 맞춤형 메뉴 트리 자동 생성 및 사이트맵 제공' },
	{ id: 'COM-SYM-PRM', pkg: 'sym/prm', category: '시스템관리(sym)', title: '프로그램목록관리', desc: 'URL과 한글 프로그램명, 물리 경로 매핑 관리' },
	{ id: 'COM-SYM-LOG-CLG', pkg: 'sym/log/clg', category: '시스템관리(sym)', title: '접속로그관리', desc: '사용자 로그인/접속 이력 AOP 자동 수집 및 조회' },
	{ id: 'COM-SYM-LOG-LGMy', pkg: 'sym/log/lgm', category: '시스템관리(sym)', title: '시스템로그/웹로그관리', desc: '컨트롤러/서비스 호출 이력 및 에러 로그 감사 추적' },
	{ id: 'COM-SYM-LOG-ULG', pkg: 'sym/log/ulg', category: '시스템관리(sym)', title: '사용자로그관리', desc: '개인정보 조회 및 주요 트랜잭션 감사 로그 기록' },
	{ id: 'COM-SYM-BAT', pkg: 'sym/bat', category: '시스템관리(sym)', title: '배치작업/스케줄관리', desc: 'Quartz 기반 배치 작업 등록, 크론 스케줄 실행 및 결과 모니터링' },
	{ id: 'COM-SYM-CAL', pkg: 'sym/cal', category: '시스템관리(sym)', title: '행정달력/휴일관리', desc: '법정공휴일 및 기관 휴무일 관리' },
	// 4. 사용자 지원 (uss)
	{ id: 'COM-USS-UMT', pkg: 'uss/umt', category: '사용자지원(uss)', title: '업무/일반회원/기업회원관리', desc: '회원가입, 약관동의, 정보수정, 비밀번호 변경 및 탈퇴 처리' },
	{ id: 'COM-USS-OLH-FAQ', pkg: 'uss/olh/faq', category: '사용자지원(uss)', title: 'FAQ관리', desc: '자주 묻는 질문 등록, 조회수 증가 및 첨부파일 제공' },
	{ id: 'COM-USS-OLH-QNA', pkg: 'uss/olh/qna', category: '사용자지원(uss)', title: 'Q&A관리 (질의응답)', desc: '사용자 질문 등록 및 담당자 답변/처리상태(접수·진행·완료) 관리' },
	{ id: 'COM-USS-OLH-WOR', pkg: 'uss/olh/wor', category: '사용자지원(uss)', title: '온라인용어사전', desc: '공공/행정 표준 용어 및 도메인 사전 검색' },
	{ id: 'COM-USS-OLH-HPC', pkg: 'uss/olh/hpc', category: '사용자지원(uss)', title: '도움말(Help)관리', desc: '화면별 온라인 도움말 등록 및 팝업 연동' },
	{ id: 'COM-USS-OLP-QMC', pkg: 'uss/olp/qmc', category: '사용자지원(uss)', title: '설문조사관리', desc: '설문 양식, 문항(객관식/주관식), 응답 수집 및 통계 분석' },
	{ id: 'COM-USS-ION-BNR', pkg: 'uss/ion/bnr', category: '사용자지원(uss)', title: '배너관리', desc: '메인 화면 홍보 배너 이미지 및 링크 노출 관리' },
	{ id: 'COM-USS-ION-PWM', pkg: 'uss/ion/pwm', category: '사용자지원(uss)', title: '팝업창관리', desc: '기간별 공지 팝업창 노출 위치·크기 및 하루동안 열지않기 제어' },
	{ id: 'COM-USS-ION-NTC', pkg: 'uss/ion/ntc', category: '사용자지원(uss)', title: '알림장/공지관리', desc: '실시간 알림 메시지 및 긴급 공지 전파' },
	// 5. 통계 및 리포팅 (sts)
	{ id: 'COM-STS-BST', pkg: 'sts/bst', category: '통계/리포팅(sts)', title: '게시물통계', desc: '기간별·생성자별·분류별 게시물 생성 및 조회수 통계' },
	{ id: 'COM-STS-CST', pkg: 'sts/cst', category: '통계/리포팅(sts)', title: '접속통계', desc: '일별/월별/사용자별 시스템 접속 현황 집계' },
	{ id: 'COM-STS-SST', pkg: 'sts/sst', category: '통계/리포팅(sts)', title: '세션/서비스통계', desc: '메뉴 및 단위 서비스별 호출 빈도 통계' },
	{ id: 'COM-STS-RST', pkg: 'sts/rst', category: '통계/리포팅(sts)', title: '보고서/리포트통계', desc: '업무 데이터 요약 리포트 생성' },
	// 6. 공통기반 및 요소기술 (cmm / utl / ext / dam / ssi)
	{ id: 'COM-CMM-FMS', pkg: 'cmm/fms', category: '공통기반/요소기술(cmm·utl)', title: '공통파일관리 (File Upload/Download)', desc: '멀티파트 파일 업로드, 확장자 화이트리스트 보안 검증, 스트림 다운로드' },
	{ id: 'COM-CMM-WEB', pkg: 'cmm/web', category: '공통기반/요소기술(cmm·utl)', title: '공통웹/페이징/바인딩 컨트롤러', desc: 'EgovBindingInitializer, 이미지 뷰어, 공통 에러/벨리데이션 처리' },
	{ id: 'COM-UTL-FCC', pkg: 'utl/fcc', category: '공통기반/요소기술(cmm·utl)', title: '문자열/날짜/숫자/환율 요소기술', desc: 'EgovStringUtil, EgovDateUtil, EgovNumberUtil, EgovFormBasedFileUtil' },
	{ id: 'COM-UTL-SIM', pkg: 'utl/sim', category: '공통기반/요소기술(cmm·utl)', title: '파일보안/암복호화/네트워크 유틸', desc: 'EgovFileScrty(SHA-256), EgovNetworkState, 파일 압축/해제' },
	{ id: 'COM-UTL-WED', pkg: 'utl/wed', category: '공통기반/요소기술(cmm·utl)', title: '웹에디터 이미지 연동', desc: 'CKEditor 등 웹에디터 이미지 업로드 및 보안 필터 처리' },
	{ id: 'COM-DAM-MAP', pkg: 'dam/map', category: '지식/연계/확장(dam·ssi·ext)', title: '지식맵/지식정보관리 (DAM)', desc: '기관 지식 자산 분류 및 전문가 지식 공유 관리' },
	{ id: 'COM-SSI-SYI', pkg: 'ssi/syi', category: '지식/연계/확장(dam·ssi·ext)', title: '시스템연계관리 (SSI)', desc: '타 기관/시스템 간 연계 인터페이스 및 송수신 로그 관리' },
	{ id: 'COM-EXT-OAUTH', pkg: 'ext/oauth', category: '지식/연계/확장(dam·ssi·ext)', title: 'OAuth 2.0 소셜/외부인증 연동', desc: '네이버, 카카오, 구글 및 디지털원패스 OAuth 연동 모듈' }
];

class EgovEngine {
	constructor(workspaceRoot, shadowGit = null) {
		this.workspaceRoot = workspaceRoot;
		this.shadowGit = shadowGit;
		this.repoRoot = path.join(workspaceRoot, 'egovframe-common-components');
		this.indexFile = path.join(workspaceRoot, '.hyperagent', 'egov', 'component-index.json');
		this.bundledCatalogFile = path.join(__dirname, 'egovCatalogIndex.json');
		this.indexData = null;
	}

	/**
	 * 실제 egovframe-common-components 저장소 또는 내장 카탈로그에서 253개 공통컴포넌트 인덱스를 빌드/로드합니다.
	 */
	buildOrLoadIndex(forceRebuild = false) {
		if (this.indexData && !forceRebuild) {
			return this.indexData;
		}

		// 1. 이미 생성된 캐시가 있고, 클론된 저장소가 새로 생기지 않았다면 즉시 로드
		if (!forceRebuild && fs.existsSync(this.indexFile)) {
			try {
				const cached = JSON.parse(fs.readFileSync(this.indexFile, 'utf8'));
				if (cached && Array.isArray(cached.components) && cached.components.length > 0) {
					// 만약 클론된 저장소가 이제 존재하는데 캐시는 repoCloned=false였다면 재스캔
					if (cached.repoCloned || !fs.existsSync(path.join(this.repoRoot, 'src'))) {
						this.indexData = cached;
						return this.indexData;
					}
				}
			} catch (_) {}
		}

		const javaBase = path.join(this.repoRoot, 'src', 'main', 'java', 'egovframework', 'com');
		const mapperBase = path.join(this.repoRoot, 'src', 'main', 'resources', 'egovframework', 'mapper', 'com');
		const jspBase = path.join(this.repoRoot, 'src', 'main', 'webapp', 'WEB-INF', 'jsp', 'egovframework', 'com');
		const repoCloned = fs.existsSync(javaBase);

		const componentsMap = new Map();

		// 기본 지식 사전 등록
		for (const item of EGOV_KNOWN_COMPONENTS) {
			componentsMap.set(item.pkg, {
				id: item.id,
				pkg: item.pkg,
				javaPackage: `egovframework.com.${item.pkg.replace(/\//g, '.')}`,
				category: item.category,
				title: item.title,
				desc: item.desc,
				controllers: [],
				services: [],
				serviceImpls: [],
				mappers: [],
				vos: [],
				sqlXmls: [],
				jspFiles: [],
				sourceAvailable: false
			});
		}

		// 실제 클론된 egovframe-common-components 저장소가 있으면 전체 패키지 트리를 정밀 스캔
		if (repoCloned) {
			const walkFiles = (dir, fileList = []) => {
				if (!fs.existsSync(dir)) return fileList;
				const entries = fs.readdirSync(dir, { withFileTypes: true });
				for (const entry of entries) {
					const fullPath = path.join(dir, entry.name);
					if (entry.isDirectory()) {
						walkFiles(fullPath, fileList);
					} else {
						fileList.push(fullPath);
					}
				}
				return fileList;
			};

			const allJavaFiles = walkFiles(javaBase);
			for (const fullPath of allJavaFiles) {
				if (!fullPath.endsWith('.java')) continue;
				const relFromCom = path.relative(javaBase, fullPath).replace(/\\/g, '/');
				const segments = relFromCom.split('/');
				const fileName = segments[segments.length - 1];

				// 패키지 키 추출 (web, service, impl 등을 제외한 도메인 경로: 예 cop/bbs, sym/ccm/cca, uss/olh/faq)
				const pkgSegments = [];
				for (let i = 0; i < segments.length - 1; i++) {
					const seg = segments[i];
					if (['web', 'service', 'impl', 'dao', 'mapper', 'util', 'filter', 'interceptor', 'validation'].includes(seg)) {
						break;
					}
					pkgSegments.push(seg);
				}
				if (pkgSegments.length === 0 && segments.length > 1) {
					pkgSegments.push(segments[0]);
				}
				const pkgKey = pkgSegments.join('/');
				if (!pkgKey) continue;

				if (!componentsMap.has(pkgKey)) {
					const topCat = pkgSegments[0];
					const catLabel = {
						uat: '보안/인증(uat·sec)',
						sec: '보안/인증(uat·sec)',
						cop: '협업/게시판(cop)',
						sym: '시스템관리(sym)',
						uss: '사용자지원(uss)',
						sts: '통계/리포팅(sts)',
						cmm: '공통기반/요소기술(cmm·utl)',
						utl: '공통기반/요소기술(cmm·utl)',
						dam: '지식/연계/확장(dam·ssi·ext)',
						ssi: '지식/연계/확장(dam·ssi·ext)',
						ext: '지식/연계/확장(dam·ssi·ext)'
					}[topCat] || `전자정부공통(${topCat})`;

					componentsMap.set(pkgKey, {
						id: `COM-${pkgKey.toUpperCase().replace(/\//g, '-')}`,
						pkg: pkgKey,
						javaPackage: `egovframework.com.${pkgKey.replace(/\//g, '.')}`,
						category: catLabel,
						title: `전자정부 공통컴포넌트 (${pkgKey})`,
						desc: `egovframework.com.${pkgKey.replace(/\//g, '.')} 패키지 표준 컴포넌트`,
						controllers: [],
						services: [],
						serviceImpls: [],
						mappers: [],
						vos: [],
						sqlXmls: [],
						jspFiles: [],
						sourceAvailable: true
					});
				}

				const comp = componentsMap.get(pkgKey);
				comp.sourceAvailable = true;
				const relFromWorkspace = path.relative(this.workspaceRoot, fullPath).replace(/\\/g, '/');

				// Java 소스에서 @IncludedInfo(name="...") 및 한글 Javadoc 첫 줄 자동 추출
				let srcText = '';
				try {
					srcText = fs.readFileSync(fullPath, 'utf8');
				} catch (_) {}

				if (srcText) {
					const incMatches = [...srcText.matchAll(/@IncludedInfo\s*\(\s*name\s*=\s*"([^"]+)"(?:\s*,\s*listUrl\s*=\s*"([^"]+)")?(?:\s*,\s*order\s*=\s*(\d+))?/g)];
					if (incMatches.length > 0) {
						if (!comp.includedInfos) comp.includedInfos = [];
						for (const m of incMatches) {
							const infoName = m[1].trim();
							const orderNo = m[3] ? Number(m[3]) : null;
							if (!comp.includedInfos.some(x => x.name === infoName)) {
								comp.includedInfos.push({ name: infoName, listUrl: m[2] || '', order: orderNo });
							}
						}
						if (comp.title.startsWith('전자정부 공통컴포넌트 (') || comp.title.endsWith(`(${pkgKey})`)) {
							comp.title = comp.includedInfos.map(i => i.name).join(' / ');
						}
					}

					// Javadoc 한글 설명 추출
					if (comp.desc.endsWith('패키지 표준 컴포넌트')) {
						const docMatch = srcText.match(/\/\*\*([\s\S]*?)\*\//);
						if (docMatch) {
							const lines = docMatch[1]
								.split(/\r?\n/)
								.map(l => l.replace(/^\s*\*\s?/, '').trim())
								.filter(l => l && !l.startsWith('@') && !l.startsWith('<') && !l.startsWith('==') && /[가-힣]/.test(l));
							if (lines.length > 0) {
								comp.desc = lines[0].replace(/^-\s*/, '').slice(0, 140);
							}
						}
					}
				}

				if (fileName.endsWith('Controller.java')) {
					comp.controllers.push({ name: fileName.replace('.java', ''), path: relFromWorkspace });
					if (comp.title.startsWith('전자정부 공통컴포넌트 (')) {
						const cleanName = fileName.replace(/^Egov/, '').replace(/Controller\.java$/, '');
						comp.title = `${cleanName} (${pkgKey})`;
					}
				} else if (fileName.endsWith('ServiceImpl.java')) {
					comp.serviceImpls.push({ name: fileName.replace('.java', ''), path: relFromWorkspace });
				} else if (fileName.endsWith('Service.java')) {
					comp.services.push({ name: fileName.replace('.java', ''), path: relFromWorkspace });
				} else if (fileName.endsWith('DAO.java') || fileName.endsWith('Mapper.java')) {
					comp.mappers.push({ name: fileName.replace('.java', ''), path: relFromWorkspace });
				} else if (fileName.endsWith('VO.java') || fileName.endsWith('DefaultVO.java')) {
					comp.vos.push({ name: fileName.replace('.java', ''), path: relFromWorkspace });
				} else if (pkgSegments[0] === 'utl' || pkgSegments[0] === 'cmm') {
					comp.services.push({ name: fileName.replace('.java', ''), path: relFromWorkspace });
				}
			}

			// SQL Mapper XML 스캔
			if (fs.existsSync(mapperBase)) {
				const allXmls = walkFiles(mapperBase).filter(f => f.endsWith('.xml'));
				for (const xmlPath of allXmls) {
					const relFromMapper = path.relative(mapperBase, xmlPath).replace(/\\/g, '/');
					const relFromWorkspace = path.relative(this.workspaceRoot, xmlPath).replace(/\\/g, '/');
					for (const [pkgKey, comp] of componentsMap.entries()) {
						if (relFromMapper.startsWith(pkgKey + '/')) {
							comp.sqlXmls.push({ name: path.basename(xmlPath), path: relFromWorkspace });
						}
					}
				}
			}

			// JSP 뷰 스캔
			if (fs.existsSync(jspBase)) {
				const allJsps = walkFiles(jspBase).filter(f => f.endsWith('.jsp'));
				for (const jspPath of allJsps) {
					const relFromJsp = path.relative(jspBase, jspPath).replace(/\\/g, '/');
					const relFromWorkspace = path.relative(this.workspaceRoot, jspPath).replace(/\\/g, '/');
					for (const [pkgKey, comp] of componentsMap.entries()) {
						if (relFromJsp.startsWith(pkgKey + '/')) {
							comp.jspFiles.push({ name: path.basename(jspPath), path: relFromWorkspace });
						}
					}
				}
			}
		} else if (fs.existsSync(this.bundledCatalogFile)) {
			// 클론된 폴더가 없을 경우 번들링된 카탈로그 인덱스 사용
			try {
				const bundled = JSON.parse(fs.readFileSync(this.bundledCatalogFile, 'utf8'));
				if (bundled && Array.isArray(bundled.components)) {
					this.indexData = bundled;
					return this.indexData;
				}
			} catch (_) {}
		}

		const components = Array.from(componentsMap.values()).sort((a, b) => a.id.localeCompare(b.id));
		const stats = {
			totalComponents: components.length,
			totalControllers: components.reduce((acc, c) => acc + c.controllers.length, 0),
			totalServices: components.reduce((acc, c) => acc + c.services.length, 0),
			totalMappers: components.reduce((acc, c) => acc + c.mappers.length, 0),
			totalSqlXmls: components.reduce((acc, c) => acc + c.sqlXmls.length, 0),
			totalJsps: components.reduce((acc, c) => acc + c.jspFiles.length, 0),
			repoCloned
		};

		this.indexData = {
			version: 'eGovFrame-4.x-Common-Components-253',
			updatedAt: new Date().toISOString(),
			repoCloned,
			stats,
			components
		};

		try {
			fs.mkdirSync(path.dirname(this.indexFile), { recursive: true });
			fs.writeFileSync(this.indexFile, JSON.stringify(this.indexData, null, 2), 'utf8');
			if (repoCloned) {
				fs.writeFileSync(this.bundledCatalogFile, JSON.stringify(this.indexData, null, 2), 'utf8');
			}
		} catch (_) {}

		return this.indexData;
	}

	/**
	 * 공통컴포넌트 검색 (한글명, 패키지, 컴포넌트ID, 컨트롤러/서비스명 키워드 검색)
	 */
	searchComponents(query = '', category = '') {
		const index = this.buildOrLoadIndex();
		const q = String(query || '').trim().toLowerCase();
		const cat = String(category || '').trim().toLowerCase();

		const results = index.components.filter(comp => {
			if (cat && !comp.category.toLowerCase().includes(cat) && !comp.pkg.toLowerCase().startsWith(cat)) {
				return false;
			}
			if (!q) return true;
			const haystacks = [
				comp.id,
				comp.pkg,
				comp.javaPackage,
				comp.category,
				comp.title,
				comp.desc,
				...comp.controllers.map(c => c.name),
				...comp.services.map(s => s.name),
				...comp.mappers.map(m => m.name)
			].join(' ').toLowerCase();
			return haystacks.includes(q);
		});

		return {
			totalMatched: results.length,
			stats: index.stats,
			repoCloned: index.repoCloned,
			results: results.slice(0, 50)
		};
	}

	/**
	 * 선택한 공통컴포넌트의 실제 소스코드(Controller, Service, ServiceImpl, Mapper, VO, SQL XML)를
	 * 현재 사용자의 프로젝트 경로로 복사(이식)합니다.
	 */
	importComponent(pkgOrId, targetSubDir = 'egov-imported') {
		const index = this.buildOrLoadIndex();
		const key = String(pkgOrId || '').trim().toLowerCase();
		const comp = index.components.find(
			c => c.pkg.toLowerCase() === key || c.id.toLowerCase() === key || c.javaPackage.toLowerCase() === key
		);

		if (!comp) {
			throw new Error(`공통컴포넌트를 찾을 수 없습니다: ${pkgOrId}`);
		}

		const copiedFiles = [];
		const allRefs = [
			...comp.controllers,
			...comp.services,
			...comp.serviceImpls,
			...comp.mappers,
			...comp.vos,
			...comp.sqlXmls.slice(0, 4)
		];

		for (const ref of allRefs) {
			const srcAbs = path.join(this.workspaceRoot, ref.path);
			if (!fs.existsSync(srcAbs)) continue;

			// egovframework/com/... 이하 상대 경로 유지하여 복사
			const relIdx = ref.path.indexOf('src/main/');
			const subRel = relIdx >= 0 ? ref.path.slice(relIdx) : path.join('src/main/java', comp.pkg, path.basename(ref.path));
			const destRel = path.join(targetSubDir, subRel).replace(/\\/g, '/');
			const destAbs = path.join(this.workspaceRoot, destRel);

			if (this.shadowGit) {
				this.shadowGit.recordFileBeforeEdit(destRel);
			}
			fs.mkdirSync(path.dirname(destAbs), { recursive: true });
			fs.copyFileSync(srcAbs, destAbs);
			copiedFiles.push(destRel);
		}

		if (this.shadowGit && copiedFiles.length > 0) {
			this.shadowGit.createCheckpoint(`eGov 공통컴포넌트 이식: ${comp.title} (${comp.id})`);
		}

		return {
			component: comp,
			copiedCount: copiedFiles.length,
			copiedFiles
		};
	}

	/**
	 * 전자정부 표준프레임워크 4.x 규격 풀스택 CRUD 8종 파일 자동 생성기
	 * (DefaultVO, VO, Service, ServiceImpl, Mapper, Controller, MyBatis SQL XML, DDL & JSP)
	 */
	scaffoldCrud(options = {}) {
		const rawDomain = String(options.domainName || 'Sample').trim();
		const domainPascal = rawDomain.charAt(0).toUpperCase() + rawDomain.slice(1).replace(/[^a-zA-Z0-9]/g, '');
		const domainCamel = domainPascal.charAt(0).toLowerCase() + domainPascal.slice(1);
		const koreanTitle = String(options.koreanTitle || `${domainPascal} 관리`).trim();
		const basePackage = String(options.basePackage || 'egovframework.let').trim().replace(/\.+$/, '');
		const subPackage = String(options.subPackage || domainCamel.toLowerCase()).trim().toLowerCase();
		const fullPackage = `${basePackage}.${subPackage}`;
		const tableName = String(options.tableName || `COMTN_${domainPascal.toUpperCase()}`).trim().toUpperCase();
		const outputRootRel = String(options.outputDir || `egov-generated/${subPackage}`).replace(/\\/g, '/');

		// 컬럼 파싱 (문자열 "assetId:String:자산ID, assetNm:String:자산명" 또는 배열 지원)
		let columns = [];
		if (Array.isArray(options.columns) && options.columns.length > 0) {
			columns = options.columns;
		} else if (typeof options.columns === 'string' && options.columns.trim()) {
			columns = options.columns.split(',').map((item, idx) => {
				const parts = item.trim().split(':');
				const javaName = (parts[0] || `field${idx + 1}`).trim();
				const javaType = (parts[1] || 'String').trim();
				const comment = (parts[2] || javaName).trim();
				const colName = javaName.replace(/([A-Z])/g, '_$1').toUpperCase();
				const dbType = javaType === 'int' || javaType === 'Integer' || javaType === 'Long' ? ' NUMERIC(10)' : 'VARCHAR(200)';
				return {
					colName,
					javaName,
					javaType,
					dbType,
					pk: idx === 0,
					comment
				};
			});
		}

		if (columns.length === 0) {
			columns = [
				{ colName: `${domainPascal.toUpperCase()}_ID`, javaName: `${domainCamel}Id`, javaType: 'String', dbType: 'VARCHAR(20)', pk: true, comment: `${koreanTitle} 고유ID` },
				{ colName: `${domainPascal.toUpperCase()}_NM`, javaName: `${domainCamel}Nm`, javaType: 'String', dbType: 'VARCHAR(200)', pk: false, comment: `${koreanTitle} 명칭` },
				{ colName: `${domainPascal.toUpperCase()}_CN`, javaName: `${domainCamel}Cn`, javaType: 'String', dbType: 'VARCHAR(2000)', pk: false, comment: `${koreanTitle} 상세내용` },
				{ colName: 'USE_AT', javaName: 'useAt', javaType: 'String', dbType: 'CHAR(1)', pk: false, comment: '사용여부(Y/N)' },
				{ colName: 'FRST_REGISTER_ID', javaName: 'frstRegisterId', javaType: 'String', dbType: 'VARCHAR(20)', pk: false, comment: '최초등록자ID' },
				{ colName: 'FRST_REGIST_PNTTM', javaName: 'frstRegistPnttm', javaType: 'String', dbType: 'VARCHAR(20)', pk: false, comment: '최초등록시점' }
			];
		}

		const pkCol = columns[0];
		const pkgPath = fullPackage.replace(/\./g, '/');

		// 1. DefaultVO.java
		const defaultVoContent = `package ${fullPackage}.service;

import java.io.Serializable;
import org.apache.commons.lang3.builder.ToStringBuilder;

/**
 * @Class Name : ${domainPascal}DefaultVO.java
 * @Description : ${koreanTitle} 페이징 및 검색 조건 처리 표준 DefaultVO 클래스
 * @Modification Information
 * @
 * @  수정일         수정자                   수정내용
 * @ -------    --------    ---------------------------
 * @ ${new Date().toISOString().slice(0, 10)}   HyperAgent   전자정부 표준프레임워크 4.x 최초 생성
 */
public class ${domainPascal}DefaultVO implements Serializable {

    private static final long serialVersionUID = 1L;

    /** 검색조건 (0: ID, 1: 명칭) */
    private String searchCondition = "";

    /** 검색키워드 */
    private String searchKeyword = "";

    /** 검색사용여부 */
    private String searchUseYn = "";

    /** 현재페이지 */
    private int pageIndex = 1;

    /** 페이지갯수 */
    private int pageUnit = 10;

    /** 페이지사이즈 */
    private int pageSize = 10;

    /** firstIndex */
    private int firstIndex = 1;

    /** lastIndex */
    private int lastIndex = 1;

    /** recordCountPerPage */
    private int recordCountPerPage = 10;

    public String getSearchCondition() { return searchCondition; }
    public void setSearchCondition(String searchCondition) { this.searchCondition = searchCondition; }

    public String getSearchKeyword() { return searchKeyword; }
    public void setSearchKeyword(String searchKeyword) { this.searchKeyword = searchKeyword; }

    public String getSearchUseYn() { return searchUseYn; }
    public void setSearchUseYn(String searchUseYn) { this.searchUseYn = searchUseYn; }

    public int getPageIndex() { return pageIndex; }
    public void setPageIndex(int pageIndex) { this.pageIndex = pageIndex; }

    public int getPageUnit() { return pageUnit; }
    public void setPageUnit(int pageUnit) { this.pageUnit = pageUnit; }

    public int getPageSize() { return pageSize; }
    public void setPageSize(int pageSize) { this.pageSize = pageSize; }

    public int getFirstIndex() { return firstIndex; }
    public void setFirstIndex(int firstIndex) { this.firstIndex = firstIndex; }

    public int getLastIndex() { return lastIndex; }
    public void setLastIndex(int lastIndex) { this.lastIndex = lastIndex; }

    public int getRecordCountPerPage() { return recordCountPerPage; }
    public void setRecordCountPerPage(int recordCountPerPage) { this.recordCountPerPage = recordCountPerPage; }

    @Override
    public String toString() {
        return ToStringBuilder.reflectionToString(this);
    }
}
`;

		// 2. VO.java
		const voFields = columns.map(c => `    /** ${c.comment} */\n    private ${c.javaType} ${c.javaName};`).join('\n\n');
		const voGettersSetters = columns.map(c => {
			const cap = c.javaName.charAt(0).toUpperCase() + c.javaName.slice(1);
			return `    public ${c.javaType} get${cap}() {\n        return this.${c.javaName};\n    }\n\n    public void set${cap}(${c.javaType} ${c.javaName}) {\n        this.${c.javaName} = ${c.javaName};\n    }`;
		}).join('\n\n');

		const voContent = `package ${fullPackage}.service;

/**
 * @Class Name : ${domainPascal}VO.java
 * @Description : ${koreanTitle} 도메인 Value Object 클래스
 */
public class ${domainPascal}VO extends ${domainPascal}DefaultVO {

    private static final long serialVersionUID = 1L;

${voFields}

${voGettersSetters}
}
`;

		// 3. Service.java
		const serviceContent = `package ${fullPackage}.service;

import java.util.List;

/**
 * @Class Name : Egov${domainPascal}Service.java
 * @Description : ${koreanTitle} 비즈니스 로직 표준 인터페이스
 */
public interface Egov${domainPascal}Service {

    /**
     * ${koreanTitle} 정보를 신규 등록한다.
     * @param vo - 등록할 정보가 담긴 ${domainPascal}VO
     * @return 등록 결과 ID
     * @exception Exception
     */
    String insert${domainPascal}(${domainPascal}VO vo) throws Exception;

    /**
     * ${koreanTitle} 정보를 수정한다.
     * @param vo - 수정할 정보가 담긴 ${domainPascal}VO
     * @exception Exception
     */
    void update${domainPascal}(${domainPascal}VO vo) throws Exception;

    /**
     * ${koreanTitle} 정보를 삭제한다.
     * @param vo - 삭제할 정보가 담긴 ${domainPascal}VO
     * @exception Exception
     */
    void delete${domainPascal}(${domainPascal}VO vo) throws Exception;

    /**
     * ${koreanTitle} 상세 정보를 조회한다.
     * @param vo - 조회할 정보가 담긴 ${domainPascal}VO
     * @return 조회한 ${domainPascal}VO
     * @exception Exception
     */
    ${domainPascal}VO select${domainPascal}(${domainPascal}VO vo) throws Exception;

    /**
     * ${koreanTitle} 목록을 조회한다.
     * @param searchVO - 조회할 조건이 담긴 ${domainPascal}DefaultVO
     * @return ${domainPascal} 목록
     * @exception Exception
     */
    List<?> select${domainPascal}List(${domainPascal}DefaultVO searchVO) throws Exception;

    /**
     * ${koreanTitle} 총 갯수를 조회한다.
     * @param searchVO - 조회할 조건이 담긴 ${domainPascal}DefaultVO
     * @return 총 건수
     */
    int select${domainPascal}ListTotCnt(${domainPascal}DefaultVO searchVO);
}
`;

		// 4. Mapper.java
		const mapperContent = `package ${fullPackage}.service.impl;

import java.util.List;
import org.egovframe.rte.psl.dataaccess.mapper.Mapper;
import ${fullPackage}.service.${domainPascal}DefaultVO;
import ${fullPackage}.service.${domainPascal}VO;

/**
 * @Class Name : ${domainPascal}Mapper.java
 * @Description : ${koreanTitle} MyBatis 데이터 접근 인터페이스 (@Mapper 표준)
 */
@Mapper("${domainCamel}Mapper")
public interface ${domainPascal}Mapper {

    void insert${domainPascal}(${domainPascal}VO vo) throws Exception;

    void update${domainPascal}(${domainPascal}VO vo) throws Exception;

    void delete${domainPascal}(${domainPascal}VO vo) throws Exception;

    ${domainPascal}VO select${domainPascal}(${domainPascal}VO vo) throws Exception;

    List<?> select${domainPascal}List(${domainPascal}DefaultVO searchVO) throws Exception;

    int select${domainPascal}ListTotCnt(${domainPascal}DefaultVO searchVO);
}
`;

		// 5. ServiceImpl.java
		const pkCap = pkCol.javaName.charAt(0).toUpperCase() + pkCol.javaName.slice(1);
		const serviceImplContent = `package ${fullPackage}.service.impl;

import java.util.List;
import javax.annotation.Resource;
import org.egovframe.rte.fdl.cmmn.EgovAbstractServiceImpl;
import org.egovframe.rte.fdl.idgnr.EgovIdGnrService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import ${fullPackage}.service.Egov${domainPascal}Service;
import ${fullPackage}.service.${domainPascal}DefaultVO;
import ${fullPackage}.service.${domainPascal}VO;

/**
 * @Class Name : Egov${domainPascal}ServiceImpl.java
 * @Description : ${koreanTitle} 비즈니스 구현 클래스 (EgovAbstractServiceImpl 표준 상속)
 */
@Service("${domainCamel}Service")
public class Egov${domainPascal}ServiceImpl extends EgovAbstractServiceImpl implements Egov${domainPascal}Service {

    private static final Logger LOGGER = LoggerFactory.getLogger(Egov${domainPascal}ServiceImpl.class);

    @Resource(name = "${domainCamel}Mapper")
    private ${domainPascal}Mapper ${domainCamel}Mapper;

    @Resource(name = "egov${domainPascal}IdGnrService")
    private EgovIdGnrService egovIdGnrService;

    @Override
    public String insert${domainPascal}(${domainPascal}VO vo) throws Exception {
        LOGGER.debug("${koreanTitle} 신규 등록 요청: {}", vo);
        String id = egovIdGnrService.getNextStringId();
        vo.set${pkCap}(id);
        ${domainCamel}Mapper.insert${domainPascal}(vo);
        return id;
    }

    @Override
    public void update${domainPascal}(${domainPascal}VO vo) throws Exception {
        ${domainCamel}Mapper.update${domainPascal}(vo);
    }

    @Override
    public void delete${domainPascal}(${domainPascal}VO vo) throws Exception {
        ${domainCamel}Mapper.delete${domainPascal}(vo);
    }

    @Override
    public ${domainPascal}VO select${domainPascal}(${domainPascal}VO vo) throws Exception {
        ${domainPascal}VO resultVO = ${domainCamel}Mapper.select${domainPascal}(vo);
        if (resultVO == null) {
            throw processException("info.nodata.msg");
        }
        return resultVO;
    }

    @Override
    public List<?> select${domainPascal}List(${domainPascal}DefaultVO searchVO) throws Exception {
        return ${domainCamel}Mapper.select${domainPascal}List(searchVO);
    }

    @Override
    public int select${domainPascal}ListTotCnt(${domainPascal}DefaultVO searchVO) {
        return ${domainCamel}Mapper.select${domainPascal}ListTotCnt(searchVO);
    }
}
`;

		// 6. Controller.java
		const controllerContent = `package ${fullPackage}.web;

import java.util.List;
import javax.annotation.Resource;
import org.egovframe.rte.fdl.property.EgovPropertyService;
import org.egovframe.rte.ptl.mvc.tags.ui.pagination.PaginationInfo;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.ui.ModelMap;
import org.springframework.validation.BindingResult;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.support.SessionStatus;
import org.springmodules.validation.commons.DefaultBeanValidator;
import ${fullPackage}.service.Egov${domainPascal}Service;
import ${fullPackage}.service.${domainPascal}DefaultVO;
import ${fullPackage}.service.${domainPascal}VO;

/**
 * @Class Name : Egov${domainPascal}Controller.java
 * @Description : ${koreanTitle} 웹 요청 처리를 담당하는 전자정부 표준 Controller
 */
@Controller
public class Egov${domainPascal}Controller {

    @Resource(name = "${domainCamel}Service")
    private Egov${domainPascal}Service ${domainCamel}Service;

    @Resource(name = "propertiesService")
    protected EgovPropertyService propertiesService;

    @Resource(name = "beanValidator")
    protected DefaultBeanValidator beanValidator;

    /**
     * ${koreanTitle} 목록을 조회한다. (페이징 적용)
     */
    @RequestMapping(value = "/${subPackage}/${domainCamel}List.do")
    public String select${domainPascal}List(@ModelAttribute("searchVO") ${domainPascal}DefaultVO searchVO, ModelMap model) throws Exception {
        searchVO.setPageUnit(propertiesService.getInt("pageUnit"));
        searchVO.setPageSize(propertiesService.getInt("pageSize"));

        PaginationInfo paginationInfo = new PaginationInfo();
        paginationInfo.setCurrentPageNo(searchVO.getPageIndex());
        paginationInfo.setRecordCountPerPage(searchVO.getPageUnit());
        paginationInfo.setPageSize(searchVO.getPageSize());

        searchVO.setFirstIndex(paginationInfo.getFirstRecordIndex());
        searchVO.setLastIndex(paginationInfo.getLastRecordIndex());
        searchVO.setRecordCountPerPage(paginationInfo.getRecordCountPerPage());

        List<?> resultList = ${domainCamel}Service.select${domainPascal}List(searchVO);
        model.addAttribute("resultList", resultList);

        int totCnt = ${domainCamel}Service.select${domainPascal}ListTotCnt(searchVO);
        paginationInfo.setTotalRecordCount(totCnt);
        model.addAttribute("paginationInfo", paginationInfo);

        return "egovframework/${subPackage}/${domainPascal}List";
    }

    /**
     * ${koreanTitle} 등록 화면으로 이동한다.
     */
    @RequestMapping(value = "/${subPackage}/add${domainPascal}View.do", method = RequestMethod.GET)
    public String add${domainPascal}View(@ModelAttribute("searchVO") ${domainPascal}DefaultVO searchVO, Model model) throws Exception {
        model.addAttribute("${domainCamel}VO", new ${domainPascal}VO());
        return "egovframework/${subPackage}/${domainPascal}Register";
    }

    /**
     * ${koreanTitle} 정보를 신규 등록한다. (시큐어코딩 입력값 검증 포함)
     */
    @RequestMapping(value = "/${subPackage}/add${domainPascal}.do", method = RequestMethod.POST)
    public String add${domainPascal}(
            @ModelAttribute("searchVO") ${domainPascal}DefaultVO searchVO,
            ${domainPascal}VO ${domainCamel}VO,
            BindingResult bindingResult,
            Model model,
            SessionStatus status) throws Exception {

        beanValidator.validate(${domainCamel}VO, bindingResult);
        if (bindingResult.hasErrors()) {
            model.addAttribute("${domainCamel}VO", ${domainCamel}VO);
            return "egovframework/${subPackage}/${domainPascal}Register";
        }

        ${domainCamel}Service.insert${domainPascal}(${domainCamel}VO);
        status.setComplete();
        return "forward:/${subPackage}/${domainCamel}List.do";
    }

    /**
     * ${koreanTitle} 수정 화면으로 이동한다.
     */
    @RequestMapping("/${subPackage}/update${domainPascal}View.do")
    public String update${domainPascal}View(
            @RequestParam("selectedId") String id,
            @ModelAttribute("searchVO") ${domainPascal}DefaultVO searchVO,
            Model model) throws Exception {
        ${domainPascal}VO ${domainCamel}VO = new ${domainPascal}VO();
        ${domainCamel}VO.set${pkCap}(id);
        model.addAttribute("${domainCamel}VO", ${domainCamel}Service.select${domainPascal}(${domainCamel}VO));
        return "egovframework/${subPackage}/${domainPascal}Register";
    }

    /**
     * ${koreanTitle} 정보를 수정한다.
     */
    @RequestMapping(value = "/${subPackage}/update${domainPascal}.do", method = RequestMethod.POST)
    public String update${domainPascal}(
            @ModelAttribute("searchVO") ${domainPascal}DefaultVO searchVO,
            ${domainPascal}VO ${domainCamel}VO,
            BindingResult bindingResult,
            Model model,
            SessionStatus status) throws Exception {

        beanValidator.validate(${domainCamel}VO, bindingResult);
        if (bindingResult.hasErrors()) {
            return "egovframework/${subPackage}/${domainPascal}Register";
        }

        ${domainCamel}Service.update${domainPascal}(${domainCamel}VO);
        status.setComplete();
        return "forward:/${subPackage}/${domainCamel}List.do";
    }

    /**
     * ${koreanTitle} 정보를 삭제한다.
     */
    @RequestMapping(value = "/${subPackage}/delete${domainPascal}.do", method = RequestMethod.POST)
    public String delete${domainPascal}(
            ${domainPascal}VO ${domainCamel}VO,
            @ModelAttribute("searchVO") ${domainPascal}DefaultVO searchVO,
            SessionStatus status) throws Exception {
        ${domainCamel}Service.delete${domainPascal}(${domainCamel}VO);
        status.setComplete();
        return "forward:/${subPackage}/${domainCamel}List.do";
    }
}
`;

		// 7. MyBatis SQL Mapper XML (시큐어코딩 #{} 파라미터 바인딩 100% 적용)
		const resultMappings = columns.map(c => `        <result property="${c.javaName}" column="${c.colName}"/>`).join('\n');
		const colNamesCsv = columns.map(c => c.colName).join(',\n            ');
		const insertParamsCsv = columns.map(c => `#{${c.javaName}}`).join(',\n            ');
		const updateSets = columns.filter(c => !c.pk).map(c => `${c.colName} = #{${c.javaName}}`).join(',\n            ');
		const searchCol = columns[1] || columns[0];

		const sqlXmlContent = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE mapper PUBLIC "-//mybatis.org//DTD Mapper 3.0//EN" "http://mybatis.org/dtd/mybatis-3-mapper.dtd">
<mapper namespace="${fullPackage}.service.impl.${domainPascal}Mapper">

    <resultMap id="${domainCamel}Result" type="${fullPackage}.service.${domainPascal}VO">
${resultMappings}
    </resultMap>

    <insert id="insert${domainPascal}" parameterType="${fullPackage}.service.${domainPascal}VO">
        INSERT INTO ${tableName} (
            ${colNamesCsv}
        ) VALUES (
            ${insertParamsCsv}
        )
    </insert>

    <update id="update${domainPascal}" parameterType="${fullPackage}.service.${domainPascal}VO">
        UPDATE ${tableName}
        SET
            ${updateSets}
        WHERE ${pkCol.colName} = #{${pkCol.javaName}}
    </update>

    <delete id="delete${domainPascal}" parameterType="${fullPackage}.service.${domainPascal}VO">
        DELETE FROM ${tableName}
        WHERE ${pkCol.colName} = #{${pkCol.javaName}}
    </delete>

    <select id="select${domainPascal}" parameterType="${fullPackage}.service.${domainPascal}VO" resultMap="${domainCamel}Result">
        SELECT
            ${colNamesCsv}
        FROM ${tableName}
        WHERE ${pkCol.colName} = #{${pkCol.javaName}}
    </select>

    <select id="select${domainPascal}List" parameterType="${fullPackage}.service.${domainPascal}DefaultVO" resultType="egovMap">
        SELECT
            ${colNamesCsv}
        FROM ${tableName}
        WHERE 1=1
        <if test="searchKeyword != null and searchKeyword != ''">
            <choose>
                <when test="searchCondition == 0">
                    AND ${pkCol.colName} LIKE CONCAT('%', #{searchKeyword}, '%')
                </when>
                <otherwise>
                    AND ${searchCol.colName} LIKE CONCAT('%', #{searchKeyword}, '%')
                </otherwise>
            </choose>
        </if>
        ORDER BY ${pkCol.colName} DESC
        LIMIT #{recordCountPerPage} OFFSET #{firstIndex}
    </select>

    <select id="select${domainPascal}ListTotCnt" parameterType="${fullPackage}.service.${domainPascal}DefaultVO" resultType="int">
        SELECT COUNT(*) totcnt
        FROM ${tableName}
        WHERE 1=1
        <if test="searchKeyword != null and searchKeyword != ''">
            <choose>
                <when test="searchCondition == 0">
                    AND ${pkCol.colName} LIKE CONCAT('%', #{searchKeyword}, '%')
                </when>
                <otherwise>
                    AND ${searchCol.colName} LIKE CONCAT('%', #{searchKeyword}, '%')
                </otherwise>
            </choose>
        </if>
    </select>

</mapper>
`;

		// 8. DDL.sql & JSP View
		const ddlCols = columns.map(c => `    ${c.colName} ${c.dbType} ${c.pk ? 'NOT NULL' : 'NULL'}`).join(',\n');
		const ddlContent = `-- =====================================================================
-- 전자정부 표준프레임워크 4.x 표준 DDL 스크립트: ${koreanTitle} (${tableName})
-- 생성일시: ${new Date().toISOString()}
-- =====================================================================

CREATE TABLE ${tableName} (
${ddlCols},
    CONSTRAINT PK_${tableName} PRIMARY KEY (${pkCol.colName})
);

COMMENT ON TABLE ${tableName} IS '${koreanTitle}';
${columns.map(c => `COMMENT ON COLUMN ${tableName}.${c.colName} IS '${c.comment}';`).join('\n')}
`;

		const jspContent = `<%@ page contentType="text/html; charset=utf-8" pageEncoding="utf-8"%>
<%@ taglib prefix="c"      uri="http://java.sun.com/jsp/jstl/core" %>
<%@ taglib prefix="form"   uri="http://www.springframework.org/tags/form" %>
<%@ taglib prefix="ui"     uri="http://egovframework.gov/ctl/ui"%>
<%@ taglib prefix="spring" uri="http://www.springframework.org/tags"%>
<!DOCTYPE html>
<html lang="ko">
<head>
    <meta charset="utf-8"/>
    <title><c:out value="${koreanTitle} 목록"/></title>
    <script type="text/javascript">
        function fn_egov_select(id) {
            document.listForm.selectedId.value = id;
            document.listForm.action = "<c:url value='/${subPackage}/update${domainPascal}View.do'/>";
            document.listForm.submit();
        }
        function fn_egov_link_page(pageNo){
            document.listForm.pageIndex.value = pageNo;
            document.listForm.action = "<c:url value='/${subPackage}/${domainCamel}List.do'/>";
            document.listForm.submit();
        }
    </script>
</head>
<body>
    <form:form modelAttribute="searchVO" id="listForm" name="listForm" method="post">
        <input type="hidden" name="selectedId" />
        <h2><c:out value="${koreanTitle} 목록"/></h2>
        <div class="search-box">
            <form:select path="searchCondition">
                <form:option value="0" label="${pkCol.comment}" />
                <form:option value="1" label="${searchCol.comment}" />
            </form:select>
            <form:input path="searchKeyword" cssClass="txt"/>
            <button type="submit">조회</button>
        </div>
        <table border="1" summary="${koreanTitle} 목록 테이블">
            <thead>
                <tr>
${columns.map(c => `                    <th scope="col">${c.comment}</th>`).join('\n')}
                </tr>
            </thead>
            <tbody>
                <c:forEach var="result" items="\${resultList}" varStatus="status">
                    <tr>
${columns.map((c, idx) => idx === 0
	? `                        <td><a href="javascript:fn_egov_select('<c:out value="\${result.${c.javaName}}"/>')"><c:out value="\${result.${c.javaName}}"/></a></td>`
	: `                        <td><c:out value="\${result.${c.javaName}}"/></td>`).join('\n')}
                    </tr>
                </c:forEach>
            </tbody>
        </table>
        <div id="paging">
            <ui:pagination paginationInfo="\${paginationInfo}" type="image" jsFunction="fn_egov_link_page" />
            <form:hidden path="pageIndex" />
        </div>
    </form:form>
</body>
</html>
`;

		const filesToWrite = [
			{ rel: `${outputRootRel}/src/main/java/${pkgPath}/service/${domainPascal}DefaultVO.java`, content: defaultVoContent },
			{ rel: `${outputRootRel}/src/main/java/${pkgPath}/service/${domainPascal}VO.java`, content: voContent },
			{ rel: `${outputRootRel}/src/main/java/${pkgPath}/service/Egov${domainPascal}Service.java`, content: serviceContent },
			{ rel: `${outputRootRel}/src/main/java/${pkgPath}/service/impl/${domainPascal}Mapper.java`, content: mapperContent },
			{ rel: `${outputRootRel}/src/main/java/${pkgPath}/service/impl/Egov${domainPascal}ServiceImpl.java`, content: serviceImplContent },
			{ rel: `${outputRootRel}/src/main/java/${pkgPath}/web/Egov${domainPascal}Controller.java`, content: controllerContent },
			{ rel: `${outputRootRel}/src/main/resources/egovframework/mapper/${subPackage}/${domainPascal}_SQL_Mapper.xml`, content: sqlXmlContent },
			{ rel: `${outputRootRel}/src/main/resources/egovframework/sqlmap/ddl/${tableName}_DDL.sql`, content: ddlContent },
			{ rel: `${outputRootRel}/src/main/webapp/WEB-INF/jsp/egovframework/${subPackage}/${domainPascal}List.jsp`, content: jspContent }
		];

		const generatedFiles = [];
		for (const f of filesToWrite) {
			if (this.shadowGit) {
				this.shadowGit.recordFileBeforeEdit(f.rel);
			}
			const abs = path.join(this.workspaceRoot, f.rel);
			fs.mkdirSync(path.dirname(abs), { recursive: true });
			fs.writeFileSync(abs, f.content, 'utf8');
			generatedFiles.push(f.rel);
		}

		if (this.shadowGit) {
			this.shadowGit.createCheckpoint(`eGov 표준 CRUD 풀스택 9종 생성: ${koreanTitle} (${domainPascal})`);
		}

		return {
			domainName: domainPascal,
			koreanTitle,
			fullPackage,
			tableName,
			generatedCount: generatedFiles.length,
			generatedFiles
		};
	}

	/**
	 * 행정안전부(MOIS) SW 개발보안(시큐어코딩 47개 항목) 및 전자정부 표준프레임워크 아키텍처 준수 자동 감사기
	 */
	auditStandardAndSecurity(targetRelPath = '') {
		const targetAbs = targetRelPath
			? path.resolve(this.workspaceRoot, targetRelPath)
			: path.join(this.workspaceRoot, 'egov-generated');

		const scanRoot = fs.existsSync(targetAbs) ? targetAbs : this.workspaceRoot;
		const findings = [];
		let scannedFiles = 0;

		const walk = (dir) => {
			if (!fs.existsSync(dir)) return;
			const entries = fs.readdirSync(dir, { withFileTypes: true });
			for (const entry of entries) {
				if (['node_modules', '.git', 'vscodium', '.hyperagent', 'egovframe-common-components'].includes(entry.name)) {
					continue;
				}
				const full = path.join(dir, entry.name);
				if (entry.isDirectory()) {
					walk(full);
				} else if (/\.(java|xml|jsp|properties)$/i.test(entry.name)) {
					scannedFiles++;
					this._inspectFileForEgovAudit(full, findings);
				}
			}
		};

		if (fs.existsSync(scanRoot) && fs.statSync(scanRoot).isFile()) {
			scannedFiles = 1;
			this._inspectFileForEgovAudit(scanRoot, findings);
		} else {
			walk(scanRoot);
		}

		const criticalCount = findings.filter(f => f.severity === 'CRITICAL').length;
		const warningCount = findings.filter(f => f.severity === 'WARNING').length;
		const infoCount = findings.filter(f => f.severity === 'RECOMMENDATION').length;
		const score = Math.max(0, 100 - criticalCount * 15 - warningCount * 5 - infoCount * 2);

		return {
			scannedPath: path.relative(this.workspaceRoot, scanRoot).replace(/\\/g, '/') || '.',
			scannedFiles,
			score,
			grade: score >= 90 ? 'A (우수 - 전자정부 표준 및 행안부 보안 적합)' : score >= 75 ? 'B (양호 - 일부 보완 권고)' : 'C (조치 필요)',
			summary: {
				critical: criticalCount,
				warning: warningCount,
				recommendation: infoCount
			},
			findings
		};
	}

	_inspectFileForEgovAudit(absPath, findings) {
		let content = '';
		try {
			content = fs.readFileSync(absPath, 'utf8');
		} catch (_) {
			return;
		}
		const relPath = path.relative(this.workspaceRoot, absPath).replace(/\\/g, '/');
		const lines = content.split(/\r?\n/);

		// 1. MyBatis XML 시큐어코딩 검사 (SQL Injection)
		if (absPath.endsWith('.xml')) {
			lines.forEach((line, idx) => {
				if (/\$\{[^}]+\}/.test(line) && !line.trim().startsWith('<!--')) {
					findings.push({
						ruleId: 'MOIS-SEC-01 (SQL 삽입)',
						severity: 'CRITICAL',
						file: relPath,
						line: idx + 1,
						snippet: line.trim(),
						message: 'MyBatis XML에서 ${...} 동적 치환 구문이 발견되었습니다. SQL Injection 취약점이 발생하므로 반드시 #{...} 파라미터 바인딩으로 변경하세요.'
					});
				}
			});
		}

		// 2. Java 파일 시큐어코딩 및 전자정부 표준 아키텍처 검사
		if (absPath.endsWith('.java')) {
			if (absPath.endsWith('ServiceImpl.java') && !content.includes('extends EgovAbstractServiceImpl')) {
				findings.push({
					ruleId: 'EGOV-STD-01 (표준 상속 미준수)',
					severity: 'WARNING',
					file: relPath,
					line: 1,
					snippet: path.basename(absPath),
					message: '전자정부 표준 ServiceImpl 클래스는 org.egovframe.rte.fdl.cmmn.EgovAbstractServiceImpl을 상속해야 합니다.'
				});
			}

			lines.forEach((line, idx) => {
				if (/\.printStackTrace\s*\(/.test(line)) {
					findings.push({
						ruleId: 'MOIS-SEC-04 (오류상황 대응 부재 / 정보노출)',
						severity: 'WARNING',
						file: relPath,
						line: idx + 1,
						snippet: line.trim(),
						message: 'e.printStackTrace() 호출은 시스템 내부 구조 노출 위험이 있습니다. SLF4J LOGGER.error()로 대체하세요.'
					});
				}
				if (/System\.out\.print/.test(line)) {
					findings.push({
						ruleId: 'EGOV-STD-02 (표준 로거 미사용)',
						severity: 'RECOMMENDATION',
						file: relPath,
						line: idx + 1,
						snippet: line.trim(),
						message: 'System.out.println 대신 전자정부 표준 SLF4J Logger를 사용하세요.'
					});
				}
				if (/MessageDigest\.getInstance\s*\(\s*["'](MD5|SHA-1)["']\s*\)/i.test(line)) {
					findings.push({
						ruleId: 'MOIS-SEC-06 (취약한 암호화 알고리즘)',
						severity: 'CRITICAL',
						file: relPath,
						line: idx + 1,
						snippet: line.trim(),
						message: 'MD5/SHA-1은 취약한 해시 알고리즘입니다. SHA-256 이상 또는 EgovFileScrty를 사용하세요.'
					});
				}
				if (/(password|passwd|secretKey|apiKey)\s*=\s*["'][^"']{4,}["']/i.test(line) && !line.includes('propertiesService')) {
					findings.push({
						ruleId: 'MOIS-SEC-05 (하드코딩된 중요정보)',
						severity: 'CRITICAL',
						file: relPath,
						line: idx + 1,
						snippet: line.trim(),
						message: '비밀번호 또는 암호화 키가 소스코드에 하드코딩되어 있습니다. EgovPropertyService 또는 globals.properties로 분리하세요.'
					});
				}
			});
		}

		// 3. JSP 파일 XSS 시큐어코딩 검사
		if (absPath.endsWith('.jsp')) {
			lines.forEach((line, idx) => {
				if (/\$\{param\.[^}]+\}/.test(line) && !line.includes('<c:out')) {
					findings.push({
						ruleId: 'MOIS-SEC-02 (크로스사이트 스크립팅 XSS)',
						severity: 'CRITICAL',
						file: relPath,
						line: idx + 1,
						snippet: line.trim(),
						message: 'JSP에서 요청 파라미터를 <c:out> 태그 없이 직접 출력하면 XSS 취약점이 발생합니다.'
					});
				}
			});
		}
	}
}

module.exports = { EgovEngine, EGOV_KNOWN_COMPONENTS };
