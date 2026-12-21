# Novaes Connect — Guia Interno LGPD (Plano de Incidente, RIPD e Fornecedores)

> **Aviso:** este documento é um modelo operacional prático para apoiar a gestão da **NovaesWeb** (não substitui revisão jurídica formal de advogado).
> **Preencha antes de arquivar:**
> - **Controladora:** NovaesWeb (preencher Razão Social / CNPJ)
> - **Encarregado de Dados (DPO / Canal LGPD):** preencher nome e e-mail oficial (ex.: `privacidade@novaesweb.com.br`)
> - **Data de revisão:** 21/12/2026

---

## 1. Plano de Resposta a Incidentes e Vazamentos (3 dias úteis)

Conforme a **Resolução CD/ANPD nº 15/2024**, incidentes de segurança que possam acarretar risco ou dano relevante aos titulares devem ser comunicados à **ANPD** e aos **usuários afetados em até 3 (três) dias úteis** contados da ciência do incidente.

### Passo a passo imediato
1. **Conter (primeira 1 hora):**
   - Revogar e rotacionar chaves afetadas no **Supabase** (`Settings → API Keys`).
   - Encerrar sessões comprometidas (`Authentication → Users` / global sign-out).
   - Se envolver código ou acesso administrativo, trocar imediatamente a senha do Admin e revisar `public.user_roles`.
   - Pausar integrações/Edge Functions suspeitas.
2. **Avaliar (primeiras 24 horas):**
   - Consultar `public.audit_logs` e os logs do Supabase (`Logs → Auth / API / Postgres`).
   - Listar: quais dados foram expostos, quantas contas foram atingidas, período do incidente e se houve dano provável.
3. **Registrar:**
   - Guardar evidências técnicas (datas, horários, SQL/logs, ação de contenção) por no mínimo **5 anos**.
4. **Comunicar (até 3 dias úteis, se houver risco/dano relevante):**
   - Enviar notificação à **ANPD** pelo formulário oficial (`gov.br/anpd`).
   - Enviar e-mail aos usuários afetados explicando de forma clara o ocorrido, os dados afetados, as medidas tomadas e orientações (ex.: trocar senha).

### Modelo rápido de aviso aos usuários
> **Assunto:** Aviso de segurança — Novaes Connect
>
> Olá, [Nome]. Em [data], identificamos um incidente de segurança que pode ter afetado [descrever dados, ex.: e-mail e nome]. **Não coletamos CPF, dados de cartão nem senhas em texto puro.**
>
> Medidas já adotadas: [ex.: revogação de chaves, encerramento de sessões e correção da falha].
>
> Recomendamos que você altere sua senha no aplicativo. Em caso de dúvidas, fale com nosso canal de privacidade: [e-mail oficial].

---

## 2. RIPD Básico — Relatório de Impacto à Proteção de Dados

| Item | Situação real do Novaes Connect |
|---|---|
| **Dados coletados (consumidores)** | Nome, e-mail, telefone/WhatsApp, cidade, bairro, identificador técnico de aparelho (`device_id` aleatório) e histórico de uso de cupons. |
| **Dados NÃO coletados** | CPF, RG, biometria, dados de saúde, origem racial, religião, localização exata contínua em segundo plano, dados de cartão (ficarão no gateway). |
| **Público** | Maiores de **18 anos** (checkbox obrigatório no cadastro). |
| **Finalidades e bases legais** | • Autenticação e acesso aos cupons: *execução de contrato* (Art. 7º, V).<br>• Prevenção a fraudes (1º cupom grátis / indicações): *legítimo interesse* (Art. 7º, IX).<br>• Logs de acesso por 6 meses: *obrigação legal* (Marco Civil, Art. 15; LGPD Art. 7º, II).<br>• Contato comercial de empresas parceiras (`#seja-parceiro`): *procedimentos preliminares de contrato* (Art. 7º, V).<br>• Aceite de termos e comunicações: *execução de contrato / consentimento* (Art. 7º, I e V). |
| **Medidas de segurança** | HTTPS/HSTS, CSP restrita (`vercel.json`), Row Level Security (RLS) em todas as tabelas, separação física em 3 projetos Vercel (Cliente, Business e Admin), `service_role` apenas no servidor (Edge Functions), logout global ao trocar senha, `noindex` nos portais privados. |
| **Risco residual estimado** | **Baixo** (minimização de dados, sem dados sensíveis, sem CPF e sem acesso público a tabelas privadas). |

---

## 3. Fornecedores e DPAs (Acordos de Processamento de Dados)

Arquive em uma pasta privada uma cópia/PDF dos termos de processamento de dados (DPA) de cada fornecedor que processa ou hospeda dados:

- [ ] **Supabase** (banco de dados, autenticação e Edge Functions) — `supabase.com/legal/dpa`
- [ ] **Vercel** (hospedagem dos 3 portais) — `vercel.com/legal/dpa`
- [ ] **GitHub** (repositório privado de código) — `github.com/customer-terms/github-data-protection-agreement`
- [ ] **Asaas** (processamento de pagamentos Pix/cartão e assinaturas — CPF enviado só no checkout, não salvo no banco do clube) — arquivar contrato e DPA da conta Asaas
- [ ] **Provedor de SMTP / e-mails** *(quando ativar: Resend / Brevo)* — baixar DPA na área legal do provedor

---

## 4. Rotina de Retenção e Exclusão

- **Registro de acesso (`public.audit_logs`):** mantido por no mínimo **6 meses** (Marco Civil da Internet, Art. 15). Limpeza opcional após 185 dias via `public.cleanup_expired_access_logs()`.
- **Solicitações LGPD (`public.privacy_requests`):** responder em até **15 dias corridos** (LGPD, Art. 19) pela aba **LGPD & Auditoria** no Admin.
- **Exclusão de conta (`profiles.deletion_scheduled_for`):** contas sem plano pago têm exclusão imediata solicitada; contas com plano ativo seguem até o fim do período já pago e são removidas após o vencimento.
