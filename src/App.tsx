import './App.css';
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Login } from './Login';
import { Dashboard } from './Dashboard';
import { SpotifyCallback } from './Dashboard/components';
import { Signup } from './Signup';
import { LegalPage } from './Legal';
import { AuthCallback } from './SignIn';
import { InvitePage } from './Invite';
import { ForgotPassword, ResetPassword } from './PasswordReset';
import { ReportReview } from './ReportReview';
import { AuthProvider, GuestOnly, RequireAuth } from './auth';

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
          <Route path="/signup" element={<GuestOnly><Signup /></GuestOnly>} />
          <Route path="/forgot" element={<ForgotPassword />} />
          <Route path="/reset" element={<ResetPassword />} />
          <Route path="/auth/:provider" element={<AuthCallback />} />
          <Route path="/invite" element={<InvitePage />} />
          <Route path="/report" element={<ReportReview />} />
          <Route path="/terms" element={<LegalPage doc="terms" />} />
          <Route path="/privacy" element={<LegalPage doc="privacy" />} />
          <Route path="/spotify/callback" element={<RequireAuth><SpotifyCallback /></RequireAuth>} />
          <Route path="*" element={<RequireAuth><Dashboard /></RequireAuth>} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
