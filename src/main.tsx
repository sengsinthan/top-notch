import React, { lazy, Suspense } from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles/globals.css";

const PluginManager = lazy(() => import("./components/plugins/PluginManager"));

// The Customise window (plugins.rs) is this same page, opened with #plugins.
const page = location.hash === "#plugins" ? <PluginManager /> : <App />;

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <Suspense>{page}</Suspense>
  </React.StrictMode>,
);
