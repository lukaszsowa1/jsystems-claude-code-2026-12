import { withTransaction } from '../connection';
import { nowIso, toJson, type Db, type Row } from './shared';

export type MessageRole = 'user' | 'assistant' | 'system_event';
export interface NewMessage {
  id: string;
  role: MessageRole;
  parts: unknown[];
}
export interface StoredMessage extends NewMessage {
  caseId: number;
  seq: number;
  createdAt: string;
}

/** Idempotent on message id (re-save on stream end); never updates or deletes. */
export function appendMessages(db: Db, caseId: number, messages: NewMessage[]): void {
  withTransaction(db, () => {
    const exists = db.prepare('SELECT 1 FROM app_messages WHERE id = ?');
    const insert = db.prepare(
      `INSERT INTO app_messages (id, case_id, seq, role, parts, created_at)
       VALUES (?, ?, (SELECT COALESCE(MAX(seq), 0) + 1 FROM app_messages WHERE case_id = ?), ?, ?, ?)`,
    );
    for (const m of messages) {
      if (exists.get(m.id)) continue;
      insert.run(m.id, caseId, caseId, m.role, toJson(m.parts), nowIso());
    }
  });
}

export function listMessages(db: Db, caseId: number): StoredMessage[] {
  return (db.prepare('SELECT id, case_id, seq, role, parts, created_at FROM app_messages WHERE case_id = ? ORDER BY seq').all(caseId) as Row[]).map(
    (r) => ({
      id: r.id as string,
      caseId: r.case_id as number,
      seq: r.seq as number,
      role: r.role as MessageRole,
      parts: JSON.parse(r.parts as string) as unknown[],
      createdAt: r.created_at as string,
    }),
  );
}
