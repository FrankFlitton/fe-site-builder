import { createBrowserRouter, Navigate, RouterProvider, useParams } from "react-router";
import { useEffect } from "react";
import { Layout } from "@/routes/Layout";
import { Builder } from "@/components/Builder";
import { BrandSettings } from "@/components/BrandSettings";
import { Onboarding } from "@/components/Onboarding";
import { useBrandStore } from "@/store/brandStore";
import { useSessionsStore } from "@/store/sessions";
import { parseSiteVersion, sitePath } from "@/routes/sitePath";

function BuilderEntry() {
  const { siteId, version } = useParams();
  const onboarding = useBrandStore((state) => state.onboarding);
  const session = useSessionsStore((state) =>
    siteId ? state.sessions[siteId] : undefined,
  );
  const activeSessionId = useSessionsStore((state) => state.activeSessionId);
  const setActiveSession = useSessionsStore((state) => state.setActiveSession);

  useEffect(() => {
    if (siteId && session && activeSessionId !== siteId) {
      setActiveSession(siteId);
    }
  }, [activeSessionId, session, setActiveSession, siteId]);

  if (onboarding.status !== "complete" && !onboarding.deferred) {
    return <Navigate to="/onboarding" replace />;
  }
  if (!siteId || !session) return <Navigate to="/" replace />;
  // Avoid briefly rendering the previously selected thread while a direct
  // URL load synchronizes the store with this route.
  if (activeSessionId !== siteId) return null;

  const requestedVersion = parseSiteVersion(version);
  const hasRequestedVersion = requestedVersion !== undefined
    && session.agentic?.revisions.some((item) => item.revision === requestedVersion);
  if (version !== undefined && !hasRequestedVersion) {
    return <Navigate to={sitePath(siteId)} replace />;
  }
  return <Builder requestedVersion={requestedVersion} />;
}

function SiteIndex() {
  const onboarding = useBrandStore((state) => state.onboarding);
  const activeSessionId = useSessionsStore((state) => state.activeSessionId);

  if (onboarding.status !== "complete" && !onboarding.deferred) {
    return <Navigate to="/onboarding" replace />;
  }
  // Layout creates the first session after its initial render. Stay put for
  // that single render, then replace the legacy root URL with its site route.
  return activeSessionId ? <Navigate to={sitePath(activeSessionId)} replace /> : null;
}

const router = createBrowserRouter([
  { path: "/onboarding", element: <Onboarding /> },
  {
    path: "/",
    element: <Layout />,
    children: [
      { index: true, element: <SiteIndex /> },
      { path: "sites/:siteId", element: <BuilderEntry /> },
      { path: "sites/:siteId/:version", element: <BuilderEntry /> },
      { path: "brand", element: <BrandSettings /> },
    ],
  },
]);

function App() {
  return <RouterProvider router={router} />;
}

export default App;
