# Guia Rápido: E-mails com sua Marca (SMTP), Web Push & App Android (Play Store)

## 1. E-mails bonitos em português (Grátis — Resend ou Brevo)
O Supabase limita e-mails padrão. Para enviar e-mails profissionais com sua marca:
1. Crie uma conta gratuita em **resend.com** (3.000 e-mails/mês grátis) ou **brevo.com**.
2. Em **Supabase → Project Settings → Auth → SMTP Settings**, habilite **Custom SMTP** e preencha host, porta, usuário e senha SMTP do provedor escolhido.
3. Em **Supabase → Authentication → Email Templates**, cole os templates prontos da pasta `docs/email-templates/`:
   - `confirmacao-conta.html` → **Confirm signup**
   - `convite-lojista.html` → **Invite user**
   - `recuperar-senha.html` → **Reset password**

## 2. Notificações Push pelo Admin (`supabase/setup-push.sql`)
1. Execute `supabase/setup-push.sql` no SQL Editor do projeto `dlwmieuyezqnwdqvajrb`.
2. Faça deploy da função `supabase/functions/send-push` com **Verify JWT = OFF**.
3. **Pronto para clientes abertos/em segundo plano:** os avisos enviados em **Admin → Notificações** já aparecem, tocam e mostram toast na hora.
4. *(Opcional)* Para acordar celulares com o navegador **totalmente fechado**, gere chaves VAPID (`npx web-push generate-vapid-keys`) e adicione `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `VAPID_SUBJECT` nos **Secrets** da Edge Function.

## 3. Transformar o site em App Android (Google Play Store / APK)
A base PWA (`manifest.webmanifest`, `sw.js`, ícones `192/512/maskable` e `.well-known/assetlinks.json`) já está publicada em `novaes-connect.vercel.app`.
Quando quiser gerar o APK / `.aab` oficial:
```bash
npm i -g @bubblewrap/cli
cd android-twa
bubblewrap init --manifest https://novaes-connect.vercel.app/manifest.webmanifest
bubblewrap build
```
1. Substitua o placeholder `sha256_cert_fingerprints` em `.well-known/assetlinks.json` pela fingerprint SHA-256 gerada no keystore (ou do Google Play App Signing).
2. Faça push no GitHub (para remover a barra de endereço do Chrome dentro do app Android).
3. Envie o arquivo `app-release-bundle.aab` no **Google Play Console**.
