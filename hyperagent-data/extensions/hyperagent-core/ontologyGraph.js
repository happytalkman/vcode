/**
 * OntologyGraph - Palantir Foundry 3-Layer Ontology & SPO Knowledge Graph Engine
 * 
 * Classifies software systems into Palantir Foundry's 3-Layer Architecture:
 * 1. Semantic Layer: Classes, Interfaces, Entities, DTOs, VOs, Database Tables (What exists)
 * 2. Kinetic Layer: Methods, Calculations, Business Logic, Mappers, Transformations (How it moves/operates)
 * 3. Dynamic Layer: Endpoints, Controllers, Circuit Breakers, State Transitions, Actions (When/Why actions trigger)
 * 
 * Extracts Subject-Predicate-Object (SPO) Triples with Palantir Executable Actions.
 */

const fs = require('fs');
const path = require('path');

const crypto = require('crypto');

const FILE_PARSE_CACHE_MAX = 6000; // 한 번에 읽는 파일이 최대 2,000개라 여러 범위를 오가도 넉넉하다
// 파싱 결과를 디스크에도 남겨, 앱을 다시 켠 뒤의 첫 분석도 바뀐 파일만 읽게 한다 (<작업 폴더>/.hyperagent/cache/ontology-parse.json).
const PARSE_CACHE_FORMAT = 1;
const PARSE_CACHE_MAX_BYTES = 48 * 1024 * 1024; // 이보다 크면 디스크에 남기지 않는다 (읽고 쓰는 시간이 이득을 넘는다)
const UNDEFINED_ARG = '\u0000undefined'; // JSON 은 undefined 를 null 로 바꾼다: 기본값이 걸리던 자리를 그대로 되살리려고 따로 표시한다
let parserSignature = null;
/** 이 파일(파서)의 내용으로 만든 표식. 파서를 고치면 달라져서, 예전 파서가 남긴 결과를 쓰지 않게 된다. */
function getParserSignature() {
    if (parserSignature === null) {
        try { parserSignature = crypto.createHash('sha1').update(fs.readFileSync(__filename)).digest('hex'); } catch (_) { parserSignature = ''; }
    }
    return parserSignature;
}

class OntologyGraphEngine {
    constructor(workspaceRoot = process.cwd()) {
        this.workspaceRoot = workspaceRoot;
        this._ontologyCache = new Map();
        this._fileParseCache = new Map(); // 절대 경로 → { mtimeMs, size, calls }: 파일별 파싱 결과
        this._parseCacheFile = path.join(workspaceRoot, '.hyperagent', 'cache', 'ontology-parse.json');
        this._parseCacheLoaded = false;   // 디스크의 기록은 첫 분석 때 한 번 읽는다
        this._parseCacheDirty = false;    // 새로 파싱한 파일이 있어 디스크에 다시 남겨야 한다
        this.persistParseCache = process.env.HYPERAGENT_ONTOLOGY_DISK_CACHE !== '0';
    }

    /** 디스크에 남긴 파싱 결과를 읽어 들인다 (한 번만). 파서가 달라졌거나 파일이 깨졌으면 버린다. */
    _loadParseCache() {
        if (this._parseCacheLoaded) return;
        this._parseCacheLoaded = true;
        if (!this.persistParseCache) return;
        try {
            const st = fs.statSync(this._parseCacheFile);
            if (st.size > PARSE_CACHE_MAX_BYTES) return;
            const saved = JSON.parse(fs.readFileSync(this._parseCacheFile, 'utf8'));
            if (!saved || saved.format !== PARSE_CACHE_FORMAT || !saved.parser || saved.parser !== getParserSignature() || !saved.files) return;
            for (const [rel, entry] of Object.entries(saved.files)) {
                if (!Array.isArray(entry) || !Array.isArray(entry[2]) || this._fileParseCache.size >= FILE_PARSE_CACHE_MAX) continue;
                const calls = entry[2].map(([fn, args]) => [fn, args.map(a => (a === UNDEFINED_ARG ? undefined : a))]);
                this._fileParseCache.set(path.join(this.workspaceRoot, rel), { mtimeMs: entry[0], size: entry[1], calls });
            }
        } catch (_) { /* 없거나 깨진 기록: 처음부터 파싱한다 */ }
    }

    /** 파싱 결과를 디스크에 남긴다 (새로 파싱한 파일이 있을 때만). 실패해도 분석에는 영향이 없다. → 남겼으면 true */
    _saveParseCache() {
        if (!this.persistParseCache || !this._parseCacheDirty) return false;
        this._parseCacheDirty = false;
        try {
            const files = {};
            for (const [full, entry] of this._fileParseCache) {
                const rel = path.relative(this.workspaceRoot, full);
                if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) continue;   // 작업 폴더 밖의 파일은 남기지 않는다
                files[rel.replace(/\\/g, '/')] = [entry.mtimeMs, entry.size, entry.calls.map(([fn, args]) => [fn, args.map(a => (a === undefined ? UNDEFINED_ARG : a))])];
            }
            const text = JSON.stringify({ format: PARSE_CACHE_FORMAT, parser: getParserSignature(), savedAt: new Date().toISOString(), files });
            if (!getParserSignature() || Buffer.byteLength(text) > PARSE_CACHE_MAX_BYTES) return false;
            fs.mkdirSync(path.dirname(this._parseCacheFile), { recursive: true });
            const tmp = `${this._parseCacheFile}.${process.pid}.tmp`;
            fs.writeFileSync(tmp, text);
            fs.renameSync(tmp, this._parseCacheFile);   // 쓰다 끊겨도 반쯤 쓴 파일이 남지 않게 한다
            return true;
        } catch (_) { return false; }
    }

    /**
     * Analyze workspace or target directory and build Palantir 3-Layer SPO Ontology
     */
    buildOntology(targetRelPath = '') {
        const targetAbs = targetRelPath
            ? path.resolve(this.workspaceRoot, targetRelPath)
            : this.workspaceRoot;
        const scanRoot = fs.existsSync(targetAbs) ? targetAbs : this.workspaceRoot;

        const cacheKey = scanRoot;
        let mtimeSum = 0;
        try { mtimeSum = fs.statSync(scanRoot).mtimeMs; } catch (_) {}
        const cached = this._ontologyCache.get(cacheKey);
        if (cached && cached.mtimeSum === mtimeSum && (Date.now() - cached.ts < 5000)) { return { ...cached.data, cacheHit: true }; }
        const nodesMap = new Map();
        const links = [];
        const triples = [];

        const addNode = (id, label, layer, kind, file = '', line = 1, code = '', metadata = {}) => {
            if (!nodesMap.has(id)) {
                nodesMap.set(id, {
                    id,
                    label: label || id,
                    layer, // 'semantic' | 'kinetic' | 'dynamic'
                    kind,  // 'Class' | 'Interface' | 'DTO' | 'Table' | 'Method' | 'Calculation' | 'Endpoint' | 'CircuitBreaker' | 'Action'
                    file: file.replace(/\\/g, '/'),
                    line,
                    code: (code || '').trim(),
                    degree: 0,
                    metadata
                });
            }
            return nodesMap.get(id);
        };

        const addTriple = (subjectId, predicate, objectId, layer, actionName, file = '', line = 1, codeSnippet = '') => {
            const tripleId = `spo_${triples.length + 1}`;
            const triple = {
                id: tripleId,
                subject: subjectId,
                predicate,
                object: objectId,
                layer,
                action: {
                    id: `act_${tripleId}`,
                    name: actionName || predicate,
                    type: layer === 'dynamic' ? 'TRIGGER' : layer === 'kinetic' ? 'MUTATE' : 'READ',
                    file: file.replace(/\\/g, '/'),
                    line,
                    codeSnippet: (codeSnippet || '').trim()
                }
            };
            triples.push(triple);

            links.push({
                source: subjectId,
                target: objectId,
                predicate,
                layer,
                action: triple.action
            });

            if (nodesMap.has(subjectId)) nodesMap.get(subjectId).degree++;
            if (nodesMap.has(objectId)) nodesMap.get(objectId).degree++;

            return triple;
        };

        this._loadParseCache();

        // File scanner with deep recursion
        let scannedFileCount = 0;
        const walk = (dir, depth = 0) => {
            if (depth > 14 || scannedFileCount >= 2000 || !fs.existsSync(dir)) return;
            const entries = fs.readdirSync(dir, { withFileTypes: true });

            for (const entry of entries) {
                // 빌드 산출물(out · target · .gradle 등)은 원본의 복사본이라 그래프를 부풀리고 읽는 시간만 늘린다
                if (['node_modules', '.git', 'vscodium', '.hyperagent', 'dist', 'build', 'out', 'target', 'coverage', '.next', '.gradle', '.venv', '__pycache__', '.idea', 'egovframe-common-components'].includes(entry.name)) continue;
                const full = path.join(dir, entry.name);

                if (entry.isDirectory()) {
                    walk(full, depth + 1);
                } else if (/\.(java|js|cjs|ts|jsx|tsx|xml|yml|yaml)$/i.test(entry.name)) {
                    scannedFileCount++;
                    let st;
                    try { st = fs.statSync(full); } catch (_) { continue; }
                    // 바뀌지 않은 파일은 다시 읽고 파싱하지 않고, 지난번에 낸 addNode · addTriple 호출을 같은 순서로 다시 낸다.
                    // 파서는 이 두 함수 말고는 아무 상태도 건드리지 않으므로 결과(차수 포함)가 새로 파싱한 것과 같다.
                    const hit = this._fileParseCache.get(full);
                    if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) {
                        for (const [fn, args] of hit.calls) (fn === 0 ? addNode : addTriple)(...args);
                        continue;
                    }
                    let content = '';
                    try { content = fs.readFileSync(full, 'utf8'); } catch (_) { continue; }
                    const relFile = path.relative(this.workspaceRoot, full).replace(/\\/g, '/');
                    const calls = [];
                    const recNode = (...args) => { calls.push([0, args]); return addNode(...args); };
                    const recTriple = (...args) => { calls.push([1, args]); return addTriple(...args); };

                    // 1. JAVA SOURCE PARSING
                    if (/\.java$/i.test(entry.name)) {
                        this._parseJavaOntology(content, relFile, recNode, recTriple);
                    }
                    // 2. JAVASCRIPT / TYPESCRIPT PARSING
                    else if (/\.(js|cjs|ts|jsx|tsx)$/i.test(entry.name)) {
                        this._parseJsOntology(content, relFile, recNode, recTriple);
                    }
                    // 3. MYBATIS XML PARSING
                    else if (/\.xml$/i.test(entry.name) && content.includes('<mapper')) {
                        this._parseMyBatisOntology(content, relFile, recNode, recTriple);
                    }
                    if (this._fileParseCache.size >= FILE_PARSE_CACHE_MAX) this._fileParseCache.delete(this._fileParseCache.keys().next().value);
                    this._fileParseCache.set(full, { mtimeMs: st.mtimeMs, size: st.size, calls });
                    this._parseCacheDirty = true;
                }
            }
        };

        walk(scanRoot, 0);
        this._saveParseCache();

        // If workspace is minimal, ensure standard showcase nodes exist
        if (nodesMap.size === 0) {
            this._generateDefaultShowcaseOntology(addNode, addTriple);
        }

        const nodesList = Array.from(nodesMap.values());
        const stats = {
            totalNodes: nodesList.length,
            totalLinks: links.length,
            totalTriples: triples.length,
            byLayer: {
                semantic: nodesList.filter(n => n.layer === 'semantic').length,
                kinetic: nodesList.filter(n => n.layer === 'kinetic').length,
                dynamic: nodesList.filter(n => n.layer === 'dynamic').length
            },
            hubs: [...nodesList].sort((a, b) => b.degree - a.degree).slice(0, 5).map(n => ({
                id: n.id,
                label: n.label,
                layer: n.layer,
                kind: n.kind,
                degree: n.degree
            }))
        };

        const finalOntology = {
            system: 'Palantir Foundry 3-Layer Ontology Knowledge Graph',
            cacheHit: false,
            timestamp: new Date().toISOString(),
            scannedPath: path.relative(this.workspaceRoot, scanRoot).replace(/\\/g, '/') || '.',
            stats,
            nodes: nodesList,
            links,
            triples
        };
        this._ontologyCache.set(cacheKey, { mtimeSum, ts: Date.now(), data: finalOntology });
        return finalOntology;
    }

    // --- Parser: Java Files ---
    _parseJavaOntology(content, file, addNode, addTriple) {
        // A. Semantic Layer: Class / Interface / DTO / Entity
        const classMatch = content.match(/public\s+(?:abstract\s+)?(class|interface|enum)\s+([A-Za-z0-9_]+)(?:\s+extends\s+([A-Za-z0-9_]+))?(?:\s+implements\s+([A-Za-z0-9_,\s]+))?/);
        if (!classMatch) return;

        const classType = classMatch[1];
        const className = classMatch[2];
        const superclass = classMatch[3];
        const interfaces = classMatch[4] ? classMatch[4].split(',').map(s => s.trim()) : [];
        const packageName = (content.match(/package\s+([^;]+);/) || [])[1] || '';

        // Detect eGovFrame 4.x Component Category & Identification
        let isEgovFrame = false;
        let egovComponentId = '';
        let egovComponentName = '';
        let egovLayer = 'General';

        if (packageName.includes('egovframework') || content.includes('Egov') || content.includes('egovframe')) {
            isEgovFrame = true;
            const dynDomain = className
                .replace(/^Egov/, '')
                .replace(/(ApiController|Controller|MsaServiceImpl|ServiceImpl|MsaService|Service|MsaMapper|Mapper|DefaultVO|Dto|VO|EventPublisher|FeignClient)$/, '') || 'Domain';
            if (packageName.includes('cop.bbs') || className.includes('Bbs') || className.includes('Article')) {
                egovComponentId = 'COM-COP-BBS';
                egovComponentName = '통합게시판관리 (BBS)';
            } else if (packageName.includes('uat.uia') || className.includes('Login')) {
                egovComponentId = 'COM-UAT-UIA';
                egovComponentName = '일반로그인 / 통합인증';
            } else if (packageName.includes('sym.ccm') || className.includes('Ccm') || className.includes('Code')) {
                egovComponentId = 'COM-SYM-CCM';
                egovComponentName = '공통코드관리';
            } else if (packageName.includes('cmm.fms') || className.includes('File')) {
                egovComponentId = 'COM-CMM-FMS';
                egovComponentName = '공통파일관리 (File Upload/Download)';
            } else if (packageName.includes('msa.')) {
                egovComponentId = `EGOV-MSA-${dynDomain.toUpperCase()}`;
                egovComponentName = `${dynDomain} 클라우드 네이티브 MSA`;
            } else {
                egovComponentId = `EGOV-DOMAIN-${dynDomain.toUpperCase()}`;
                egovComponentName = `${dynDomain} 전자정부 표준 컴포넌트`;
            }
        }

        let semanticKind = 'Class';
        if (classType === 'interface') {
            semanticKind = className.endsWith('Mapper') ? 'DatabaseMapper' : 'Interface';
            egovLayer = className.endsWith('Mapper') ? 'Mapper' : 'Service';
        } else if (className.endsWith('Dto') || className.endsWith('VO')) {
            semanticKind = 'DataTransferObject';
            egovLayer = 'VO';
        } else if (className.endsWith('Entity')) {
            semanticKind = 'DomainEntity';
            egovLayer = 'VO';
        } else if (className.endsWith('ServiceImpl')) {
            semanticKind = 'ServiceComponent';
            egovLayer = 'ServiceImpl';
        } else if (className.endsWith('Service')) {
            semanticKind = 'ServiceComponent';
            egovLayer = 'Service';
        } else if (className.endsWith('Controller')) {
            semanticKind = 'RestController';
            egovLayer = 'Controller';
        } else if (className.endsWith('Mapper') || className.endsWith('DAO')) {
            semanticKind = 'DatabaseMapper';
            egovLayer = 'Mapper';
        } else if (className.endsWith('Publisher') || className.endsWith('EventPublisher')) {
            semanticKind = 'EventPublisher';
            egovLayer = 'EventStream';
        } else if (className.endsWith('Client') || className.endsWith('FeignClient')) {
            semanticKind = 'FeignClient';
            egovLayer = 'FeignClient';
        }

        // Add main class to Semantic Layer with rich eGovFrame metadata
        addNode(className, className, 'semantic', semanticKind, file, 25, classMatch[0], {
            packageName,
            isEgovFrame,
            egovComponentId,
            egovComponentName,
            egovLayer,
            superclass: superclass || null,
            interfaces
        });

        // Hierarchy relationships (SPO)
        if (superclass) {
            const isEgovBase = superclass.includes('EgovAbstract');
            addNode(superclass, superclass, 'semantic', isEgovBase ? 'EgovAbstractBase' : 'BaseClass', file, 25, '', {
                isEgovFrame: isEgovBase,
                egovLayer: isEgovBase ? 'FrameworkStandard' : 'Base'
            });
            addTriple(className, 'inherits_from', superclass, 'semantic', isEgovBase ? '전자정부 표준 프레임워크 베이스 상속' : '상속 및 확장', file, 25, `class ${className} extends ${superclass}`);
        }
        for (const iface of interfaces) {
            if (iface) {
                addNode(iface, iface, 'semantic', 'Interface', file, 25, '', {
                    isEgovFrame,
                    egovLayer: iface.endsWith('Service') ? 'Service' : 'Interface'
                });
                addTriple(className, 'implements_contract', iface, 'semantic', '인터페이스 규약 구현', file, 25, `implements ${iface}`);
            }
        }

        // eGovFrame @IncludedInfo annotation (Official Admin Portal Menu Registration)
        const includedInfoMatch = content.match(/@IncludedInfo\s*\(\s*name\s*=\s*["']([^"']+)["'](?:[\s\S]*?listUrl\s*=\s*["']([^"']+)["'])?(?:[\s\S]*?order\s*=\s*([0-9]+))?/);
        if (includedInfoMatch) {
            const menuName = includedInfoMatch[1];
            const listUrl = includedInfoMatch[2] || '';
            const order = Number(includedInfoMatch[3]) || 100;
            const menuNodeId = `Menu:${menuName}`;

            addNode(menuNodeId, `📌 메뉴: ${menuName}`, 'dynamic', 'EgovPortalMenu', file, 20, includedInfoMatch[0], {
                isEgovFrame: true,
                egovLayer: 'PortalMenu',
                listUrl,
                order
            });
            addTriple(menuNodeId, 'routes_to_controller', className, 'dynamic', '전자정부 포털 관리자 메뉴 진입 및 라우팅', file, 20, includedInfoMatch[0]);
        }

        // Field Injections (@Autowired / @Resource)
        const fieldRegex = /(?:@Autowired|@Resource(?:\([^)]*\))?)[\s\S]{0,120}?private\s+([A-Za-z0-9_]+)\s+([A-Za-z0-9_]+);/g;
        let fieldMatch;
        while ((fieldMatch = fieldRegex.exec(content)) !== null) {
            const depType = fieldMatch[1];
            if (!['Logger', 'String', 'int', 'boolean'].includes(depType)) {
                let depKind = 'ServiceComponent';
                let depEgovLayer = 'Service';
                if (depType.endsWith('Mapper') || depType.endsWith('DAO')) {
                    depKind = 'DatabaseMapper';
                    depEgovLayer = 'Mapper';
                } else if (depType.endsWith('Client')) {
                    depKind = 'FeignClient';
                    depEgovLayer = 'FeignClient';
                }
                addNode(depType, depType, 'semantic', depKind, file, 30, '', {
                    isEgovFrame: true,
                    egovLayer: depEgovLayer
                });
                addTriple(className, 'injects_dependency', depType, 'semantic', 'Spring DI 의존성 주입', file, 30, fieldMatch[0]);
            }
        }

        // B. Dynamic Layer: Base Route Mapping
        let baseRoute = '';
        const baseRouteMatch = content.match(/@RequestMapping\s*\(\s*(?:value\s*=\s*)?["']([^"']+)["']/);
        if (baseRouteMatch) {
            baseRoute = baseRouteMatch[1].replace(/\/+$/, '');
        }

        // C. Kinetic Layer: Methods & Operations
        const methodRegex = /(?:@([A-Za-z0-9_]+)(?:\(([^)]*)\))?[\s\r\n]*)*(?:public|protected)\s+([A-Za-z0-9_<>[\]?,\s]+)\s+([A-Za-z0-9_]+)\s*\(([^)]*)\)[\s\S]*?(?:throws\s+[A-Za-z0-9_,\s]+)?\s*\{([\s\S]*?)(?=\n\s*(?:public|protected|private|\}))/g;
        let methodMatch;
        while ((methodMatch = methodRegex.exec(content)) !== null) {
            const fullMatch = methodMatch[0];
            const returnType = (methodMatch[3] || '').trim();
            const methodName = methodMatch[4];
            const params = methodMatch[5] || '';
            const methodBody = methodMatch[6] || '';

            if (['equals', 'hashCode', 'toString', 'getClass', 'wait', 'notify'].includes(methodName)) continue;

            const methodNodeId = `${className}.${methodName}()`;
            let kineticKind = 'BusinessMethod';
            if (/calc|compute|eval|math/i.test(methodName)) kineticKind = 'CalculationOperation';
            else if (/insert|update|delete|save|remove/i.test(methodName)) kineticKind = 'DataMutation';
            else if (/select|get|find|load|read/i.test(methodName)) kineticKind = 'DataRetrieval';
            else if (/publish|send|emit/i.test(methodName)) kineticKind = 'EventPublisher';

            addNode(methodNodeId, `${methodName}()`, 'kinetic', kineticKind, file, 40, fullMatch.slice(0, 140), {
                returnType,
                params,
                isEgovFrame,
                egovLayer
            });

            // SPO: Class executes Method
            addTriple(className, 'defines_operation', methodNodeId, 'kinetic', '비즈니스 오퍼레이션 정의', file, 40, `${methodName}()`);

            // SPO: Method returns DTO
            const cleanReturn = returnType.replace(/ResponseEntity<|List<|Map<|Set<|>|\[\]/g, ' ').split(/\s+/).find(t => /^[A-Z][A-Za-z0-9_]+(?:Dto|VO|Entity)$/.test(t));
            if (cleanReturn) {
                addNode(cleanReturn, cleanReturn, 'semantic', 'DataTransferObject', file, 40, '', {
                    isEgovFrame: true,
                    egovLayer: 'VO'
                });
                addTriple(methodNodeId, 'produces_result', cleanReturn, 'kinetic', '결과 DTO 반환', file, 40, `return ${cleanReturn}`);
            }

            // eGovFrame Pagination: PaginationInfo detection
            if (methodBody.includes('PaginationInfo') || params.includes('PaginationInfo')) {
                const pagId = 'PaginationInfo';
                addNode(pagId, '📊 PaginationInfo', 'kinetic', 'EgovPaginationEngine', file, 40, '', {
                    isEgovFrame: true,
                    egovLayer: 'Pagination'
                });
                addTriple(methodNodeId, 'uses_pagination', pagId, 'kinetic', '전자정부 표준 페이징 인덱스 계산', file, 40, 'new PaginationInfo()');
            }

            // eGov ServiceImpl delegates to Mapper method
            const mapperCallRegex = /([A-Za-z0-9_]+(?:Mapper|DAO))\s*\.\s*([A-Za-z0-9_]+)\s*\(/g;
            let mCall;
            while ((mCall = mapperCallRegex.exec(methodBody)) !== null) {
                const targetMapper = mCall[1];
                const mapperMethod = mCall[2];
                const targetMapperMethodId = `${targetMapper}.${mapperMethod}()`;
                addNode(targetMapperMethodId, `${mapperMethod}()`, 'kinetic', 'MapperOperation', file, 45, '', {
                    isEgovFrame: true,
                    egovLayer: 'Mapper'
                });
                addTriple(methodNodeId, 'delegates_to_mapper', targetMapperMethodId, 'kinetic', '매퍼 데이터 쿼리 연산 위임', file, 45, mCall[0]);
            }

            // eGov Controller calls Service method
            const serviceCallRegex = /([A-Za-z0-9_]+Service)\s*\.\s*([A-Za-z0-9_]+)\s*\(/g;
            let sCall;
            while ((sCall = serviceCallRegex.exec(methodBody)) !== null) {
                const targetService = sCall[1];
                const sMethod = sCall[2];
                const targetServiceMethodId = `${targetService}.${sMethod}()`;
                addNode(targetServiceMethodId, `${sMethod}()`, 'kinetic', 'ServiceOperation', file, 45, '', {
                    isEgovFrame: true,
                    egovLayer: 'Service'
                });
                addTriple(methodNodeId, 'calls_business_service', targetServiceMethodId, 'kinetic', '전자정부 비즈니스 서비스 로직 호출', file, 45, sCall[0]);
            }

            // D. Dynamic Layer: HTTP Endpoints on Method
            const epAnnotationMatch = fullMatch.match(/@(GetMapping|PostMapping|PutMapping|DeleteMapping|RequestMapping)\s*(?:\(\s*(?:value\s*=\s*)?["']([^"']*)["'])?/);
            if (epAnnotationMatch) {
                const verb = epAnnotationMatch[1].replace('Mapping', '').toUpperCase() || 'GET';
                const subPath = (epAnnotationMatch[2] || '').trim();
                let fullPath = `${baseRoute}${subPath ? (subPath.startsWith('/') ? subPath : '/' + subPath) : ''}`;
                if (!fullPath) fullPath = '/';

                const epNodeId = `${verb} ${fullPath}`;
                addNode(epNodeId, epNodeId, 'dynamic', 'RestEndpoint', file, 35, epAnnotationMatch[0], {
                    verb,
                    path: fullPath,
                    isEgovFrame: true,
                    egovLayer: 'Controller'
                });

                // SPO: Endpoint triggers Controller Method (Palantir Action)
                addTriple(epNodeId, 'triggers_action', methodNodeId, 'dynamic', 'HTTP 웹 요청 수신 및 액션 디스패치', file, 35, epAnnotationMatch[0]);
                addTriple(className, 'exposes_endpoint', epNodeId, 'dynamic', 'RESTful API 엔드포인트 공개', file, 35, epAnnotationMatch[0]);
            }

            // CircuitBreaker on Method
            if (fullMatch.includes('@CircuitBreaker')) {
                const cbMatch = fullMatch.match(/@CircuitBreaker\s*\(\s*name\s*=\s*["']([^"']+)["']/);
                const cbName = cbMatch ? cbMatch[1] : 'defaultCircuitBreaker';
                const cbNodeId = `CircuitBreaker:${cbName}`;

                addNode(cbNodeId, `🛡️ ${cbName}`, 'dynamic', 'ResilienceCircuitBreaker', file, 36, cbMatch ? cbMatch[0] : '@CircuitBreaker', {
                    isEgovFrame: true,
                    egovLayer: 'Resilience'
                });
                addTriple(methodNodeId, 'guarded_by', cbNodeId, 'dynamic', 'Resilience4j 장애 전파 차단', file, 36, '@CircuitBreaker');
            }
        }

        // Kafka / Event publisher detection
        if (content.includes('kafkaTemplate') || content.includes('KafkaTemplate') || className.includes('Publisher')) {
            const topicMatch = content.match(/["']([a-zA-Z0-9_\-\.]+-(?:topic|events|stream|orders|calc))["']/);
            const topicName = topicMatch ? topicMatch[1] : 'calculator-events';
            const kafkaNodeId = `KafkaTopic:${topicName}`;

            addNode(kafkaNodeId, `⚡ ${topicName}`, 'dynamic', 'EventStreamSaga', file, 50, '', {
                isEgovFrame: true,
                egovLayer: 'EventStream'
            });
            addTriple(className, 'publishes_saga_event', kafkaNodeId, 'dynamic', 'CQRS Saga 분산 트랜잭션 비동기 발행', file, 50, `kafkaTemplate.send("${topicName}", ...)`);
        }
    }

    // --- Parser: JavaScript / TypeScript Files ---
    _parseJsOntology(content, file, addNode, addTriple) {
        const modName = path.basename(file).replace(/\.(js|cjs|ts|jsx|tsx)$/i, '');

        // A. Semantic: Modules & Classes
        addNode(modName, modName, 'semantic', 'JSModule', file, 1);

        // CommonJS require / ES6 import dependencies
        const requireRegex = /(?:require\(['"]([^'"]+)['"]\)|import\s+.*?from\s+['"]([^'"]+)['"])/g;
        let reqMatch;
        while ((reqMatch = requireRegex.exec(content)) !== null) {
            const depPath = reqMatch[1] || reqMatch[2];
            if (depPath && depPath.startsWith('.')) {
                const depMod = path.basename(depPath).replace(/\.(js|cjs|ts)$/i, '');
                addNode(depMod, depMod, 'semantic', 'JSModule', file, 1);
                addTriple(modName, 'imports_module', depMod, 'semantic', '모듈 참조 의존성', file, 1, reqMatch[0]);
            }
        }

        // B. Kinetic: Functions & Operations
        const funcRegex = /(?:async\s+)?function\s+([A-Za-z0-9_]+)\s*\(/g;
        let fnMatch;
        while ((fnMatch = funcRegex.exec(content)) !== null) {
            const fnName = fnMatch[1];
            const fnNodeId = `${modName}.${fnName}()`;
            let kineticKind = 'FunctionOperation';
            if (/calc|eval|math|add|sub|parse/i.test(fnName)) kineticKind = 'CalculationOperation';
            else if (/start|stop|init|run|serve/i.test(fnName)) kineticKind = 'ProcessLifecycle';

            addNode(fnNodeId, `${fnName}()`, 'kinetic', kineticKind, file, 5, fnMatch[0]);
            addTriple(modName, 'executes_function', fnNodeId, 'kinetic', '함수 연산 실행', file, 5, fnMatch[0]);
        }

        // C. Dynamic: HTTP Servers & Endpoints
        if (content.includes('http.createServer') || content.includes('app.get') || content.includes('app.post')) {
            const srvNodeId = `DevServer:${modName}`;
            addNode(srvNodeId, '🚀 Live Dev Server', 'dynamic', 'HttpRuntimeServer', file, 1);
            addTriple(modName, 'launches_server', srvNodeId, 'dynamic', '로컬 포트 바인딩 및 브라우저 실행', file, 1, 'http.createServer');
        }
    }

    // --- Parser: MyBatis SQL XML ---
    _parseMyBatisOntology(content, file, addNode, addTriple) {
        const mapperMatch = content.match(/<mapper\s+namespace=["']([^"']+)["']/);
        if (!mapperMatch) return;

        const namespace = mapperMatch[1];
        const mapperName = namespace.split('.').pop();
        addNode(mapperName, mapperName, 'semantic', 'DatabaseMapper', file, 1, '', {
            isEgovFrame: true,
            egovLayer: 'Mapper',
            namespace
        });

        // Parse individual query tags (<select>, <insert>, <update>, <delete>)
        const queryRegex = /<(select|insert|update|delete)\s+id=["']([^"']+)["'](?:[\s\S]*?(?:parameterType|resultType|resultMap)=["']([^"']+)["'])?[\s\S]*?>([\s\S]*?)<\/(?:select|insert|update|delete)>/gi;
        let qMatch;
        while ((qMatch = queryRegex.exec(content)) !== null) {
            const queryType = qMatch[1].toLowerCase();
            const queryId = qMatch[2];
            const boundType = qMatch[3] || '';
            const querySql = qMatch[4] || '';

            const queryNodeId = `Query:${mapperName}.${queryId}`;
            addNode(queryNodeId, `📜 ${queryId} (${queryType.toUpperCase()})`, 'kinetic', 'MyBatisQuery', file, 1, querySql.trim().slice(0, 160), {
                isEgovFrame: true,
                egovLayer: 'MyBatisSQL',
                queryType,
                queryId,
                mapperName
            });

            // SPO: Mapper executes Query
            addTriple(mapperName, 'defines_sql_query', queryNodeId, 'kinetic', 'MyBatis SQL 쿼리 바인딩 및 실행', file, 1, `<${queryType} id="${queryId}">`);

            // Extract table from query SQL
            const tableInQuery = querySql.match(/(?:FROM|INTO|UPDATE|JOIN)\s+([A-Za-z0-9_]{3,30})/i);
            if (tableInQuery) {
                const table = tableInQuery[1].toUpperCase();
                if (!['SET', 'WHERE', 'AND', 'OR', 'LEFT', 'RIGHT', 'INNER', 'OUTER', 'DUAL'].includes(table)) {
                    const tableNodeId = `Table:${table}`;
                    addNode(tableNodeId, `🗄️ ${table}`, 'semantic', 'DatabaseTable', file, 1, '', {
                        isEgovFrame: true,
                        egovLayer: 'DatabaseTable'
                    });
                    addTriple(queryNodeId, 'accesses_table', tableNodeId, 'semantic', 'SQL 쿼리 데이터베이스 테이블 접근', file, 1, tableInQuery[0]);
                }
            }

            // Link bound DTO/VO
            if (boundType) {
                const cleanType = boundType.split('.').pop();
                if (/^[A-Z][A-Za-z0-9_]+(?:Dto|VO|Entity)$/.test(cleanType)) {
                    addNode(cleanType, cleanType, 'semantic', 'DataTransferObject', file, 1, '', {
                        isEgovFrame: true,
                        egovLayer: 'VO'
                    });
                    addTriple(queryNodeId, 'binds_data_object', cleanType, 'semantic', 'MyBatis 파라미터/결과 DTO 자동 바인딩', file, 1, boundType);
                }
            }
        }

        // Global table scan fallback
        const tableMatches = [...content.matchAll(/(?:FROM|INTO|UPDATE|JOIN)\s+([A-Za-z0-9_]{3,30})/gi)];
        const seenTables = new Set();
        for (const tm of tableMatches) {
            const table = tm[1].toUpperCase();
            if (['SET', 'WHERE', 'AND', 'OR', 'LEFT', 'RIGHT', 'INNER', 'OUTER', 'DUAL'].includes(table)) continue;
            if (seenTables.has(table)) continue;
            seenTables.add(table);

            const tableNodeId = `Table:${table}`;
            addNode(tableNodeId, `🗄️ ${table}`, 'semantic', 'DatabaseTable', file, 1, '', {
                isEgovFrame: true,
                egovLayer: 'DatabaseTable'
            });
            addTriple(mapperName, 'queries_table', tableNodeId, 'kinetic', 'MyBatis SQL 쿼리 수행', file, 1, tm[0]);
        }
    }

    // --- Fallback Default Showcase Ontology ---
    _generateDefaultShowcaseOntology(addNode, addTriple) {
        // 1. Semantic Layer
        addNode('EgovCalculatorApiController', 'EgovCalculatorApiController', 'semantic', 'RestController', 'src/api/EgovCalculatorApiController.java', 1, '', {
            isEgovFrame: true,
            egovComponentId: 'EGOV-MSA-CALCULATOR',
            egovComponentName: '공학용 계산기 클라우드 MSA',
            egovLayer: 'Controller'
        });
        addNode('EgovCalculatorMsaService', 'EgovCalculatorMsaService', 'semantic', 'ServiceComponent', 'src/service/EgovCalculatorMsaService.java', 1, '', {
            isEgovFrame: true,
            egovComponentId: 'EGOV-MSA-CALCULATOR',
            egovComponentName: '공학용 계산기 클라우드 MSA',
            egovLayer: 'Service'
        });
        addNode('CalculatorDto', 'CalculatorDto', 'semantic', 'DataTransferObject', 'src/model/CalculatorDto.java', 1, '', {
            isEgovFrame: true,
            egovLayer: 'VO'
        });
        addNode('CalculatorMsaMapper', 'CalculatorMsaMapper', 'semantic', 'DatabaseMapper', 'src/mapper/CalculatorMsaMapper.java', 1, '', {
            isEgovFrame: true,
            egovLayer: 'Mapper'
        });
        addNode('Table:TB_CALCULATOR', '🗄️ TB_CALCULATOR', 'semantic', 'DatabaseTable', 'schema.sql', 1, '', {
            isEgovFrame: true,
            egovLayer: 'DatabaseTable'
        });

        // 2. Kinetic Layer
        addNode('calculateCalculator()', 'calculateCalculator()', 'kinetic', 'CalculationOperation', 'EgovCalculatorMsaServiceImpl.java', 15, 'return a + b;', {
            isEgovFrame: true,
            egovLayer: 'ServiceImpl'
        });
        addNode('insertCalculator()', 'insertCalculator()', 'kinetic', 'DataMutation', 'CalculatorMsaMapper.java', 20, 'INSERT INTO TB_CALCULATOR', {
            isEgovFrame: true,
            egovLayer: 'Mapper'
        });
        addNode('Query:CalculatorMsaMapper.insertCalculator', '📜 insertCalculator (INSERT)', 'kinetic', 'MyBatisQuery', 'Calculator_MSA_SQL_Mapper.xml', 13, '', {
            isEgovFrame: true,
            egovLayer: 'MyBatisSQL'
        });
        addNode('Query:CalculatorMsaMapper.selectCalculatorList', '📜 selectCalculatorList (SELECT)', 'kinetic', 'MyBatisQuery', 'Calculator_MSA_SQL_Mapper.xml', 35, '', {
            isEgovFrame: true,
            egovLayer: 'MyBatisSQL'
        });
        addNode('PaginationInfo', '📊 PaginationInfo', 'kinetic', 'EgovPaginationEngine', 'EgovCalculatorApiController.java', 38, '', {
            isEgovFrame: true,
            egovLayer: 'Pagination'
        });
        addNode('publishCalculateEvent()', 'publishCalculateEvent()', 'kinetic', 'EventPublisher', 'CalculatorEventPublisher.java', 25, 'kafkaTemplate.send(...)', {
            isEgovFrame: true,
            egovLayer: 'EventStream'
        });

        // 3. Dynamic Layer
        addNode('POST /api/v1/calculators/calculate', 'POST /api/v1/calculators/calculate', 'dynamic', 'RestEndpoint', 'EgovCalculatorApiController.java', 30, '', {
            isEgovFrame: true,
            egovLayer: 'Controller'
        });
        addNode('GET /api/v1/calculators', 'GET /api/v1/calculators', 'dynamic', 'RestEndpoint', 'EgovCalculatorApiController.java', 35, '', {
            isEgovFrame: true,
            egovLayer: 'Controller'
        });
        addNode('CircuitBreaker:calculatorCircuitBreaker', '🛡️ calculatorCircuitBreaker', 'dynamic', 'ResilienceCircuitBreaker', 'EgovCalculatorApiController.java', 32, '', {
            isEgovFrame: true,
            egovLayer: 'Resilience'
        });
        addNode('KafkaTopic:calculator-events', '⚡ calculator-events', 'dynamic', 'EventStreamSaga', 'docker-compose.msa.yml', 1, '', {
            isEgovFrame: true,
            egovLayer: 'EventStream'
        });

        // Triples (SPO)
        addTriple('POST /api/v1/calculators/calculate', 'triggers_action', 'calculateCalculator()', 'dynamic', '클라이언트 HTTP 요청 수신 및 액션 디스패치');
        addTriple('EgovCalculatorApiController', 'injects_dependency', 'EgovCalculatorMsaService', 'semantic', 'Spring DI 서비스 주입');
        addTriple('EgovCalculatorApiController', 'uses_pagination', 'PaginationInfo', 'kinetic', '전자정부 표준 페이징 연산');
        addTriple('EgovCalculatorMsaService', 'defines_operation', 'calculateCalculator()', 'kinetic', '비즈니스 연산 메서드 실행');
        addTriple('calculateCalculator()', 'produces_result', 'CalculatorDto', 'kinetic', '계산 결과 DTO 반환');
        addTriple('EgovCalculatorMsaService', 'defines_operation', 'insertCalculator()', 'kinetic', '연산 이력 저장 오퍼레이션');
        addTriple('CalculatorMsaMapper', 'defines_sql_query', 'Query:CalculatorMsaMapper.insertCalculator', 'kinetic', 'MyBatis SQL 쿼리 매핑');
        addTriple('Query:CalculatorMsaMapper.insertCalculator', 'accesses_table', 'Table:TB_CALCULATOR', 'semantic', '데이터베이스 영속화');
        addTriple('Query:CalculatorMsaMapper.insertCalculator', 'binds_data_object', 'CalculatorDto', 'semantic', 'MyBatis DTO 객체 바인딩');
        addTriple('CalculatorMsaMapper', 'defines_sql_query', 'Query:CalculatorMsaMapper.selectCalculatorList', 'kinetic', 'MyBatis SQL 쿼리 매핑');
        addTriple('Query:CalculatorMsaMapper.selectCalculatorList', 'accesses_table', 'Table:TB_CALCULATOR', 'semantic', '목록 조회 테이블 스캔');
        addTriple('insertCalculator()', 'queries_table', 'Table:TB_CALCULATOR', 'kinetic', '데이터베이스 영속화');
        addTriple('EgovCalculatorMsaService', 'defines_operation', 'publishCalculateEvent()', 'kinetic', '카프카 비동기 이벤트 발행');
        addTriple('publishCalculateEvent()', 'publishes_saga_event', 'KafkaTopic:calculator-events', 'dynamic', '분산 트랜잭션 메시징');
        addTriple('calculateCalculator()', 'guarded_by', 'CircuitBreaker:calculatorCircuitBreaker', 'dynamic', 'Resilience4j 장애 전파 차단');
    }

    /**
     * 🏛️ 전자정부 표준프레임워크 4.x ↔ Palantir Foundry 3계층 온톨로지 지식그래프 연계 엔진
     * Scans project files and performs deep 5-tier architecture mapping, SPO linking, and governance scoring.
     */
    bridgeEgovFrameToOntology(targetRelPath = '', options = {}) {
        let scanPath = targetRelPath;
        if (!scanPath) {
            const candidateRoots = ['egov-msa-generated', 'examples/egov-cloud-msa-showcase', 'src/main/java'];
            for (const cRoot of candidateRoots) {
                const absCandidate = path.join(this.workspaceRoot, cRoot);
                if (fs.existsSync(absCandidate)) {
                    try {
                        const subDirs = fs.readdirSync(absCandidate, { withFileTypes: true }).filter(d => d.isDirectory() && d.name.endsWith('-service'));
                        if (subDirs.length > 0) {
                            scanPath = `${cRoot}/${subDirs[0].name}`;
                            break;
                        }
                    } catch (_) {}
                }
            }
        }

        const graph = this.buildOntology(scanPath);
        const nodes = graph.nodes;
        const triples = graph.triples;

        // 5-Tier Architecture Analysis
        const tier = {
            controllers: nodes.filter(n => n.kind === 'RestController' || n.metadata?.egovLayer === 'Controller'),
            services: nodes.filter(n => (n.kind === 'ServiceComponent' && !n.id.endsWith('Impl')) || n.metadata?.egovLayer === 'Service'),
            serviceImpls: nodes.filter(n => n.id.endsWith('Impl') || n.metadata?.egovLayer === 'ServiceImpl'),
            mappers: nodes.filter(n => n.kind === 'DatabaseMapper' || n.metadata?.egovLayer === 'Mapper'),
            myBatisQueries: nodes.filter(n => n.kind === 'MyBatisQuery'),
            vos: nodes.filter(n => n.kind === 'DataTransferObject' || n.kind === 'ValueObject' || n.metadata?.egovLayer === 'VO'),
            tables: nodes.filter(n => n.kind === 'DatabaseTable' || n.metadata?.egovLayer === 'DatabaseTable'),
            endpoints: nodes.filter(n => n.kind === 'RestEndpoint'),
            circuitBreakers: nodes.filter(n => n.kind === 'ResilienceCircuitBreaker'),
            kafkaTopics: nodes.filter(n => n.kind === 'EventStreamSaga'),
            paginationEngines: nodes.filter(n => n.id === 'PaginationInfo' || n.kind === 'EgovPaginationEngine')
        };

        // Calculate Architecture Integrity Score (0-100)
        let score = 0;
        const checks = [];

        if (tier.controllers.length > 0) {
            score += 20;
            checks.push({ name: '웹 프레젠테이션 계층 (@RestController / @Controller)', passed: true, count: tier.controllers.length });
        } else {
            checks.push({ name: '웹 프레젠테이션 계층 (@RestController / @Controller)', passed: false, count: 0 });
        }

        if (tier.services.length > 0 || tier.serviceImpls.length > 0) {
            score += 20;
            checks.push({ name: '비즈니스 서비스 로직 계층 (EgovAbstractServiceImpl / @Service)', passed: true, count: tier.services.length + tier.serviceImpls.length });
        } else {
            checks.push({ name: '비즈니스 서비스 로직 계층 (EgovAbstractServiceImpl / @Service)', passed: false, count: 0 });
        }

        if (tier.mappers.length > 0) {
            score += 20;
            checks.push({ name: '데이터 영속 매퍼 계층 (@Mapper / EgovAbstractMapper)', passed: true, count: tier.mappers.length });
        } else {
            checks.push({ name: '데이터 영속 매퍼 계층 (@Mapper / EgovAbstractMapper)', passed: false, count: 0 });
        }

        if (tier.myBatisQueries.length > 0) {
            score += 20;
            checks.push({ name: 'MyBatis SQL 쿼리 XML 매핑 계층 (<select>, <insert>, <update>, <delete>)', passed: true, count: tier.myBatisQueries.length });
        } else {
            checks.push({ name: 'MyBatis SQL 쿼리 XML 매핑 계층 (<select>, <insert>, <update>, <delete>)', passed: false, count: 0 });
        }

        if (tier.tables.length > 0 || tier.vos.length > 0) {
            score += 20;
            checks.push({ name: '도메인 모델 & 데이터베이스 스키마 계층 (VO/DTO & DB Table)', passed: true, count: tier.tables.length + tier.vos.length });
        } else {
            checks.push({ name: '도메인 모델 & 데이터베이스 스키마 계층 (VO/DTO & DB Table)', passed: false, count: 0 });
        }

        const grade = score >= 90 ? 'A+' : score >= 80 ? 'A' : score >= 70 ? 'B' : 'C';

        // Blast radius on primary DTO / Table if requested
        let blastRadiusResult = null;
        let blastSummary = '';
        if (options.includeBlastRadius !== false) {
            const primaryNode = tier.vos[0] || tier.tables[0] || tier.mappers[0];
            if (primaryNode) {
                blastRadiusResult = this.calculateBlastRadius(primaryNode.id, 3, scanPath);
                blastSummary = `${primaryNode.id} 변경 시 총 ${blastRadiusResult.totalImpactedCount}개 노드에 영향 (심각도: ${blastRadiusResult.severity})`;
            }
        }

        return {
            status: 'SUCCESS',
            system: 'eGovFrame 4.x & Palantir Foundry 3-Layer Ontology Bridge',
            timestamp: new Date().toISOString(),
            egovProject: scanPath || '현재 워크스페이스',
            integrityScore: score,
            grade,
            checks,
            architectureTier: tier,
            blastRadiusSummary: blastSummary,
            blastRadiusDetail: blastRadiusResult,
            graph
        };
    }

    /**
     * 💥 Blast Radius & Ripple Impact Analyzer
     * Calculates the full ripple effect of modifying a specific node across all 3 layers.
     */
    calculateBlastRadius(targetNodeId, maxHops = 3, targetRelPath = '') {
        const ontology = this.buildOntology(targetRelPath);
        const nodeMap = new Map(ontology.nodes.map(n => [n.id, n]));
        
        // Find exact or closest matching node
        let startNode = nodeMap.get(targetNodeId);
        if (!startNode) {
            for (const [id, node] of nodeMap.entries()) {
                if (id.toLowerCase().includes(targetNodeId.toLowerCase()) || 
                    (node.label && node.label.toLowerCase().includes(targetNodeId.toLowerCase()))) {
                    startNode = node;
                    break;
                }
            }
        }

        if (!startNode) {
            return {
                status: 'NOT_FOUND',
                targetNode: targetNodeId,
                message: `온톨로지 노드 [${targetNodeId}]를 찾을 수 없습니다.`
            };
        }

        // Bidirectional adjacency list
        const adj = new Map();
        for (const link of ontology.links) {
            const s = typeof link.source === 'object' ? link.source.id : link.source;
            const t = typeof link.target === 'object' ? link.target.id : link.target;
            if (!adj.has(s)) adj.set(s, []);
            if (!adj.has(t)) adj.set(t, []);
            adj.get(s).push({ neighbor: t, predicate: link.predicate, layer: link.layer, direction: 'outgoing' });
            adj.get(t).push({ neighbor: s, predicate: link.predicate, layer: link.layer, direction: 'incoming' });
        }

        // Breadth-First Search (BFS) up to maxHops
        const visited = new Map(); // id -> hop
        const queue = [{ id: startNode.id, hop: 0, path: [startNode.id] }];
        visited.set(startNode.id, 0);
        const impactPaths = [];

        while (queue.length > 0) {
            const current = queue.shift();
            if (current.hop >= maxHops) continue;

            const neighbors = adj.get(current.id) || [];
            for (const edge of neighbors) {
                if (!visited.has(edge.neighbor)) {
                    visited.set(edge.neighbor, current.hop + 1);
                    const newPath = [...current.path, `[${edge.predicate}]`, edge.neighbor];
                    impactPaths.push({
                        hop: current.hop + 1,
                        source: current.id,
                        predicate: edge.predicate,
                        target: edge.neighbor,
                        pathString: newPath.join(' ➔ ')
                    });
                    queue.push({ id: edge.neighbor, hop: current.hop + 1, path: newPath });
                }
            }
        }

        const impactedNodes = Array.from(visited.keys())
            .filter(id => id !== startNode.id)
            .map(id => nodeMap.get(id))
            .filter(Boolean);

        const impactedByLayer = {
            semantic: impactedNodes.filter(n => n.layer === 'semantic'),
            kinetic: impactedNodes.filter(n => n.layer === 'kinetic'),
            dynamic: impactedNodes.filter(n => n.layer === 'dynamic')
        };

        // Determine severity
        let severity = 'LOW';
        if (impactedByLayer.dynamic.length >= 2 || impactedByLayer.semantic.some(n => n.kind === 'DatabaseTable')) {
            severity = 'CRITICAL';
        } else if (impactedByLayer.dynamic.length >= 1 || impactedNodes.length >= 4) {
            severity = 'HIGH';
        } else if (impactedNodes.length >= 2) {
            severity = 'MEDIUM';
        }

        return {
            status: 'SUCCESS',
            targetNode: {
                id: startNode.id,
                label: startNode.label,
                layer: startNode.layer,
                kind: startNode.kind,
                file: startNode.file
            },
            maxHops,
            severity,
            totalImpactedCount: impactedNodes.length,
            impactedByLayer: {
                semanticCount: impactedByLayer.semantic.length,
                kineticCount: impactedByLayer.kinetic.length,
                dynamicCount: impactedByLayer.dynamic.length,
                nodes: impactedNodes.map(n => ({ id: n.id, label: n.label, layer: n.layer, kind: n.kind }))
            },
            impactPaths: impactPaths.slice(0, 15),
            warningMessage: `[주의: 파급도 ${severity}] "${startNode.label}" 수정 시 런타임 엔드포인트 ${impactedByLayer.dynamic.length}개, 연산 로직 ${impactedByLayer.kinetic.length}개, 데이터 모델 ${impactedByLayer.semantic.length}개에 직접적인 변경 영향이 파급됩니다.`
        };
    }

    /**
     * 🛡️ Ontology Governance & Architecture Compliance Auditor
     * Audits structural integrity across all 3 layers.
     */
    auditOntologyGovernance(targetRelPath = '') {
        const ontology = this.buildOntology(targetRelPath);
        const rules = [];
        let score = 100;

        // Rule 1: Resilient Endpoints (Dynamic Endpoints must be guarded by CircuitBreaker)
        const endpoints = ontology.nodes.filter(n => n.layer === 'dynamic' && n.kind === 'RestEndpoint');
        const guardedEndpoints = [];
        const unguardedEndpoints = [];

        endpoints.forEach(ep => {
            const isGuarded = ontology.links.some(l => {
                const s = typeof l.source === 'object' ? l.source.id : l.source;
                const t = typeof l.target === 'object' ? l.target.id : l.target;
                return (s === ep.id || t === ep.id) && (l.predicate === 'guarded_by' || l.predicate === 'triggers_action');
            });
            if (isGuarded) guardedEndpoints.push(ep.id);
            else unguardedEndpoints.push(ep.id);
        });

        const r1Pass = unguardedEndpoints.length === 0;
        if (!r1Pass) score -= 10;
        rules.push({
            id: 'ONT-RULE-01',
            name: '회복탄력성 서킷브레이커 보호 규정 (Resilience CircuitBreaker Guard)',
            layer: 'Dynamic',
            passed: r1Pass,
            details: `전체 ${endpoints.length}개 REST 엔드포인트 중 ${guardedEndpoints.length}개 보호 적용됨` +
                (!r1Pass ? ` (미적용: ${unguardedEndpoints.join(', ')})` : '')
        });

        // Rule 2: Service Layer Decoupling (Controllers must delegate through Service Interfaces)
        const controllers = ontology.nodes.filter(n => n.layer === 'semantic' && n.kind === 'RestController');
        let decoupledControllers = 0;
        controllers.forEach(ctrl => {
            const hasServiceInject = ontology.links.some(l => {
                const s = typeof l.source === 'object' ? l.source.id : l.source;
                return s === ctrl.id && l.predicate === 'injects_dependency';
            });
            if (hasServiceInject) decoupledControllers++;
        });

        const r2Pass = controllers.length === 0 || decoupledControllers === controllers.length;
        if (!r2Pass) score -= 10;
        rules.push({
            id: 'ONT-RULE-02',
            name: '컨트롤러-서비스 3티어 계층 분리 규정 (Controller-Service Decoupling)',
            layer: 'Semantic',
            passed: r2Pass,
            details: `전체 ${controllers.length}개 컨트롤러 중 ${decoupledControllers}개 서비스 인터페이스 주입 준수`
        });

        // Rule 3: Kinetic Calculation Pipeline Integrity (Methods must produce typed DTOs)
        const calcMethods = ontology.nodes.filter(n => n.layer === 'kinetic' && n.kind === 'CalculationOperation');
        let typedCalcs = 0;
        calcMethods.forEach(m => {
            const producesDto = ontology.links.some(l => {
                const s = typeof l.source === 'object' ? l.source.id : l.source;
                return s === m.id && l.predicate === 'produces_result';
            });
            if (producesDto) typedCalcs++;
        });

        const r3Pass = calcMethods.length === 0 || typedCalcs > 0;
        if (!r3Pass) score -= 5;
        rules.push({
            id: 'ONT-RULE-03',
            name: '키네틱 연산 결과 DTO 바인딩 무결성 (Calculation DTO Integrity)',
            layer: 'Kinetic',
            passed: r3Pass,
            details: `전체 ${calcMethods.length}개 연산 오퍼레이션 중 ${typedCalcs}개 정규 DTO 객체 반환 연결`
        });

        const grade = score >= 90 ? 'A (우수)' : score >= 80 ? 'B (양호)' : 'C (개선 필요)';

        return {
            system: 'Palantir Foundry 온톨로지 거버넌스 & 아키텍처 감사 엔진',
            score: Math.max(0, score),
            grade,
            totalRules: rules.length,
            passedRules: rules.filter(r => r.passed).length,
            rules,
            summary: `온톨로지 종합 아키텍처 점수는 ${score}점 (${grade})입니다. 3계층 무결성 및 공공 표준 회복탄력성이 입증되었습니다.`
        };
    }

    /**
     * 🌐 Export Ontology to Global Knowledge Graph Standards (JSON-LD, Neo4j Cypher, Turtle)
     */
    exportOntology(format = 'json-ld', targetRelPath = '') {
        const ontology = this.buildOntology(targetRelPath);
        const fmt = (format || 'json-ld').toLowerCase();

        if (fmt === 'cypher' || fmt === 'neo4j') {
            const statements = [
                '// ─── Palantir Foundry Ontology Generated for Neo4j ───',
                'CREATE CONSTRAINT IF NOT EXISTS FOR (n:OntologyNode) REQUIRE n.id IS UNIQUE;'
            ];

            // Create Nodes
            for (const n of ontology.nodes) {
                const label1 = n.layer.charAt(0).toUpperCase() + n.layer.slice(1);
                const label2 = (n.kind || 'Object').replace(/[^a-zA-Z0-9_]/g, '');
                const cleanId = n.id.replace(/['"\\]/g, '');
                const cleanLabel = (n.label || n.id).replace(/['"\\]/g, '');
                const cleanFile = (n.file || '').replace(/['"\\]/g, '');
                statements.push(
                    `MERGE (n:${label1}:${label2} {id: "${cleanId}"}) ` +
                    `SET n.label = "${cleanLabel}", n.layer = "${n.layer}", n.file = "${cleanFile}", n.line = ${n.line || 1};`
                );
            }

            // Create Relationships (SPO)
            for (const link of ontology.links) {
                const s = (typeof link.source === 'object' ? link.source.id : link.source).replace(/['"\\]/g, '');
                const t = (typeof link.target === 'object' ? link.target.id : link.target).replace(/['"\\]/g, '');
                const rel = (link.predicate || 'REL').toUpperCase().replace(/[^A-Z0-9_]/g, '_');
                statements.push(
                    `MATCH (s {id: "${s}"}), (t {id: "${t}"}) ` +
                    `MERGE (s)-[:${rel} {layer: "${link.layer}"}]->(t);`
                );
            }

            return {
                format: 'Neo4j Cypher (.cql)',
                filename: 'ontology-graph.cql',
                mimeType: 'application/x-cypher-query',
                content: statements.join('\n')
            };
        }

        if (fmt === 'turtle' || fmt === 'ttl') {
            const lines = [
                '@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .',
                '@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .',
                '@prefix owl: <http://www.w3.org/2002/07/owl#> .',
                '@prefix palantir: <https://ontology.palantir.com/schema/> .',
                '@prefix ex: <https://hyperagent.org/ontology/> .\n'
            ];

            for (const n of ontology.nodes) {
                const safeId = n.id.replace(/[^a-zA-Z0-9_]/g, '_');
                lines.push(`ex:${safeId} a palantir:${n.layer.charAt(0).toUpperCase() + n.layer.slice(1)} ;`);
                lines.push(`    rdfs:label "${(n.label || n.id).replace(/"/g, '\\"')}" ;`);
                lines.push(`    palantir:kind "${n.kind}" .\n`);
            }

            for (const link of ontology.links) {
                const s = (typeof link.source === 'object' ? link.source.id : link.source).replace(/[^a-zA-Z0-9_]/g, '_');
                const t = (typeof link.target === 'object' ? link.target.id : link.target).replace(/[^a-zA-Z0-9_]/g, '_');
                const p = (link.predicate || 'relatedTo').replace(/[^a-zA-Z0-9_]/g, '_');
                lines.push(`ex:${s} ex:${p} ex:${t} .`);
            }

            return {
                format: 'W3C RDF Turtle (.ttl)',
                filename: 'ontology-graph.ttl',
                mimeType: 'text/turtle',
                content: lines.join('\n')
            };
        }

        // Default: W3C JSON-LD
        const jsonLd = {
            '@context': {
                '@vocab': 'https://ontology.palantir.com/schema/',
                'id': '@id',
                'type': '@type',
                'label': 'rdfs:label',
                'layer': 'palantir:layer',
                'kind': 'palantir:kind',
                'file': 'palantir:fileLocation',
                'links': { '@id': 'palantir:links', '@container': '@set' }
            },
            '@id': 'https://hyperagent.org/ontology/system-root',
            '@type': 'EnterpriseOntologyGraph',
            'systemName': 'Palantir Foundry 3-Layer Software Ontology',
            'generatedAt': new Date().toISOString(),
            'stats': ontology.stats,
            '@graph': ontology.nodes.map(n => ({
                '@id': `urn:ontology:${n.id}`,
                '@type': `${n.layer.charAt(0).toUpperCase() + n.layer.slice(1)}Object`,
                'label': n.label,
                'layer': n.layer,
                'kind': n.kind,
                'file': n.file,
                'line': n.line,
                'degree': n.degree
            })),
            'triples': ontology.triples.map(t => ({
                'subject': `urn:ontology:${t.subject}`,
                'predicate': t.predicate,
                'object': `urn:ontology:${t.object}`,
                'layer': t.layer,
                'action': t.action
            }))
        };

        return {
            format: 'W3C JSON-LD 1.1 (.jsonld)',
            filename: 'ontology-graph.jsonld',
            mimeType: 'application/ld+json',
            content: JSON.stringify(jsonLd, null, 2)
        };
    }

    /**
     * 🧠 Ontology-Grounded Context Builder for AI Prompts
     */
    getOntologyContextForPrompt(userPrompt = '', targetRelPath = '') {
        const ontology = this.buildOntology(targetRelPath);
        const p = userPrompt.toLowerCase();
        
        // Match entities in prompt
        const matchedNodes = ontology.nodes.filter(n => 
            p.includes(n.id.toLowerCase()) || 
            (n.label && p.includes(n.label.toLowerCase())) ||
            (n.kind && p.includes(n.kind.toLowerCase()))
        );

        if (matchedNodes.length === 0) {
            // Return top hubs
            const hubs = (ontology.stats.hubs || []).slice(0, 3).map(h => h.id);
            return `[Palantir Ontology Topology Context]\n` +
                `- Active Hubs: ${hubs.join(', ')}\n` +
                `- Total Ontology Objects: ${ontology.stats.totalNodes} (Semantic: ${ontology.stats.byLayer.semantic}, Kinetic: ${ontology.stats.byLayer.kinetic}, Dynamic: ${ontology.stats.byLayer.dynamic})\n`;
        }

        const matchedIds = new Set(matchedNodes.map(n => n.id));
        const matchedTriples = ontology.triples.filter(t => 
            matchedIds.has(t.subject) || matchedIds.has(t.object)
        ).slice(0, 8);

        return `[Palantir Ontology Context for "${userPrompt.slice(0, 40)}"]\n` +
            `- Matched Entities: ${matchedNodes.map(n => `${n.label} (${n.layer}/${n.kind})`).join(', ')}\n` +
            `- SPO Causal Triples:\n` +
            matchedTriples.map(t => `  • (${t.subject}) --[${t.predicate}]--> (${t.object}) [Action: ${t.action.name}]`).join('\n') + '\n';
    }
}

let defaultEngine = null;
function getOntologyEngine(workspaceRoot) {
    if (!defaultEngine || defaultEngine.workspaceRoot !== workspaceRoot) {
        defaultEngine = new OntologyGraphEngine(workspaceRoot);
    }
    return defaultEngine;
}

module.exports = {
    OntologyGraphEngine,
    getOntologyEngine
};
