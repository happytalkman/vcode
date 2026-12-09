/**
 * 전자정부 표준프레임워크 Boot(5.x · Spring Boot 3 · Jakarta EE) 업무 골격 생성기
 *
 * 공식 egovframe-boot-sample-java-config 의 관례를 따른다.
 *  - Controller → Service 인터페이스 → ServiceImpl(EgovAbstractServiceImpl) → @EgovMapper → MyBatis XML
 *  - 생성자 주입, jakarta Bean Validation(@Valid), PaginationInfo, EgovIdGnrService(IDS 테이블)
 *  - Thymeleaf 화면(목록/등록·수정), 출력은 th:text / th:field 만 사용
 *  - 프로젝트의 mapperLocations, DB 초기화 스크립트를 찾아 그 자리에 반영
 *
 * Lombok 등 선택 의존성에 기대지 않도록 순수 Java 로 생성한다.
 */
const fs = require('fs');
const path = require('path');

/**
 * 파일 쓰기. Windows 에서 백신·파일 감시기가 방금 쓴 파일을 잠깐 잡고 있으면
 * EBUSY/EPERM/UNKNOWN 으로 실패하므로 짧게 기다렸다가 다시 시도한다.
 */
const TRANSIENT_FS_ERRORS = new Set(['EBUSY', 'EPERM', 'EACCES', 'UNKNOWN']);
const pauseMs = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function writeFileSafe(abs, content) {
	for (let attempt = 0; ; attempt++) {
		try {
			fs.writeFileSync(abs, content, 'utf8');
			return;
		} catch (e) {
			if (attempt >= 5 || !TRANSIENT_FS_ERRORS.has(e.code)) throw e;
			pauseMs(60 * (attempt + 1));
		}
	}
}

/**
 * 파일을 읽는다. 파일이 없을 때만 '' 를 돌려준다.
 * 잠깐 잠긴 파일(위와 같은 이유)은 다시 시도하고, 끝내 읽지 못하면 예외를 던진다.
 * 읽기 실패를 "빈 파일"로 넘기면 호출부가 그 파일을 새 내용만으로 덮어써 기존 내용을 잃는다.
 */
function readIf(abs) {
	for (let attempt = 0; ; attempt++) {
		try {
			return fs.readFileSync(abs, 'utf8');
		} catch (e) {
			if (e.code === 'ENOENT' || e.code === 'ENOTDIR' || e.code === 'EISDIR') return '';
			if (attempt >= 5 || !TRANSIENT_FS_ERRORS.has(e.code)) {
				throw new Error(`파일을 읽지 못했습니다: ${abs} (${e.code || e.message}). 다른 프로그램이 파일을 잡고 있는지 확인한 뒤 다시 실행하세요.`);
			}
			pauseMs(60 * (attempt + 1));
		}
	}
}

const JAVA_KEYWORDS = new Set(['abstract', 'assert', 'boolean', 'break', 'byte', 'case', 'catch', 'char', 'class', 'const', 'continue', 'default', 'do', 'double', 'else', 'enum', 'extends', 'final', 'finally', 'float', 'for', 'goto', 'if', 'implements', 'import', 'instanceof', 'int', 'interface', 'long', 'native', 'new', 'package', 'private', 'protected', 'public', 'return', 'short', 'static', 'strictfp', 'super', 'switch', 'synchronized', 'this', 'throw', 'throws', 'transient', 'try', 'void', 'volatile', 'while', 'record', 'var']);
const KNOWN_COLUMN_TYPE = /^(string|varchar|varchar2|char|text|clob|longtext|textarea|int|integer|number|numeric|long|bigint|yn|boolean|bool|flag|date|localdate)$/i;
const RESERVED_FIELDS = new Set(['searchCondition', 'searchKeyword', 'pageIndex', 'pageUnit', 'pageSize', 'firstIndex', 'lastIndex', 'recordCountPerPage']);

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const snake = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase();
const escHtml = (v) => String(v).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const escJava = (v) => String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]+/g, ' ');
// Thymeleaf 식 조립 도우미 (JS 템플릿 리터럴과의 ${} 충돌 방지)
const V = (expr) => '${' + expr + '}';
const F = (expr) => '*{' + expr + '}';
const U = (expr) => '@{' + expr + '}';

function toJavaName(raw, idx) {
	let name = String(raw || '').trim().replace(/[^A-Za-z0-9_]/g, '');
	if (name.includes('_')) {
		name = name.toLowerCase().replace(/_+([a-z0-9])/g, (_, c) => c.toUpperCase());
	}
	name = name.replace(/^[^A-Za-z]+/, '');
	if (!name) name = `field${idx + 1}`;
	name = name.charAt(0).toLowerCase() + name.slice(1);
	if (JAVA_KEYWORDS.has(name) || RESERVED_FIELDS.has(name)) name += 'Value';
	return name;
}

/**
 * 컬럼 정의 해석.
 * 문자열: "noticeSj:String:제목:100:required, noticeCn:text:내용, useAt:yn:사용여부, pubDe:date:게시일, rdcnt:int:조회수"
 *   형식 = 이름:타입:한글명[:길이][:required]
 *   타입 = String | text(긴 글) | int | long | yn | date
 * 첫 컬럼은 PK(문자열, ID 채번 대상)로 취급한다.
 */
function parseColumns(input, domainCamel, koreanTitle) {
	let raw = [];
	if (Array.isArray(input)) {
		raw = input.map(c => (typeof c === 'string' ? c : [c.javaName || c.name || c.colName, c.javaType || c.type || 'String', c.comment || '', c.length || '', c.required ? 'required' : ''].join(':')));
	} else if (typeof input === 'string' && input.trim()) {
		raw = input.split(',').map(s => s.trim()).filter(Boolean);
	}
	if (raw.length === 0) {
		raw = [
			`${domainCamel}Id:String:${koreanTitle} ID`,
			`${domainCamel}Nm:String:제목:100:required`,
			`${domainCamel}Cn:text:내용:2000`,
			'useAt:yn:사용여부',
			'registerNm:String:등록자:20'
		];
	}

	const seen = new Set();
	const columns = raw.map((item, idx) => {
		const parts = item.split(':').map(p => p.trim());
		let required = false;
		let nameRaw = parts[0] || '';
		if (nameRaw.endsWith('!')) { required = true; nameRaw = nameRaw.slice(0, -1); }
		let javaName = toJavaName(nameRaw, idx);
		while (seen.has(javaName)) javaName += '2';
		seen.add(javaName);

		// 순서가 바뀌어도("이름:한글명:타입", "이름:한글명") 한글명을 잃지 않도록 토큰을 성격으로 분류한다.
		const rest = parts.slice(1);
		const isLength = (p) => /^\d+$/.test(p);
		const isRequired = (p) => /^(required|필수|notnull|not null)$/i.test(p);
		const isFree = (p) => p && !isLength(p) && !isRequired(p);
		let typeAt = rest.findIndex(p => KNOWN_COLUMN_TYPE.test(p));
		// 모르는 타입("double" 등)이 타입 자리에 있고 뒤에 한글명이 따로 있으면 예전처럼 문자열 타입으로 본다
		if (typeAt === -1 && isFree(rest[0]) && /^[A-Za-z][A-Za-z0-9_()]*$/.test(rest[0]) && rest.slice(1).some(isFree)) typeAt = 0;
		const typeRaw = (typeAt === -1 ? 'String' : rest[typeAt]).toLowerCase();
		let comment = '';
		let length = 0;
		rest.forEach((p, i) => {
			if (i === typeAt) return;
			if (isLength(p)) length = Number(p);
			else if (isRequired(p)) required = true;
			else if (p && !comment) comment = p;
		});
		comment = comment || javaName;

		let kind = 'text';
		let javaType = 'String';
		if (/^(text|clob|longtext|textarea)$/.test(typeRaw)) { kind = 'longtext'; length = length || 2000; }
		else if (/^(int|integer|number|numeric)$/.test(typeRaw)) { kind = 'number'; javaType = 'Integer'; }
		else if (/^(long|bigint)$/.test(typeRaw)) { kind = 'number'; javaType = 'Long'; }
		else if (/^(yn|boolean|bool|flag)$/.test(typeRaw)) { kind = 'yn'; length = 1; }
		else if (/^(date|localdate)$/.test(typeRaw)) { kind = 'date'; length = 10; }
		else { length = length || 200; }
		length = Math.min(Math.max(length, 0), 4000);

		return { javaName, javaType, kind, colName: snake(javaName), length, required, comment, pk: false };
	});

	// PK: 첫 컬럼, 채번 문자열
	const pk = columns[0];
	pk.pk = true;
	pk.kind = 'id';
	pk.javaType = 'String';
	pk.length = 20;
	pk.required = false;
	return columns;
}

/**
 * 프로젝트 구조/설정 탐지
 */
function inspectProject(projectAbs) {
	const buildFile = readIf(path.join(projectAbs, 'pom.xml')) + readIf(path.join(projectAbs, 'build.gradle')) + readIf(path.join(projectAbs, 'build.gradle.kts'));
	const javaRoot = path.join(projectAbs, 'src', 'main', 'java');
	const resourcesAbs = path.join(projectAbs, 'src', 'main', 'resources');
	let javaSources = '';
	let basePackage = '';
	const walk = (dir, depth) => {
		if (depth > 12 || !fs.existsSync(dir)) return;
		for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
			const full = path.join(dir, entry.name);
			if (entry.isDirectory()) walk(full, depth + 1);
			else if (entry.name.endsWith('.java')) {
				const content = readIf(full);
				javaSources += content + '\n';
				if (!basePackage && content.includes('@SpringBootApplication')) {
					const m = content.match(/^\s*package\s+([\w.]+)\s*;/m);
					if (m) basePackage = m[1];
				}
			}
		}
	};
	walk(javaRoot, 0);
	const appProps = ['application.properties', 'application.yml', 'application.yaml'].map(n => readIf(path.join(resourcesAbs, n))).join('\n');

	const isBoot = /spring-boot|egovframe-boot/.test(buildFile);
	const hasThymeleaf = /thymeleaf/i.test(buildFile);
	const hasWebapp = fs.existsSync(path.join(projectAbs, 'src', 'main', 'webapp'));
	const hasValidation = /spring-boot-starter-validation|jakarta\.validation|hibernate-validator/.test(buildFile);

	// MyBatis 매퍼 XML 위치
	const locMatch = javaSources.match(/getResources?\(\s*"classpath\*?:\/?([^"*]+?)\/\*+\.xml"\s*\)/) || appProps.match(/mapper-locations\s*[:=]\s*classpath\*?:\/?([^\s*]+?)\/\*+\.xml/);
	const mapperDir = locMatch ? locMatch[1].replace(/^\/+|\/+$/g, '') : '';

	// DB 초기화 스크립트 (EmbeddedDatabaseBuilder.addScripts / spring.sql.init / schema.sql)
	const scriptNames = [];
	const addScripts = javaSources.match(/addScripts?\(([^)]*)\)/g) || [];
	for (const call of addScripts) {
		for (const m of call.matchAll(/"classpath\*?:\/?([^"]+\.sql)"/g)) scriptNames.push(m[1]);
	}
	for (const m of appProps.matchAll(/(?:schema|data)-locations\s*[:=]\s*classpath\*?:\/?([^\s,]+\.sql)/g)) scriptNames.push(m[1]);
	const findScript = (classpathRel) => {
		const direct = path.join(resourcesAbs, classpathRel);
		if (fs.existsSync(direct)) return direct;
		// 빌드 설정으로 다른 폴더가 classpath 에 매핑된 경우: 파일명으로 프로젝트 내 탐색 (target/build 제외)
		const base = path.basename(classpathRel);
		let found = '';
		const search = (dir, depth) => {
			if (found || depth > 6 || !fs.existsSync(dir)) return;
			for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
				if (found) return;
				if (['target', 'build', 'node_modules', '.git', '.idea', '.settings'].includes(entry.name)) continue;
				const full = path.join(dir, entry.name);
				if (entry.isDirectory()) search(full, depth + 1);
				else if (entry.name === base) found = full;
			}
		};
		search(projectAbs, 0);
		return found;
	};
	const scripts = scriptNames.map(findScript).filter(Boolean);
	for (const name of ['schema.sql', 'data.sql']) {
		const abs = path.join(resourcesAbs, name);
		if (fs.existsSync(abs) && !scripts.includes(abs)) scripts.push(abs);
	}
	const ddlScript = scripts.find(s => /ddl|schema/i.test(path.basename(s))) || '';
	const dataScript = scripts.find(s => /data/i.test(path.basename(s)) && s !== ddlScript) || '';

	let dialect = 'ansi';
	const dbHint = (buildFile + appProps + javaSources.slice(0, 200000)).toLowerCase();
	if (/embeddeddatabasetype\.hsql|hsqldb/.test(dbHint)) dialect = 'hsql';
	else if (/mysql|mariadb/.test(dbHint)) dialect = 'mysql';
	else if (/postgresql/.test(dbHint)) dialect = 'postgres';
	else if (/ojdbc|oracle/.test(dbHint)) dialect = 'oracle';
	else if (/\bh2\b|h2database/.test(dbHint)) dialect = 'h2';

	// 메시지 번들 (ReloadableResourceBundleMessageSource.setBasenames / spring.messages.basename)
	const basenames = [];
	for (const call of javaSources.match(/setBasenames?\(([^;]*)\)/g) || []) {
		for (const m of call.matchAll(/"(?:classpath\*?:)?\/?([\w\/.\-]+)"/g)) basenames.push(m[1]);
	}
	for (const m of appProps.matchAll(/messages[.:]\s*basename\s*[:=]\s*([\w\/.\-,]+)/g)) basenames.push(...m[1].split(',').map(b => b.trim().replace(/\./g, '/')));
	if (!basenames.length) basenames.push('messages');
	let messageFiles = [];
	for (const base of basenames) {
		const dir = path.join(resourcesAbs, path.dirname(base));
		const stem = path.basename(base);
		if (!fs.existsSync(dir)) continue;
		messageFiles = fs.readdirSync(dir)
			.map(name => ({ name, m: name.match(new RegExp(`^${stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:_([A-Za-z_]+))?\\.properties$`)) }))
			.filter(x => x.m)
			.map(x => ({ abs: path.join(dir, x.name), locale: (x.m[1] || '').toLowerCase() }));
		if (messageFiles.length) break;
	}

	const templateRoot = fs.existsSync(path.join(resourcesAbs, 'templates', 'thymeleaf')) ? 'templates/thymeleaf' : 'templates';
	const staticAbs = path.join(resourcesAbs, 'static');

	return {
		buildFile, javaSources, appProps, basePackage, isBoot, hasThymeleaf, hasWebapp, hasValidation,
		mapperDir, ddlScript, dataScript, dialect, templateRoot, messageFiles,
		hasEgovMapper: /\bEgovMapper\b/.test(javaSources),
		hasTestStarter: /spring-boot-starter-test|junit-jupiter/.test(buildFile),
		hasIdGnr: /EgovTableIdGnrServiceImpl/.test(javaSources),
		hasPropertyService: /EgovPropertyService/.test(javaSources),
		hasTxAdvice: /TransactionInterceptor|txAdvice|NameMatchTransactionAttributeSource/.test(javaSources),
		dataSourceQualifier: /"dataSource"/.test(javaSources),
		hasKrdsCss: fs.existsSync(path.join(staticAbs, 'css', 'egovframe.css')),
		hasKrdsOutputCss: fs.existsSync(path.join(staticAbs, 'css', 'component', 'output.css'))
	};
}

function sqlType(col, dialect) {
	if (col.kind === 'number') {
		if (dialect === 'oracle') return col.javaType === 'Long' ? 'NUMBER(19)' : 'NUMBER(10)';
		return col.javaType === 'Long' ? 'BIGINT' : 'INTEGER';
	}
	if (col.kind === 'yn') return 'CHAR(1)';
	const vc = dialect === 'oracle' ? 'VARCHAR2' : 'VARCHAR';
	return `${vc}(${col.length || 200})`;
}

function buildFiles(ctx) {
	const { D, d, sub, pkg, basePackage, koreanTitle, tableName, columns, info, idBean, idKey } = ctx;
	const pk = columns[0];
	const dataCols = columns.slice(1);
	const pkCap = cap(pk.javaName);
	const VOc = `${D}VO`;
	const vo = `${d}VO`;
	const titleCol = dataCols.find(c => c.kind === 'text') || pk;
	const urlBase = `/${sub}`;
	const url = {
		list: `${urlBase}/select${D}List.do`,
		addView: `${urlBase}/insert${D}View.do`,
		add: `${urlBase}/insert${D}.do`,
		updateView: `${urlBase}/update${D}View.do`,
		update: `${urlBase}/update${D}.do`,
		remove: `${urlBase}/delete${D}.do`
	};
	const viewList = `${sub}/egov${D}List`;
	const viewRegister = `${sub}/egov${D}Register`;

	// ───────────── VO ─────────────
	const validationImports = new Set();
	const fieldDecl = columns.map(c => {
		const ann = [];
		if (info.hasValidation && !c.pk) {
			if (c.kind === 'text' || c.kind === 'longtext') {
				if (c.required) { ann.push(`	@NotBlank(message = "${escJava(c.comment)}은(는) 필수 입력입니다.")`); validationImports.add('NotBlank'); }
				ann.push(`	@Size(max = ${c.length}, message = "${escJava(c.comment)}은(는) ${c.length}자 이하로 입력하세요.")`); validationImports.add('Size');
			} else if (c.kind === 'yn') {
				ann.push(`	@Pattern(regexp = "[YN]", message = "${escJava(c.comment)}은(는) Y 또는 N 이어야 합니다.")`); validationImports.add('Pattern');
				if (c.required) { ann.push(`	@NotBlank(message = "${escJava(c.comment)}은(는) 필수 입력입니다.")`); validationImports.add('NotBlank'); }
			} else if (c.kind === 'date') {
				ann.push(`	@Pattern(regexp = "^$|^\\\\d{4}-\\\\d{2}-\\\\d{2}$", message = "${escJava(c.comment)}은(는) yyyy-MM-dd 형식이어야 합니다.")`); validationImports.add('Pattern');
				if (c.required) { ann.push(`	@NotBlank(message = "${escJava(c.comment)}은(는) 필수 입력입니다.")`); validationImports.add('NotBlank'); }
			} else if (c.kind === 'number' && c.required) {
				ann.push(`	@NotNull(message = "${escJava(c.comment)}은(는) 필수 입력입니다.")`); validationImports.add('NotNull');
			}
		}
		return `	/** ${c.comment} */\n${ann.length ? ann.join('\n') + '\n' : ''}	private ${c.javaType} ${c.javaName};`;
	}).join('\n\n');
	const accessor = (type, name) => `	public ${type} get${cap(name)}() {\n		return ${name};\n	}\n\n	public void set${cap(name)}(${type} ${name}) {\n		this.${name} = ${name};\n	}`;
	const searchFields = [['String', 'searchCondition'], ['String', 'searchKeyword'], ['int', 'pageIndex'], ['Integer', 'pageUnit'], ['Integer', 'pageSize'], ['int', 'firstIndex'], ['int', 'lastIndex'], ['int', 'recordCountPerPage']];
	const voContent = `package ${pkg}.service;

import java.io.Serializable;
${[...validationImports].sort().map(n => `import jakarta.validation.constraints.${n};`).join('\n')}${validationImports.size ? '\n' : ''}
/**
 * ${koreanTitle} VO (조회 조건 + 업무 데이터)
 */
public class ${VOc} implements Serializable {

	private static final long serialVersionUID = 1L;

	/** 검색조건 */
	private String searchCondition = "";

	/** 검색어 */
	private String searchKeyword = "";

	/** 현재 페이지 */
	private int pageIndex = 1;

	/** 페이지당 건수 */
	private Integer pageUnit;

	/** 페이지 목록 크기 */
	private Integer pageSize;

	/** 조회 시작 위치 */
	private int firstIndex = 0;

	/** 조회 끝 위치 */
	private int lastIndex = 1;

	/** 페이지당 조회 건수 */
	private int recordCountPerPage = 10;

${fieldDecl}

${searchFields.map(([t, n]) => accessor(t, n)).join('\n\n')}

${columns.map(c => accessor(c.javaType, c.javaName)).join('\n\n')}

}
`;

	// ───────────── Service ─────────────
	const serviceContent = `package ${pkg}.service;

import java.util.List;

/**
 * ${koreanTitle} 서비스 인터페이스
 */
public interface Egov${D}Service {

	/** ${koreanTitle} 등록. 채번된 ID 를 돌려준다. */
	String insert${D}(${VOc} ${vo}) throws Exception;

	/** ${koreanTitle} 수정 */
	int update${D}(${VOc} ${vo}) throws Exception;

	/** ${koreanTitle} 삭제 */
	int delete${D}(${VOc} ${vo}) throws Exception;

	/** ${koreanTitle} 단건 조회 (없으면 null) */
	${VOc} select${D}(${VOc} ${vo}) throws Exception;

	/** ${koreanTitle} 목록 조회 */
	List<${VOc}> select${D}List(${VOc} ${vo}) throws Exception;

	/** ${koreanTitle} 목록 건수 */
	int select${D}ListTotCnt(${VOc} ${vo}) throws Exception;

}
`;

	// ───────────── Mapper ─────────────
	const mapperAnnImport = info.hasEgovMapper ? 'org.egovframe.rte.psl.dataaccess.mapper.EgovMapper' : 'org.apache.ibatis.annotations.Mapper';
	const mapperAnn = info.hasEgovMapper ? '@EgovMapper' : '@Mapper';
	const mapperContent = `package ${pkg}.service.impl;

import java.util.List;

import ${mapperAnnImport};

import ${pkg}.service.${VOc};

/**
 * ${koreanTitle} MyBatis 매퍼
 */
${mapperAnn}
public interface ${D}Mapper {

	int insert${D}(${VOc} ${vo});

	int update${D}(${VOc} ${vo});

	int delete${D}(${VOc} ${vo});

	${VOc} select${D}(${VOc} ${vo});

	List<${VOc}> select${D}List(${VOc} ${vo});

	int select${D}ListTotCnt(${VOc} ${vo});

}
`;

	// ───────────── ServiceImpl ─────────────
	const tx = info.hasTxAdvice ? '' : '	@Transactional\n';
	const idField = info.hasIdGnr ? `	private final EgovIdGnrService ${d}IdGnrService;\n` : '';
	const ctorParams = info.hasIdGnr ? `${D}Mapper ${d}Mapper, @Qualifier("${idBean}") EgovIdGnrService ${d}IdGnrService` : `${D}Mapper ${d}Mapper`;
	const ctorBody = `		this.${d}Mapper = ${d}Mapper;${info.hasIdGnr ? `\n		this.${d}IdGnrService = ${d}IdGnrService;` : ''}`;
	const nextId = info.hasIdGnr ? `${d}IdGnrService.getNextStringId()` : 'java.util.UUID.randomUUID().toString().replace("-", "").substring(0, 20)';
	const serviceImplContent = `package ${pkg}.service.impl;

import java.util.List;

import org.egovframe.rte.fdl.cmmn.EgovAbstractServiceImpl;
${info.hasIdGnr ? 'import org.egovframe.rte.fdl.idgnr.EgovIdGnrService;\n' : ''}import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
${info.hasIdGnr ? 'import org.springframework.beans.factory.annotation.Qualifier;\n' : ''}import org.springframework.stereotype.Service;
${info.hasTxAdvice ? '' : 'import org.springframework.transaction.annotation.Transactional;\n'}
import ${pkg}.service.Egov${D}Service;
import ${pkg}.service.${VOc};

/**
 * ${koreanTitle} 서비스 구현
 */
@Service("${d}Service")
public class Egov${D}ServiceImpl extends EgovAbstractServiceImpl implements Egov${D}Service {

	private static final Logger LOGGER = LoggerFactory.getLogger(Egov${D}ServiceImpl.class);

	private final ${D}Mapper ${d}Mapper;
${idField}
	public Egov${D}ServiceImpl(${ctorParams}) {
${ctorBody}
	}

	@Override
${tx}	public String insert${D}(${VOc} ${vo}) throws Exception {
		String id = ${nextId};
		${vo}.set${pkCap}(id);
		${d}Mapper.insert${D}(${vo});
		LOGGER.debug("insert${D} id={}", id);
		return id;
	}

	@Override
${tx}	public int update${D}(${VOc} ${vo}) throws Exception {
		return ${d}Mapper.update${D}(${vo});
	}

	@Override
${tx}	public int delete${D}(${VOc} ${vo}) throws Exception {
		return ${d}Mapper.delete${D}(${vo});
	}

	@Override
	public ${VOc} select${D}(${VOc} ${vo}) throws Exception {
		return ${d}Mapper.select${D}(${vo});
	}

	@Override
	public List<${VOc}> select${D}List(${VOc} ${vo}) throws Exception {
		return ${d}Mapper.select${D}List(${vo});
	}

	@Override
	public int select${D}ListTotCnt(${VOc} ${vo}) throws Exception {
		return ${d}Mapper.select${D}ListTotCnt(${vo});
	}

}
`;

	// ───────────── Controller ─────────────
	const valid = info.hasValidation ? '@Valid ' : '';
	const propField = info.hasPropertyService ? '	private final EgovPropertyService propertiesService;\n' : '';
	const ctlCtorParams = info.hasPropertyService ? `Egov${D}Service ${d}Service, EgovPropertyService propertiesService` : `Egov${D}Service ${d}Service`;
	const ctlCtorBody = `		this.${d}Service = ${d}Service;${info.hasPropertyService ? '\n		this.propertiesService = propertiesService;' : ''}`;
	const resolveBody = info.hasPropertyService
		? `		int configured = fallback;
		try {
			configured = propertiesService.getInt(property);
		} catch (RuntimeException e) {
			LOGGER.debug("property {} not set, use {}", property, fallback);
		}
		return Math.max(1, Math.min(configured, MAX_PAGE_VALUE));`
		: '		return fallback;';
	const controllerContent = `package ${pkg}.web;

${info.hasPropertyService ? 'import org.egovframe.rte.fdl.property.EgovPropertyService;\n' : ''}import org.egovframe.rte.ptl.mvc.tags.ui.pagination.PaginationInfo;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.validation.BindingResult;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.servlet.mvc.support.RedirectAttributes;

import ${pkg}.service.Egov${D}Service;
import ${pkg}.service.${VOc};
${info.hasValidation ? 'import jakarta.validation.Valid;\n' : ''}
/**
 * ${koreanTitle} 화면 컨트롤러
 */
@Controller
public class Egov${D}Controller {

	private static final Logger LOGGER = LoggerFactory.getLogger(Egov${D}Controller.class);

	private static final int MAX_PAGE_VALUE = 100;
	private static final String VIEW_LIST = "${viewList}";
	private static final String VIEW_REGISTER = "${viewRegister}";
	private static final String REDIRECT_LIST = "redirect:${url.list}";

	private final Egov${D}Service ${d}Service;
${propField}
	public Egov${D}Controller(${ctlCtorParams}) {
${ctlCtorBody}
	}

	/** ${koreanTitle} 목록 (페이징) */
	@RequestMapping(value = "${url.list}", method = { RequestMethod.GET, RequestMethod.POST })
	public String select${D}List(@ModelAttribute("${vo}") ${VOc} ${vo}, Model model) throws Exception {
		int pageUnit = resolvePageValue(${vo}.getPageUnit(), "pageUnit", 10);
		int pageSize = resolvePageValue(${vo}.getPageSize(), "pageSize", 10);
		${vo}.setPageUnit(pageUnit);
		${vo}.setPageSize(pageSize);

		int totCnt = ${d}Service.select${D}ListTotCnt(${vo});
		int lastPage = Math.max(1, (totCnt + pageUnit - 1) / pageUnit);
		${vo}.setPageIndex(Math.max(1, Math.min(${vo}.getPageIndex(), lastPage)));

		PaginationInfo paginationInfo = new PaginationInfo();
		paginationInfo.setCurrentPageNo(${vo}.getPageIndex());
		paginationInfo.setRecordCountPerPage(pageUnit);
		paginationInfo.setPageSize(pageSize);
		paginationInfo.setTotalRecordCount(totCnt);

		${vo}.setFirstIndex(paginationInfo.getFirstRecordIndex());
		${vo}.setLastIndex(paginationInfo.getLastRecordIndex());
		${vo}.setRecordCountPerPage(paginationInfo.getRecordCountPerPage());

		model.addAttribute("resultList", ${d}Service.select${D}List(${vo}));
		model.addAttribute("paginationInfo", paginationInfo);
		return VIEW_LIST;
	}

	/** ${koreanTitle} 등록 화면 */
	@RequestMapping(value = "${url.addView}", method = { RequestMethod.GET, RequestMethod.POST })
	public String insert${D}View(@ModelAttribute("${vo}") ${VOc} ${vo}, Model model) {
		${vo}.set${pkCap}(null);
		model.addAttribute("${vo}", ${vo});
		return VIEW_REGISTER;
	}

	/** ${koreanTitle} 등록 */
	@PostMapping("${url.add}")
	public String insert${D}(${valid}@ModelAttribute("${vo}") ${VOc} ${vo}, BindingResult bindingResult,
			RedirectAttributes redirectAttributes) throws Exception {
		if (bindingResult.hasErrors()) {
			${vo}.set${pkCap}(null);
			return VIEW_REGISTER;
		}
		String id = ${d}Service.insert${D}(${vo});
		LOGGER.debug("insert${D} id={}", id);
		redirectAttributes.addFlashAttribute("resultMessage", "등록되었습니다.");
		return REDIRECT_LIST;
	}

	/** ${koreanTitle} 수정 화면 */
	@RequestMapping(value = "${url.updateView}", method = { RequestMethod.GET, RequestMethod.POST })
	public String update${D}View(@ModelAttribute("${vo}") ${VOc} ${vo}, Model model,
			RedirectAttributes redirectAttributes) throws Exception {
		${VOc} detail = ${d}Service.select${D}(${vo});
		if (detail == null) {
			redirectAttributes.addFlashAttribute("resultMessage", "해당 자료가 없습니다.");
			return REDIRECT_LIST;
		}
		detail.setSearchCondition(${vo}.getSearchCondition());
		detail.setSearchKeyword(${vo}.getSearchKeyword());
		detail.setPageIndex(${vo}.getPageIndex());
		model.addAttribute("${vo}", detail);
		return VIEW_REGISTER;
	}

	/** ${koreanTitle} 수정 */
	@PostMapping("${url.update}")
	public String update${D}(${valid}@ModelAttribute("${vo}") ${VOc} ${vo}, BindingResult bindingResult,
			RedirectAttributes redirectAttributes) throws Exception {
		if (bindingResult.hasErrors()) {
			return VIEW_REGISTER;
		}
		int updated = ${d}Service.update${D}(${vo});
		redirectAttributes.addFlashAttribute("resultMessage", updated > 0 ? "수정되었습니다." : "해당 자료가 없습니다.");
		addListCondition(${vo}, redirectAttributes);
		return REDIRECT_LIST;
	}

	/** ${koreanTitle} 삭제 */
	@PostMapping("${url.remove}")
	public String delete${D}(@ModelAttribute("${vo}") ${VOc} ${vo}, RedirectAttributes redirectAttributes) throws Exception {
		int deleted = ${d}Service.delete${D}(${vo});
		redirectAttributes.addFlashAttribute("resultMessage", deleted > 0 ? "삭제되었습니다." : "해당 자료가 없습니다.");
		addListCondition(${vo}, redirectAttributes);
		return REDIRECT_LIST;
	}

	private int resolvePageValue(Integer value, String property, int fallback) {
		if (value != null && value > 0 && value <= MAX_PAGE_VALUE) {
			return value;
		}
${resolveBody}
	}

	private void addListCondition(${VOc} ${vo}, RedirectAttributes redirectAttributes) {
		redirectAttributes.addAttribute("pageIndex", ${vo}.getPageIndex());
		redirectAttributes.addAttribute("searchKeyword", ${vo}.getSearchKeyword());
	}

}
`;

	// ───────────── MyBatis XML ─────────────
	const voFqcn = `${pkg}.service.${VOc}`;
	const like = info.dialect === 'mysql' ? `CONCAT('%', #{searchKeyword}, '%')` : `'%' || #{searchKeyword} || '%'`;
	const paging = info.dialect === 'oracle'
		? 'OFFSET #{firstIndex} ROWS FETCH NEXT #{recordCountPerPage} ROWS ONLY'
		: 'LIMIT #{recordCountPerPage} OFFSET #{firstIndex}';
	const colList = columns.map(c => c.colName).join(', ');
	const sqlXmlContent = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE mapper PUBLIC "-//mybatis.org//DTD Mapper 3.0//EN" "http://mybatis.org/dtd/mybatis-3-mapper.dtd">
<mapper namespace="${pkg}.service.impl.${D}Mapper">

	<resultMap id="${d}Result" type="${voFqcn}">
		<id property="${pk.javaName}" column="${pk.colName}"/>
${dataCols.map(c => `		<result property="${c.javaName}" column="${c.colName}"/>`).join('\n')}
	</resultMap>

	<insert id="insert${D}" parameterType="${voFqcn}">
		INSERT INTO ${tableName}
			( ${columns.map(c => c.colName).join('\n			, ')} )
		VALUES
			( ${columns.map(c => `#{${c.javaName}}`).join('\n			, ')} )
	</insert>

	<update id="update${D}" parameterType="${voFqcn}">
		UPDATE ${tableName}
		SET ${dataCols.map(c => `${c.colName} = #{${c.javaName}}`).join('\n			, ')}
		WHERE ${pk.colName} = #{${pk.javaName}}
	</update>

	<delete id="delete${D}" parameterType="${voFqcn}">
		DELETE FROM ${tableName}
		WHERE ${pk.colName} = #{${pk.javaName}}
	</delete>

	<select id="select${D}" parameterType="${voFqcn}" resultMap="${d}Result">
		SELECT ${colList}
		FROM ${tableName}
		WHERE ${pk.colName} = #{${pk.javaName}}
	</select>

	<sql id="${d}FromWhere">
		FROM ${tableName}
		WHERE 1 = 1
		<if test="searchKeyword != null and searchKeyword != ''">
			AND ${titleCol.colName} LIKE ${like}
		</if>
	</sql>

	<select id="select${D}List" parameterType="${voFqcn}" resultMap="${d}Result">
		SELECT ${colList}
		<include refid="${d}FromWhere"/>
		ORDER BY ${pk.colName} DESC
		${paging}
	</select>

	<select id="select${D}ListTotCnt" parameterType="${voFqcn}" resultType="int">
		SELECT COUNT(*)
		<include refid="${d}FromWhere"/>
	</select>

</mapper>
`;

	// ───────────── ID 채번 설정 ─────────────
	const qualifier = info.dataSourceQualifier ? '@Qualifier("dataSource") ' : '';
	const idConfigContent = `package ${basePackage}.config;

import javax.sql.DataSource;

import org.egovframe.rte.fdl.idgnr.impl.EgovTableIdGnrServiceImpl;
import org.egovframe.rte.fdl.idgnr.impl.strategy.EgovIdGnrStrategyImpl;
${qualifier ? 'import org.springframework.beans.factory.annotation.Qualifier;\n' : ''}import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * ${koreanTitle} ID 채번 설정 (IDS 테이블 TABLE_NAME='${idKey}', ${idKey}- 접두어)
 */
@Configuration
public class EgovConfig${D}IdGnr {

	@Bean
	EgovIdGnrStrategyImpl ${d}IdGnrStrategy() {
		EgovIdGnrStrategyImpl strategy = new EgovIdGnrStrategyImpl();
		strategy.setPrefix("${idKey}-");
		strategy.setCipers(${Math.max(3, 19 - idKey.length)});
		strategy.setFillChar('0');
		return strategy;
	}

	@Bean(destroyMethod = "destroy")
	EgovTableIdGnrServiceImpl ${idBean}(${qualifier}DataSource dataSource) {
		EgovTableIdGnrServiceImpl idGnrService = new EgovTableIdGnrServiceImpl();
		idGnrService.setDataSource(dataSource);
		idGnrService.setStrategy(${d}IdGnrStrategy());
		idGnrService.setBlockSize(10);
		idGnrService.setTable("IDS");
		idGnrService.setTableName("${idKey}");
		return idGnrService;
	}

}
`;

	// ───────────── DDL ─────────────
	const ddl = `CREATE TABLE ${tableName} (
${columns.map(c => `    ${c.colName.padEnd(20)} ${sqlType(c, info.dialect)}${c.pk || c.required ? ' NOT NULL' : ''},`).join('\n')}
    CONSTRAINT PK_${tableName} PRIMARY KEY (${pk.colName})
);`;
	const ddlComments = info.dialect === 'mysql' ? '' : `\nCOMMENT ON TABLE ${tableName} IS '${koreanTitle.replace(/'/g, "''")}';\n${columns.map(c => `COMMENT ON COLUMN ${tableName}.${c.colName} IS '${c.comment.replace(/'/g, "''")}';`).join('\n')}`;

	// ───────────── Thymeleaf ─────────────
	// 화면 문구는 메시지 번들(#{key})로 낸다. 번들이 없으면 문구를 숫자 문자 참조로 넣어 템플릿 인코딩 설정과 무관하게 표시되게 한다.
	const useMsg = !!info.messageFiles.length;
	const messages = {};
	const splitCamel = (s) => cap(String(s).replace(/([a-z0-9])([A-Z])/g, '$1 $2'));
	const reg = (key, ko, en) => { messages[key] = { ko, en }; return key; };
	const UI = {
		search: reg('egov.ui.search', '조회', 'Search'),
		create: reg('egov.ui.create', '등록', 'Create'),
		modify: reg('egov.ui.modify', '수정', 'Edit'),
		save: reg('egov.ui.save', '저장', 'Save'),
		remove: reg('egov.ui.delete', '삭제', 'Delete'),
		list: reg('egov.ui.list', '목록', 'List'),
		total: reg('egov.ui.total', '총 {0}건', 'Total {0}'),
		nodata: reg('egov.ui.nodata', '조회된 자료가 없습니다.', 'No data found.'),
		confirmDelete: reg('egov.ui.delete.confirm', '삭제하시겠습니까?', 'Delete this item?'),
		prev: reg('egov.ui.prev', '이전', 'Prev'),
		next: reg('egov.ui.next', '다음', 'Next'),
		yes: reg('egov.ui.yes', '예', 'Yes'),
		no: reg('egov.ui.no', '아니오', 'No'),
		keyword: reg('egov.ui.keyword', '{0} 검색', 'Search {0}'),
		paging: reg('egov.ui.paging', '페이지 이동', 'Pagination')
	};
	const kTitle = reg(`${sub}.title`, koreanTitle, splitCamel(D));
	const kCol = {};
	for (const c of columns) kCol[c.javaName] = reg(`${sub}.col.${c.javaName}`, c.comment, splitCamel(c.javaName));
	const ko = (key) => messages[key].ko;
	// 태그 본문: ` th:text="#{key}">` 또는 `>문구`
	const tt = (key) => (useMsg ? ` th:text="#{${key}}">` : `>${escHtml(ko(key))}`);
	// 일반 속성: ` th:placeholder="#{key}"` 또는 ` placeholder="문구"`
	const ta = (attr, key, argKey) => {
		if (useMsg) return ` th:${attr}="#{${key}${argKey ? `(#{${argKey}})` : ''}}"`;
		return ` ${attr}="${escHtml(argKey ? ko(key).replace('{0}', ko(argKey)) : ko(key))}"`;
	};

	const head = (titleKey) => `	<meta charset="utf-8">
	<meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no">
	<title${tt(titleKey)}</title>
${info.hasKrdsOutputCss ? `	<link rel="stylesheet" type="text/css" th:href="${U('/css/component/output.css')}"/>\n` : ''}${info.hasKrdsCss ? `	<link rel="stylesheet" type="text/css" th:href="${U('/css/egovframe.css')}"/>\n` : ''}	<style>
		.egov-wrap { max-width: 1100px; margin: 0 auto; padding: 24px 16px; }
		.egov-toolbar { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin: 16px 0; }
		.egov-toolbar .grow { flex: 1 1 240px; }
		.egov-table { width: 100%; border-collapse: collapse; }
		.egov-table th, .egov-table td { border-bottom: 1px solid #d8dde5; padding: 10px 12px; text-align: left; vertical-align: top; }
		.egov-table thead th { border-top: 2px solid #1d2733; background: #f4f6f9; white-space: nowrap; }
		.egov-form { display: grid; grid-template-columns: minmax(120px, 200px) 1fr; gap: 12px 16px; margin: 16px 0; }
		.egov-form input[type=text], .egov-form input[type=number], .egov-form input[type=date], .egov-form select, .egov-form textarea { width: 100%; box-sizing: border-box; padding: 8px 10px; }
		.egov-form textarea { min-height: 140px; }
		.egov-error { color: #c0262d; font-size: 0.9em; margin: 4px 0 0; }
		.egov-message { padding: 10px 14px; background: #eef5ff; border: 1px solid #b9d3f5; margin: 12px 0; }
		.egov-paging { display: flex; gap: 4px; justify-content: center; margin: 20px 0; }
		.egov-paging a { padding: 6px 12px; border: 1px solid #c6ccd6; text-decoration: none; color: inherit; }
		.egov-paging a.active { background: #1d56bc; border-color: #1d56bc; color: #fff; }
		.egov-required { color: #c0262d; }
		.egov-empty { text-align: center; padding: 32px 0; color: #5c6675; }
		@media (max-width: 640px) { .egov-form { grid-template-columns: 1fr; } }
	</style>`;

	const listCols = columns.filter(c => c.kind !== 'longtext').slice(0, 7);
	const pageLink = (noExpr) => U(`${url.list}(pageIndex=${noExpr}, searchKeyword=${V(`${vo}.searchKeyword`)})`);
	const cell = (c) => {
		if (c === titleCol) {
			return `					<td><a th:href="${U(`${url.updateView}(${pk.javaName}=${V(`result.${pk.javaName}`)}, pageIndex=${V(`${vo}.pageIndex`)}, searchKeyword=${V(`${vo}.searchKeyword`)})`)}" th:text="${V(`result.${c.javaName}`)}"></a></td>`;
		}
		if (c.kind === 'yn') {
			return `					<td>
						<span th:if="${V(`result.${c.javaName} == 'Y'`)}"${tt(UI.yes)}</span>
						<span th:if="${V(`result.${c.javaName} == 'N'`)}"${tt(UI.no)}</span>
					</td>`;
		}
		return `					<td th:text="${V(`result.${c.javaName}`)}"></td>`;
	};
	const totalLine = useMsg
		? `<p class="search-result-count" role="status" th:text="#{${UI.total}(${V('paginationInfo.totalRecordCount')})}"></p>`
		: `<p class="search-result-count" role="status">${escHtml(ko(UI.total).split('{0}')[0])}<strong th:text="${V('paginationInfo.totalRecordCount')}">0</strong>${escHtml(ko(UI.total).split('{0}')[1] || '')}</p>`;
	const listHtml = `<!DOCTYPE html>
<html lang="ko" xmlns:th="http://www.thymeleaf.org">
<head>
${head(kTitle)}
</head>
<body>
<div id="container" class="inner egov-wrap">

	<h2 class="heading-large"${tt(kTitle)}</h2>

	<p class="egov-message" role="status" th:if="${V('resultMessage != null')}" th:text="${V('resultMessage')}"></p>

	<form id="listForm" method="post" th:action="${U(url.list)}" th:object="${V(vo)}" class="egov-toolbar">
		<input type="hidden" name="pageIndex" value="1"/>
		<div class="grow">
			<label for="searchKeyword" class="sr-only"${tt(kCol[titleCol.javaName])}</label>
			<input type="text" id="searchKeyword" name="searchKeyword" th:value="${F('searchKeyword')}" class="krds-input medium" maxlength="50"${ta('placeholder', UI.keyword, kCol[titleCol.javaName])}/>
		</div>
		<button type="submit" class="krds-btn medium secondary"${tt(UI.search)}</button>
		<button type="submit" class="krds-btn medium" th:formaction="${U(url.addView)}"${tt(UI.create)}</button>
	</form>

	${totalLine}

	<div class="krds-table-wrap">
		<table class="tbl col data egov-table">
			<caption class="sr-only"${tt(kTitle)}</caption>
			<thead>
				<tr>
${listCols.map(c => `					<th scope="col"${tt(kCol[c.javaName])}</th>`).join('\n')}
				</tr>
			</thead>
			<tbody>
				<tr th:each="result : ${V('resultList')}">
${listCols.map(cell).join('\n')}
				</tr>
				<tr th:if="${V('#lists.isEmpty(resultList)')}">
					<td colspan="${listCols.length}" class="egov-empty"${tt(UI.nodata)}</td>
				</tr>
			</tbody>
		</table>
	</div>

	<nav class="egov-paging"${ta('aria-label', UI.paging)} th:if="${V('paginationInfo.totalPageCount > 1')}">
		<a th:if="${V('paginationInfo.firstPageNoOnPageList > 1')}" th:href="${pageLink(V('paginationInfo.firstPageNoOnPageList - 1'))}"${tt(UI.prev)}</a>
		<a th:each="no : ${V('#numbers.sequence(paginationInfo.firstPageNoOnPageList, paginationInfo.lastPageNoOnPageList)')}"
			th:href="${pageLink(V('no'))}" th:text="${V('no')}"
			th:classappend="${V("no == paginationInfo.currentPageNo ? 'active' : ''")}"
			th:attr="aria-current=${V("no == paginationInfo.currentPageNo ? 'page' : null")}"></a>
		<a th:if="${V('paginationInfo.lastPageNoOnPageList < paginationInfo.totalPageCount')}" th:href="${pageLink(V('paginationInfo.lastPageNoOnPageList + 1'))}"${tt(UI.next)}</a>
	</nav>

</div>
</body>
</html>
`;

	const input = (c) => {
		const req = c.required ? ' required="required"' : '';
		if (c.kind === 'longtext') return `<textarea th:field="${F(c.javaName)}" class="krds-input" maxlength="${c.length}"${req}></textarea>`;
		if (c.kind === 'yn') return `<select th:field="${F(c.javaName)}" class="krds-form-select">\n					<option value="Y"${tt(UI.yes)}</option>\n					<option value="N"${tt(UI.no)}</option>\n				</select>`;
		if (c.kind === 'date') return `<input type="date" th:field="${F(c.javaName)}" class="krds-input"${req}/>`;
		if (c.kind === 'number') return `<input type="number" th:field="${F(c.javaName)}" class="krds-input"${req}/>`;
		return `<input type="text" th:field="${F(c.javaName)}" class="krds-input" maxlength="${c.length}"${req}/>`;
	};
	const isNew = `#strings.isEmpty(${vo}.${pk.javaName})`;
	const heading = (modeKey) => (useMsg ? ` th:text="|#{${kTitle}} #{${modeKey}}|">` : `>${escHtml(`${ko(kTitle)} ${ko(modeKey)}`)}`);
	const registerHtml = `<!DOCTYPE html>
<html lang="ko" xmlns:th="http://www.thymeleaf.org">
<head>
${head(kTitle)}
</head>
<body>
<div id="container" class="inner egov-wrap">

	<h2 class="heading-large">
		<span th:if="${V(isNew)}"${heading(UI.create)}</span>
		<span th:unless="${V(isNew)}"${heading(UI.modify)}</span>
	</h2>

	<form id="detailForm" method="post" th:object="${V(vo)}"
		th:action="${V(isNew)} ? ${U(url.add)} : ${U(url.update)}">
		<input type="hidden" th:field="${F('pageIndex')}"/>
		<input type="hidden" th:field="${F('searchKeyword')}"/>
		<input type="hidden" th:field="${F(pk.javaName)}"/>

		<ul class="egov-error" role="alert" th:if="${V("#fields.hasErrors('*')")}">
			<li th:each="err : ${V("#fields.errors('*')")}" th:text="${V('err')}"></li>
		</ul>

		<div class="egov-form">
			<span th:unless="${V(isNew)}"${tt(kCol[pk.javaName])}</span>
			<span th:unless="${V(isNew)}" th:text="${F(pk.javaName)}"></span>
${dataCols.map(c => `			<label for="${c.javaName}"><span${tt(kCol[c.javaName])}</span>${c.required ? ' <span class="egov-required" aria-hidden="true">*</span>' : ''}</label>
			<div>
				${input(c)}
				<p class="egov-error" th:if="${V(`#fields.hasErrors('${c.javaName}')`)}" th:errors="${F(c.javaName)}"></p>
			</div>`).join('\n')}
		</div>

		<div class="egov-toolbar">
			<a class="krds-btn medium secondary" th:href="${U(`${url.list}(pageIndex=${F('pageIndex')}, searchKeyword=${F('searchKeyword')})`)}"${tt(UI.list)}</a>
			<span class="grow"></span>
			<button type="submit" class="krds-btn medium danger" th:unless="${V(isNew)}" th:formaction="${U(url.remove)}"
				formnovalidate="formnovalidate"${ta('data-confirm', UI.confirmDelete)} onclick="return confirm(this.dataset.confirm);"${tt(UI.remove)}</button>
			<button type="submit" class="krds-btn medium"${tt(UI.save)}</button>
		</div>
	</form>

</div>
</body>
</html>
`;
	// 번들이 없을 때 남는 한글은 숫자 문자 참조로 바꿔 인코딩 설정과 무관하게 한다
	const toCharRefs = (html) => html.replace(/[^\x00-\x7F]/gu, ch => `&#x${ch.codePointAt(0).toString(16)};`);

	// ───────────── REST API (/api/v1/...) ─────────────
	const apiBase = `/api/v1/${sub}`;
	const apiContent = `package ${pkg}.web;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.egovframe.rte.ptl.mvc.tags.ui.pagination.PaginationInfo;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.BindingResult;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import ${pkg}.service.Egov${D}Service;
import ${pkg}.service.${VOc};
${info.hasValidation ? 'import jakarta.validation.Valid;\n' : ''}
/**
 * ${koreanTitle} REST API
 */
@RestController
@RequestMapping("${apiBase}")
public class Egov${D}ApiController {

	private static final int MAX_PAGE_UNIT = 100;

	private final Egov${D}Service ${d}Service;

	public Egov${D}ApiController(Egov${D}Service ${d}Service) {
		this.${d}Service = ${d}Service;
	}

	/** 목록 (페이징 · 검색) */
	@GetMapping
	public Map<String, Object> select${D}List(@RequestParam(defaultValue = "1") int pageIndex,
			@RequestParam(defaultValue = "10") int pageUnit,
			@RequestParam(required = false) String searchKeyword) throws Exception {
		int unit = Math.max(1, Math.min(pageUnit, MAX_PAGE_UNIT));
		${VOc} ${vo} = new ${VOc}();
		${vo}.setSearchKeyword(searchKeyword == null ? "" : searchKeyword);

		int totCnt = ${d}Service.select${D}ListTotCnt(${vo});
		int lastPage = Math.max(1, (totCnt + unit - 1) / unit);
		int page = Math.max(1, Math.min(pageIndex, lastPage));

		PaginationInfo paginationInfo = new PaginationInfo();
		paginationInfo.setCurrentPageNo(page);
		paginationInfo.setRecordCountPerPage(unit);
		paginationInfo.setPageSize(10);
		paginationInfo.setTotalRecordCount(totCnt);
		${vo}.setPageIndex(page);
		${vo}.setFirstIndex(paginationInfo.getFirstRecordIndex());
		${vo}.setLastIndex(paginationInfo.getLastRecordIndex());
		${vo}.setRecordCountPerPage(unit);

		List<Map<String, Object>> items = new ArrayList<>();
		for (${VOc} row : ${d}Service.select${D}List(${vo})) {
			items.add(toItem(row));
		}
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("totalCount", totCnt);
		body.put("pageIndex", page);
		body.put("pageUnit", unit);
		body.put("items", items);
		return body;
	}

	/** 단건 조회 */
	@GetMapping("/{id}")
	public ResponseEntity<Map<String, Object>> select${D}(@PathVariable("id") String id) throws Exception {
		${VOc} found = find(id);
		if (found == null) {
			return ResponseEntity.notFound().build();
		}
		return ResponseEntity.ok(toItem(found));
	}

	/** 등록 */
	@PostMapping
	public ResponseEntity<Map<String, Object>> insert${D}(${valid}@RequestBody ${VOc} ${vo}, BindingResult bindingResult) throws Exception {
		if (bindingResult.hasErrors()) {
			return ResponseEntity.badRequest().body(toErrors(bindingResult));
		}
		String id = ${d}Service.insert${D}(${vo});
		return ResponseEntity.status(HttpStatus.CREATED).body(toItem(find(id)));
	}

	/** 수정 */
	@PutMapping("/{id}")
	public ResponseEntity<Map<String, Object>> update${D}(@PathVariable("id") String id, ${valid}@RequestBody ${VOc} ${vo},
			BindingResult bindingResult) throws Exception {
		if (bindingResult.hasErrors()) {
			return ResponseEntity.badRequest().body(toErrors(bindingResult));
		}
		${vo}.set${pkCap}(id);
		if (${d}Service.update${D}(${vo}) == 0) {
			return ResponseEntity.notFound().build();
		}
		return ResponseEntity.ok(toItem(find(id)));
	}

	/** 삭제 */
	@DeleteMapping("/{id}")
	public ResponseEntity<Void> delete${D}(@PathVariable("id") String id) throws Exception {
		${VOc} ${vo} = new ${VOc}();
		${vo}.set${pkCap}(id);
		if (${d}Service.delete${D}(${vo}) == 0) {
			return ResponseEntity.notFound().build();
		}
		return ResponseEntity.noContent().build();
	}

	private ${VOc} find(String id) throws Exception {
		${VOc} ${vo} = new ${VOc}();
		${vo}.set${pkCap}(id);
		return ${d}Service.select${D}(${vo});
	}

	/** 응답에는 업무 데이터만 싣는다 (조회 조건 · 페이징 필드 제외) */
	private Map<String, Object> toItem(${VOc} row) {
		Map<String, Object> item = new LinkedHashMap<>();
		if (row == null) {
			return item;
		}
${columns.map(c => `		item.put("${c.javaName}", row.get${cap(c.javaName)}());`).join('\n')}
		return item;
	}

	private Map<String, Object> toErrors(BindingResult bindingResult) {
		Map<String, String> fields = new LinkedHashMap<>();
		for (FieldError error : bindingResult.getFieldErrors()) {
			fields.putIfAbsent(error.getField(), error.getDefaultMessage());
		}
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("message", "입력값을 확인하세요.");
		body.put("errors", fields);
		return body;
	}

}
`;

	// ───────────── 단위 테스트 (JUnit 5 + Mockito) ─────────────
	const testContent = `package ${pkg}.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;

${info.hasIdGnr ? 'import org.egovframe.rte.fdl.idgnr.EgovIdGnrService;\n' : ''}import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import ${pkg}.service.${VOc};

/**
 * ${koreanTitle} 서비스 단위 테스트
 */
@ExtendWith(MockitoExtension.class)
class Egov${D}ServiceImplTest {

	@Mock
	private ${D}Mapper ${d}Mapper;
${info.hasIdGnr ? `
	@Mock
	private EgovIdGnrService ${d}IdGnrService;
` : ''}
	private Egov${D}ServiceImpl service;

	@BeforeEach
	void setUp() {
		service = new Egov${D}ServiceImpl(${info.hasIdGnr ? `${d}Mapper, ${d}IdGnrService` : `${d}Mapper`});
	}

	@Test
	void insertAssignsGeneratedId() throws Exception {
${info.hasIdGnr ? `		when(${d}IdGnrService.getNextStringId()).thenReturn("${idKey}-1");\n` : ''}		${VOc} ${vo} = new ${VOc}();

		String id = service.insert${D}(${vo});

${info.hasIdGnr ? `		assertEquals("${idKey}-1", id);` : '		assertNotNull(id);\n		assertEquals(20, id.length());'}
		assertEquals(id, ${vo}.get${pkCap}());
		verify(${d}Mapper).insert${D}(${vo});
	}

	@Test
	void updateAndDeleteReturnAffectedRows() throws Exception {
		${VOc} ${vo} = new ${VOc}();
		when(${d}Mapper.update${D}(${vo})).thenReturn(1);
		when(${d}Mapper.delete${D}(${vo})).thenReturn(0);

		assertEquals(1, service.update${D}(${vo}));
		assertEquals(0, service.delete${D}(${vo}));
	}

	@Test
	void selectDelegatesToMapper() throws Exception {
		${VOc} ${vo} = new ${VOc}();
		${VOc} row = new ${VOc}();
		when(${d}Mapper.select${D}(${vo})).thenReturn(row);
		when(${d}Mapper.select${D}List(${vo})).thenReturn(List.of(row));
		when(${d}Mapper.select${D}ListTotCnt(${vo})).thenReturn(1);

		assertSame(row, service.select${D}(${vo}));
		assertEquals(1, service.select${D}List(${vo}).size());
		assertEquals(1, service.select${D}ListTotCnt(${vo}));
		assertNotNull(service);
	}

}
`;

	const javaDir = `src/main/java/${pkg.replace(/\./g, '/')}`;
	const files = [
		{ rel: `${javaDir}/service/${VOc}.java`, content: voContent },
		{ rel: `${javaDir}/service/Egov${D}Service.java`, content: serviceContent },
		{ rel: `${javaDir}/service/impl/${D}Mapper.java`, content: mapperContent },
		{ rel: `${javaDir}/service/impl/Egov${D}ServiceImpl.java`, content: serviceImplContent },
		{ rel: `${javaDir}/web/Egov${D}Controller.java`, content: controllerContent },
		{ rel: `src/main/resources/${info.mapperDir || `egovframework/mapper/${sub}`}/${D}_SQL.xml`, content: sqlXmlContent },
		{ rel: `src/main/resources/${info.templateRoot}/${viewList}.html`, content: toCharRefs(listHtml) },
		{ rel: `src/main/resources/${info.templateRoot}/${viewRegister}.html`, content: toCharRefs(registerHtml) }
	];
	if (info.hasIdGnr) {
		files.push({ rel: `src/main/java/${basePackage.replace(/\./g, '/')}/config/EgovConfig${D}IdGnr.java`, content: idConfigContent });
	}
	if (ctx.withApi) {
		files.push({ rel: `${javaDir}/web/Egov${D}ApiController.java`, content: apiContent });
	}
	if (ctx.withTest) {
		files.push({ rel: `src/test/java/${pkg.replace(/\./g, '/')}/service/impl/Egov${D}ServiceImplTest.java`, content: testContent });
	}
	return { files, ddl, ddlComments, url, apiBase, messages: useMsg ? messages : {} };
}

const crypto = require('crypto');
const sha1 = (text) => crypto.createHash('sha1').update(String(text).replace(/\r\n/g, '\n')).digest('hex');
const META_REL = '.hyperagent/egov-domains.json';

function readDomainMeta(projectAbs) {
	try {
		const meta = JSON.parse(fs.readFileSync(path.join(projectAbs, META_REL), 'utf8'));
		if (meta && typeof meta.domains === 'object') return meta;
	} catch (_) { /* 없음 */ }
	return { version: 1, domains: {} };
}

function writeDomainMeta(projectAbs, meta) {
	const abs = path.join(projectAbs, META_REL);
	fs.mkdirSync(path.dirname(abs), { recursive: true });
	writeFileSafe(abs, JSON.stringify(meta, null, 2) + '\n');
}

const ID_KEY_MAX = 12;

/**
 * ID 채번 키(IDS.TABLE_NAME 겸 ID 접두어)를 만든다. PK 가 20자라 12자까지만 쓴다.
 * 이름이 길면 중간에서 자르지 않고 낱말별로 줄인다 (ParkingPermit → PRKNGPRMT).
 * 다른 업무가 이미 쓰는 키와 겹치면 끝에 숫자를 붙인다.
 */
function makeIdKey(domainName, taken = []) {
	const full = String(domainName).toUpperCase();
	let key = full;
	if (key.length > ID_KEY_MAX) {
		const words = String(domainName).match(/[A-Z]+(?![a-z])|[A-Z]?[a-z]+|[0-9]+/g) || [full];
		const devowel = (w) => w.charAt(0) + w.slice(1).replace(/[aeiouAEIOU]/g, '');
		// 1) 필요한 만큼만 줄인다: 뒤 낱말부터 첫 글자 뒤의 모음을 뺀다
		const parts = words.slice();
		for (let i = parts.length - 1; i >= 0 && parts.join('').length > ID_KEY_MAX; i--) parts[i] = devowel(parts[i]);
		key = parts.join('').toUpperCase();
		// 2) 그래도 길면 낱말을 고르게 줄인다
		if (key.length > ID_KEY_MAX) {
			const per = Math.max(1, Math.floor(ID_KEY_MAX / parts.length));
			key = parts.map(w => w.slice(0, per)).join('').toUpperCase().slice(0, ID_KEY_MAX);
		}
		// 줄인 결과가 너무 짧으면(모음뿐인 이름 등) 앞에서 자른 이름을 쓴다
		if (key.length < 3) key = full.slice(0, ID_KEY_MAX);
	}
	const used = new Set(taken.map(k => String(k).toUpperCase()));
	if (!used.has(key)) return key;
	for (let n = 2; n < 1000; n++) {
		const suffix = String(n);
		const candidate = key.slice(0, ID_KEY_MAX - suffix.length) + suffix;
		if (!used.has(candidate)) return candidate;
	}
	return key;
}

/** 컬럼을 다시 해석할 수 있는 정의 문자열로 되돌린다 */
function columnToDef(c) {
	const type = c.kind === 'longtext' ? 'text' : c.kind === 'yn' ? 'yn' : c.kind === 'date' ? 'date' : c.kind === 'number' ? (c.javaType === 'Long' ? 'long' : 'int') : 'String';
	const length = (c.kind === 'text' || c.kind === 'longtext') ? `:${c.length}` : '';
	return `${c.javaName}:${type}:${String(c.comment).replace(/[:,]/g, ' ')}${length}${c.required ? ':required' : ''}`;
}

/**
 * 표식으로 감싼 블록을 파일에 넣거나 교체한다.
 * @returns 'added' | 'replaced' | 'unchanged'
 */
function upsertBlock(abs, key, body) {
	const begin = `-- >>> hyperagent:${key}`;
	const end = `-- <<< hyperagent:${key}`;
	const before = readIf(abs);
	const block = `${begin}\n${body}\n${end}`;
	const at = before.indexOf(begin);
	if (at >= 0) {
		const endAt = before.indexOf(end, at);
		if (endAt < 0) return 'unchanged';
		const after = before.slice(0, at) + block + before.slice(endAt + end.length);
		if (after === before) return 'unchanged';
		writeFileSafe(abs, after);
		return 'replaced';
	}
	writeFileSafe(abs, before.replace(/\s*$/, '') + '\n\n' + block + '\n');
	return 'added';
}

/**
 * Boot 프로젝트에 업무 골격을 생성한다.
 * @returns 생성 결과. Boot+Thymeleaf 프로젝트가 아니면 { supported: false }.
 */
function scaffoldBootDomain(workspaceRoot, projectRelDir, options = {}, shadowGit = null) {
	const projectAbs = path.resolve(workspaceRoot, projectRelDir);
	const info = inspectProject(projectAbs);
	if (!info.isBoot || !info.hasThymeleaf || info.hasWebapp) {
		return { supported: false, info };
	}

	const rawDomain = String(options.domainName || 'Sample').trim().replace(/[^A-Za-z0-9]/g, '').replace(/^[^A-Za-z]+/, '') || 'Sample';
	const D = cap(rawDomain);
	const d = D.charAt(0).toLowerCase() + D.slice(1);
	const koreanTitle = String(options.koreanTitle || `${D} 관리`).trim().replace(/[\r\n*\/]+/g, ' ');
	const basePackage = String(options.basePackage || info.basePackage || 'egovframework.example').trim().replace(/\.+$/, '');
	if (!/^[a-z_][\w]*(\.[a-z_][\w]*)*$/i.test(basePackage)) throw new Error(`잘못된 기본 패키지입니다: ${basePackage}`);
	const sub = (String(options.subPackage || D).trim().toLowerCase().replace(/[^a-z0-9_]/g, '').replace(/^[^a-z]+/, '')) || d.toLowerCase();
	const pkg = `${basePackage}.${sub}`;
	// 기본 테이블명은 예약어(ORDER, USER 등) 충돌을 피하도록 TB_ 접두어를 붙인다
	const tableName = (String(options.tableName || `TB_${snake(D)}`).trim().toUpperCase().replace(/[^A-Z0-9_]/g, '').replace(/^[^A-Z]+/, '')) || `TB_${snake(D)}`;
	const columns = parseColumns(options.columns, d, koreanTitle);
	const idBean = `egov${D}IdGnrService`;
	const withApi = options.api !== false;
	const withTest = options.test !== false && info.hasTestStarter;

	const meta = readDomainMeta(projectAbs);
	const previous = meta.domains[D];
	// ID 채번 키: 이미 만든 업무는 처음 정한 키를 그대로 쓴다 (바꾸면 운영 DB 의 IDS 행과 어긋난다).
	// 기록이 없는 예전 업무는 당시 규칙(앞 12자)으로 본다.
	const idKeyOf = (name, dm) => (dm && dm.idKey) || name.toUpperCase().slice(0, ID_KEY_MAX);
	const takenIdKeys = Object.keys(meta.domains).filter(name => name !== D).map(name => idKeyOf(name, meta.domains[name]));
	const idKey = previous ? idKeyOf(D, previous) : makeIdKey(D, takenIdKeys);
	const existing = path.join(projectAbs, 'src', 'main', 'java', ...pkg.split('.'), 'web', `Egov${D}Controller.java`);
	if (fs.existsSync(existing) && !options.overwrite) {
		const err = new Error(`이미 ${pkg} 업무가 있습니다 (Egov${D}Controller.java). 항목을 바꾸려면 egov_modify_domain 을 쓰세요.`);
		err.code = 'DOMAIN_EXISTS';   // 같은 요청을 다시 보낸 경우: 바이브 코딩은 실패가 아니라 "이미 있음" 으로 알린다
		throw err;
	}

	const built = buildFiles({ D, d, sub, pkg, basePackage, koreanTitle, tableName, columns, info, idBean, idKey, withApi, withTest });
	const rel = (inProject) => path.relative(workspaceRoot, path.join(projectAbs, inProject)).replace(/\\/g, '/');
	const generatedFiles = [];
	const modifiedFiles = [];
	const todos = [];
	const fileHashes = {};
	const record = (r) => { if (shadowGit) shadowGit.recordFileBeforeEdit(r); };

	for (const f of built.files) {
		const r = rel(f.rel);
		record(r);
		const abs = path.join(workspaceRoot, r);
		fs.mkdirSync(path.dirname(abs), { recursive: true });
		writeFileSafe(abs, f.content);
		generatedFiles.push(r);
		fileHashes[f.rel] = sha1(f.content);
	}
	// 다시 만들 때 더 이상 생성되지 않는 예전 파일은 지운다
	for (const oldRel of Object.keys((previous && previous.files) || {})) {
		if (!fileHashes[oldRel]) {
			record(rel(oldRel));
			fs.rmSync(path.join(projectAbs, oldRel), { force: true });
		}
	}
	if (!info.mapperDir) {
		todos.push(`MyBatis mapperLocations 설정을 찾지 못했습니다. ${generatedFiles.find(f => f.endsWith('_SQL.xml'))} 이 매퍼 경로에 포함되는지 확인하세요.`);
	}

	// DB 반영: 초기화 스크립트에 표식 블록으로 넣는다 (다시 만들면 그 블록만 교체)
	const touch = (abs, result) => {
		if (result === 'unchanged') return;
		const r = path.relative(workspaceRoot, abs).replace(/\\/g, '/');
		if (!modifiedFiles.includes(r)) modifiedFiles.push(r);
	};
	const ddlBody = `-- ${koreanTitle}\n${built.ddl}${built.ddlComments}`;
	if (info.ddlScript) {
		const scriptText = readIf(info.ddlScript);
		const hasMarker = scriptText.includes(`-- >>> hyperagent:table:${tableName}`);
		if (!hasMarker && new RegExp(`CREATE TABLE ${tableName}\\b`, 'i').test(scriptText)) {
			todos.push(`DB: ${path.basename(info.ddlScript)} 에 ${tableName} 테이블이 이미 있습니다. 컬럼이 맞는지 직접 확인하세요.`);
		} else {
			record(path.relative(workspaceRoot, info.ddlScript).replace(/\\/g, '/'));
			// 초기화 스크립트가 재실행되는 프로젝트(컨텍스트를 여러 번 띄우는 통합 테스트 등)는 기존 관례대로 먼저 지운다
			const dropFirst = /DROP\s+TABLE\s+IF\s+EXISTS/i.test(scriptText) ? `DROP TABLE IF EXISTS ${tableName} CASCADE;\n` : '';
			touch(info.ddlScript, upsertBlock(info.ddlScript, `table:${tableName}`, `-- ${koreanTitle}\n${dropFirst}${built.ddl}${built.ddlComments}`));
		}
	} else {
		const r = rel(`src/main/resources/egovframework/sqlmap/ddl/${tableName}_DDL.sql`);
		record(r);
		fs.mkdirSync(path.dirname(path.join(workspaceRoot, r)), { recursive: true });
		writeFileSafe(path.join(workspaceRoot, r), `${ddlBody}\n`);
		generatedFiles.push(r);
		todos.push(`DB: 초기화 스크립트를 찾지 못했습니다. ${r} 를 DB 에 직접 실행하세요.`);
	}
	if (info.hasIdGnr) {
		const idsScript = info.dataScript || info.ddlScript;
		if (idsScript) {
			if (!new RegExp(`INSERT INTO IDS VALUES\\('${idKey}'`, 'i').test(readIf(idsScript))) {
				record(path.relative(workspaceRoot, idsScript).replace(/\\/g, '/'));
				touch(idsScript, upsertBlock(idsScript, `ids:${idKey}`, `-- ${koreanTitle} ID 채번\nINSERT INTO IDS VALUES('${idKey}', 1);`));
			}
		} else {
			todos.push(`ID 채번: IDS 테이블에 다음 행을 추가하세요 → INSERT INTO IDS VALUES('${idKey}', 1);`);
		}
	}
	if (info.ddlScript && !/EmbeddedDatabase/.test(info.javaSources)) {
		todos.push(previous
			? 'DB: 초기화 스크립트의 테이블 정의를 바꿨습니다. 내장 DB 가 아니면 운영 DB 에는 ALTER TABLE 로 직접 반영하세요.'
			: 'DB: 초기화 스크립트에 테이블을 추가했습니다. 내장 DB 가 아니면 운영 DB 에도 같은 DDL 을 적용하세요.');
	}

	// 화면 문구를 메시지 번들에 반영 (기존 관례대로 \uXXXX 이스케이프)
	//  - 공통 문구(egov.ui.*): 없는 키만 추가
	//  - 업무 문구(<sub>.*): 이 업무의 키 묶음을 새 구성으로 맞춘다. 사용자가 고친 값은 유지하고, 한글명이 바뀐 키만 새 값으로 쓴다.
	const toUnicodeEscapes = (v) => String(v).replace(/[^\x20-\x7E]/g, ch => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`);
	const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const prevLabels = (previous && previous.labels) || {};
	const labels = {};
	for (const [key, text] of Object.entries(built.messages)) if (key.startsWith(`${sub}.`)) labels[key] = text.ko;
	for (const mf of info.messageFiles) {
		const before = readIf(mf.abs);
		const eol = before.includes('\r\n') ? '\r\n' : '\n';
		const isKo = !mf.locale || mf.locale.startsWith('ko');
		const domainLineRe = new RegExp(`^\\s*${escRe(sub)}\\.[\\w.]+\\s*[=:].*$`);
		const kept = {};
		const rest = [];
		for (const line of before.split(/\r?\n/)) {
			if (domainLineRe.test(line)) {
				const m = line.match(/^\s*([\w.]+)\s*[=:]\s*(.*)$/);
				kept[m[1]] = m[2];
			} else if (line.trim() !== `# ${D}`) {
				rest.push(line);
			}
		}
		const common = [];
		const domainLines = [];
		for (const [key, text] of Object.entries(built.messages)) {
			const fresh = toUnicodeEscapes(isKo ? text.ko : text.en);
			if (key.startsWith(`${sub}.`)) {
				const labelChanged = prevLabels[key] !== undefined && prevLabels[key] !== text.ko;
				domainLines.push(`${key}=${kept[key] !== undefined && !(labelChanged && isKo) ? kept[key] : fresh}`);
			} else if (!new RegExp(`^\\s*${escRe(key)}\\s*[=:]`, 'm').test(before)) {
				common.push(`${key}=${fresh}`);
			}
		}
		const head = rest.join(eol).replace(/\s*$/, '');
		const after = head + (common.length ? eol + eol + '# HyperAgent UI' + eol + common.join(eol) : '') + eol + eol + `# ${D}` + eol + domainLines.join(eol) + eol;
		if (after === before) continue;
		const r = path.relative(workspaceRoot, mf.abs).replace(/\\/g, '/');
		record(r);
		writeFileSafe(mf.abs, after);
		modifiedFiles.push(r);
	}

	// 업무 정의 기록 (나중에 항목 추가·삭제 시 다시 생성하는 기준)
	meta.domains[D] = {
		koreanTitle, basePackage, subPackage: sub, tableName,
		columns: columns.map(columnToDef),
		idKey,
		labels,
		api: withApi,
		test: withTest,
		files: fileHashes,
		updatedAt: new Date().toISOString()
	};
	writeDomainMeta(projectAbs, meta);

	if (shadowGit) shadowGit.createCheckpoint(`eGov Boot 업무 ${previous ? '변경' : '생성'}: ${koreanTitle} (${D})`);

	return {
		supported: true,
		profile: 'egov-boot',
		domainName: D,
		koreanTitle,
		basePackage,
		fullPackage: pkg,
		subPackage: sub,
		tableName,
		columns: columns.map(c => ({ javaName: c.javaName, colName: c.colName, kind: c.kind, comment: c.comment, required: c.required, pk: c.pk })),
		urls: built.url,
		entryUrl: built.url.list,
		apiUrl: withApi ? built.apiBase : '',
		hasTest: withTest,
		generatedFiles,
		modifiedFiles,
		generatedCount: generatedFiles.length,
		todos
	};
}

/**
 * 프로젝트에 기록된 업무 목록
 */
function listBootDomains(workspaceRoot, projectRelDir) {
	const projectAbs = path.resolve(workspaceRoot, projectRelDir);
	const meta = readDomainMeta(projectAbs);
	return Object.entries(meta.domains).map(([domainName, dom]) => ({
		domainName,
		koreanTitle: dom.koreanTitle,
		tableName: dom.tableName,
		columns: dom.columns,
		entryUrl: `/${dom.subPackage}/select${domainName}List.do`,
		apiUrl: dom.api ? `/api/v1/${dom.subPackage}` : ''
	}));
}

/**
 * 기존 업무의 항목을 추가·삭제·변경하거나 업무명을 바꾼다.
 * 생성기가 만든 파일을 새 정의로 다시 만든다. 사람이 고친 파일이 있으면 덮어쓰지 않고 멈춘다(force 로만 진행).
 *
 * options: { domainName, addColumns, removeColumns, changeColumns, koreanTitle, force }
 *  - addColumns / changeColumns: "이름:타입:한글명[:길이][:required]" 쉼표 목록
 *  - removeColumns: 컬럼 이름 또는 한글명 쉼표 목록
 */
function modifyBootDomain(workspaceRoot, projectRelDir, options = {}, shadowGit = null) {
	const projectAbs = path.resolve(workspaceRoot, projectRelDir);
	const meta = readDomainMeta(projectAbs);
	const wanted = String(options.domainName || '').trim();
	const D = Object.keys(meta.domains).find(name => name.toLowerCase() === wanted.toLowerCase())
		|| Object.keys(meta.domains).find(name => wanted && String(meta.domains[name].koreanTitle).replace(/\s+/g, '').includes(wanted.replace(/\s+/g, '')));
	if (!D) {
		const known = Object.keys(meta.domains);
		throw new Error(known.length
			? `"${wanted}" 업무를 찾지 못했습니다. 이 프로젝트에서 생성한 업무: ${known.map(n => `${n}(${meta.domains[n].koreanTitle})`).join(', ')}`
			: '이 프로젝트에는 생성기로 만든 업무 기록이 없습니다. 직접 작성한 코드는 파일을 편집해서 고치세요.');
	}
	const dom = meta.domains[D];
	const d = D.charAt(0).toLowerCase() + D.slice(1);

	// 사람이 고친 파일 확인
	const edited = [];
	for (const [fileRel, hash] of Object.entries(dom.files || {})) {
		const abs = path.join(projectAbs, fileRel);
		if (fs.existsSync(abs) && sha1(readIf(abs)) !== hash) edited.push(fileRel);
	}
	if (edited.length && !options.force) {
		const err = new Error(`생성 후 직접 수정한 파일이 있어 다시 만들지 않았습니다:\n${edited.map(f => `  - ${f}`).join('\n')}\n이 파일들을 직접 편집해 항목을 반영하거나, 수정 내용을 버려도 되면 force=true 로 다시 실행하세요.`);
		err.editedFiles = edited;
		throw err;
	}

	const splitList = (v) => (Array.isArray(v) ? v : String(v || '').split(',')).map(s => String(s).trim()).filter(Boolean);
	const current = parseColumns(dom.columns, d, dom.koreanTitle);
	const findIndex = (token) => {
		const t = token.replace(/\s+/g, '').toLowerCase();
		return current.findIndex(c => c.javaName.toLowerCase() === t || c.colName.toLowerCase() === t || String(c.comment).replace(/\s+/g, '').toLowerCase() === t);
	};
	const changes = { added: [], removed: [], changed: [], notFound: [], skipped: [] };

	for (const token of splitList(options.removeColumns)) {
		const i = findIndex(token);
		if (i < 0) changes.notFound.push(token);
		else if (current[i].pk) changes.skipped.push(`${token} (PK 는 삭제할 수 없습니다)`);
		else changes.removed.push(current.splice(i, 1)[0].javaName);
	}
	// 새 정의는 PK 자리표시 컬럼을 앞에 붙여 해석한 뒤 떼어낸다 (parseColumns 가 첫 컬럼을 PK 로 다루기 때문)
	const parseDefs = (defs) => (defs.length ? parseColumns(['pkPlaceholder:String:pk', ...defs], d, dom.koreanTitle).slice(1) : []);
	for (const col of parseDefs(splitList(options.changeColumns))) {
		const i = findIndex(col.javaName) >= 0 ? findIndex(col.javaName) : findIndex(col.comment);
		if (i < 0) changes.notFound.push(col.javaName);
		else if (current[i].pk) changes.skipped.push(`${col.javaName} (PK 는 바꿀 수 없습니다)`);
		else { current[i] = { ...col, javaName: current[i].javaName, colName: current[i].colName }; changes.changed.push(current[i].javaName); }
	}
	for (const col of parseDefs(splitList(options.addColumns))) {
		if (findIndex(col.javaName) >= 0) { changes.skipped.push(`${col.javaName} (이미 있습니다)`); continue; }
		current.push(col);
		changes.added.push(col.javaName);
	}
	const newTitle = options.koreanTitle ? String(options.koreanTitle).trim() : dom.koreanTitle;
	if (!changes.added.length && !changes.removed.length && !changes.changed.length && newTitle === dom.koreanTitle) {
		return { supported: true, changed: false, domainName: D, koreanTitle: dom.koreanTitle, changes, columns: dom.columns };
	}

	const res = scaffoldBootDomain(workspaceRoot, projectRelDir, {
		domainName: D,
		koreanTitle: newTitle,
		basePackage: dom.basePackage,
		subPackage: dom.subPackage,
		tableName: dom.tableName,
		columns: current.map(columnToDef),
		api: dom.api,
		test: dom.test,
		overwrite: true
	}, shadowGit);
	return { ...res, changed: true, changes, overwrittenEdits: edited };
}

module.exports = { scaffoldBootDomain, modifyBootDomain, listBootDomains, inspectProject, parseColumns, makeIdKey, readIf, META_REL };
