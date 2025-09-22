import { env } from '../config/env';

export class AIServiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AIServiceError';
  }
}

interface RequestOptions {
  method: string;
  path: string;
  payload: Record<string, unknown>;
}

export interface GeneratePromptIdeasPayload {
  language: string;
  genre: string;
  setting_hint?: string | null;
  user_profile: Record<string, unknown>;
  peer_themes: string[];
  keyword_pool: string[];
  central_plot_hint?: string | null;
}

export class AIServiceClient {
  private readonly baseUrl: string | undefined;
  private readonly apiKey: string | undefined;
  private readonly timeoutMs: number;

  constructor(options: { baseUrl?: string; apiKey?: string; timeoutMs?: number } = {}) {
    this.baseUrl = (options.baseUrl ?? env.AI_SERVICE_URL)?.replace(/\/$/, '');
    this.apiKey = options.apiKey ?? env.AI_SERVICE_API_KEY;
    this.timeoutMs = options.timeoutMs ?? env.AI_SERVICE_TIMEOUT_MS;
  }

  private async request<T>({ method, path, payload }: RequestOptions): Promise<T> {
    if (!this.baseUrl) {
      throw new AIServiceError('AI service URL is not configured');
    }

    const url = `${this.baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(this.apiKey ? { Authorization: `Bearer ${this.apiKey}` } : {})
        },
        body: JSON.stringify(payload),
        signal: controller.signal
      });

      if (!response.ok) {
        const text = await response.text();
        throw new AIServiceError(`AI service returned status ${response.status}: ${text}`);
      }

      const contentType = response.headers.get('content-type');
      if (!contentType || !contentType.includes('application/json')) {
        throw new AIServiceError('AI service response could not be decoded as JSON');
      }

      const data = (await response.json()) as unknown;
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        throw new AIServiceError('AI service returned unexpected payload');
      }

      return data as T;
    } catch (error) {
      if (error instanceof AIServiceError) {
        throw error;
      }

      if ((error as Error).name === 'AbortError') {
        throw new AIServiceError('AI service request timed out');
      }

      throw new AIServiceError(`Failed to reach AI service: ${(error as Error).message}`);
    } finally {
      clearTimeout(timeout);
    }
  }

  async generatePromptIdeas(payload: GeneratePromptIdeasPayload): Promise<Record<string, unknown>> {
    return this.request<Record<string, unknown>>({
      method: 'POST',
      path: '/prompt-ideas',
      payload
    });
  }
}
