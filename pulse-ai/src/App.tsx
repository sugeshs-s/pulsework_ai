import { type ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { LandingPage } from "./pages/landing";
import { LoginPage, RegisterPage } from "./pages/auth";
import { CreateTaskPage } from "./pages/create-task";
import { DashboardPage } from "./pages/dashboard";
import { getSession } from "./lib/auth";

function ProtectedRoute({ children }: { children: ReactNode }) {
  useLocation();
  return getSession() ? <>{children}</> : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/dashboard" element={<ProtectedRoute><DashboardPage /></ProtectedRoute>} />
      <Route path="/tasks/new" element={<ProtectedRoute><CreateTaskPage /></ProtectedRoute>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
