// @vitest-environment jsdom
// T21: usePipeline (ADR-003 3.3, D-31). `fetch` is stubbed only for our own step endpoints, with bodies captured from the
// real dev server (tests/fixtures/api/step-*.json, case-*.json). No model call is replaced.
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePipeline } from '@/components/pipeline-runner/usePipeline';
import type { CaseViewData, StepView } from '@/components/case-view/types';
import pending from '../../../fixtures/api/case-pending.json';
import stepsDone from '../../../fixtures/api/case-steps-done.json';
import imageOk from '../../../fixtures/api/step-image-analysis-ok.json';
import orderError from '../../../fixtures/api/step-order-error.json';
import skipOk from '../../../fixtures/api/step-skip-ok.json';

const base = pending.body as unknown as CaseViewData;
const steps = (...s: [string, string][]): StepView[] => s.map(([step, status]) => ({ step, status, attempts: 0 }) as StepView);

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const calls = (f: ReturnType<typeof vi.fn>) => f.mock.calls.map((c) => `${(c[1] as RequestInit | undefined)?.method ?? 'GET'} ${c[0]}`);

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setup(initial: StepView[], extra: Partial<Parameters<typeof usePipeline>[0]> = {}) {
  const onChange = vi.fn(async () => {});
  const startAgent = vi.fn();
  const hook = renderHook(
    (props: { steps: StepView[] }) =>
      usePipeline({ caseId: base.case.id, steps: props.steps, closed: false, onChange, startAgent, agentActive: false, agentError: null, ...extra }),
    { initialProps: { steps: initial } },
  );
  return { ...hook, onChange, startAgent };
}

const id = base.case.id;

describe('usePipeline', () => {
  it('runs the first pending AI step and refreshes the case afterwards', async () => {
    fetchMock.mockResolvedValue(json(imageOk.body));
    const { onChange } = setup(steps(['image_analysis', 'pending'], ['jev', 'pending'], ['agent', 'pending']));
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
    expect(calls(fetchMock)).toEqual([`POST /api/cases/${id}/steps/image_analysis`]);
  });

  it('resumes from the stored state: finished steps are not run again', async () => {
    fetchMock.mockResolvedValue(json({ step: 'jev', status: 'done' }));
    const { onChange } = setup(steps(['image_analysis', 'done'], ['jev', 'pending'], ['agent', 'pending']));
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(calls(fetchMock)).toEqual([`POST /api/cases/${id}/steps/jev`]);
  });

  it('starts the first message once jev is done or skipped and the agent is pending', async () => {
    const { startAgent, rerender } = setup(steps(['image_analysis', 'done'], ['jev', 'skipped'], ['agent', 'pending']));
    await waitFor(() => expect(startAgent).toHaveBeenCalledTimes(1));
    rerender({ steps: steps(['image_analysis', 'done'], ['jev', 'skipped'], ['agent', 'pending']) });
    expect(startAgent).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('pauses on a failed step without retrying on its own', async () => {
    fetchMock.mockResolvedValue(json(orderError.body, 409));
    const { result, onChange } = setup(steps(['image_analysis', 'pending'], ['jev', 'pending'], ['agent', 'pending']));
    await waitFor(() => expect(result.current.rows.image_analysis.status).toBe('failed'));
    expect(result.current.rows.image_analysis.error).toEqual({ code: 'STEP_ORDER', message: orderError.body.error.message });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalled();
  });

  it('turns a network error into a failed step', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    const { result } = setup(steps(['image_analysis', 'pending'], ['jev', 'pending'], ['agent', 'pending']));
    await waitFor(() => expect(result.current.rows.image_analysis.status).toBe('failed'));
    expect(result.current.rows.image_analysis.error?.code).toBe('NETWORK_ERROR');
  });

  it('retry posts the step again and clears the failure', async () => {
    fetchMock.mockResolvedValueOnce(json(orderError.body, 409)).mockResolvedValueOnce(json(imageOk.body));
    const { result } = setup(steps(['image_analysis', 'pending'], ['jev', 'pending'], ['agent', 'pending']));
    await waitFor(() => expect(result.current.rows.image_analysis.status).toBe('failed'));
    await act(async () => {
      await result.current.retry('image_analysis');
    });
    expect(calls(fetchMock)).toEqual([`POST /api/cases/${id}/steps/image_analysis`, `POST /api/cases/${id}/steps/image_analysis`]);
    expect(result.current.rows.image_analysis.error).toBeUndefined();
  });

  it('skip calls the skip endpoint and refreshes the case', async () => {
    fetchMock.mockResolvedValueOnce(json(orderError.body, 409)).mockResolvedValueOnce(json(skipOk.body));
    const { result, onChange } = setup(steps(['image_analysis', 'pending'], ['jev', 'pending'], ['agent', 'pending']));
    await waitFor(() => expect(result.current.rows.image_analysis.status).toBe('failed'));
    onChange.mockClear();
    await act(async () => {
      await result.current.skip('image_analysis');
    });
    expect(calls(fetchMock).at(-1)).toBe(`POST /api/cases/${id}/steps/image_analysis/skip`);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('does nothing on a closed case', async () => {
    setup(steps(['image_analysis', 'pending'], ['jev', 'pending'], ['agent', 'pending']), { closed: true });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows the agent row as running while the first message streams and as failed on its error', () => {
    const done = (stepsDone.body as unknown as CaseViewData).steps;
    const running = setup(done, { agentActive: true });
    expect(running.result.current.rows.agent.status).toBe('running');
    const failed = setup(done, { agentError: { code: 'UPSTREAM_TIMEOUT', message: 'Krok Propozycja decyzji nie powiódł się: limit czasu' } });
    expect(failed.result.current.rows.agent.status).toBe('failed');
  });

  it('retrying the agent step restarts the first message instead of posting to the step endpoint', async () => {
    const done = (stepsDone.body as unknown as CaseViewData).steps;
    const { result, startAgent } = setup(done, { agentError: { code: 'X', message: 'm' } });
    await act(async () => {
      await result.current.retry('agent');
    });
    expect(startAgent).toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
