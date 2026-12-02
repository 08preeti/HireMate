"use client";

import dynamic from "next/dynamic";
import Loader from "@/components/ui/Loader";

export const EmployerDashboardLazy = dynamic(
  () => import("./EmployerDashboard"),
  { ssr: false, loading: () => <Loader /> },
);
export const PostJobLazy = dynamic(() => import("./PostJobs"), {
  ssr: false,
  loading: () => <Loader />,
});
export const EditJobLazy = dynamic(() => import("./EditJob"), {
  ssr: false,
  loading: () => <Loader />,
});
