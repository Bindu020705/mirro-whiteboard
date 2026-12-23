import { config } from './config.js';

export interface LLMJsonRequest {
  systemPrompt: string;
  userPrompt: string;
}

/**
 * Calls the configured LLM provider (OpenAI, Gemini, or Anthropic) and returns parsed JSON.
 * Throws a clear error if AI_API_KEY is missing — never returns fake/mock AI responses.
 */
export async function callLLMForJSON(req: LLMJsonRequest): Promise<unknown> {
  if (!config.aiApiKey) {
    throw new Error(
      'AI_API_KEY is not configured. Please set AI_PROVIDER and AI_API_KEY in the server environment.'
    );
  }

  let rawText = '';

  if (config.aiProvider === 'gemini') {
    const model = config.aiModel || 'gemini-2.0-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(config.aiApiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(45_000),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: req.systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: req.userPrompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
      }),
    });
    if (!res.ok) {
      throw new Error(`Gemini API error (${res.status}): ${await res.text()}`);
    }
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    rawText = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  } else if (config.aiProvider === 'anthropic') {
    const model = config.aiModel || 'claude-3-5-sonnet-20241022';
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': config.aiApiKey,
        'anthropic-version': '2023-06-01',
      },
      signal: AbortSignal.timeout(45_000),
      body: JSON.stringify({
        model,
        max_tokens: 4096,
        temperature: 0.2,
        system: req.systemPrompt,
        messages: [{ role: 'user', content: req.userPrompt }],
      }),
    });
    if (!res.ok) {
      throw new Error(`Anthropic API error (${res.status}): ${await res.text()}`);
    }
    const data = (await res.json()) as { content?: Array<{ text?: string }> };
    rawText = data.content?.[0]?.text ?? '';
  } else {
    // Default: OpenAI-compatible Chat Completions API
    const model = config.aiModel || 'gpt-4o-mini';
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.aiApiKey}`,
      },
      signal: AbortSignal.timeout(45_000),
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: req.systemPrompt },
          { role: 'user', content: req.userPrompt },
        ],
      }),
    });
    if (!res.ok) {
      throw new Error(`OpenAI API error (${res.status}): ${await res.text()}`);
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    rawText = data.choices?.[0]?.message?.content ?? '';
  }

  // Strip optional markdown code fences if a provider wrapped JSON
  const cleaned = rawText.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  if (!cleaned) {
    throw new Error('LLM returned an empty response');
  }
  return JSON.parse(cleaned);
}
