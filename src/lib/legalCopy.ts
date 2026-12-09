import type { Language } from "./i18n";

export type LegalCopy = {
  privacy: string;
  terms: string;
  community: string;
  privacySections: Array<{ heading: string; body: string }>;
  termsSections: Array<{ heading: string; body: string }>;
  ageCheck: string;
  termsCheck: string;
  deleteRequest: string;
  support: string;
  healthNote: string;
};

const copy: Record<Language, LegalCopy> = {
  en: {
    privacy: "Privacy & data",
    terms: "Terms & community rules",
    community: "Community rules",
    privacySections: [
      { heading: "What the app stores", body: "Account email and sign-in details are handled by Supabase. Your username and optional profile photo are stored with your account. Training entries, exercise sets, nutrition logs and goals are saved in this browser when you use local mode, or in your Supabase account when signed in. Routines and nutrition goals are saved in this browser in local mode or in Supabase when signed in. Your appearance and language preferences are stored on this device. Community posts, replies, reactions, reports, blocks and moderation records are stored in Supabase." },
      { heading: "Cookies and device storage", body: "The web app uses browser storage to keep local entries, routines and settings, and the sign-in provider stores a session so your account stays connected. These technologies support features you choose to use. The app does not currently use advertising or analytics cookies." },
      { heading: "Why and with whom data is used", body: "The app uses this information to provide training, nutrition, account-sync and community features, and to keep the community safe. Supabase provides authentication, database and private photo storage. Food searches are sent through the app’s Supabase function to USDA FoodData Central. Exercise searches are sent through a Supabase function to WorkoutX; exercise videos and thumbnails may load from the media host provided by WorkoutX. Community content is visible to signed-in members, and moderators can review content and reports. The app does not currently include advertising or analytics." },
      { heading: "Your choices, storage and deletion", body: "Local-mode entries stay in this browser until you clear them. Signing in does not automatically upload local entries; you choose whether to import them. Account data remains in your account until you delete entries or request account deletion. To request access, correction or deletion of account data, email vitorandrade0926@gmail.com from the account email and include your username. A request is handled by the app operator; this link does not instantly erase cloud data. Local browser storage can be cleared using your browser’s site-data controls." },
      { heading: "Sensitive information", body: "Workout and nutrition logs can reveal personal information. Only enter details you are comfortable storing in the app. Glowing Palm Tree is a tracking tool, not medical advice, diagnosis or treatment." },
      { heading: "Age", body: "Accounts are for people aged 13 or older. If you are under 18, ask a parent or guardian before using the account or community features. Do not post personal contact details or information about another person." },
    ],
    termsSections: [
      { heading: "Using the app", body: "You must be at least 13 to create an account. Keep your sign-in details secure and provide a username that does not impersonate someone else. You are responsible for entries and posts made from your account." },
      { heading: "Community rules", body: "Be respectful. No harassment, hate, threats, sexual exploitation, spam, unlawful content, dangerous instructions, medical claims or sharing another person’s private information. Post only content you have permission to share. Members can report or block content; moderators may hide or remove content and restrict accounts to protect members." },
      { heading: "Your content and service limits", body: "You keep ownership of content you post. You allow the service to display it to signed-in members and moderators as needed to operate the community. The app is provided as a personal tracking and community tool; data and exercise demonstrations may be incomplete or unavailable. It is not a substitute for professional medical or coaching advice." },
    ],
    ageCheck: "I confirm that I am at least 13 years old.",
    termsCheck: "I agree to the Terms & community rules and have read the Privacy & data notice.",
    deleteRequest: "Request account and data deletion",
    support: "Privacy or account question? Email support",
    healthNote: "Personal training and nutrition tracking only. Not medical advice.",
  },
  pt: {
    privacy: "Privacidade e dados",
    terms: "Termos e regras da comunidade",
    community: "Regras da comunidade",
    privacySections: [
      { heading: "O que a aplicação guarda", body: "O Supabase processa o e-mail e os dados de acesso da conta. O nome de utilizador e a fotografia de perfil opcional ficam associados à conta. Os registos de treino, séries, alimentação e objetivos são guardados neste navegador no modo local ou na conta Supabase quando inicia sessão. As rotinas e os objetivos de nutrição são guardados neste navegador no modo local ou no Supabase quando inicia sessão. As preferências de aparência e idioma ficam neste dispositivo. Publicações, respostas, reações, denúncias, bloqueios e registos de moderação ficam no Supabase." },
      { heading: "Cookies e armazenamento no dispositivo", body: "A aplicação web usa o armazenamento do navegador para guardar registos locais, rotinas e preferências; o serviço de início de sessão guarda uma sessão para manter a conta ligada. Estas tecnologias permitem as funções que escolhe utilizar. Atualmente, a aplicação não usa cookies de publicidade nem de análise." },
      { heading: "Utilização e serviços", body: "Os dados são usados para disponibilizar treino, nutrição, sincronização e comunidade, e para proteger a comunidade. O Supabase fornece autenticação, base de dados e armazenamento privado de fotografias. As pesquisas de alimentos passam pela função Supabase da aplicação para o USDA FoodData Central. As pesquisas de exercícios passam por uma função Supabase para o WorkoutX; vídeos e miniaturas podem ser carregados do servidor multimédia do WorkoutX. O conteúdo da comunidade é visível para membros com sessão iniciada e os moderadores podem rever conteúdo e denúncias. Atualmente, a aplicação não inclui publicidade nem análise de utilização." },
      { heading: "Escolhas, armazenamento e eliminação", body: "Os registos locais permanecem neste navegador até serem apagados. Iniciar sessão não carrega automaticamente esses registos; decide se os quer importar. Os dados da conta permanecem na conta até apagar registos ou pedir a eliminação da conta. Para pedir acesso, correção ou eliminação, envie um e-mail de vitorandrade0926@gmail.com a partir do e-mail da conta e indique o nome de utilizador. O pedido é tratado pelo responsável da aplicação; esta ligação não apaga imediatamente os dados na nuvem. Pode apagar o armazenamento local nas definições de dados do site do navegador." },
      { heading: "Informação sensível", body: "Os registos de treino e alimentação podem revelar informação pessoal. Registe apenas dados que aceita guardar na aplicação. A Glowing Palm Tree é uma ferramenta de acompanhamento, não presta aconselhamento, diagnóstico ou tratamento médico." },
      { heading: "Idade", body: "As contas destinam-se a pessoas com pelo menos 13 anos. Se tiver menos de 18 anos, peça orientação a um progenitor ou tutor antes de usar a conta ou a comunidade. Não publique contactos pessoais nem informações de outras pessoas." },
    ],
    termsSections: [
      { heading: "Utilização da aplicação", body: "Tem de ter pelo menos 13 anos para criar uma conta. Proteja os seus dados de acesso e escolha um nome de utilizador que não se faça passar por outra pessoa. É responsável pelos registos e publicações feitos na sua conta." },
      { heading: "Regras da comunidade", body: "Seja respeitoso. Não são permitidos assédio, ódio, ameaças, exploração sexual, spam, conteúdo ilegal, instruções perigosas, alegações médicas ou divulgação de informação privada de terceiros. Publique apenas conteúdo que tem autorização para partilhar. Os membros podem denunciar ou bloquear conteúdo; os moderadores podem ocultar ou remover conteúdo e restringir contas para proteger os membros." },
      { heading: "Conteúdo e limites do serviço", body: "Mantém a titularidade do conteúdo que publica. Autoriza o serviço a apresentá-lo a membros com sessão iniciada e moderadores para operar a comunidade. A aplicação é uma ferramenta pessoal de registo e comunidade; os dados e demonstrações podem estar incompletos ou indisponíveis. Não substitui aconselhamento médico ou de treino profissional." },
    ],
    ageCheck: "Confirmo que tenho pelo menos 13 anos.",
    termsCheck: "Aceito os Termos e regras da comunidade e li o aviso de Privacidade e dados.",
    deleteRequest: "Pedir eliminação da conta e dos dados",
    support: "Dúvidas sobre privacidade ou conta? Contacte o suporte",
    healthNote: "Acompanhamento pessoal de treino e nutrição. Não é aconselhamento médico.",
  },
  fr: {
    privacy: "Confidentialité et données",
    terms: "Conditions et règles de la communauté",
    community: "Règles de la communauté",
    privacySections: [
      { heading: "Données enregistrées", body: "Supabase traite l’adresse e-mail et les informations de connexion. Le nom d’utilisateur et la photo de profil facultative sont associés au compte. En mode local, les séances, séries, journaux alimentaires et objectifs sont enregistrés dans ce navigateur ; lorsque vous êtes connecté, ils sont enregistrés dans votre compte Supabase. Les programmes et objectifs nutritionnels sont enregistrés dans ce navigateur en mode local ou dans Supabase lorsque vous êtes connecté. Les préférences d’apparence et de langue restent sur cet appareil. Les publications, réponses, réactions, signalements, blocages et actions de modération sont stockés dans Supabase." },
      { heading: "Cookies et stockage sur l’appareil", body: "L’application web utilise le stockage du navigateur pour conserver les entrées locales, les programmes et les préférences ; le service de connexion conserve une session pour maintenir le compte connecté. Ces technologies prennent en charge les fonctions que vous choisissez. L’application n’utilise actuellement ni cookies publicitaires ni cookies d’analyse." },
      { heading: "Utilisation et services", body: "Ces données servent aux fonctions d’entraînement, de nutrition, de synchronisation et de communauté, ainsi qu’à la sécurité de la communauté. Supabase fournit l’authentification, la base de données et le stockage privé des photos. Les recherches d’aliments passent par une fonction Supabase vers USDA FoodData Central. Les recherches d’exercices passent par une fonction Supabase vers WorkoutX ; les vidéos et miniatures peuvent être chargées depuis l’hébergeur média fourni par WorkoutX. Le contenu communautaire est visible par les membres connectés ; les modérateurs peuvent consulter le contenu et les signalements. L’application n’inclut actuellement ni publicité ni analyse d’audience." },
      { heading: "Choix, stockage et suppression", body: "Les entrées locales restent dans ce navigateur jusqu’à leur suppression. La connexion ne les importe pas automatiquement ; vous choisissez de les importer ou non. Les données du compte restent dans celui-ci jusqu’à la suppression des entrées ou une demande de suppression du compte. Pour demander l’accès, la rectification ou la suppression, écrivez à vitorandrade0926@gmail.com depuis l’adresse e-mail du compte en indiquant votre nom d’utilisateur. La demande est traitée par le responsable de l’application ; ce lien n’efface pas immédiatement les données en ligne. Vous pouvez effacer le stockage local dans les paramètres de données du site de votre navigateur." },
      { heading: "Informations sensibles", body: "Les journaux d’entraînement et d’alimentation peuvent révéler des informations personnelles. N’enregistrez que les informations que vous acceptez de stocker dans l’application. Glowing Palm Tree est un outil de suivi, pas un service médical, un diagnostic ou un traitement." },
      { heading: "Âge", body: "Les comptes sont réservés aux personnes âgées d’au moins 13 ans. Si vous avez moins de 18 ans, demandez conseil à un parent ou tuteur avant d’utiliser le compte ou la communauté. Ne publiez pas de coordonnées personnelles ni d’informations sur autrui." },
    ],
    termsSections: [
      { heading: "Utilisation de l’application", body: "Vous devez avoir au moins 13 ans pour créer un compte. Protégez vos identifiants et choisissez un nom d’utilisateur qui n’usurpe pas l’identité d’autrui. Vous êtes responsable des entrées et publications de votre compte." },
      { heading: "Règles de la communauté", body: "Respectez les autres. Le harcèlement, la haine, les menaces, l’exploitation sexuelle, le spam, les contenus illégaux, les instructions dangereuses, les affirmations médicales et la divulgation d’informations privées sont interdits. Publiez uniquement du contenu que vous êtes autorisé à partager. Les membres peuvent signaler ou bloquer du contenu ; les modérateurs peuvent le masquer ou le supprimer et restreindre des comptes pour protéger les membres." },
      { heading: "Contenu et limites du service", body: "Vous restez propriétaire du contenu que vous publiez. Vous autorisez le service à l’afficher aux membres connectés et aux modérateurs pour faire fonctionner la communauté. L’application est un outil personnel de suivi et de communauté ; les données et démonstrations peuvent être incomplètes ou indisponibles. Elle ne remplace pas un avis médical ou professionnel." },
    ],
    ageCheck: "Je confirme avoir au moins 13 ans.",
    termsCheck: "J’accepte les Conditions et règles de la communauté et j’ai lu l’avis Confidentialité et données.",
    deleteRequest: "Demander la suppression du compte et des données",
    support: "Question sur la confidentialité ou le compte ? Contacter l’assistance",
    healthNote: "Suivi personnel de l’entraînement et de la nutrition. Pas un avis médical.",
  },
  ru: {
    privacy: "Конфиденциальность и данные",
    terms: "Условия и правила сообщества",
    community: "Правила сообщества",
    privacySections: [
      { heading: "Какие данные хранит приложение", body: "Supabase обрабатывает адрес электронной почты и данные входа. Имя пользователя и необязательная фотография профиля связаны с аккаунтом. В локальном режиме тренировки, подходы, питание и цели сохраняются в этом браузере; после входа — в аккаунте Supabase. Программы тренировок и цели питания сохраняются в этом браузере в локальном режиме или в Supabase после входа. Настройки оформления и языка хранятся на устройстве. Публикации, ответы, реакции, жалобы, блокировки и записи модерации хранятся в Supabase." },
      { heading: "Файлы cookie и хранилище устройства", body: "Веб-приложение использует хранилище браузера для локальных записей, программ и настроек; сервис входа сохраняет сессию, чтобы аккаунт оставался подключённым. Это необходимо для выбранных вами функций. Сейчас приложение не использует рекламные и аналитические cookie." },
      { heading: "Использование и сервисы", body: "Данные нужны для функций тренировок, питания, синхронизации, сообщества и его безопасности. Supabase предоставляет вход в аккаунт, базу данных и закрытое хранилище фотографий. Поиск еды через функцию Supabase отправляется в USDA FoodData Central. Поиск упражнений через функцию Supabase отправляется в WorkoutX; видео и миниатюры могут загружаться с медиасервера WorkoutX. Содержимое сообщества видно вошедшим участникам; модераторы могут просматривать публикации и жалобы. Сейчас в приложении нет рекламы и аналитики." },
      { heading: "Настройки, хранение и удаление", body: "Локальные записи остаются в этом браузере, пока вы их не удалите. Вход не загружает их автоматически — вы сами решаете, импортировать ли их. Данные аккаунта хранятся, пока вы не удалите записи или не запросите удаление аккаунта. Чтобы запросить доступ, исправление или удаление данных, напишите на vitorandrade0926@gmail.com с адреса аккаунта и укажите имя пользователя. Запрос обрабатывает оператор приложения; эта ссылка не удаляет облачные данные мгновенно. Локальное хранилище можно очистить в настройках данных сайта браузера." },
      { heading: "Чувствительные сведения", body: "Записи о тренировках и питании могут раскрывать личную информацию. Добавляйте только те сведения, которые готовы хранить в приложении. Glowing Palm Tree — это инструмент учёта, а не медицинская консультация, диагностика или лечение." },
      { heading: "Возраст", body: "Аккаунт могут создавать лица от 13 лет. Если вам нет 18 лет, посоветуйтесь с родителем или опекуном перед использованием аккаунта или сообщества. Не публикуйте личные контакты и сведения о других людях." },
    ],
    termsSections: [
      { heading: "Использование приложения", body: "Для создания аккаунта вам должно быть не менее 13 лет. Храните данные входа в безопасности и не выбирайте имя, выдающее вас за другого человека. Вы отвечаете за записи и публикации в своём аккаунте." },
      { heading: "Правила сообщества", body: "Относитесь к другим уважительно. Запрещены травля, ненависть, угрозы, сексуальная эксплуатация, спам, незаконный контент, опасные инструкции, медицинские утверждения и раскрытие чужой личной информации. Публикуйте только материалы, которыми вправе делиться. Участники могут жаловаться и блокировать; модераторы могут скрывать или удалять материалы и ограничивать аккаунты для защиты сообщества." },
      { heading: "Контент и ограничения сервиса", body: "Вы сохраняете права на опубликованный контент. Вы разрешаете показывать его вошедшим участникам и модераторам для работы сообщества. Приложение — личный инструмент учёта и общения; данные и демонстрации могут быть неполными или недоступными. Оно не заменяет медицинскую консультацию или профессиональные рекомендации." },
    ],
    ageCheck: "Подтверждаю, что мне исполнилось 13 лет.",
    termsCheck: "Я принимаю Условия и правила сообщества и прочитал(а) уведомление о конфиденциальности и данных.",
    deleteRequest: "Запросить удаление аккаунта и данных",
    support: "Вопрос о данных или аккаунте? Написать в поддержку",
    healthNote: "Личный учёт тренировок и питания. Не является медицинской консультацией.",
  },
  de: {
    privacy: "Datenschutz & Daten",
    terms: "Nutzungsbedingungen & Community-Regeln",
    community: "Community-Regeln",
    privacySections: [
      { heading: "Welche Daten die App speichert", body: "Supabase verarbeitet Konto-E-Mail und Anmeldedaten. Benutzername und optionales Profilfoto werden dem Konto zugeordnet. Trainingseinträge, Sätze, Ernährungstagebuch und Ziele werden im lokalen Modus in diesem Browser oder angemeldet im Supabase-Konto gespeichert. Trainingspläne und Ernährungsziele werden im lokalen Modus in diesem Browser oder angemeldet in Supabase gespeichert. Darstellungs- und Spracheinstellungen bleiben auf diesem Gerät. Community-Beiträge, Antworten, Reaktionen, Meldungen, Blockierungen und Moderationsdaten werden in Supabase gespeichert." },
      { heading: "Cookies und Gerätespeicher", body: "Die Web-App nutzt den Browserspeicher für lokale Einträge, Trainingspläne und Einstellungen. Der Anmeldedienst speichert eine Sitzung, damit dein Konto verbunden bleibt. Diese Technologien unterstützen die von dir gewählten Funktionen. Die App verwendet derzeit keine Werbe- oder Analyse-Cookies." },
      { heading: "Verwendung und Dienste", body: "Die Daten ermöglichen Training, Ernährung, Synchronisierung und Community-Funktionen und helfen, die Community sicher zu halten. Supabase stellt Anmeldung, Datenbank und privaten Fotospeicher bereit. Lebensmittelsuchen werden über eine Supabase-Funktion an USDA FoodData Central gesendet. Übungssuchen gehen über eine Supabase-Funktion an WorkoutX; Videos und Vorschaubilder können vom WorkoutX-Medienanbieter geladen werden. Community-Inhalte sind für angemeldete Mitglieder sichtbar; Moderatoren können Inhalte und Meldungen prüfen. Die App enthält derzeit keine Werbung oder Nutzungsanalyse." },
      { heading: "Einstellungen, Speicherung und Löschung", body: "Lokale Einträge bleiben in diesem Browser, bis sie gelöscht werden. Die Anmeldung lädt sie nicht automatisch hoch; du entscheidest, ob du sie importierst. Kontodaten bleiben gespeichert, bis du Einträge löschst oder die Kontolöschung beantragst. Für Auskunft, Berichtigung oder Löschung schreibe von deiner Konto-E-Mail an vitorandrade0926@gmail.com und nenne deinen Benutzernamen. Der Betreiber bearbeitet die Anfrage; über diesen Link werden Cloud-Daten nicht sofort gelöscht. Lokalen Speicher kannst du in den Website-Dateneinstellungen deines Browsers löschen." },
      { heading: "Sensible Informationen", body: "Trainings- und Ernährungsprotokolle können persönliche Informationen offenbaren. Trage nur Daten ein, deren Speicherung in der App für dich in Ordnung ist. Glowing Palm Tree ist ein Tracking-Tool und bietet keine medizinische Beratung, Diagnose oder Behandlung." },
      { heading: "Alter", body: "Konten sind für Personen ab 13 Jahren. Wenn du unter 18 bist, frage vor der Nutzung des Kontos oder der Community deine Eltern oder eine erziehungsberechtigte Person. Veröffentliche keine persönlichen Kontaktdaten oder Informationen über andere." },
    ],
    termsSections: [
      { heading: "Nutzung der App", body: "Du musst mindestens 13 Jahre alt sein, um ein Konto anzulegen. Schütze deine Anmeldedaten und wähle keinen Benutzernamen, der eine andere Person vortäuscht. Du bist für Einträge und Beiträge in deinem Konto verantwortlich." },
      { heading: "Community-Regeln", body: "Behandle andere respektvoll. Belästigung, Hass, Drohungen, sexuelle Ausbeutung, Spam, rechtswidrige Inhalte, gefährliche Anleitungen, medizinische Behauptungen und die Veröffentlichung privater Informationen anderer sind verboten. Teile nur Inhalte, für die du die nötigen Rechte hast. Mitglieder können Inhalte melden oder blockieren; Moderatoren können Inhalte ausblenden oder entfernen und Konten zum Schutz der Community einschränken." },
      { heading: "Inhalte und Grenzen des Dienstes", body: "Du behältst das Eigentum an deinen Beiträgen. Du erlaubst dem Dienst, sie angemeldeten Mitgliedern und Moderatoren zur Bereitstellung der Community anzuzeigen. Die App ist ein persönliches Tracking- und Community-Tool; Daten und Übungsdemonstrationen können unvollständig oder nicht verfügbar sein. Sie ersetzt keine medizinische Beratung oder professionelles Coaching." },
    ],
    ageCheck: "Ich bestätige, dass ich mindestens 13 Jahre alt bin.",
    termsCheck: "Ich stimme den Nutzungsbedingungen und Community-Regeln zu und habe den Datenschutzhinweis gelesen.",
    deleteRequest: "Löschung von Konto und Daten beantragen",
    support: "Frage zum Datenschutz oder Konto? Support kontaktieren",
    healthNote: "Persönliches Trainings- und Ernährungstracking. Keine medizinische Beratung.",
  },
};

export function getLegalCopy(language: Language): LegalCopy {
  return copy[language] ?? copy.en;
}
