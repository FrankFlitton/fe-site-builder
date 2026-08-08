import { createBrowserRouter, Navigate, RouterProvider } from "react-router";
import { Layout } from "@/routes/Layout";
import { Builder } from "@/components/Builder";
import { BrandSettings } from "@/components/BrandSettings";
import { Onboarding } from "@/components/Onboarding";
import { useBrandStore } from "@/store/brandStore";

function BuilderEntry() {
  const onboarding = useBrandStore((state) => state.onboarding);
  if (onboarding.status !== "complete" && !onboarding.deferred) {
    return <Navigate to="/onboarding" replace />;
  }
  return <Builder />;
}

const router = createBrowserRouter([
  { path: "/onboarding", element: <Onboarding /> },
  {
    path: "/",
    element: <Layout />,
    children: [
      { index: true, element: <BuilderEntry /> },
      { path: "brand", element: <BrandSettings /> },
    ],
  },
]);

function App() {
  return <RouterProvider router={router} />;
}

export default App;
