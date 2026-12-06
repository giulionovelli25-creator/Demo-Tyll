// Simphony on recorded sample responses: the demo connection. The menu as read at 06:00 and one night of Mercado's
// guest checks, replayed as last night. No call leaves the server; nothing here is a live Oracle account.
import checks from "./fixtures/simphony-guest-checks.json";
import menu from "./fixtures/simphony-menu.json";
import { SimphonyPos, type SimphonyChecks, type SimphonyMenu } from "./simphony";
import { SIMPHONY_CONFIG } from "./simphony-config";
import { SampleError } from "./sample";
import { recording, type SourceRequest, type Transport } from "./transport";

export const SIMPHONY_SAMPLE_DATE = checks.busDt;
/** The menu sync runs at this time each morning, like the automatic ordering run. */
export const SIMPHONY_SYNC_TIME = "06:00";

export { SIMPHONY_CONFIG };

/** Answers the adapter's two requests from the recorded responses, the checks moved to `date`. */
export function simphonySampleTransport(date = SIMPHONY_SAMPLE_DATE): Transport {
  return async (req: SourceRequest) => {
    if (req.system !== "simphony") throw new SampleError(`No sample for ${req.system}.`);
    if (req.method === "GET" && /^\/menus\/LIS01\/rvc\/21$/.test(req.path)) return menu as unknown as SimphonyMenu;
    if (req.method === "POST" && req.path === "/bi/getGuestChecks") {
      if ((req.body as { busDt?: string })?.busDt !== date) return { locRef: "LIS01", busDt: (req.body as { busDt?: string })?.busDt, guestChecks: [] };
      return JSON.parse(JSON.stringify(checks).split(SIMPHONY_SAMPLE_DATE).join(date)) as SimphonyChecks;
    }
    throw new SampleError(`No sample for ${req.method} ${req.path}.`);
  };
}

export function sampleSimphony(date = SIMPHONY_SAMPLE_DATE) {
  const transport = recording(simphonySampleTransport(date));
  return { pos: new SimphonyPos(SIMPHONY_CONFIG, transport), transport };
}
