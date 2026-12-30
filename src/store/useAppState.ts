import { useContext } from 'react';

import { AppStateContext, type AppStoreContextValue } from './context';

/** Returns the state layer value for descendants of AppStateProvider. */
export function useAppState(): AppStoreContextValue {
  const context = useContext(AppStateContext);
  if (!context) {
    throw new Error('useAppState must be used within an AppStateProvider.');
  }

  return context;
}
