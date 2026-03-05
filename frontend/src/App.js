import { useEffect, useState } from "react";
import "@/App.css";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import { Toaster } from "@/components/ui/sonner";
import { AppShell } from "@/components/layout/AppShell";
import api, { setAuthToken } from "@/lib/api";
import { LoginPage } from "@/pages/LoginPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { CompaniesPage } from "@/pages/CompaniesPage";
import { ServicesPage } from "@/pages/ServicesPage";
import { PaymentsPage } from "@/pages/PaymentsPage";
import { FinancePage } from "@/pages/FinancePage";
import { ReportsPage } from "@/pages/ReportsPage";
import { BackupsPage } from "@/pages/BackupsPage";
import { AdminUsersPage } from "@/pages/AdminUsersPage";

const ProtectedRoute = ({ token, loading, children }) => {
  if (loading) {
    return (
      <div
        data-testid="auth-loading-screen"
        className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center"
      >
        Oturum kontrol ediliyor...
      </div>
    );
  }

  if (!token) {
    return <Navigate to="/login" replace />;
  }

  return children;
};

const AdminRoute = ({ user, children }) => {
  if (!user || user.role !== "admin") {
    return <Navigate to="/app/dashboard" replace />;
  }
  return children;
};

function App() {
  const [token, setToken] = useState(localStorage.getItem("agency_token") || "");
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    document.documentElement.classList.add("dark");
  }, []);

  useEffect(() => {
    setAuthToken(token);

    const fetchCurrentUser = async () => {
      if (!token) {
        setUser(null);
        setLoading(false);
        return;
      }

      try {
        const response = await api.get("/auth/me");
        setUser(response.data);
      } catch {
        localStorage.removeItem("agency_token");
        setToken("");
        setUser(null);
      } finally {
        setLoading(false);
      }
    };

    fetchCurrentUser();
  }, [token]);

  const handleLoginSuccess = ({ access_token, user: loggedInUser }) => {
    localStorage.setItem("agency_token", access_token);
    setToken(access_token);
    setUser(loggedInUser);
  };

  const handleLogout = () => {
    localStorage.removeItem("agency_token");
    setToken("");
    setUser(null);
  };

  return (
    <ThemeProvider attribute="class" forcedTheme="dark" enableSystem={false}>
      <div className="app-background min-h-screen" data-testid="agency-app-root">
        <BrowserRouter>
          <Routes>
            <Route
              path="/"
              element={<Navigate to={token ? "/app/dashboard" : "/login"} replace />}
            />
            <Route
              path="/login"
              element={
                token ? (
                  <Navigate to="/app/dashboard" replace />
                ) : (
                  <LoginPage onLoginSuccess={handleLoginSuccess} />
                )
              }
            />

            <Route
              path="/app"
              element={
                <ProtectedRoute token={token} loading={loading}>
                  <AppShell user={user} onLogout={handleLogout} />
                </ProtectedRoute>
              }
            >
              <Route path="dashboard" element={<DashboardPage user={user} />} />
              <Route path="companies" element={<CompaniesPage user={user} />} />
              <Route path="services" element={<ServicesPage user={user} />} />
              <Route path="payments" element={<PaymentsPage user={user} />} />
              <Route path="finance" element={<FinancePage user={user} />} />
              <Route path="reports" element={<ReportsPage />} />
              <Route path="backups" element={<BackupsPage user={user} />} />
              <Route
                path="users"
                element={
                  <AdminRoute user={user}>
                    <AdminUsersPage />
                  </AdminRoute>
                }
              />
            </Route>

            <Route
              path="*"
              element={<Navigate to={token ? "/app/dashboard" : "/login"} replace />}
            />
          </Routes>
        </BrowserRouter>
        <Toaster richColors position="top-right" />
      </div>
    </ThemeProvider>
  );
}

export default App;
