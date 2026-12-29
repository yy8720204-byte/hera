import { WebContainer } from '@webcontainer/api';
import { VirtualContainer } from '~/lib/runtime/virtual-container';
import { WORK_DIR_NAME } from '~/utils/constants';

interface WebContainerContext {
  loaded: boolean;
}

export const webcontainerContext: WebContainerContext = import.meta.hot?.data.webcontainerContext ?? {
  loaded: false,
};

if (import.meta.hot) {
  import.meta.hot.data.webcontainerContext = webcontainerContext;
}

/**
 * WebContainers require cross-origin isolation (COOP/COEP) and a desktop Chromium browser.
 * On mobile browsers (Android/iOS) or hosts without the required headers, fall back to an
 * in-memory virtual filesystem so chat, file generation, editing, persistence and ZIP export
 * still work — with live preview and shell execution honestly unavailable.
 */
export const sandboxAvailable =
  !import.meta.env.SSR &&
  typeof window !== 'undefined' &&
  Boolean(window.crossOriginIsolated) &&
  !/Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

export let webcontainer: Promise<WebContainer> = new Promise(() => {
  // noop for ssr
});

if (!import.meta.env.SSR) {
  webcontainer =
    import.meta.hot?.data.webcontainer ??
    (sandboxAvailable
      ? Promise.resolve()
          .then(() => WebContainer.boot({ workdirName: WORK_DIR_NAME }))
          .then((container) => {
            webcontainerContext.loaded = true;
            return container;
          })
      : Promise.resolve(new VirtualContainer() as unknown as WebContainer));

  if (import.meta.hot) {
    import.meta.hot.data.webcontainer = webcontainer;
  }
}
