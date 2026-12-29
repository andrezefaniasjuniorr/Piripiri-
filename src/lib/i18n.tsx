import React, { createContext, useContext, useState } from 'react';
import { AppLang, ChickenCut, FoodSlot, OrderStatus } from '../types';

const TRANSLATIONS = {
  pt: {
    menu: 'Menu',
    orders: 'Pedidos',
    login: 'Entrar',
    logout: 'Sair',
    register: 'Criar Conta',
    client: 'Cliente',
    team: 'Equipa',
    food: 'Comida',
    drinks: 'Bebida',
    combos: 'Combos',
    available: 'Disponível',
    soldOut: 'Esgotado',
    noProducts: 'Sem produtos ainda',
    noOrders: 'Sem pedidos ainda',
    searchPlaceholder: 'Procurar...',
    order: 'Pedir',
    add: 'Adicionar',
    viewCart: 'Ver Carrinho',
    cart: 'Carrinho',
    delivery: 'Entrega',
    pickup: 'Levantar',
    table: 'Mesa',
    cash: 'Dinheiro',
    payment: 'Pagamento',
    total: 'Total',
    payNow: 'Pagar Agora',
    loginAndOrder: 'Entrar e Pedir',
    sending: 'A enviar...',
    paidBtn: 'Já Paguei',
    payIn: 'Pagar em',
    copy: 'Copiar',
    copied: 'Copiado',
    confirmingPay: 'A confirmar pagamento...',
    orderAgain: 'Pedir de Novo',
    chatCounter: 'Chat Balcão',
    chat: 'Chat',
    myOrders: 'Meus Pedidos',
    newOrder: 'Novo Pedido',
    addressPlaceholder: 'Bairro / Casa / Referência',
    chooseZone: 'Escolhe a zona',
    enterAddress: 'Coloca o endereço',
    noPaymentsCfg: 'Sem contas configuradas',
    piece1: '1 Peça',
    halfChicken: 'Meio Frango',
    wholeChicken: 'Frango Completo',
    breast: 'Peito',
    thigh: 'Coxa',
    breast2: '2x Peito',
    thigh2: '2x Coxa',
    mixedCut: '1 Peito + 1 Coxa',
    fullCut: '2 Peitos + 2 Coxas',
    availShort: 'disp.',
    only1Breast: 'Só resta 1 Peito',
    only1Thigh: 'Só resta 1 Coxa',
    useMixed: 'Usar 1 Peito + 1 Coxa',
    received: 'Recebido',
    preparing: 'A Preparar',
    ready: 'Pronto',
    onTheWay: 'A Caminho',
    delivered: 'Entregue',
    cancelled: 'Cancelado',
    waitingPayment: 'Aguarda pagamento',
    accept: 'ACEITAR',
    send: 'ENVIAR',
    clear: 'Limpar',
    soundOn: 'Som Ativo',
    enableSound: 'Ativar Som',
    cancel: 'Cancelar',
    back: 'Voltar',
    requestCancel: 'Pedir Cancelamento',
    sendToOwner: 'Pedir ao Dono',
    reasonPlaceholder: 'Motivo...',
    confirmPaid: 'Confirmar Pago',
    clientPaidAlert: 'Cliente clicou: Já Paguei!',
    timeLabel: 'Tempo',
    noKitchenOrders: 'Sem pedidos na cozinha',
    activeOrders: 'Pedidos Ativos',
    markSoldOut: 'Marcar Esgotado',
    unmarkSoldOut: 'Reativar',
    tempSoldOutTag: 'Esgotado (Balcão)',
    tableOrName: 'Nº Mesa / Nome',
    acceptTime: 'Aceitar Tempo',
    noMessages: 'Sem mensagens ainda',
    writePlaceholder: 'Escrever...',
    noSpicy: 'Sem picante',
    extraSpicy: 'Muito picante',
    arriving: 'Estou a chegar',
    okThanks: 'Ok',
    noSpicyOk: 'Sem picante ok',
    almostReady: 'Quase pronto',
    outNow: 'Já saiu',
    accept30: 'Aceito, 30 min',
    products: 'Produtos',
    stock: 'Stock',
    reports: 'Relatórios',
    config: 'Config',
    counter: 'Balcão',
    kitchen: 'Cozinha',
    owner: 'Dono',
    chickensToday: 'Frangos de Hoje',
    piecesTotal: 'Pedaços Total',
    soldPieces: 'Vendidos',
    remaining: 'Restam',
    apply: 'Aplicar',
    adjustCuts: 'Ajustar Peito / Coxa',
    lowBreastAlert: 'Peito a acabar, só',
    lowThighAlert: 'Coxa a acabar, só',
    counterVsOnline: 'Balcão vs Online',
    online: 'Online',
    closeDay: 'Fechar Dia',
    save: 'Guardar',
    saved: 'Guardado!',
    staffAccess: 'Acesso Equipa',
    confirmPassword: 'Confirmar Senha',
    password: 'Senha (mín. 6)',
    phone: 'Telefone (ex: 841234567)',
    yourName: 'Teu Nome',
    email: 'Email',
    installApp: 'Instalar App',
    addToHome: 'Adicionar à Tela Inicial',
    installNow: 'Instalar',
    noInternet: 'Sem Internet',
    offlineMenuNotice: 'Último menu',
    iosInstallTitle: 'Instalar no iPhone',
    iosStep1: 'Toca em Partilhar',
    iosStep2: 'Adicionar ao Ecrã Principal',
    androidMenuHint: 'Menu ⋮ → Instalar App',
    understood: 'Ok',
    profile: 'Perfil',
    counterProfile: 'Perfil do Balconista',
    saveProfileName: 'Guardar Nome',
    nameLockedHint: 'Nome guardado neste telemóvel',
    nameLockedDesc: 'Para trocar de nome, pede autorização ao Dono.',
    enterYourName: 'Coloca o teu nome',
    requestNameChange: 'Pedir Troca de Nome',
    newNamePlaceholder: 'Novo nome...',
    sendRequest: 'Enviar Pedido',
    pendingApproval: 'Aguarda aprovação do Dono',
    nameChangeApproved: 'Nome atualizado!',
    nameChangeRejected: 'Pedido recusado',
    nameRequests: 'Trocas de Nome',
    approve: 'Aprovar',
    reject: 'Recusar',
    noNameRequests: 'Sem pedidos pendentes',
    kitchenNote: 'Mensagem p/ Cozinha',
    kitchenNotePlaceholder: 'Ex: Sem picante, bem passado, cortar em 4...',
    noteForKitchen: 'Nota',
    wellDone: 'Bem passado',
    cutIn4: 'Cortar em 4',
    packToGo: 'Embalar',
    resetData: 'Resetar Dados',
    resetModalTitle: 'Resetar Dados do Sistema',
    resetModalSubtitle: 'Escolhe o que queres zerar agora.',
    resetOrdersOpt: 'Pedidos, vendas (MT) e numeração',
    resetClosesOpt: 'Histórico de fechos do dia',
    resetChickenSoldOpt: 'Zerar peças vendidas de hoje',
    resetChickenAllOpt: 'Zerar também stock de frango (0)',
    resetLogsOpt: 'Registo de ações (auditoria)',
    resetConfirmCheck: 'Confirmo apagar estes dados permanentemente',
    resetTypeHint: 'Escreve RESET para confirmar',
    resetConfirmBtn: 'Confirmar Reset',
    resetting: 'A limpar...',
    resetSuccess: 'Dados resetados com sucesso!',
    addFoodItem: 'Adicionar Comida',
    otherFood: 'Outros Pratos',
    foodNamePlaceholder: 'Ex: Hambúrguer, Batatas, Sandes...',
    cashierLabel: 'Balconista',
    chatSendError: 'Erro ao enviar mensagem',
    unreadLabel: 'msg',
    chickenItems: 'Frango',
    phoneOrder: 'Pedido Telefone',
    newPhoneOrder: 'Anotar Pedido (Telefone)',
    callerCashier: 'Balconista que ligou',
    callerPlaceholder: 'Ex: João, Ana...',
    customItemPlaceholder: 'Ou escreve o item (ex: 2x Meio Frango)',
    addItem: 'Adicionar Item',
    recordOrder: 'Registar na Cozinha',
    recordedBy: 'Anotado por',
    calledBy: 'Ligou',
    viaPhone: 'Telefone',
    receivedBy: 'Recebido por',
    claimOrder: 'Pegar Pedido',
    cookAcceptedBy: 'Cozinheiro',
    readyBy: 'Pronto por',
    deliveredBy: 'Entregue por',
    teamChat: 'Chat Equipa',
    clientChat: 'Chat Cliente',
    broadcastTitle: 'Mensagem Geral',
    broadcastPlaceholder: 'Escreve aviso para a equipa...',
    sendToAll: 'Enviar Aviso',
    targetTeam: 'Toda Equipa',
    targetCounter: 'Só Balcão',
    targetKitchen: 'Só Cozinha',
    targetEveryone: 'Todos + Clientes',
    announcement: 'Aviso do Dono',
    dismiss: 'OK, Li',
    kitchenProfile: 'Perfil do Cozinheiro',
    newOrderAlert: 'Novo pedido!',
    newMsgAlert: 'Nova mensagem!',
    viewOrders: 'Ver Pedidos',
    recentBroadcasts: 'Avisos Recentes',
    noBroadcasts: 'Sem avisos ainda',
    cookLabel: 'Cozinheiro',
    selectOrTypeName: 'Escolhe ou escreve o nome',
    messagesNav: 'Avisos',
  },
  en: {
    menu: 'Menu',
    orders: 'Orders',
    login: 'Sign In',
    logout: 'Sign Out',
    register: 'Create Account',
    client: 'Customer',
    team: 'Team',
    food: 'Food',
    drinks: 'Drinks',
    combos: 'Combos',
    available: 'Available',
    soldOut: 'Sold Out',
    noProducts: 'No products yet',
    noOrders: 'No orders yet',
    searchPlaceholder: 'Search...',
    order: 'Order',
    add: 'Add',
    viewCart: 'View Cart',
    cart: 'Cart',
    delivery: 'Delivery',
    pickup: 'Pickup',
    table: 'Table',
    cash: 'Cash',
    payment: 'Payment',
    total: 'Total',
    payNow: 'Pay Now',
    loginAndOrder: 'Sign In & Order',
    sending: 'Sending...',
    paidBtn: 'I Paid',
    payIn: 'Pay in',
    copy: 'Copy',
    copied: 'Copied',
    confirmingPay: 'Confirming payment...',
    orderAgain: 'Order Again',
    chatCounter: 'Counter Chat',
    chat: 'Chat',
    myOrders: 'My Orders',
    newOrder: 'New Order',
    addressPlaceholder: 'Area / House / Landmark',
    chooseZone: 'Choose zone',
    enterAddress: 'Enter address',
    noPaymentsCfg: 'No payment accounts',
    piece1: '1 Piece',
    halfChicken: 'Half Chicken',
    wholeChicken: 'Whole Chicken',
    breast: 'Breast',
    thigh: 'Thigh',
    breast2: '2x Breast',
    thigh2: '2x Thigh',
    mixedCut: '1 Breast + 1 Thigh',
    fullCut: '2 Breasts + 2 Thighs',
    availShort: 'avail.',
    only1Breast: 'Only 1 Breast left',
    only1Thigh: 'Only 1 Thigh left',
    useMixed: 'Use 1 Breast + 1 Thigh',
    received: 'Received',
    preparing: 'Preparing',
    ready: 'Ready',
    onTheWay: 'On The Way',
    delivered: 'Delivered',
    cancelled: 'Cancelled',
    waitingPayment: 'Awaiting payment',
    accept: 'ACCEPT',
    send: 'SEND',
    clear: 'Clear',
    soundOn: 'Sound On',
    enableSound: 'Enable Sound',
    cancel: 'Cancel',
    back: 'Back',
    requestCancel: 'Request Cancel',
    sendToOwner: 'Ask Owner',
    reasonPlaceholder: 'Reason...',
    confirmPaid: 'Confirm Paid',
    clientPaidAlert: 'Customer clicked: I Paid!',
    timeLabel: 'Time',
    noKitchenOrders: 'No kitchen orders',
    activeOrders: 'Active Orders',
    markSoldOut: 'Mark Sold Out',
    unmarkSoldOut: 'Restore',
    tempSoldOutTag: 'Sold Out (Counter)',
    tableOrName: 'Table # / Name',
    acceptTime: 'Accept Time',
    noMessages: 'No messages yet',
    writePlaceholder: 'Message...',
    noSpicy: 'No chili',
    extraSpicy: 'Extra spicy',
    arriving: 'Arriving soon',
    okThanks: 'Ok',
    noSpicyOk: 'No chili noted',
    almostReady: 'Almost ready',
    outNow: 'Out for pickup',
    accept30: 'Accepted, 30 min',
    products: 'Products',
    stock: 'Stock',
    reports: 'Reports',
    config: 'Settings',
    counter: 'Counter',
    kitchen: 'Kitchen',
    owner: 'Owner',
    chickensToday: 'Chickens Today',
    piecesTotal: 'Total Pieces',
    soldPieces: 'Sold',
    remaining: 'Left',
    apply: 'Apply',
    adjustCuts: 'Adjust Breast / Thigh',
    lowBreastAlert: 'Breast low, only',
    lowThighAlert: 'Thigh low, only',
    counterVsOnline: 'Counter vs Online',
    online: 'Online',
    closeDay: 'Close Day',
    save: 'Save',
    saved: 'Saved!',
    staffAccess: 'Team Access',
    confirmPassword: 'Confirm Password',
    password: 'Password (min 6)',
    phone: 'Phone (e.g. 841234567)',
    yourName: 'Your Name',
    email: 'Email',
    installApp: 'Install App',
    addToHome: 'Add to Home Screen',
    installNow: 'Install',
    noInternet: 'No Internet',
    offlineMenuNotice: 'Last menu',
    iosInstallTitle: 'Install on iPhone',
    iosStep1: 'Tap Share',
    iosStep2: 'Add to Home Screen',
    androidMenuHint: 'Menu ⋮ → Install App',
    understood: 'Ok',
    profile: 'Profile',
    counterProfile: 'Cashier Profile',
    saveProfileName: 'Save Name',
    nameLockedHint: 'Name saved on this device',
    nameLockedDesc: 'To change name, request Owner approval.',
    enterYourName: 'Enter your name',
    requestNameChange: 'Request Name Change',
    newNamePlaceholder: 'New name...',
    sendRequest: 'Send Request',
    pendingApproval: 'Waiting Owner approval',
    nameChangeApproved: 'Name updated!',
    nameChangeRejected: 'Request rejected',
    nameRequests: 'Name Changes',
    approve: 'Approve',
    reject: 'Reject',
    noNameRequests: 'No pending requests',
    kitchenNote: 'Kitchen Note',
    kitchenNotePlaceholder: 'E.g. No chili, well done, cut in 4...',
    noteForKitchen: 'Note',
    wellDone: 'Well done',
    cutIn4: 'Cut in 4',
    packToGo: 'Pack to go',
    resetData: 'Reset Data',
    resetModalTitle: 'Reset System Data',
    resetModalSubtitle: 'Choose what to clear right now.',
    resetOrdersOpt: 'Orders, sales (MT) and numbering',
    resetClosesOpt: 'Daily closing history',
    resetChickenSoldOpt: 'Reset sold chicken pieces today',
    resetChickenAllOpt: 'Also zero out chicken stock (0)',
    resetLogsOpt: 'Action history (audit logs)',
    resetConfirmCheck: 'I confirm permanently clearing this data',
    resetTypeHint: 'Type RESET to confirm',
    resetConfirmBtn: 'Confirm Reset',
    resetting: 'Clearing...',
    resetSuccess: 'Data reset successfully!',
    addFoodItem: 'Add Food',
    otherFood: 'Other Food',
    foodNamePlaceholder: 'E.g. Burger, Fries, Sandwich...',
    cashierLabel: 'Cashier',
    chatSendError: 'Failed to send message',
    unreadLabel: 'msg',
    chickenItems: 'Chicken',
    phoneOrder: 'Phone Order',
    newPhoneOrder: 'Log Phone Order',
    callerCashier: 'Cashier who called',
    callerPlaceholder: 'E.g. Joao, Ana...',
    customItemPlaceholder: 'Or type item (e.g. 2x Half Chicken)',
    addItem: 'Add Item',
    recordOrder: 'Log in Kitchen',
    recordedBy: 'Logged by',
    calledBy: 'Caller',
    viaPhone: 'Phone',
    receivedBy: 'Received by',
    claimOrder: 'Claim Order',
    cookAcceptedBy: 'Cook',
    readyBy: 'Ready by',
    deliveredBy: 'Delivered by',
    teamChat: 'Team Chat',
    clientChat: 'Client Chat',
    broadcastTitle: 'Broadcast Message',
    broadcastPlaceholder: 'Type message for the team...',
    sendToAll: 'Send Notice',
    targetTeam: 'Whole Team',
    targetCounter: 'Counter Only',
    targetKitchen: 'Kitchen Only',
    targetEveryone: 'All + Clients',
    announcement: 'Owner Notice',
    dismiss: 'Got it',
    kitchenProfile: 'Cook Profile',
    newOrderAlert: 'New order!',
    newMsgAlert: 'New message!',
    viewOrders: 'View Orders',
    recentBroadcasts: 'Recent Notices',
    noBroadcasts: 'No notices yet',
    cookLabel: 'Cook',
    selectOrTypeName: 'Pick or type name',
    messagesNav: 'Notices',
  },
} as const;

export type TranslationKey = keyof typeof TRANSLATIONS.pt;

interface LangContextValue {
  lang: AppLang;
  setLang: (l: AppLang) => void;
  toggleLang: () => void;
  t: (key: TranslationKey) => string;
}

const LangContext = createContext<LangContextValue | null>(null);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<AppLang>(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem('ppt_lang') : null;
    return saved === 'en' ? 'en' : 'pt';
  });

  const setLang = (next: AppLang) => {
    setLangState(next);
    localStorage.setItem('ppt_lang', next);
  };

  const toggleLang = () => setLang(lang === 'pt' ? 'en' : 'pt');

  const t = (key: TranslationKey) => TRANSLATIONS[lang][key] || TRANSLATIONS.pt[key];

  return (
    <LangContext.Provider value={{ lang, setLang, toggleLang, t }}>
      {children}
    </LangContext.Provider>
  );
}

export function useLang() {
  const ctx = useContext(LangContext);
  if (!ctx) throw new Error('useLang must be used inside LanguageProvider');
  return ctx;
}

export function LangSwitchButton() {
  const { lang, setLang } = useLang();
  return (
    <div
      className="inline-flex items-center p-0.5 rounded-lg sm:rounded-xl bg-[#08080A] border border-white/15 shrink-0"
      role="group"
      aria-label="Language"
    >
      <button
        type="button"
        onClick={() => setLang('pt')}
        className={`h-7 px-1.5 sm:h-8 sm:px-2 rounded-md sm:rounded-lg text-[10px] sm:text-[11px] font-bold flex items-center gap-0.5 sm:gap-1 whitespace-nowrap transition-colors ${
          lang === 'pt' ? 'bg-[#FF5500] text-white' : 'text-white/60 hover:text-white'
        }`}
      >
        <span aria-hidden="true">🇲🇿</span>
        PT
      </button>
      <button
        type="button"
        onClick={() => setLang('en')}
        className={`h-7 px-1.5 sm:h-8 sm:px-2 rounded-md sm:rounded-lg text-[10px] sm:text-[11px] font-bold flex items-center gap-0.5 sm:gap-1 whitespace-nowrap transition-colors ${
          lang === 'en' ? 'bg-[#0EA5E9] text-white' : 'text-white/60 hover:text-white'
        }`}
      >
        <span aria-hidden="true">🇬🇧</span>
        EN
      </button>
    </div>
  );
}

export function getFoodSlotLabel(slot: FoodSlot, t: (k: TranslationKey) => string): string {
  if (slot === '1_peca') return t('piece1');
  if (slot === 'meio') return t('halfChicken');
  return t('wholeChicken');
}

export function getCutLabel(cut: ChickenCut, t: (k: TranslationKey) => string): string {
  switch (cut) {
    case 'peito':
      return t('breast');
    case 'coxa':
      return t('thigh');
    case '2peito':
      return t('breast2');
    case '2coxa':
      return t('thigh2');
    case 'misto':
      return t('mixedCut');
    case 'completo':
      return t('fullCut');
  }
}

export function getStatusLabel(status: OrderStatus, t: (k: TranslationKey) => string): string {
  switch (status) {
    case 'aguardando_pagamento':
      return t('waitingPayment');
    case 'recebido':
      return t('received');
    case 'a_preparar':
      return t('preparing');
    case 'pronto':
      return t('ready');
    case 'a_caminho':
      return t('onTheWay');
    case 'entregue':
      return t('delivered');
    case 'cancelado':
      return t('cancelled');
  }
}
