import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useState,
  type ReactNode,
} from 'react';

import {
  AppStateContext,
  type AppStoreContextValue,
} from './context';

import {
  getBrowserStorage,
  loadAppState,
  saveAppState,
  type StorageAdapter,
} from './persistence';
import { reducer } from './reducer';

export interface AppStateProviderProps {
  children: ReactNode;
  /** Allows an alternate storage adapter for controlled environments and future tests. */
  storage?: StorageAdapter | undefined;
}

/**
 * Owns the local-first state lifecycle: schema-validated hydration, typed reducer updates, and
 * persistence after each state transition. Recovery and save notices remain available to the UI.
 */
export function AppStateProvider({ children, storage }: AppStateProviderProps) {
  const [storageAdapter] = useState<StorageAdapter | undefined>(
    () => storage ?? getBrowserStorage(),
  );
  const [initialLoad] = useState(() => loadAppState(storageAdapter));
  const [state, dispatch] = useReducer(reducer, initialLoad.state);
  const [persistenceNotice, setPersistenceNotice] = useState<string | undefined>(undefined);

  const recoveryNotice =
    initialLoad.source === 'seed' ? initialLoad.recoveryNotice : undefined;

  useEffect(() => {
    const result = saveAppState(state, storageAdapter);
    if (result.saved) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setPersistenceNotice(result.notice);
    }, 0);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [state, storageAdapter]);

  const resetToSeed = useCallback(() => {
    dispatch({ type: 'resetToSeed' });
  }, []);

  const value = useMemo<AppStoreContextValue>(
    () => ({
      state,
      dispatch,
      resetToSeed,
      recoveryNotice,
      persistenceNotice,
    }),
    [persistenceNotice, recoveryNotice, resetToSeed, state],
  );

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}
