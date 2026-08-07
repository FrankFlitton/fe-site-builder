import { createBrowserRouter, RouterProvider } from "react-router";
import { Layout } from "@/routes/Layout";
import { Builder } from "@/components/Builder";
import { BrandSettings } from "@/components/BrandSettings";

const router = createBrowserRouter([
  {
    path: "/",
    element: <Layout />,
    children: [
      { index: true, element: <Builder /> },
      { path: "brand", element: <BrandSettings /> },
    ],
  },
]);

function App() {
  return <RouterProvider router={router} />;
}

export default App;
