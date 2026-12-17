import './App.css';
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Login } from './Login';
import { Dashboard } from './Dashboard';
import { Signup } from './Signup';
import { LegalPage } from './Legal';
import { AuthProvider, GuestOnly, RequireAuth } from './auth';

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
          <Route path="/signup" element={<GuestOnly><Signup /></GuestOnly>} />
          <Route path="/terms" element={<LegalPage doc="terms" />} />
          <Route path="/privacy" element={<LegalPage doc="privacy" />} />
          <Route path="*" element={<RequireAuth><Dashboard /></RequireAuth>} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
