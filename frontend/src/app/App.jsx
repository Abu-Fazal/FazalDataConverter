import { useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, useLocation } from 'react-router-dom';
import { Navbar } from '@/components/layout/Navbar.jsx';
import { Footer } from '@/components/layout/Footer.jsx';
import { ConverterPage } from '@/modules/converter/ConverterPage.jsx';
import { ConversionProgress } from '@/modules/converter/ConversionProgress.jsx';
import { ErrorReport } from '@/modules/converter/ConversionError.jsx';
import { UserHistory } from '@/modules/history/HistoryPage.jsx';
import { AdminDashboard } from '@/modules/admin/AdminDashboard.jsx';
import { AdminUsersPage } from '@/modules/admin/UserManagement.jsx';
import { AdminConversionsPage } from '@/modules/admin/ConversionMonitoring.jsx';
import { AdminSecurityPage } from '@/modules/admin/SecurityLogs.jsx';
import { AdminReportsPage } from '@/modules/admin/ReportsManagement.jsx';
import { AdminAuditPage } from '@/modules/admin/AuditLogs.jsx';
import { AdminSettingsPage } from '@/modules/admin/MaintenanceSettings.jsx';
import { AdminLockoutPage } from '@/modules/admin/AdminLockoutPage.jsx';
import { AdminResetPasswordPage } from '@/modules/admin/AdminResetPasswordPage.jsx';
import { AdminLayout } from '@/modules/admin/AdminLayout.jsx';
import { AdminGuard } from '@/modules/admin/AdminGuard.jsx';
import { LoginPage } from '@/modules/auth/LoginPage.jsx';
import { AuthGuard } from '@/modules/auth/AuthGuard.jsx';
import { AboutPage } from '@/components/common/AboutPage.jsx';
import { PrivacyPage } from '@/components/common/PrivacyPage.jsx';
import { TermsPage } from '@/components/common/TermsPage.jsx';
import { AccountPage } from '@/modules/account/AccountPage.jsx';
import { HeroSection } from '@/components/common/HeroSection.jsx';
import { SecondarySection } from '@/components/common/SecondarySection.jsx';
import { AnswerSection } from '@/components/common/AnswerSection.jsx';
import { ConversionMatrixSection } from '@/components/common/ConversionMatrixSection.jsx';
import { FaqSection } from '@/components/common/FaqSection.jsx';
import { HistorySection } from '@/components/common/HistorySection.jsx';
import { Toaster } from '@/components/ui/toaster.jsx';
import { TooltipProvider } from '@/components/ui/tooltip.jsx';
import { SeoManager } from '@/app/SeoManager.jsx';
import { MotionProvider } from '@/motion/MotionProvider.jsx';
import { SmoothScrollProvider, getLenis } from '@/motion/SmoothScrollProvider.jsx';

function HomePage() {
  return (
    <div className="flex flex-col gap-14 sm:gap-20 lg:gap-24">
      <HeroSection />
      <SecondarySection />
      <AnswerSection />
      <ConversionMatrixSection />
      <FaqSection />
      <HistorySection />
    </div>
  );
}

export function AppShell() {
  const { pathname, hash } = useLocation();
  // Figma sign_in uses shell-type=web_blank — no navbar/footer, full-bleed canvas.
  // The admin console also owns its 100%-height sidebar shell on /admin/*.
  const isBlank = pathname === '/login' || pathname.startsWith('/admin');

  useEffect(() => {
    const lenis = getLenis();
    if (!hash) {
      if (lenis) {
        lenis.scrollTo(0, { immediate: true, force: true });
      } else {
        window.scrollTo(0, 0);
      }
      return;
    }
    const target = document.getElementById(decodeURIComponent(hash.slice(1)));
    if (!target) return;
    if (lenis) {
      lenis.scrollTo(target, { offset: 0, duration: 1 });
    } else {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [pathname, hash]);

  return (
    <div className="min-h-screen flex flex-col">
      <SeoManager />
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-brand-primary focus:px-4 focus:py-2 focus:text-text-inverse"
      >
        Skip to main content
      </a>
      {!isBlank && <Navbar />}

      <main
        id="main-content"
        className={
          isBlank
            ? 'flex-1 w-full'
            : 'mx-auto w-full max-w-7xl flex-1 px-4 py-10 sm:px-6 sm:py-12 2xl:max-w-[1400px] min-[1920px]:max-w-[1560px] min-[2560px]:max-w-[1720px]'
        }
      >
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/converter" element={<ConverterPage />} />
          <Route path="/converter/progress/:jobId" element={<ConversionProgress />} />
          <Route path="/converter/error/:jobId" element={<ErrorReport />} />
          <Route
            path="/history"
            element={
              <AuthGuard>
                <UserHistory />
              </AuthGuard>
            }
          />
          <Route
            path="/account"
            element={
              <AuthGuard>
                <AccountPage />
              </AuthGuard>
            }
          />
          <Route path="/admin/lockout" element={<AdminLockoutPage />} />
          <Route path="/admin/reset" element={<AdminResetPasswordPage />} />
          <Route
            path="/admin"
            element={
              <AdminGuard>
                <AdminLayout />
              </AdminGuard>
            }
          >
            <Route index element={<AdminDashboard />} />
            <Route path="users" element={<AdminUsersPage />} />
            <Route path="conversions" element={<AdminConversionsPage />} />
            <Route path="security" element={<AdminSecurityPage />} />
            <Route path="audit" element={<AdminAuditPage />} />
            <Route path="reports" element={<AdminReportsPage />} />
            <Route path="settings" element={<AdminSettingsPage />} />
          </Route>
        </Routes>
      </main>

      {!isBlank && <Footer />}
      <Toaster />
    </div>
  );
}

export function AppProviders({ children }) {
  return (
    <MotionProvider>
      <SmoothScrollProvider />
      <TooltipProvider delayDuration={200}>{children}</TooltipProvider>
    </MotionProvider>
  );
}

export default function App() {
  return (
    <Router>
      <AppProviders>
        <AppShell />
      </AppProviders>
    </Router>
  );
}