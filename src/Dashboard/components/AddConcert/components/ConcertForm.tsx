import { api } from "../../../../api";
import { useEffect, useState } from "react";
import './css/FormSelector.css';
import { EventTile } from "../../EventTile";
import { ImportedConcert, ImportLink } from "./ImportLink";
import { ImportOrders } from "./ImportOrders";

export function ConcertForm () {
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [previewArtist, setPreviewArtist] = useState<string>("The Hamstring Ticklers");
  const [previewDate, setPreviewDate] = useState<string>('2023-03-17');
  const [previewLocation, setPreviewLocation] = useState<string>('Budweiser Stage, Toronto');
  const [previewSharedWith, setPreviewSharedWith] = useState<string>('');
  const [previewBackground, setPreviewBackground] = useState<string>('https://prismic-images.tmol.io/ticketmaster-tm-au/1efe8ad1-f596-440f-bb51-ef4f39463e89_ColdChiselCrowd_Jan2020_JyeTalbotImagery-122.jpg?auto=compress,format&rect=0,0,2560,1707&w=900&h=600');
  const [artistQuery, setArtistQuery] = useState<string>('');
  const [importingHistory, setImportingHistory] = useState(false);

  // Look up a photo of the artist once, after typing pauses for a second.
  useEffect(() => {
    if (!artistQuery.trim()) return;
    const timer = setTimeout(() => getBandPhoto(artistQuery.trim()), 1000);
    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [artistQuery]);
  
  const handleSubmit = (event: any) => {
    event.preventDefault();

    api.post('concerts/', inputs)
      .then(() => {
        window.location.reload();
      })
      .catch((error) => {
        console.error(error);
        alert(error.response?.data?.message ?? "Couldn't add this concert. Please try again.");
      });
  };

  const getBandPhoto = async (bandName: string) => {
    // Our API looks the artist up on Ticketmaster (it holds the API key) and returns the largest photo.
    await api.get<{ url: string | null }>('artist-image/', { params: { artist: bandName } })
      .then(response => {
        const bandPhoto = response.data.url;
        if (!bandPhoto) return;
        setPreviewBackground(bandPhoto);
        setInputs((values) => ({ ...values, cover_img: bandPhoto }));
      })
      .catch(error => {
        console.error(error);
      });
  };

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setField(event.target.name, event.target.value);
  };

  /** Fills the form (and the preview) from a Ticketmaster link. The photo usually comes with it. */
  const handleImport = (concert: ImportedConcert) => {
    setArtistQuery(''); // cancel a photo lookup still pending from typing
    setField("artist", concert.artist, !concert.cover_img);
    setField("date", concert.date);
    setField("location", concert.location);
    if (concert.cover_img) setField("cover_img", concert.cover_img);
  };

  const setField = (fieldName: string, fieldValue: string, lookUpPhoto = true) => {
    setInputs((values) => ({ ...values, [fieldName]: fieldValue }));

    if (fieldName === "artist") {
      setPreviewArtist(fieldValue);
      if (lookUpPhoto) setArtistQuery(fieldValue);
    } else if (fieldName === "date") {
      setPreviewDate(fieldValue);
    } else if (fieldName === "shared_with") {
      setPreviewSharedWith(fieldValue);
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

  if (importingHistory) {
    return <ImportOrders onClose={() => setImportingHistory(false)} />;
  }

  return (
    <div className="form">
      <form onSubmit={handleSubmit} className="addForm">
        <h1>Add A Concert</h1>
        <ImportLink onImport={handleImport} onImportHistory={() => setImportingHistory(true)} />
        <label>Artist Name*:</label>
        <input type="text" name="artist" id="artist" value={inputs.artist ?? ''} onChange={handleChange} required /><br />

        <label>Shared bill with:</label>
        <input type="text" name="shared_with" id="shared_with" placeholder="Other headliners, e.g. Headstones & Finger Eleven" value={inputs.shared_with ?? ''} onChange={handleChange} /><br />

        <label>Event Date*:</label>
        <input type="date" name="date" id="date" value={inputs.date ?? ''} onChange={handleChange} required /><br />

        <label>Event Location:</label>
        <input type="text" name="location" id="location" value={inputs.location ?? ''} onChange={handleChange} /> <br />

        <label>Cover Image:</label>
        <input type="text" name="cover_img" id="cover_img" value={inputs.cover_img ?? ''} onChange={handleChange} /> <br />

        <label>Add Photos:</label><br /><br />
        <input type="file" name="photos" id="photos" multiple onChange={handleChange} />
        <br />
        <br />
        <input type="submit" name="submit" value="Add" className="glass glass-primary" />
      </form>
      <div className="form-preview">
        <p className="form-preview-label">Preview</p>
        <EventTile preview title={previewArtist} sharedWith={previewSharedWith} location={previewLocation} coverImg={previewBackground} start={previewDate} />
      </div>
    </div>
  );
}