import { GoogleGenAI } from '@google/genai';
import type { FlowNode } from '../../src/types/flow.ts';

const ALLOWED_TEXT_MODELS = new Set(['gemini-helium', 'gemini-3.5-flash-lite']);

let cachedAi: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. For local testing, create a .env file in the project root with GEMINI_API_KEY="your_key" and restart npm run dev (or add it in Settings > Secrets).',
    );
  }
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAi;
}

function resolveOpt(
  node: FlowNode,
  msg: Record<string, unknown>,
  key: string,
  fallback = '',
): string {
  const opts =
    msg.options && typeof msg.options === 'object'
      ? (msg.options as Record<string, unknown>)
      : undefined;
  const raw =
    opts && opts[key] !== undefined ? opts[key] : msg[key] !== undefined ? msg[key] : node[key];
  if (raw === undefined || raw === null) return fallback;
  return String(raw).trim();
}

function resolveBool(
  node: FlowNode,
  msg: Record<string, unknown>,
  key: string,
  fallback = false,
): boolean {
  const opts =
    msg.options && typeof msg.options === 'object'
      ? (msg.options as Record<string, unknown>)
      : undefined;
  const raw = opts && opts[key] !== undefined ? opts[key] : node[key];
  if (raw === undefined || raw === null || raw === '') return fallback;
  if (typeof raw === 'boolean') return raw;
  return raw === 'true' || raw === 1 || raw === '1';
}

function resolveModel(node: FlowNode, msg: Record<string, unknown>): string {
  const requested = resolveOpt(node, msg, 'model', 'gemini-helium');
  return ALLOWED_TEXT_MODELS.has(requested) ? requested : 'gemini-helium';
}

function renderTemplate(template: string, msg: Record<string, unknown>): string {
  const payloadText =
    msg.payload === undefined || msg.payload === null
      ? ''
      : typeof msg.payload === 'string'
      ? msg.payload
      : JSON.stringify(msg.payload, null, 2);
  if (!template.trim()) return payloadText;
  return template
    .replace(/\{\{\s*payload\s*\}\}/g, payloadText)
    .replace(/\{\{\s*topic\s*\}\}/g, String(msg.topic ?? ''));
}

function parseOptionalJson(raw: unknown): Record<string, unknown> | undefined {
  if (!raw) return undefined;
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw as Record<string, unknown>;
  if (typeof raw === 'string') {
    const t = raw.trim();
    if (!t) return undefined;
    const parsed = JSON.parse(t);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    throw new Error('JSON Schema must be a JSON object');
  }
  return undefined;
}

function extractSources(steps: unknown[] | undefined): Array<{ url: string; title?: string }> {
  const sources: Array<{ url: string; title?: string }> = [];
  const seen = new Set<string>();
  for (const step of steps ?? []) {
    if (!step || typeof step !== 'object') continue;
    const s = step as { type?: string; content?: Array<{ type?: string; annotations?: Array<{ type?: string; url?: string; title?: string }> }> };
    if (s.type !== 'model_output') continue;
    for (const block of s.content ?? []) {
      if (block.type !== 'text') continue;
      for (const ann of block.annotations ?? []) {
        if (ann.type === 'url_citation' && ann.url && !seen.has(ann.url)) {
          seen.add(ann.url);
          sources.push({ url: ann.url, title: ann.title });
        }
      }
    }
  }
  return sources;
}

export interface AgentToolBridge {
  listTools: (serverPath: string) => Array<{
    name: string;
    description: string;
    inputSchema: Record<string, unknown>;
  }>;
  invokeTool: (
    serverPath: string,
    toolName: string,
    args: Record<string, unknown>,
    timeoutMs: number,
  ) => Promise<{ result: unknown; isError?: boolean }>;
}

export async function executeAiGenerate(
  node: FlowNode,
  msg: Record<string, unknown>,
): Promise<{ outMsg: Record<string, unknown>; statusText: string }> {
  const ai = getAiClient();
  const model = resolveModel(node, msg);
  const prompt = renderTemplate(resolveOpt(node, msg, 'prompt'), msg).trim();
  if (!prompt) throw new Error('Prompt is required (set Prompt or send text in msg.payload)');

  const systemInstruction = resolveOpt(node, msg, 'systemInstruction') || undefined;
  const thinkingLevel = resolveOpt(node, msg, 'thinkingLevel');
  const format = resolveOpt(node, msg, 'responseFormat', 'text').toLowerCase();
  const schema =
    format === 'json'
      ? parseOptionalJson(
          msg.options && typeof msg.options === 'object' && (msg.options as Record<string, unknown>).jsonSchema !== undefined
            ? (msg.options as Record<string, unknown>).jsonSchema
            : node.jsonSchema,
        )
      : undefined;

  const params: Record<string, unknown> = {
    model,
    input: prompt,
    store: false,
  };
  if (systemInstruction) params.system_instruction = systemInstruction;
  if (thinkingLevel && ['minimal', 'low', 'medium', 'high'].includes(thinkingLevel)) {
    params.generation_config = { thinking_level: thinkingLevel };
  }
  if (format === 'json') {
    params.response_format = schema
      ? { type: 'text', mime_type: 'application/json', schema }
      : { type: 'text', mime_type: 'application/json' };
  }

  const interaction = (await ai.interactions.create(
    params as Parameters<typeof ai.interactions.create>[0],
  )) as { output_text?: string };
  const text = interaction.output_text?.trim() ?? '';
  if (!text) throw new Error('Model returned empty output');

  let payload: unknown = text;
  if (format === 'json') {
    payload = JSON.parse(text);
  }

  return {
    outMsg: {
      ...msg,
      model,
      payload,
    },
    statusText: `${model} ok`,
  };
}

export async function executeAiAgent(
  node: FlowNode,
  msg: Record<string, unknown>,
  bridge: AgentToolBridge,
): Promise<{ outMsg: Record<string, unknown>; statusText: string }> {
  const ai = getAiClient();
  const model = resolveModel(node, msg);
  const prompt = renderTemplate(resolveOpt(node, msg, 'prompt'), msg).trim();
  if (!prompt) throw new Error('Agent task prompt is required (set Prompt or msg.payload)');

  const systemInstruction = resolveOpt(node, msg, 'systemInstruction') || undefined;
  const mcpServerPath = resolveOpt(node, msg, 'mcpServerPath');
  const enableSearch = resolveBool(node, msg, 'enableSearch', false);
  const enableUrlContext = resolveBool(node, msg, 'enableUrlContext', false);
  const maxSteps = Math.max(1, Math.min(10, Number(resolveOpt(node, msg, 'maxSteps', '5')) || 5));
  const timeoutMs = Math.max(1000, Math.min(60000, Number(resolveOpt(node, msg, 'timeout', '15000')) || 15000));

  const tools: Array<Record<string, unknown>> = [];
  if (enableSearch) tools.push({ type: 'google_search' });
  if (enableUrlContext) tools.push({ type: 'url_context' });

  const mcpTools = mcpServerPath ? bridge.listTools(mcpServerPath) : [];
  for (const t of mcpTools) {
    tools.push({
      type: 'function',
      name: t.name,
      description: t.description || `Flow tool: ${t.name}`,
      parameters:
        t.inputSchema && typeof t.inputSchema === 'object'
          ? t.inputSchema
          : { type: 'object', properties: {} },
    });
  }

  const toolCallsTrace: Array<{ name: string; args: unknown; result: unknown; isError?: boolean }> = [];
  const allSteps: unknown[] = [];
  const historyInput: Array<Record<string, unknown>> = [
    { type: 'user_input', content: [{ type: 'text', text: prompt }] },
  ];

  let currentInput: unknown = prompt;
  let finalText = '';

  for (let stepIdx = 0; stepIdx < maxSteps; stepIdx++) {
    const req: Record<string, unknown> = {
      model,
      input: currentInput,
      store: false,
    };
    if (systemInstruction) req.system_instruction = systemInstruction;
    if (tools.length > 0) req.tools = tools;

    const interaction = (await ai.interactions.create(
      req as Parameters<typeof ai.interactions.create>[0],
    )) as { steps?: Array<Record<string, unknown>>; output_text?: string };

    const steps = interaction.steps ?? [];
    allSteps.push(...steps);

    const functionCalls = steps.filter(
      (s): s is { type: 'function_call'; id: string; name: string; arguments?: Record<string, unknown> } =>
        s.type === 'function_call' && typeof s.name === 'string' && typeof s.id === 'string',
    );

    if (functionCalls.length === 0) {
      finalText = interaction.output_text?.trim() ?? '';
      break;
    }

    if (stepIdx === maxSteps - 1) {
      finalText = interaction.output_text?.trim() || 'Stopped after reaching max tool-call steps.';
      break;
    }

    const resultSteps: Array<Record<string, unknown>> = [];
    for (const call of functionCalls) {
      const args =
        call.arguments && typeof call.arguments === 'object' ? call.arguments : {};
      try {
        const res = await bridge.invokeTool(mcpServerPath, call.name, args, timeoutMs);
        toolCallsTrace.push({
          name: call.name,
          args,
          result: res.result,
          isError: res.isError,
        });
        resultSteps.push({
          type: 'function_result',
          call_id: call.id,
          name: call.name,
          result: JSON.stringify(res.result ?? null),
        });
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        toolCallsTrace.push({ name: call.name, args, result: { error: errMsg }, isError: true });
        resultSteps.push({
          type: 'function_result',
          call_id: call.id,
          name: call.name,
          result: JSON.stringify({ error: errMsg }),
        });
      }
    }

    historyInput.push(...steps, ...resultSteps);
    currentInput = historyInput;
  }

  const sources = extractSources(allSteps);
  return {
    outMsg: {
      ...msg,
      model,
      payload: finalText,
      toolCalls: toolCallsTrace,
      sources: sources.length > 0 ? sources : undefined,
    },
    statusText:
      toolCallsTrace.length > 0 ? `done (${toolCallsTrace.length} tools)` : 'done',
  };
}

export async function executeAiClassify(
  node: FlowNode,
  msg: Record<string, unknown>,
): Promise<{ outMsg: Record<string, unknown>; statusText: string }> {
  const ai = getAiClient();
  const model = resolveModel(node, msg);
  const rawLabels = resolveOpt(node, msg, 'labels');
  const labels = rawLabels
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (labels.length < 2) {
    throw new Error('Provide at least 2 comma-separated labels');
  }
  const input = renderTemplate(resolveOpt(node, msg, 'prompt'), msg).trim();
  if (!input) throw new Error('Input text is required (set Input Text or msg.payload)');
  const instructions = resolveOpt(node, msg, 'instructions');

  const interaction = await ai.interactions.create({
    model,
    input: `Classify the following text into exactly one of these labels: ${labels.join(', ')}.\n\nText:\n${input}`,
    system_instruction:
      instructions ||
      'You are an accurate text classifier. Pick the single best label from the allowed enum and explain briefly.',
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          label: { type: 'string', enum: labels },
          confidence: { type: 'number', description: 'Confidence from 0 to 1' },
          reason: { type: 'string', description: 'Short justification' },
        },
        required: ['label', 'confidence', 'reason'],
      },
    },
  });

  const rawText = interaction.output_text?.trim() || '{}';
  const parsed = JSON.parse(rawText) as { label?: string; confidence?: number; reason?: string };
  return {
    outMsg: {
      ...msg,
      label: parsed.label,
      payload: parsed,
    },
    statusText: parsed.label || 'classified',
  };
}

export async function executeAiExtract(
  node: FlowNode,
  msg: Record<string, unknown>,
): Promise<{ outMsg: Record<string, unknown>; statusText: string }> {
  const ai = getAiClient();
  const model = resolveModel(node, msg);
  const input = renderTemplate('', msg).trim();
  if (!input) throw new Error('Provide source text in msg.payload');

  let schema = parseOptionalJson(node.jsonSchema);
  if (!schema) {
    const fieldsRaw = resolveOpt(node, msg, 'fieldsList');
    const fields = fieldsRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (fields.length === 0) {
      throw new Error('Provide either Fields to Extract or Custom JSON Schema');
    }
    const properties: Record<string, { type: string }> = {};
    for (const f of fields) properties[f] = { type: 'string' };
    schema = {
      type: 'object',
      properties,
    };
  }

  const instructions = resolveOpt(node, msg, 'instructions');
  const interaction = await ai.interactions.create({
    model,
    input: `Extract structured data matching the schema from this content:\n\n${input}`,
    system_instruction:
      instructions ||
      'Extract exact values from the provided content. Use null or empty string if a field is absent.',
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema,
    },
  });

  const rawText = interaction.output_text?.trim() || '{}';
  const parsed = JSON.parse(rawText);
  return {
    outMsg: {
      ...msg,
      payload: parsed,
    },
    statusText: 'extracted',
  };
}

export async function executeAiSearch(
  node: FlowNode,
  msg: Record<string, unknown>,
): Promise<{ outMsg: Record<string, unknown>; statusText: string }> {
  const ai = getAiClient();
  const model = resolveModel(node, msg);
  const prompt = renderTemplate(resolveOpt(node, msg, 'prompt'), msg).trim();
  if (!prompt) throw new Error('Search query is required (set Search Query or msg.payload)');
  const systemInstruction = resolveOpt(node, msg, 'systemInstruction') || undefined;

  const interaction = await ai.interactions.create({
    model,
    input: prompt,
    ...(systemInstruction ? { system_instruction: systemInstruction } : {}),
    tools: [{ type: 'google_search' }],
    store: false,
  });

  const sources = extractSources(interaction.steps as unknown[] | undefined);
  const answer = interaction.output_text?.trim() ?? '';
  return {
    outMsg: {
      ...msg,
      payload: answer,
      sources,
    },
    statusText: sources.length > 0 ? `ok (${sources.length} sources)` : 'ok',
  };
}

export async function executeAiEmbed(
  node: FlowNode,
  msg: Record<string, unknown>,
): Promise<{ outMsg: Record<string, unknown>; statusText: string }> {
  const ai = getAiClient();
  const text = renderTemplate(resolveOpt(node, msg, 'text'), msg).trim();
  if (!text) throw new Error('Text is required (set Text or send string in msg.payload)');

  const res = await ai.models.embedContent({
    model: 'gemini-embedding-2',
    contents: text,
  });
  const vector = res.embeddings?.[0]?.values ?? [];
  if (vector.length === 0) throw new Error('No embedding vector returned');

  return {
    outMsg: {
      ...msg,
      model: 'gemini-embedding-2',
      dimensions: vector.length,
      payload: vector,
    },
    statusText: `${vector.length} dims`,
  };
}
