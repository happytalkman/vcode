/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as assert from 'assert';
import { agentPhases, agentTaskEvent, canResumeAgentTask, canRetryAgentStep, createAgentTask, updateAgentStep, updateAgentTask } from '../../common/agentKernel.js';

suite('Agent Kernel', () => {
	const now = new Date('2026-01-01T00:00:00.000Z');

	test('creates a bounded task with all workflow phases', () => {
		const task = createAgentTask({
			workspace: '/workspace',
			goal: 'Implement a feature',
			timeoutMinutes: 0,
			maxCostUsd: 2000,
			retryLimit: 20,
		}, now);

		assert.strictEqual(task.status, 'queued');
		assert.strictEqual(task.deadlineAt, '2026-01-01T00:01:00.000Z');
		assert.strictEqual(task.maxCostUsd, 1000);
		assert.strictEqual(task.retryLimit, 10);
		assert.deepStrictEqual(task.steps.map(step => step.phase), agentPhases);
		assert.ok(task.steps.every(step => step.status === 'pending' && step.attempts === 0));
	});

	test('resumes paused and failed tasks only within their deadline and budget', () => {
		const task = createAgentTask({ workspace: '/workspace', goal: 'Implement a feature', maxCostUsd: 5 }, now);
		assert.strictEqual(canResumeAgentTask({ ...task, status: 'paused' }, now), true);
		assert.strictEqual(canResumeAgentTask({ ...task, status: 'failed' }, now), true);
		assert.strictEqual(canResumeAgentTask({ ...task, status: 'running' }, now), false);
		assert.strictEqual(canResumeAgentTask({ ...task, status: 'paused', spentCostUsd: 5 }, now), false);
		assert.strictEqual(canResumeAgentTask({ ...task, status: 'paused', deadlineAt: now.toISOString() }, now), false);
	});

	test('retries failed steps within the configured attempt, deadline, and cost limits', () => {
		const task = createAgentTask({ workspace: '/workspace', goal: 'Implement a feature', retryLimit: 1, maxCostUsd: 5 }, now);
		const failedStep = updateAgentStep(task, 'IMPLEMENT', { status: 'failed', attempts: 1 });
		assert.strictEqual(canRetryAgentStep(failedStep, 'IMPLEMENT', now), true);
		assert.strictEqual(canRetryAgentStep(failedStep, 'PLAN', now), false);

		const exhaustedRetries = updateAgentStep(failedStep, 'IMPLEMENT', { attempts: 2 });
		assert.strictEqual(canRetryAgentStep(exhaustedRetries, 'IMPLEMENT', now), false);
		assert.strictEqual(canRetryAgentStep({ ...failedStep, spentCostUsd: 5 }, 'IMPLEMENT', now), false);
		assert.strictEqual(canRetryAgentStep({ ...failedStep, deadlineAt: now.toISOString() }, 'IMPLEMENT', now), false);
	});

	test('pauses a running task when its cost budget is exhausted without mutating the original', () => {
		const queued = createAgentTask({ workspace: '/workspace', goal: 'Implement a feature', maxCostUsd: 2 }, now);
		const running = updateAgentTask(queued, { status: 'running' }, now);
		const paused = updateAgentTask(running, { spentCostUsd: 2 }, now);

		assert.strictEqual(queued.status, 'queued');
		assert.strictEqual(running.status, 'running');
		assert.strictEqual(paused.status, 'paused');
		assert.strictEqual(paused.spentCostUsd, 2);
		assert.strictEqual(paused.updatedAt, now.toISOString());
	});

	test('counts a new attempt only when a step enters the running state', () => {
		const task = createAgentTask({ workspace: '/workspace', goal: 'Implement a feature' }, now);
		const started = updateAgentStep(task, 'IMPLEMENT', { status: 'running', startedAt: now.toISOString() }, now);
		const updated = updateAgentStep(started, 'IMPLEMENT', { summary: 'Still working' }, now);
		const retried = updateAgentStep(updateAgentStep(updated, 'IMPLEMENT', { status: 'failed' }, now), 'IMPLEMENT', { status: 'running' }, now);

		assert.strictEqual(started.steps[2].attempts, 1);
		assert.strictEqual(updated.steps[2].attempts, 1);
		assert.strictEqual(retried.steps[2].attempts, 2);
		assert.strictEqual(task.steps[2].attempts, 0);
	});

	test('bounds audit messages and includes a phase only when provided', () => {
		const event = agentTaskEvent('task-1', 'step', 'x'.repeat(5000), 'TEST', now);
		const statusEvent = agentTaskEvent('task-1', 'status', 'Paused', undefined, now);

		assert.strictEqual(event.message.length, 4000);
		assert.strictEqual(event.phase, 'TEST');
		assert.strictEqual(statusEvent.phase, undefined);
		assert.strictEqual(statusEvent.time, now.toISOString());
	});
});
