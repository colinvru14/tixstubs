import './css/Signup.css';
import logo from '../images/logo_transparent.png'
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';

export function Signup() {
  const navigate = useNavigate();
  const { refresh } = useAuth();
  const [username, setUsername] = useState<string>();
  const [password, setPassword] = useState<string>();
  const [fname, setFname] = useState<string>();
  const [lname, setLname] = useState<string>();
  const [email, setEmail] = useState<string>();
  const [errors, setErrors] = useState<string>();
  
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
      case "fname":
        setFname(fieldValue);
        break;
      case "lname":
        setLname(fieldValue);
        break;
      case "email":
        setEmail(fieldValue);
        break;
    }
  }

  const handleSubmit = (event: any) => {
    event.preventDefault();

    const inputs = {
      username,
      password,
      fname,
      lname,
      email,
    }

    api.post('signup/', inputs)
      .then((response) => {
        if (response.data.status === 1) {
          refresh().then(() => navigate('/dashboard', { replace: true }));
        } else {
          setErrors(response.data.message);
        }
      })
      .catch((error) => {
        console.error(error);
        alert("There was an error signing you up. This is our fault, please try again later.");
      });
  };

  const errorsMessage = errors ? <div className="errors">{errors}</div> : null;

  return (
    <div className="signup">
      <section className="signup-form">
        <div className="signup-header">
          <img src={logo} alt='CrowdNote Logo' className="logo" />
          <h1>CrowdNote</h1>
        </div>
        <h2>Join the club</h2>
        <p className="subtitle">Create your account to get started</p>
        {errorsMessage}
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
              placeholder="At least 8 characters" 
              onChange={handleChange}
              minLength={8}
              maxLength={72}
              required
            />
          </div>
          <div className="form-group">
            <label htmlFor="email">Email</label>
            <input 
              type="email" 
              id="email"
              name="email" 
              placeholder="Enter your email" 
              onChange={handleChange}
              required
            />
          </div>
          <div className="form-group form-group-half">
            <label htmlFor="fname">First Name</label>
            <input 
              type="text" 
              id="fname"
              name="fname" 
              placeholder="Enter your first name" 
              onChange={handleChange}
              required
            />
          </div>
          <div className="form-group form-group-half">
            <label htmlFor="lname">Last Name</label>
            <input 
              type="text" 
              id="lname"
              name="lname" 
              placeholder="Enter your last name" 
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
            Sign up
          </button>
          <p className="signup-terms">
            By signing up, you agree to the{" "}
            <a href="/terms" target="_blank" rel="noopener noreferrer">Terms and Conditions</a> and{" "}
            <a href="/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</a>.
          </p>
          <p className="signup-link">Already have an account? <a href="/login">Sign in</a></p>
        </form>
      </section>
    </div>
  );
}