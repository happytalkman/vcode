/**
 * OpenAI 형식(대화 · 도구 호출)과 Anthropic Messages API 형식 사이의 변환. 상태가 없는 순수 함수다.
 * agentCore 의 _convertOpenAiToAnthropicPayload · _convertAnthropicResponseToOpenAi 가 이 함수들을 부른다.
 */
'use strict';

/**
 * Converts OpenAI-style chat/tool payload into Anthropic `/v1/messages` native format
 */
function toAnthropicPayload(bodyOrMessages, toolsArg = null, modelArg = null) {
    const isArrayInput = Array.isArray(bodyOrMessages);
    const bodyPayload = isArrayInput ? {} : (bodyOrMessages || {});
    const rawMessages = isArrayInput
        ? bodyOrMessages
        : (Array.isArray(bodyPayload.messages) ? bodyPayload.messages : []);
    const rawTools = isArrayInput
        ? (Array.isArray(toolsArg) ? toolsArg : [])
        : (Array.isArray(bodyPayload.tools) ? bodyPayload.tools : []);
    const modelName = isArrayInput
        ? (modelArg || 'claude-3-7-sonnet-20250219')
        : (bodyPayload.model || 'claude-3-7-sonnet-20250219');

    let systemPrompt = '';
    const anthropicMessages = [];

    for (const msg of rawMessages) {
        if (msg.role === 'system') {
            systemPrompt += (systemPrompt ? '\n\n' : '') + (msg.content || '');
        } else if (msg.role === 'user') {
            anthropicMessages.push({
                role: 'user',
                content: String(msg.content || '')
            });
        } else if (msg.role === 'assistant') {
            const blocks = [];
            if (msg.content) {
                blocks.push({ type: 'text', text: String(msg.content) });
            }
            if (Array.isArray(msg.tool_calls)) {
                for (const tc of msg.tool_calls) {
                    let parsedInput = {};
                    try {
                        parsedInput = typeof tc.function.arguments === 'string'
                            ? JSON.parse(tc.function.arguments || '{}')
                            : (tc.function.arguments || {});
                    } catch (e) {
                        parsedInput = {};
                    }
                    blocks.push({
                        type: 'tool_use',
                        id: tc.id || `toolu_${Date.now()}`,
                        name: tc.function.name,
                        input: parsedInput
                    });
                }
            }
            if (blocks.length > 0) {
                anthropicMessages.push({ role: 'assistant', content: blocks });
            }
        } else if (msg.role === 'tool') {
            anthropicMessages.push({
                role: 'user',
                content: [
                    {
                        type: 'tool_result',
                        tool_use_id: msg.tool_call_id || 'toolu_1',
                        content: String(msg.content || '')
                    }
                ]
            });
        }
    }

    const payload = {
        model: modelName,
        max_tokens: bodyPayload.max_tokens || 8192,
        temperature: bodyPayload.temperature ?? 0.2,
        messages: anthropicMessages.length > 0 ? anthropicMessages : [{ role: 'user', content: 'Hello' }]
    };
    if (systemPrompt) {
        payload.system = systemPrompt;
    }
    if (bodyPayload.stream === true) {
        payload.stream = true;
    }
    if (rawTools.length > 0) {
        payload.tools = rawTools.map(t => ({
            name: t.function ? t.function.name : t.name,
            description: (t.function ? t.function.description : t.description) || '',
            input_schema: (t.function ? t.function.parameters : t.input_schema) || { type: 'object', properties: {} }
        }));
        // 프롬프트 캐싱: 도구 정의는 턴마다 같으므로 마지막 도구에 캐시 지점을 둔다.
        payload.tools[payload.tools.length - 1].cache_control = { type: 'ephemeral' };
    }
    // 프롬프트 캐싱: 마지막 메시지에 캐시 지점을 두어 직전 턴까지의 대화(시스템 프롬프트 포함)를 재사용한다.
    const lastMsg = payload.messages[payload.messages.length - 1];
    if (bodyPayload.cache !== false && lastMsg && anthropicMessages.length > 1) {
        if (typeof lastMsg.content === 'string') {
            lastMsg.content = [{ type: 'text', text: lastMsg.content || ' ', cache_control: { type: 'ephemeral' } }];
        } else if (Array.isArray(lastMsg.content) && lastMsg.content.length > 0) {
            const lastBlock = lastMsg.content[lastMsg.content.length - 1];
            lastMsg.content[lastMsg.content.length - 1] = { ...lastBlock, cache_control: { type: 'ephemeral' } };
        }
    }
    return payload;
}

/**
 * Converts Anthropic `/v1/messages` response back to standard OpenAI assistant message format
 */
function fromAnthropicResponse(data) {
    const blocks = Array.isArray(data.content) ? data.content : [];
    let textContent = '';
    let reasoningContent = '';
    const toolCalls = [];

    for (const block of blocks) {
        if (block.type === 'text') {
            textContent += (textContent ? '\n' : '') + (block.text || '');
        } else if (block.type === 'thinking') {
            reasoningContent += (reasoningContent ? '\n' : '') + (block.thinking || '');
        } else if (block.type === 'tool_use') {
            toolCalls.push({
                id: block.id || `call_${Date.now()}`,
                type: 'function',
                function: {
                    name: block.name,
                    arguments: JSON.stringify(block.input || {})
                }
            });
        }
    }

    const msg = {
        role: 'assistant',
        content: textContent,
        reasoning_content: reasoningContent,
        tool_calls: toolCalls.length > 0 ? toolCalls : undefined
    };
    if (data.usage) msg.usage = data.usage;
    if (data.stop_reason === 'max_tokens') msg.truncated = true;
    // 하위 호환용 choices 는 열거되지 않게 둔다 (자기 참조라 JSON.stringify 가 실패한다).
    Object.defineProperty(msg, 'choices', { value: [{ message: msg }], enumerable: false });
    return msg;
}

module.exports = { toAnthropicPayload, fromAnthropicResponse };
