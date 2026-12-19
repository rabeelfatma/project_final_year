import { Navigate } from "react-router-dom";
import {
  getAuthToken,
  getAuthSessionItem,
  clearAuthSession,
} from "../../utils/authToken";

const ProtectedRoute = ({ children, allowedRoles }) => {
  const token = getAuthToken();
  const userRole = String(getAuthSessionItem("role") || "").toLowerCase();

  if (!token) {
    clearAuthSession();
    const loginPath = allowedRoles?.includes("admin") ? "/admin" : "/login";
    return <Navigate to={loginPath} replace />;
  }

  if (!allowedRoles.includes(userRole)) {
    // Never dump mismatched sessions on the marketing landing page.
    const loginPath = allowedRoles?.includes("admin") ? "/admin" : "/login";
    return <Navigate to={loginPath} replace />;
  }

  return children;
};

export default ProtectedRoute;
