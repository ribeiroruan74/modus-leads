export const PRODUCT_INTEREST = {
  web: "Modus.Web",
  ai: "Modus.AI",
  flow: "Modus.Flow",
  integrated: "Soluções integradas",
} as const;

export const PRIORITY = { high: "Alta", medium: "Média", low: "Baixa" } as const;

export const SOURCE_LABEL = { url_import: "Importação por URL", manual: "Cadastro manual", csv: "Importação CSV" } as const;

export const CONFIDENCE_LABEL = { high: "Alta", medium: "Média", low: "Baixa" } as const;

export const ACTIVITY_TYPES = {
  call: "Ligação",
  message: "Mensagem enviada",
  email: "E-mail enviado",
  meeting: "Reunião",
  follow_up: "Follow-up",
  note: "Observação",
  stage_change: "Mudança de etapa",
  created: "Cadastro",
  imported: "Importação",
  updated: "Atualização",
} as const;

export const MANUAL_ACTIVITY_TYPES = ["call", "message", "email", "meeting", "follow_up", "note"] as const;

export const CONTACT_KIND_LABEL: Record<string, string> = {
  phone: "Telefone",
  whatsapp: "WhatsApp",
  email: "E-mail",
  form: "Formulário",
  contact_page: "Página de contato",
  instagram: "Instagram",
  linkedin: "LinkedIn",
  facebook: "Facebook",
  youtube: "YouTube",
  tiktok: "TikTok",
  x: "X",
  other_social: "Outra rede",
};

export const SEGMENT_SUGGESTIONS = [
  "Alimentação",
  "Saúde",
  "Odontologia",
  "Estética e beleza",
  "Educação",
  "Varejo",
  "Serviços profissionais",
  "Advocacia",
  "Contabilidade",
  "Construção e engenharia",
  "Imobiliário",
  "Indústria",
  "Tecnologia",
  "Turismo e hotelaria",
  "Automotivo",
  "Logística",
  "Eventos",
  "Fitness",
] as const;
