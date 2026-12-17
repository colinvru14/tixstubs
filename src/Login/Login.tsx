import './css/Login.css';
import logo from '../images/logo_transparent.png'
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';

export function Login() {
  const navigate = useNavigate();
  const { refresh } = useAuth();
  const [username, setUsername] = useState<string>();
  const [password, setPassword] = useState<string>();
  
  const windowHeight = window.innerHeight;

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const fieldName = event.target.name;
    const fieldValue = event.target.value;

    switch(fieldName){
      case "username":
        setUsername(fieldValue);
        break;
      case "password":
        setPassword(fieldValue);
        break;
    }
  }

  const handleSubmit = (event: any) => {
    event.preventDefault();

    const inputs = {
      username,
      password,
    }

    api.post('login/', inputs)
      .then((response) => {
        if (response.data.status === 1) {
          refresh().then(() => navigate('/dashboard', { replace: true }));
        } else {
          alert("Incorrect username or password");
        }
      })
      .catch((error) => {
        console.error(error);
        alert("There was an error logging you in. This is our fault, please try again later.");
      });
  };

  return (
    <div className="login" style={{height: windowHeight}}>
      <section className="login-form">
        <div className="login-header">
          <img src={logo} alt='CrowdNote Logo' className="logo" />
          <h1>CrowdNote</h1>
        </div>
        <h2>Welcome back</h2>
        <p className="subtitle">Sign in to continue to your account</p>
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="username">Username</label>
            <input 
              type="text" 
              id="username"
              name="username" 
              placeholder="Enter your username" 
              onChange={handleChange}
              required
            />
          </div>
          <div className="form-group">
            <label htmlFor="password">Password</label>
            <input 
              type="password" 
              id="password"
              name="password" 
              placeholder="Enter your password" 
              onChange={handleChange}
              required
            />
          </div>
          <div className="form-options">
            <label className="checkbox-label" htmlFor="remember">
              <input type="checkbox" className="glass-check" id="remember" name="remember" />
              <span>Remember me</span>
            </label>
          </div>
          <button type="submit" className="submit-button glass glass-primary">
            Sign in
          </button>
          <p className="signup-link">Don't have an account? <a href="/signup">Sign up</a></p>
        </form>
      </section>
    </div>
  );
}