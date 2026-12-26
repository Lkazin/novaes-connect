// Documentos legais oficiais do Novaes Connect by NovaesWeb (adequados à LGPD — Lei 13.709/2018)
const legalDocs = (() => {
  const updatedAt = '23/12/2026'
  const termsVersion = '1.3'
  const privacyVersion = '1.1'

  const termsHtml = `
    <div class="legalBody">
      <p><small>Versão ${termsVersion} · Última atualização: ${updatedAt} · Responsável: NovaesWeb</small></p>
      <h3>1. Aceitação dos Termos e Idade Mínima (+18)</h3>
      <p>Ao acessar ou criar uma conta no <strong>Novaes Connect</strong>, você concorda integralmente com estes Termos de Uso e declara ter <strong>18 (dezoito) anos ou mais</strong> (capacidade civil plena para contratação). Não permitimos cadastro de menores de 18 anos sem autorização legal. O registro do seu aceite (data, hora e versão) fica armazenado para fins de comprovação.</p>
      <h3>2. Como funciona o clube</h3>
      <p>O Novaes Connect conecta consumidores a estabelecimentos comerciais parceiros que oferecem descontos e benefícios exclusivos. A navegação pública por lojas e ofertas é gratuita e não exige cadastro.</p>
      <h3>3. Conta, segurança e acesso empresarial nominal</h3>
      <p>Para consumidores individuais, basta criar conta com nome, e-mail, telefone/WhatsApp, cidade e bairro (sem exigir CPF no cadastro). Para <strong>colaboradores vinculados a um Plano Empresarial</strong>, a empresa contratante realiza o pré-cadastro nominal informando nome, CPF e e-mail do funcionário, gerando uma <strong>credencial individual de uso único</strong> intransferível.</p>
      <h3>4. Benefícios, planos, arrependimento e exclusão</h3>
      <ul>
        <li>Quando ativado pela administração, novos cadastros podem utilizar <strong>1 (um) cupom gratuito</strong> de boas-vindas. A oferta de entrada é <strong>15 dias por R$ 4,90</strong>, válida só na primeira assinatura. <strong>Antifraude:</strong> limitado a <strong>1 uso por pessoa, WhatsApp, e-mail normalizado e aparelho</strong> (contas duplicadas são bloqueadas automaticamente).</li>
        <li>O acesso contínuo aos demais benefícios depende de assinatura ativa (ex.: plano individual de <strong>R$ 13,90/mês</strong>, anual de <strong>R$ 152,90</strong> com 1 mês grátis, ou valor vigente na plataforma) com pagamento confirmado pelo provedor autorizado. Funcionário de empresa conveniada pode assinar com 20% de desconto.</li>
        <li>O associado com plano ativo pode usar até <strong>6 (seis) cupons por mês</strong>, com no máximo <strong>1 (um) cupom por loja no mesmo mês</strong>. Ofertas de primeira compra valem uma única vez. O saldo mensal volta no dia 1.</li>
        <li><strong>Direito de arrependimento (CDC, Art. 49):</strong> em contratações online, o consumidor pode solicitar cancelamento em até <strong>7 (sete) dias corridos</strong> após o pagamento da primeira assinatura.</li>
        <li><strong>Exclusão de conta com plano ativo:</strong> ao solicitar exclusão em <em>Meu Perfil → Excluir minha conta</em>, quem possui plano ativo não perde os dias já pagos — a conta continua funcionando até o fim do período e é <strong>excluída automaticamente após o vencimento</strong>, sem renovação.</li>
        <li>Os valores e regras de planos podem ser atualizados pela NovaesWeb, respeitando sempre os ciclos já contratados.</li>
      </ul>
      <h3>5. Programa “Indique e Ganhe” (Regras de Indicação)</h3>
      <ul>
        <li>Cada associado recebe um código exclusivo para convidar amigos.</li>
        <li>A cada <strong>8 (oito) amigos indicados</strong> que criarem conta e <strong>confirmarem assinatura paga</strong>, o associado indicador ganha <strong>1 (um) mês grátis</strong> de assinatura (8 amigos = 1 mês, 16 amigos = 2 meses, e assim por diante).</li>
        <li><strong>Antifraude:</strong> não valem indicações para si mesmo, contas duplicadas (mesmo e-mail/telefone) ou assinaturas canceladas/reembolsadas nos primeiros 7 dias.</li>
        <li>O mês grátis é pessoal, intransferível e não pode ser convertido em dinheiro.</li>
        <li>A NovaesWeb pode auditar indicações e recusar ou cancelar créditos em caso de indício de fraude.</li>
      </ul>
      <h3>6. Regras de uso do QR Code e uso em grupo</h3>
      <ul>
        <li>Cada QR Code ou código numérico é <strong>individual, temporário e de uso único</strong>.</li>
        <li><strong>Várias pessoas na mesa (ex.: 5 amigos):</strong> todas podem aproveitar o desconto, <strong>desde que cada pessoa apresente e valide o seu próprio QR Code individual</strong> no seu celular (não é permitido usar 1 código para a mesa inteira).</li>
        <li>Cada oferta exibe claramente seu <strong>limite por cliente</strong> (uso único ou mensal), <strong>dias permitidos</strong> e <strong>horário de utilização</strong>. A regra do clube prevalece: até 6 cupons por mês e 1 cupom por loja no mês.</li>
        <li>É proibido tentar reutilizar, fraudar ou compartilhar códigos de benefício.</li>
      </ul>
      <h3>7. Responsabilidade das lojas parceiras</h3>
      <p>Cada estabelecimento parceiro define, ativa e mantém suas próprias promoções, preços, nota fiscal e qualidade dos produtos/serviços oferecidos. A NovaesWeb atua como plataforma de divulgação e gestão do clube, podendo pausar empresas ou promoções em caso de descumprimento das regras ou reclamações recorrentes.</p>
      <h3>8. Contas de lojistas (Business)</h3>
      <p>O acesso ao painel Business é criado exclusivamente pela administração da NovaesWeb. O lojista compromete-se a honrar os benefícios ativos publicados e validar corretamente os cupons no caixa.</p>
      <h3>9. Alterações, encerramento e lei aplicável</h3>
      <p>Estes termos são regidos pelas leis brasileiras (incluindo o <strong>Código de Defesa do Consumidor — Lei nº 8.078/1990</strong>, o <strong>Marco Civil da Internet — Lei nº 12.965/2014</strong> e a <strong>LGPD — Lei nº 13.709/2018</strong>). Atualizações serão informadas na plataforma. Contas que violarem estas regras poderão ser suspensas ou encerradas.</p>
      <h3>10. Contato</h3>
      <p>Dúvidas ou solicitações relacionadas a estes termos podem ser enviadas pelo canal de suporte em <strong>Meu Perfil → Meus dados (LGPD)</strong> ou pelos canais oficiais da <strong>NovaesWeb</strong>.</p>
    </div>`

  const privacyHtml = `
    <div class="legalBody">
      <p><small>Versão ${privacyVersion} · Última atualização: ${updatedAt} · Conformidade com a LGPD (Lei nº 13.709/2018) e Marco Civil (Lei nº 12.965/2014)</small></p>
      <h3>1. Dados que coletamos e Base Legal (LGPD, Art. 7º)</h3>
      <p>Coletamos apenas o mínimo necessário (<strong>não exigimos CPF de consumidores individuais para navegar ou criar conta</strong> e <strong>não permitimos cadastro de menores de 18 anos</strong>):</p>
      <ul>
        <li><strong>Cadastro do consumidor</strong> (nome, e-mail, WhatsApp, cidade e bairro): <em>execução de contrato</em> (Art. 7º, V) para criar sua conta, autenticar acesso e liberar benefícios da sua região.</li>
        <li><strong>Colaboradores de Plano Empresarial</strong> (nome, CPF e e-mail fornecidos pelo RH da empresa contratante): <em>execução de contrato e prevenção à fraude</em> (Art. 7º, V e IX) exclusivamente para validar a titularidade individual da vaga corporativa e impedir repasse indevido de códigos, sendo exibido de forma mascarada na carteirinha digital.</li>
        <li><strong>Identificador técnico de aparelho e normalização de contato</strong>: <em>legítimo interesse</em> (Art. 7º, IX) para prevenção a fraudes no 1º cupom grátis e no programa Indique e Ganhe.</li>
        <li><strong>Prova de aceite e registros de acesso</strong> (data, hora, versão dos documentos e eventos de segurança): <em>obrigação legal</em> (Marco Civil, Art. 15 — retenção mínima de <strong>6 meses</strong>; LGPD Art. 7º, II).</li>
        <li><strong>Empresas interessadas (#seja-parceiro)</strong> (nome comercial, endereço, responsável, WhatsApp, e-mail/site opcionais): <em>procedimentos preliminares de contrato</em> (Art. 7º, V) para contato comercial.</li>
        <li><strong>Preferências locais no navegador</strong> (cidade, favoritos, sessão e aviso de cookies): funcionamento essencial e melhoria da experiência. O site usa armazenamento local necessário para login, localização e o próprio aviso.</li>
      </ul>
      <h3>2. Para que usamos seus dados</h3>
      <ul>
        <li>Autenticar seu acesso com segurança.</li>
        <li>Exibir estabelecimentos e benefícios da sua região.</li>
        <li>Registrar indicações, assinaturas, validações de QR Code e provas de aceite.</li>
        <li>Entrar em contato pelo WhatsApp quando uma empresa solicita parceria.</li>
        <li>Receber sugestões privadas dos lojistas no painel administrativo (nunca publicadas no site).</li>
      </ul>
      <h3>3. Com quem compartilhamos (Operadores)</h3>
      <p><strong>Não vendemos seus dados.</strong> Compartilhamos apenas o estritamente necessário com provedores essenciais de infraestrutura sob cláusulas de proteção de dados (DPA): <strong>Supabase</strong> (banco de dados e autenticação), <strong>Vercel</strong> (hospedagem), <strong>Asaas</strong> (processamento seguro de pagamentos Pix/cartão — o CPF exigido pelo Banco Central é enviado diretamente ao Asaas no checkout e <strong>não fica armazenado</strong> no nosso banco) e, futuramente, o provedor de e-mails/SMTP autorizado. Durante a validação de um cupom, a loja parceira vê apenas o mínimo necessário para confirmar o benefício.</p>
      <h3>4. Armazenamento, segurança e incidentes</h3>
      <p>Utilizamos comunicação criptografada (HTTPS/HSTS), cabeçalhos de segurança (CSP), políticas de isolamento por usuário no banco de dados (Row Level Security — RLS), separação de ambientes e armazenamento seguro de senhas. Em caso de incidente relevante de segurança, seguimos nosso plano de resposta com comunicação à ANPD e aos usuários afetados no prazo legal de até <strong>3 dias úteis</strong> (Resolução CD/ANPD nº 15/2024).</p>
      <h3>5. Seus direitos, prazo de 15 dias e exclusão (LGPD, Art. 18 e 19)</h3>
      <p>Você pode solicitar acesso, correção, exportação, oposição ou exclusão dos seus dados diretamente em <strong>Meu Perfil → Meus dados (LGPD)</strong>, com número de protocolo e resposta em até <strong>15 (quinze) dias corridos</strong>.</p>
      <p>Para encerrar sua conta, acesse <strong>Meu Perfil → Excluir minha conta</strong>. Se você possuir um plano pago ativo, sua conta continua disponível até o último dia do período já pago e é <strong>excluída automaticamente após o vencimento</strong>, sem nova cobrança. Registros de acesso e comprovação exigidos por lei permanecem retidos apenas pelo prazo legal (mínimo de 6 meses no Marco Civil).</p>
      <h3>6. Cookies e armazenamento local</h3>
      <p>Usamos armazenamento local do navegador apenas para manter suas preferências de cidade, favoritos, preferência de som no login e sessão autenticada de forma rápida e segura.</p>
      <h3>7. Canal do Encarregado de Dados (DPO) e Contato</h3>
      <p>Para exercer seus direitos de privacidade ou tirar dúvidas sobre proteção de dados, envie uma solicitação pelo módulo <strong>Meu Perfil → Meus dados (LGPD)</strong> (com protocolo e acompanhamento) ou entre em contato com o responsável da <strong>NovaesWeb</strong>.</p>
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
        <li><strong>1º cupom grátis + assinatura:</strong> novos consumidores podem testar 1 benefício grátis (quando ativo); depois, o uso contínuo depende de assinatura confirmada (R$ 13,90/mês ou plano vigente), com até 6 cupons por mês e 1 cupom por loja no mês.</li>
        <li><strong>Separação financeira:</strong> todo o valor das vendas realizadas na loja pertence <strong>100% ao lojista parceiro</strong> (sem comissão da Novaes Connect). Já a mensalidade do aplicativo (ex.: <strong>R$ 13,90/mês</strong>) pertence <strong>exclusivamente à Novaes Connect / NovaesWeb</strong> e não tem vínculo com o faturamento das lojas.</li>
        <li><strong>Privacidade e LGPD:</strong> sugestões enviadas na aba <em>Sugestões</em> são 100% privadas (nunca aparecem no site) e não exigimos CPF sem necessidade legal.</li>
      </ul>
    </div>`

  const helpHtml = `
    <div class="legalBody helpBody">
      <p>Respostas rápidas para usar o clube, pagar, recuperar a senha e entender as regras.</p>
      <details class="helpItem" open>
        <summary>Como uso um desconto?</summary>
        <p>Escolha a loja, toque em <strong>Usar este cupom</strong>, gere o QR Code e mostre no caixa. Cada código vale uma vez.</p>
      </details>
      <details class="helpItem">
        <summary>Quantos cupons posso usar no mês?</summary>
        <p>Com plano ativo, até <strong>6 cupons por mês</strong> e no máximo <strong>1 cupom por loja</strong> no mesmo mês. O saldo volta no dia 1.</p>
      </details>
      <details class="helpItem">
        <summary>O 1º cupom é grátis?</summary>
        <p>Quando a promoção de boas-vindas estiver ligada, a conta nova pode testar 1 cupom. Depois, a entrada é <strong>15 dias por R$ 4,90</strong> e então <strong>R$ 13,90/mês</strong>, ou o valor vigente no app.</p>
      </details>
      <details class="helpItem">
        <summary>Esqueci a senha. O que aparece?</summary>
        <p>No login, a mensagem é sempre <strong>E-mail ou senha incorretos</strong>. Isso protege sua conta. Em <strong>Esqueci minha senha</strong>, se o e-mail estiver cadastrado, enviamos o link.</p>
      </details>
      <details class="helpItem">
        <summary>Como cancelo a assinatura?</summary>
        <p>No Perfil, use <strong>Cancelar minha assinatura</strong>. Na primeira contratação online, você também pode pedir arrependimento em até 7 dias, conforme os Termos.</p>
      </details>
      <details class="helpItem">
        <summary>A loja recusou meu QR. E agora?</summary>
        <p>Confira se o plano está ativo, se a oferta vale naquele dia e horário, e se você ainda tem cupom naquela loja neste mês. Gere um código novo se o anterior expirou.</p>
      </details>
      <details class="helpItem">
        <summary>Quero colocar minha loja no clube</summary>
        <p>A loja entra de graça. Envie o cadastro em <a href="#seja-parceiro">Sou loja</a>. Depois da análise, você recebe o convite, cria a senha, aceita as regras e publica a primeira oferta.</p>
      </details>
      <details class="helpItem">
        <summary>Sou empresa e quero dar o clube aos funcionários</summary>
        <p>A NovaesWeb cria a conta da empresa com o limite de vagas contratado. O RH entra no portal, cadastra cada colaborador com Nome, CPF e E-mail, e o funcionário já ativa escolhendo a empresa + CPF + e-mail (sem precisar de código!).</p>
      </details>
      <p class="helpLinks"><a href="#termos">Termos</a> · <a href="#privacidade">Privacidade</a> · <a href="#regras-parceria">Regras da parceria</a></p>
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
    helpHtml,
    termsVersion,
    privacyVersion,
    partnerRulesVersion,
    screens: {
      termos: () => page('Termos de Uso', 'NOVAES CONNECT · LEGAL', termsHtml),
      privacidade: () => page('Política de Privacidade', 'LGPD · NOVAESWEB', privacyHtml),
      'regras-parceria': () => page('Regras da Parceria', 'NOVAES CONNECT BUSINESS', partnerRulesHtml),
      ajuda: () => page('Central de ajuda', 'NOVAES CONNECT · AJUDA', helpHtml)
    }
  }
})()
