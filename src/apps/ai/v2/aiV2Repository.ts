import { pool } from '../../../../db';

export interface ConversationRow {
  id: number;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface TurnRow {
  id: number;
  conversationId: number;
  question: string;
  answer: string;
  model: string;
  createdAt: string;
}

export const aiV2Repository = {
  async findAllConversations(): Promise<ConversationRow[]> {
    const result = await pool.query(
      `SELECT id, title, created_at, updated_at
       FROM ai_v2_conversations
       ORDER BY updated_at DESC, id DESC`
    );
    return result.rows.map((row) => ({
      id: Number(row.id),
      title: row.title,
      createdAt: new Date(row.created_at).toISOString(),
      updatedAt: new Date(row.updated_at).toISOString(),
    }));
  },

  async createConversation(title: string): Promise<ConversationRow> {
    const result = await pool.query(
      `INSERT INTO ai_v2_conversations (title)
       VALUES ($1)
       RETURNING id, title, created_at, updated_at`,
      [title]
    );
    const row = result.rows[0];
    return {
      id: Number(row.id),
      title: row.title,
      createdAt: new Date(row.created_at).toISOString(),
      updatedAt: new Date(row.updated_at).toISOString(),
    };
  },

  async findConversationById(id: number): Promise<ConversationRow | null> {
    const result = await pool.query(
      `SELECT id, title, created_at, updated_at
       FROM ai_v2_conversations
       WHERE id = $1`,
      [id]
    );
    if (result.rowCount === 0) {
      return null;
    }
    const row = result.rows[0];
    return {
      id: Number(row.id),
      title: row.title,
      createdAt: new Date(row.created_at).toISOString(),
      updatedAt: new Date(row.updated_at).toISOString(),
    };
  },

  async findRecentTurnsForDisplay(conversationId: number, limit = 20): Promise<TurnRow[]> {
    const result = await pool.query(
      `SELECT id, conversation_id, question, answer, model, created_at
       FROM (
         SELECT id, conversation_id, question, answer, model, created_at
         FROM ai_v2_turns
         WHERE conversation_id = $1
         ORDER BY id DESC
         LIMIT $2
       ) sub
       ORDER BY id ASC`,
      [conversationId, limit]
    );
    return result.rows.map((row) => ({
      id: Number(row.id),
      conversationId: Number(row.conversation_id),
      question: row.question,
      answer: row.answer,
      model: row.model,
      createdAt: new Date(row.created_at).toISOString(),
    }));
  },

  async findRecentTurnsForContext(
    conversationId: number,
    limit = 5
  ): Promise<Array<{ id: number; question: string; answer: string }>> {
    const result = await pool.query(
      `SELECT id, question, answer
       FROM (
         SELECT id, question, answer
         FROM ai_v2_turns
         WHERE conversation_id = $1
         ORDER BY id DESC
         LIMIT $2
       ) sub
       ORDER BY id ASC`,
      [conversationId, limit]
    );
    return result.rows.map((row) => ({
      id: Number(row.id),
      question: row.question,
      answer: row.answer,
    }));
  },

  async saveTurnWithTransaction(params: {
    conversationId: number;
    question: string;
    answer: string;
    model: string;
  }): Promise<TurnRow> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const insertResult = await client.query(
        `INSERT INTO ai_v2_turns (conversation_id, question, answer, model)
         VALUES ($1, $2, $3, $4)
         RETURNING id, conversation_id, question, answer, model, created_at`,
        [params.conversationId, params.question, params.answer, params.model]
      );

      await client.query(
        `UPDATE ai_v2_conversations
         SET updated_at = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [params.conversationId]
      );

      await client.query('COMMIT');

      const row = insertResult.rows[0];
      return {
        id: Number(row.id),
        conversationId: Number(row.conversation_id),
        question: row.question,
        answer: row.answer,
        model: row.model,
        createdAt: new Date(row.created_at).toISOString(),
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },
};
