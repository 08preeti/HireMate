"use client";

import dynamic from "next/dynamic";

const MapViewLazy = dynamic(() => import("./MapView"), {
  ssr: false,
  loading: () => (
    <div
      className="h-full w-full animate-pulse bg-slate-100"
      aria-hidden="true"
    />
  ),
});

export default MapViewLazy;
