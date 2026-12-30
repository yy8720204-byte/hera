import { useStore } from '@nanostores/react';
import { memo, useEffect, useRef } from 'react';
import type { AgentLogEntry } from '~/lib/runtime/action-runner';
import { workbenchStore } from '~/lib/stores/workbench';
import { classNames } from '~/utils/classNames';

const TYPE_STYLES: Record<AgentLogEntry['type'], { icon: string; text: string; label: string }> = {
  command: { icon: 'i-ph:terminal', text: 'text-cyan-300', label: 'cmd' },
  output: { icon: 'i-ph:caret-right', text: 'text-hera-elements-textSecondary', label: 'out' },
  error: { icon: 'i-ph:warning', text: 'text-red-300', label: 'err' },
  info: { icon: 'i-ph:info', text: 'text-hera-elements-textTertiary', label: 'info' },
  file: { icon: 'i-ph:file', text: 'text-green-300', label: 'file' },
  tool: { icon: 'i-ph:wrench', text: 'text-violet-300', label: 'tool' },
};

function formatTime(timestamp: number): string {
  const date = new Date(timestamp);

  return date.toLocaleTimeString(undefined, { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export const AgentLog = memo(() => {
  const logs = useStore(workbenchStore.agentLogs);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = scrollRef.current;

    if (node) {
      node.scrollTop = node.scrollHeight;
    }
  }, [logs.length]);

  if (logs.length === 0) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-2 text-hera-elements-textTertiary text-xs p-6 text-center">
        <div className="i-ph:list-checks text-2xl" />
        <div>No agent activity yet. Commands, file operations and tool results will appear here as Hera works.</div>
      </div>
    );
  }

  return (
    <div
      ref={scrollRef}
      className="h-full overflow-y-auto bg-hera-elements-terminals-background font-mono text-xs leading-relaxed px-3 py-2"
    >
      {logs.map((entry) => {
        const style = TYPE_STYLES[entry.type] || TYPE_STYLES.info;

        return (
          <div key={entry.id} className="flex items-start gap-2 py-0.5">
            <span className="shrink-0 text-hera-elements-textTertiary tabular-nums select-none">
              {formatTime(entry.createdAt)}
            </span>
            <span className={classNames('shrink-0 mt-0.5', style.icon, style.text)} />
            <span className="shrink-0 uppercase text-[10px] tracking-wider text-hera-elements-textTertiary w-9 pt-0.5">
              {style.label}
            </span>
            <span className={classNames('whitespace-pre-wrap break-words min-w-0 flex-1', style.text)}>
              {entry.text}
            </span>
          </div>
        );
      })}
    </div>
  );
});
