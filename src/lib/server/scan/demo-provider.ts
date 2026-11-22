// The demo's ScanProvider: reads the demo's own sample photos from prepared results. A photo taken or uploaded is not
// read: it is matched to the sample the screen offers for that step, and the result says so. No service is called.
import type { ScanImage, ScanKind, ScanProvider, ScanResult } from "../../adapters";
import { sampleById } from "./samples";

export class DemoScanProvider implements ScanProvider {
  readonly name = "Demo reader (prepared results for sample photos)";

  async read<K extends ScanKind>(kind: K, image: ScanImage): Promise<ScanResult<K>> {
    const id = image.uploaded ? image.fallbackSampleId : image.sampleId;
    const s = id ? sampleById(id) : undefined;
    if (!s) throw new Error("No sample photo to read.");
    return {
      kind, looksLike: s.looksLike, quality: s.quality, image: `/api/scan/sample/${s.id}`, sampleId: s.id, matchedToSample: !!image.uploaded,
      // A photo of something else is not read as this kind: the screen offers the right capture instead.
      data: (s.looksLike === kind && s.quality === "ok" ? s.data() : null) as ScanResult<K>["data"],
    };
  }
}

/** The provider the screens use. A real document and image reading service would be returned here instead. */
let provider: ScanProvider = new DemoScanProvider();
export const scanProvider = () => provider;
/** For tests: swap in another provider. */
export const setScanProvider = (p: ScanProvider) => { provider = p; };
