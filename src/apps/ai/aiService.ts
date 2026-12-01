import { GoogleGenAI } from '@google/genai';

export interface AiAnswerResult {
  answer: string;
  model: string;
}

export class AiServiceError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = 'AiServiceError';
    this.statusCode = statusCode;
    this.code = code;
    Object.setPrototypeOf(this, AiServiceError.prototype);
  }
}

const DEFAULT_MODEL = process.env.AI_MODEL || 'gemini-3.8-flash';

export const aiService = {
  async generateAnswer(question: string): Promise<AiAnswerResult> {
    const apiKey = process.env.AI_API_KEY || process.env.GEMINI_API_KEY;

    if (!apiKey || apiKey.trim() === '') {
      console.error('[aiService] AI_API_KEY is not configured in environment variables.');
      throw new AiServiceError(
        500,
        'AI_CONFIG_ERROR',
        'AIサービスの認証設定に問題があります。'
      );
    }

    const ai = new GoogleGenAI({ apiKey });

    try {
      console.log(`[aiService] Sending request to ${DEFAULT_MODEL}...`);
      const response = await ai.models.generateContent({
        model: DEFAULT_MODEL,
        contents: question,
      });

      const answer = response.text?.trim();
      if (!answer) {
        throw new AiServiceError(
          502,
          'AI_SERVICE_ERROR',
          'AIから有効な回答を取得できませんでした。時間をおいて再度お試しください。'
        );
      }

      console.log('[aiService] Response received successfully.');
      return {
        answer,
        model: DEFAULT_MODEL,
      };
    } catch (err: unknown) {
      if (err instanceof AiServiceError) {
        throw err;
      }

      console.error('[aiService] Gemini API request failed:', err);

      const status = (err as { status?: number })?.status;

      if (status === 429) {
        throw new AiServiceError(
          429,
          'AI_RATE_LIMIT',
          '現在AIサービスへのアクセスが集中しています。しばらく待ってから再度お試しください。'
        );
      }

      if (status === 401 || status === 403) {
        throw new AiServiceError(
          500,
          'AI_CONFIG_ERROR',
          'AIサービスの認証設定に問題があります。'
        );
      }

      throw new AiServiceError(
        502,
        'AI_SERVICE_ERROR',
        'AIサービスとの通信中にエラーが発生しました。時間をおいて再度お試しください。'
      );
    }
  },
};