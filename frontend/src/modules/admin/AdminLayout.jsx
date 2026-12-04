import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { m } from 'motion/react';
import {
  Activity,
  ArrowLeftRight,
  FileCheck2,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  ScrollText,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge.jsx';
import { authApi } from '@/modules/auth/auth.api.js';
import { systemApi } from '@/services/system.api.js';
import { cn } from '@/components/ui/utils.js';
import { DURATION, EASE } from '@/motion/tokens.js';

const adminLinks = [
  { name: 'Overview', href: '/admin', icon: LayoutDashboard, end: true },
  { name: 'User Management', href: '/admin/users', icon: Users },
  { name: 'Conversion Jobs', href: '/admin/conversions', icon: ArrowLeftRight },
  { name: 'Security Logs', href: '/admin/security', icon: ShieldCheck },
  { name: 'Audit Trail', href: '/admin/audit', icon: ScrollText },
  { name: 'Reports', href: '/admin/reports', icon: FileCheck2 },
  { name: 'System Settings', href: '/admin/settings', icon: SlidersHorizontal },
];

const appLinks = [
  { name: 'Converter', href: '/converter', icon: ArrowLeftRight },
  { name: 'History', href: '/history', icon: History },
  { name: 'Account', href: '/account', icon: UserCog },
];

function readCachedAdmin() {
  try {
    return JSON.parse(window.sessionStorage.getItem('fdc-user') || 'null');
  } catch {
    return null;
  }
}

function useSystemStatus() {
  const [system, setSystem] = useState(null);

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      systemApi.getStatus().then((data) => {
        if (!cancelled) setSystem(data);
      });
    };
    load();
    const timer = window.setInterval(load, 45000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  return system;
}

function SidebarContent({ system, admin, onNavigate, onSignOut }) {
  const maintenance = Boolean(system?.maintenanceMode);

  return (
    <div className="relative z-10 flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-3 border-b border-border-subtle px-5 py-5">
        <span
          className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-brand text-text-inverse shadow-brand-ambient"
          aria-hidden="true"
        >
          <FileCheck2 size={20} />
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-bold tracking-tight text-text-primary">
            fazal<span className="bg-gradient-to-r from-brand-primary to-brand-secondary bg-clip-text text-transparent">DataConverter</span>
          </p>
          <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-text-muted">
            Sole Admin Console
          </p>
        </div>
      </div>

      <div className="border-b border-border-subtle px-5 py-4">
        <div className="rounded-xl border border-border-subtle bg-surface-app p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={maintenance ? 'warning' : 'success'} dot pulse={maintenance}>
              {maintenance ? 'Maintenance' : 'Operational'}
            </Badge>
            <Badge variant="neutral">Maintenance: {maintenance ? 'ON' : 'OFF'}</Badge>
          </div>
          <p className="mt-2 flex items-center gap-1.5 text-[11px] text-text-secondary">
            <Activity size={12} aria-hidden="true" />
            {system
              ? `Uptime ${Math.floor((system.uptimeSeconds || 0) / 3600)}h ${Math.floor(((system.uptimeSeconds || 0) % 3600) / 60)}m`
              : 'Syncing status…'}
          </p>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4" data-lenis-prevent aria-label="Admin console navigation">
        <p className="px-2 pb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-text-muted">
          Console
        </p>
        <div className="space-y-1">
          {adminLinks.map((link) => {
            const Icon = link.icon;
            return (
              <NavLink
                key={link.href}
                to={link.href}
                end={link.end}
                onClick={onNavigate}
                className={({ isActive }) =>
                  cn(
                    'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors duration-200',
                    isActive
                      ? 'bg-brand-primary-soft text-brand-primary'
                      : 'text-text-secondary hover:bg-surface-secondary hover:text-text-primary',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      aria-hidden="true"
                      className={cn(
                        'absolute left-0 top-1/2 h-6 w-1 -translate-y-1/2 rounded-full bg-gradient-to-b from-brand-primary to-accent-cyan transition-opacity duration-200',
                        isActive ? 'opacity-100' : 'opacity-0',
                      )}
                    />
                    <Icon
                      size={17}
                      aria-hidden="true"
                      className={cn(
                        'transition-colors',
                        isActive ? 'text-brand-primary' : 'text-text-muted group-hover:text-text-secondary',
                      )}
                    />
                    <span className="truncate">{link.name}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </div>

        <p className="px-2 pb-2 pt-6 text-[10px] font-semibold uppercase tracking-[0.14em] text-text-muted">
          User App
        </p>
        <div className="space-y-1">
          {appLinks.map((link) => {
            const Icon = link.icon;
            return (
              <NavLink
                key={link.href}
                to={link.href}
                onClick={onNavigate}
                className="group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-text-secondary transition-colors duration-200 hover:bg-surface-secondary hover:text-text-primary"
              >
                <Icon
                  size={17}
                  aria-hidden="true"
                  className="text-text-muted transition-colors group-hover:text-text-secondary"
                />
                <span className="truncate">{link.name}</span>
              </NavLink>
            );
          })}
        </div>
      </nav>

      <div className="border-t border-border-subtle p-4">
        <div className="flex items-center gap-3 rounded-xl border border-border-subtle bg-surface-app p-3">
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-brand-primary to-brand-secondary text-text-inverse shadow-sm ring-1 ring-brand-primary-border"
            aria-hidden="true"
          >
            <ShieldCheck size={16} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-text-primary">Sole Administrator</p>
            <p className="truncate text-[11px] text-text-muted">{admin?.email || 'admin session'}</p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            aria-label="Sign out of the admin console"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-error-bg hover:text-error-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
          >
            <LogOut size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function AdminLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const system = useSystemStatus();
  const admin = readCachedAdmin();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  async function handleSignOut() {
    await authApi.logout();
    navigate('/login', { replace: true });
  }

  const maintenance = Boolean(system?.maintenanceMode);
  const activeLink = [...adminLinks]
    .sort((a, b) => b.href.length - a.href.length)
    .find(
      (link) =>
        location.pathname === link.href ||
        (link.href !== '/admin' && location.pathname.startsWith(`${link.href}/`)),
    );

  return (
    <div className="flex min-h-screen w-full bg-surface-app text-text-primary">
      <aside className="sticky top-0 hidden h-screen w-[268px] shrink-0 overflow-hidden border-r border-border-subtle bg-surface-primary lg:flex lg:flex-col">
        <SidebarContent system={system} admin={admin} onNavigate={() => {}} onSignOut={handleSignOut} />
      </aside>

      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-border-subtle bg-surface-primary/95 px-4 py-3 backdrop-blur-md sm:px-6">
          <span
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-brand-primary/40 to-transparent"
          />
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Open admin navigation"
              aria-expanded={menuOpen}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-surface-primary text-text-secondary transition-colors hover:bg-brand-primary-soft hover:text-brand-primary lg:hidden"
            >
              <Menu size={18} aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 truncate text-[11px] font-semibold uppercase tracking-[0.1em] text-text-muted">
                <span className="h-1.5 w-1.5 rounded-full bg-gradient-brand" aria-hidden="true" />
                FazalDataConverter · Admin
              </p>
              <h1 className="truncate text-headline-sm text-text-primary">
                {activeLink?.name || 'Console'}
              </h1>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Badge variant={maintenance ? 'warning' : 'success'} dot pulse={maintenance} className="hidden sm:inline-flex">
              {maintenance ? 'Maintenance Mode' : 'System Operational'}
            </Badge>
            <Badge variant="neutral" className="hidden md:inline-flex">
              Maintenance: {maintenance ? 'ON' : 'OFF'}
            </Badge>
            <NavLink
              to="/admin/settings"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-border-subtle text-text-muted transition-colors hover:border-brand-primary-border hover:bg-brand-primary-soft hover:text-brand-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
              aria-label="Open system settings"
            >
              <Settings2 size={16} aria-hidden="true" />
            </NavLink>
          </div>
        </header>

        <main className="relative flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-gradient-ambient-glow"
          />
          <m.div
            key={location.pathname}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: DURATION.base, ease: EASE }}
            className="relative mx-auto w-full max-w-7xl 2xl:max-w-[1400px] min-[1920px]:max-w-[1560px] min-[2560px]:max-w-[1720px]"
          >
            <Outlet />
          </m.div>
        </main>

        <footer className="border-t border-border-subtle bg-surface-primary px-6 py-4 text-xs text-text-muted">
          <div className="mx-auto flex w-full max-w-7xl flex-col gap-1 sm:flex-row sm:items-center sm:justify-between 2xl:max-w-[1400px] min-[1920px]:max-w-[1560px] min-[2560px]:max-w-[1720px]">
            <span>FazalDataConverter Admin · Metadata-only governance console</span>
            <span>PRD §8 · 1-year immutable audit retention</span>
          </div>
        </footer>
      </div>

      {menuOpen
        ? createPortal(
            <div className="fixed inset-0 z-[70] lg:hidden">
              <div
                className="absolute inset-0 animate-overlay-show bg-text-primary/40 backdrop-blur-sm"
                onClick={() => setMenuOpen(false)}
                aria-hidden="true"
              />
              <m.aside
                role="dialog"
                aria-modal="true"
                aria-label="Admin navigation"
                initial={{ x: -288 }}
                animate={{ x: 0 }}
                transition={{ duration: DURATION.base, ease: EASE }}
                className="absolute left-0 top-0 flex h-full w-[288px] max-w-[88vw] flex-col overflow-hidden bg-surface-primary shadow-dialog"
              >
                <button
                  type="button"
                  onClick={() => setMenuOpen(false)}
                  aria-label="Close admin navigation"
                  className="absolute right-3 top-4 z-20 flex h-8 w-8 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-surface-secondary hover:text-text-primary"
                >
                  <X size={16} aria-hidden="true" />
                </button>
                <SidebarContent
                  system={system}
                  admin={admin}
                  onNavigate={() => setMenuOpen(false)}
                  onSignOut={handleSignOut}
                />
              </m.aside>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}