import { createContext, type Dispatch } from 'react';

import type { ReducerAction } from '@/domain/schemas';
import type { AppState } from '@/domain/types';

export interface AppStoreContextValue {
  state: AppState;
  dispatch: Dispatch<ReducerAction>;
  resetToSeed: () => void;
  recoveryNotice?: string | undefined;
  persistenceNotice?: string | undefined;
}

export const AppStateContext = createContext<AppStoreContextValue | undefined>(undefined);
