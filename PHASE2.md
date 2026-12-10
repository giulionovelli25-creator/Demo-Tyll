# Phase 2: what hotel groups asked for that is not built

Planned, not built. The demo shows none of these as working, and nothing here has a date until the owner sets one.

1. **Single sign-on with Microsoft Entra ID and Okta.** Today: email and password, with optional two-step sign-in (Settings › Security), and a PIN on shared devices.
2. **A separate environment per hotel group.** Today, each group's records are kept in their own files and checked on every read. A group that needs its own server, database and region gets its own deployment.
3. **A live connection to the group's purchasing platform.** Approved suppliers, catalogues and contract prices with their dates would come from the platform. Today they come from the Excel or CSV import on Suppliers, checked in a preview before anything is saved. Connections lists the platform as planned (`PurchasingPlatformAdapter` in `src/lib/adapters.ts`).
4. **Recipes linked to till items, per hotel.** So that a dish sold at the till uses up its ingredients in that hotel's own recipe and units.
5. **Stock takes per outlet and storeroom, for every hotel in a group.** Today a stock take counts one location of one hotel, the main store or an outlet, and every hotel shares one fixed list of storerooms (walk-in fridge, produce fridge, freezer and so on), taken from the Lisbon demo.
6. **Finance export to SAP and NetSuite.** Today: approved purchase orders, goods receipts and supplier invoices download as CSV or JSON (Connections › Finance export). No accounting system is connected.
