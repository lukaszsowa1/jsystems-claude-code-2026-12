'use client';

// Client orchestrator of /cases/{id} (ADR-003 3.1, 3.3-3.5): processing view while the AI steps run, then chat + decision
// panel. The server is the source of truth: every change ends with a refetch of GET /api/cases/{id}.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CaseChat, toChatMessages, useCaseChat } from '@/components/case-chat/CaseChat';
import { useInitialProposal } from '@/components/case-chat/useInitialProposal';
import { ClosedBanner } from '@/components/decision-panel/ClosedBanner';
import { DecisionPanel } from '@/components/decision-panel/DecisionPanel';
import { ProcessingView } from '@/components/pipeline-runner/ProcessingView';
import { usePipeline } from '@/components/pipeline-runner/usePipeline';
import { Card } from '@/components/ui/Card';
import type { ChatUIMessage } from '@/lib/chat-types';
import { t } from '@/lib/messages-pl';
import { stepStatus, type CaseViewData } from './types';

export type { CaseViewData } from './types';

/** System notes written by the server (facts corrected, Jev re-run) are added to the chat as they appear. */
function withNewSystemNotes(current: ChatUIMessage[], data: CaseViewData): ChatUIMessage[] {
  const known = new Set(current.map((m) => m.id));
  const added = toChatMessages(data.messages.filter((m) => m.role === 'system_event' && !known.has(m.id)));
  return added.length === 0 ? current : [...current, ...added];
}

export function CaseView({ initial }: { initial: CaseViewData }) {
  const caseId = initial.case.id;
  const [data, setData] = useState(initial);
  const refreshRef = useRef<() => Promise<void>>(async () => {});

  const chat = useCaseChat({ caseId, initialMessages: useMemo(() => toChatMessages(initial.messages), [initial.messages]), onRefresh: () => void refreshRef.current() });
  const { setMessages } = chat;

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/cases/${caseId}`, { cache: 'no-store' });
      if (!res.ok) return;
      const fresh = (await res.json()) as CaseViewData;
      setData(fresh);
      setMessages((prev) => withNewSystemNotes(prev, fresh));
    } catch {
      // A failed refetch keeps the last known state; the next change retries it.
    }
  }, [caseId, setMessages]);
  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  const first = useInitialProposal({ caseId, setMessages, onFinished: () => void refresh() });

  const closed = data.case.status === 'closed';
  const agent = stepStatus(data.steps, 'agent');
  const pipeline = usePipeline({
    caseId,
    steps: data.steps,
    closed,
    onChange: refresh,
    startAgent: () => void first.start(),
    agentActive: first.status === 'streaming',
    agentError: first.status === 'error' ? first.error : null,
  });

  const storedIds = useMemo(() => new Set(data.messages.map((m) => m.id)), [data.messages]);

  const showCase = closed || first.status === 'streaming' || first.status === 'ready' || agent === 'done' || agent === 'skipped';
  if (!showCase) {
    return <ProcessingView rows={pipeline.rows} busy={pipeline.busy} onRetry={(s) => void pipeline.retry(s)} onSkip={(s) => void pipeline.skip(s)} />;
  }

  const status = chat.status === 'error' ? 'error' : chat.status;
  const send = (text: string) => {
    if (chat.status === 'error') chat.dropFailedTurn(storedIds);
    void chat.send(text);
  };

  return (
    <div className="flex flex-col gap-4 lg:h-[calc(100vh-136px)]">
      {data.finalDecision ? <ClosedBanner finalDecision={data.finalDecision} /> : null}
      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-3">
        <Card className="flex min-h-[480px] flex-col p-0! lg:col-span-2 lg:min-h-0">
          <header className="border-b border-border-default px-4 py-3">
            <h1 className="text-lg font-bold text-text-strong">
              {data.case.caseNumber} · {t.CASE_TYPE_LABELS[data.case.type]} · {data.case.facts.productName ?? data.case.form.model}
            </h1>
          </header>
          <div className="min-h-0 flex-1">
            <CaseChat
              messages={chat.messages}
              status={status}
              closed={closed}
              agentUnavailable={agent === 'skipped'}
              initialStreaming={first.status === 'streaming'}
              errorMessage={chat.errorMessage}
              onSend={send}
              onStop={() => void chat.stop()}
              onRetry={(text) => {
                chat.dropFailedTurn(storedIds);
                void chat.send(text);
              }}
            />
          </div>
        </Card>
        <div className="min-h-0 lg:col-span-1">
          <DecisionPanel data={data} agentUnavailable={agent === 'skipped'} onRefresh={refresh} />
        </div>
      </div>
    </div>
  );
}
