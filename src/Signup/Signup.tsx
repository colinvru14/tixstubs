import './css/Signup.css';
import logo from '../images/logo_transparent.png'
import axios from 'axios';
import { useState } from 'react';

export function Signup() {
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

    axios.post(`http://localhost:8888/api/signup/`, inputs)
      .then((response) => {
        if (response.data.status === 1) {
          console.log("in 1")
          localStorage.setItem('fname', JSON.stringify(response.data.fname));
          window.location.href = "/dashboard";
        } else if (response.data.status === 0) {
          console.log("in 0")
          setErrors(response.data.message)
        } else if (response.data.status === -1) {
          console.log("in -1")
          alert("There was an error logging you, this is our fault, please try again later.");
        }
        console.log(response.data);
      })
      .catch((error) => {
        console.log(error);
      });
    
    window.location.href = "";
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
              placeholder="Enter your password" 
              onChange={handleChange}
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
              <input type="checkbox" id="remember" name="remember" />
              <span>Remember me</span>
            </label>
          </div>
          <button type="submit" className="submit-button">
            Sign up
          </button>
          <p className="signup-link">Already have an account? <a href="/login">Sign in</a></p>
        </form>
      </section>
    </div>
  );
}