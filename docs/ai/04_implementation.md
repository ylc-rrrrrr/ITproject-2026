設計書（`03_design.md`）に基づき、実装手順書（`docs/ai/04_implementation.md`）および各実装ファイルのソースコードを作成します。

---

## 1. 実装手順書 (`docs/ai/04_implementation.md`)

```markdown
# AI質問機能 実装手順書 (`04_implementation.md`)

## 1. 事前準備（パッケージインストール・環境変数設定）

### 1.1. Google Gen AI SDK のインストール
プロジェクトルートで以下のコマンドを実行し、公式 SDK（`@google/genai`）をインストールします。

```bash
npm install @google/genai

```

*(※ `dotenv` および `@types/express` 等の基本型定義は既存プロジェクトに導入済みの前提です)*

### 1.2. 環境変数の設定（`.env`）

プロジェクトルートの `.env` ファイルに以下を追記します（`.env.example` がある場合はキー名のみ追記してください）。

```env
AI_API_KEY=your_gemini_api_key_here
AI_MODEL=gemini-2.5-flash

```

---

## 2. ファイル配置と実装一覧

以下の順にディレクトリおよびファイルを作成・編集します。

1. `src/apps/ai/aiService.ts`（新規作成）: Gemini API 通信・タイムアウト・エラー変換
2. `src/apps/ai/aiController.ts`（新規作成）: バリデーション・HTTPレスポンス制御
3. `src/apps/ai/aiRouter.ts`（新規作成）: `/ai` 配下のルーティング定義
4. `views/ai/index.ejs`（新規作成）: AI質問画面テンプレート
5. `public/ai/ai.js`（新規作成）: 非同期通信および画面状態管理スクリプト
6. `index.ts`（既存編集）: `app.use('/ai', aiRouter)` のマウント

---

## 3. サーバー統合手順 (`index.ts`)

既存の `index.ts` を確認し、以下の2点が満たされている状態でルーターを登録します。

1. `app.use(express.json())` が有効になっていること（JSONボディ解析のため必須）。
2. `app.use('/ai', aiRouter)` を **既存のルーティング（`/todo` 等）と同列の位置** に配置し、末尾の **404ハンドラー・グローバルエラーハンドラーより前** に記述すること。

```typescript
// index.ts 追記例
import aiRouter from './src/apps/ai/aiRouter';

// ... 既存の app.use(express.json()) や静的ファイル設定 ...

// ルーティングマウント（404 / エラーハンドラーより前に配置）
app.use('/ai', aiRouter);

// ... 既存の 404 ハンドラー・エラーハンドラー ...

```

---

## 4. 動作確認チェック（開発環境）

1. `npm run dev`（または `npx ts-node index.ts` / ビルド後起動）でサーバーがエラーなく起動すること。
2. ブラウザで `http://localhost:<PORT>/ai` にアクセスし、質問フォームが表示されること。
3. 既存の TODO 画面（`/todo` 等）や存在しない URL（404応答）が従来通り動作すること。

```

---

## 2. 各実装ファイルコード

### 2.1. `src/apps/ai/aiService.ts`

```typescript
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

const DEFAULT_MODEL = process.env.AI_MODEL || 'gemini-2.5-flash';
const TIMEOUT_MS = 30_000;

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
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);

    try {
      const response = await ai.models.generateContent({
        model: DEFAULT_MODEL,
        contents: question,
        config: {
          abortSignal: controller.signal,
        },
      });

      const answer = response.text?.trim();
      if (!answer) {
        throw new AiServiceError(
          502,
          'AI_SERVICE_ERROR',
          'AIから有効な回答を取得できませんでした。時間をおいて再度お試しください。'
        );
      }

      return {
        answer,
        model: DEFAULT_MODEL,
      };
    } catch (err: unknown) {
      if (err instanceof AiServiceError) {
        throw err;
      }

      console.error('[aiService] Gemini API request failed:', err);

      if (err instanceof Error && err.name === 'AbortError') {
        throw new AiServiceError(
          504,
          'AI_TIMEOUT',
          'AIからの応答がタイムアウトしました。質問を短くするか、時間をおいて再度お試しください。'
        );
      }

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
    } finally {
      clearTimeout(timeoutId);
    }
  },
};

```

---

### 2.2. `src/apps/ai/aiController.ts`

```typescript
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

```

---

### 2.3. `src/apps/ai/aiRouter.ts`

```typescript
import { Router } from 'express';
import { aiController } from './aiController';

const aiRouter = Router();

aiRouter.get('/', aiController.renderIndex);
aiRouter.post('/ask', aiController.askQuestion);

export default aiRouter;

```

---

### 2.4. `views/ai/index.ejs`

```html
<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title><%= title %></title>
  <style>
    :root {
      --bg-color: #f8fafc;
      --card-bg: #ffffff;
      --text-main: #1e293b;
      --text-muted: #64748b;
      --border-color: #cbd5e1;
      --primary-color: #2563eb;
      --primary-hover: #1d4ed8;
      --danger-bg: #fef2f2;
      --danger-border: #fecaca;
      --danger-text: #b91c1c;
    }

    * {
      box-sizing: border-box;
    }

    body {
      margin: 0;
      padding: 24px 16px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      background-color: var(--bg-color);
      color: var(--text-main);
      line-height: 1.6;
    }

    .container {
      max-width: 760px;
      margin: 0 auto;
    }

    .header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 20px;
    }

    .header h1 {
      margin: 0;
      font-size: 1.5rem;
    }

    .nav-link {
      color: var(--primary-color);
      text-decoration: none;
      font-size: 0.9rem;
    }

    .nav-link:hover {
      text-decoration: underline;
    }

    .card {
      background: var(--card-bg);
      border: 1px solid var(--border-color);
      border-radius: 8px;
      padding: 20px;
      margin-bottom: 20px;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
    }

    .form-label {
      display: block;
      font-weight: 600;
      margin-bottom: 8px;
    }

    .question-textarea {
      width: 100%;
      min-height: 120px;
      padding: 12px;
      font-size: 1rem;
      font-family: inherit;
      border: 1px solid var(--border-color);
      border-radius: 6px;
      resize: vertical;
    }

    .question-textarea:focus {
      outline: none;
      border-color: var(--primary-color);
      box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.15);
    }

    .question-textarea:disabled {
      background-color: #f1f5f9;
      cursor: not-allowed;
    }

    .form-footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-top: 12px;
      gap: 12px;
    }

    .char-count {
      font-size: 0.875rem;
      color: var(--text-muted);
    }

    .char-count.is-over {
      color: var(--danger-text);
      font-weight: 600;
    }

    .button-group {
      display: flex;
      gap: 8px;
    }

    .btn {
      padding: 10px 18px;
      font-size: 0.95rem;
      font-weight: 600;
      border-radius: 6px;
      border: 1px solid transparent;
      cursor: pointer;
      transition: background-color 0.15s ease;
    }

    .btn-primary {
      background-color: var(--primary-color);
      color: #ffffff;
    }

    .btn-primary:hover:not(:disabled) {
      background-color: var(--primary-hover);
    }

    .btn-primary:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }

    .btn-secondary {
      background-color: #ffffff;
      color: var(--text-main);
      border-color: var(--border-color);
    }

    .btn-secondary:hover:not(:disabled) {
      background-color: #f1f5f9;
    }

    .loading-box {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 14px 16px;
      background-color: #eff6ff;
      border: 1px solid #bfdbfe;
      border-radius: 6px;
      color: #1e40af;
      margin-bottom: 20px;
    }

    .spinner {
      width: 18px;
      height: 18px;
      border: 2.5px solid #93c5fd;
      border-top-color: #1d4ed8;
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
    }

    @keyframes spin {
      to { transform: rotate(360deg); }
    }

    .error-box {
      padding: 14px 16px;
      background-color: var(--danger-bg);
      border: 1px solid var(--danger-border);
      border-radius: 6px;
      color: var(--danger-text);
      margin-bottom: 20px;
      font-size: 0.95rem;
    }

    .answer-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 12px;
      padding-bottom: 8px;
      border-bottom: 1px solid #e2e8f0;
    }

    .answer-header h2 {
      margin: 0;
      font-size: 1.1rem;
    }

    .answer-model {
      font-size: 0.8rem;
      color: var(--text-muted);
    }

    .answer-content {
      white-space: pre-wrap;
      word-break: break-word;
      font-size: 1rem;
      line-height: 1.75;
    }

    [hidden] {
      display: none !important;
    }
  </style>
</head>
<body>
  <div class="container">
    <header class="header">
      <h1><%= title %></h1>
      <a href="/" class="nav-link">トップへ戻る</a>
    </header>

    <main>
      <section class="card">
        <form id="ai-question-form" novalidate>
          <label for="ai-question-input" class="form-label">質問内容</label>
          <textarea
            id="ai-question-input"
            name="question"
            class="question-textarea"
            maxlength="<%= maxLength %>"
            placeholder="AIに聞きたいことを入力してください（最大<%= maxLength %>文字）"
            required
          ></textarea>

          <div class="form-footer">
            <span id="ai-char-count" class="char-count" data-max="<%= maxLength %>">
              0 / <%= maxLength %>
            </span>
            <div class="button-group">
              <button type="button" id="ai-clear-btn" class="btn btn-secondary">クリア</button>
              <button type="submit" id="ai-submit-btn" class="btn btn-primary">質問する</button>
            </div>
          </div>
        </form>
      </section>

      <div id="ai-loading" class="loading-box" hidden>
        <span class="spinner" aria-hidden="true"></span>
        <span>AIが回答を生成しています...</span>
      </div>

      <div id="ai-error-box" class="error-box" role="alert" hidden></div>

      <section id="ai-answer-section" class="card" hidden>
        <div class="answer-header">
          <h2>AIの回答</h2>
          <span id="ai-answer-model" class="answer-model"></span>
        </div>
        <div id="ai-answer-content" class="answer-content"></div>
      </section>
    </main>
  </div>

  <script src="/ai/ai.js" defer></script>
</body>
</html>

```

---

### 2.5. `public/ai/ai.js`

```javascript
document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('ai-question-form');
  const input = document.getElementById('ai-question-input');
  const charCount = document.getElementById('ai-char-count');
  const submitBtn = document.getElementById('ai-submit-btn');
  const clearBtn = document.getElementById('ai-clear-btn');
  const loadingBox = document.getElementById('ai-loading');
  const errorBox = document.getElementById('ai-error-box');
  const answerSection = document.getElementById('ai-answer-section');
  const answerModel = document.getElementById('ai-answer-model');
  const answerContent = document.getElementById('ai-answer-content');

  if (!form || !input || !charCount || !submitBtn || !clearBtn) {
    return;
  }

  const maxLength = Number(charCount.dataset.max) || 1000;
  let isSubmitting = false;

  const updateCharCount = () => {
    const length = input.value.length;
    charCount.textContent = `${length} / ${maxLength}`;
    charCount.classList.toggle('is-over', length > maxLength);
  };

  const showError = (message) => {
    errorBox.textContent = message;
    errorBox.hidden = false;
  };

  const hideError = () => {
    errorBox.textContent = '';
    errorBox.hidden = true;
  };

  const hideAnswer = () => {
    answerContent.textContent = '';
    answerModel.textContent = '';
    answerSection.hidden = true;
  };

  const setSubmittingState = (submitting) => {
    isSubmitting = submitting;
    input.disabled = submitting;
    submitBtn.disabled = submitting;
    clearBtn.disabled = submitting;
    loadingBox.hidden = !submitting;
  };

  input.addEventListener('input', () => {
    updateCharCount();
    if (!errorBox.hidden) {
      hideError();
    }
  });

  clearBtn.addEventListener('click', () => {
    if (isSubmitting) return;
    input.value = '';
    updateCharCount();
    hideError();
    hideAnswer();
    input.focus();
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();

    if (isSubmitting) {
      return;
    }

    const rawValue = input.value;
    const trimmedValue = rawValue.trim();

    if (trimmedValue.length === 0) {
      hideAnswer();
      showError('質問内容を入力してください。');
      input.focus();
      return;
    }

    if (trimmedValue.length > maxLength) {
      hideAnswer();
      showError(`質問は${maxLength.toLocaleString()}文字以内で入力してください。`);
      input.focus();
      return;
    }

    hideError();
    hideAnswer();
    setSubmittingState(true);

    try {
      const response = await fetch('/ai/ask', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ question: trimmedValue }),
      });

      let result = null;
      try {
        result = await response.json();
      } catch {
        result = null;
      }

      if (!response.ok || !result || !result.success) {
        const message =
          result?.error?.message ||
          'サーバーとの通信中にエラーが発生しました。時間をおいて再度お試しください。';
        showError(message);
        return;
      }

      answerContent.textContent = result.data.answer;
      answerModel.textContent = result.data.model ? `Model: ${result.data.model}` : '';
      answerSection.hidden = false;
    } catch {
      showError('ネットワークエラーが発生しました。接続状況を確認して再度お試しください。');
    } finally {
      setSubmittingState(false);
    }
  });

  updateCharCount();
});

```

---
