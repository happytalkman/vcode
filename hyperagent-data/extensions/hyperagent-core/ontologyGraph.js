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

class OntologyGraphEngine {
    constructor(workspaceRoot = process.cwd()) {
        this.workspaceRoot = workspaceRoot;
    }

    /**
     * Analyze workspace or target directory and build Palantir 3-Layer SPO Ontology
     */
    buildOntology(targetRelPath = '') {
        const targetAbs = targetRelPath
            ? path.resolve(this.workspaceRoot, targetRelPath)
            : this.workspaceRoot;
        const scanRoot = fs.existsSync(targetAbs) ? targetAbs : this.workspaceRoot;

        const nodesMap = new Map();
        const links = [];
        const triples = [];
        const fileContents = new Map();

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

        // File scanner with deep recursion
        let scannedFileCount = 0;
        const walk = (dir, depth = 0) => {
            if (depth > 12 || scannedFileCount >= 200 || !fs.existsSync(dir)) return;
            const entries = fs.readdirSync(dir, { withFileTypes: true });

            for (const entry of entries) {
                if (['node_modules', '.git', 'vscodium', '.hyperagent', 'dist', 'build', '.idea', 'egovframe-common-components'].includes(entry.name)) continue;
                const full = path.join(dir, entry.name);

                if (entry.isDirectory()) {
                    walk(full, depth + 1);
                } else if (/\.(java|js|cjs|ts|jsx|tsx|xml|yml|yaml)$/i.test(entry.name)) {
                    scannedFileCount++;
                    let content = '';
                    try { content = fs.readFileSync(full, 'utf8'); } catch (_) { continue; }
                    const relFile = path.relative(this.workspaceRoot, full).replace(/\\/g, '/');
                    fileContents.set(relFile, content);

                    // 1. JAVA SOURCE PARSING
                    if (/\.java$/i.test(entry.name)) {
                        this._parseJavaOntology(content, relFile, addNode, addTriple);
                    }
                    // 2. JAVASCRIPT / TYPESCRIPT PARSING
                    else if (/\.(js|cjs|ts|jsx|tsx)$/i.test(entry.name)) {
                        this._parseJsOntology(content, relFile, addNode, addTriple);
                    }
                    // 3. MYBATIS XML PARSING
                    else if (/\.xml$/i.test(entry.name) && content.includes('<mapper')) {
                        this._parseMyBatisOntology(content, relFile, addNode, addTriple);
                    }
                }
            }
        };

        walk(scanRoot, 0);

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

        return {
            system: 'Palantir Foundry 3-Layer Ontology Knowledge Graph',
            timestamp: new Date().toISOString(),
            scannedPath: path.relative(this.workspaceRoot, scanRoot).replace(/\\/g, '/') || '.',
            stats,
            nodes: nodesList,
            links,
            triples
        };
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

        let semanticKind = 'Class';
        if (classType === 'interface') semanticKind = 'Interface';
        else if (className.endsWith('Dto') || className.endsWith('VO')) semanticKind = 'DataTransferObject';
        else if (className.endsWith('Entity')) semanticKind = 'DomainEntity';
        else if (className.endsWith('Service') || className.endsWith('ServiceImpl')) semanticKind = 'ServiceComponent';
        else if (className.endsWith('Controller')) semanticKind = 'RestController';
        else if (className.endsWith('Mapper')) semanticKind = 'DatabaseMapper';
        else if (className.endsWith('Publisher') || className.endsWith('EventPublisher')) semanticKind = 'EventPublisher';
        else if (className.endsWith('Client') || className.endsWith('FeignClient')) semanticKind = 'FeignClient';

        // Add main class to Semantic Layer
        addNode(className, className, 'semantic', semanticKind, file, 25, classMatch[0], {
            packageName: (content.match(/package\s+([^;]+);/) || [])[1] || ''
        });

        // Hierarchy relationships (SPO)
        if (superclass) {
            addNode(superclass, superclass, 'semantic', 'BaseClass', file, 25);
            addTriple(className, 'inherits_from', superclass, 'semantic', '상속 및 확장', file, 25, `class ${className} extends ${superclass}`);
        }
        for (const iface of interfaces) {
            if (iface) {
                addNode(iface, iface, 'semantic', 'Interface', file, 25);
                addTriple(className, 'implements_contract', iface, 'semantic', '인터페이스 규약 구현', file, 25, `implements ${iface}`);
            }
        }

        // Field Injections (@Autowired / @Resource)
        const fieldRegex = /(?:@Autowired|@Resource)[\s\S]{0,120}?private\s+([A-Za-z0-9_]+)\s+([A-Za-z0-9_]+);/g;
        let fieldMatch;
        while ((fieldMatch = fieldRegex.exec(content)) !== null) {
            const depType = fieldMatch[1];
            if (!['Logger', 'String', 'int', 'boolean'].includes(depType)) {
                addNode(depType, depType, 'semantic', 'ServiceComponent', file, 30);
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
        const methodRegex = /(?:@([A-Za-z0-9_]+)(?:\(([^)]*)\))?[\s\r\n]*)*(?:public|protected)\s+([A-Za-z0-9_<>[\]?,\s]+)\s+([A-Za-z0-9_]+)\s*\(([^)]*)\)[\s\S]*?(?:throws\s+[A-Za-z0-9_,\s]+)?\s*\{/g;
        let methodMatch;
        while ((methodMatch = methodRegex.exec(content)) !== null) {
            const fullMatch = methodMatch[0];
            const returnType = (methodMatch[3] || '').trim();
            const methodName = methodMatch[4];
            const params = methodMatch[5] || '';

            if (['equals', 'hashCode', 'toString', 'getClass', 'wait', 'notify'].includes(methodName)) continue;

            const methodNodeId = `${className}.${methodName}()`;
            let kineticKind = 'BusinessMethod';
            if (/calc|compute|eval|math/i.test(methodName)) kineticKind = 'CalculationOperation';
            else if (/insert|update|delete|save|remove/i.test(methodName)) kineticKind = 'DataMutation';
            else if (/select|get|find|load|read/i.test(methodName)) kineticKind = 'DataRetrieval';
            else if (/publish|send|emit/i.test(methodName)) kineticKind = 'EventPublisher';

            addNode(methodNodeId, `${methodName}()`, 'kinetic', kineticKind, file, 40, fullMatch.slice(0, 140), {
                returnType,
                params
            });

            // SPO: Class executes Method
            addTriple(className, 'defines_operation', methodNodeId, 'kinetic', '비즈니스 오퍼레이션 정의', file, 40, `${methodName}()`);

            // SPO: Method returns DTO
            const cleanReturn = returnType.replace(/ResponseEntity<|List<|Map<|Set<|>|\[\]/g, ' ').split(/\s+/).find(t => /^[A-Z][A-Za-z0-9_]+(?:Dto|VO|Entity)$/.test(t));
            if (cleanReturn) {
                addNode(cleanReturn, cleanReturn, 'semantic', 'DataTransferObject', file, 40);
                addTriple(methodNodeId, 'produces_result', cleanReturn, 'kinetic', '결과 DTO 반환', file, 40, `return ${cleanReturn}`);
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
                    path: fullPath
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

                addNode(cbNodeId, `🛡️ ${cbName}`, 'dynamic', 'ResilienceCircuitBreaker', file, 36, cbMatch ? cbMatch[0] : '@CircuitBreaker');
                addTriple(methodNodeId, 'guarded_by', cbNodeId, 'dynamic', 'Resilience4j 장애 전파 차단', file, 36, '@CircuitBreaker');
            }
        }

        // Kafka / Event publisher detection
        if (content.includes('kafkaTemplate') || content.includes('KafkaTemplate') || className.includes('Publisher')) {
            const topicMatch = content.match(/["']([a-zA-Z0-9_\-\.]+-(?:topic|events|stream|orders|calc))["']/);
            const topicName = topicMatch ? topicMatch[1] : 'calculator-events';
            const kafkaNodeId = `KafkaTopic:${topicName}`;

            addNode(kafkaNodeId, `⚡ ${topicName}`, 'dynamic', 'EventStreamSaga', file, 50);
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
        addNode(mapperName, mapperName, 'semantic', 'DatabaseMapper', file, 1);

        // Extract tables from SQL
        const tableMatches = [...content.matchAll(/(?:FROM|INTO|UPDATE|JOIN)\s+([A-Za-z0-9_]{3,30})/gi)];
        const seenTables = new Set();
        for (const tm of tableMatches) {
            const table = tm[1].toUpperCase();
            if (['SET', 'WHERE', 'AND', 'OR', 'LEFT', 'RIGHT', 'INNER', 'OUTER', 'DUAL'].includes(table)) continue;
            if (seenTables.has(table)) continue;
            seenTables.add(table);

            const tableNodeId = `Table:${table}`;
            addNode(tableNodeId, `🗄️ ${table}`, 'semantic', 'DatabaseTable', file, 1);
            addTriple(mapperName, 'queries_table', tableNodeId, 'kinetic', 'MyBatis SQL 쿼리 수행', file, 1, tm[0]);
        }
    }

    // --- Fallback Default Showcase Ontology ---
    _generateDefaultShowcaseOntology(addNode, addTriple) {
        // 1. Semantic Layer
        addNode('EgovCalculatorApiController', 'EgovCalculatorApiController', 'semantic', 'RestController', 'src/api/EgovCalculatorApiController.java', 1);
        addNode('EgovCalculatorMsaService', 'EgovCalculatorMsaService', 'semantic', 'ServiceComponent', 'src/service/EgovCalculatorMsaService.java', 1);
        addNode('CalculatorDto', 'CalculatorDto', 'semantic', 'DataTransferObject', 'src/model/CalculatorDto.java', 1);
        addNode('CalculatorMsaMapper', 'CalculatorMsaMapper', 'semantic', 'DatabaseMapper', 'src/mapper/CalculatorMsaMapper.java', 1);
        addNode('Table:TB_CALCULATOR', '🗄️ TB_CALCULATOR', 'semantic', 'DatabaseTable', 'schema.sql', 1);

        // 2. Kinetic Layer
        addNode('calculateCalculator()', 'calculateCalculator()', 'kinetic', 'CalculationOperation', 'EgovCalculatorMsaServiceImpl.java', 15, 'return a + b;');
        addNode('insertCalculator()', 'insertCalculator()', 'kinetic', 'DataMutation', 'CalculatorMsaMapper.java', 20, 'INSERT INTO TB_CALCULATOR');
        addNode('publishCalculateEvent()', 'publishCalculateEvent()', 'kinetic', 'EventPublisher', 'CalculatorEventPublisher.java', 25, 'kafkaTemplate.send(...)');

        // 3. Dynamic Layer
        addNode('POST /api/v1/calculators/calculate', 'POST /api/v1/calculators/calculate', 'dynamic', 'RestEndpoint', 'EgovCalculatorApiController.java', 30);
        addNode('CircuitBreaker:calculatorCircuitBreaker', '🛡️ calculatorCircuitBreaker', 'dynamic', 'ResilienceCircuitBreaker', 'EgovCalculatorApiController.java', 32);
        addNode('KafkaTopic:calculator-events', '⚡ calculator-events', 'dynamic', 'EventStreamSaga', 'docker-compose.msa.yml', 1);

        // Triples (SPO)
        addTriple('POST /api/v1/calculators/calculate', 'triggers_action', 'calculateCalculator()', 'dynamic', '클라이언트 HTTP 요청 수신 및 액션 디스패치');
        addTriple('EgovCalculatorApiController', 'injects_dependency', 'EgovCalculatorMsaService', 'semantic', 'Spring DI 서비스 주입');
        addTriple('EgovCalculatorMsaService', 'defines_operation', 'calculateCalculator()', 'kinetic', '비즈니스 연산 메서드 실행');
        addTriple('calculateCalculator()', 'produces_result', 'CalculatorDto', 'kinetic', '계산 결과 DTO 반환');
        addTriple('EgovCalculatorMsaService', 'defines_operation', 'insertCalculator()', 'kinetic', '연산 이력 저장 오퍼레이션');
        addTriple('insertCalculator()', 'queries_table', 'Table:TB_CALCULATOR', 'kinetic', '데이터베이스 영속화');
        addTriple('EgovCalculatorMsaService', 'defines_operation', 'publishCalculateEvent()', 'kinetic', '카프카 비동기 이벤트 발행');
        addTriple('publishCalculateEvent()', 'publishes_saga_event', 'KafkaTopic:calculator-events', 'dynamic', '분산 트랜잭션 메시징');
        addTriple('calculateCalculator()', 'guarded_by', 'CircuitBreaker:calculatorCircuitBreaker', 'dynamic', 'Resilience4j 장애 전파 차단');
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
