// Catálogo ilustrativo da etapa 1. Identificadores estáveis para favoritos e histórico.
const categories = {
  Restaurantes:'food', Pizzarias:'pizza', Hamburguerias:'burger', 'Sorveterias':'ice',
  'Açaí':'bowl', Academias:'gym', Barbearias:'cut', 'Salões de beleza':'beauty',
  'Estética':'beauty', 'Clínicas e serviços elegíveis':'health', 'Pet shops':'pets',
  'Lojas de roupas':'fashion', Mercados:'market', Padarias:'bread', Cafeterias:'coffee',
  Oficinas:'car', 'Lava-rápidos':'car', Educação:'education', Lazer:'leisure',
  Serviços:'tag', Tecnologia:'screen', 'Comércio em geral':'homegoods', Viagens:'travel'
}

const occasionOptions = [
  ['familia', 'Família'],
  ['amigos', 'Amigos'],
  ['casal', 'Casal'],
  ['diaadia', 'Dia a dia'],
  ['pet', 'Com o pet'],
  ['bemestar', 'Bem-estar']
]
const occasionLabels = Object.fromEntries(occasionOptions)
const categoryOccasions = {
  Restaurantes: ['familia','amigos','casal'],
  Pizzarias: ['familia','amigos','casal'],
  Hamburguerias: ['amigos','familia'],
  Sorveterias: ['familia','amigos','casal'],
  'Açaí': ['amigos','familia'],
  Academias: ['bemestar','diaadia'],
  Barbearias: ['bemestar','diaadia'],
  'Salões de beleza': ['bemestar'],
  'Estética': ['bemestar','casal'],
  'Clínicas e serviços elegíveis': ['bemestar','diaadia'],
  'Pet shops': ['pet','diaadia'],
  'Lojas de roupas': ['diaadia','familia'],
  Mercados: ['diaadia','familia'],
  Padarias: ['familia','diaadia'],
  Cafeterias: ['amigos','casal','diaadia'],
  Oficinas: ['diaadia'],
  'Lava-rápidos': ['diaadia'],
  Educação: ['diaadia','familia'],
  Lazer: ['familia','amigos','casal'],
  Serviços: ['diaadia'],
  Tecnologia: ['diaadia'],
  'Comércio em geral': ['familia','diaadia'],
  Viagens: ['casal','familia','amigos']
}

const offers = (() => {
  const center='Centro', north='Berto Círio', south='Califórnia'
  const branches = [
    {
      name:'Pizzaria Marco Zero', category:'Pizzarias', type:'Pizza artesanal', founding:true,
      address:'Rua das Fornalhas, 80', neighborhood:center, km:'1,2', openHour:17, closeHour:23,
      photo:'1574071318508-1cdbab80d002', gallery:['pizza2','pizza3'],
      description:'Massas de longa fermentação e pizzas assadas em forno a lenha.',
      deals:[
        {id:'pizza',discount:20,terms:'em pizzas artesanais',products:'Pizzas médias e grandes',rule:'Válido para consumo no salão ou retirada no balcão.'},
        {id:'pizza-dupla',discount:25,terms:'no combo para dois',products:'Pizza grande de dois sabores com duas bebidas',rule:'Escolha sabores tradicionais e consuma no salão.',min:75,photo:'pizza2',clubExclusive:true}
      ]
    },
    {
      name:'Burger Área Verde', category:'Hamburguerias', type:'Hambúrguer artesanal', founding:true,
      address:'Rua das Acácias, 102', neighborhood:north, km:'1,7', openHour:11, closeHour:23,
      photo:'burger', gallery:['burger2'], description:'Hambúrgueres grelhados na hora com molhos da casa e opções vegetarianas.',
      deals:[{id:'burger',allowedStart:'11:00',allowedEnd:'23:00',discount:30,terms:'na primeira compra',products:'Hambúrgueres artesanais',rule:'Válido para um lanche individual, sem extras.',first:true}]
    },
    {
      name:'Academia Evolution', category:'Academias', type:'Musculação e fitness', founding:true,
      address:'Alameda do Esporte, 203', neighborhood:center, km:'1,4', openHour:6, closeHour:23,
      photo:'1534438327276-14e5300c3a48', description:'Musculação, treinos funcionais e aulas coletivas com acompanhamento.',
      deals:[{id:'iron',discount:50,terms:'na primeira mensalidade',products:'Plano mensal individual',rule:'A matrícula é cobrada separadamente.',first:true}]
    },
    {
      name:'Açaí Tropical', category:'Açaí', type:'Açaí e cremes', founding:true,
      address:'Rua dos Frutos, 42', neighborhood:south, km:'1,6', openHour:12, closeHour:22,
      description:'Tigelas de açaí com frutas frescas, cremes e granola crocante.',
      deals:[{id:'acai',discount:25,terms:'em todos os açaís',products:'Tigelas de 300, 500 e 700 ml',rule:'Adicionais são cobrados à parte.'}]
    },
    {
      name:'Barbearia Imperial', category:'Barbearias', type:'Barbearia',
      address:'Rua do Relógio, 73', neighborhood:center, km:'2,0', openHour:9, closeHour:20,
      photo:'1585747860715-2ba37e788b70', description:'Cortes clássicos, degradê e acabamento de barba com hora marcada.',
      deals:[{id:'studio',discount:20,terms:'no corte',products:'Corte com máquina ou tesoura',rule:'Agende o horário antes da visita.'}]
    },
    {
      name:'Pet Mundo Animal', category:'Pet shops', type:'Pet shop',
      address:'Rua das Patas, 54', neighborhood:north, km:'1,1', openHour:8, closeHour:18,
      photo:'pets', description:'Banho, tosa e cuidados de higiene para cães de todos os portes.',
      deals:[{id:'pet',discount:15,terms:'no banho',products:'Banho convencional para cães',rule:'Reserve o banho com um dia de antecedência.'}]
    },
    {
      name:'Auto Prime', category:'Lava-rápidos', type:'Lavagem automotiva',
      address:'Avenida do Parque, 610', neighborhood:south, km:'3,7', openHour:8, closeHour:19,
      photo:'wash', description:'Lavagem externa e higienização interna para carros de passeio.',
      deals:[{id:'lavagem',discount:20,terms:'na lavagem',products:'Lavagem externa simples',rule:'Válido para carros de passeio, sem polimento.'}]
    },
    {
      name:'Café Central', category:'Cafeterias', type:'Cafeteria', founding:true,
      address:'Praça do Encontro, 9', neighborhood:center, km:'0,5', openHour:7, closeHour:20,
      photo:'coffee2',gallery:['cafe','bread'],description:'Cafés especiais de torra artesanal e pães frescos para acompanhar.',
      deals:[{id:'cafe',allowedStart:'08:00',allowedEnd:'17:00',discount:15,terms:'em cafés especiais',products:'Espresso, cappuccino e café coado',rule:'Apenas bebidas preparadas na hora.'}]
    },
    {
      name:'Restaurante Sabor da Casa', category:'Restaurantes', type:'Cozinha brasileira',
      address:'Travessa do Sabor, 265', neighborhood:center, km:'0,9', openHour:11, closeHour:15,
      photo:'lunch', gallery:['bistro'],description:'Almoço caseiro com buffet de saladas, pratos quentes e grelhados.',
      deals:[{id:'almoco',discount:20,terms:'no almoço',products:'Buffet por quilo',rule:'Bebidas e sobremesas são cobradas separadamente.',clubExclusive:true}]
    },
    {
      name:'Sorveteria Polar', category:'Sorveterias', type:'Sorveteria artesanal',
      address:'Rua da Primavera, 110', neighborhood:north, km:'2,2', openHour:13, closeHour:22,
      photo:'polar', description:'Sorvetes cremosos, taças com frutas e sabores da estação.',
      deals:[{id:'polar',discount:30,terms:'em taças de sorvete',products:'Taças individuais tradicionais',rule:'Coberturas extras não estão incluídas.'}]
    },
    {
      name:'Studio Bella', category:'Salões de beleza', type:'Salão de beleza',
      address:'Rua das Pétalas, 83', neighborhood:south, km:'2,6', openHour:9, closeHour:19,
      photo:'salon', description:'Cortes, escovas e hidratação para diferentes texturas de cabelo.',
      deals:[{id:'bella',discount:25,terms:'em serviços selecionados',products:'Escova e hidratação',rule:'Agende o atendimento com antecedência.'}]
    },
    {
      name:'Mercado Conecta', category:'Mercados', type:'Supermercado',
      address:'Rua do Campo, 172', neighborhood:center, km:'0,8', openHour:7, closeHour:22,
      photo:'market',gallery:['bread'],description:'Hortifrúti, padaria e produtos para as compras do dia a dia.',
      deals:[{id:'mercado',discount:10,terms:'em produtos selecionados',products:'Frutas e verduras sinalizadas',rule:'Válido em produtos vendidos por quilo.',min:30}]
    },
    {
      name:'Sorriso da Vila', category:'Clínicas e serviços elegíveis', type:'Clínica odontológica',
      address:'Rua dos Girassóis, 107', neighborhood:north, km:'2,3', openHour:8, closeHour:18,
      photo:'1606811971618-4486d14f3f99', description:'Atendimento odontológico preventivo com horários agendados.',
      deals:[{id:'sorriso',discount:10,terms:'na limpeza dental',products:'Limpeza dental',rule:'Atendimento mediante agendamento e avaliação profissional.',limit:'Uma vez por associado'}]
    },
    {
      name:'Rua das Cores', category:'Lojas de roupas', type:'Moda casual',
      address:'Rua das Estações, 73', neighborhood:center, km:'2,1', openHour:9, closeHour:19,
      photo:'fashion', description:'Roupas leves, acessórios e peças casuais de fabricação local.',
      deals:[{id:'moda',discount:20,terms:'na coleção de verão',products:'Camisetas, vestidos e bermudas',rule:'Válido em peças sem remarcação.'}]
    },
    {
      name:'Cine Aurora', category:'Lazer', type:'Cinema',
      address:'Alameda do Cinema, 307', neighborhood:south, km:'3,4', openHour:14, closeHour:23,
      photo:'leisure', description:'Salas de cinema com sessões dubladas e legendadas.',
      deals:[{id:'cinema',discount:30,terms:'em ingressos 2D',products:'Ingresso inteiro em sessão 2D',rule:'Apresente o benefício na bilheteria antes do pagamento.'}]
    },
    {
      name:'Rota do Sol', category:'Viagens', type:'Agência de turismo',
      address:'Rua dos Viajantes, 422', neighborhood:south, km:'4,2', openHour:9, closeHour:18,
      photo:'travel', description:'Roteiros de natureza e passeios guiados de curta duração.',
      deals:[{id:'viagem',discount:18,terms:'em passeios de um dia',products:'Excursões regionais',rule:'Reserve com pelo menos sete dias de antecedência.'}]
    },
    {
      name:'Giro Certo', category:'Oficinas', type:'Oficina mecânica',
      address:'Avenida das Rodas, 116', neighborhood:north, km:'2,7', openHour:8, closeHour:18,
      photo:'car', description:'Manutenção preventiva e diagnóstico para veículos leves.',
      deals:[{id:'auto',discount:20,terms:'na mão de obra da revisão',products:'Revisão preventiva',rule:'Peças e lubrificantes são cobrados separadamente.'}]
    },
    {
      name:'Fala Mundo', category:'Educação', type:'Escola de idiomas',
      address:'Rua das Letras, 20', neighborhood:center, km:'1,9', openHour:8, closeHour:21,
      photo:'education', description:'Cursos presenciais de idiomas para jovens e adultos.',
      deals:[{id:'curso',discount:25,terms:'na primeira mensalidade',products:'Cursos de inglês e espanhol',rule:'Válido para novos alunos das turmas regulares.',first:true}]
    },
    {
      name:'Casa Serena', category:'Comércio em geral', type:'Móveis e decoração',
      address:'Rua do Conforto, 317', neighborhood:south, km:'3,1', openHour:9, closeHour:19,
      photo:'homegoods', description:'Móveis e acessórios de decoração para a casa.',
      deals:[{id:'casa',discount:15,terms:'em móveis de sala',products:'Sofás e poltronas',rule:'Válido para itens em estoque. Frete à parte.'}]
    },
    {
      name:'Pão da Colina', category:'Padarias', type:'Panificação artesanal',
      address:'Rua dos Trigais, 311', neighborhood:north, km:'1,8', openHour:6, closeHour:20,
      photo:'bread',gallery:['coffee2'],description:'Pães de fermentação natural e fornadas frescas pela manhã.',
      deals:[{id:'pao',discount:15,terms:'em pães especiais',products:'Pães integrais e de sementes',rule:'Retire o pedido no balcão.'}]
    },
    {
      name:'Essência Serena', category:'Estética', type:'Estética corporal',
      address:'Rua dos Lírios, 65', neighborhood:center, km:'0,7', openHour:9, closeHour:19,
      photo:'spa', description:'Espaço de relaxamento e bem-estar com atendimento individual.',
      deals:[{id:'spa',discount:20,terms:'na massagem relaxante',products:'Sessão de 30 minutos',rule:'Reserve um horário antes da visita.'}]
    },
    {
      name:'Retrato de Luz', category:'Serviços', type:'Estúdio fotográfico',
      address:'Avenida das Artes, 333', neighborhood:north, km:'2,5', openHour:9, closeHour:18,
      photo:'service', description:'Ensaios fotográficos para famílias e retratos profissionais.',
      deals:[{id:'foto',discount:20,terms:'no ensaio em estúdio',products:'Pacote de dez fotos digitais',rule:'As impressões são cobradas separadamente.'}]
    },
    {
      name:'Ponto Digital', category:'Tecnologia', type:'Assistência técnica',
      address:'Praça da Inovação, 14', neighborhood:center, km:'0,4', openHour:9, closeHour:19,
      photo:'tech', description:'Assistência e manutenção preventiva de computadores.',
      deals:[{id:'tech',discount:15,terms:'na manutenção de notebooks',products:'Limpeza interna e diagnóstico',rule:'A troca de peças não está incluída.'}]
    },
    {
      name:'Forno da Orla', category:'Pizzarias', type:'Pizza e massas', city:'Porto Alegre, RS',
      address:'Avenida Beira Rio, 410', neighborhood:'Cidade Baixa', km:'2,4', openHour:18, closeHour:23,
      photo:'pizza2', description:'Pizzas de fermentação lenta e massas frescas no centro.',
      deals:[{id:'poa-pizza',discount:20,terms:'em pizzas grandes',products:'Pizzas grandes do cardápio',rule:'Válido no salão ou para retirada.'}]
    },
    {
      name:'Café Farroupilha', category:'Cafeterias', type:'Café especial', city:'Porto Alegre, RS',
      address:'Rua dos Andradas, 88', neighborhood:'Centro Histórico', km:'1,1', openHour:8, closeHour:20,
      photo:'coffee2', description:'Cafés especiais, brunch e doces da casa.',
      deals:[{id:'poa-cafe',discount:15,terms:'no café e brunch',products:'Bebidas e brunch',rule:'Não inclui bebidas alcoólicas.'}]
    },
    {
      name:'Academia Rio Branco', category:'Academias', type:'Musculação', city:'Canoas, RS',
      address:'Avenida Getúlio Vargas, 1500', neighborhood:'Centro', km:'1,8', openHour:6, closeHour:22,
      photo:'1534438327276-14e5300c3a48', description:'Musculação, aulas coletivas e avaliação física.',
      deals:[{id:'canoas-gym',discount:25,terms:'na mensalidade',products:'Plano mensal',rule:'Válido para novos alunos no primeiro mês.'}]
    },
    {
      name:'Padaria Estação Canoas', category:'Padarias', type:'Padaria e confeitaria', city:'Canoas, RS',
      address:'Rua Tiradentes, 220', neighborhood:'Nossa Senhora das Graças', km:'2,0', openHour:6, closeHour:21,
      photo:'bread', description:'Pães artesanais, salgados e café da manhã.',
      deals:[{id:'canoas-padaria',discount:10,terms:'na padaria',products:'Pães e salgados',rule:'Válido até as 11h.'}]
    },
    {
      name:'Burger Batel', category:'Hamburguerias', type:'Hambúrguer', city:'Curitiba, PR',
      address:'Avenida do Batel, 980', neighborhood:'Batel', km:'2,2', openHour:12, closeHour:23,
      photo:'burger2', description:'Hambúrgueres smash e opções vegetarianas.',
      deals:[{id:'cwb-burger',discount:20,terms:'no combo smash',products:'Combos smash',rule:'Um combo por associado.'}]
    },
    {
      name:'Studio Luz Curitiba', category:'Salões de beleza', type:'Cabelo e estética', city:'Curitiba, PR',
      address:'Rua XV de Novembro, 310', neighborhood:'Centro', km:'1,5', openHour:9, closeHour:19,
      photo:'salon', description:'Cortes, coloração e tratamentos capilares.',
      deals:[{id:'cwb-salao',discount:15,terms:'em cortes e hidratação',products:'Cortes e hidratação',rule:'Agendamento obrigatório.'}]
    },
    {
      name:'Mercado Paulista Demo', category:'Mercados', type:'Mercado de bairro', city:'São Paulo, SP',
      address:'Rua Augusta, 640', neighborhood:'Consolação', km:'1,3', openHour:7, closeHour:22,
      photo:'market', description:'Hortifruti, mercearia e padaria no mesmo espaço.',
      deals:[{id:'sp-mercado',discount:8,terms:'nas compras acima de R$ 80',products:'Itens da mercearia',rule:'Não cumulativo com outras promoções.',min:80}]
    },
    {
      name:'Pet Vila Madalena', category:'Pet shops', type:'Banho e tosa', city:'São Paulo, SP',
      address:'Rua Harmonia, 175', neighborhood:'Vila Madalena', km:'2,8', openHour:8, closeHour:18,
      photo:'pets', description:'Banho, tosa e produtos para cães e gatos.',
      deals:[{id:'sp-pet',discount:20,terms:'no banho e tosa',products:'Banho e tosa',rule:'Agendamento pelo estabelecimento.'}]
    },
    {
      name:'Oficina Hamburguesa', category:'Oficinas', type:'Mecânica leve', city:'Novo Hamburgo, RS',
      address:'Avenida Pedro Adams Filho, 505', neighborhood:'Centro', km:'1,9', openHour:8, closeHour:18,
      photo:'car', description:'Revisão, alinhamento e troca de óleo.',
      deals:[{id:'nh-oficina',discount:15,terms:'na revisão básica',products:'Revisão e troca de óleo',rule:'Peças cobradas à parte.'}]
    },
    {
      name:'Padaria Mathias Velho', category:'Padarias', type:'Padaria de bairro', city:'Canoas, RS',
      address:'Avenida Boqueirão, 880', neighborhood:'Mathias Velho', km:'3,1', openHour:6, closeHour:20,
      photo:'bread', description:'Pães, cucas e café da manhã no bairro.',
      deals:[{id:'canoas-mathias',discount:12,terms:'na padaria',products:'Pães e salgados',rule:'Válido até as 11h.'}]
    },
    {
      name:'Burger Igara', category:'Hamburguerias', type:'Hambúrguer', city:'Canoas, RS',
      address:'Avenida Santos Ferreira, 1240', neighborhood:'Igara', km:'2,6', openHour:18, closeHour:23,
      photo:'burger', description:'Hambúrgueres artesanais e porções para a noite.',
      deals:[{id:'canoas-igara',discount:20,terms:'no combo da casa',products:'Combo burger com fritas',rule:'Um combo por associado.'}]
    },
    {
      name:'Mercado Sapucaia', category:'Mercados', type:'Mercado de bairro', city:'Sapucaia do Sul, RS',
      address:'Avenida Primor, 410', neighborhood:'Centro', km:'1,4', openHour:7, closeHour:21,
      photo:'market', description:'Hortifruti, padaria e itens do dia a dia.',
      deals:[{id:'sapucaia-mercado',discount:8,terms:'nas compras acima de R$ 60',products:'Itens da mercearia',rule:'Não cumulativo com outras promoções.',min:60}]
    },
    {
      name:'Café Primor', category:'Cafeterias', type:'Cafeteria', city:'Sapucaia do Sul, RS',
      address:'Rua São Cristóvão, 95', neighborhood:'Primor', km:'2,0', openHour:8, closeHour:19,
      photo:'coffee2', description:'Cafés, salgados e doces da casa.',
      deals:[{id:'sapucaia-cafe',discount:15,terms:'no café da tarde',products:'Bebidas e fatias',rule:'Não inclui bebidas alcoólicas.'}]
    },
    {
      name:'Studio Esteio', category:'Salões de beleza', type:'Cabelo', city:'Esteio, RS',
      address:'Rua 24 de Agosto, 210', neighborhood:'Centro', km:'1,2', openHour:9, closeHour:19,
      photo:'salon', description:'Cortes, escovas e hidratação com hora marcada.',
      deals:[{id:'esteio-salao',discount:15,terms:'em cortes e hidratação',products:'Cortes e hidratação',rule:'Agendamento obrigatório.'}]
    },
    {
      name:'Açaí Tamandaré', category:'Açaí', type:'Açaí', city:'Esteio, RS',
      address:'Avenida Presidente Vargas, 760', neighborhood:'Tamandaré', km:'2,3', openHour:12, closeHour:22,
      description:'Tigelas de açaí com frutas e granola.',
      deals:[{id:'esteio-acai',discount:20,terms:'em tigelas de 500 ml',products:'Tigelas de açaí',rule:'Adicionais cobrados à parte.'}]
    },
    {
      name:'Pizzaria São José', category:'Pizzarias', type:'Pizza', city:'São Leopoldo, RS',
      address:'Rua Independência, 330', neighborhood:'São José', km:'2,1', openHour:18, closeHour:23,
      photo:'pizza2', description:'Pizzas de forno e massas da casa.',
      deals:[{id:'sl-pizza',discount:18,terms:'em pizzas grandes',products:'Pizzas grandes',rule:'Válido no salão ou retirada.'}]
    },
    {
      name:'Academia Rio dos Sinos', category:'Academias', type:'Musculação', city:'São Leopoldo, RS',
      address:'Avenida João Corrêa, 540', neighborhood:'Centro', km:'1,5', openHour:6, closeHour:22,
      photo:'1534438327276-14e5300c3a48', description:'Musculação e aulas coletivas.',
      deals:[{id:'sl-gym',discount:20,terms:'na mensalidade',products:'Plano mensal',rule:'Válido para novos alunos.'}]
    },
    {
      name:'Pet Gravataí', category:'Pet shops', type:'Banho e tosa', city:'Gravataí, RS',
      address:'Avenida Dorival Cândido de Oliveira, 1500', neighborhood:'Centro', km:'1,7', openHour:8, closeHour:18,
      photo:'pets', description:'Banho, tosa e produtos para cães e gatos.',
      deals:[{id:'grava-pet',discount:15,terms:'no banho',products:'Banho convencional',rule:'Agendamento pelo estabelecimento.'}]
    },
    {
      name:'Restaurante Parque dos Anjos', category:'Restaurantes', type:'Comida caseira', city:'Gravataí, RS',
      address:'Rua Ari José Valle, 88', neighborhood:'Parque dos Anjos', km:'3,0', openHour:11, closeHour:15,
      photo:'lunch', description:'Almoço caseiro com buffet de saladas.',
      deals:[{id:'grava-almoco',discount:15,terms:'no buffet',products:'Buffet por quilo',rule:'Bebidas cobradas à parte.'}]
    },
    {
      name:'Barbearia Cachoeirinha', category:'Barbearias', type:'Barbearia', city:'Cachoeirinha, RS',
      address:'Avenida General Flores da Cunha, 1020', neighborhood:'Centro', km:'1,3', openHour:9, closeHour:20,
      photo:'1585747860715-2ba37e788b70', description:'Cortes clássicos e barba com hora marcada.',
      deals:[{id:'cach-barba',discount:20,terms:'no corte',products:'Corte com máquina ou tesoura',rule:'Agende o horário antes da visita.'}]
    },
    {
      name:'Lavagem Vila City', category:'Lava-rápidos', type:'Lavagem automotiva', city:'Cachoeirinha, RS',
      address:'Rua Espírito Santo, 245', neighborhood:'Vila City', km:'2,4', openHour:8, closeHour:18,
      photo:'wash', description:'Lavagem externa e higienização interna.',
      deals:[{id:'cach-lavagem',discount:18,terms:'na lavagem simples',products:'Lavagem externa',rule:'Válido para carros de passeio.'}]
    }
  ]
  const slug = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'').slice(0, 24)
  return branches.flatMap(({deals,...business}) => deals.map(deal => ({
    ...business, city: business.city || 'Nova Santa Rita, RS', unitId:'demo-'+deals[0].id, min:0, first:false, expires:'31/12/2027',
    instagram: business.instagram || ('@' + slug(business.name)),
    rating: business.rating || (4.2 + (slug(business.name).length % 8) / 10),
    reviewCount: business.reviewCount || (18 + slug(business.name).length * 3),
    demo: true,
    occasions: [...(categoryOccasions[business.category] || ['diaadia'])],
    limit:deal.first ? 'Uma vez por associado' : 'Uma vez por mês por associado',
    ...deal
  })))
})()

// Código numérico curto e estável por estabelecimento (ex.: 101, 102, 103...)
const storeCodeMap = new Map()
function rebuildStoreCodes() {
  storeCodeMap.clear()
  const uniqueNames = []
  offers.forEach(o => { if (!uniqueNames.includes(o.name)) uniqueNames.push(o.name) })
  uniqueNames.forEach((n, i) => storeCodeMap.set(n, String(101 + i)))
  offers.forEach(o => { o.storeCode = getStoreCode(o.name) })
}
function getStoreCode(name) {
  if (!name) return ''
  if (storeCodeMap.has(name)) return storeCodeMap.get(name)
  storeCodeMap.set(name, String(101 + storeCodeMap.size))
  return storeCodeMap.get(name)
}
function applyRemoteCatalog(remoteOffers) {
  if (!Array.isArray(remoteOffers) || !remoteOffers.length) return false
  offers.splice(0, offers.length, ...remoteOffers)
  rebuildStoreCodes()
  return true
}
rebuildStoreCodes()


