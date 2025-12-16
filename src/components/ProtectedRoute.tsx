import { Navigate } from "react-router-dom";

interface ProtectedRouteProps {
  children: React.ReactElement;
}

export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const loggedIn = localStorage.getItem("fname");
  
  if (!loggedIn) {
    return <Navigate to="/login" replace />;
  }
  
  return children;
}

