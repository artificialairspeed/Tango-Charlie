import { useEffect, useState, type ReactNode } from 'react';
import {
  ClipboardCheckIcon,
  FileTextIcon,
  FuelIcon,
  LayoutDashboardIcon,
  MenuIcon,
  PlaneIcon,
  RouteIcon,
  ShieldAlertIcon,
  UsersIcon,
  WrenchIcon,
} from 'lucide-react';
import { Link, NavLink } from 'react-router-dom';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Toaster } from '@/components/ui/sonner';
import embraerWordmark from '@/assets/embraer-wordmark.png';
import { cn } from '@/lib/cn';
import { useAppState } from '@/store';

const navigationItems = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboardIcon },
  { to: '/squawks', label: 'Squawks', icon: ShieldAlertIcon },
  { to: '/maintenance', label: 'Maintenance', icon: WrenchIcon },
  { to: '/trips', label: 'Trip Planner', icon: RouteIcon },
  { to: '/trip-log', label: 'Trip Log', icon: ClipboardCheckIcon },
  { to: '/consumables', label: 'Consumables', icon: FuelIcon },
  { to: '/documents', label: 'Documents', icon: FileTextIcon },
  { to: '/crew', label: 'Crew', icon: UsersIcon },
  { to: '/aircraft', label: 'Aircraft', icon: PlaneIcon },
] as const;

interface NavigationLinksProps {
  onNavigate?: () => void;
  className?: string;
}

function NavigationLinks({ onNavigate, className }: NavigationLinksProps) {
  return navigationItems.map(({ to, label, icon: Icon }) => (
    <NavLink
      className={({ isActive }) =>
        cn(
          'flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          isActive
            ? 'bg-secondary text-foreground'
            : 'text-muted-foreground hover:bg-secondary/70 hover:text-foreground',
          className,
        )
      }
      end={to === '/'}
      key={to}
      onClick={onNavigate}
      to={to}
    >
      <Icon aria-hidden="true" className="size-4" />
      <span>{label}</span>
    </NavLink>
  ));
}

function BrandLockup() {
  const [wordmarkFailed, setWordmarkFailed] = useState(false);

  return (
    <Link
      aria-label="Tango Charlie Flight Operations dashboard"
      className="flex min-h-9 shrink-0 items-center rounded-sm px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      to="/"
    >
      <div className="grid max-w-48 gap-0.5">
        {wordmarkFailed ? (
          <span className="text-sm font-semibold tracking-[0.2em] text-foreground">
            EMBRAER
          </span>
        ) : (
          <img
            alt="Embraer"
            className="h-8 w-auto max-w-full object-contain"
            onError={() => setWordmarkFailed(true)}
            src={embraerWordmark}
          />
        )}
      </div>
    </Link>
  );
}

function AppFeedback() {
  const { persistenceNotice, recoveryNotice } = useAppState();

  useEffect(() => {
    if (recoveryNotice) {
      toast.warning(recoveryNotice, { duration: 10_000, id: 'state-recovery' });
    }
  }, [recoveryNotice]);

  useEffect(() => {
    if (persistenceNotice) {
      toast.error(persistenceNotice, { duration: 10_000, id: 'state-persistence' });
    }
  }, [persistenceNotice]);

  return <Toaster closeButton richColors />;
}

export interface AppShellProps {
  children: ReactNode;
  contentClassName?: string;
}

/**
 * Provides the fixed branded navigation, small-screen Sheet menu, skip link, global
 * storage feedback shared by all feature screens.
 */
export function AppShell({ children, contentClassName }: AppShellProps) {
  const [navigationOpen, setNavigationOpen] = useState(false);

  return (
    <div className="min-h-svh bg-background pt-16 lg:pt-[6.75rem]">
      <a
        className="fixed top-3 left-3 z-[60] -translate-y-20 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground transition-transform focus:translate-y-0 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background"
        href="#main-content"
      >
        Skip to main content
      </a>

      <header className="fixed inset-x-0 top-0 z-50 border-b border-border bg-background">
        <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-4 px-3 sm:px-4 lg:px-6">
          <BrandLockup />
          <Sheet onOpenChange={setNavigationOpen} open={navigationOpen}>
            <SheetTrigger asChild>
              <Button
                aria-label="Open navigation menu"
                className="lg:hidden"
                size="icon"
                variant="outline"
              >
                <MenuIcon aria-hidden="true" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left">
              <SheetHeader>
                <SheetTitle>Flight operations</SheetTitle>
              </SheetHeader>
              <nav aria-label="Primary navigation" className="grid gap-1 px-4 pb-4">
                <NavigationLinks onNavigate={() => setNavigationOpen(false)} />
              </nav>
            </SheetContent>
          </Sheet>
        </div>
        <nav
          aria-label="Primary navigation"
          className="hidden border-t border-border lg:block"
        >
          <div className="mx-auto flex max-w-7xl items-center gap-1 overflow-x-auto px-4 py-2 sm:px-6 lg:px-8">
            <NavigationLinks className="shrink-0" />
          </div>
        </nav>
      </header>

      <main
        className={cn(
          'mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8',
          contentClassName,
        )}
        id="main-content"
        tabIndex={-1}
      >
        {children}
      </main>

      <AppFeedback />
    </div>
  );
}
