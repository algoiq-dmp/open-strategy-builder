import { Injectable, HttpException, Logger } from '@nestjs/common';
import OpenAI from 'openai';

export interface GatewayMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface GatewayOptions {
  messages: GatewayMessage[];
  model?: string;
  temperature?: number;
  maxTokens?: number;
  responseFormat?: 'text' | 'json_object';
  provider?: string;
  baseURL?: string;
  apiKey?: string;
}

export interface GatewayResult {
  content: string;
  model: string;
  provider: string;
  usage?: { promptTokens: number; completionTokens: number; totalTokens: number };
}

function detectProvider(baseURL?: string, explicit?: string): string {
  if (explicit) return explicit;
  if (!baseURL) return 'openai';
  const url = baseURL.toLowerCase();
  if (url.includes('anthropic')) return 'anthropic';
  if (url.includes('gemini') || url.includes('googleapis')) return 'gemini';
  if (url.includes('deepseek')) return 'deepseek';
  return 'openai';
}

@Injectable()
export class LlmGatewayService {
  private readonly logger = new Logger(LlmGatewayService.name);

  private defaultApiKey = process.env.LLM_API_KEY || '';
  private defaultBaseURL = process.env.LLM_BASE_URL || 'https://api.openai.com/v1';
  private defaultModel = process.env.LLM_MODEL || 'gpt-4o-mini';

  private async withRetry<T>(fn: () => Promise<T>, maxRetries = 3): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await fn();
      } catch (err: any) {
        lastError = err;
        const status = err?.status || err?.statusCode || 0;
        if (attempt >= maxRetries || (status !== 429 && status < 500)) {
          throw err;
        }
        const delay = Math.pow(2, attempt) * 500;
        this.logger.warn(`LLM retry ${attempt + 1}/${maxRetries} after ${delay}ms (status ${status})`);
        await new Promise((r) => setTimeout(r, delay));
      }
    }
    throw lastError;
  }

  async execute(options: GatewayOptions): Promise<GatewayResult> {
    const provider = detectProvider(options.baseURL, options.provider);
    const apiKey = options.apiKey || this.defaultApiKey;
    const baseURL = options.baseURL || this.defaultBaseURL;
    const model = options.model || this.defaultModel;

    if (!apiKey) {
      throw new HttpException('LLM_API_KEY not configured. AI features are unavailable.', 503);
    }

    return this.withRetry(() => {
      switch (provider) {
        case 'anthropic':
          return this.executeAnthropic(options, apiKey, baseURL, model);
        case 'gemini':
          return this.executeGemini(options, apiKey, baseURL, model);
        default:
          return this.executeOpenAI(options, apiKey, baseURL, model, provider);
      }
    });
  }

  async executeStream(
    options: GatewayOptions,
    onChunk: (chunk: string) => void,
    onDone: () => void,
  ): Promise<void> {
    const provider = detectProvider(options.baseURL, options.provider);
    const apiKey = options.apiKey || this.defaultApiKey;
    const baseURL = options.baseURL || this.defaultBaseURL;
    const model = options.model || this.defaultModel;

    if (!apiKey) {
      throw new HttpException('LLM_API_KEY not configured. AI features are unavailable.', 503);
    }

    // Retry only before any chunk has been emitted: once streaming started, a
    // retry would duplicate content on the same SSE response.
    let emitted = false;
    const trackedChunk = (chunk: string) => {
      emitted = true;
      onChunk(chunk);
    };
    const maxRetries = 3;
    let lastError: unknown;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        switch (provider) {
          case 'anthropic':
            return await this.streamAnthropic(options, apiKey, baseURL, model, trackedChunk, onDone);
          case 'gemini':
            return await this.streamGemini(options, apiKey, baseURL, model, trackedChunk, onDone);
          default:
            return await this.streamOpenAI(
              options,
              apiKey,
              baseURL,
              model,
              provider,
              trackedChunk,
              onDone,
            );
        }
      } catch (err: any) {
        lastError = err;
        const status = err?.status || err?.statusCode || 0;
        if (emitted || attempt >= maxRetries || (status !== 429 && status < 500)) {
          throw err;
        }
        const delay = Math.pow(2, attempt) * 500;
        this.logger.warn(
          `LLM stream retry ${attempt + 1}/${maxRetries} after ${delay}ms (status ${status})`,
        );
        await new Promise((r) => setTimeout(r, delay));
      }
    }
    throw lastError;
  }

  private async executeOpenAI(
    options: GatewayOptions,
    apiKey: string,
    baseURL: string,
    model: string,
    _provider: string,
  ): Promise<GatewayResult> {
    const client = new OpenAI({ apiKey, baseURL });
    const startTime = Date.now();
    const response = await client.chat.completions.create({
      model,
      messages: options.messages as any,
      temperature: options.temperature ?? 0.7,
      max_tokens: options.maxTokens ?? 2048,
      response_format: options.responseFormat === 'json_object' ? { type: 'json_object' } : undefined,
    });
    const latency = Date.now() - startTime;
    return {
      content: response.choices[0]?.message?.content || '',
      model: response.model || model,
      provider: _provider,
      usage: response.usage ? {
        promptTokens: response.usage.prompt_tokens,
        completionTokens: response.usage.completion_tokens,
        totalTokens: response.usage.total_tokens,
      } : undefined,
    };
  }

  private async streamOpenAI(
    options: GatewayOptions,
    apiKey: string,
    baseURL: string,
    model: string,
    _provider: string,
    onChunk: (chunk: string) => void,
    onDone: () => void,
  ): Promise<void> {
    const client = new OpenAI({ apiKey, baseURL });
    const stream = await client.chat.completions.create({
      model,
      messages: options.messages as any,
      temperature: options.temperature ?? 0.7,
      max_tokens: options.maxTokens ?? 2048,
      stream: true,
    });
    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content || '';
      if (content) onChunk(content);
    }
    onDone();
  }

  private async executeAnthropic(
    options: GatewayOptions,
    apiKey: string,
    baseURL: string,
    model: string,
  ): Promise<GatewayResult> {
    const url = `${baseURL.replace(/\/$/, '')}/v1/messages`;
    const systemMessages = options.messages.filter(m => m.role === 'system');
    const otherMessages = options.messages.filter(m => m.role !== 'system');
    const system = systemMessages.map(m => m.content).join('\n');

    const body: Record<string, any> = {
      model: model || 'claude-sonnet-4-20250514',
      max_tokens: options.maxTokens ?? 2048,
      messages: otherMessages.map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user' as const, content: m.content })),
    };
    if (system) body.system = system;
    if (options.temperature !== undefined) body.temperature = options.temperature;

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const err = await res.text();
      throw new HttpException(`Anthropic API error (${res.status}): ${err}`, res.status);
    }

    const data = await res.json();
    const content = data.content?.map((c: any) => c.text).join('') || '';
    return {
      content,
      model: data.model || model,
      provider: 'anthropic',
      usage: data.usage ? {
        promptTokens: data.usage.input_tokens || 0,
        completionTokens: data.usage.output_tokens || 0,
        totalTokens: (data.usage.input_tokens || 0) + (data.usage.output_tokens || 0),
      } : undefined,
    };
  }

  private async streamAnthropic(
    options: GatewayOptions,
    apiKey: string,
    baseURL: string,
    model: string,
    onChunk: (chunk: string) => void,
    onDone: () => void,
  ): Promise<void> {
    const url = `${baseURL.replace(/\/$/, '')}/v1/messages`;
    const systemMessages = options.messages.filter(m => m.role === 'system');
    const otherMessages = options.messages.filter(m => m.role !== 'system');
    const system = systemMessages.map(m => m.content).join('\n');

    const body: Record<string, any> = {
      model: model || 'claude-sonnet-4-20250514',
      max_tokens: options.maxTokens ?? 2048,
      stream: true,
      messages: otherMessages.map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user' as const, content: m.content })),
    };
    if (system) body.system = system;
    if (options.temperature !== undefined) body.temperature = options.temperature;

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const err = await res.text();
      throw new HttpException(`Anthropic stream error (${res.status}): ${err}`, res.status);
    }

    const reader = res.body?.getReader();
    if (!reader) throw new HttpException('No response body from Anthropic', 502);

    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data: ')) continue;
        const jsonStr = trimmed.slice(6).trim();
        if (jsonStr === '[DONE]') continue;
        try {
          const json = JSON.parse(jsonStr);
          if (json.type === 'content_block_delta' && json.delta?.text) {
            onChunk(json.delta.text);
          }
        } catch (err: any) {
          this.logger.warn(`Anthropic stream chunk parse error: ${err?.message || String(err)}`);
        }
      }
    }
    onDone();
  }

  private async executeGemini(
    options: GatewayOptions,
    apiKey: string,
    _baseURL: string,
    model: string,
  ): Promise<GatewayResult> {
    const baseURL = _baseURL || 'https://generativelanguage.googleapis.com';
    const url = `${baseURL.replace(/\/$/, '')}/v1beta/models/${model || 'gemini-2.0-flash'}:generateContent?key=${apiKey}`;

    const systemMessages = options.messages.filter(m => m.role === 'system');
    const otherMessages = options.messages.filter(m => m.role !== 'system');
    const system = systemMessages.map(m => m.content).join('\n');

    const contents = otherMessages.map(m => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

    const body: Record<string, any> = {
      contents,
      generationConfig: {
        maxOutputTokens: options.maxTokens ?? 2048,
        temperature: options.temperature ?? 0.7,
      },
    };
    if (system) body.systemInstruction = { parts: [{ text: system }] };

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const err = await res.text();
      throw new HttpException(`Gemini API error (${res.status}): ${err}`, res.status);
    }

    const data = await res.json();
    const content = data.candidates?.[0]?.content?.parts?.map((p: any) => p.text).join('') || '';
    return {
      content,
      model: model || 'gemini-2.0-flash',
      provider: 'gemini',
      usage: data.usageMetadata ? {
        promptTokens: data.usageMetadata.promptTokenCount || 0,
        completionTokens: data.usageMetadata.candidatesTokenCount || 0,
        totalTokens: data.usageMetadata.totalTokenCount || 0,
      } : undefined,
    };
  }

  private async streamGemini(
    options: GatewayOptions,
    apiKey: string,
    _baseURL: string,
    model: string,
    onChunk: (chunk: string) => void,
    onDone: () => void,
  ): Promise<void> {
    const baseURL = _baseURL || 'https://generativelanguage.googleapis.com';
    const url = `${baseURL.replace(/\/$/, '')}/v1beta/models/${model || 'gemini-2.0-flash'}:streamGenerateContent?alt=sse&key=${apiKey}`;

    const systemMessages = options.messages.filter(m => m.role === 'system');
    const otherMessages = options.messages.filter(m => m.role !== 'system');
    const system = systemMessages.map(m => m.content).join('\n');

    const contents = otherMessages.map(m => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

    const body: Record<string, any> = {
      contents,
      generationConfig: {
        maxOutputTokens: options.maxTokens ?? 2048,
        temperature: options.temperature ?? 0.7,
      },
    };
    if (system) body.systemInstruction = { parts: [{ text: system }] };

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const err = await res.text();
      throw new HttpException(`Gemini stream error (${res.status}): ${err}`, res.status);
    }

    const reader = res.body?.getReader();
    if (!reader) throw new HttpException('No response body from Gemini', 502);

    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data: ')) continue;
        const jsonStr = trimmed.slice(6).trim();
        if (jsonStr === '[DONE]') continue;
        try {
          const json = JSON.parse(jsonStr);
          const text = json.candidates?.[0]?.content?.parts?.[0]?.text || '';
          if (text) onChunk(text);
        } catch (err: any) {
          this.logger.warn(`Gemini stream chunk parse error: ${err?.message || String(err)}`);
        }
      }
    }
    onDone();
  }
}
