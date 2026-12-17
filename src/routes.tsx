import { Navigate, useLocation, type RouteObject } from "react-router";
import App from "./App";
import Home from "./pages/Home";
import { PublicProfile } from "./lab-account";
import { allKinds, kindPath, labPath, labs, type Lab } from "./lab-catalog";

function LegacyRoute(){const {pathname,search,hash}=useLocation();return <Navigate replace to={`/deve-lab${pathname}${search}${hash}`}/>;}

// Every page of the app is listed here, and only here. main.tsx builds the router from this
// array and exposes it as window.__baze.routes so the BAZE preview can list the pages.
// App (src/App.tsx) is the shell around every page; it renders the current page in <Outlet />.
// A page only the owner opens carries handle: { owner: true }: the preview's page list groups it
// apart from the visitor pages. The owner layer is in src/owner/ (src/owner/OWNER.md).
export const routes: RouteObject[] = [
  {
    element: <App />,
    children: [
      { path: "about", element: <div className="lab lab-public" data-theme="paper"><main className="lab-main"><div className="lab-content"><a className="lab-brand" href="/">TINY LAB</a><PublicProfile/></div></main></div> },
      ...["ideas","projects","dev-log"].map(path=>({path:`${path}/:id?`,element:<LegacyRoute/>})),
      { element: <Home />, children: [
        { index: true }, { path: "search" }, ...Object.keys(labs).flatMap(key=>["","/search","/timeline"].map(s=>({path:`${labPath(key as Lab).slice(1)}${s}`}))),
        ...allKinds.map(kind=>({path:`${kindPath(kind).slice(1)}/:id?`})),
        { path: "profile", handle: { owner:true } }, { path: "settings", handle: { owner:true } },
        { path: "admin", handle: { owner:true } }, { path: "*" },
      ] },
    ],
  },
];
