/** `components/lib/react.js`: React as `window.React`, for the design-system previews. */
import * as React from "react";

(window as unknown as { React: typeof React }).React = React;
