import type { MetaFunction } from '@remix-run/node';
import { useStore } from '@nanostores/react';
import type { Message } from 'ai';
import type { User } from 'firebase/auth';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from '@remix-run/react';
import { toast } from 'react-toastify';
import { ChatImpl } from '~/components/chat/Chat.client';
import { AppShell, RequireAuth } from '~/components/layout/AppShell';
import { Workbench } from '~/components/workbench/Workbench.client';
import { apiJson, getFreshIdToken } from '~/lib/auth';
import { HISTORY_MESSAGE_PREFIX } from '~/lib/hooks';
import { chatStore } from '~/lib/stores/chat';
import { workbenchStore } from '~/lib/stores/workbench';
import { classNames } from '~/utils/classNames';
import { createScopedLogger } from '~/utils/logger';
import { providerLabel, type ProjectRecord, type PublicProvider, type UserProfile } from '~/types/hera';

export const meta: MetaFunction = () => [{ title: 'Workspace — Hera AI' }];

const logger = createScopedLogger('Workspace');

const AGENT_FEEDBACK_PREFIX = '[HERA_AGENT_FEEDBACK]';

interface StoredMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  createdAt?: string;
}

interface StoredFile {
  path: string;
  content: string;
  isBinary?: boolean;
}

interface ModelSelection {
  providerId: string | null;
  model: string | null;
}

type SyncState = 'idle' | 'saving' | 'saved' | 'error';

function buildInitialMessages(stored: StoredMessage[]): Message[] {
  const cleaned = stored
    .filter((message) => message.role === 'user' || message.role === 'assistant')
    .map((m) => ({ ...m }));

  // Remove dangling auto-feedback prompts that never received an assistant reply (e.g. the tab was closed mid-run).
  while (
    cleaned.length > 0 &&
    cleaned[cleaned.length - 1].role === 'user' &&
    cleaned[cleaned.length - 1].content.startsWith(AGENT_FEEDBACK_PREFIX)
  ) {
    cleaned.pop();
  }

  return cleaned.map((message, index) => ({
    id: `${HISTORY_MESSAGE_PREFIX}${index}`,
    role: message.role as 'user' | 'assistant',
    content: message.content,
  }));
}

function WorkspaceContent({ user }: { user: User }) {
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialPrompt = searchParams.get('prompt') || undefined;
  const [project, setProject] = useState<ProjectRecord | null>(null);
  const [providers, setProviders] = useState<PublicProvider[]>([]);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [selection, setSelection] = useState<ModelSelection>({ providerId: null, model: null });
  const [initialMessages, setInitialMessages] = useState<Message[]>([]);
  const [initialFileCount, setInitialFileCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [syncState, setSyncState] = useState<SyncState>('idle');
  const [fileCount, setFileCount] = useState(0);
  const [loadKey, setLoadKey] = useState(0);
  const [mobilePane, setMobilePane] = useState<'chat' | 'code'>('chat');

  const showWorkbench = useStore(workbenchStore.showWorkbench);
  const chatState = useStore(chatStore);
  const chatStarted = chatState.started;

  const syncReadyRef = useRef(false);
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const syncChainRef = useRef<Promise<void>>(Promise.resolve());
  const messagesTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveChainRef = useRef<Promise<void>>(Promise.resolve());
  const projectIdRef = useRef<string | undefined>(id);
  projectIdRef.current = id;

  useEffect(() => {
    if (!id) {
      setError('Missing project id.');
      setLoading(false);

      return;
    }

    let cancelled = false;

    (async () => {
      setLoading(true);
      setError(null);
      setProject(null);
      setInitialMessages([]);
      syncReadyRef.current = false;

      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }

      try {
        // Make sure we have a fresh token before the burst of authenticated requests.
        await getFreshIdToken().catch(() => undefined);

        const [projectResponse, filesResponse, messagesResponse, providersResponse, meResponse] = await Promise.all([
          apiJson<{ project: ProjectRecord }>(`/api/projects/${id}`),
          apiJson<{ files: StoredFile[] }>(`/api/projects/${id}/files`),
          apiJson<{ messages: StoredMessage[] }>(`/api/projects/${id}/messages`),
          apiJson<{ providers: PublicProvider[]; defaults: { providerId: string | null; model: string | null } }>(
            '/api/providers',
          ),
          apiJson<{ profile: UserProfile }>('/api/me'),
        ]);

        if (cancelled) {
          return;
        }

        const loadedProject = projectResponse.project;
        const messages = buildInitialMessages(messagesResponse.messages);

        await workbenchStore.loadProjectIntoWorkspace(
          filesResponse.files.map((file) => ({
            path: file.path,
            content: file.content || '',
            isBinary: Boolean(file.isBinary),
          })),
        );

        if (cancelled) {
          return;
        }

        setProject(loadedProject);
        setProviders(providersResponse.providers);
        setProfile(meResponse.profile);
        setInitialMessages(messages);
        setInitialFileCount(filesResponse.files.length);
        setFileCount(filesResponse.files.length);
        setSelection({
          providerId:
            loadedProject.providerId ||
            meResponse.profile.defaultProviderId ||
            providersResponse.providers[0]?.id ||
            null,
          model: loadedProject.model || meResponse.profile.defaultModel || null,
        });
        workbenchStore.setShowWorkbench(filesResponse.files.length > 0 || messages.length > 0);
        setLoading(false);

        // Let the file watcher settle after writing restored files before enabling persistence.
        setTimeout(() => {
          if (!cancelled) {
            syncReadyRef.current = true;
          }
        }, 2500);
      } catch (err) {
        if (!cancelled) {
          const message = err instanceof Error ? err.message : 'Could not load the project.';
          const isIsolationError = /SharedArrayBuffer|crossOriginIsolated|postMessage.*Worker/i.test(message);
          const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

          setError(
            isIsolationError
              ? isMobile || !window.crossOriginIsolated
                ? 'WebContainers require a desktop Chromium browser with cross-origin isolation (COOP/COEP). Mobile browsers and hosts without these headers cannot run the sandbox. Open Hera in Chrome or Edge on a desktop computer.'
                : `WebContainer sandbox failed to start: ${message}`
              : message,
          );
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      syncReadyRef.current = false;

      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
      }

      if (messagesTimerRef.current) {
        clearTimeout(messagesTimerRef.current);
      }

      workbenchStore.abortAllActions();
    };
  }, [id, loadKey]);

  // Persist workspace files to Firestore (debounced, serialized).
  useEffect(() => {
    if (loading || error || !id || !project) {
      return;
    }

    const projectId = id;

    const unsubscribe = workbenchStore.files.subscribe(() => {
      if (!syncReadyRef.current) {
        return;
      }

      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
      }

      syncTimerRef.current = setTimeout(() => {
        syncChainRef.current = syncChainRef.current
          .then(async () => {
            if (projectIdRef.current !== projectId) {
              return;
            }

            setSyncState('saving');

            try {
              const files = workbenchStore.getSyncableFiles();
              const response = await apiJson<{ fileCount: number }>(`/api/projects/${projectId}/files`, {
                method: 'PUT',
                body: JSON.stringify({ files }),
              });
              setSyncState('saved');
              setFileCount(response.fileCount);
            } catch (err) {
              logger.error('File sync failed', err);
              setSyncState('error');
            }
          })
          .catch(() => undefined);
      }, 1800);
    });

    return () => {
      unsubscribe();

      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
    };
  }, [loading, error, id, project]);

  const persistMessages = useCallback((messages: Message[]) => {
    const projectId = projectIdRef.current;

    if (!projectId) {
      return;
    }

    if (messagesTimerRef.current) {
      clearTimeout(messagesTimerRef.current);
    }

    messagesTimerRef.current = setTimeout(() => {
      const payload = messages
        .filter((message) => message.role === 'user' || message.role === 'assistant')
        .map((message) => ({ role: message.role, content: message.content }));

      saveChainRef.current = saveChainRef.current
        .then(async () => {
          if (projectIdRef.current !== projectId) {
            return;
          }

          await apiJson(`/api/projects/${projectId}/messages`, {
            method: 'PUT',
            body: JSON.stringify({ messages: payload }),
          });
        })
        .catch((err) => {
          logger.error('Message persistence failed', err);
          toast.error('Could not save chat history.');
        });
    }, 900);
  }, []);

  const handleModelChange = async (value: string) => {
    if (!project) {
      return;
    }

    const separator = value.indexOf('::');

    if (separator === -1) {
      return;
    }

    const nextProviderId = value.slice(0, separator);
    const nextModel = value.slice(separator + 2);

    const previous = selection;
    setSelection({ providerId: nextProviderId, model: nextModel });

    try {
      const response = await apiJson<{ project: ProjectRecord }>(`/api/projects/${project.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ providerId: nextProviderId, model: nextModel }),
      });
      setProject(response.project);
      toast.success(`This project now uses ${nextModel}.`);
    } catch (err) {
      setSelection(previous);
      toast.error(err instanceof Error ? err.message : 'Could not change the project model.');
    }
  };

  const effectiveProvider = useMemo(
    () =>
      providers.find((provider) => provider.id === selection.providerId) ||
      providers.find((provider) => provider.id === profile?.defaultProviderId) ||
      providers[0] ||
      null,
    [providers, selection.providerId, profile?.defaultProviderId],
  );

  const effectiveModel = useMemo(() => {
    const candidate =
      selection.model || (selection.providerId === profile?.defaultProviderId ? profile?.defaultModel : null);

    if (candidate) {
      return candidate;
    }

    return effectiveProvider?.models[0] || null;
  }, [selection.model, selection.providerId, profile?.defaultProviderId, profile?.defaultModel, effectiveProvider]);

  const aiReady = Boolean(effectiveProvider && effectiveModel);
  const selectedValue = effectiveProvider && effectiveModel ? `${effectiveProvider.id}::${effectiveModel}` : '';
  const fallbackToDefault = !(selection.providerId && selection.model);

  if (loading) {
    return (
      <AppShell user={user} padded={false} fullHeight active="/dashboard">
        <div className="h-full flex flex-col items-center justify-center gap-3 text-hera-elements-textSecondary">
          <div className="i-svg-spinners:90-ring-with-bg text-3xl text-hera-elements-loader-progress" />
          <div className="text-sm">Loading project workspace…</div>
        </div>
      </AppShell>
    );
  }

  if (error || !project) {
    return (
      <AppShell user={user} padded={false} fullHeight active="/dashboard">
        <div className="h-full flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-hera-elements-borderColor bg-hera-elements-background-depth-2 p-6 text-center">
            <div className="i-ph:warning-circle text-3xl text-red-300 mx-auto" />
            <h1 className="mt-3 text-lg font-semibold">Could not open this project</h1>
            <p className="mt-2 text-sm text-hera-elements-textSecondary">{error || 'Project not found.'}</p>
            <div className="mt-5 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setLoadKey((key) => key + 1)}
                className="px-4 py-2 rounded-lg text-sm border border-hera-elements-borderColor bg-transparent text-hera-elements-textPrimary cursor-pointer"
              >
                Try again
              </button>
              <Link
                to="/dashboard"
                className="px-4 py-2 rounded-lg text-sm no-underline bg-hera-elements-button-primary-background text-hera-elements-button-primary-text"
              >
                Back to projects
              </Link>
            </div>
          </div>
        </div>
      </AppShell>
    );
  }

  const hasWorkspaceContent = chatStarted || initialFileCount > 0 || initialMessages.length > 0;

  return (
    <AppShell user={user} padded={false} fullHeight>
      <div className="h-full min-h-0 flex flex-col">
        <div className="h-12 shrink-0 border-b border-hera-elements-borderColor bg-hera-elements-background-depth-2 flex items-center gap-2 sm:gap-3 px-3 sm:px-4">
          <Link
            to="/dashboard"
            className="text-xs text-hera-elements-textSecondary hover:text-hera-elements-textPrimary no-underline inline-flex items-center gap-1 whitespace-nowrap"
          >
            <span className="i-ph:arrow-left" />
            Projects
          </Link>
          <span className="text-hera-elements-borderColor">/</span>
          <span className="text-sm font-medium truncate max-w-[180px] sm:max-w-[280px]" title={project.name}>
            {project.name}
          </span>

          <div className="ml-auto flex items-center gap-2 sm:gap-3 min-w-0">
            {aiReady ? (
              <select
                aria-label="Model for this project"
                value={selectedValue}
                onChange={(event) => handleModelChange(event.target.value)}
                className="max-w-[220px] sm:max-w-[320px] px-2.5 py-1.5 rounded-lg bg-hera-elements-background-depth-1 border border-hera-elements-borderColor text-xs outline-none focus:border-hera-elements-borderColorActive font-mono"
                title={
                  fallbackToDefault
                    ? 'Using account default — changing this sets a model for this project'
                    : 'Model for this project'
                }
              >
                {fallbackToDefault && (
                  <option value={selectedValue} disabled>
                    {providerLabel(effectiveProvider!.provider)} · {effectiveModel} (default)
                  </option>
                )}
                {providers.map((provider) => (
                  <optgroup key={provider.id} label={provider.label}>
                    {provider.models.map((model) => (
                      <option key={`${provider.id}::${model}`} value={`${provider.id}::${model}`}>
                        {model}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            ) : (
              <Link
                to="/providers"
                className="text-xs no-underline px-2.5 py-1.5 rounded-lg border border-yellow-500/40 bg-yellow-500/10 text-yellow-200 hover:bg-yellow-500/20 whitespace-nowrap"
              >
                <span className="i-ph:plugs-connected inline-block mr-1" />
                Connect a provider to start
              </Link>
            )}

            {hasWorkspaceContent && showWorkbench && (
              <div className="md:hidden inline-flex rounded-lg border border-hera-elements-borderColor p-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setMobilePane('chat')}
                  className={classNames(
                    'px-2.5 py-1 rounded-md text-xs border-0 cursor-pointer',
                    mobilePane === 'chat'
                      ? 'bg-hera-elements-item-backgroundAccent text-hera-elements-item-contentAccent'
                      : 'bg-transparent text-hera-elements-textSecondary',
                  )}
                >
                  Chat
                </button>
                <button
                  type="button"
                  onClick={() => setMobilePane('code')}
                  className={classNames(
                    'px-2.5 py-1 rounded-md text-xs border-0 cursor-pointer',
                    mobilePane === 'code'
                      ? 'bg-hera-elements-item-backgroundAccent text-hera-elements-item-contentAccent'
                      : 'bg-transparent text-hera-elements-textSecondary',
                  )}
                >
                  Code
                </button>
              </div>
            )}

            {hasWorkspaceContent && (
              <button
                type="button"
                onClick={() => workbenchStore.setShowWorkbench(!showWorkbench)}
                className="hidden md:inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg border border-hera-elements-borderColor bg-transparent text-hera-elements-textSecondary hover:text-hera-elements-textPrimary cursor-pointer whitespace-nowrap"
                title={showWorkbench ? 'Hide code & preview panel' : 'Show code & preview panel'}
              >
                <span className="i-ph:layout" />
                {showWorkbench ? 'Hide panel' : 'Show panel'}
              </button>
            )}

            <Link
              to={`/projects/${project.id}/settings`}
              className="hidden sm:inline-flex text-xs px-2.5 py-1.5 rounded-lg border border-hera-elements-borderColor no-underline text-hera-elements-textSecondary hover:text-hera-elements-textPrimary whitespace-nowrap"
            >
              Settings
            </Link>
            <Link
              to={`/projects/${project.id}/deploy`}
              className="hidden sm:inline-flex text-xs px-2.5 py-1.5 rounded-lg border border-hera-elements-borderColor no-underline text-hera-elements-textSecondary hover:text-hera-elements-textPrimary whitespace-nowrap"
            >
              Export
            </Link>
            <button
              type="button"
              disabled
              title="Hosting deployment — Coming soon (ZIP export is available)"
              className="hidden sm:inline-flex text-xs px-2.5 py-1.5 rounded-lg border border-hera-elements-borderColor bg-transparent text-white/35 cursor-not-allowed whitespace-nowrap"
            >
              Deploy · Soon
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 flex">
          <aside
            className={classNames(
              'h-full min-h-0 flex flex-col bg-hera-elements-background-depth-1 border-r border-hera-elements-borderColor',
              showWorkbench && hasWorkspaceContent
                ? classNames('w-full md:w-[400px] xl:w-[450px] shrink-0', mobilePane === 'code' ? 'max-md:hidden' : '')
                : 'flex-1',
            )}
          >
            <div className="h-8 shrink-0 px-3 flex items-center gap-2 border-b border-hera-elements-borderColor bg-hera-elements-background-depth-1 text-[11px] text-hera-elements-textTertiary">
              {effectiveProvider && effectiveModel ? (
                <span className="truncate">
                  Using <span className="text-hera-elements-textSecondary">{effectiveProvider.label}</span> ·{' '}
                  <span className="font-mono text-hera-elements-textSecondary">{effectiveModel}</span>
                </span>
              ) : (
                <span className="truncate">No AI provider connected yet.</span>
              )}
              <span className="ml-auto flex items-center gap-1.5 whitespace-nowrap">
                {syncState === 'saving' && (
                  <>
                    <span className="i-svg-spinners:90-ring-with-bg" /> Saving…
                  </>
                )}
                {syncState === 'saved' && (
                  <>
                    <span className="i-ph:check text-hera-elements-icon-success" /> Saved · {fileCount} file
                    {fileCount === 1 ? '' : 's'}
                  </>
                )}
                {syncState === 'error' && <span className="text-red-300">Save failed — will retry on next change</span>}
                {syncState === 'idle' && (
                  <>
                    {fileCount} file{fileCount === 1 ? '' : 's'} saved
                  </>
                )}
              </span>
            </div>

            {!aiReady && (
              <div className="shrink-0 px-4 py-3 border-b border-yellow-500/30 bg-yellow-500/10 text-xs text-yellow-200 leading-relaxed">
                Hera needs an AI provider to build. Connect one (or finish selecting a provider and model), then come
                back to this project.{' '}
                <Link to="/providers" className="underline text-yellow-100">
                  Go to providers
                </Link>
                .
              </div>
            )}

            <div className="flex-1 min-h-0">
              <ChatImpl
                key={project.id}
                projectId={project.id}
                projectName={project.name}
                initialMessages={initialMessages}
                initialPrompt={initialPrompt}
                onInitialPromptConsumed={() => {
                  if (searchParams.has('prompt')) {
                    const next = new URLSearchParams(searchParams);
                    next.delete('prompt');
                    setSearchParams(next, { replace: true });
                  }
                }}
                providerId={effectiveProvider?.id || null}
                model={effectiveModel || null}
                aiReady={aiReady}
                storeMessageHistory={persistMessages}
              />
            </div>
          </aside>

          {showWorkbench && hasWorkspaceContent && (
            <section
              className={classNames('flex-1 min-w-0 min-h-0 h-full', mobilePane === 'chat' ? 'max-md:hidden' : '')}
            >
              <Workbench chatStarted={hasWorkspaceContent} />
            </section>
          )}
        </div>
      </div>
    </AppShell>
  );
}

export default function ProjectWorkspaceRoute() {
  return <RequireAuth>{(user) => <WorkspaceContent user={user} />}</RequireAuth>;
}
