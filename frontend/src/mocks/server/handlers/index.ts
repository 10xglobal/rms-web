import { adminHandlers } from "./admin";
import { billingHandlers } from "./billing";
import { commsHandlers } from "./comms";
import { operationsHandlers } from "./operations";
import { portfolioHandlers } from "./portfolio";

export const handlers = [
  ...adminHandlers,
  ...portfolioHandlers,
  ...billingHandlers,
  ...operationsHandlers,
  ...commsHandlers,
];

export { ROUTES } from "../http";
