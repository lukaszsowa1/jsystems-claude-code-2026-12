'use client';

// Client-side step orchestration (ADR-003 3.3, D-31): runs the pending AI steps in order, pauses on a failure,
// never retries by itself and resumes from the stored step states after a reload.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { StepName } from '@/domain/types';
import { t } from '@/lib/messages-pl';
import { readApiError, stepStatus, type StepFailure, type StepRows, type StepView } from '@/components/case-view/types';

const AI_STEPS: readonly StepName[] = ['image_analysis', 'jev', 'agent'];
const POLL_MS = 2000;

export interface UsePipelineOptions {
  caseId: number;
  /** Stored step states from the last GET /api/cases/{id}. */
  steps: StepView[];
  closed: boolean;
  /** Refetches the case (steps, panel data); resolves when the new state has been applied. */
  onChange: () => Promise<unknown> | void;
  /** Starts the first message (useInitialProposal). */
  startAgent: () => void;
  /** The first message is streaming in this tab. */
  agentActive: boolean;
  /** The first message failed in this tab. */
  agentError: StepFailure | null;
}

export function usePipeline({ caseId, steps, closed, onChange, startAgent, agentActive, agentError }: UsePipelineOptions) {
  const [running, setRunning] = useState<StepName | null>(null);
  const [failures, setFailures] = useState<Partial<Record<StepName, StepFailure>>>({});
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const agentRequested = useRef(false);
  /** Steps started automatically in this tab: an automatic start never repeats (a retry is always the user's choice). */
  const autoStarted = useRef(new Set<StepName>());

  const post = useCallback(
    async (step: StepName, suffix = ''): Promise<StepFailure | null> => {
      try {
        const res = await fetch(`/api/cases/${caseId}/steps/${step}${suffix}`, { method: 'POST' });
        return res.ok ? null : await readApiError(res);
      } catch {
        return { code: 'NETWORK_ERROR', message: '' };
      }
    },
    [caseId],
  );

  const run = useCallback(
    async (step: Exclude<StepName, 'agent'>) => {
      if (inFlight.current) return;
      inFlight.current = true;
      setRunning(step);
      setFailures((f) => ({ ...f, [step]: undefined }));
      try {
        const failure = await post(step);
        if (failure) setFailures((f) => ({ ...f, [step]: failure }));
        await onChange();
      } finally {
        inFlight.current = false;
        setRunning(null);
      }
    },
    [post, onChange],
  );

  const retry = useCallback(
    async (step: StepName) => {
      if (step === 'agent') {
        agentRequested.current = true;
        startAgent();
        return;
      }
      await run(step);
    },
    [run, startAgent],
  );

  const skip = useCallback(
    async (step: StepName) => {
      if (inFlight.current) return;
      inFlight.current = true;
      setBusy(true);
      try {
        const failure = await post(step, '/skip');
        if (failure) setFailures((f) => ({ ...f, [step]: failure }));
        else setFailures((f) => ({ ...f, [step]: undefined }));
        await onChange();
      } finally {
        inFlight.current = false;
        setBusy(false);
      }
    },
    [post, onChange],
  );

  // The first unsettled step decides what happens next.
  const next = AI_STEPS.find((s) => {
    const status = stepStatus(steps, s);
    return status !== 'done' && status !== 'skipped';
  });
  const nextStatus = next ? stepStatus(steps, next) : null;
  const paused = next ? Boolean(failures[next]) || (next === 'agent' && agentError !== null) : false;

  useEffect(() => {
    if (closed || !next || nextStatus !== 'pending' || paused || running || agentActive || inFlight.current) return;
    if (next === 'agent') {
      if (agentRequested.current) return;
      agentRequested.current = true;
      startAgent();
      return;
    }
    if (autoStarted.current.has(next)) return;
    autoStarted.current.add(next);
    void run(next);
  }, [closed, next, nextStatus, paused, running, agentActive, run, startAgent]);

  // A step stored as running that this tab is not driving (reload mid-step): wait for the server to settle it.
  const watching = !closed && nextStatus === 'running' && !running && !agentActive;
  useEffect(() => {
    if (!watching) return;
    const timer = setInterval(() => void onChange(), POLL_MS);
    return () => clearInterval(timer);
  }, [watching, onChange]);

  const rows = {} as StepRows;
  for (const s of AI_STEPS) {
    const stored = steps.find((x) => x.step === s);
    const local = s === 'agent' ? (agentError ?? failures[s]) : failures[s];
    if (running === s || (s === 'agent' && agentActive)) rows[s] = { status: 'running' };
    else if (local) rows[s] = { status: 'failed', error: local };
    else if (stored) rows[s] = { status: stored.status, ...(stored.error ? { error: stored.error } : {}) };
    else rows[s] = { status: 'pending' };
  }

  return { rows, busy, retry, skip, failureText: t.STEP_FAILED };
}
