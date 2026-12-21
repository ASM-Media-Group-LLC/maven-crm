# Textos para Apple (borrador del 16/12/2026, build 2)

Nada de esto se ha mandado. Antes de enviarlo lo aprueba Alvaro, y la build 2 ya tiene que estar subida.

## 1. Respuesta al rechazo (guía 2.5.19)

Hello, and thank you for the review.

You were right. The previous build was a native shell that loaded our full web platform, so it could reach modules that our App Store description did not mention. We have corrected this in version 1.0 (build 2).

What was in the web platform and not described: sales and lead management, shared customer inboxes, contacts, modules for managing content creators and the staff who chat on their behalf, staff evaluation, human resources and attendance, finance, and file storage.

What changed in build 2:
- The app no longer loads our website. Its screens are bundled inside the app.
- The modules above are not hidden or switched off: they were removed from the app. They remain available only on the web and desktop versions of Maven, for companies that use them.
- The iPhone app contains only: home, Messenger (chat, voice and video calls), Meet, Cowork (virtual office), calendar, email, notifications and account settings.
- The App Store description now lists these features and says that other modules are not in this app.

We also want to be clear about Cowork. A company's administrators and supervisors can see and hear a Cowork room from the desktop version, including without being shown in the list of people. The iPhone app now states this in the guidelines each person accepts before using the app, and in a notice that stays visible at the top of the screen while they are in a room. On desktop, a company can also set up camera and screen checks during work time; the iPhone app does not perform those checks.

The demo account and steps are in the App Review notes. We are happy to answer any question.

## 2. Notas de revisión

Maven: Team Workspace is a workplace communication app for companies (similar in purpose to Slack or Microsoft Teams). It is free. An organization requests its workspace at https://app.maven-ai.me and its administrators create the accounts, so the app has sign in only: no sign-up and no purchases.

WHAT IS IN THE APP
Home, Messenger (chat, voice and video calls), Meet, Cowork (virtual office), calendar, email, notifications, settings. The screens are bundled in the app; it does not load our website. Our web and desktop versions have more modules (sales and leads, shared inboxes, contacts, content creator management, staff evaluation, human resources, finance, file storage). They are not in the iPhone app.

HOW TO ACCESS (demo account)
Email: alvarostephan+appreview@gmail.com
Password: in the Sign-In Information field.
It belongs to "Northwind Demo", a sample company with sample coworkers (Maya Chen, Sam Patel) and sample chats.
- Messenger: open the chat with Maya Chen and send a message. The chat header menu (⋮) has Report and Block (blocking can be undone there).
- Cowork: open the menu > Cowork to enter the "Northwind HQ" virtual office.
- Meet, Calendar and Mail: open the menu. Mail shows messages only if the company has connected a mailbox.
- Delete account: open the menu > Settings > "Delete my account" at the bottom. Please do not confirm it on the demo account, or tell us and we will restore it.

COWORK, CAMERA AND MICROPHONE
Maven uses background audio for ongoing calls, meetings and Cowork conversations. Start a call and switch apps or lock the screen to check it. Muting stops outgoing voice and hanging up ends the call. The voice session does not start a new recording or turn on a muted microphone.

Cowork is a virtual office with live audio and video rooms. Supervisors can open rooms, invite people, see who is present or on a break, and send notices. Administrators and supervisors can see and hear a room from the desktop version, including without being shown in the list of people. The app says so in the guidelines accepted at first sign in and in a notice always visible in the room. Calls and meetings can be recorded by people with permission; everyone in the call sees a recording indicator.

EXTERNAL SERVICES
Supabase (database, sign in, files), LiveKit (voice and video), Apple Push Notification service, and Zoho Mail (only if a company connects its mailbox).

REGIONS AND INDUSTRY
The app works the same everywhere and is available in English, Spanish, German, French, Italian and Portuguese. It is general workplace software.

## 3. Antes de enviarlo

- Grabar el video con la build 2 (el anterior muestra la versión vieja).
- Probar con la cuenta demo en un iPhone: entrar, una llamada, Cowork y un aviso.
- Cambiar en la tienda la descripción, el texto promocional y las palabras clave (`docs/app-iphone.md`, punto 4).
- Alvaro decide si se agrega a la política de privacidad pública lo de Cowork (hoy no lo dice).
