// Review fixes 1, 4, 5, 6: closed or superseded turns persist nothing, one chat turn per case at a time.
// Real agent model (no model doubles); tests assert structure and persistence only.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as createCase } from '@/app/api/cases/route';
import { POST as chatRoute } from '@/app/api/cases/[id]/chat/route';
import { POST as decide } from '@/app/api/cases/[id]/decision/route';
import { POST as skipStep } from '@/app/api/cases/[id]/steps/[step]/skip/route';
import { closeCase, getCase, getFinalDecision, getSteps, listMessages, listProposals, setStep } from '@/server/db';
import { createCaseRequest, idContext, releaseDb, useFreshDb } from '../../helpers/api';
import { readChatResponse } from '../../helpers/ui-stream';

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const LONG = 240_000;
let db: DatabaseSync;
beforeAll(() => {
  process.env.MODEL_LEDGER_FILE ??= join(mkdtempSync(join(tmpdir(), 'hsd-ledger-')), 'ledger.jsonl');
  db = useFreshDb();
});
afterAll(() => releaseDb(db));

async function readyCase(): Promise<number> {
  const res = await createCase(createCaseRequest({ orderNumber: null, category: 'laptop', model: 'Nexon X15', purchaseDate: '2023-03-10' }));
  const id = ((await res.json()) as Json).caseId;
  for (const s of ['image_analysis', 'jev']) {
    const r = await skipStep(new Request(`http://localhost/x/${s}`, { method: 'POST' }), { params: Promise.resolve({ id: String(id), step: s }) });
    expect(r.status).toBe(200);
  }
  return id;
}
const chat = (id: number, body: unknown) =>
  chatRoute(
    new Request(`http://localhost/api/cases/${id}/chat`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    idContext(id),
  );
const userBody = (text: string) => ({ trigger: 'submit-message', message: { id: 'c1', role: 'user', parts: [{ type: 'text', text }] } });
const agentStep = (id: number) => getSteps(db, id).find((s) => s.step === 'agent')!;
const override = (id: number) =>
  decide(
    new Request(`http://localhost/api/cases/${id}/decision`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'override', decision: 'reject', reason: 'Gwarancja wygasła, decyzja ręczna' }),
    }),
    idContext(id),
  );

describe('turn finishing after the case was closed', () => {
  it(
    'persists nothing, leaves the decision intact and does not leave the agent step running',
    async () => {
      const id = await readyCase();
      const res = await chat(id, { trigger: 'initial-proposal' });
      expect(res.status).toBe(200);
      expect((await override(id)).status).toBe(200); // closed while the stream is not consumed yet
      await readChatResponse(res);
      expect(listMessages(db, id)).toHaveLength(0);
      expect(listProposals(db, id)).toHaveLength(0);
      expect(getCase(db, id)!.status).toBe('closed');
      expect(getFinalDecision(db, id)).toMatchObject({ decision: 'reject', source: 'human' });
      expect(agentStep(id)).toMatchObject({ status: 'failed', lastErrorCode: 'CASE_CLOSED' });
    },
    LONG,
  );
});

describe('turn finishing after the agent step was re-claimed', () => {
  it(
    'discards the late result and keeps the newer step state',
    async () => {
      const id = await readyCase();
      const res = await chat(id, { trigger: 'initial-proposal' });
      setStep(db, id, 'agent', { status: 'running' }); // attempts 2: a newer claim
      await readChatResponse(res);
      expect(listMessages(db, id)).toHaveLength(0);
      expect(listProposals(db, id)).toHaveLength(0);
      expect(agentStep(id)).toMatchObject({ status: 'running', attempts: 2 });
    },
    LONG,
  );
});

describe('concurrent chat turns', () => {
  it(
    'rejects a second turn while one streams (409 CHAT_BUSY), releases afterwards, stores the streamed versions',
    async () => {
      const id = await readyCase();
      const first = await readChatResponse(await chat(id, { trigger: 'initial-proposal' }));
      expect(first.errors).toEqual([]);

      const a = await chat(id, userBody('Dlaczego taka decyzja?'));
      expect(a.status).toBe(200);
      const busy = await chat(id, userBody('A druga wiadomość równolegle?'));
      expect(busy.status).toBe(409);
      const body = (await busy.json()) as Json;
      expect(body.error.code).toBe('CHAT_BUSY');
      expect(body.error.message).toBe('Asystent odpowiada na poprzednią wiadomość — poczekaj na zakończenie');
      const out = await readChatResponse(a);
      expect(out.errors).toEqual([]);
      const users = listMessages(db, id).filter((m) => m.role === 'user');
      expect(users).toHaveLength(1);

      for (const part of out.message!.parts.filter((p) => p.type === 'data-proposal')) {
        const streamed = (part as unknown as { data: { version: number } }).data.version;
        const stored = listProposals(db, id).find((p) => p.version === streamed);
        expect(stored?.messageId).toBe(out.message!.id);
      }

      const next = await chat(id, userBody('Dziękuję, to wszystko.'));
      expect(next.status).toBe(200); // lock released after the first turn ended
      expect((await readChatResponse(next)).errors).toEqual([]);

      // a chat turn that finishes after the case was closed stores nothing (review fix 1, chat kind)
      const messagesBefore = listMessages(db, id).length;
      const proposalsBefore = listProposals(db, id).length;
      const late = await chat(id, userBody('Jeszcze jedno pytanie, proszę o nową propozycję.'));
      expect(late.status).toBe(200);
      closeCase(db, id, { decision: 'accept', source: 'human', proposalId: null, overrideReason: 'powód testowy wystarczająco długi' });
      await readChatResponse(late);
      expect(listMessages(db, id)).toHaveLength(messagesBefore);
      expect(listProposals(db, id)).toHaveLength(proposalsBefore);
      expect(agentStep(id).status).toBe('done');
    },
    LONG,
  );
});
