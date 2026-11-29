import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, m } from 'motion/react';
import {
  ArrowLeftRight,
  ChevronRight,
  FileCheck2,
  History,
  Home,
  Info,
  LogIn,
  LogOut,
  Menu,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { authApi } from '@/modules/auth/auth.api.js';
import { cn } from '@/components/ui/utils.js';
import { DURATION, EASE } from '@/motion/tokens.js';
import { drawerItem, staggerContainer } from '@/motion/variants.js';

const primaryLinks = [
  { name: 'Home', href: '/', icon: Home },
  { name: 'Converter', href: '/converter', icon: ArrowLeftRight },
  { name: 'History', href: '/history', icon: History },
];

const secondaryLinks = [{ name: 'About', href: '/about', icon: Info }];

const drawerLinks = [
  { name: 'Home', href: '/', icon: Home },
  { name: 'Data Converter', href: '/converter', icon: ArrowLeftRight },
  { name: 'Conversion History', href: '/history', icon: History },
  { name: 'About & Specs', href: '/about', icon: Info },
];

export function Navbar() {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const [user, setUser] = useState(() => {
    if (typeof window === 'undefined') return null;
    try {
      return JSON.parse(window.sessionStorage.getItem('fdc-user') || 'null');
    } catch {
      return null;
    }
  });
  const location = useLocation();
  const navigate = useNavigate();
  const triggerRef = useRef(null);
  const closeButtonRef = useRef(null);

  useEffect(() => {
    setIsMenuOpen(false);
    try {
      setUser(JSON.parse(window.sessionStorage.getItem('fdc-user') || 'null'));
    } catch {
      setUser(null);
    }
  }, [location.pathname]);

  useEffect(() => {
    if (!isMenuOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event) => {
      if (event.key === 'Escape') closeMenu();
    };
    document.addEventListener('keydown', onKeyDown);
    closeButtonRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isMenuOpen]);

  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth >= 1280) setIsMenuOpen(false);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    const handleScroll = () => setIsScrolled(window.scrollY > 8);
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  function closeMenu() {
    setIsMenuOpen(false);
    triggerRef.current?.focus();
  }

  async function handleSignOut() {
    await authApi.logout();
    setUser(null);
    setIsMenuOpen(false);
    navigate('/');
  }

  function isActive(href) {
    return href === '/' ? location.pathname === '/' : location.pathname.startsWith(href);
  }

  const displayName = user?.name || user?.email || 'Account';
  const initial = displayName.charAt(0).toUpperCase();
  const isAdmin = user?.role === 'admin';
  const adminLink = { name: 'Admin Console', href: '/admin', icon: ShieldCheck };
  const links = user ? [...primaryLinks, ...(isAdmin ? [adminLink] : [])] : primaryLinks;
  const mobileLinks = user ? [...drawerLinks, ...(isAdmin ? [adminLink] : [])] : drawerLinks;

  const wordmark = (
    <span className="text-base font-bold tracking-tight text-text-primary sm:text-lg">
      fazal
      <span className="bg-gradient-brand bg-clip-text text-transparent">DataConverter</span>
    </span>
  );

  const navLinkClass = (active, compact = false) =>
    cn(
      'relative flex items-center gap-2 rounded-lg transition-colors duration-200',
      compact ? 'px-3 py-1.5 text-sm' : 'px-3.5 py-1.5 text-sm',
      active
        ? 'font-semibold text-text-inverse'
        : 'font-medium text-text-secondary hover:text-brand-primary',
    );

  return (
    <m.header
      data-motion
      initial={{ opacity: 0, y: -16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: DURATION.slow, ease: EASE }}
      className={cn(
        'sticky top-0 z-50 border-b backdrop-blur-md transition-[background-color,border-color,box-shadow] duration-200',
        isScrolled
          ? 'border-border-subtle bg-surface-primary/95 shadow-sm'
          : 'border-transparent bg-surface-primary/80',
      )}
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-8">
        <m.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: DURATION.base, ease: EASE, delay: 0.08 }}
          className="flex shrink-0"
        >
          <Link to="/" className="flex shrink-0 items-center gap-3" aria-label="FazalDataConverter home">
            <span
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-brand text-text-inverse shadow-sm"
              aria-hidden="true"
            >
              <FileCheck2 size={20} />
            </span>
            {wordmark}
          </Link>
        </m.div>

        <m.nav
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: DURATION.base, ease: EASE, delay: 0.12 }}
          className="hidden items-center gap-1.5 rounded-xl border border-border-subtle bg-surface-app p-1 xl:flex"
          aria-label="Main navigation"
        >
          {links.map((link) => {
            const active = isActive(link.href);
            const Icon = link.icon;
            return (
              <m.div
                key={link.name}
                className="inline-flex"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.97 }}
                transition={{ duration: DURATION.fast, ease: EASE }}
              >
                <Link
                  to={link.href}
                  aria-current={active ? 'page' : undefined}
                  className={navLinkClass(active)}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      'absolute inset-0 rounded-lg bg-gradient-brand shadow-sm transition-opacity duration-200',
                      active ? 'opacity-100' : 'opacity-0',
                    )}
                  />
                  <Icon
                    size={16}
                    aria-hidden="true"
                    className={cn('relative', active ? 'text-white/80' : 'text-text-muted')}
                  />
                  <span className="relative">{link.name}</span>
                </Link>
              </m.div>
            );
          })}
          <span className="mx-0.5 h-3.5 w-px bg-border-strong" aria-hidden="true" />
          {secondaryLinks.map((link) => {
            const active = isActive(link.href);
            const Icon = link.icon;
            return (
              <m.div
                key={link.name}
                className="inline-flex"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.97 }}
                transition={{ duration: DURATION.fast, ease: EASE }}
              >
                <Link
                  to={link.href}
                  aria-current={active ? 'page' : undefined}
                  className={navLinkClass(active, true)}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      'absolute inset-0 rounded-lg bg-gradient-brand shadow-sm transition-opacity duration-200',
                      active ? 'opacity-100' : 'opacity-0',
                    )}
                  />
                  <Icon
                    size={16}
                    aria-hidden="true"
                    className={cn('relative', active ? 'text-white/80' : 'text-text-muted')}
                  />
                  <span className="relative">{link.name}</span>
                </Link>
              </m.div>
            );
          })}
        </m.nav>

        <div className="flex items-center gap-2 sm:gap-2.5">
          {user ? null : (
            <m.div
              className="hidden xl:inline-flex"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.97 }}
              transition={{ duration: DURATION.fast, ease: EASE }}
            >
              <Link
                to="/login"
                className="group inline-flex h-10 items-center justify-center rounded-xl border border-border-subtle bg-surface-primary px-4 text-sm font-semibold text-text-primary shadow-sm transition-[background-color,border-color,color] duration-300 ease-out hover:border-border-hover hover:bg-surface-secondary hover:text-brand-primary"
              >
                <LogIn
                  size={16}
                  className="mr-2 text-text-muted transition-colors duration-200 group-hover:text-brand-primary"
                  aria-hidden="true"
                />
                Login
              </Link>
            </m.div>
          )}
          <m.div
            className="hidden xl:inline-flex"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.97 }}
            transition={{ duration: DURATION.fast, ease: EASE }}
          >
            <Link
              to="/converter"
              className="inline-flex h-10 items-center justify-center rounded-xl bg-gradient-brand px-4 text-sm font-semibold text-text-inverse shadow-sm transition-[box-shadow,filter] duration-300 ease-out hover:shadow-md hover:brightness-105"
            >
              Get Started
            </Link>
          </m.div>
          <span className="hidden h-6 w-px bg-border-subtle xl:block" aria-hidden="true" />

          <div className="hidden xl:block">
          {user ? (
            <m.div
              className="inline-flex"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.95 }}
              transition={{ duration: DURATION.fast, ease: EASE }}
            >
              <Link
                to="/account"
                aria-label={`Open account settings for ${displayName}`}
                className="group flex h-10 w-10 items-center justify-center rounded-xl border border-border-subtle bg-surface-primary shadow-sm transition-[background-color,border-color] duration-200 hover:border-brand-primary-border hover:bg-surface-app"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-brand-primary-surface bg-brand-primary-soft text-xs font-semibold text-brand-primary transition-colors duration-200 group-hover:bg-brand-primary-surface">
                  {initial}
                </span>
              </Link>
            </m.div>
          ) : (
            <m.div
              className="inline-flex"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.95 }}
              transition={{ duration: DURATION.fast, ease: EASE }}
            >
              <Link
                to="/login"
                aria-label="Login to your account"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-border-subtle bg-surface-primary text-brand-primary shadow-sm transition-[background-color,border-color] duration-200 hover:border-brand-primary-border hover:bg-surface-app"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-brand-primary-surface bg-brand-primary-soft">
                  <User size={16} aria-hidden="true" />
                </span>
              </Link>
            </m.div>
          )}
          </div>

          <m.button
            ref={triggerRef}
            type="button"
            aria-label={isMenuOpen ? 'Close main menu' : 'Open main menu'}
            aria-expanded={isMenuOpen}
            aria-controls="mobile-menu"
            onClick={() => (isMenuOpen ? closeMenu() : setIsMenuOpen(true))}
            whileTap={{ scale: 0.94 }}
            transition={{ duration: DURATION.fast, ease: EASE }}
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-brand-primary-surface bg-brand-primary-soft text-brand-primary shadow-sm transition-colors duration-200 hover:bg-brand-primary hover:text-text-inverse xl:hidden"
          >
            {isMenuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
          </m.button>
        </div>
      </div>

      {typeof document !== 'undefined'
        ? createPortal(
            <AnimatePresence>
              {isMenuOpen ? (
                <m.div
                  key="mobile-menu"
                  className="fixed inset-0 z-[60] xl:hidden"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: DURATION.fast, ease: EASE }}
                >
                  <div
                    className="absolute inset-0 bg-text-primary/40 backdrop-blur-sm"
                    onClick={closeMenu}
                    aria-hidden="true"
                  />
                  <m.aside
                    id="mobile-menu"
                    role="dialog"
                    aria-modal="true"
                    aria-label="Main navigation"
                    className="absolute right-0 top-0 flex h-full w-[340px] max-w-[90vw] flex-col bg-surface-primary p-5 shadow-dialog"
                    initial={{ x: '100%' }}
                    animate={{ x: 0 }}
                    exit={{ x: '100%' }}
                    transition={{ duration: DURATION.base, ease: EASE }}
                  >
                    <div className="flex items-center justify-between border-b border-border-subtle pb-4">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-brand text-text-inverse shadow-sm"
                          aria-hidden="true"
                        >
                          <FileCheck2 size={16} />
                        </span>
                        <span className="text-sm font-bold tracking-tight text-text-primary">
                          fazal
                          <span className="bg-gradient-brand bg-clip-text text-transparent">
                            DataConverter
                          </span>
                        </span>
                      </div>
                      <m.button
                        ref={closeButtonRef}
                        type="button"
                        onClick={closeMenu}
                        aria-label="Close main menu"
                        whileTap={{ scale: 0.94 }}
                        transition={{ duration: DURATION.fast, ease: EASE }}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-border-subtle text-text-muted transition-colors hover:bg-surface-secondary hover:text-text-primary"
                      >
                        <X size={16} aria-hidden="true" />
                      </m.button>
                    </div>

                    <m.nav
                      className="mt-4 flex-1 space-y-1.5 overflow-y-auto"
                      aria-label="Mobile navigation"
                      initial="hidden"
                      animate="visible"
                      variants={staggerContainer(0.04, 0.1)}
                    >
                      {mobileLinks.map((link) => {
                        const active = isActive(link.href);
                        const Icon = link.icon;
                        return (
                          <m.div key={link.name} variants={drawerItem}>
                            <Link
                              to={link.href}
                              aria-current={active ? 'page' : undefined}
                              onClick={() => setIsMenuOpen(false)}
                              className={cn(
                                'group flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm transition-colors duration-200',
                                active
                                  ? 'bg-gradient-brand font-semibold text-text-inverse shadow-sm'
                                  : 'font-medium text-text-secondary hover:bg-surface-app hover:text-brand-primary',
                              )}
                            >
                              <span className="flex items-center gap-2.5">
                                <Icon
                                  size={16}
                                  aria-hidden="true"
                                  className={active ? 'text-white/80' : 'text-text-muted'}
                                />
                                {link.name}
                              </span>
                              {active ? null : (
                                <ChevronRight
                                  size={16}
                                  className="text-text-muted transition-transform duration-200 group-hover:translate-x-0.5"
                                  aria-hidden="true"
                                />
                              )}
                            </Link>
                          </m.div>
                        );
                      })}
                    </m.nav>

                    <m.div
                      className="mt-4 space-y-2.5 border-t border-border-subtle pt-4"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: DURATION.base, ease: EASE, delay: 0.2 }}
                    >
                      <Link
                        to={user ? '/account' : '/login'}
                        onClick={() => setIsMenuOpen(false)}
                        aria-label={
                          user ? `Open account settings for ${displayName}` : 'Login to your account'
                        }
                        className="group flex items-center gap-3 rounded-xl border border-border-subtle bg-surface-app p-2.5 transition-colors duration-200 hover:border-brand-primary-border hover:bg-surface-secondary"
                      >
                        <span
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand-primary-surface bg-brand-primary-soft font-semibold text-brand-primary"
                          aria-hidden="true"
                        >
                          {user ? initial : <User size={16} />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-text-primary">
                            {user ? displayName : 'Personal Account'}
                          </p>
                          <p className="truncate text-[11px] text-text-muted">
                            {user?.email || 'Login to save conversions'}
                          </p>
                        </div>
                        <ChevronRight
                          size={16}
                          aria-hidden="true"
                          className="shrink-0 text-text-muted transition-transform duration-200 group-hover:translate-x-0.5"
                        />
                      </Link>
                      <div className="grid grid-cols-2 gap-2">
                        {user ? (
                          <button
                            type="button"
                            onClick={handleSignOut}
                            className="inline-flex h-10 items-center justify-center rounded-xl border border-border-subtle bg-surface-primary text-xs font-semibold text-text-primary shadow-sm transition-[background-color,border-color,color,transform] duration-300 ease-out hover:bg-surface-secondary hover:text-brand-primary active:scale-[0.98] active:duration-150"
                          >
                            <LogOut size={14} className="mr-1.5 text-text-muted" aria-hidden="true" />
                            Sign Out
                          </button>
                        ) : (
                          <Link
                            to="/login"
                            onClick={() => setIsMenuOpen(false)}
                            className="inline-flex h-10 items-center justify-center rounded-xl border border-border-subtle bg-surface-primary text-xs font-semibold text-text-primary shadow-sm transition-[background-color,border-color,color,transform] duration-300 ease-out hover:bg-surface-secondary hover:text-brand-primary active:scale-[0.98] active:duration-150"
                          >
                            <LogIn size={14} className="mr-1.5 text-text-muted" aria-hidden="true" />
                            Login
                          </Link>
                        )}
                        <Link
                          to="/converter"
                          onClick={() => setIsMenuOpen(false)}
                          className="inline-flex h-10 items-center justify-center rounded-xl bg-gradient-brand text-xs font-semibold text-text-inverse shadow-sm transition-[box-shadow,filter,transform] duration-300 ease-out hover:shadow-md hover:brightness-105 active:scale-[0.98] active:duration-150"
                        >
                          Get Started
                        </Link>
                      </div>
                    </m.div>
                  </m.aside>
                </m.div>
              ) : null}
            </AnimatePresence>,
            document.body,
          )
        : null}
    </m.header>
  );
}