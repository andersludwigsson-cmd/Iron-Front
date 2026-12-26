import { OfflineEngine } from "./engine/OfflineEngine.js";
import { ClientApp } from "./client/ClientApp.js";

/** Entry point; starts simulation before the in-page client. */
class IronFrontApplication {
  static start() {
    OfflineEngine.boot();
    ClientApp.boot();
  }
}

export { IronFrontApplication };
