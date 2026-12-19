/**
 * Catálogo global de disciplinas (sem dados pessoais). VERSÃO: incrementar ao alterar.
 * É uma lista ampla de ESCOLHAS, não um currículo oficial: os níveis são indicativos e não exclusivos.
 * Para Portugal, a oferta curricular real (nomes/anos/variantes) deve ser validada na DGE antes de ser tratada como oficial.
 * Formato: [id estável, área, nome PT, nome EN, aliases (PT/EN/sem acentos), níveis, cor]
 */
export const CATALOG_VERSION = 1;
export type Area = "matematica" | "ciencias" | "linguas" | "humanidades" | "economia" | "tecnologia" | "artes" | "saude" | "profissional";
export type Level = "basico" | "secundario" | "profissional" | "superior";
export const AREAS: Area[] = ["matematica", "ciencias", "linguas", "humanidades", "economia", "tecnologia", "artes", "saude", "profissional"];
export const LEVELS: Level[] = ["basico", "secundario", "profissional", "superior"];
type Color = "teal" | "blue" | "violet" | "rose" | "amber" | "green" | "slate";
const AC: Record<Area, Color> = { matematica: "blue", ciencias: "green", linguas: "rose", humanidades: "amber", economia: "slate", tecnologia: "violet", artes: "rose", saude: "teal", profissional: "slate" };
const B: Level[] = ["basico"], S: Level[] = ["secundario"], P: Level[] = ["profissional"], U: Level[] = ["superior"];
const BS = [...B, ...S], SU = [...S, ...U], ALL = [...B, ...S, ...P, ...U], SPU = [...S, ...P, ...U], BSP = [...B, ...S, ...P];
type Row = [string, Area, string, string, string, Level[]];
const R: Row[] = [
  // Matemática
  ["mat", "matematica", "Matemática", "Mathematics", "maths math matematica", BS],
  ["mat-a", "matematica", "Matemática A", "Mathematics A", "matematica a math a", S],
  ["mat-b", "matematica", "Matemática B", "Mathematics B", "matematica b math b", S],
  ["macs", "matematica", "Matemática Aplicada às Ciências Sociais", "Applied Mathematics for Social Sciences", "macs matematica aplicada ciencias sociais", S],
  ["aritmetica", "matematica", "Aritmética", "Arithmetic", "arithmetic contas calculo mental", ALL],
  ["algebra", "matematica", "Álgebra", "Algebra", "algebra equacoes", ALL],
  ["geometria", "matematica", "Geometria", "Geometry", "geometry", ALL],
  ["trigonometria", "matematica", "Trigonometria", "Trigonometry", "trigonometry seno cosseno", SU],
  ["prob-est", "matematica", "Probabilidades e Estatística", "Probability and Statistics", "estatistica probabilidades statistics probability", ALL],
  ["calculo", "matematica", "Cálculo", "Calculus", "calculo diferencial integral calculus analise matematica", SU],
  ["algebra-linear", "matematica", "Álgebra Linear", "Linear Algebra", "matrizes vetores linear algebra", U],
  ["mat-discreta", "matematica", "Matemática Discreta", "Discrete Mathematics", "discrete math combinatoria grafos", U],
  // Ciências
  ["estudo-meio", "ciencias", "Estudo do Meio", "Environmental Studies", "estudo do meio ambiente social studies", B],
  ["ciencias-naturais", "ciencias", "Ciências Naturais", "Natural Sciences", "natural science ciencias", B],
  ["fisico-quimica", "ciencias", "Físico-Química", "Physical Science (Physics and Chemistry)", "fisico quimica fisica quimica 7 8 9", B],
  ["fq-a", "ciencias", "Física e Química A", "Physics and Chemistry A", "fisica e quimica a fqa physics chemistry", S],
  ["fisica", "ciencias", "Física", "Physics", "fisica physics mecanica", ALL],
  ["quimica", "ciencias", "Química", "Chemistry", "quimica chemistry", ALL],
  ["biologia", "ciencias", "Biologia", "Biology", "biologia biology", ALL],
  ["geologia", "ciencias", "Geologia", "Geology", "geologia geology", SU],
  ["bg", "ciencias", "Biologia e Geologia", "Biology and Geology", "biologia e geologia bg", S],
  ["ciencias-terra", "ciencias", "Ciências da Terra", "Earth Sciences", "earth science terra", ALL],
  ["astronomia", "ciencias", "Astronomia", "Astronomy", "astronomy astrofisica", ALL],
  ["ciencias-ambientais", "ciencias", "Ciências Ambientais", "Environmental Science", "ambiente ecologia environmental", ALL],
  // Línguas
  ["portugues", "linguas", "Português", "Portuguese", "portugues lingua portuguesa", ALL],
  ["plnm", "linguas", "Português Língua Não Materna", "Portuguese as a Non-Native Language", "plnm portugues lingua nao materna", BS],
  ["portugues-estrangeiros", "linguas", "Português para estrangeiros", "Portuguese for Foreigners", "portugues estrangeiros portuguese as a foreign language", ALL],
  ["ingles", "linguas", "Inglês", "English", "ingles english", ALL],
  ["frances", "linguas", "Francês", "French", "frances french", ALL],
  ["espanhol", "linguas", "Espanhol", "Spanish", "espanhol spanish castelhano", ALL],
  ["alemao", "linguas", "Alemão", "German", "alemao german deutsch", ALL],
  ["italiano", "linguas", "Italiano", "Italian", "italiano italian", ALL],
  ["mandarim", "linguas", "Mandarim", "Mandarin", "mandarim chines chinese mandarin", ALL],
  ["japones", "linguas", "Japonês", "Japanese", "japones japanese", ALL],
  ["latim", "linguas", "Latim", "Latin", "latim latin", SU],
  ["literatura", "linguas", "Literatura", "Literature", "literatura literature leitura", ALL],
  ["escrita-comunicacao", "linguas", "Escrita e Comunicação", "Writing and Communication", "redacao escrita criativa writing communication", ALL],
  // Humanidades
  ["historia", "humanidades", "História", "History", "historia history", ALL],
  ["hgp", "humanidades", "História e Geografia de Portugal", "History and Geography of Portugal", "hgp historia geografia portugal", B],
  ["historia-a", "humanidades", "História A", "History A", "historia a history a", S],
  ["historia-b", "humanidades", "História B", "History B", "historia b history b", S],
  ["geografia", "humanidades", "Geografia", "Geography", "geografia geography", ALL],
  ["geografia-a", "humanidades", "Geografia A", "Geography A", "geografia a geography a", S],
  ["filosofia", "humanidades", "Filosofia", "Philosophy", "filosofia philosophy", SU],
  ["psicologia", "humanidades", "Psicologia", "Psychology", "psicologia psychology", SU],
  ["sociologia", "humanidades", "Sociologia", "Sociology", "sociologia sociology", SU],
  ["cidadania", "humanidades", "Cidadania e Desenvolvimento", "Citizenship and Development", "cidadania desenvolvimento citizenship civics", BS],
  ["antropologia", "humanidades", "Antropologia", "Anthropology", "antropologia anthropology", U],
  ["ciencia-politica", "humanidades", "Ciência Política", "Political Science", "ciencia politica politics political science", U],
  // Economia e gestão
  ["economia", "economia", "Economia", "Economics", "economia economics", SPU],
  ["economia-a", "economia", "Economia A", "Economics A", "economia a economics a", S],
  ["contabilidade", "economia", "Contabilidade", "Accounting", "contabilidade accounting", SPU],
  ["gestao", "economia", "Gestão", "Management", "gestao management business", SPU],
  ["empreendedorismo", "economia", "Empreendedorismo", "Entrepreneurship", "empreendedorismo entrepreneurship startups", SPU],
  ["marketing", "economia", "Marketing", "Marketing", "marketing publicidade", SPU],
  ["financas", "economia", "Finanças", "Finance", "financas finance financas pessoais", SPU],
  ["direito", "economia", "Direito", "Law", "direito law juridico", SPU],
  ["administracao", "economia", "Administração", "Administration", "administracao administration administrativo", SPU],
  // Tecnologias e engenharia
  ["tic", "tecnologia", "Tecnologias da Informação e Comunicação (TIC)", "Information and Communication Technology (ICT)", "tic ict informatica tecnologias da informacao", BS],
  ["informatica", "tecnologia", "Informática", "Computing", "informatica computing computadores", ALL],
  ["programacao", "tecnologia", "Programação", "Programming", "programacao programming coding codigo python java", ALL],
  ["cc", "tecnologia", "Ciências da Computação", "Computer Science", "ciencias da computacao computer science cs", SU],
  ["algoritmos", "tecnologia", "Algoritmos e Estruturas de Dados", "Algorithms and Data Structures", "algoritmos estruturas de dados algorithms", SPU],
  ["bd", "tecnologia", "Bases de Dados", "Databases", "bases de dados databases sql", SPU],
  ["redes", "tecnologia", "Redes de Computadores", "Computer Networks", "redes networks", SPU],
  ["ciberseguranca", "tecnologia", "Cibersegurança", "Cybersecurity", "ciberseguranca cybersecurity seguranca informatica", SPU],
  ["eletronica", "tecnologia", "Eletrónica", "Electronics", "eletronica electronics circuitos", SPU],
  ["eletricidade", "tecnologia", "Eletricidade", "Electricity", "eletricidade electricity instalacoes eletricas", SPU],
  ["automacao", "tecnologia", "Automação", "Automation", "automacao automation plc", SPU],
  ["mecanica", "tecnologia", "Mecânica", "Mechanics (Engineering)", "mecanica mechanical engineering", SPU],
  ["mecatronica", "tecnologia", "Mecatrónica", "Mechatronics", "mecatronica mechatronics", SPU],
  ["robotica", "tecnologia", "Robótica", "Robotics", "robotica robotics", ALL],
  ["desenho-tecnico", "tecnologia", "Desenho Técnico", "Technical Drawing", "desenho tecnico technical drawing", SPU],
  ["cad", "tecnologia", "CAD", "CAD (Computer-Aided Design)", "cad desenho assistido por computador autocad", SPU],
  ["engenharia", "tecnologia", "Engenharia", "Engineering", "engenharia engineering", U],
  // Artes e design
  ["ev", "artes", "Educação Visual", "Visual Education", "educacao visual ev", B],
  ["et", "artes", "Educação Tecnológica", "Technology Education", "educacao tecnologica et", B],
  ["desenho-a", "artes", "Desenho A", "Drawing A", "desenho a drawing", S],
  ["hca", "artes", "História da Cultura e das Artes", "History of Culture and the Arts", "historia da cultura e das artes hca art history", S],
  ["musica", "artes", "Música", "Music", "musica music", ALL],
  ["teatro", "artes", "Teatro", "Drama", "teatro drama", ALL],
  ["artes-visuais", "artes", "Artes Visuais", "Visual Arts", "artes visuais visual arts pintura", ALL],
  ["fotografia", "artes", "Fotografia", "Photography", "fotografia photography", ALL],
  ["design", "artes", "Design", "Design", "design grafico", SPU],
  ["multimedia", "artes", "Multimédia", "Multimedia", "multimedia video audio", SPU],
  // Saúde e desporto
  ["ef", "saude", "Educação Física", "Physical Education", "educacao fisica ef pe desporto", ALL],
  ["ciencias-desporto", "saude", "Ciências do Desporto", "Sport Science", "ciencias do desporto sport science", SPU],
  ["anatomia", "saude", "Anatomia", "Anatomy", "anatomia anatomy", SPU],
  ["fisiologia", "saude", "Fisiologia", "Physiology", "fisiologia physiology", SPU],
  ["biomecanica", "saude", "Biomecânica", "Biomechanics", "biomecanica biomechanics", U],
  ["nutricao", "saude", "Nutrição (disciplina académica)", "Nutrition (academic subject)", "nutricao nutrition alimentacao", SPU],
  ["saude-publica", "saude", "Saúde Pública", "Public Health", "saude publica public health", U],
  // Formação geral / profissional
  ["ai", "profissional", "Área de Integração", "Integration Area", "area de integracao ai", P],
  ["fct", "profissional", "Formação em Contexto de Trabalho", "Work-Based Training", "fct estagio formacao em contexto de trabalho internship", P],
  ["seg-higiene", "profissional", "Segurança e Higiene no Trabalho", "Occupational Health and Safety", "seguranca e higiene no trabalho shst safety", P],
  ["projeto", "profissional", "Projeto", "Project", "projeto project pap", [...S, ...P, ...U]],
  ["oficina", "profissional", "Oficina", "Workshop", "oficina workshop pratica laboratorial", P],
  ["metodologia-investigacao", "profissional", "Metodologia de Investigação", "Research Methodology", "metodologia de investigacao research methods", U],
  ["modulo-tecnico", "profissional", "Módulo técnico (personalizável)", "Technical module (customisable)", "modulo tecnico modulo curso profissional", P],
];
export type CatalogEntry = { id: string; area: Area; namePt: string; nameEn: string; aliases: string; levels: Level[]; color: Color; position: number };
export const CATALOG: CatalogEntry[] = R.map(([id, area, namePt, nameEn, aliases, levels], i) => ({ id, area, namePt, nameEn, aliases, levels, color: AC[area], position: i }));
