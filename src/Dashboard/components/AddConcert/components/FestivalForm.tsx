import { api } from "../../../../api";
import { useState } from "react";
import './css/FormSelector.css';

export function FestivalForm () {
  const [inputs, setInputs] = useState({});
  const [photos, setPhotos] = useState<(string | undefined)[]>();
  const [previewFestival, setPreviewFestival] = useState<string>("Download Festival");
  const [previewStartDate, setPreviewStartDate] = useState<string>('June 7, 2023');
  const [previewEndDate, setPreviewEndDate] = useState<string>('June 10, 2023');
  const [previewLocation, setPreviewLocation] = useState<string>('Castle Donington, England');
  const [previewBackground, setPreviewBackground] = useState<string>('https://prismic-images.tmol.io/ticketmaster-tm-au/1efe8ad1-f596-440f-bb51-ef4f39463e89_ColdChiselCrowd_Jan2020_JyeTalbotImagery-122.jpg?auto=compress,format&rect=0,0,2560,1707&w=900&h=600');

  const handleSubmit = (event: any) => {
    event.preventDefault();

    api.post('festivals/', inputs)
      .then(() => {
        window.location.reload();
      })
      .catch((error) => {
        console.error(error);
        alert(error.response?.data?.message ?? "Couldn't add this festival. Please try again.");
      });
  }

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const fieldName = event.target.name;
    const fieldValue = event.target.value;

    setInputs((values: any) => ({ ...values, [fieldName]: fieldValue }));
    
    if (fieldName === "photos") {
      const photosArr: (string | undefined)[] = [];
      const fileList = event.target.files;

      for(let i = 0; i < (fileList?.length ?? 0); i++) {
        photosArr.push(fileList?.item(i)?.name)
      }
      setPhotos(photosArr);
    } else if (fieldName === "festival") {
      setPreviewFestival(fieldValue);
    } else if (fieldName === "start_date" || fieldName === "end_date") {
      const dateTime = new Date(fieldValue);
      const formattedDate = dateTime.toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC'
      });
      fieldName === "start_date" ? setPreviewStartDate(formattedDate) : setPreviewEndDate(formattedDate);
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
          <h1>Add A Festival</h1>
          <label>Festival Name:</label>
          <input type="text" name="festival" id="festival" onChange={handleChange} /><br />

          <label>Start Date:</label>
          <input type="date" name="start_date" id="start_date" onChange={handleChange} /><br />

          <label>End Date:</label>
          <input type="date" name="end_date" id="end_date" onChange={handleChange} /><br />

          <label>Location:</label>
          <input type="text" name="location" id="location" onChange={handleChange} /> <br />

          <label>Cover Image:</label>
          <input type="text" name="cover_img" id="cover_img" onChange={handleChange} /> <br />

          <label>Add Photos:</label><br /><br />
          <input type="file" name="photos" id="photos" multiple onChange={handleChange} />
          <br />
          {photos?.map((photo) => (
            <>
              {photo}
              <br />
            </>
          ))}
          <br />
          <input type="submit" name="submit" value="ADD" />
        </form>
        <div className="card addForm" style={{ backgroundImage: `url(${previewBackground})` }}>
          <h1>{previewFestival}</h1>
          <h4>
            <time>{previewStartDate} - {previewEndDate}</time>
          </h4>
          <h4>{previewLocation}</h4>
        </div>
      </div>
    );
}