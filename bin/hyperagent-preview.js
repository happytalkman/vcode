const path = require('path');
const fs = require('fs');
const { getLocalServerRunner } = require('../hyperagent-data/extensions/hyperagent-core/localServerRunner');

const workspaceRoot = path.resolve(__dirname, '..');
const port = Number(process.argv[2]) || 8080;
const requestedTarget = process.argv[3] || '';
const targetCandidates = ['egov-msa-generated', 'egov-generated', 'examples/egov-cloud-msa-showcase'];
let latestGeneratedTarget = '';
let latestModified = 0;

if (!requestedTarget) {
	const sourceProjects = [];
	const scanProjects = (directory, relativePath, depth) => {
		if (fs.existsSync(path.join(directory, 'src', 'main', 'java'))) {
			sourceProjects.push({ path: relativePath, modified: fs.statSync(directory).mtimeMs });
			return;
		}
		if (depth >= 3 || !fs.existsSync(directory)) return;
		for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
			if (entry.isDirectory() && !entry.isSymbolicLink() && !['node_modules', '.git', 'target'].includes(entry.name)) {
				const childPath = path.join(directory, entry.name);
				scanProjects(childPath, path.join(relativePath, entry.name), depth + 1);
			}
		}
	};

	for (const candidate of targetCandidates) {
		const candidateRoot = path.join(workspaceRoot, candidate);
		if (!fs.existsSync(candidateRoot)) continue;
		scanProjects(candidateRoot, candidate, 0);
		for (const entry of fs.readdirSync(candidateRoot, { withFileTypes: true })) {
			if (!entry.isDirectory()) continue;
			const entryPath = path.join(candidateRoot, entry.name);
			const modified = fs.statSync(entryPath).mtimeMs;
			if (modified > latestModified) {
				latestModified = modified;
				latestGeneratedTarget = path.relative(workspaceRoot, entryPath);
			}
		}
	}
	if (sourceProjects.length) {
		sourceProjects.sort((a, b) => b.modified - a.modified);
		latestGeneratedTarget = sourceProjects[0].path;
	}
}

const targetDir = requestedTarget || latestGeneratedTarget;
const serviceType = process.argv[4] || undefined;
const runner = getLocalServerRunner(workspaceRoot);

runner.startServer({ port, targetDir, serviceType, openBrowser: true, openPath: '/__preview' })
	.then(result => {
		console.log(`HyperAgent preview is running at ${result.url}`);
		console.log('Press Ctrl+C in this window to stop the preview server.');
	})
	.catch(error => {
		console.error(`Could not start HyperAgent preview: ${error.message}`);
		process.exitCode = 1;
	});