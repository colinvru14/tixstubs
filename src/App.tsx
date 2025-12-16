import './App.css';
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Login } from './Login';
import { Dashboard } from './Dashboard';
import { Signup } from './Signup';

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="*" element={<Dashboard />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
