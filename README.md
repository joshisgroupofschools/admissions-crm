# Joshi's Vidyaniketan Admissions CRM

Shared CRM for enquiries, families, walk-ins, follow-ups, admissions and capacity planning.

## How the live app stores data

The GitHub Pages frontend sends record-level requests to the Google Apps Script API. The API validates the shared staff code/session and reads or updates the private Google Sheets database. The browser's old localStorage data is left intact as a rollback copy; it is not the live shared database.

## Simple project commands

- `npm run dev` opens a local development copy.
- `npm test` checks the existing admissions and capacity rules.
- `npm run deploy` builds and publishes the frontend to GitHub Pages.

The Apps Script source is in `apps-script-backend/`. Backend changes are published separately from the frontend using the configured `clasp` project and Apps Script web app deployment. Never place spreadsheet credentials or access tokens in frontend files.

## Main app areas

- `src/App.jsx`: shared app state, sign-in, record editing and saves.
- `src/Dashboard.jsx`: enquiry, walk-in, admissions and follow-up overview.
- `src/Capacity.jsx` and `src/capacityData.js`: capacity planning and school/group/class calculations.
- `src/GuidedForms.jsx`: enquiry and walk-in forms.
- `src/Records.jsx` and `src/RecordTablePopup.jsx`: enquiry, walk-in, follow-up and record views.
- `src/services/backendApi.js`: browser-to-Apps-Script requests.
- `src/services/backendStorage.js`: record mapping and safe record-level synchronization.
- `src/adapters/mockAdapter.js`: preserved localStorage backup and migration source.
