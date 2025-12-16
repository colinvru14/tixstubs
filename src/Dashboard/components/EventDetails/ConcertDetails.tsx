import { useEffect, useState } from "react";
import axios from "axios";
import { Concert } from "../Home";
import './css/EventDetails.css'
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faUserPlus } from "@fortawesome/free-solid-svg-icons";

interface Props {
  eventId: number;
}

interface Song {
  name: string;
  tape: boolean;
  cover: any;
  info: string;
}

export function ConcertDetails({ eventId }: Props) {
  /**
   * Variables
   */
  const [concert, setConcert] = useState<Concert>();
  const [setlist, setSetlist] = useState<Song[] | undefined>([]);
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [artist, setArtist] = useState<string>();
  const [date, setDate] = useState<string>();
  const [location, setLocation] = useState<string>();
  const [coverImg, setCoverImg] = useState<string>();

  /**
   * UseEffect Hooks
   */
  useEffect(() => {
    getConcerts();
    setArtist(concert?.artist);
    console.log("artist", artist);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (concert) {
      fetchSetlist();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [concert]);

  /**
   * getConcerts()
   * Used to get the concert details from the given id
   */
  const getConcerts = () => {
    const url = `http://localhost:8888/api/concert/?id=${eventId}`;
    axios
      .get(url)
      .then((response) => {
        console.log(response.data);
        setConcert(response.data);
      })
      .catch((error) => {
        console.log(error);
      });
  };

  /**
   * formatDate()
   * @param dateString the string of the date from the database
   * @returns the date in readable form
   */
  function formatDate(dateString: string | undefined) {
    const date = new Date(dateString ?? '');
    const day = String(date.getDate()).padStart(2, "0");
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const year = String(date.getFullYear());

    return `${day}-${month}-${year}`;
  }
  const dateTime = new Date(concert?.date ?? '');
  const formattedDate = dateTime.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC'
  });

  /**
   * fetchSetlist()
   * Gets the setlist from setlistFM for given event
   */
  const fetchSetlist = async () => {

    const apiKey = 'L8e2m12JlnPfrUKZsCfHu197Ec3MSYu9gPUd';
    const eventDate = formatDate(concert?.date);
    const apiUrl = `https://api.setlist.fm/rest/1.0/search/setlists?artistName=${concert?.artist}&date=${eventDate}&p=1`;
    const corsProxyUrl = 'https://cors-anywhere.herokuapp.com/';
    
    const requestOptions = {
      headers: {
        'x-api-key': apiKey,
        'Accept': 'application/json',
        'Origin': 'http://192.168.1.49:3000/'
      }
    };
    
    const urlWithProxy = corsProxyUrl + apiUrl;
    
    await axios.get(urlWithProxy, requestOptions)
      .then(response => {
        // Handle the response data
        console.log(response.data);
        const sets = response.data.setlist[0].sets.set;
        const allSongs: Song[] = [];
        
        sets.forEach((set: any) => {
          const songs = set.song;
          allSongs.push(...songs);
        });
        
        setSetlist(allSongs);
      })
      .catch(error => {
        // Handle the error
        console.error(error);
        setSetlist(undefined)
      });
  };

  /**
   * deleteConcert()
   * deletes the given concert
   * @param event 
   */
  const deleteConcert = (event: any) => {
    event.preventDefault();

    const url = `http://localhost:8888/api/concert/?id=${eventId}`;
    axios
      .put(url)
      .then((response) => {
        console.log(response.data);
      })
      .catch((error) => {
        console.log(error);
      });
      window.location.href = "";
  }

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const fieldName = event.target.name;
    const fieldValue = event.target.value;

    switch(fieldName){
      case "artist":
        setArtist(fieldValue);
        break;
      case "date":
        setDate(fieldValue);
        break;
      case "location":
        setLocation(fieldValue);
        break;
      case "cover_img":
        setCoverImg(fieldValue);
        break;
    }
  }

  const handleSubmit = (event: any) => {
    event.preventDefault();

    const inputs = {
      artist: artist ?? concert?.artist,
      date: date ?? concert?.date,
      location: location ?? concert?.location,
      cover_img: coverImg ?? concert?.cover_img,
    }

    axios.post(`http://localhost:8888/api/concert/?id=${eventId}`, inputs)
      .then((response) => {
        console.log(response.data);
      })
      .catch((error) => {
        console.log(error);
      });
    
    window.location.href = "";
  };

  /**
   * concertDetails()
   * Displays info or form based on whether editing mode is enabled
   */
  const concertDetails = (() => {
    return isEditing ? (
      <form onSubmit={handleSubmit}>
        <label>Artist Name:</label>
        <input type="text" name="artist" defaultValue={concert?.artist} onChange={handleChange}/><br />
        
        <label>Concert Date:</label>
        <input type="date" name="date" defaultValue={concert?.date} onChange={handleChange}/><br />

        <label>Concert Location:</label>
        <input type="text" name="location" defaultValue={concert?.location} onChange={handleChange}/><br />

        <label>Cover Image:</label>
        <input type="url" name="cover_img" defaultValue={concert?.cover_img} onChange={handleChange}/><br />

        <input type="submit" value="Save Changes" className="btn edit-btn" />
        <button className="btn discard-btn" onClick={() => setIsEditing(false)}>Discard Changes</button>

      </form>
    ) : (
      <>
        <h1>{concert?.artist} <FontAwesomeIcon icon={faUserPlus} className="add-people"/></h1>
        <h2>{formattedDate}</h2>
        <h2>{concert?.location}</h2>
      </>
    )
  })();

  return (
    <div className="event-details">
      <div className="header">
        <div className="image-container">
          <img
            src={concert?.cover_img}
            alt="cover"
            className="cover-image"
          />
        </div>
      </div>
      <div className="details">
        {concertDetails}
        <br />
        <h3>Setlist</h3>
        {(setlist?.length ?? 0) > 0 ? 
          <ol>
            {
              setlist?.map((song) => <li>{song.name} {song.info ? <span style={{color: '#ABABAB'}}>({song.info})</span> : null}</li>)
            }
          </ol> 
          : 
          <p>No setlist added yet...</p>
        }
        <br />
        <h3>Photos</h3>
        <br />
        <h3>People you went with</h3>
        <br /><br />
        <input type="submit" value="Delete" className="btn delete-btn" onClick={deleteConcert} />
        {!isEditing && <button className="btn edit-btn" onClick={() => setIsEditing(!isEditing)}>Edit</button>}
      </div>
    </div>
  );
}
