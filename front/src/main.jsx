import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/mona-sans/wdth.css";
import App from "./App.jsx";
import { applyDayTheme } from "./theme";
import "./styles.css";

applyDayTheme();

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
