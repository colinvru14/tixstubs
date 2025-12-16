import { Navigate } from "react-router-dom";

export function RootRedirect() {
  const loggedIn = localStorage.getItem("fname");
  
  return loggedIn ? <Navigate to="/dashboard" replace /> : <Navigate to="/login" replace />;
}

