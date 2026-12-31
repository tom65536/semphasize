/** Firefox: the background page is a document and runs the model itself. */
import { createEngine } from "../lib/engine-host";
import { start } from "./common";

const engine = createEngine();
start((request) => engine.handle(request));
