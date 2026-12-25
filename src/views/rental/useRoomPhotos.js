import { useEffect, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { RENTAL_PHOTO_COLLECTION, RENTAL_PHOTO_DOC, arrangeRoomPhotos } from "../../constants/rentalPhotos";
import { appId, db } from "../../lib/firebase";

const MAX_WAIT_MS = 2500;

// Null while loading, so visitors never see the default photos swap out. A slow or failed read shows the defaults.
export const useRoomPhotos = () => {
  const [photos, setPhotos] = useState(null);

  useEffect(() => {
    let active = true;
    const showDefaults = () => { if (active) setPhotos((current) => current || arrangeRoomPhotos([])); };
    const timer = window.setTimeout(showDefaults, MAX_WAIT_MS);
    getDoc(doc(db, "artifacts", appId, "public", "data", RENTAL_PHOTO_COLLECTION, RENTAL_PHOTO_DOC))
      .then((snapshot) => { if (active) setPhotos(arrangeRoomPhotos(snapshot.exists() ? snapshot.data().photos : [])); })
      .catch((error) => { console.error(error); showDefaults(); })
      .finally(() => window.clearTimeout(timer));
    return () => { active = false; window.clearTimeout(timer); };
  }, []);

  return photos;
};
