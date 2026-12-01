import { GoogleGenAI } from '@google/genai';
import { aiV2Repository, ConversationRow, TurnRow } from './aiV2Repository';

export class AiV2Error extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = 'AiV2Error';
    this.statusCode = statusCode;
    this.code = code;
    Object.setPrototypeOf(this, AiV2Error.prototype);
  }
}

const DEFAULT_MODEL = process.env.AI_MODEL || 'gemini-3.8-flash';

export const aiV2Service = {
  async listConversations(): Promise<ConversationRow[]> {
    return aiV2Repository.findAllConversations();
  },

  async createConversation(title: string): Promise<ConversationRow> {
    return aiV2Repository.createConversation(title);
  },

  async getConversationTurns(
    conversationId: number
  ): Promise<{ conversation: ConversationRow; turns: TurnRow[] }> {
    const conversation = await aiV2Repository.findConversationById(conversationId);
    if (!conversation) {
      throw new AiV2Error(
        404,
        'CONVERSATION_NOT_FOUND',
        '指定された会話が見つかりません。'
      );
    }
    const turns = await aiV2Repository.findRecentTurnsForDisplay(conversationId, 20);
    return { conversation, turns };
  },

  async askInConversation(conversationId: number, trimmedQuestion: string): Promise<TurnRow> {
    // Step 1: 会話の存在確認
    const conversation = await aiV2Repository.findConversationById(conversationId);
    if (!conversation) {
      throw new AiV2Error(
        404,
        'CONVERSATION_NOT_FOUND',
        '指定された会話が見つかりません。'
      );
    }

    // Step 2: 同じ会話の履歴取得（最新5往復・古い順）
    const pastTurns = await aiV2Repository.findRecentTurnsForContext(conversationId, 5);

    // Step 3: 過去の質問を user、過去の回答を model、今回の質問を最後の user として組み立て
    const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
    for (const turn of pastTurns) {
      contents.push({ role: 'user', parts: [{ text: turn.question }] });
      contents.push({ role: 'model', parts: [{ text: turn.answer }] });
    }
    contents.push({ role: 'user', parts: [{ text: trimmedQuestion }] });

    // Step 4: Gemini API 呼び出し
    const apiKey = process.env.AI_API_KEY || process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey.trim() === '') {
      console.error('[aiV2Service] AI_API_KEY is not configured.');
      throw new AiV2Error(500, 'AI_CONFIG_ERROR', 'AIサービスの認証設定に問題があります。');
    }

    const ai = new GoogleGenAI({ apiKey });
    let answer = '';

    try {
      const response = await ai.models.generateContent({
        model: DEFAULT_MODEL,
        contents,
      });
      answer = response.text?.trim() || '';
    } catch (err: unknown) {
      console.error('[aiV2Service] Gemini API request failed:', err);
      const status = (err as { status?: number })?.status;
      const name = (err as { name?: string })?.name;

      if (name === 'AbortError') {
        throw new AiV2Error(
          504,
          'AI_TIMEOUT',
          'AIからの応答がタイムアウトしました。時間をおいて再度お試しください。'
        );
      }
      if (status === 429) {
        throw new AiV2Error(
          429,
          'AI_RATE_LIMIT',
          '現在AIサービスへのアクセスが集中しています。しばらく待ってから再度お試しください。'
        );
      }
      if (status === 401 || status === 403) {
        throw new AiV2Error(500, 'AI_CONFIG_ERROR', 'AIサービスの認証設定に問題があります。');
      }
      throw new AiV2Error(
        502,
        'AI_SERVICE_ERROR',
        'AIサービスとの通信中にエラーが発生しました。時間をおいて再度お試しください。'
      );
    }

    if (!answer) {
      throw new AiV2Error(
        502,
        'AI_SERVICE_ERROR',
        'AIから有効な回答を取得できませんでした。時間をおいて再度お試しください。'
      );
    }

    // Step 5: 1往復の保存（DBトランザクション）
    try {
      const savedTurn = await aiV2Repository.saveTurnWithTransaction({
        conversationId,
        question: trimmedQuestion,
        answer,
        model: DEFAULT_MODEL,
      });
      return savedTurn;
    } catch (dbErr) {
      console.error('[aiV2Service] Failed to save turn to DB:', dbErr);
      throw new AiV2Error(
        500,
        'DB_SAVE_ERROR',
        '回答の保存に失敗しました。時間をおいて再度お試しください。'
      );
    }
  },
};
