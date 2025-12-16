import axios from "axios";
import { useEffect, useState } from "react";
import './css/FormSelector.css';

export function ConcertForm () {
  const [inputs, setInputs] = useState({});
  const [previewArtist, setPreviewArtist] = useState<string>("The Hamstring Ticklers");
  const [previewDate, setPreviewDate] = useState<string>('March 17, 2023');
  const [previewLocation, setPreviewLocation] = useState<string>('Budweiser Stage, Toronto');
  const [previewBackground, setPreviewBackground] = useState<string>('https://prismic-images.tmol.io/ticketmaster-tm-au/1efe8ad1-f596-440f-bb51-ef4f39463e89_ColdChiselCrowd_Jan2020_JyeTalbotImagery-122.jpg?auto=compress,format&rect=0,0,2560,1707&w=900&h=600');
  const [artistChanged, setArtistChanged] = useState(true);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const trackArtistChange = () => {
    setArtistChanged(true);
  
    setTimeout(() => {
      setArtistChanged(false);
    }, 3000);
  };

  useEffect(() => {
    if(!artistChanged) {
      getBandPhoto(previewArtist);
    }
  }, [artistChanged, previewArtist, trackArtistChange]);
  
  const handleSubmit = (event: any) => {
    event.preventDefault();

    axios.post('http://localhost:8888/api/concerts/', inputs);

    window.location.href = "";
  };

  const getBandPhoto = async (bandName: string) => {
    const apiUrl = `https://app.ticketmaster.com/discovery/v2/events?apikey=ERDDlWpdu1Oc6xGXWDecrLBcfneqAcaL&keyword=${bandName}`;

    const requestOptions = {
      headers: {
        'Accept': 'application/json',
        'Origin': 'http://192.168.1.49:3000/',
        'Content-Type': 'application/x-www-form-urlencoded'
      }
    };

    await axios.get(apiUrl, requestOptions)
      .then(response => {
        const bandEvents = response.data._embedded.events;
        let bandImages;

        for (const attraction of bandEvents) {
          if (attraction._embedded && attraction._embedded.attractions) {
            for (const band of attraction._embedded.attractions) {
              if (band.name === bandName && band.images) {
                bandImages = band.images;
                break;
              }
            }
          }
          if (bandImages) break;
        }

        if (bandImages === undefined) {
          bandImages = bandEvents[0].images;
        }
        const bandPhoto = bandImages.reduce((prev: any, current: any) => (prev.width > current.width) ? prev : current).url;
        setPreviewBackground(bandPhoto);
        setInputs((values: any) => ({ ...values, cover_img: bandPhoto }));
      })
      .catch(error => {
        console.error(error);
      });
  };

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const fieldName = event.target.name;
    const fieldValue = event.target.value;

    setInputs((values: any) => ({ ...values, [fieldName]: fieldValue }));
    
    if (fieldName === "artist") {
      setPreviewArtist(fieldValue);
      trackArtistChange();
      if (!artistChanged) {
        getBandPhoto(fieldValue);
      }
    } else if (fieldName === "date") {
      const dateTime = new Date(fieldValue);
      const formattedDate = dateTime.toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC'
      });
      setPreviewDate(formattedDate);
    } else if (fieldName === "location") {
      setPreviewLocation(fieldValue);
    } else if (fieldName === "cover_img") {
      setPreviewBackground(fieldValue);
    }
  };

  const fileSelector = document.getElementById("photos");
  if (fileSelector !== null) {
    fileSelector.innerHTML = ""
  };

  return (
    <div className="form">
      <form onSubmit={handleSubmit} className="addForm">
        <h1>Add A Concert</h1>
        <label>Artist Name*:</label>
        <input type="text" name="artist" id="artist" onChange={handleChange} required /><br />

        <label>Event Date*:</label>
        <input type="date" name="date" id="date" onChange={handleChange} required /><br />

        <label>Event Location:</label>
        <input type="text" name="location" id="location" onChange={handleChange} /> <br />

        <label>Cover Image:</label>
        <input type="text" name="cover_img" id="cover_img" onChange={handleChange} /> <br />

        <label>Add Photos:</label><br /><br />
        <input type="file" name="photos" id="photos" multiple onChange={handleChange} />
        <br />
        <br />
        <input type="submit" name="submit" value="ADD" />
      </form>
      <div className="card preview-card" style={{ backgroundImage: `url(${previewBackground})` }}>
        <h1>{previewArtist}</h1>
        <h4>
          <time>{previewDate}</time>
        </h4>
        <h4>{previewLocation}</h4>
      </div>
    </div>
  );
}