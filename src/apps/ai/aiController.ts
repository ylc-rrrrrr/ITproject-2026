import { Request, Response, NextFunction } from 'express';
import { aiService, AiServiceError } from './aiService';

const MAX_QUESTION_LENGTH = 1000;

export const aiController = {
  renderIndex(_req: Request, res: Response, next: NextFunction): void {
    try {
      res.render('ai/index', {
        title: 'AI質問アシスタント',
        maxLength: MAX_QUESTION_LENGTH,
      });
    } catch (err) {
      next(err);
    }
  },

  async askQuestion(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const rawQuestion = req.body?.question;

      if (typeof rawQuestion !== 'string') {
        res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_REQUEST_FORMAT',
            message: '不正なリクエスト形式です。',
          },
        });
        return;
      }

      const trimmedQuestion = rawQuestion.trim();

      if (trimmedQuestion.length === 0) {
        res.status(400).json({
          success: false,
          error: {
            code: 'EMPTY_QUESTION',
            message: '質問内容を入力してください。',
          },
        });
        return;
      }

      if (trimmedQuestion.length > MAX_QUESTION_LENGTH) {
        res.status(400).json({
          success: false,
          error: {
            code: 'QUESTION_TOO_LONG',
            message: `質問は${MAX_QUESTION_LENGTH.toLocaleString()}文字以内で入力してください。`,
          },
        });
        return;
      }

      const result = await aiService.generateAnswer(trimmedQuestion);

      res.status(200).json({
        success: true,
        data: {
          answer: result.answer,
          model: result.model,
        },
      });
    } catch (err) {
      if (err instanceof AiServiceError) {
        res.status(err.statusCode).json({
          success: false,
          error: {
            code: err.code,
            message: err.message,
          },
        });
        return;
      }

      next(err);
    }
  },
};
