```markdown
# AI質問機能 V2 設計書 (`docs/ai/v2/design.md`)

## 1. ドキュメント情報

- **保存先パス**: `docs/ai/v2/design.md`
- **対象システム**: Express / TypeScript 製 Webアプリケーション（Neon PostgreSQL・Gemini API 連携）
- **対象バージョン**: V2（会話スレッド管理・文脈継続機能追加版）
- **参照元**:
  - `docs/ai/v2/requirements.md`（AI質問機能 V2 要件定義書）
  - V1 構成ファイル（`index.ts`, `tsconfig.json`, `package.json`, `db.ts`, `src/apps/ai/*`, `views/ai/index.ejs`, `public/ai/ai.js`）

---

## 2. 設計項目（DES）と要件（REQ）の対応表

| 設計ID | 対応REQ ID | 設計セクション | 設計概要 |
| :--- | :--- | :--- | :--- |
| `DES-V2-01` | `REQ-V2-13` | 第3章 ファイル配置と責務分担 | V1の `src/apps/ai/`, `views/ai/`, `public/ai/` 構成を踏襲したV2独立モジュール配置と既存非干渉設計 |
| `DES-V2-02` | `REQ-V2-14` | 第4章 公開環境でのV2 API停止制御 | ローカル評価と公開環境（Vercel等）におけるV2 API停止ミドルウェアの判定・応答仕様 |
| `DES-V2-03` | `REQ-V2-11` | 第5章 リクエスト制限・バリデーション | V2 API専用 JSONボディサイズ上限（16 KiB）および Unicodeコードポイント文字数検証 |
| `DES-V2-04` | `REQ-V2-01`, `REQ-V2-02`, `REQ-V2-03`, `REQ-V2-06`, `REQ-V2-12` | 第6章 データベース設計 | `ai_v2_conversations`（会話）と `ai_v2_turns`（往復）の2テーブル分離、主キー・外部キー・インデックス・取得順 |
| `DES-V2-05` | `REQ-V2-01`, `REQ-V2-02`, `REQ-V2-03`, `REQ-V2-09` | 第7章 API設計（会話管理） | `GET /api/ai/v2/conversations`、`POST /api/ai/v2/conversations`、`GET /api/ai/v2/conversations/:id/turns` の入出力仕様 |
| `DES-V2-06` | `REQ-V2-04`, `REQ-V2-05`, `REQ-V2-06`, `REQ-V2-07`, `REQ-V2-10` | 第7章・第8章 質問送信フローとGemini連携 | `POST /api/ai/v2/conversations/:id/turns` の6段階処理順序、`user`/`model` 履歴配列構築、1往復保存後の `201` 返却 |
| `DES-V2-07` | `REQ-V2-02`, `REQ-V2-03`, `REQ-V2-08`, `REQ-V2-13` | 第9章 画面・フロントエンド設計 | `GET /ai/v2/` 画面構成、会話一覧・履歴20往復描画・失敗時の入力保持と自動再送禁止制御 |
| `DES-V2-08` | `REQ-V2-07`, `REQ-V2-08`, `REQ-V2-14` | 第10章 エラーハンドリング・異常系動作 | バリデーション・存在確認・Gemini失敗・DB失敗・公開停止時のHTTPステータスとロールバック方針 |

---

## 3. ファイル配置と責務分担 (`DES-V2-01` / 対応: `REQ-V2-13`)

### 3.1. ディレクトリ・ファイル構成

V1のレイヤー分離パターン（`src/apps/ai/` 配下の Router / Controller / Service 構成、`views/ai/`、`public/ai/`）を踏襲しつつ、V1ファイル群（`aiRouter.ts`, `aiController.ts`, `aiService.ts`, `views/ai/index.ejs`, `public/ai/ai.js`）には一切の破壊的変更を加えないよう、V2専用ファイルを追加配置する。

```text
project-root/
├── index.ts                                  # [既存修正] V2画面・V2 APIルーターのマウントを追加（V1・TOP・DBチェックは維持）
├── db.ts                                     # [既存利用] PostgreSQL接続プール（pool）を共有利用
├── tsconfig.json                             # [要確認] "include" に "src/**/*" が含まれていること（ビルド対象確認）
├── vercel.json                               # [要確認] 本番デプロイ設定および環境変数の扱い
├── docs/
│   └── ai/
│       └── v2/
│           ├── requirements.md               # 要件定義書
│           └── design.md                     # 本設計書
├── src/
│   └── apps/
│       └── ai/
│           ├── aiRouter.ts                   # [V1維持] GET /ai, POST /ai/ask
│           ├── aiController.ts               # [V1維持] V1コントローラー
│           ├── aiService.ts                  # [V1維持] V1サービス
│           └── v2/                           # [V2新規] V2専用ディレクトリ
│               ├── aiV2Guard.ts              # 公開環境停止制御・16 KiB JSON制限ミドルウェア
│               ├── aiV2PageRouter.ts         # 画面ルーティング（GET /ai/v2/）
│               ├── aiV2ApiRouter.ts          # APIルーティング（/api/ai/v2/conversations 配下）
│               ├── aiV2Controller.ts         # HTTP入出力制御・バリデーション・ステータス返却
│               ├── aiV2Service.ts            # 6段階質問送信オーケストレーション・Gemini履歴構築
│               └── aiV2Repository.ts         # Neon PostgreSQL（ai_v2_conversations / ai_v2_turns）SQL操作
├── views/
│   └── ai/
│       ├── index.ejs                         # [V1維持] V1画面テンプレート
│       └── v2.ejs                            # [V2新規] V2会話スレッド画面テンプレート
└── public/
    └── ai/
        ├── ai.js                             # [V1維持] V1クライアントスクリプト
        └── v2.js                             # [V2新規] V2非同期通信・会話切替・状態管理スクリプト

```

### 3.2. 各ファイルの役割

| ファイルパス | 役割・責務 |
| --- | --- |
| `src/apps/ai/v2/aiV2Guard.ts` | V2 APIの公開環境停止判定（`REQ-V2-14`）およびV2専用 `express.json({ limit: '16kb' })` によるペイロード制限（`REQ-V2-11`）を提供するミドルウェア群。 |
| `src/apps/ai/v2/aiV2PageRouter.ts` | `GET /ai/v2/` の画面表示ルーティングを定義し、`aiV2Controller.renderV2Page` へ委譲する。 |
| `src/apps/ai/v2/aiV2ApiRouter.ts` | `/api/ai/v2/conversations` および `/api/ai/v2/conversations/:id/turns` のREST APIルーティングを定義し、ガードミドルウェア適用後にコントローラーへ委譲する。 |
| `src/apps/ai/v2/aiV2Controller.ts` | リクエストパラメータ・ボディの型およびUnicodeコードポイント長検証、サービス層呼び出し、正常時（`200` / `201`）・異常時（`400` / `404` / `413` / `502` / `503` / `504`）のJSONレスポンス整形を行う。 |
| `src/apps/ai/v2/aiV2Service.ts` | ビジネスロジック層。会話存在確認、履歴5往復の取得と `user`/`model` 構造組み立て、Gemini API 呼び出し、1往復保存の順序制御を担う。 |
| `src/apps/ai/v2/aiV2Repository.ts` | データアクセス層。`db.ts` の `pool` を使用し、`ai_v2_conversations` と `ai_v2_turns` に対するパラメータ化クエリ（SQLインジェクション対策済み）とトランザクション制御を実行する。 |
| `views/ai/v2.ejs` | V2画面のHTML構造（左ペイン：新規会話作成・会話一覧、右ペイン：選択中会話の履歴最大20往復表示・質問入力フォーム）。 |
| `public/ai/v2.js` | V2画面のフロントエンド制御（会話作成・一覧切替・リロード後の会話状態復元・質問送信・失敗時の入力保持と自動再送防止）。 |
| `index.ts` | 既存の `app.use('/ai', aiRouter)` 等を変更せず、`app.use('/ai/v2', aiV2PageRouter)` と `app.use('/api/ai/v2', aiV2ApiRouter)` を追加マウントする。 |

### 3.3. 既存環境における要確認事項（ファイル・環境構成）

1. **[要確認] 既存TODOアプリ・V1履歴の実装有無**: 添付された `index.ts` には `/` と `/api/db-check` のみが記載されており、TODOアプリやV1のDBテーブル定義ファイル（マイグレーションSQL等）は確認できていない。既存のテーブル作成手順（手動SQL実行か起動時 `CREATE TABLE IF NOT EXISTS` か）を実装前に確認すること。
2. **[要確認] `tsconfig.json` のビルド対象**: 添付の `tsconfig.json` は `"include": ["index.ts"]` となっているため、ビルド（`npm run build`）を行う場合は `"src/**/*"` と `"db.ts"` を対象に含める必要があるか確認すること。
3. **[要確認] 公開環境の判定用環境変数**: Vercel等の公開環境で `NODE_ENV` が `"production"` に設定されるか、あるいは授業指定の専用環境変数（例: `APP_ENV=public` や `DISABLE_AI_V2=true`）が別途存在するか確認すること。

---

## 4. 公開環境でのV2 API停止制御 (`DES-V2-02` / 対応: `REQ-V2-14`)

### 4.1. 停止判定ロジック（`aiV2Guard.ts`）

公開環境ではV2のAPIを停止し、外部からの不正利用やAPIクォータ消費・DB書き込みを防止する。

* **稼働許可条件（ローカル環境）**:
* `process.env.NODE_ENV !== 'production'` かつ `process.env.VERCEL !== '1'` かつ `process.env.DISABLE_AI_V2 !== 'true'` の場合のみ稼働を許可する。


* **停止判定条件（公開環境）**:
* `NODE_ENV === 'production'`、または Vercel 実行環境変数（`VERCEL === '1'` / `VERCEL_ENV === 'production'`）、または `DISABLE_AI_V2 === 'true'` のいずれかに該当する場合、公開環境と判定してV2 APIを停止する。



### 4.2. 停止時の動作

* `/api/ai/v2/*` への全HTTPリクエスト（`GET`, `POST` 等）に対し、ルートハンドラーやDB・Gemini処理へ到達する前にミドルウェアで遮断する。
* **HTTPステータス**: `503 Service Unavailable`
* **レスポンスJSON**:
```json
{
  "success": false,
  "error": {
    "code": "V2_API_DISABLED",
    "message": "現在、公開環境ではAI質問機能V2のAPIは停止しています。"
  }
}

```


* **画面（`GET /ai/v2/`）の扱い**:
* 画面自体は静的テンプレートのレンダリングのみを行うか、あるいは公開環境判定時に「公開環境ではV2機能は停止中です（ローカル環境で評価してください）」の案内表示を行う。API側が `503` で完全に遮断されるため、DB操作・Gemini呼び出しは一切発生しない。


* **V1およびTOP・TODOへの影響**:
* 本ミドルウェアは `/api/ai/v2` ルーターにのみ適用するため、V1（`/ai`, `/ai/ask`）、`/`、`/api/db-check`、TODO機能には一切影響しない。



---

## 5. リクエスト制限・バリデーション仕様 (`DES-V2-03` / 対応: `REQ-V2-09`, `REQ-V2-10`, `REQ-V2-11`)

### 5.1. JSONボディサイズ制限（16 KiB）

* `index.ts` 全体の `app.use(express.json())` とは独立して、`/api/ai/v2` ルーターの先頭に **`express.json({ limit: '16kb' })`**（16,384 バイト上限）を適用する。
* `16kb` を超過するリクエスト受信時は、Express の `PayloadTooLargeError`（`err.type === 'entity.too.large'`）を捕捉し、以下の形式で即時応答する（Gemini API・DBへは進まない）。
* **HTTPステータス**: `413 Payload Too Large`
* **レスポンスJSON**:
```json
{
  "success": false,
  "error": {
    "code": "PAYLOAD_TOO_LARGE",
    "message": "リクエストデータサイズが上限（16 KiB）を超えています。"
  }
}

```





### 5.2. Unicodeコードポイント長カウント方式

JavaScript の `String.prototype.length` はUTF-16コードユニット数（絵文字やサロゲートペア文字が2文字扱い）となるため、要件定義書に従い **Unicodeコードポイント数** で計測する共通関数を定義する。

```typescript
// カウントロジック仕様
function countCodePoints(text: string): number {
  return Array.from(text).length;
}

```

### 5.3. 入力項目別バリデーションルール

| 対象項目 | 前処理 | 許可範囲（コードポイント数） | 違反時HTTPステータス | エラーコード | エラーメッセージ |
| --- | --- | --- | --- | --- | --- |
| 会話名 (`title`) | `typeof title === 'string'` 確認後 `title.trim()` | `1` 以上 `50` 以下 | `400 Bad Request` | `INVALID_TITLE` | 会話名は1〜50文字で入力してください。 |
| 質問文 (`question`) | `typeof question === 'string'` 確認後 `question.trim()` | `1` 以上 `2000` 以下 | `400 Bad Request` | `INVALID_QUESTION` | 質問は1〜2,000文字で入力してください。 |
| 会話ID (`:id`) | パスパラメータを正の整数（`/^[1-9]\d*$/`）として検証 | 正の整数値 | `400 Bad Request` | `INVALID_CONVERSATION_ID` | 会話IDの形式が不正です。 |

---

## 6. データベース設計 (`DES-V2-04` / 対応: `REQ-V2-01`〜`03`, `REQ-V2-06`, `REQ-V2-07`, `REQ-V2-12`)

### 6.1. テーブル分離方針

V1の履歴データや他機能テーブルと完全に分離するため、Neon PostgreSQL 上に V2専用の2テーブル（`ai_v2_conversations` と `ai_v2_turns`）を作成する。1つの会話（親）に対して複数の往復（子）が1対多で紐づく構造とする。

### 6.2. テーブル定義詳細

#### ① 会話テーブル: `ai_v2_conversations`

会話を一意に識別し、一覧表示および更新順ソートを行うための親テーブル。

| 列名 | データ型 | NULL許可 | デフォルト / 制約 | 役割・説明 |
| --- | --- | --- | --- | --- |
| `id` | `BIGSERIAL` | `NOT NULL` | **`PRIMARY KEY`** | 会話ID（1から自動採番される一意の識別子） |
| `title` | `VARCHAR(200)` | `NOT NULL` | `CHECK (char_length(btrim(title)) BETWEEN 1 AND 50)` | 会話名（前後空白除去済みの1〜50 Unicodeコードポイント。4バイトUTF-8文字50文字分を格納可能な列幅を確保） |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL` | `DEFAULT CURRENT_TIMESTAMP` | 会話作成日時 |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL` | `DEFAULT CURRENT_TIMESTAMP` | 最終更新日時（新規往復保存時に更新） |

#### ② 往復履歴テーブル: `ai_v2_turns`

1回のやり取り（質問と回答のペア）を1行として原子的に保存する子テーブル。

| 列名 | データ型 | NULL許可 | デフォルト / 制約 | 役割・説明 |
| --- | --- | --- | --- | --- |
| `id` | `BIGSERIAL` | `NOT NULL` | **`PRIMARY KEY`** | 往復ID（1から自動採番される時系列順序キー） |
| `conversation_id` | `BIGINT` | `NOT NULL` | **`FOREIGN KEY`** `REFERENCES ai_v2_conversations(id) ON DELETE RESTRICT` | 所属する会話のID（別会話への混入防止の基準キー） |
| `question` | `TEXT` | `NOT NULL` | `CHECK (char_length(btrim(question)) BETWEEN 1 AND 2000)` | ユーザーの質問テキスト（前後空白除去済み、1〜2,000 Unicodeコードポイント） |
| `answer` | `TEXT` | `NOT NULL` | `CHECK (char_length(answer) >= 1)` | Gemini API が生成した回答テキスト |
| `model` | `VARCHAR(100)` | `NOT NULL` | - | 回答生成に使用した Gemini モデル名（例: `gemini-3.8-flash`） |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL` | `DEFAULT CURRENT_TIMESTAMP` | 往復保存日時 |

#### ③ インデックス設計

| インデックス名 | 対象テーブル・列 | 目的 |
| --- | --- | --- |
| `idx_ai_v2_conversations_updated` | `ai_v2_conversations (updated_at DESC, id DESC)` | 会話一覧を最新更新順・作成順で高速取得するため |
| `idx_ai_v2_turns_conv_id_desc` | `ai_v2_turns (conversation_id, id DESC)` | 特定会話の「最新20往復（画面表示用）」および「最新5往復（Gemini送信用）」を高速に絞り込むため |

### 6.3. クエリ並び順・件数取得仕様

1. **会話一覧取得（`GET /api/ai/v2/conversations`）**:
* `ORDER BY updated_at DESC, id DESC`（最近やり取りした会話が一覧の上部に表示される）。


2. **画面表示用履歴取得（最新20往復・古い順）**:
* サブクエリで `WHERE conversation_id = $1 ORDER BY id DESC LIMIT 20` により最新20往復を抽出し、外側クエリで **`ORDER BY id ASC`** として古い順（時系列昇順）に並べ替えて返却する。


3. **Gemini API 送信用履歴取得（最新5往復・古い順）**:
* サブクエリで `WHERE conversation_id = $1 ORDER BY id DESC LIMIT 5` により最新5往復を抽出し、外側クエリで **`ORDER BY id ASC`** として古い順（時系列昇順）に並べ替えて取得する。


4. **1往復の保存トランザクション**:
* `BEGIN` → `INSERT INTO ai_v2_turns (...) VALUES (...) RETURNING *` → `UPDATE ai_v2_conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = $1` → `COMMIT` を単一トランザクションで実行する。片方でも失敗した場合は `ROLLBACK` し、不整合データを残さない。



---

## 7. API・ルーティング設計 (`DES-V2-05`, `DES-V2-06` / 対応: `REQ-V2-01`〜`11`)

### 7.1. エンドポイント一覧

| 種別 | メソッド | URL | 役割 | 正常時ステータス |
| --- | --- | --- | --- | --- |
| 画面 | `GET` | `/ai/v2/`（`/ai/v2` 含む） | V2会話スレッド画面（`views/ai/v2.ejs`）のHTMLを描画 | `200 OK` |
| API | `GET` | `/api/ai/v2/conversations` | 保存済み会話一覧の取得 | `200 OK` |
| API | `POST` | `/api/ai/v2/conversations` | 新規会話の作成（会話ID発行） | `201 Created` |
| API | `GET` | `/api/ai/v2/conversations/:id/turns` | 指定会話の存在確認および最新20往復（古い順）の取得 | `200 OK` |
| API | `POST` | `/api/ai/v2/conversations/:id/turns` | 指定会話への質問送信・文脈付きGemini生成・1往復保存 | `201 Created` |

---

### 7.2. `GET /api/ai/v2/conversations`（会話一覧取得）

* **リクエスト入力**: パラメータ・ボディなし
* **正常応答（`200 OK`）**:
```json
{
  "success": true,
  "data": {
    "conversations": [
      {
        "id": 2,
        "title": "TypeScriptの型設計について",
        "createdAt": "2026-12-01T14:10:00.000Z",
        "updatedAt": "2026-12-01T14:25:00.000Z"
      },
      {
        "id": 1,
        "title": "SQLのインデックス入門",
        "createdAt": "2026-12-01T13:50:00.000Z",
        "updatedAt": "2026-12-01T13:55:00.000Z"
      }
    ]
  }
}

```



---

### 7.3. `POST /api/ai/v2/conversations`（新規会話作成）

* **リクエスト入力**:
* Headers: `Content-Type: application/json`（16 KiB以内）
* Body:
```json
{
  "title": "  Expressのルーティング設計  "
}

```




* **処理内容**:
1. `title` の型・前後空白除去・Unicodeコードポイント長（1〜50）を検証。
2. `ai_v2_conversations` へ `INSERT` し、採番された `id` を取得。


* **正常応答（`201 Created`）**:
```json
{
  "success": true,
  "data": {
    "conversation": {
      "id": 3,
      "title": "Expressのルーティング設計",
      "createdAt": "2026-12-01T14:30:00.000Z",
      "updatedAt": "2026-12-01T14:30:00.000Z"
    }
  }
}

```


* **異常応答**:
* `400 Bad Request`（`INVALID_TITLE`: 0文字または51コードポイント以上）
* `413 Payload Too Large`（`PAYLOAD_TOO_LARGE`: 16 KiB超過）
* `503 Service Unavailable`（`V2_API_DISABLED`: 公開環境停止時）



---

### 7.4. `GET /api/ai/v2/conversations/:id/turns`（指定会話の履歴取得・再開用）

* **リクエスト入力**:
* Path Parameter: `:id`（会話ID、正の整数）


* **処理内容**:
1. `:id` の整数形式を検証（不正時は `400`）。
2. `ai_v2_conversations` に `id = :id` が存在するか確認（存在しない場合は `404`）。
3. `ai_v2_turns` から `conversation_id = :id` の **最新20往復** を取得し、**古い順（`id ASC`）** に並べて返却する。


* **正常応答（`200 OK`）**:
```json
{
  "success": true,
  "data": {
    "conversation": {
      "id": 3,
      "title": "Expressのルーティング設計",
      "createdAt": "2026-12-01T14:30:00.000Z",
      "updatedAt": "2026-12-01T14:35:00.000Z"
    },
    "turns": [
      {
        "id": 10,
        "conversationId": 3,
        "question": "Routerを分割する利点は何ですか？",
        "answer": "機能ごとに責務を分離でき、保守性が向上します。",
        "model": "gemini-3.8-flash",
        "createdAt": "2026-12-01T14:31:00.000Z"
      },
      {
        "id": 11,
        "conversationId": 3,
        "question": "具体的なディレクトリ例を教えてください。",
        "answer": "src/apps/機能名/ のように分ける構成が一般的です。",
        "model": "gemini-3.8-flash",
        "createdAt": "2026-12-01T14:35:00.000Z"
      }
    ]
  }
}

```


* **異常応答**:
* `400 Bad Request`（`INVALID_CONVERSATION_ID`）
* `404 Not Found`（`CONVERSATION_NOT_FOUND`: 指定された会話IDが存在しない）
* `503 Service Unavailable`（`V2_API_DISABLED`: 公開環境停止時）



---

### 7.5. `POST /api/ai/v2/conversations/:id/turns`（文脈付き質問送信・1往復保存）

* **リクエスト入力**:
* Path Parameter: `:id`（会話ID、正の整数）
* Headers: `Content-Type: application/json`（16 KiB以内）
* Body:
```json
{
  "question": "先ほどのディレクトリ構成でテストファイルはどこに置きますか？"
}

```




* **処理順序（第8章にて詳細定義）**:
1. 入力と会話の存在確認
2. 同じ会話の履歴取得（最新5往復・古い順）
3. 過去の質問を `user`、過去の回答を `model`、今回の質問を最後の `user` として組み立て
4. Gemini API 呼び出し
5. 1往復の保存（トランザクションコミット）
6. `201 Created` 返却


* **正常応答（`201 Created`）**:
```json
{
  "success": true,
  "data": {
    "turn": {
      "id": 12,
      "conversationId": 3,
      "question": "先ほどのディレクトリ構成でテストファイルはどこに置きますか？",
      "answer": "tests/ 配下にミラー構成で置くか、同階層に *.test.ts を配置します。",
      "model": "gemini-3.8-flash",
      "createdAt": "2026-12-01T14:38:00.000Z"
    }
  }
}

```


* **異常応答**:
* `400 Bad Request`（`INVALID_CONVERSATION_ID` / `INVALID_QUESTION`）
* `404 Not Found`（`CONVERSATION_NOT_FOUND`）
* `413 Payload Too Large`（`PAYLOAD_TOO_LARGE`）
* `429 Too Many Requests`（`AI_RATE_LIMIT`）
* `500 Internal Server Error`（`AI_CONFIG_ERROR` / `DB_SAVE_ERROR`）
* `502 Bad Gateway`（`AI_SERVICE_ERROR`）
* `503 Service Unavailable`（`V2_API_DISABLED`）
* `504 Gateway Timeout`（`AI_TIMEOUT`）



---

## 8. 質問送信処理シーケンスとGemini履歴構築 (`DES-V2-06` / 対応: `REQ-V2-04`〜`07`)

### 8.1. 厳密な6段階処理フロー

`POST /api/ai/v2/conversations/:id/turns` は、必ず以下の順序で実行する。途中ステップで失敗した場合は即座に処理を打ち切り、後続ステップ（Gemini呼び出しやDB保存）を実行しない。

```text
[Step 1] 入力と会話の存在確認
  ├─ パスパラメータ :id の正の整数チェック（NG -> 400）
  ├─ req.body.question の型・trim()後 1〜2,000 Unicodeコードポイントチェック（NG -> 400）
  └─ SELECT id FROM ai_v2_conversations WHERE id = :id（0件 -> 404 Not Found）
         │
         ▼
[Step 2] 同じ会話の履歴取得
  └─ SELECT id, question, answer FROM ai_v2_turns
     WHERE conversation_id = :id ORDER BY id DESC LIMIT 5
     → 取得結果を id 昇順（古い順）に反転（0件〜最大5往復）
         │
         ▼
[Step 3] Gemini送信コンテキストの組み立て
  ├─ 取得した過去往復（0〜5件）を古い順にループし、各往復について以下を追加:
  │    1. { role: 'user',  parts: [{ text: turn.question }] }
  │    2. { role: 'model', parts: [{ text: turn.answer }] }
  └─ 最後に今回の質問を追加:
       { role: 'user', parts: [{ text: trimmedQuestion }] }
     （※ 新規会話で過去往復が0件の場合、要素数1の [{ role: 'user', parts: [{ text: trimmedQuestion }] }] のみとなる）
         │
         ▼
[Step 4] Gemini API 呼び出し
  └─ ai.models.generateContent({ model: DEFAULT_MODEL, contents }) を実行
     （失敗・空応答時はエラー応答を返却し、Step 5 へ進まない）
         │
         ▼
[Step 5] 1往復の保存（DBトランザクション）
  ├─ BEGIN
  ├─ INSERT INTO ai_v2_turns (conversation_id, question, answer, model) VALUES (...) RETURNING *
  ├─ UPDATE ai_v2_conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = :id
  └─ COMMIT（失敗時は ROLLBACK して 500 エラーを返却し、Step 6 へ進まない）
         │
         ▼
[Step 6] 201 Created 返却
  └─ Geminiの回答取得とDB保存の両方が成功したこの時点でのみ HTTP 201 JSON を返却

```

### 8.2. `@google/genai` SDK へ渡す `contents` 構造例

保存済み履歴が2往復（Q1/A1, Q2/A2）あり、今回 Q3 を送信する場合の `contents` 配列は以下の通りとなる。

```typescript
const contents = [
  { role: 'user', parts: [{ text: 'Q1: Expressのミドルウェアとは何ですか？' }] },
  { role: 'model', parts: [{ text: 'A1: リクエストとレスポンスの間で処理を行う関数です。' }] },
  { role: 'user', parts: [{ text: 'Q2: 実行順序はどう決まりますか？' }] },
  { role: 'model', parts: [{ text: 'A2: app.use() で登録した上から順に実行されます。' }] },
  { role: 'user', parts: [{ text: 'Q3: エラー処理用ミドルウェアの引数の数を教えてください。' }] },
];

```

* **画面表示（20往復）との違い**:
* 画面表示（`GET /api/ai/v2/conversations/:id/turns`）は **最大20往復** を取得してUIに描画する。
* Gemini送信（`POST /api/ai/v2/conversations/:id/turns`）は **最大5往復** のみをコンテキストに含める。6往復目以前のやり取りは画面上では閲覧できるが、Geminiへの送信データには含めないことでトークン肥大化と文脈劣化を防ぐ。



---

## 9. 画面・フロントエンド設計 (`DES-V2-07` / 対応: `REQ-V2-01`〜`03`, `REQ-V2-08`, `REQ-V2-13`)

### 9.1. 画面レイアウト構成（`views/ai/v2.ejs`）

`GET /ai/v2/` は、V1画面（`/ai`）とは独立した2ペイン（モバイル幅では縦積み）の会話型UIを提供する。ヘッダーにはトップページ（`/`）およびV1画面（`/ai`）への遷移リンクを配置し、既存画面との行き来を可能にする。

```text
+-------------------------------------------------------------------------+
| ヘッダー: AI質問アシスタント V2（会話スレッド版）   [V1単発版へ] [TOPへ] |
+---------------------------+---------------------------------------------+
| [左ペイン: 会話管理]       | [右ペイン: 選択中の会話]                     |
|                           |                                             |
| ■ 新しい会話を作成         | 会話タイトル: Expressのルーティング設計       |
| [会話名入力 (1〜50文字) ]  | (最新20往復を古い順に表示)                   |
| [     会話を作成     ]     | +-----------------------------------------+ |
|                           | | [あなた] Routerを分割する利点は何ですか？ | |
| ■ 保存済みの会話一覧       | | [AI] 機能ごとに責務を分離でき...         | |
| > Expressのルーティング設計| | --------------------------------------- | |
|   TypeScriptの型設計       | | [あなた] 具体的なディレクトリ例は？      | |
|   SQLのインデックス入門    | | [AI] src/apps/機能名/ のように...       | |
|                           | +-----------------------------------------+ |
|                           |                                             |
|                           | [エラー表示エリア（失敗時のみ表示）]         |
|                           | [ローディング表示（送信中のみ表示）]         |
|                           |                                             |
|                           | [質問入力エリア (1〜2,000文字)            ] |
|                           |   0 / 2,000 文字          [   質問する   ] |
+---------------------------+---------------------------------------------+

```

### 9.2. フロントエンド状態管理・再読み込み復元（`public/ai/v2.js`）

1. **初期表示と再読み込み後の会話再開（`REQ-V2-02`）**:
* ページ読み込み時（`DOMContentLoaded`）に `GET /api/ai/v2/conversations` を呼び出し、会話一覧を描画する。
* URLクエリパラメータ（例: `/ai/v2/?conversationId=3`）または `sessionStorage` / `localStorage` に保存された直近の選択会話IDを参照し、一覧内に該当IDが存在する場合は自動的に `GET /api/ai/v2/conversations/:id/turns` を呼び出して履歴を復元する（存在しない場合や未選択時は一覧の先頭会話を選択するか、未選択案内を表示する）。
* ユーザーが別の会話をクリックした際は、選択会話IDを更新（`history.replaceState` で `?conversationId=:id` を反映）し、`GET /api/ai/v2/conversations/:id/turns` で当該会話の最新20往復（古い順）を取得・再描画する。


2. **Unicodeコードポイント文字数カウント（`REQ-V2-09`, `REQ-V2-10`）**:
* 会話名入力欄（上限50）および質問入力欄（上限2,000）のカウンターは、`Array.from(input.value).length` を用いてサロゲートペア・絵文字を1文字としてカウント・表示する。


3. **XSS対策（エスケープ描画）**:
* 会話名、質問文、AIの回答文はすべて `textContent` を用いてDOMへ挿入し、`innerHTML` は使用しない。回答枠には `white-space: pre-wrap` を適用して改行を維持する。



---

## 10. 失敗時および公開停止時の動作設計 (`DES-V2-08` / 対応: `REQ-V2-07`, `REQ-V2-08`, `REQ-V2-14`)

### 10.1. 失敗時のフロントエンド・バックエンド協調動作

| 失敗ケース | サーバー側動作 | クライアント側（`v2.js`）動作 |
| --- | --- | --- |
| **クライアント側入力エラー**<br>

<br>（未選択、空白のみ、文字数超過） | リクエストは送信されない。 | エラーメッセージを表示し、**入力欄の文字列はそのまま保持**する。 |
| **サーバー側バリデーション / 16 KiB超過**<br>

<br>（`400` / `413`） | Gemini呼び出し・DB保存を行わず即座にエラーJSON返却。 | 送信中ロック（`disabled`）を解除し、エラー表示エリアにサーバーからのメッセージを表示。**入力欄の文字列は消去せず保持**する。**自動再送はしない**。 |
| **会話が存在しない**<br>

<br>（`404 CONVERSATION_NOT_FOUND`） | 存在確認ステップで即座に `404` JSON返却。 | 送信中ロックを解除し、「選択された会話が見つかりません。一覧を再読み込みしてください。」と表示。**入力文は保持し、自動再送しない**。 |
| **Gemini API エラー / タイムアウト**<br>

<br>（`429` / `500` / `502` / `504`） | `ai_v2_turns` への保存は一切行わず、エラーJSON返却。 | 送信中ロックを解除し、エラーメッセージを表示。**入力欄の質問文を保持**したままユーザーが手動で「質問する」を再押下できる状態に戻す。**自動再送はしない**。 |
| **DB保存エラー**<br>

<br>（`500 DB_SAVE_ERROR`） | トランザクションを `ROLLBACK` し、`201` を返さず `500` JSON返却。 | 送信中ロックを解除し、「回答の保存に失敗しました。時間をおいて再度お試しください。」と表示。**入力欄の質問文を保持し、自動再送しない**。 |
| **ネットワーク切断 / ブラウザfetch例外** | — | `catch` ブロックで送信中ロックを解除し、通信エラーメッセージを表示。**入力欄の質問文を保持し、自動再送しない**。 |
| **公開環境でのV2 API停止**<br>

<br>（`503 V2_API_DISABLED`） | ミドルウェアで即座に `503` JSON返却。DB・Gemini処理なし。 | 送信中ロックを解除し、「現在、公開環境ではV2機能は停止しています。」とエラー表示する。**自動再送はしない**。 |

### 10.2. 二重送信と自動リトライの禁止規定

1. **二重送信防止**: 送信開始時に `isSubmitting = true` とし、質問入力欄・送信ボタン・会話作成ボタン・会話切替操作を一時的に無効化（`disabled`）する。完了または失敗時の `finally` ブロックで必ず解除する。
2. **自動再送禁止**: `v2.js` の `fetch` 処理および `aiV2Service.ts` の Gemini API 呼び出しの双方において、`while` / `for` ループによるリトライ処理は実装せず、1回のユーザー操作につき1回のみリクエストを実行する。

---

## 11. 設計段階の要確認事項一覧

実装フェーズへ移行する前に、以下の確認事項について最終確認を行う。

| No. | 確認項目 | 内容 | 確認先 |
| --- | --- | --- | --- |
| **CHK-01** | **DBテーブルの作成方法（DDL実行手順）** | `ai_v2_conversations` および `ai_v2_turns` の `CREATE TABLE` 文を、Neon SQL Editor で事前手動実行するか、サーバー起動時の初期化処理（`CREATE TABLE IF NOT EXISTS`）として組み込むか。 | 授業担当教員 / チーム内DB担当 |
| **CHK-02** | **公開環境判定用の環境変数名** | Vercel本番環境でのV2停止判定において、標準の `NODE_ENV === 'production'` / `VERCEL === '1'` に加え、授業共通の環境変数名（例: `ENABLE_AI_V2` 等）の指定があるか。 | 授業担当教員・TA |
| **CHK-03** | **初期表示時の会話選択挙動** | `/ai/v2/` を初めて開いたとき（URLに `?conversationId` がない場合）、保存済み会話が1件以上あれば最新の1件を自動選択して履歴表示するか、未選択状態にしてユーザーにクリックさせるか。 | チーム内UI担当 |
| **CHK-04** | **`tsconfig.json` の `include` 更新** | 現在の `tsconfig.json` は `"include": ["index.ts"]` のみとなっているため、`npm run build` 時に `src/apps/ai/v2/*` がコンパイルされるよう `"src/**/*"` と `"db.ts"` を追記してよいか。 | プロジェクト開発メンバー |

```

```