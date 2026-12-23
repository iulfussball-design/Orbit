ORBIT Komplettpaket – Alle Dateien auf dem neuesten Stand
======================================================

1. index.html -> Aktuelle App mit VAPID Public Key (BDcLErH_zwdvPuPwxxhcDQNNNlKeklB0rd5lxCU42WEmzWkEeD568vGpke5pyq5aVopNvicaW1zikmzCJJIFLdg) und Fehlerausgabe bei /subscribe
2. sw.js       -> Service Worker mit VAPID Public Key und pushsubscriptionchange
3. worker.js   -> Cloudflare Worker (aged-flower-e1d3) mit Logausgabe beim Speichern von device_subscription

Hinweis:
- Im Worker unter Settings -> Variables and Secrets muss PUSH_TOKEN auf "magischesNacho.1" stehen (oder leer sein), und REMINDERS_KV muss als KV-Binding verknüpft sein.
- Worker-URL: https://aged-flower-e1d3.iulfussball-design.workers.dev
