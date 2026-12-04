/**
 * 자연어(한국어) 요청 → 전자정부 업무 생성 의도 해석기
 *
 * LLM 을 쓸 수 없을 때(폐쇄망, 무료 API 한도 초과)에도 "공지사항 게시판 만들어줘" 같은
 * 요청을 처리하기 위한 규칙 기반 해석이다. 사전에 없는 말은 추측하지 않고 일반 이름(Item, colN)으로 둔다.
 */

// 업무명(한글) → 영문 도메인명
const DOMAIN_WORDS = [
	['공지사항', 'Notice'], ['공지', 'Notice'], ['자유게시판', 'FreeBoard'], ['게시판', 'Board'], ['게시글', 'Article'], ['게시물', 'Article'],
	['자료실', 'Archive'], ['질문답변', 'Qna'], ['묻고답하기', 'Qna'], ['자주묻는질문', 'Faq'], ['문의', 'Inquiry'], ['민원', 'Complaint'],
	['회원', 'Member'], ['사용자', 'UserInfo'], ['직원', 'Employee'], ['사원', 'Employee'], ['부서', 'Department'], ['조직', 'Organization'],
	['고객', 'Customer'], ['거래처', 'Partner'], ['업체', 'Company'], ['기관', 'Institution'],
	['자산', 'Asset'], ['장비', 'Equipment'], ['비품', 'Supply'], ['재고', 'Inventory'], ['상품', 'Product'], ['제품', 'Product'], ['품목', 'Item'],
	['주문', 'PurchaseOrder'], ['계약', 'Contract'], ['결재', 'Approval'], ['예산', 'Budget'], ['정산', 'Settlement'], ['결제', 'Payment'],
	['예약', 'Reservation'], ['일정', 'Schedule'], ['회의실', 'MeetingRoom'], ['회의', 'Meeting'], ['행사', 'Event'], ['교육', 'Training'], ['강좌', 'Course'],
	['설문', 'Survey'], ['신청', 'Application'], ['접수', 'Reception'], ['복지', 'Welfare'], ['바우처', 'Voucher'], ['증명서', 'Certificate'],
	['시설', 'Facility'], ['차량', 'Vehicle'], ['도서', 'Book'], ['문서', 'Document'], ['파일', 'FileInfo'], ['코드', 'CommonCode'], ['메뉴', 'Menu'],
	['프로젝트', 'ProjectInfo'], ['과제', 'Task'], ['업무', 'Work'], ['할일', 'Todo'], ['할 일', 'Todo'], ['메모', 'Memo'], ['일지', 'Journal'], ['보고서', 'Report'],
	['점검', 'Inspection'], ['장애', 'Incident'], ['이력', 'History'], ['통계', 'Statistics'], ['방문', 'Visit'], ['채용', 'Recruit']
];

// 항목명(한글) → [javaName, type, length?]
const COLUMN_WORDS = [
	['제목', 'sj', 'String', 100], ['내용', 'cn', 'text', 2000], ['본문', 'cn', 'text', 2000], ['설명', 'dc', 'text', 1000], ['비고', 'rm', 'text', 500],
	['이름', 'nm', 'String', 50], ['성명', 'nm', 'String', 50], ['명칭', 'nm', 'String', 100],
	['작성자', 'writerNm', 'String', 50], ['등록자', 'registerNm', 'String', 50], ['담당자', 'chargerNm', 'String', 50], ['신청자', 'applcntNm', 'String', 50],
	['등록일', 'registDe', 'date'], ['작성일', 'writngDe', 'date'], ['게시일', 'pubDe', 'date'], ['시작일', 'beginDe', 'date'], ['종료일', 'endDe', 'date'],
	['신청일', 'reqstDe', 'date'], ['접수일', 'rceptDe', 'date'], ['생년월일', 'brthdy', 'date'], ['날짜', 'de', 'date'], ['일자', 'de', 'date'],
	['사용여부', 'useAt', 'yn'], ['공개여부', 'othbcAt', 'yn'], ['삭제여부', 'deleteAt', 'yn'], ['완료여부', 'comptAt', 'yn'], ['승인여부', 'confmAt', 'yn'],
	['조회수', 'rdcnt', 'int'], ['수량', 'qy', 'int'], ['금액', 'amount', 'long'], ['가격', 'pc', 'long'], ['단가', 'untpc', 'long'], ['인원', 'nmpr', 'int'], ['순서', 'ordr', 'int'], ['정원', 'psncpa', 'int'],
	['전화번호', 'telno', 'String', 20], ['연락처', 'cttpc', 'String', 20], ['휴대폰', 'mbtlnum', 'String', 20], ['이메일', 'email', 'String', 100], ['주소', 'adres', 'String', 200],
	['상태', 'sttus', 'String', 20], ['구분', 'se', 'String', 20], ['분류', 'cl', 'String', 50], ['유형', 'ty', 'String', 50], ['종류', 'knd', 'String', 50], ['등급', 'grad', 'String', 20],
	['부서', 'deptNm', 'String', 50], ['소속', 'psitn', 'String', 50], ['직급', 'clsf', 'String', 30], ['위치', 'lc', 'String', 200], ['장소', 'place', 'String', 200],
	['코드', 'code', 'String', 20], ['번호', 'no', 'String', 30], ['첨부파일', 'atchFileNm', 'String', 200], ['링크', 'url', 'String', 300], ['키워드', 'kwrd', 'String', 100]
];

const CREATE_VERB = /(만들어|만들기|만들자|생성해|생성하|개발해|개발하|구현해|구현하|추가해|추가하|짜줘|짜 줘|구축해|구축하)/;
const NOT_DOMAIN_REQUEST = /egov_scaffold|egov_monolith|마이크로서비스|\bmsa\b|레시피|recipe|산출물|온톨로지|그래프|테스트\s*코드|단위\s*테스트|\.(js|ts|py|java|md|json|html|css)\b/i;
const NOISE_WORDS = /전자정부|표준프레임워크|프레임워크|표준|자카르타|jakarta|스프링\s*부트|spring\s*boot|egov(frame)?|기반(으로|의)?|으로|프로젝트(에|를|로)?|화면|페이지|기능|시스템|서비스|프로그램|모듈|업무|crud|새로운|새로|새|간단한|간단히|하나|좀|한번|주세요|줘요|줘|해줘|해주세요|그리고|실행(까지|도|해|시켜)?|빌드(까지|도)?|바로|및/gi;

function pascal(s) {
	return String(s).replace(/[^A-Za-z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean).map(w => w.charAt(0).toUpperCase() + w.slice(1)).join('');
}

/**
 * 한글 업무명에서 영문 도메인명을 정한다. 사전에 없으면 ''.
 */
function toDomainName(koreanTitle) {
	// 업무명에서 가장 앞에 나오는 낱말을 따른다 (같은 위치면 긴 낱말). 예: "복지 신청" → Welfare
	const compact = koreanTitle.replace(/\s+/g, '');
	let best = null;
	for (const [ko, en] of DOMAIN_WORDS) {
		const word = ko.replace(/\s+/g, '');
		const at = compact.indexOf(word);
		if (at < 0) continue;
		if (!best || at < best.at || (at === best.at && word.length > best.len)) best = { at, len: word.length, en };
	}
	return best ? best.en : '';
}

/**
 * "제목, 내용, 작성자" → 컬럼 정의 문자열. PK 는 자동으로 앞에 붙는다.
 */
function toColumns(listText, domainCamel, koreanTitle, opts = {}) {
	const withPk = opts.withPk !== false;
	const names = listText.split(/[,，、\/]|\s+(?:및|와|과|그리고)\s+|(?<=[가-힣])(?:와|과|이랑|랑|하고)\s+/).map(s => s.trim().replace(/(을|를|이|가|은|는|도)$/, '')).filter(s => s && s.length <= 20);
	if (!names.length) return '';
	const used = new Set(opts.taken || []);
	const cols = withPk ? [`${domainCamel}Id:String:${koreanTitle} ID`] : [];
	names.forEach((name, i) => {
		const required = /\(필수\)|\*$|필수$/.test(name);
		const label = name.replace(/\(필수\)|\*$|\s*필수$/g, '').trim();
		const compactLabel = label.replace(/\s+/g, '');
		let hit = COLUMN_WORDS.find(([ko]) => compactLabel === ko) || COLUMN_WORDS.find(([ko]) => compactLabel.includes(ko));
		if (!hit) {
			// 사전에 없는 항목은 끝말로 형식만 정한다 (이름은 일반 이름)
			if (/명$/.test(compactLabel)) hit = ['', 'nm', 'String', 100];
			else if (/(일|일자|날짜|기한)$/.test(compactLabel)) hit = ['', `date${i + 1}`, 'date'];
			else if (/여부$/.test(compactLabel)) hit = ['', `flag${i + 1}`, 'yn'];
			else if (/(금액|비용|요금|가격)$/.test(compactLabel)) hit = ['', `amount${i + 1}`, 'long'];
			else if (/(수량|건수|횟수|개수|인원수|점수)$/.test(compactLabel)) hit = ['', `count${i + 1}`, 'int'];
		}
		let javaName = hit ? hit[1] : (/^[A-Za-z][A-Za-z0-9_]*$/.test(label) ? label : `col${i + 1}`);
		// 흔한 짧은 이름은 도메인 접두어를 붙인다 (noticeSj, noticeCn)
		if (hit && /^(sj|cn|dc|rm|nm|de|se|cl|ty|no|code|sttus)$/.test(javaName)) javaName = `${domainCamel}${javaName.charAt(0).toUpperCase()}${javaName.slice(1)}`;
		while (used.has(javaName)) javaName += '2';
		used.add(javaName);
		const type = hit ? hit[2] : 'String';
		const length = hit && hit[3] ? `:${hit[3]}` : '';
		cols.push(`${javaName}:${type}:${label}${length}${required || (withPk && i === 0) ? ':required' : ''}`);
	});
	return cols.join(', ');
}

/**
 * 요청문을 해석한다. 업무 생성 요청이 아니면 null.
 * @returns {{domains: Array<{domainName, koreanTitle, columns}>, newProject: boolean, projectName: string, run: boolean}|null}
 */
function parseVibeIntent(prompt) {
	const p = String(prompt || '').trim();
	if (!p || !CREATE_VERB.test(p) || NOT_DOMAIN_REQUEST.test(p)) return null;

	const run = /실행|띄워|구동|돌려/.test(p);
	const newProject = /(새|신규)\s*프로젝트|프로젝트\s*(를|을)?\s*(새로|하나)?\s*(만들|생성)/.test(p);
	const projectNameMatch = p.match(/프로젝트\s*(?:명|이름)\s*(?:은|는|:|=)?\s*["'`]?([A-Za-z][\w\-]{1,40})/);

	// 항목 지정: "항목은 제목, 내용, 작성자" / "컬럼: ..." / "(제목, 내용)"
	let columnText = '';
	const colMatch = p.match(/(?:항목|컬럼|필드|칼럼)\s*(?:은|는|으로|로|:|=)?\s*([^.。\n]+?)(?:\s*(?:로|으로)\s*(?:해|하)|\s*(?:을|를)?\s*(?:넣|포함|가진|갖는)|[.。\n]|$)/) || p.match(/\(([^()]*[,，、][^()]*)\)/);
	let body = p;
	if (colMatch) {
		columnText = colMatch[1].replace(CREATE_VERB, '').replace(/(줘|주세요|해).*$/, '').trim();
		body = p.replace(colMatch[0], ' ');
	}

	// 업무명: 생성 동사 앞부분에서 잡음 단어를 걷어낸 나머지
	body = body.replace(/(새|신규)?\s*프로젝트\s*(를|을)?\s*(새로|하나)?\s*(만들고|만들어서|만든\s*(뒤|다음|후)에?|생성하고|생성해서|생성한\s*(뒤|다음|후)에?)/g, ' ');
	const beforeVerb = body.split(CREATE_VERB)[0];
	const titles = beforeVerb
		.replace(/프로젝트\s*(?:명|이름)\s*(?:은|는|:|=)?\s*["'`]?[A-Za-z][\w\-]*["'`]?/g, ' ')
		.split(/\s*(?:,|와|과|하고|랑|이랑|및)\s+/)
		.map(t => t.replace(NOISE_WORDS, ' ').replace(/["'`]/g, '').replace(/\s+/g, ' ').trim().replace(/^(로|으로|에서|에)\s+/, '').replace(/(을|를|이|가|은|는|도|에|의)$/, '').trim())
		.filter(t => t && t.length <= 30 && /[가-힣A-Za-z]/.test(t));

	const domains = [];
	const seen = new Set();
	for (const title of titles) {
		const english = /^[A-Za-z][A-Za-z0-9 ]*$/.test(title) ? pascal(title) : toDomainName(title);
		let domainName = english || 'Item';
		for (let n = 2; seen.has(domainName); n++) domainName = `${english || 'Item'}${n}`;
		seen.add(domainName);
		const koreanTitle = /관리|게시판|목록|자료실|현황$/.test(title) || !/[가-힣]/.test(title) ? title : `${title} 관리`;
		const camel = domainName.charAt(0).toLowerCase() + domainName.slice(1);
		domains.push({ domainName, koreanTitle, columns: columnText ? toColumns(columnText, camel, koreanTitle) : '', guessed: !english });
	}
	if (!domains.length && !newProject) return null;

	return { domains, newProject, projectName: projectNameMatch ? projectNameMatch[1] : '', run };
}

/**
 * 기존 업무 수정 요청 해석. "공지사항에 첨부파일, 종료일 항목 추가해줘" / "공지사항에서 조회수 빼줘"
 * 대상 업무가 실제로 있는지는 호출하는 쪽에서 확인한다.
 * @returns {{target: string, addText: string, removeText: string}|null}
 */
function parseModifyIntent(prompt) {
	const p = String(prompt || '').trim().replace(/[.。!]+$/, '');
	if (!p) return null;
	const tail = /(?:\s*(?:항목|컬럼|칼럼|필드))?(?:들)?(?:을|를)?\s*/.source;
	const add = p.match(new RegExp(/^(.+?)(?:에다가|에다|에는|에)\s+(.+?)/.source + tail + /(?:추가|넣어|더해)/.source));
	const remove = p.match(new RegExp(/^(.+?)(?:에서는|에서|의)\s+(.+?)/.source + tail + /(?:빼|삭제|제거|없애|지워)/.source));
	const clean = (t) => t.replace(/(업무|화면|게시판\s*화면)$/, '').trim();
	if (add) return { target: clean(add[1]), addText: add[2].trim(), removeText: '' };
	if (remove) return { target: clean(remove[1]), addText: '', removeText: remove[2].trim() };
	return null;
}

module.exports = { parseVibeIntent, parseModifyIntent, toDomainName, toColumns };
