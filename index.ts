import 'dotenv/config'; // .envファイルから環境変数（AI_API_KEY等）を読み込む
import express, { Request, Response, NextFunction } from 'express';
import path from 'path';
import { pool } from './db';
import aiRouter from './src/apps/ai/aiRouter';
import aiV2PageRouter from './src/apps/ai/v2/aiV2PageRouter';
import aiV2ApiRouter from './src/apps/ai/v2/aiV2ApiRouter';

const app = express(); // Expressアプリケーションを作成
const port: number = 3000; // ローカルで使用するポート番号


// ------------------------------
// Expressの基本設定
// ------------------------------
app.use(express.json()); // JSON形式のリクエストボディを受け取れるようにする
app.use(express.urlencoded({ extended: true })); // フォームから送信されたデータを受け取れるようにする
app.use(express.static(path.join(process.cwd(), 'public'))); // CSSやJSなどの静的ファイルを公開する
app.set('view engine', 'ejs'); // テンプレートエンジンにEJSを設定
app.set('views', path.join(process.cwd(), 'views')); // EJSファイルを保存するフォルダーを指定


// ------------------------------
// ルーティング
// ------------------------------


// 「/」にアクセスされたときの処理
app.get('/', (req: Request, res: Response): void => {
  res.send('Hello World! yuka あいうえお');
});


app.get('/api/db-check', async (_req, res) => {
  try {
    const result = await pool.query('SELECT 1 AS connection_test');
    res.json({
      status: 'ok',
      database: result.rows[0].connection_test === 1 ? 'connected' : 'error',
    });
  } catch (error) {
    console.error('DB接続確認に失敗しました', error);
    res.status(503).json({ status: 'error', database: 'unavailable' });
  }
});

// AI質問機能 V1 ルーティング（GET /ai, POST /ai/ask）
app.use('/ai', aiRouter);

// AI質問機能 V2 ルーティング（画面: GET /ai/v2, API: /api/ai/v2/...）
app.use('/ai/v2', aiV2PageRouter);
app.use('/api/ai/v2', aiV2ApiRouter);


// ------------------------------
// エラーハンドリング
// ------------------------------
app.use((err: Error, _req: Request, res: Response, _next: NextFunction): void => {
  console.error('サーバー内部エラー:', err);
  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'サーバー内部で予期せぬエラーが発生しました。',
    },
  });
});


// ------------------------------
// サーバー起動
// ------------------------------
app.listen(port, (): void => {
  console.log(`Server started: http://localhost:${port}`);
});