/** `components/lib/react-dom.js`: react-dom and react-dom/client as `window.ReactDOM`. */
import * as ReactDOM from "react-dom";
import * as ReactDOMClient from "react-dom/client";

(window as unknown as { ReactDOM: unknown }).ReactDOM = {
	...ReactDOM,
	...ReactDOMClient,
};
