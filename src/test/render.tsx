import type { ReactElement, ReactNode } from 'react';
import { HashRouter } from 'react-router-dom';
import { render, type RenderOptions } from '@testing-library/react';

import { TooltipProvider } from '@/components/ui/tooltip';
import type { AppState } from '@/domain/types';
import { APP_STATE_STORAGE_KEY, AppStateProvider, type StorageAdapter } from '@/store';

export function createMemoryStorage(initialState?: AppState): StorageAdapter {
  const values = new Map<string, string>();

  if (initialState) {
    values.set(APP_STATE_STORAGE_KEY, JSON.stringify(initialState));
  }

  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

interface TestAppShellProps {
  children: ReactNode;
  storage: StorageAdapter;
}

function TestAppShell({ children, storage }: TestAppShellProps) {
  return (
    <AppStateProvider storage={storage}>
      <HashRouter>
        <TooltipProvider>{children}</TooltipProvider>
      </HashRouter>
    </AppStateProvider>
  );
}

export function renderWithAppState(
  ui: ReactElement,
  state: AppState,
  options?: Omit<RenderOptions, 'wrapper'>,
) {
  const storage = createMemoryStorage(state);

  return render(ui, {
    ...options,
    wrapper: ({ children }) => (
      <TestAppShell storage={storage}>{children}</TestAppShell>
    ),
  });
}
