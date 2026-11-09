#!/usr/bin/env node
/**
 * Self-Contained VSIX Extension Packager for HyperAgent Core (`hyperagent-core`)
 * Builds a valid OpenVSX / VS Code `.vsix` archive without external global dependencies.
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const IGNORED_NAMES = new Set([
    '.git',
    '.hyperagent',
    'node_modules',
    '.DS_Store',
    'Thumbs.db'
]);

/**
 * Minimal Pure-JS ZIP Archive Builder (Store / Deflate) for `.vsix` generation
 */
class SimpleZipBuilder {
    constructor() {
        this.entries = [];
    }

    addFile(archivePath, buffer) {
        const normPath = archivePath.replace(/\\/g, '/');
        const rawBuf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(String(buffer), 'utf8');
        const compressed = zlib.deflateRawSync(rawBuf);
        const crc = this._crc32(rawBuf);
        this.entries.push({
            pathBuf: Buffer.from(normPath, 'utf8'),
            rawSize: rawBuf.length,
            compressedBuf: compressed,
            compressedSize: compressed.length,
            crc32: crc
        });
    }

    _crc32(buf) {
        let crc = 0xffffffff;
        for (let i = 0; i < buf.length; i++) {
            crc ^= buf[i];
            for (let j = 0; j < 8; j++) {
                crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
            }
        }
        return (crc ^ 0xffffffff) >>> 0;
    }

    toBuffer() {
        const localParts = [];
        const centralParts = [];
        let offset = 0;

        for (const entry of this.entries) {
            const localHeader = Buffer.alloc(30 + entry.pathBuf.length);
            localHeader.writeUInt32LE(0x04034b50, 0); // Local file header signature
            localHeader.writeUInt16LE(20, 4);         // Version needed (2.0)
            localHeader.writeUInt16LE(0x0800, 6);     // UTF-8 filename flag
            localHeader.writeUInt16LE(8, 8);          // Compression method: Deflate (8)
            localHeader.writeUInt16LE(0, 10);         // Mod time
            localHeader.writeUInt16LE(0x21, 12);      // Mod date
            localHeader.writeUInt32LE(entry.crc32, 14);
            localHeader.writeUInt32LE(entry.compressedSize, 18);
            localHeader.writeUInt32LE(entry.rawSize, 22);
            localHeader.writeUInt16LE(entry.pathBuf.length, 26);
            localHeader.writeUInt16LE(0, 28);
            entry.pathBuf.copy(localHeader, 30);

            localParts.push(localHeader, entry.compressedBuf);

            const centralHeader = Buffer.alloc(46 + entry.pathBuf.length);
            centralHeader.writeUInt32LE(0x02014b50, 0); // Central directory signature
            centralHeader.writeUInt16LE(20, 4);
            centralHeader.writeUInt16LE(20, 6);
            centralHeader.writeUInt16LE(0x0800, 8);
            centralHeader.writeUInt16LE(8, 10);
            centralHeader.writeUInt16LE(0, 12);
            centralHeader.writeUInt16LE(0x21, 14);
            centralHeader.writeUInt32LE(entry.crc32, 16);
            centralHeader.writeUInt32LE(entry.compressedSize, 20);
            centralHeader.writeUInt32LE(entry.rawSize, 24);
            centralHeader.writeUInt16LE(entry.pathBuf.length, 28);
            centralHeader.writeUInt16LE(0, 30);
            centralHeader.writeUInt16LE(0, 32);
            centralHeader.writeUInt16LE(0, 34);
            centralHeader.writeUInt16LE(0, 36);
            centralHeader.writeUInt32LE(0, 38);
            centralHeader.writeUInt32LE(offset, 42);
            entry.pathBuf.copy(centralHeader, 46);

            centralParts.push(centralHeader);
            offset += localHeader.length + entry.compressedSize;
        }

        const centralBuffer = Buffer.concat(centralParts);
        const eocd = Buffer.alloc(22);
        eocd.writeUInt32LE(0x06054b50, 0);
        eocd.writeUInt16LE(0, 4);
        eocd.writeUInt16LE(0, 6);
        eocd.writeUInt16LE(this.entries.length, 8);
        eocd.writeUInt16LE(this.entries.length, 10);
        eocd.writeUInt32LE(centralBuffer.length, 12);
        eocd.writeUInt32LE(offset, 16);
        eocd.writeUInt16LE(0, 20);

        return Buffer.concat([...localParts, centralBuffer, eocd]);
    }
}

function buildVsixManifest(pkg) {
    const id = pkg.name || 'hyperagent-core';
    const publisher = pkg.publisher || 'hyperagent';
    const version = pkg.version || '2.0.0';
    const displayName = pkg.displayName || 'HyperAgent Core Engine';
    const description = pkg.description || 'HyperAgent AI Coding Studio';
    return `<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011" xmlns:d="http://schemas.microsoft.com/developer/vsx-schema-design/2011">
  <Metadata>
    <Identity Language="en-US" Id="${id}" Version="${version}" Publisher="${publisher}" />
    <DisplayName>${displayName}</DisplayName>
    <Description xml:space="preserve">${description}</Description>
    <Tags>ai,egovframe,palantir,ontology,agent,coding</Tags>
    <Categories>AI,Programming Languages,Other</Categories>
    <GalleryFlags>Public</GalleryFlags>
  </Metadata>
  <Installation>
    <InstallationTarget Id="Microsoft.VisualStudio.Code"/>
  </Installation>
  <Dependencies/>
  <Assets>
    <Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true" />
  </Assets>
</PackageManifest>`;
}

function buildContentTypesXml() {
    return `<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension=".json" ContentType="application/json"/>
  <Default Extension=".js" ContentType="application/javascript"/>
  <Default Extension=".cjs" ContentType="application/javascript"/>
  <Default Extension=".html" ContentType="text/html"/>
  <Default Extension=".css" ContentType="text/css"/>
  <Default Extension=".svg" ContentType="image/svg+xml"/>
  <Default Extension=".md" ContentType="text/markdown"/>
  <Default Extension=".vsixmanifest" ContentType="text/xml"/>
</Types>`;
}

function packageHyperAgentVsix(workspaceRoot = path.resolve(__dirname, '..'), customOutPath = '') {
    const extRoot = path.join(workspaceRoot, 'hyperagent-data', 'extensions', 'hyperagent-core');
    const pkgPath = path.join(extRoot, 'package.json');
    if (!fs.existsSync(pkgPath)) {
        throw new Error(`Extension package.json not found at ${pkgPath}`);
    }

    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    const zip = new SimpleZipBuilder();

    zip.addFile('[Content_Types].xml', buildContentTypesXml());
    zip.addFile('extension.vsixmanifest', buildVsixManifest(pkg));

    let packagedFiles = 0;
    const walk = (dir, relPrefix = 'extension') => {
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const entry of entries) {
            if (IGNORED_NAMES.has(entry.name)) continue;
            const fullPath = path.join(dir, entry.name);
            const zipRelPath = `${relPrefix}/${entry.name}`;
            if (entry.isDirectory()) {
                walk(fullPath, zipRelPath);
            } else {
                const buf = fs.readFileSync(fullPath);
                zip.addFile(zipRelPath, buf);
                packagedFiles++;
            }
        }
    };

    walk(extRoot, 'extension');

    const defaultFileName = `${pkg.name}-${pkg.version || '2.0.0'}.vsix`;
    const outPath = customOutPath
        ? path.resolve(workspaceRoot, customOutPath)
        : path.join(workspaceRoot, 'deliverables', defaultFileName);

    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    const zipBuffer = zip.toBuffer();
    fs.writeFileSync(outPath, zipBuffer);

    return {
        success: true,
        vsixPath: outPath,
        outputPath: outPath,
        relativePath: path.relative(workspaceRoot, outPath).replace(/\\/g, '/'),
        publisher: pkg.publisher || 'hyperagent',
        name: pkg.name || 'hyperagent-core',
        version: pkg.version || '2.0.0',
        packagedFiles,
        fileCount: packagedFiles,
        sizeBytes: zipBuffer.length,
        sizeKB: Number((zipBuffer.length / 1024).toFixed(1))
    };
}

if (require.main === module) {
    const root = path.resolve(__dirname, '..');
    const outArg = process.argv[2] || '';
    const res = packageHyperAgentVsix(root, outArg);
    console.log(`✅ VSIX Packaged: ${res.relativePath} (${res.packagedFiles} files, ${(res.sizeBytes / 1024).toFixed(1)} KB)`);
}

module.exports = { packageHyperAgentVsix };
