import './css/Signup.css';
import logo from '../images/logo_transparent.png'
import axios from 'axios';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

export function Signup() {
  const [username, setUsername] = useState<string>();
  const [password, setPassword] = useState<string>();
  const [fname, setFname] = useState<string>();
  const [lname, setLname] = useState<string>();
  const [email, setEmail] = useState<string>();
  const [errors, setErrors] = useState<string>();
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
          navigate("/dashboard");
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
  };

  const errorsMessage = errors ? <div className="errors">{errors}</div> : null;

  return (
    <div className="signup" style={{height: windowHeight}}>
      <section className="signup-form">
        <h1><img src={logo} alt='Tix Stubs Logo' />&nbsp;Tix Stubs</h1>
        <h3>Hey, join the club!</h3>
        {errorsMessage}
        <form onSubmit={handleSubmit}>
          <input type="text" name="username" placeholder="Username" onChange={handleChange}/><br />
          <input type="password" name="password" placeholder="Password" onChange={handleChange}/><br />
          <input type="email" name="email" placeholder="Email" onChange={handleChange}/><br />
          <input type="text" name="fname" placeholder="First Name" onChange={handleChange}/><br />
          <input type="text" name="lname" placeholder="Last Name" onChange={handleChange}/><br />
          <input type="checkbox" id="remember" name="remember" />
          <label htmlFor="remember">Remember me</label><br />
          <input type="submit" value="Join" />
        </form>
      </section>
    </div>
  );
}