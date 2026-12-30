import { Navigate, Route, Routes } from 'react-router-dom';

import { AppShell } from '@/components/shared/app-shell';
import { AircraftScreen } from '@/features/aircraft/aircraft-screen';
import { ConsumablesScreen } from '@/features/consumables/consumables-screen';
import { CrewScreen } from '@/features/crew/crew-screen';
import { DashboardScreen } from '@/features/dashboard/dashboard-screen';
import { DocumentsScreen } from '@/features/documents/documents-screen';
import { MaintenanceScreen } from '@/features/maintenance/maintenance-screen';
import { SquawksScreen } from '@/features/squawks/squawks-screen';
import { TripLogScreen } from '@/features/trips/trip-log-screen';
import { TripPlanner } from '@/features/trips/trip-planner';

export default function App() {
  return (
    <AppShell>
      <Routes>
        <Route element={<DashboardScreen />} path="/" />
        <Route element={<SquawksScreen />} path="/squawks" />
        <Route element={<MaintenanceScreen />} path="/maintenance" />
        <Route element={<TripPlanner />} path="/trips" />
        <Route element={<TripLogScreen />} path="/trip-log" />
        <Route element={<ConsumablesScreen />} path="/consumables" />
        <Route element={<DocumentsScreen />} path="/documents" />
        <Route element={<CrewScreen />} path="/crew" />
        <Route element={<AircraftScreen />} path="/aircraft" />
        <Route element={<Navigate replace to="/" />} path="*" />
      </Routes>
    </AppShell>
  );
}
