```markdown
# AI質問機能 V2 実装手順書 (`docs/ai/v2/implementation-plan.md`)

## 1. ドキュメント情報

- **保存先パス**: `docs/ai/v2/implementation-plan.md`
- **対象システム**: Express / TypeScript 製 Webアプリケーション（Neon PostgreSQL・Gemini API 連携）
- **対象バージョン**: V2（会話スレッド管理・文脈継続機能追加版）
- **参照元ドキュメント**:
  - `docs/ai/v2/requirements.md`（AI質問機能 V2 要件定義書）
  - `docs/ai/v2/design.md`（AI質問機能 V2 設計書）
  - 既存V1構成（`index.ts`, `db.ts`, `package.json`, `tsconfig.json`, `src/apps/ai/*`, `views/ai/index.ejs`, `public/ai/ai.js`）
- **注意事項**:
  - 本手順書は作業開始前の実装計画書であり、学生が以下のタスク順に手順を実行・記録する。
  - テストや動作確認には必ず架空のデータのみを使用し、個人情報や機密情報を含めないこと（`REQ-V2-15`）。
  - 公開環境（Vercel等）では V2 API を停止状態とすること（`REQ-V2-14`）。

---

## 2. 全体作業スケジュール・タスク一覧

| フェーズ | タスクID | 作業内容 | 対応REQ ID | 対応DES ID |
| :--- | :--- | :--- | :--- | :--- |
| **Phase 1**<br>事前確認・環境準備 | `TASK-V2-01` | 既存リポジトリ構成・未決事項の最終確認 | `REQ-V2-13`, `REQ-V2-14` | `DES-V2-01`, `DES-V2-02` |
| | `TASK-V2-02` | V1およびTOP・TODO・DB接続の疎通確認 | `REQ-V2-13` | `DES-V2-01` |
| | `TASK-V2-03` | Git作業ブランチの作成とV2用ディレクトリ準備 | `REQ-V2-13` | `DES-V2-01` |
| **Phase 2**<br>DB・会話管理API | `TASK-V2-04` | Neon PostgreSQL V2専用テーブル・インデックス作成 | `REQ-V2-01`, `REQ-V2-06`, `REQ-V2-12` | `DES-V2-04` |
| | `TASK-V2-05` | V2保護ミドルウェア（公開環境停止・16 KiB制限）実装 | `REQ-V2-11`, `REQ-V2-14` | `DES-V2-02`, `DES-V2-03` |
| | `TASK-V2-06` | 会話作成・一覧・履歴取得API（Repository / Service / Controller / Router）実装 | `REQ-V2-01`, `REQ-V2-02`, `REQ-V2-03`, `REQ-V2-09` | `DES-V2-04`, `DES-V2-05` |
| | `TASK-V2-07` | Phase 2 単体疎通確認（会話作成・一覧・履歴APIの `curl` 検証） | `REQ-V2-01`, `REQ-V2-02`, `REQ-V2-03`, `REQ-V2-09`, `REQ-V2-11` | `DES-V2-03`, `DES-V2-05` |
| **Phase 3**<br>文脈付き送信・保存 | `TASK-V2-08` | 文脈付き質問送信と1往復保存処理（`POST /api/ai/v2/conversations/:id/turns`）実装 | `REQ-V2-04`, `REQ-V2-05`, `REQ-V2-06`, `REQ-V2-07`, `REQ-V2-10` | `DES-V2-04`, `DES-V2-06`, `DES-V2-08` |
| | `TASK-V2-09` | Phase 3 単体疎通確認（文脈継続・初回送信・1往復保存・異常系 `curl` 検証） | `REQ-V2-04`, `REQ-V2-05`, `REQ-V2-06`, `REQ-V2-07`, `REQ-V2-10` | `DES-V2-06`, `DES-V2-08` |
| **Phase 4**<br>V2画面・フロントエンド | `TASK-V2-10` | V2画面テンプレート（`views/ai/v2.ejs`）および画面ルーター実装 | `REQ-V2-01`, `REQ-V2-02`, `REQ-V2-03`, `REQ-V2-13` | `DES-V2-01`, `DES-V2-07` |
| | `TASK-V2-11` | V2クライアントスクリプト（`public/ai/v2.js`）実装（入力保持・自動再送禁止・再読み込み復元） | `REQ-V2-01`, `REQ-V2-02`, `REQ-V2-03`, `REQ-V2-08`, `REQ-V2-09`, `REQ-V2-10` | `DES-V2-07`, `DES-V2-08` |
| **Phase 5**<br>総合テスト・提出 | `TASK-V2-12` | 総合テスト実施および実測・判定結果の記録 | `REQ-V2-01` 〜 `REQ-V2-15` | `DES-V2-01` 〜 `DES-V2-08` |
| | `TASK-V2-13` | V2 API停止状態確認・成果物整理・Gitコミットおよび提出 | `REQ-V2-13`, `REQ-V2-14`, `REQ-V2-15` | `DES-V2-01`, `DES-V2-02` |

---

## 3. フェーズ別・詳細作業手順

### Phase 1: V1の疎通確認とブランチ作成

---

#### `TASK-V2-01`: 既存リポジトリ構成・未決事項の最終確認
- **対応REQ / DES**: `REQ-V2-13`, `REQ-V2-14` / `DES-V2-01`, `DES-V2-02`
- **変更ファイル / 確認先**:
  - 確認先ファイル: `index.ts`, `db.ts`, `package.json`, `tsconfig.json`, `.env`, `src/apps/ai/*`
  - 確認先担当者: 授業担当教員・TA・チーム内メンバー（`design.md` 第11章 `CHK-01` 〜 `CHK-04`）
- **具体的な操作**:
  1. プロジェクトルート直下に `index.ts`, `db.ts`, `package.json`, `tsconfig.json`, `.env` が存在し、`src/apps/ai/` 配下に V1 ファイル（`aiRouter.ts`, `aiController.ts`, `aiService.ts`）が存在することを確認する。
  2. **[要確認]** リポジトリ内に既存の TODO アプリ用ファイル（例: `src/apps/todo/` 等）や DBマイグレーションスクリプトが存在するか確認し、既存のルーティング記述スタイルや SQL 実行方針（Neon SQL Editor 手動実行か、起動時自動実行か）を把握する。
  3. **[要確認]** 公開環境（Vercel等）での V2 API 停止判定に用いる環境変数名（`NODE_ENV=production` / `VERCEL=1` に加え、授業指定の `DISABLE_AI_V2` 等があるか）を教員・TAへ確認する。
  4. **[要確認]** `tsconfig.json` の `"include"` に `"src/**/*"` と `"db.ts"` が含まれているか確認する（現在 `"include": ["index.ts"]` のみの場合はビルド対象範囲を確認する）。
- **期待する結果**:
  - V1のディレクトリ構造、DB接続方式、公開停止条件、DDL実行手順が明確になり、既存コードと競合しない実装方針が確定していること。
- **次へ進む条件**:
  - すべての要確認事項の確認が完了し、実装対象ファイルパスに齟齬がないこと。

---

#### `TASK-V2-02`: V1およびTOP・TODO・DB接続の疎通確認
- **対応REQ / DES**: `REQ-V2-13` / `DES-V2-01`
- **変更ファイル / 確認先**:
  - 確認先: ローカル開発サーバー（`http://localhost:3000`）、Neon PostgreSQL
- **具体的な操作**:
  1. ターミナルで `npm run dev` を実行し、ローカルサーバーを起動する（**[要確認]** `package.json` に定義された起動スクリプトが `npm run dev` 以外の場合は該当コマンドを使用する）。
  2. ブラウザまたは `curl` で以下のエンドポイントへアクセスし、V2実装前の正常ベースラインを確認する。
     - TOP画面: `GET http://localhost:3000/`
     - DB接続確認: `GET http://localhost:3000/api/db-check`
     - V1画面: `GET http://localhost:3000/ai`
     - V1質問API: `POST http://localhost:3000/ai/ask`（架空の短い質問を送信）
     - **[要確認]** 既存の TODO 画面・API（パスが実装済みの場合）の正常動作
- **期待する結果**:
  - サーバーがエラーなく起動し、TOP・DB接続（`connected`）・V1（画面表示およびAI回答返却）・TODO機能がすべて正常に動作すること。
- **次へ進む条件**:
  - V1およびDB接続の疎通確認がすべて成功していること（もしこの時点でエラーがある場合はV2作業前に解消すること）。

---

#### `TASK-V2-03`: Git作業ブランチの作成とV2用ディレクトリ準備
- **対応REQ / DES**: `REQ-V2-13` / `DES-V2-01`
- **変更ファイル / 確認先**:
  - 新規作成ディレクトリ: `src/apps/ai/v2/`（`views/ai/`, `public/ai/` はV1で作成済みであることを確認）
- **具体的な操作**:
  1. 現在の作業ツリーに未コミットの変更がないことを `git status` で確認する。
  2. V2開発用の新規ブランチを作成して切り替える（例: `git checkout -b feature/ai-v2`）。
  3. V2専用モジュールの配置ディレクトリ `src/apps/ai/v2` を作成する（`views/ai` と `public/ai` が未作成の場合はあわせて作成する）。
- **期待する結果**:
  - `git branch` で作業ブランチ（`feature/ai-v2` 等）に切り替わっており、`src/apps/ai/v2/` が存在すること。
- **次へ進む条件**:
  - V1のコードに一切手を加えない状態で、クリーンな作業ブランチとディレクトリが準備できていること。

---

### Phase 2: V2テーブル・会話作成・一覧・履歴API

---

#### `TASK-V2-04`: Neon PostgreSQL V2専用テーブル・インデックス作成
- **対応REQ / DES**: `REQ-V2-01`, `REQ-V2-06`, `REQ-V2-12` / `DES-V2-04`
- **変更ファイル / 確認先**:
  - 対象DB: Neon PostgreSQL（開発・評価用データベース）
  - 任意記録ファイル: `docs/ai/v2/schema.sql` またはマイグレーション管理フォルダ（**[要確認]** リポジトリ内のSQL管理ルールに従う）
- **具体的な操作**:
  1. 設計書（`DES-V2-04`）に基づき、Neon SQL Editor（または確定したDDL実行手段）で以下の2テーブルおよびインデックスを作成する。
     - 親テーブル `ai_v2_conversations`: `id` (`BIGSERIAL PRIMARY KEY`), `title` (`VARCHAR(200) NOT NULL` + `CHECK (char_length(btrim(title)) BETWEEN 1 AND 50)`), `created_at` (`TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP`), `updated_at` (`TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP`)
     - 子テーブル `ai_v2_turns`: `id` (`BIGSERIAL PRIMARY KEY`), `conversation_id` (`BIGINT NOT NULL REFERENCES ai_v2_conversations(id) ON DELETE RESTRICT`), `question` (`TEXT NOT NULL` + `CHECK (char_length(btrim(question)) BETWEEN 1 AND 2000)`), `answer` (`TEXT NOT NULL` + `CHECK (char_length(answer) >= 1)`), `model` (`VARCHAR(100) NOT NULL`), `created_at` (`TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP`)
     - インデックス `idx_ai_v2_conversations_updated` および `idx_ai_v2_turns_conv_id_desc`
  2. 既存のV1テーブルやTODOテーブルが変更・削除されていないことを確認する。
- **期待する結果**:
  - Neon DB上に `ai_v2_conversations` と `ai_v2_turns` の2テーブルおよび主キー・外部キー・CHECK制約・インデックスがエラーなく作成されていること。
- **次へ進む条件**:
  - `\dt` または Neon コンソールの Tables 一覧で2テーブルの列定義と制約が確認できること。

---

#### `TASK-V2-05`: V2保護ミドルウェア（公開環境停止・16 KiB制限）実装
- **対応REQ / DES**: `REQ-V2-11`, `REQ-V2-14` / `DES-V2-02`, `DES-V2-03`
- **変更ファイル / 確認先**:
  - 新規作成: `src/apps/ai/v2/aiV2Guard.ts`
- **具体的な操作**:
  1. `aiV2Guard.ts` を作成し、以下の2つのミドルウェアおよびエラーハンドラーを実装する。
     - **公開環境停止ミドルウェア**: `NODE_ENV === 'production'`、`VERCEL === '1'`、`VERCEL_ENV === 'production'`、`DISABLE_AI_V2 === 'true'` のいずれかに該当する場合、後続処理を呼ばず HTTP `503 Service Unavailable`（`code: 'V2_API_DISABLED'`）をJSONで返却する。
     - **JSONサイズ制限ミドルウェア**: V2 API専用の `express.json({ limit: '16kb' })` を定義し、`entity.too.large` エラー発生時に HTTP `413 Payload Too Large`（`code: 'PAYLOAD_TOO_LARGE'`）をJSONで返却するエラーハンドラーを併設する。
- **期待する結果**:
  - TypeScript の型チェックエラーがなく、公開環境判定と16 KiB制限のロジックが独立したミドルウェアとして定義されていること。
- **次へ進む条件**:
  - `aiV2Guard.ts` の保存およびコンパイルチェックに問題がないこと。

---

#### `TASK-V2-06`: 会話作成・一覧・履歴取得APIの実装とマウント
- **対応REQ / DES**: `REQ-V2-01`, `REQ-V2-02`, `REQ-V2-03`, `REQ-V2-09` / `DES-V2-04`, `DES-V2-05`
- **変更ファイル / 確認先**:
  - 新規作成: `src/apps/ai/v2/aiV2Repository.ts`
  - 新規作成: `src/apps/ai/v2/aiV2Service.ts`
  - 新規作成: `src/apps/ai/v2/aiV2Controller.ts`
  - 新規作成: `src/apps/ai/v2/aiV2ApiRouter.ts`
  - 既存編集: `index.ts`（`app.use('/api/ai/v2', aiV2ApiRouter)` の追加のみ）
- **具体的な操作**:
  1. `aiV2Repository.ts` に以下のDB操作メソッドを実装する（すべてパラメータ化クエリ `$1, $2...` を使用）。
     - `findAllConversations()`: `ORDER BY updated_at DESC, id DESC` で全会話一覧を取得
     - `createConversation(title)`: `INSERT INTO ai_v2_conversations` で新規作成し作成した行を返却
     - `findConversationById(id)`: `WHERE id = $1` で会話の存在確認および基本情報取得
     - `findRecentTurnsForDisplay(conversationId, 20)`: `WHERE conversation_id = $1 ORDER BY id DESC LIMIT 20` で最新20往復を取得後、古い順（`id ASC`）に並べ替えて返却
  2. `aiV2Service.ts` に会話一覧取得・新規会話作成・指定会話の履歴取得（存在しない場合は404用カスタムエラーを送出）を実装する。
  3. `aiV2Controller.ts` に Unicodeコードポイントカウント関数（`Array.from(text).length`）を用いた会話名バリデーション（前後空白除去後 1〜50コードポイント）および `:id` の正の整数バリデーションを実装する。
  4. `aiV2ApiRouter.ts` に以下の3エンドポイントを定義し、`aiV2Guard.ts` のミドルウェアを先頭に適用する。
     - `GET /conversations`
     - `POST /conversations`
     - `GET /conversations/:id/turns`
  5. `index.ts` に `app.use('/api/ai/v2', aiV2ApiRouter)` をマウントする（既存のV1ルート・TOP・DBチェックは一切変更しない）。
- **期待する結果**:
  - サーバー起動時にコンパイル・実行エラーが発生せず、3つのAPIエンドポイントが待ち受け状態になること。
- **次へ進む条件**:
  - `npm run dev` でサーバーが正常起動すること。

---

#### `TASK-V2-07`: Phase 2 単体疎通確認（会話作成・一覧・履歴APIの `curl` 検証）
- **対応REQ / DES**: `REQ-V2-01`, `REQ-V2-02`, `REQ-V2-03`, `REQ-V2-09`, `REQ-V2-11` / `DES-V2-03`, `DES-V2-05`
- **変更ファイル / 確認先**:
  - 確認先: ターミナル（`curl` コマンド等）および Neon DB
- **具体的な操作**:
  1. `POST http://localhost:3000/api/ai/v2/conversations` へ架空の会話名（例: `{"title": "  架空テスト会話1  "}`）を送信し、HTTP `201` とトリミング済みの会話オブジェクトが返ることを確認する。
  2. `GET http://localhost:3000/api/ai/v2/conversations` を実行し、HTTP `200` で作成した会話一覧が取得できることを確認する。
  3. `GET http://localhost:3000/api/ai/v2/conversations/1/turns`（作成したID）を実行し、HTTP `200` で会話情報と空の `turns: []` が返ることを確認する。
  4. 異常系として、空白のみの会話名（`400`）、51コードポイントの会話名（`400`）、存在しない会話ID（`404`）、不正ID `abc`（`400`）、16 KiB超のJSONボディ（`413`）がそれぞれ期待通りのステータスで拒否されることを確認する。
- **期待する結果**:
  - 正常系は `201` / `200`、異常系は `400` / `404` / `413` が設計書通りに返却されること。
- **次へ進む条件**:
  - Phase 2 の全APIの正常系・異常系確認が完了していること。

---

### Phase 3: 文脈付き送信と保存

---

#### `TASK-V2-08`: 文脈付き質問送信と1往復保存処理の実装
- **対応REQ / DES**: `REQ-V2-04`, `REQ-V2-05`, `REQ-V2-06`, `REQ-V2-07`, `REQ-V2-10` / `DES-V2-04`, `DES-V2-06`, `DES-V2-08`
- **変更ファイル / 確認先**:
  - 編集: `src/apps/ai/v2/aiV2Repository.ts`
  - 編集: `src/apps/ai/v2/aiV2Service.ts`
  - 編集: `src/apps/ai/v2/aiV2Controller.ts`
  - 編集: `src/apps/ai/v2/aiV2ApiRouter.ts`
- **具体的な操作**:
  1. `aiV2Repository.ts` に以下のメソッドを追加する。
     - `findRecentTurnsForContext(conversationId, 5)`: `WHERE conversation_id = $1 ORDER BY id DESC LIMIT 5` で最新5往復を取得し、古い順（`id ASC`）に並べ替えて返却する。
     - `saveTurnWithTransaction({ conversationId, question, answer, model })`: `pool.connect()` でクライアントを取得し、`BEGIN` → `INSERT INTO ai_v2_turns` → `UPDATE ai_v2_conversations SET updated_at = CURRENT_TIMESTAMP` → `COMMIT` を実行する（例外時は `ROLLBACK` して接続解放）。
  2. `aiV2Service.ts` に `askInConversation(conversationId, trimmedQuestion)` を実装し、設計書（`DES-V2-06`）の厳密な順序で処理を実行する。
     - **Step 1**: 会話の存在確認（`findConversationById(conversationId)`。未存在なら `404` エラー送出）
     - **Step 2**: 同じ会話の最新5往復（古い順）を取得
     - **Step 3**: 過去の質問を `{ role: 'user', parts: [{ text }] }`、過去の回答を `{ role: 'model', parts: [{ text }] }` として並べ、最後に今回の質問を `{ role: 'user', parts: [{ text: trimmedQuestion }] }` として配列末尾に追加（初回は今回の質問のみ1要素）
     - **Step 4**: `@google/genai` SDK で Gemini API を呼び出し、回答テキストを取得（失敗時はDB保存へ進まずエラー送出）
     - **Step 5**: `saveTurnWithTransaction` で1往復を保存（失敗時はエラー送出）
     - **Step 6**: 保存された1往復データを返却
  3. `aiV2Controller.ts` に質問文の Unicodeコードポイントバリデーション（前後空白除去後 1〜2,000コードポイント）と、成功時の HTTP `201 Created` 返却を実装する。
  4. `aiV2ApiRouter.ts` に `POST /conversations/:id/turns` を登録する。
- **期待する結果**:
  - 設計書通りの6段階順序で文脈組み立て・API呼び出し・トランザクション保存・`201` 返却が実装されていること。
- **次へ進む条件**:
  - TypeScript のビルド・開発サーバー起動でエラーがないこと。

---

#### `TASK-V2-09`: Phase 3 単体疎通確認（文脈継続・初回送信・1往復保存・異常系 `curl` 検証）
- **対応REQ / DES**: `REQ-V2-04`, `REQ-V2-05`, `REQ-V2-06`, `REQ-V2-07`, `REQ-V2-10` / `DES-V2-06`, `DES-V2-08`
- **変更ファイル / 確認先**:
  - 確認先: ターミナル（`curl` コマンド等）および Neon DB（`ai_v2_turns` テーブル）
- **具体的な操作**:
  1. 新規会話（会話A）を作成し、1回目の質問（例: 「架空のプロジェクトコードは『ALPHA-99』です。覚えてください。」）を `POST /api/ai/v2/conversations/:id/turns` へ送信し、`201 Created` が返ることと Neon DB の `ai_v2_turns` に1行保存されることを確認する。
  2. 同じ会話Aに対し2回目の質問（「先ほど伝えたプロジェクトコードは何ですか？」）を送信し、前のやり取りを踏まえた回答（「ALPHA-99」）が返り、`201` で保存されることを確認する。
  3. 別の新規会話（会話B）を作成し、「先ほど伝えたプロジェクトコードは何ですか？」と質問して、会話Aの文脈が混入していないことを確認する。
  4. 異常系として、2,001コードポイントの質問（`400`）、空白のみの質問（`400`）、存在しない会話IDへの送信（`404`）を実行し、DBに不完全なレコードが保存されないことを確認する。
- **期待する結果**:
  - 同一会話の文脈継続、別会話との分離、`201` 返却、DB保存整合性がAPI単体レベルで確認できること。
- **次へ進む条件**:
  - API単体での文脈継続・保存・バリデーションがすべて正常に動作していること。

---

### Phase 4: 画面

---

#### `TASK-V2-10`: V2画面テンプレート（`views/ai/v2.ejs`）および画面ルーター実装
- **対応REQ / DES**: `REQ-V2-01`, `REQ-V2-02`, `REQ-V2-03`, `REQ-V2-13` / `DES-V2-01`, `DES-V2-07`
- **変更ファイル / 確認先**:
  - 新規作成: `src/apps/ai/v2/aiV2PageRouter.ts`
  - 新規作成: `views/ai/v2.ejs`
  - 既存編集: `index.ts`（`app.use('/ai/v2', aiV2PageRouter)` の追加のみ）
- **具体的な操作**:
  1. `aiV2PageRouter.ts` を作成し、`GET /`（マウント先 `/ai/v2` および `/ai/v2/`）で `views/ai/v2.ejs` をレンダリングするルートを定義する。
  2. `views/ai/v2.ejs` を作成し、設計書（`DES-V2-07`）に基づき以下のUI要素を配置する。
     - ヘッダー: タイトル、V1画面（`/ai`）へのリンク、TOP画面（`/`）へのリンク
     - 左ペイン: 新規会話作成フォーム（会話名入力欄・コードポイント数カウンター `0 / 50`・作成ボタン）、保存済み会話一覧コンテナ
     - 右ペイン: 選択中の会話タイトル表示、往復履歴表示エリア（最新20往復を古い順に表示）、エラー表示エリア、ローディング表示エリア、質問入力フォーム（質問入力欄・コードポイント数カウンター `0 / 2,000`・送信ボタン）
  3. `index.ts` に `app.use('/ai/v2', aiV2PageRouter)` をマウントする。
- **期待する結果**:
  - ブラウザで `http://localhost:3000/ai/v2/` にアクセスすると V2 画面が表示され、`/ai` や `/` へのリンク遷移も正常に動作すること。
- **次へ進む条件**:
  - HTML/CSS のレイアウト崩れがなく、画面要素が正しく描画されること。

---

#### `TASK-V2-11`: V2クライアントスクリプト（`public/ai/v2.js`）実装
- **対応REQ / DES**: `REQ-V2-01`, `REQ-V2-02`, `REQ-V2-03`, `REQ-V2-08`, `REQ-V2-09`, `REQ-V2-10` / `DES-V2-07`, `DES-V2-08`
- **変更ファイル / 確認先**:
  - 新規作成: `public/ai/v2.js`
- **具体的な操作**:
  1. `public/ai/v2.js` を作成し、以下のフロントエンド制御を実装する。
     - **会話一覧取得と再読み込み復元**: 初期表示時に `GET /api/ai/v2/conversations` を実行し一覧を描画する。URLクエリ（`?conversationId=...`）または Web Storage に保存された選択会話IDがあれば、`GET /api/ai/v2/conversations/:id/turns` を呼び出して履歴を復元・表示する。
     - **会話作成・切替**: 新規会話作成成功時に一覧を再取得（または先頭追加）し、作成した会話を選択状態にする。一覧クリック時は対象会話の最新20往復を取得し古い順（上から下）に描画する。
     - **コードポイント計測**: `Array.from(input.value).length` を用いて会話名（50上限）と質問文（2,000上限）の文字数をリアルタイム表示・検証する。
     - **XSS防止**: 会話名・質問・回答の描画にはすべて `textContent` を使用し、`innerHTML` は使わない。
     - **失敗時の入力保持と自動再送禁止**: 送信中はボタン・入力欄を `disabled` にし、エラー発生時は `finally` で操作ロックを解除した上で**入力テキストを消去せず保持**し、エラーメッセージを表示する。自動リトライ（再送ループ等）は一切実装しない。
- **期待する結果**:
  - 画面上から会話作成・一覧切替・連続質問・再読み込み後の再開が一通り操作でき、エラー時も入力内容が消えず再操作可能になること。
- **次へ進む条件**:
  - ブラウザの開発者ツール（Console / Network）に未処理のJSエラーが出ていないこと。

---

### Phase 5: テストと提出

---

#### `TASK-V2-12`: 総合テスト実施および実測・判定結果の記録
- **対応REQ / DES**: `REQ-V2-01` 〜 `REQ-V2-15` / `DES-V2-01` 〜 `DES-V2-08`
- **変更ファイル / 確認先**:
  - 確認先: ローカル環境（ブラウザ・開発者ツール Network タブ・Neon DB）
  - 記録先: 本ドキュメント第4章「総合テスト実施・実測記録表」
- **具体的な操作**:
  1. 第4章のテストケース（`TEST-V2-01` 〜 `TEST-V2-15`）を上から順に実行し、実測結果（HTTPステータス、画面挙動、DB状態）と合否判定（`OK` / `NG`）を記録欄へ記入する。
  2. テスト入力にはすべて架空の内容を使用し、個人情報を入力しない。
  3. `NG` となった項目がある場合は該当タスクへ戻って修正し、再テストを実施して全項目 `OK` とする。
- **期待する結果**:
  - 全15項目のテストケースが `OK` となり、実測値がすべて記録されていること。
- **次へ進む条件**:
  - 全テストケースの判定が `OK` であること。

---

#### `TASK-V2-13`: V2 API停止状態確認・成果物整理・Gitコミットおよび提出
- **対応REQ / DES**: `REQ-V2-13`, `REQ-V2-14`, `REQ-V2-15` / `DES-V2-01`, `DES-V2-02`
- **変更ファイル / 確認先**:
  - 確認先: `git status`, `git diff`, 公開環境（デプロイ先URLがある場合）
- **具体的な操作**:
  1. 公開環境（Vercel等）へデプロイする場合、または公開環境相当（`NODE_ENV=production` 等）で動作確認する場合、`/api/ai/v2/*` が停止状態（`503` 応答）となり、V1（`/ai`）およびTOP（`/`）・TODO機能のみ稼働していることを確認する。
  2. `git status` および `git diff` を確認し、`.env` や機密情報・不要な一時ファイルがステージングに含まれていないことを確認する。
  3. `docs/ai/v2/` 配下のドキュメント（`requirements.md`, `design.md`, `implementation-plan.md`）およびV2実装ファイルをコミットし、授業指定の提出方法（GitHubプッシュ・プルリクエスト・課題提出フォーム等）に従って提出する。
- **期待する結果**:
  - 公開環境でのV2 API停止とV1維持が確認され、クリーンな状態で提出が完了していること。
- **次へ進む条件**:
  - 提出チェックリストの全項目が完了していること。

---

## 4. 総合テスト実施・実測記録表（学生記入欄）

> **記入ルール**: 実装完了後、各テストケースを実行し、「実施日」「実測結果（確認したステータスコード・画面表示・DB状態）」「判定（OK / NG）」を学生本人が記録すること。

- **テスト実施者氏名**: （記入欄）
- **実施環境**: ローカル環境（OS / ブラウザ / Node.jsバージョンを記入）
- **使用モデル**: （記入欄）

| テストID | テスト観点 | 確認手順・入力条件（架空データを使用） | 期待する結果 | 実測結果（学生記入欄） | 判定 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`TEST-V2-01`** | **会話新規作成と文字数境界（正常系）** | 1. 会話名 `  架空プロジェクトA  ` を作成。<br>2. 絵文字を含む50 Unicodeコードポイントの会話名を作成。 | ・前後空白が除去されて保存され、一覧に追加・選択される。<br>・50コードポイントの会話名も `201` で作成成功する。 | | |
| **`TEST-V2-02`** | **会話名バリデーション（異常系）** | 1. 空白のみの会話名で作成を実行。<br>2. 51 Unicodeコードポイントの会話名で作成を実行。 | ・いずれも `400 Bad Request` となりDBに保存されない。<br>・エラーメッセージが表示され、入力欄の文字列が保持される。 | | |
| **`TEST-V2-03`** | **新規会話の初回質問送信** | 新規作成した会話（履歴0件）で「架空の都市『ネオ東京』の人口設定を3案出して」を送信。 | ・今回の質問のみがGeminiへ渡され、回答取得とDB保存後に `201 Created` が返る。<br>・画面に1往復目が表示される。 | | |
| **`TEST-V2-04`** | **同じ会話での追加質問（文脈継続）** | `TEST-V2-03` と同じ会話で「その中の2案目を詳しく説明して」と追加質問を送信。 | ・保存済み履歴を踏まえた回答（2案目の詳細）が返り、画面に2往復目として追記表示される。 | | |
| **`TEST-V2-05`** | **別会話への文脈混入防止** | 別の新規会話（会話B）を作成・選択し、「先ほど挙げた2案目を詳しく説明して」と質問を送信。 | ・会話Aの履歴が画面に表示されず、Geminiの回答にも会話Aの内容（ネオ東京等）が一切混入しない。 | | |
| **`TEST-V2-06`** | **履歴件数上限の区別（表示20往復 vs AI送信5往復）** | 1つの会話に21往復以上のやり取りを蓄積し、表示件数と6往復目以降の文脈参照を確認する。 | ・画面には最新20往復のみが古い順（上から下へ時系列昇順）に表示される。<br>・AIへは最新5往復＋今回質問のみが渡される。 | | |
| **`TEST-V2-07`** | **再読み込み後の会話再開** | 複数往復保存した会話を選択した状態でブラウザを再読み込み（F5）し、会話を選んで追加質問を送信。 | ・再読み込み後も会話一覧と履歴（最新20往復・古い順）が復元され、続けて文脈付き質問ができる。 | | |
| **`TEST-V2-08`** | **質問文バリデーション（2,000コードポイント境界）** | 1. 2,000 Unicodeコードポイントの質問を送信。<br>2. 2,001 Unicodeコードポイントおよび空白のみの質問を送信。 | ・2,000コードポイントは `201` で成功。<br>・2,001コードポイントおよび空白のみは `400` でエラー表示され、入力欄の文字が保持される。 | | |
| **`TEST-V2-09`** | **JSONボディ上限（16 KiB超過）** | `curl` 等で 16 KiB（16,385バイト以上）のJSON本文を `POST /api/ai/v2/conversations` へ送信。 | ・Gemini呼び出しやDB処理へ進まず、`413 Payload Too Large` が返却される。 | | |
| **`TEST-V2-10`** | **不正IDまたは存在しないIDの指定** | 1. `GET /api/ai/v2/conversations/abc/turns`（不正形式）を実行。<br>2. `POST /api/ai/v2/conversations/999999/turns`（存在しないID）を実行。 | ・不正形式は `400 Bad Request`、存在しないIDは `404 Not Found` が返り、DB保存やGemini呼び出しは行われない。 | | |
| **`TEST-V2-11`** | **AI失敗時の挙動（入力保持・自動再送なし）** | 一時的に `.env` の `AI_API_KEY` を無効値にしてローカルサーバーを再起動し、画面から質問を送信。 | ・エラーメッセージが表示され、入力欄の質問文が消えずに残る。<br>・送信ボタンが再操作可能になり、Networkタブで自動再送が発生していないこと（1回のみ送信）。<br>・DBに不完全レコードが残らないこと。 | | |
| **`TEST-V2-12`** | **DB保存失敗時の挙動（ロールバック・201非返却）** | DB保存処理でエラーが発生する状態（または存在しないFK・DB切断シミュレーション）で質問を送信。 | ・トランザクションがロールバックされ、`201` は返却されない。<br>・画面にエラーが表示され、入力文が保持され、自動再送されない。 | | |
| **`TEST-V2-13`** | **V1機能への影響確認（非干渉）** | V1画面（`GET /ai`）を開き、質問送信・回答表示および従来の履歴動作を確認する。 | ・V2導入前と変わらずV1が正常に動作する。 | | |
| **`TEST-V2-14`** | **TOP・TODO機能への影響確認（非干渉）** | TOP画面（`GET /`）、DBチェック（`GET /api/db-check`）、および既存TODO機能（実装済みの場合）を操作する。 | ・すべての既存ページ・APIがエラーなく正常動作する。 | | |
| **`TEST-V2-15`** | **公開環境設定時のV2 API停止動作** | `NODE_ENV=production`（または公開環境相当フラグ）を設定して起動し、`/api/ai/v2/conversations` へアクセスする。 | ・V2 APIが `503 Service Unavailable`（停止応答）を返し、DB操作やGemini呼び出しが遮断される。<br>・同時にV1およびTOPは正常稼働している。 | | |

---

## 5. 提出前最終チェックリスト

- [ ] `docs/ai/v2/requirements.md`、`docs/ai/v2/design.md`、`docs/ai/v2/implementation-plan.md` が所定のパスに保存されている。
- [ ] V1のファイル群（`aiRouter.ts`, `aiController.ts`, `aiService.ts`, `views/ai/index.ejs`, `public/ai/ai.js`）およびTOP・TODO機能が破壊されていない。
- [ ] 第4章の総合テスト結果記録表（`TEST-V2-01` 〜 `TEST-V2-15`）の「実測結果」「判定」欄がすべて記入済みである。
- [ ] テスト・DBに投入したデータに個人情報や機密情報が含まれておらず、架空データのみで構成されている。
- [ ] 公開環境（Vercel等）において V2 API が停止状態に設定されている。

```