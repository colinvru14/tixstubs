import { useEffect, useState } from "react";
import { api } from "../../../api";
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
  const [sharedWith, setSharedWith] = useState<string>();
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
    api
      .get<Concert>('concert/', { params: { id: eventId } })
      .then((response) => {
        setConcert(response.data);
      })
      .catch((error) => {
        console.error(error);
      });
  };

  const dateTime = new Date(concert?.date ?? '');
  const formattedDate = dateTime.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC'
  });

  /**
   * fetchSetlist()
   * Gets the setlist for this concert from setlist.fm, through our API (which holds the API key)
   */
  const fetchSetlist = async () => {
    await api.get<{ songs: Song[] }>('setlist/', { params: { artist: concert?.artist, date: concert?.date } })
      .then(response => {
        setSetlist(response.data.songs);
      })
      .catch(error => {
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

    api
      .delete('concert/', { params: { id: eventId } })
      .then(() => {
        window.location.reload();
      })
      .catch((error) => {
        console.error(error);
        alert("Couldn't delete this concert. Please try again.");
      });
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
      case "shared_with":
        setSharedWith(fieldValue);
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
      shared_with: sharedWith ?? concert?.shared_with ?? '',
      cover_img: coverImg ?? concert?.cover_img,
    }

    api.post('concert/', inputs, { params: { id: eventId } })
      .then(() => {
        window.location.reload();
      })
      .catch((error) => {
        console.error(error);
        alert(error.response?.data?.message ?? "Couldn't save your changes. Please try again.");
      });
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
        
        <label>Shared bill with:</label>
        <input type="text" name="shared_with" defaultValue={concert?.shared_with} placeholder="Other headliners" onChange={handleChange}/><br />

        <label>Concert Date:</label>
        <input type="date" name="date" defaultValue={concert?.date} onChange={handleChange}/><br />

        <label>Concert Location:</label>
        <input type="text" name="location" defaultValue={concert?.location} onChange={handleChange}/><br />

        <label>Cover Image:</label>
        <input type="url" name="cover_img" defaultValue={concert?.cover_img} onChange={handleChange}/><br />

        <input type="submit" value="Save Changes" className="btn glass glass-primary" />
        <button type="button" className="btn glass" onClick={() => setIsEditing(false)}>Discard Changes</button>

      </form>
    ) : (
      <>
        <h1>{concert?.artist} <FontAwesomeIcon icon={faUserPlus} className="add-people"/></h1>
        {concert?.shared_with && <h2 className="shared-with">with {concert.shared_with}</h2>}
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
        <input type="submit" value="Delete" className="btn glass glass-danger" onClick={deleteConcert} />
        {!isEditing && <button className="btn glass" onClick={() => setIsEditing(!isEditing)}>Edit</button>}
      </div>
    </div>
  );
}
