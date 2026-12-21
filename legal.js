// Documentos legais oficiais do Novaes Connect by NovaesWeb (adequados à LGPD — Lei 13.709/2018)
const legalDocs = (() => {
  const updatedAt = '20/12/2026'

  const termsHtml = `
    <div class="legalBody">
      <p><small>Última atualização: ${updatedAt} · Responsável: NovaesWeb</small></p>
      <h3>1. Aceitação dos Termos</h3>
      <p>Ao acessar ou criar uma conta no <strong>Novaes Connect</strong>, você concorda integralmente com estes Termos de Uso. Caso não concorde com alguma condição, não utilize os serviços exclusivos de associados.</p>
      <h3>2. Como funciona o clube</h3>
      <p>O Novaes Connect conecta consumidores a estabelecimentos comerciais parceiros que oferecem descontos e benefícios exclusivos. A navegação pública por lojas e ofertas é gratuita e não exige cadastro.</p>
      <h3>3. Conta e segurança</h3>
      <p>Para utilizar benefícios, é necessário criar uma conta com nome, e-mail, telefone/WhatsApp, cidade e bairro (não exigimos CPF). A autenticação é feita com segurança via <strong>Supabase Auth</strong> e você é responsável por manter sua senha protegida.</p>
      <h3>4. Benefícios, planos e pagamentos</h3>
      <ul>
        <li>Quando ativado pela administração, novos cadastros podem utilizar <strong>1 (um) cupom gratuito</strong> de boas-vindas antes da contratação do plano.</li>
        <li>O acesso contínuo aos demais benefícios depende de assinatura ativa (ex.: plano individual de <strong>R$ 12,00/mês</strong>, ou valor vigente na plataforma) com pagamento confirmado pelo provedor autorizado.</li>
        <li>Os valores e regras de planos podem ser atualizados pela NovaesWeb, respeitando sempre os ciclos já contratados.</li>
      </ul>
      <h3>5. Regras de uso do QR Code e uso em grupo</h3>
      <ul>
        <li>Cada QR Code ou código numérico é <strong>individual, temporário e de uso único</strong>.</li>
        <li><strong>Várias pessoas na mesa (ex.: 5 amigos):</strong> todas podem aproveitar o desconto, <strong>desde que cada pessoa apresente e valide o seu próprio QR Code individual</strong> no seu celular (não é permitido usar 1 código para a mesa inteira).</li>
        <li>Cada oferta exibe claramente seu <strong>limite por cliente</strong> (uso único, diário, semanal ou mensal), <strong>dias permitidos</strong> e <strong>horário de utilização</strong>.</li>
        <li>É proibido tentar reutilizar, fraudar ou compartilhar códigos de benefício.</li>
      </ul>
      <h3>6. Responsabilidade das lojas parceiras</h3>
      <p>Cada estabelecimento parceiro define, ativa e mantém suas próprias promoções, preços e qualidade dos produtos/serviços oferecidos. A NovaesWeb atua na administração da plataforma e pode pausar empresas ou promoções em caso de descumprimento das regras.</p>
      <h3>7. Contas de lojistas (Business)</h3>
      <p>O acesso ao painel Business é criado exclusivamente pela administração da NovaesWeb. O lojista compromete-se a honrar os benefícios ativos publicados e validar corretamente os cupons no caixa.</p>
      <h3>8. Alterações e encerramento</h3>
      <p>Estes termos podem ser atualizados para refletir melhorias legais ou operacionais. Contas que violarem estas regras poderão ser suspensas ou encerradas.</p>
      <h3>9. Contato</h3>
      <p>Dúvidas ou solicitações relacionadas a estes termos podem ser enviadas pelos canais oficiais da <strong>NovaesWeb</strong>.</p>
    </div>`

  const privacyHtml = `
    <div class="legalBody">
      <p><small>Última atualização: ${updatedAt} · Conformidade com a LGPD (Lei nº 13.709/2018)</small></p>
      <h3>1. Dados que coletamos</h3>
      <ul>
        <li><strong>Consumidores:</strong> nome completo, e-mail, telefone/WhatsApp, cidade e bairro (não solicitamos CPF sem necessidade legal).</li>
        <li><strong>Empresas interessadas (#seja-parceiro):</strong> nome comercial, categoria, endereço, responsável, WhatsApp, e-mail opcional e Instagram/site opcional.</li>
        <li><strong>Preferências locais no navegador:</strong> cidade selecionada, ofertas salvas (favoritas) e aviso inicial já visualizado.</li>
      </ul>
      <h3>2. Para que usamos seus dados</h3>
      <ul>
        <li>Autenticar seu acesso com segurança (via <strong>Supabase Auth</strong>).</li>
        <li>Exibir estabelecimentos e benefícios da sua região.</li>
        <li>Registrar indicações, assinaturas e validações de QR Code.</li>
        <li>Entrar em contato pelo WhatsApp quando uma empresa solicita parceria.</li>
        <li>Receber sugestões privadas dos lojistas no painel administrativo (nunca publicadas no site).</li>
      </ul>
      <h3>3. Com quem compartilhamos</h3>
      <p><strong>Não vendemos seus dados.</strong> Compartilhamos apenas o estritamente necessário com serviços essenciais de infraestrutura (como o <strong>Supabase</strong> para banco de dados e autenticação) e, durante a validação de um cupom, o mínimo necessário para o funcionário da loja confirmar o benefício.</p>
      <h3>4. Armazenamento e segurança</h3>
      <p>Utilizamos comunicação criptografada (HTTPS), políticas de isolamento por usuário no banco de dados (Row Level Security — RLS) e armazenamento seguro de senhas. Nunca expomos chaves administrativas no navegador.</p>
      <h3>5. Seus direitos (LGPD)</h3>
      <p>A qualquer momento você pode solicitar: acesso aos seus dados, correção de informações incompletas, revogação de consentimento e exclusão definitiva da sua conta e dados pessoais (salvo registros que precisem ser mantidos por obrigação legal).</p>
      <h3>6. Cookies e armazenamento local</h3>
      <p>Usamos armazenamento local do navegador apenas para manter suas preferências de cidade, favoritos e sessão autenticada de forma rápida e segura.</p>
      <h3>7. Contato do responsável</h3>
      <p>Para exercer seus direitos de privacidade ou solicitar exclusão de dados, entre em contato com a equipe <strong>NovaesWeb</strong>.</p>
    </div>`

  const partnerRulesVersion = '1.0'
  const partnerRulesHtml = `
    <div class="legalBody">
      <p><small>Versão ${partnerRulesVersion} · Vigente desde ${updatedAt} · Novaes Connect by NovaesWeb</small></p>
      <h3>Bloco 1 — Regras do Lojista Parceiro (Business)</h3>
      <ul>
        <li><strong>Participação gratuita:</strong> você não paga mensalidade nem comissão para aparecer no clube, comprometendo-se a oferecer vantagens reais aos associados.</li>
        <li><strong>Honrar o desconto publicado:</strong> toda promoção com status <em>Ativa</em> deve ser cumprida exatamente como anunciada (percentual, itens participantes, horário e valor mínimo), sem taxas surpresa.</li>
        <li><strong>Validação pelo QR Code:</strong> confira e valide o código do cliente sempre <strong>antes</strong> do pagamento, evitando uso duplicado. Em mesas com várias pessoas (ex.: 5 amigos), cada pessoa com o app deve mostrar o <strong>próprio QR Code individual</strong>.</li>
        <li><strong>Limite, dias e horários claros:</strong> defina exatamente o limite por cliente (uso único, diário, semanal ou mensal), os dias da semana e o horário permitido para cada promoção.</li>
        <li><strong>Cardápio, preços e fotos verdadeiros:</strong> as imagens e descrições devem corresponder ao seu estabelecimento real, sem violar marcas de terceiros.</li>
        <li><strong>Respeito a cupons já gerados:</strong> você pode pausar ou desativar promoções quando precisar, mas deve honrar quem já gerou um QR Code válido naquele momento.</li>
        <li><strong>Atendimento respeitoso:</strong> recusar benefício ativo sem justificativa pode resultar em suspensão ou remoção da loja.</li>
        <li><strong>Sigilo do acesso Business:</strong> o login criado pela NovaesWeb é individual da sua empresa e não deve ser compartilhado com terceiros não autorizados.</li>
      </ul>
      <h3>Bloco 2 — Regras Próprias da Novaes Connect (NovaesWeb)</h3>
      <ul>
        <li><strong>Separação Admin × Lojista:</strong> a NovaesWeb cuida das imagens, categorias, aprovação/pausa de lojas, planos, leads e suporte; o lojista define seus descontos, produtos participantes e regras da oferta.</li>
        <li><strong>Padrão de qualidade:</strong> a NovaesWeb pode solicitar ajuste de imagem ou pausar lojas/ofertas com informações enganosas, fotos impróprias ou reclamações recorrentes.</li>
        <li><strong>1º cupom grátis + assinatura:</strong> novos consumidores podem testar 1 benefício grátis (quando ativo); depois, o uso contínuo depende de assinatura confirmada (R$ 12,00/mês ou plano vigente).</li>
        <li><strong>Separação financeira:</strong> todo o valor das vendas realizadas na loja pertence <strong>100% ao lojista parceiro</strong> (sem comissão da Novaes Connect). Já a mensalidade do aplicativo (ex.: <strong>R$ 12,00/mês</strong>) pertence <strong>exclusivamente à Novaes Connect / NovaesWeb</strong> e não tem vínculo com o faturamento das lojas.</li>
        <li><strong>Privacidade e LGPD:</strong> sugestões enviadas na aba <em>Sugestões</em> são 100% privadas (nunca aparecem no site) e não exigimos CPF sem necessidade legal.</li>
      </ul>
    </div>`

  function page(title, eyebrow, bodyHtml) {
    return `<div class="pnPartnerPage legalPage">
      <div class="pnHead">
        <div>
          <span class="pnEyebrow">${eyebrow}</span>
          <h1>${title}</h1>
        </div>
        <a class="pnBack" href="#inicio">Voltar</a>
      </div>
      <section class="pnCard">${bodyHtml}</section>
    </div>`
  }

  return {
    termsHtml,
    privacyHtml,
    partnerRulesHtml,
    partnerRulesVersion,
    screens: {
      termos: () => page('Termos de Uso', 'NOVAES CONNECT · LEGAL', termsHtml),
      privacidade: () => page('Política de Privacidade', 'LGPD · NOVAESWEB', privacyHtml),
      'regras-parceria': () => page('Regras da Parceria', 'NOVAES CONNECT BUSINESS', partnerRulesHtml)
    }
  }
})()
