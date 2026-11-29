import { useEffect, useMemo, useState } from "react";
import { isPrivateRef } from "../constants/storedFiles";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "./firebase";

// Applicant files are stored as "r2-private://…" references. These helpers swap them for short-lived links
// (view-files function); public addresses pass through unchanged.
const cache = new Map();          // ref → { url, expiresAt }
const MARGIN_MS = 60 * 1000;      // refresh a minute before a link runs out

const fresh = (ref) => {
  const hit = cache.get(ref);
  return hit && hit.expiresAt - MARGIN_MS > Date.now() ? hit.url : "";
};

export const resolveFileUrls = async (values) => {
  const refs = [...new Set(values.filter(isPrivateRef))];
  const missing = refs.filter((ref) => !fresh(ref));
  if (missing.length > 0) {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error("파일을 보려면 로그인해 주세요.");
    for (let i = 0; i < missing.length; i += 60) {
      const response = await fetch("/.netlify/functions/view-files", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ refs: missing.slice(i, i + 60) }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result?.error || "파일 링크를 만들지 못했습니다.");
      const expiresAt = Date.now() + (result.expiresIn || 600) * 1000;
      Object.entries(result.urls || {}).forEach(([ref, url]) => cache.set(ref, { url, expiresAt }));
    }
  }
  return Object.fromEntries(values.map((value) => [value, isPrivateRef(value) ? fresh(value) : value]));
};

// For <img> and links in a list: returns a function value → displayable address ("" while loading).
// The signed links are kept in this hook's own state, so every answer redraws the list, including
// one that arrives after the list changed. A failed attempt (e.g. login not restored yet) retries.
export const useFileUrls = (values) => {
  const refs = useMemo(() => [...new Set((values || []).filter(isPrivateRef))].sort(), [values]);
  const key = refs.join("\n");
  const [urls, setUrls] = useState({});
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!key) return undefined;
    let active = true;
    let retry;
    const run = () =>
      resolveFileUrls(key.split("\n"))
        .then((resolved) => {
          if (active) setUrls((current) => ({ ...current, ...resolved }));
        })
        .catch((error) => {
          console.error(error);
          if (active && attempt < 3) retry = setTimeout(() => setAttempt((count) => count + 1), 1500 * (attempt + 1));
        });
    // Wait for Firebase to restore the login before asking for links.
    const stop = onAuthStateChanged(auth, (user) => {
      if (user) run();
    });
    // Links last 10 minutes; renew them before they run out while the list stays open.
    const renew = setInterval(run, 8 * 60 * 1000);
    return () => {
      active = false;
      clearTimeout(retry);
      clearInterval(renew);
      stop();
    };
  }, [key, attempt]);

  return (value) => (isPrivateRef(value) ? fresh(value) || urls[value] || "" : value || "");
};

// Opening one file on click always asks for a fresh link, so an old page never shows an expired one.
export const openStoredFile = async (value) => {
  if (!isPrivateRef(value)) {
    window.open(value, "_blank", "noopener,noreferrer");
    return;
  }
  const tab = window.open("", "_blank");
  try {
    cache.delete(value);
    const url = (await resolveFileUrls([value]))[value];
    if (!url) throw new Error("이 파일을 열 권한이 없습니다.");
    if (tab) {
      tab.opener = null;
      tab.location.href = url;
    } else {
      window.location.assign(url);
    }
  } catch (error) {
    tab?.close();
    window.alert(error.message);
  }
};
