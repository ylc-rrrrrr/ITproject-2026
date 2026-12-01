import { Request, Response, NextFunction } from 'express';
import { aiV2Service, AiV2Error } from './aiV2Service';
import { isV2Disabled } from './aiV2Guard';

const MAX_TITLE_CODEPOINTS = 50;
const MAX_QUESTION_CODEPOINTS = 2000;

function countCodePoints(text: string): number {
  return Array.from(text).length;
}

function parsePositiveIntId(rawId: string | string[] | undefined): number | null {
  if (typeof rawId !== 'string' || !/^[1-9]\d*$/.test(rawId)) {
    return null;
  }
  const num = Number(rawId);
  return Number.isSafeInteger(num) ? num : null;
}

export const aiV2Controller = {
  renderV2Page(_req: Request, res: Response, next: NextFunction): void {
    try {
      res.render('ai/v2', {
        title: 'AI質問アシスタント V2（会話スレッド版）',
        maxTitleLength: MAX_TITLE_CODEPOINTS,
        maxQuestionLength: MAX_QUESTION_CODEPOINTS,
        isV2Disabled: isV2Disabled(),
      });
    } catch (err) {
      next(err);
    }
  },

  async getConversations(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const conversations = await aiV2Service.listConversations();
      res.status(200).json({
        success: true,
        data: { conversations },
      });
    } catch (err) {
      if (err instanceof AiV2Error) {
        res.status(err.statusCode).json({
          success: false,
          error: { code: err.code, message: err.message },
        });
        return;
      }
      next(err);
    }
  },

  async createConversation(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const rawTitle = req.body?.title;
      if (typeof rawTitle !== 'string') {
        res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_TITLE',
            message: '会話名は1〜50文字で入力してください。',
          },
        });
        return;
      }

      const trimmedTitle = rawTitle.trim();
      const length = countCodePoints(trimmedTitle);
      if (length < 1 || length > MAX_TITLE_CODEPOINTS) {
        res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_TITLE',
            message: '会話名は1〜50文字で入力してください。',
          },
        });
        return;
      }

      const conversation = await aiV2Service.createConversation(trimmedTitle);
      res.status(201).json({
        success: true,
        data: { conversation },
      });
    } catch (err) {
      if (err instanceof AiV2Error) {
        res.status(err.statusCode).json({
          success: false,
          error: { code: err.code, message: err.message },
        });
        return;
      }
      next(err);
    }
  },

  async getConversationTurns(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const conversationId = parsePositiveIntId(req.params.id);
      if (conversationId === null) {
        res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_CONVERSATION_ID',
            message: '会話IDの形式が不正です。',
          },
        });
        return;
      }

      const result = await aiV2Service.getConversationTurns(conversationId);
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      if (err instanceof AiV2Error) {
        res.status(err.statusCode).json({
          success: false,
          error: { code: err.code, message: err.message },
        });
        return;
      }
      next(err);
    }
  },

  async postConversationTurn(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const conversationId = parsePositiveIntId(req.params.id);
      if (conversationId === null) {
        res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_CONVERSATION_ID',
            message: '会話IDの形式が不正です。',
          },
        });
        return;
      }

      const rawQuestion = req.body?.question;
      if (typeof rawQuestion !== 'string') {
        res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_QUESTION',
            message: '質問は1〜2,000文字で入力してください。',
          },
        });
        return;
      }

      const trimmedQuestion = rawQuestion.trim();
      const length = countCodePoints(trimmedQuestion);
      if (length < 1 || length > MAX_QUESTION_CODEPOINTS) {
        res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_QUESTION',
            message: '質問は1〜2,000文字で入力してください。',
          },
        });
        return;
      }

      const turn = await aiV2Service.askInConversation(conversationId, trimmedQuestion);
      res.status(201).json({
        success: true,
        data: { turn },
      });
    } catch (err) {
      if (err instanceof AiV2Error) {
        res.status(err.statusCode).json({
          success: false,
          error: { code: err.code, message: err.message },
        });
        return;
      }
      next(err);
    }
  },
};
