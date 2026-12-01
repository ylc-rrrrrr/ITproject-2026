import express, { Request, Response, NextFunction } from 'express';

// export function isV2Disabled(): boolean {
//   return (
//     process.env.NODE_ENV === 'production' ||
//     process.env.VERCEL === '1' ||
//     process.env.VERCEL_ENV === 'production' ||
//     process.env.DISABLE_AI_V2 === 'true'
//   );
// }

export function isV2Disabled(): boolean {
  return process.env.DISABLE_AI_V2 === 'true';
}

export function blockV2InPublicEnv(_req: Request, res: Response, next: NextFunction): void {
  if (isV2Disabled()) {
    res.status(503).json({
      success: false,
      error: {
        code: 'V2_API_DISABLED',
        message: '現在、公開環境ではAI質問機能V2のAPIは停止しています。',
      },
    });
    return;
  }
  next();
}

export const v2JsonParser = express.json({ limit: '16kb' });

export function handleV2PayloadError(
  err: unknown,
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  const e = err as { type?: string; status?: number };
  if (e?.type === 'entity.too.large' || e?.status === 413) {
    res.status(413).json({
      success: false,
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'リクエストデータサイズが上限（16 KiB）を超えています。',
      },
    });
    return;
  }
  if (e?.type === 'entity.parse.failed') {
    res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_JSON',
        message: 'JSONの形式が不正です。',
      },
    });
    return;
  }
  next(err);
}
