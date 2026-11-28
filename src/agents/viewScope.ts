// Server only. Each request carries its own view (default or advanced). A shared flag would let two runs at once on one
// server instance read each other's view mid-stream, so the view lives in the request's async context instead.
import { AsyncLocalStorage } from "node:async_hooks";
import { setViewSource } from "@/engine";

const view = new AsyncLocalStorage<boolean>();
setViewSource(() => view.getStore());

/** Run `fn` (and everything it awaits or starts) with this view. */
export const inView = <T>(advanced: boolean, fn: () => T): T => view.run(advanced, fn);
