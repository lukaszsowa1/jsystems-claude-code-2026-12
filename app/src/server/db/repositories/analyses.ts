import { ImageAnalysisComplaintSchema, ImageAnalysisReturnSchema, type ImageAnalysis } from '@/domain/types';
import { nowIso, parseJson, toJson, type Db, type Row } from './shared';

export type ImageAnalysisRecord = ImageAnalysis & { id: number; modelId: string; createdAt: string };

export function insertImageAnalysis(db: Db, caseId: number, analysis: ImageAnalysis, modelId: string): number {
  const res = db
    .prepare('INSERT INTO app_image_analyses (case_id, kind, model_id, result, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(caseId, analysis.kind, modelId, toJson(analysis.result), nowIso());
  return Number(res.lastInsertRowid);
}

function toRecord(r: Row): ImageAnalysisRecord {
  const base = { id: r.id as number, modelId: r.model_id as string, createdAt: r.created_at as string };
  return r.kind === 'complaint'
    ? { kind: 'complaint', result: parseJson(ImageAnalysisComplaintSchema, r.result), ...base }
    : { kind: 'return', result: parseJson(ImageAnalysisReturnSchema, r.result), ...base };
}

export function listImageAnalyses(db: Db, caseId: number): ImageAnalysisRecord[] {
  return (db.prepare('SELECT * FROM app_image_analyses WHERE case_id = ? ORDER BY id').all(caseId) as Row[]).map(toRecord);
}

export function getLatestImageAnalysis(db: Db, caseId: number): ImageAnalysisRecord | null {
  const r = db.prepare('SELECT * FROM app_image_analyses WHERE case_id = ? ORDER BY id DESC LIMIT 1').get(caseId) as Row | undefined;
  return r ? toRecord(r) : null;
}
