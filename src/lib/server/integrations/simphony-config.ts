// What the Grand Hotel Lumière agreed for Simphony at onboarding: revenue centres, menu item numbers, condiments,
// staff numbers and the room charge tender. Nothing here is a secret, and no Oracle account is connected.
import type { SimphonyConfig } from "./simphony";

export const SIMPHONY_CONFIG: SimphonyConfig = {
  propertyId: "lis", timeZone: "Europe/Lisbon", locRef: "LIS01",
  outlets: { "lis-terrace": { rvcNum: 21, code: "MER" } },
  items: {
    1001: "burger", 1002: "club", 1003: "caesar", 1004: "salmon", 1005: "tenderloin", 1006: "lobster", 1007: "risotto", 1008: "pizza", 1009: "lambchops",
    1012: "fishchips", 1013: "fondant", 1014: "cheesecake", 1015: "fries", 1016: "soup", 1017: "kidspasta",
    2001: "coke", 2002: "oj", 2003: "cappuccino", 2004: "mojito", 2005: "martini", 2006: "wine", 2007: "still", 2008: "sparkling", 2009: "beer",
  },
  modifiers: { 9101: "double", 9201: "no-cheese" },
  staff: { 14671: "MER-S1", 14672: "MER-S2", 14673: "MER-S3" },
  roomTender: ["Room charge"],
};
