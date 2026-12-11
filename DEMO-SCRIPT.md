# Demo script: hotel groups, 11 minutes

For a meeting with an integrations lead (security, data separation, suppliers, currencies, ERP) and a franchise lead (adoption, money and time saved, rollout). Four parts. The order opens on what the group gains, then shows how it works, and ends on security, so the first minute is about value, not settings. Local links assume the preview on port 3290; on the hosted demo, use the same paths.

**Open the demo with http://localhost:3290/?demo=group** (or add `?demo=group` to any page). It always opens as the Regional Manager of Solenne Hotels, whatever role the browser was on before; `?demo=lisbon` opens the single Lisbon hotel. A plain link keeps the last role, which may be a Lisbon one.

Change role with **View the demo as** at the top right. It lists the roles of the company you are in; the other demo company is one entry under **Other demo**. To open the group demo from Lisbon, choose **Open Solenne Hotels** there.

**Easiest way to present:** as the Regional Manager, click **Hotel group** in the tour line at the top of Overview (or **Hotel group tour** in the menu under Settings and help). It resets the demo and walks through the eight steps below in order, switching role by itself; press **Next** at each step. The demo opens straight into the app: there is no sign-in page. Before the meeting, open Settings › Demo data and tours and reset your workspace, so the price alert and orders are as below. Run one local demo at a time in a browser: two demos on different ports of localhost share their cookies and sign each other out.

## Before you start (1 minute)

**Who is in the room and what each wants to see**

- **Franchise lead:** can every hotel roll this out, do teams use it, and what is it worth. Parts 1 and 3.
- **Integrations lead:** data kept apart, currencies, suppliers, what connects and what does not. Parts 2 and 4.

**Open with one sentence:** "Tyll builds the supplier order from stock, sales and expiry, checks the delivery and the invoice, and shows a group what each hotel loses and saves, in its own currency."

**Then one question:** "How do your hotels build tomorrow's order today, and who checks the invoice against what arrived?"

Roles change twice: Regional Manager for part 1 and the start of part 2, Purchasing, Muscat until the end of part 3, then Regional Manager again for part 4.

## 1. The group view across Berlin, Muscat and Dubai (3 minutes)

**Role:** Regional Manager
**Page:** Overview, http://localhost:3290/

1. With **All hotels** chosen at the top, show money lost and saved for the last 30 days, in euros, labelled "All hotels, in EUR at the group's exchange rates". Each hotel is worked out on its own and added up, so the total is the three hotels' figures together.
2. Click **All hotels** at the top left and choose **Solenne Dubai Creek** under Hotel. Amounts change to dirhams for that hotel alone. Set it back to **All hotels** (the choice is remembered).

**Page:** Hotels, http://localhost:3290/group (in the sidebar under Alerts; only the regional manager has it)

3. The strip shows rollout complete in 2 of 3 hotels, the share of people using Tyll this week against four weeks ago, money saved in 30 days and Tyll's value this year, both in euros.
4. Each row is one hotel: rollout steps done, people using Tyll this week, saved and value in the hotel's own currency, and a status. Dubai shows "2 steps to do".
5. Open **Solenne Dubai Creek**. Show:
   - the seven rollout steps, each checked against the hotel's records with its date where one is recorded;
   - automatic ordering still off, with **Open the page** to go straight to it for Dubai (the top bar switches to Dubai; coming back to Hotels returns it to All hotels);
   - use by team: the kitchen is below 60%, by team and never by name;
   - Tyll value this year in dirhams, worked out as on the hotel's Overview.

**Say:** "Every hotel side by side: how far its rollout is, whether its teams are using Tyll, and what it is worth. Nothing here is ticked by hand; the steps come from the hotel's own records, so you see where to send help, never who to blame."

## 2. The Oman hotel: three decimals and a supplier billing in dirhams (3 minutes)

**Role:** Regional Manager
**Page:** Settings, Hotel tab: http://localhost:3290/settings?tab=hotel

1. In **Hotel**, choose **Solenne Muscat Bay**. Show:
   - country Oman;
   - currency OMR with 3 decimals, fixed once the hotel has records;
   - time zone Asia/Muscat;
   - VAT 5%.
2. In **Exchange rates**, show 1 AED in OMR: Harbourline Seafood bills in AED, at a rate set by the group's financial controller, with its date. It is never a live feed. Choose **Solenne Berlin Mitte** to show the rates for the group's euro totals (1 OMR and 1 AED in EUR).

**Role:** Purchasing, Muscat (Salim Al Rawahi)
**Page:** the Harbourline order, http://localhost:3290/forecast?tab=approvals&request=PR-MCT-0001

3. Show the line prices to the baisa (three decimals), with no amount cut off.
4. Under the totals, show "Billed by the supplier in AED", the net in dirhams, and the rate with its date.
5. Optional: open **Deliveries and invoices**, http://localhost:3290/stock?tab=suppliers, then a Harbourline Seafood delivery. It shows "Invoiced in AED" with the same rate and date.

**Say:** "Muscat works in rials to the baisa. The seafood supplier invoices in dirhams, and each order keeps the rate and the date finance set, so an approved amount never moves afterwards."

## 3. Purchasing with approved suppliers and today's contract price (2 minutes)

**Role:** Purchasing, Muscat
**Page:** Suppliers, http://localhost:3290/forecast?tab=suppliers

1. Show **Approved for the group** and **Approved for this hotel** on each supplier, with approved suppliers listed first. Approving is for the regional manager (group) and the hotel's admins (hotel), and is checked on the server.
2. An order from a supplier that is not on the hotel's list says so in the order, before anyone approves it.

**Page:** Catalogue and prices, http://localhost:3290/forecast?tab=catalogue

3. The banner at the top shows salmon fillet from Harbourline going up 7.2% from tomorrow, above the hotel's 5% price rise alert.
4. On the salmon line, show:
   - today's contract price in AED, with its OMR equivalent;
   - "Contract to" its end date;
   - the next price, marked in amber.
5. Click **Price checked**. The alert closes, with your name in the audit log. The new price applies from its start date.
6. Optional: under **Import a price list**, pick an Excel or CSV file. The preview checks every row: unknown items, prices with too many decimals, dates, rises above the alert. Nothing is saved until **Save N prices**.

**Say:** "The price on today's order is the contract in force today. A rise above the limit the group set is caught before it applies, not when the invoice arrives."

## 4. Security (2 minutes)

**Role:** Regional Manager (Katarina Vogel, Solenne Hotels)
**Page:** Settings, Security tab: http://localhost:3290/settings?tab=security

1. Open the **People and access** tab: **Your access** shows the three hotels she sees, Berlin, Muscat and Dubai, and nothing from the Lisbon group. Then go back to the **Security** tab.
2. On **Security**, show:
   - two-step sign-in and how many people use it;
   - data region ("Chosen with each customer") and encryption at rest ("Set by the host"): both are agreed with each customer before go-live, and the panel says they are not confirmed for this demo server, because nothing is assumed;
   - encryption in transit;
   - the line on separate files per hotel group;
   - the log of who did what.
3. In **View the demo as**, under **Other demo**, choose **Open Grand Hotel Lumière, Lisbon**, then come back the same way to **Open Solenne Hotels**. The Solenne records, suppliers and audit entries are not there.

**Say:** "Each hotel group's records live in their own files, and every page and every data request is checked on the server for the person's role and hotel. Hiding a button is never the control."

If asked about uploads: a supplier's Excel price list is read in the browser and is never uploaded. Only the rows go to the server, which checks every one again.

## If there are only 3 minutes

1. Hotels, http://localhost:3290/group: the strip, then open Dubai (1 minute).
2. Catalogue and prices as Purchasing, Muscat: the price rise alert on salmon (1 minute).
3. Security, http://localhost:3290/settings?tab=security: separate files per group, the log of who did what (1 minute).

## The close and the ask

Go back to Hotels in the sidebar and open Dubai again: its two steps to do are the pilot plan. Ask: "Which hotel would you want to start with, and what would make the first eight weeks a success for you?"

Then ask for the next step directly: a Simphony sandbox account for one hotel, and a date for a short pilot. Agree the date before the call ends. Never promise a live connection, a date or a figure that is not on screen.

## Questions to expect

- **"What does it do for my staff, not just my costs?"** On Overview, click the line under the two figures, "hours of work given back". It counts this week's records (orders worked out, deliveries checked, count lines, waste entries, morning briefs) and shows the time each task takes by hand. Say: "The counts are real records; the minutes are our assumption, and nobody is timed." Then switch to a waiter (http://localhost:3290/staff): the first line tells the team what the phone saved them this week.

- **SSO, a separate environment, a live purchasing platform, SAP or NetSuite:** planned, see PHASE2.md. Today, Connections lists the purchasing platform as planned, and the finance export is a file to download (CSV or JSON). No accounting system is connected.
- **Where do exchange rates come from?** Finance sets them in Settings › Hotel. Each order keeps the rate it was made with.
- **Is anything here AI or a live connection?** No. Every figure is simulated data and says so.
