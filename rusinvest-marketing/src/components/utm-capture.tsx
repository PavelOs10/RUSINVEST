"use client";

import { useEffect } from "react";
import { readUtmFromSearch, storeUtm } from "@/lib/utm";

export function UtmCapture() {
  useEffect(() => {
    storeUtm(readUtmFromSearch(window.location.search));
  }, []);
  return null;
}
