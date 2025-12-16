import './css/Login.css';
import logo from '../images/logo_transparent.png'
import axios from 'axios';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

export function Login() {
  const [username, setUsername] = useState<string>();
  const [password, setPassword] = useState<string>();
  const navigate = useNavigate();
  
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

    axios.post(`http://localhost:8888/api/login/`, inputs)
      .then((response) => {
        if (response.data.status === 1) {
          localStorage.setItem('fname', JSON.stringify(response.data.fname));
          localStorage.setItem('lname', JSON.stringify(response.data.lname));
          navigate("/dashboard");
        } else if (response.data.status === 0) {
          alert("Incorrect username or password");
        } else if (response.data.status === -1) {
          alert("There was an error logging you, this is our fault, please try again later.");
        }
        console.log(response.data);
      })
      .catch((error) => {
        console.log(error);
      });
  };

  return (
    <div className="login" style={{height: windowHeight}}>
      <section className="login-form">
        <h1><img src={logo} alt='Tix Stubs Logo' />&nbsp;Tix Stubs</h1>
        <h3>Welcome back, please login</h3>
        <form onSubmit={handleSubmit}>
          <input type="text" name="username" placeholder="Username" onChange={handleChange}/><br />
          <input type="password" name="password" placeholder="Password" onChange={handleChange}/><br />
          <input type="checkbox" id="remember" name="remember" />
          <label htmlFor="remember">Remember me</label><br />
          <input type="submit" value="Let's go" />
        </form>
      </section>
    </div>
  );
}