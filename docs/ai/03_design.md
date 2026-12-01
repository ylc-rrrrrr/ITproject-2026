```markdown
# AI質問機能 設計書 (`03_design.md`)

## 1. ドキュメント情報

- **対象システム**: Express / TypeScript 製 Webアプリケーション
- **対象機能**: AI質問機能（Gemini AI 連携）
- **参照元ドキュメント**: `02_requirements.md`（AI質問機能 要件定義書）
- **使用AIサービス / SDK**: Google Gemini API（`@google/genai` / モデル: `gemini-2.5-flash`）

---

## 2. アーキテクチャ・ディレクトリ構成設計

既存の TODO アプリ（`src/apps/todo/`）の設計パターンに準拠し、機能単位でモジュールを分割する。

```text
project-root/
├── index.ts                      # アプリケーションエントリーポイント（/ai ルーター登録）
├── .env                          # 環境変数（AI_API_KEY, AI_MODEL 等）
├── src/
│   └── apps/
│       └── ai/
│           ├── aiRouter.ts       # ルーティング定義（GET /ai, POST /ai/ask）
│           ├── aiController.ts   # リクエスト検証・HTTPレスポンス制御・例外委譲
│           └── aiService.ts      # Gemini API 呼び出し・タイムアウト・エラー変換
├── views/
│   └── ai/
│       └── index.ejs             # AI質問画面テンプレート
└── public/
    └── ai/
        └── ai.js                 # 非同期通信（fetch）・DOM制御・バリデーション

```

---

## 3. API・ルーティング設計

### 3.1. エンドポイント一覧

| メソッド | パス | コントローラーメソッド | 概要 |
| --- | --- | --- | --- |
| `GET` | `/ai` | `aiController.renderIndex` | AI質問画面（`views/ai/index.ejs`）を描画して返却する |
| `POST` | `/ai/ask` | `aiController.askQuestion` | 質問文を受け取り、Gemini API から取得した回答を JSON で返却する |

### 3.2. `POST /ai/ask` 詳細仕様

#### リクエスト仕様

* **Content-Type**: `application/json`
* **ボディスキーマ**:
```json
{
  "question": "ExpressとTypeScriptのメリットを簡潔に教えてください。"
}

```


* **フィールド定義**:

| フィールド名 | 型 | 必須 | 制約 | 説明 |
| --- | --- | --- | --- | --- |
| `question` | `string` | 必須 | `trim()` 後 1文字以上 〜 1,000文字以下 | ユーザーからの質問テキスト |

#### レスポンス仕様（正常系: `200 OK`）

* **Content-Type**: `application/json`
* **ボディスキーマ**:
```json
{
  "success": true,
  "data": {
    "answer": "ExpressとTypeScriptを組み合わせる主なメリットは以下の通りです。\n1. 型安全性によるバグの早期発見...",
    "model": "gemini-2.5-flash"
  }
}

```



#### レスポンス仕様（異常系: `400` / `429` / `500` / `502` / `504`）

* **Content-Type**: `application/json`
* **ボディスキーマ**:
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "質問は1,000文字以内で入力してください。"
  }
}

```


* **エラーコード・HTTPステータス一覧**:

| HTTPステータス | エラーコード (`code`) | クライアント向けメッセージ (`message`) | 発生条件 |
| --- | --- | --- | --- |
| `400 Bad Request` | `INVALID_REQUEST_FORMAT` | 不正なリクエスト形式です。 | `question` が文字列でない、またはリクエストボディが不正 |
| `400 Bad Request` | `EMPTY_QUESTION` | 質問内容を入力してください。 | `question.trim().length === 0` |
| `400 Bad Request` | `QUESTION_TOO_LONG` | 質問は1,000文字以内で入力してください。 | `question.trim().length > 1000` |
| `500 Internal Server Error` | `AI_CONFIG_ERROR` | AIサービスの認証設定に問題があります。 | `AI_API_KEY` 未設定または認証失敗（401/403） |
| `429 Too Many Requests` | `AI_RATE_LIMIT` | 現在AIサービスへのアクセスが集中しています。しばらく待ってから再度お試しください。 | Gemini API からクォータ超過（429）が返却された場合 |
| `504 Gateway Timeout` | `AI_TIMEOUT` | AIからの応答がタイムアウトしました。質問を短くするか、時間をおいて再度お試しください。 | API呼び出しが 30,000ms を超過した場合 |
| `502 Bad Gateway` | `AI_SERVICE_ERROR` | AIサービスとの通信中にエラーが発生しました。時間をおいて再度お試しください。 | 上記以外の Gemini API 側エラー・ネットワーク障害 |

---

## 4. モジュール詳細設計

### 4.1. `src/apps/ai/aiRouter.ts`

Express の `Router` インスタンスを生成し、各エンドポイントをコントローラーへマッピングする。

```typescript
// インターフェース概要
const aiRouter = Router();
aiRouter.get('/', aiController.renderIndex);
aiRouter.post('/ask', aiController.askQuestion);
export default aiRouter;

```

### 4.2. `src/apps/ai/aiController.ts`

HTTP層とビジネスロジック層の仲介を行う。

* **`renderIndex(req: Request, res: Response, next: NextFunction): void`**
* `res.render('ai/index', { title: 'AI質問アシスタント', maxLength: 1000 })` を実行。
* テンプレート描画エラー時は `next(err)` へ委譲。


* **`askQuestion(req: Request, res: Response, next: NextFunction): Promise<void>`**
1. `req.body?.question` の型チェック（`typeof question !== 'string'` の場合は `400` 返却）。
2. `trimmedQuestion = question.trim()` に対して必須（長さ `0`）および上限（長さ `1000` 超過）チェックを実行し、違反時は `400` JSON を返却。
3. `aiService.generateAnswer(trimmedQuestion)` を呼び出し。
4. 成功時は `200` JSON（`{ success: true, data: { answer, model } }`）を返却。
5. `aiService` からカスタムエラー（`AiServiceError`）がスローされた場合は、対応する HTTP ステータスと JSON エラー形式に変換して返却。
6. 想定外のシステム例外は `next(err)` を呼び出し、Express のグローバルエラーハンドラーへ委譲する。



### 4.3. `src/apps/ai/aiService.ts`

`@google/genai` SDK をラップし、外部API通信およびタイムアウト・例外変換を担う。

* **定数・環境変数**:
* `API_KEY`: `process.env.AI_API_KEY || process.env.GEMINI_API_KEY`
* `DEFAULT_MODEL`: `process.env.AI_MODEL || 'gemini-2.5-flash'`
* `TIMEOUT_MS`: `30000`（30秒）


* **独自エラークラス `AiServiceError**`:
* プロパティ: `statusCode: number`, `code: string`, `message: string`


* **メソッド設計**:
* **`generateAnswer(question: string): Promise<{ answer: string; model: string }>`**
1. `API_KEY` が未設定の場合、`AiServiceError(500, 'AI_CONFIG_ERROR', ...)` をスロー。
2. `new GoogleGenAI({ apiKey: API_KEY })` を初期化（またはシングルトン参照）。
3. `AbortController` と `setTimeout`（30秒）を用いてタイムアウト制御を実施。
4. `ai.models.generateContent({ model: DEFAULT_MODEL, contents: question, config: { abortSignal: controller.signal } })` を実行。
5. レスポンスから `response.text` を抽出。空レスポンスの場合は `AiServiceError(502, 'AI_SERVICE_ERROR', ...)` をスロー。
6. `catch` ブロックにて元のエラー詳細を `console.error` に出力した上で、エラー種別（`AbortError` -> `504`、ステータス `429` -> `429`、認証系 `400/401/403` -> `500`、その他 -> `502`）に応じた `AiServiceError` に変換して再スローする。





### 4.4. `index.ts`（サーバー統合）

既存のミドルウェア設定（`express.json()`, `express.static('public')`）の後、かつ **404 ハンドラーおよびグローバルエラーハンドラーより前** にマウントする。

```typescript
// 既存ルーティング群の近くに配置
app.use('/ai', aiRouter);

```

*(※ `POST /ai/ask` は JSON リクエストを受け取るため、`index.ts` に `app.use(express.json())` が有効になっていることを前提とする)*

---

## 5. 画面・フロントエンド設計

### 5.1. `views/ai/index.ejs`（DOM構造設計）

既存画面（TODO画面等）のレイアウト・CSSトーンと統一感を持たせつつ、以下の要素IDを定義する。

| 要素ID | HTMLタグ | 役割 |
| --- | --- | --- |
| `ai-question-form` | `<form>` | 質問送信フォーム |
| `ai-question-input` | `<textarea>` | 質問テキスト入力欄（`maxlength="1000"` 属性も併用） |
| `ai-char-count` | `<span>` | リアルタイム文字数カウンター（初期表示: `0 / 1000`） |
| `ai-submit-btn` | `<button type="submit">` | 送信ボタン |
| `ai-clear-btn` | `<button type="button">` | 入力・結果クリアボタン |
| `ai-loading` | `<div>` | ローディングインジケーター（初期状態: 非表示 `hidden`） |
| `ai-error-box` | `<div role="alert">` | エラーメッセージ表示領域（初期状態: 非表示 `hidden`） |
| `ai-answer-section` | `<section>` | 回答表示コンテナ（初期状態: 非表示 `hidden`） |
| `ai-answer-content` | `<div>` | AIの回答テキスト描画領域（CSS: `white-space: pre-wrap; word-break: break-word;`） |

### 5.2. `public/ai/ai.js`（状態遷移・処理フロー）

```text
[初期状態]
  ├─ 入力欄: 空・有効 / 送信ボタン: 有効 / ローディング: 非表示 / 回答・エラー: 非表示
  │
  ▼ ユーザーがテキスト入力 (`input` イベント)
[入力中状態]
  ├─ `ai-char-count` に現在の文字数（`input.value.length`）を反映
  ├─ 1,000文字超過時はカウンターを警告色に変更
  │
  ▼ フォーム送信 (`submit` イベント)
[クライアント側バリデーション]
  ├─ `trim().length === 0` または `trim().length > 1000` の場合
  │   └─ `ai-error-box` にエラーメッセージを表示して処理中断
  │
  ▼ バリデーション通過 -> 送信中状態へ遷移
[ローディング状態]
  ├─ 前回の `ai-error-box` と `ai-answer-section` を非表示化
  ├─ `ai-question-input` と `ai-submit-btn` を `disabled = true` に設定
  ├─ `ai-loading` を表示
  ├─ `fetch('/ai/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question }) })` を実行
  │
  ▼ レスポンス受信（`finally` で入力欄・送信ボタンの `disabled` を解除し、`ai-loading` を非表示化）
  ├─ [正常系: `response.ok && result.success`]
  │   ├─ `ai-answer-content.textContent = result.data.answer`（XSS防止のため必ず `textContent` を使用）
  │   └─ `ai-answer-section` を表示
  │
  └─ [異常系: HTTPエラー または ネットワーク例外]
      ├─ `result?.error?.message`（取得不能時は通信エラー用デフォルト文言）を `ai-error-box.textContent` に設定
      └─ `ai-error-box` を表示

```

---

## 6. 処理シーケンス図

```text
Browser (ai.js)              Express (aiRouter / aiController)         aiService                 Gemini API
      |                                     |                              |                          |
      |--- POST /ai/ask { question } ------>|                              |                          |
      |                                     |-- 1. 入力バリデーション ---->|                          |
      |                                     |   (NG時: 400 JSON返却)       |                          |
      |                                     |                              |                          |
      |                                     |-- 2. generateAnswer(q) ----->|                          |
      |                                     |                              |-- 3. APIキー確認 &       |
      |                                     |                              |   タイムアウト設定(30s)  |
      |                                     |                              |                          |
      |                                     |                              |-- generateContent() ---->|
      |                                     |                              |<-- 応答テキスト ---------|
      |                                     |<-- { answer, model } --------|                          |
      |<-- 200 OK { success: true, data } --|                              |                          |
      |                                     |                              |                          |
      |-- 4. textContentで回答を描画        |                              |                          |

```

---

## 7. セキュリティ・エッジケース考慮事項

1. **XSS（クロスサイトスクリプティング）の完全防止**:
* Gemini API の応答には HTML タグや Markdown 記号が含まれる場合がある。`ai.js` では `innerHTML` を一切使用せず、`textContent` によるプレーンテキスト描画と CSS の `white-space: pre-wrap` の組み合わせにより、改行やインデントを保ちつつスクリプト実行を防止する。


2. **サーバーログとクライアント返却情報の分離**:
* SDK が発行する生のエラーオブジェクト（APIキーの一部や内部スタックトレースを含む可能性）はサーバー側の標準エラー出力（`console.error`）にのみ記録し、クライアントへは設計書 3.2 項で定義した固定メッセージのみを返却する。


3. **二重送信の防止**:
* フロントエンド側で送信ボタンの `disabled` 制御を行うほか、`Enter` キー連打による多重リクエストを防ぐため、送信処理中フラグ（`isSubmitting`）を `ai.js` 内に保持してガードする。



```

---


```