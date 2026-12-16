# OBDeck Web App in Angular

Status: approved
Date: 2026-12-16

The web app moves from React to Angular 22. Look and behaviour stay the same: the browser
tests written for the React version pass unchanged. Everything below the screens (protocol,
emulator, Bluetooth transport, ratings) does not depend on a framework and is kept.

| Area | Before | Now |
|---|---|---|
| State | Zustand | Signals in services |
| Routing | react-router | Angular Router, hash locations as before |
| Texts | i18next | Own service; the compiler checks every key, also in templates |
| Build | Vite | Angular CLI |
| Unit tests | Vitest, Testing Library | The same, started by the Angular CLI |
| Template rules | Oxlint | angular-eslint; Oxlint stays for TypeScript |

Only APIs that are stable in Angular 22 are used, among them Signal Forms and `httpResource`.

Angular sets styles through the DOM, so the server no longer has to allow inline styles.
