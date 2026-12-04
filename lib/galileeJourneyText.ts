import type { Lang } from "@/lib/i18n";
import { GALILEE_STAGES } from "@/lib/galileeJourney";

type SceneCopy = readonly [label: string, description: string];

export type GalileeJourneyLocalizedCopy = {
  title: (name: string) => string;
  keyword: string;
  fallbackTitle: string;
  popupButton: string;
  startTitle: string;
  continuationTitle: string;
  midpointTitle: string;
  completionTitle: string;
  startNotice: string;
  continuationNotice: string;
  midpointNotice: string;
  completionNotice: string;
  completionButton: string;
  continueButton: string;
  scenes: readonly SceneCopy[];
};

const COPY: Record<Lang, GalileeJourneyLocalizedCopy> = {
  ko: {
    title: name => `${name} 님의 예수님과 함께하는 여정`,
    keyword: "예수님과 함께하는 여정",
    fallbackTitle: "예수님과 함께하는 여정",
    popupButton: "예수님과 함께하는 여정 보기",
    startTitle: "예수님과 함께하는 여정이 시작돼요",
    continuationTitle: "예수님과 함께 계속 걸어요",
    midpointTitle: "400일의 말씀동행을 축하해요!",
    completionTitle: "예수님과 함께하는 여정을 완성했어요!",
    startNotice: "301일부터 500일까지 예수님의 이야기를 따라 걸어요. 매일 말씀과 함께 새로운 장면을 만나보세요.",
    continuationNotice: "예수님과 함께하는 여정이 이어집니다. 500일까지 계속해서 말씀 안에서 함께 걸어요.",
    midpointNotice: "400일 동안 말씀과 함께 걸었어요. 예수님과 함께하는 여정은 500일까지 계속됩니다.",
    completionNotice: "500일의 말씀동행을 축하해요! 예수님의 부르심부터 승천까지 함께 걸은 이야기를 돌아보세요.",
    completionButton: "완성한 여정 보기",
    continueButton: "여정 계속하기",
    scenes: [
      ["첫 제자들을 부르심", "예수님께서 첫 제자들을 부르십니다. 그 부르심을 따라 함께 걸어요."],
      ["한적한 곳에서 기도하심", "예수님께서 한적한 곳에서 기도하십니다. 잠시 멈추어 하나님께 마음을 향해요."],
      ["나병 환자를 고치심", "예수님께서 나병 환자를 고치십니다. 가까이 다가오시는 사랑을 기억해요."],
      ["중풍병자를 고치심 · 치유 전", "사람들이 중풍병자를 예수님께 데려옵니다. 믿음으로 서로를 도와요."],
      ["중풍병자를 고치심 · 일어남", "중풍병자가 예수님의 말씀을 듣고 일어납니다. 회복의 기쁨을 함께 나누어요."],
      ["레위를 부르심", "예수님께서 레위를 부르십니다. 오늘도 주님을 따라가는 걸음을 내디뎌요."],
      ["레위의 집에서 함께 식사하심", "예수님께서 레위의 집에서 함께 식사하십니다. 이웃을 따뜻하게 맞이해요."],
      ["안식일에 밀 이삭을 자른 제자들과 논쟁", "안식일을 둘러싼 논쟁 속에서 예수님의 가르침을 귀 기울여 들어요."],
      ["손 마른 사람을 고치심", "예수님께서 손 마른 사람을 고치십니다. 도움이 필요한 이웃을 돌아보아요."],
      ["팔복을 가르치심", "예수님께서 복 있는 삶을 가르치십니다. 그 말씀을 마음에 새겨요."],
      ["혈루증 여인을 고치심", "예수님께서 혈루증을 앓던 여인을 만나 고치십니다. 믿음으로 주님께 나아가요."],
      ["야이로의 딸을 살리심", "예수님께서 야이로의 딸을 일으키십니다. 생명을 주시는 주님을 바라보아요."],
      ["고향 회당에서 말씀을 읽으심", "예수님께서 고향 회당에서 말씀을 읽으십니다. 오늘도 말씀을 경청해요."],
      ["열두 제자를 둘씩 보내심", "예수님께서 열두 제자를 둘씩 보내십니다. 맡겨진 길을 함께 걸어요."],
      ["오병이어", "예수님께서 많은 사람을 먹이십니다. 감사하는 마음으로 가진 것을 나누어요."],
      ["베드로의 신앙 고백", "베드로가 예수님을 향한 믿음을 고백합니다. 나의 믿음도 주님께 드려요."],
      ["선한 사마리아인의 비유", "예수님께서 선한 사마리아인의 비유를 들려주십니다. 도움이 필요한 이웃에게 다가가요."],
      ["마르다와 마리아", "마르다와 마리아의 집에서 예수님의 말씀을 듣습니다. 주님께 마음을 기울여요."],
      ["어린아이들을 축복하심", "예수님께서 어린아이들을 축복하십니다. 작은 이들을 소중하게 맞이해요."],
      ["나무 위의 삭개오", "예수님께서 삭개오를 만나십니다. 부르시는 주님께 기쁘게 응답해요."],
      ["예루살렘 입성", "예수님께서 예루살렘에 들어가십니다. 주님을 기쁨으로 맞이해요."],
      ["마지막 만찬", "예수님께서 제자들과 마지막 만찬을 나누십니다. 주님의 사랑을 기억해요."],
      ["겟세마네에서 기도하심", "예수님께서 겟세마네에서 기도하십니다. 하나님의 뜻을 구하는 마음으로 함께해요."],
      ["빌라도 앞에서 재판받으심", "예수님께서 빌라도 앞에 서십니다. 고난의 길을 걸으시는 주님을 바라보아요."],
      ["십자가를 지고 골고다로 가심", "예수님께서 십자가를 지고 걸으십니다. 잠시 멈추어 그 사랑을 기억해요."],
      ["골고다의 십자가", "예수님의 십자가를 바라봅니다. 우리를 향한 사랑을 마음에 새겨요."],
      ["빈 무덤과 부활의 소식", "빈 무덤에서 부활의 소식을 듣습니다. 살아 계신 주님을 기뻐해요."],
      ["도마에게 나타나심", "부활하신 예수님께서 도마를 만나십니다. 주님을 향한 믿음을 새롭게 해요."],
      ["베드로의 사랑 고백", "베드로가 예수님을 향한 사랑을 고백합니다. 오늘도 주님을 사랑하며 따라가요."],
      ["예수님의 승천", "예수님의 승천을 바라봅니다. 주님의 말씀을 품고 일상으로 걸어가요."],
    ],
  },
  en: {
    title: name => `${name}'s Journey with Jesus`,
    keyword: "Journey with Jesus",
    fallbackTitle: "Journey with Jesus",
    popupButton: "View the journey with Jesus",
    startTitle: "Your journey with Jesus begins",
    continuationTitle: "Keep walking with Jesus",
    midpointTitle: "Celebrate 400 days in the Word!",
    completionTitle: "You completed the journey with Jesus!",
    startNotice: "From day 301 to day 500, follow the story of Jesus. Discover another scene as you spend each day in the Word.",
    continuationNotice: "Your journey with Jesus continues. Keep walking in the Word together through day 500.",
    midpointNotice: "You have spent 400 days walking in the Word. Your journey with Jesus continues through day 500.",
    completionNotice: "Celebrate 500 days in the Word! Look back on the journey from Jesus calling his disciples to his ascension.",
    completionButton: "View the completed journey",
    continueButton: "Continue the journey",
    scenes: [
      ["Jesus calls his first disciples", "Jesus calls his first disciples. Take another step in following his call."],
      ["Jesus prays in a quiet place", "Jesus prays in a quiet place. Pause and turn your heart toward God."],
      ["Jesus heals a man with leprosy", "Jesus heals a man with leprosy. Remember his love that draws near."],
      ["The paralyzed man · before healing", "People bring a paralyzed man to Jesus. Help one another in faith."],
      ["The paralyzed man · standing up", "The paralyzed man hears Jesus and stands up. Share the joy of restoration."],
      ["Jesus calls Levi", "Jesus calls Levi. Take a step in following him today."],
      ["A meal in Levi's house", "Jesus shares a meal in Levi's house. Welcome your neighbors warmly."],
      ["The disciples and grain on the Sabbath", "Listen to Jesus as he teaches during the dispute about the Sabbath."],
      ["Jesus heals a withered hand", "Jesus heals a man with a withered hand. Notice neighbors who need help."],
      ["Jesus teaches the Beatitudes", "Jesus teaches about a blessed life. Keep his words in your heart."],
      ["Jesus heals the bleeding woman", "Jesus meets and heals a woman who has suffered from bleeding. Come to him in faith."],
      ["Jesus raises Jairus's daughter", "Jesus raises Jairus's daughter. Look to the Lord who gives life."],
      ["Jesus reads in his hometown synagogue", "Jesus reads Scripture in his hometown synagogue. Listen attentively to the Word."],
      ["Jesus sends the Twelve in pairs", "Jesus sends the Twelve in pairs. Walk together along the path entrusted to you."],
      ["Five loaves and two fish", "Jesus feeds the crowd. Share what you have with a thankful heart."],
      ["Peter's confession of faith", "Peter confesses his faith in Jesus. Bring your own faith before the Lord."],
      ["The Good Samaritan", "Jesus tells the parable of the Good Samaritan. Draw near to a neighbor in need."],
      ["Martha and Mary", "Listen to Jesus in the home of Martha and Mary. Give him your attention."],
      ["Jesus blesses the children", "Jesus blesses the children. Welcome those who are small with care."],
      ["Zacchaeus in the tree", "Jesus meets Zacchaeus. Respond joyfully when the Lord calls."],
      ["Jesus enters Jerusalem", "Jesus enters Jerusalem. Welcome him with joy."],
      ["The Last Supper", "Jesus shares the Last Supper with his disciples. Remember his love."],
      ["Jesus prays in Gethsemane", "Jesus prays in Gethsemane. Seek God's will with him."],
      ["Jesus stands before Pilate", "Jesus stands before Pilate. Look to the Lord as he walks the path of suffering."],
      ["Jesus carries the cross to Golgotha", "Jesus walks carrying the cross. Pause and remember his love."],
      ["The cross at Golgotha", "Look toward the cross of Jesus. Hold his love for us in your heart."],
      ["The empty tomb and resurrection", "Hear the news of the resurrection at the empty tomb. Rejoice in the living Lord."],
      ["Jesus appears to Thomas", "The risen Jesus meets Thomas. Renew your faith in the Lord."],
      ["Peter's confession of love", "Peter confesses his love for Jesus. Follow the Lord in love today."],
      ["The ascension of Jesus", "Look toward Jesus's ascension. Carry his words with you into daily life."],
    ],
  },
  de: {
    title: name => `${name}s Weg mit Jesus`,
    keyword: "Weg mit Jesus",
    fallbackTitle: "Weg mit Jesus",
    popupButton: "Den Weg mit Jesus ansehen",
    startTitle: "Dein Weg mit Jesus beginnt",
    continuationTitle: "Gehe weiter mit Jesus",
    midpointTitle: "400 Tage mit Gottes Wort!",
    completionTitle: "Du hast den Weg mit Jesus vollendet!",
    startNotice: "Folge von Tag 301 bis Tag 500 der Geschichte Jesu. Entdecke jeden Tag mit Gottes Wort eine weitere Szene.",
    continuationNotice: "Dein Weg mit Jesus geht weiter. Gehe bis Tag 500 weiter mit Gottes Wort.",
    midpointNotice: "Du bist 400 Tage mit Gottes Wort gegangen. Dein Weg mit Jesus geht bis Tag 500 weiter.",
    completionNotice: "Wir feiern 500 Tage mit Gottes Wort! Blicke auf den Weg von Jesu Ruf an seine Jünger bis zu seiner Himmelfahrt zurück.",
    completionButton: "Den vollendeten Weg ansehen",
    continueButton: "Den Weg fortsetzen",
    scenes: [
      ["Jesus beruft seine ersten Jünger", "Jesus beruft seine ersten Jünger. Gehe einen weiteren Schritt und folge seinem Ruf."],
      ["Jesus betet an einem einsamen Ort", "Jesus betet an einem einsamen Ort. Halte inne und richte dein Herz auf Gott."],
      ["Jesus heilt einen Aussätzigen", "Jesus heilt einen Aussätzigen. Denke an seine Liebe, die uns nahekommt."],
      ["Der Gelähmte · vor der Heilung", "Menschen bringen einen Gelähmten zu Jesus. Helft einander im Glauben."],
      ["Der Gelähmte · er steht auf", "Der Gelähmte hört Jesu Worte und steht auf. Teile die Freude über die Heilung."],
      ["Jesus beruft Levi", "Jesus beruft Levi. Gehe ihm auch heute einen Schritt nach."],
      ["Ein Essen im Haus von Levi", "Jesus isst gemeinsam mit anderen im Haus von Levi. Heiße deine Mitmenschen herzlich willkommen."],
      ["Die Jünger und die Ähren am Sabbat", "Höre auf Jesu Lehre in der Auseinandersetzung über den Sabbat."],
      ["Jesus heilt eine verdorrte Hand", "Jesus heilt einen Mann mit verdorrter Hand. Achte auf Menschen, die Hilfe brauchen."],
      ["Jesus lehrt die Seligpreisungen", "Jesus lehrt über ein gesegnetes Leben. Bewahre seine Worte in deinem Herzen."],
      ["Jesus heilt die blutende Frau", "Jesus begegnet einer Frau, die an Blutungen leidet, und heilt sie. Komm im Glauben zu ihm."],
      ["Jesus erweckt die Tochter des Jairus", "Jesus erweckt die Tochter des Jairus. Blicke auf den Herrn, der Leben schenkt."],
      ["Jesus liest in der Synagoge seiner Heimat", "Jesus liest in der Synagoge seiner Heimat aus der Schrift. Höre aufmerksam auf Gottes Wort."],
      ["Jesus sendet die Zwölf zu zweit aus", "Jesus sendet die Zwölf zu zweit aus. Geht den euch anvertrauten Weg gemeinsam."],
      ["Fünf Brote und zwei Fische", "Jesus speist die vielen Menschen. Teile dankbar, was du hast."],
      ["Das Glaubensbekenntnis des Petrus", "Petrus bekennt seinen Glauben an Jesus. Bringe auch deinen Glauben vor den Herrn."],
      ["Der barmherzige Samariter", "Jesus erzählt vom barmherzigen Samariter. Wende dich Menschen in Not zu."],
      ["Marta und Maria", "Höre Jesus im Haus von Marta und Maria zu. Schenke ihm deine Aufmerksamkeit."],
      ["Jesus segnet die Kinder", "Jesus segnet die Kinder. Heiße die Kleinen liebevoll willkommen."],
      ["Zachäus auf dem Baum", "Jesus begegnet Zachäus. Antworte voller Freude, wenn der Herr dich ruft."],
      ["Jesus zieht in Jerusalem ein", "Jesus zieht in Jerusalem ein. Heiße ihn voller Freude willkommen."],
      ["Das letzte Abendmahl", "Jesus teilt das letzte Abendmahl mit seinen Jüngern. Denke an seine Liebe."],
      ["Jesus betet in Gethsemane", "Jesus betet in Gethsemane. Suche mit ihm nach Gottes Willen."],
      ["Jesus steht vor Pilatus", "Jesus steht vor Pilatus. Blicke auf den Herrn auf seinem Leidensweg."],
      ["Jesus trägt das Kreuz nach Golgatha", "Jesus trägt das Kreuz. Halte inne und denke an seine Liebe."],
      ["Das Kreuz auf Golgatha", "Blicke auf das Kreuz Jesu. Bewahre seine Liebe zu uns in deinem Herzen."],
      ["Das leere Grab und die Auferstehung", "Am leeren Grab erklingt die Nachricht der Auferstehung. Freue dich über den lebendigen Herrn."],
      ["Jesus erscheint Thomas", "Der auferstandene Jesus begegnet Thomas. Erneuere deinen Glauben an den Herrn."],
      ["Das Liebesbekenntnis des Petrus", "Petrus bekennt seine Liebe zu Jesus. Folge dem Herrn auch heute in Liebe."],
      ["Die Himmelfahrt Jesu", "Blicke auf die Himmelfahrt Jesu. Nimm seine Worte mit in deinen Alltag."],
    ],
  },
  fr: {
    title: name => `Le chemin avec Jésus de ${name}`,
    keyword: "chemin avec Jésus",
    fallbackTitle: "Chemin avec Jésus",
    popupButton: "Voir le chemin avec Jésus",
    startTitle: "Ton chemin avec Jésus commence",
    continuationTitle: "Continue à marcher avec Jésus",
    midpointTitle: "400 jours dans la Parole !",
    completionTitle: "Tu as achevé le chemin avec Jésus !",
    startNotice: "Du jour 301 au jour 500, suis l'histoire de Jésus. Découvre une nouvelle scène chaque jour dans la Parole.",
    continuationNotice: "Ton chemin avec Jésus se poursuit. Continue à marcher dans la Parole jusqu'au jour 500.",
    midpointNotice: "Tu as marché 400 jours dans la Parole. Ton chemin avec Jésus continue jusqu'au jour 500.",
    completionNotice: "Célébrons 500 jours dans la Parole ! Revisite le chemin depuis l'appel des disciples jusqu'à l'ascension de Jésus.",
    completionButton: "Voir le chemin achevé",
    continueButton: "Poursuivre le chemin",
    scenes: [
      ["Jésus appelle ses premiers disciples", "Jésus appelle ses premiers disciples. Fais un pas de plus pour répondre à son appel."],
      ["Jésus prie dans un lieu retiré", "Jésus prie dans un lieu retiré. Arrête-toi et tourne ton cœur vers Dieu."],
      ["Jésus guérit un lépreux", "Jésus guérit un lépreux. Souviens-toi de son amour qui s'approche de nous."],
      ["Le paralysé · avant la guérison", "Des personnes amènent un paralysé à Jésus. Soutenez-vous dans la foi."],
      ["Le paralysé · il se lève", "Le paralysé entend Jésus et se lève. Partage la joie de la guérison."],
      ["Jésus appelle Lévi", "Jésus appelle Lévi. Fais aujourd'hui un pas à sa suite."],
      ["Un repas chez Lévi", "Jésus partage un repas chez Lévi. Accueille tes prochains avec chaleur."],
      ["Les disciples et les épis le jour du sabbat", "Écoute l'enseignement de Jésus pendant la discussion au sujet du sabbat."],
      ["Jésus guérit une main desséchée", "Jésus guérit un homme à la main desséchée. Regarde ceux qui ont besoin d'aide."],
      ["Jésus enseigne les Béatitudes", "Jésus enseigne ce qu'est une vie heureuse. Garde ses paroles dans ton cœur."],
      ["Jésus guérit la femme malade", "Jésus rencontre et guérit une femme qui souffre de pertes de sang. Approche-toi de lui avec foi."],
      ["Jésus relève la fille de Jaïros", "Jésus relève la fille de Jaïros. Regarde le Seigneur qui donne la vie."],
      ["Jésus lit dans la synagogue de sa ville", "Jésus lit les Écritures dans la synagogue de sa ville. Écoute attentivement la Parole."],
      ["Jésus envoie les Douze deux par deux", "Jésus envoie les Douze deux par deux. Marchez ensemble sur le chemin qui vous est confié."],
      ["Cinq pains et deux poissons", "Jésus nourrit la foule. Partage ce que tu as avec reconnaissance."],
      ["La confession de foi de Pierre", "Pierre confesse sa foi en Jésus. Présente toi aussi ta foi au Seigneur."],
      ["Le bon Samaritain", "Jésus raconte la parabole du bon Samaritain. Approche-toi de ton prochain dans le besoin."],
      ["Marthe et Marie", "Écoute Jésus dans la maison de Marthe et Marie. Accorde-lui ton attention."],
      ["Jésus bénit les enfants", "Jésus bénit les enfants. Accueille les plus petits avec soin."],
      ["Zachée dans l'arbre", "Jésus rencontre Zachée. Réponds avec joie lorsque le Seigneur t'appelle."],
      ["Jésus entre à Jérusalem", "Jésus entre à Jérusalem. Accueille-le dans la joie."],
      ["Le dernier repas", "Jésus partage son dernier repas avec les disciples. Souviens-toi de son amour."],
      ["Jésus prie à Gethsémané", "Jésus prie à Gethsémané. Recherche avec lui la volonté de Dieu."],
      ["Jésus devant Pilate", "Jésus se tient devant Pilate. Regarde le Seigneur sur son chemin de souffrance."],
      ["Jésus porte la croix vers Golgotha", "Jésus marche en portant la croix. Arrête-toi pour te souvenir de son amour."],
      ["La croix à Golgotha", "Regarde la croix de Jésus. Garde dans ton cœur son amour pour nous."],
      ["Le tombeau vide et la résurrection", "Au tombeau vide, écoute la nouvelle de la résurrection. Réjouis-toi dans le Seigneur vivant."],
      ["Jésus apparaît à Thomas", "Jésus ressuscité rencontre Thomas. Renouvelle ta foi dans le Seigneur."],
      ["La confession d'amour de Pierre", "Pierre confesse son amour pour Jésus. Suis aujourd'hui encore le Seigneur dans l'amour."],
      ["L'ascension de Jésus", "Regarde l'ascension de Jésus. Emporte ses paroles dans ta vie quotidienne."],
    ],
  },
  es: {
    title: name => `El camino con Jesús de ${name}`,
    keyword: "camino con Jesús",
    fallbackTitle: "Camino con Jesús",
    popupButton: "Ver el camino con Jesús",
    startTitle: "Comienza tu camino con Jesús",
    continuationTitle: "Sigue caminando con Jesús",
    midpointTitle: "¡400 días en la Palabra!",
    completionTitle: "¡Has completado el camino con Jesús!",
    startNotice: "Del día 301 al día 500, sigue la historia de Jesús. Descubre una nueva escena cada día en la Palabra.",
    continuationNotice: "Tu camino con Jesús continúa. Sigue caminando en la Palabra hasta el día 500.",
    midpointNotice: "Has caminado 400 días en la Palabra. Tu camino con Jesús continúa hasta el día 500.",
    completionNotice: "¡Celebramos 500 días en la Palabra! Recuerda el camino desde el llamado de los discípulos hasta la ascensión de Jesús.",
    completionButton: "Ver el camino completado",
    continueButton: "Continuar el camino",
    scenes: [
      ["Jesús llama a sus primeros discípulos", "Jesús llama a sus primeros discípulos. Da un paso más para seguir su llamado."],
      ["Jesús ora en un lugar solitario", "Jesús ora en un lugar solitario. Haz una pausa y vuelve tu corazón a Dios."],
      ["Jesús sana a un leproso", "Jesús sana a un leproso. Recuerda su amor que se acerca a nosotros."],
      ["El paralítico · antes de la sanidad", "Unas personas llevan a un paralítico a Jesús. Ayúdense unos a otros en la fe."],
      ["El paralítico · se pone de pie", "El paralítico escucha a Jesús y se levanta. Comparte la alegría de la restauración."],
      ["Jesús llama a Leví", "Jesús llama a Leví. Da hoy un paso para seguirlo."],
      ["Una comida en casa de Leví", "Jesús comparte una comida en casa de Leví. Recibe a tu prójimo con cariño."],
      ["Los discípulos y las espigas en sábado", "Escucha a Jesús mientras enseña en la discusión sobre el sábado."],
      ["Jesús sana una mano seca", "Jesús sana a un hombre con una mano seca. Mira a quienes necesitan ayuda."],
      ["Jesús enseña las bienaventuranzas", "Jesús enseña sobre una vida dichosa. Guarda sus palabras en tu corazón."],
      ["Jesús sana a la mujer con hemorragias", "Jesús encuentra y sana a una mujer que sufría hemorragias. Acércate a él con fe."],
      ["Jesús levanta a la hija de Jairo", "Jesús levanta a la hija de Jairo. Mira al Señor que da vida."],
      ["Jesús lee en la sinagoga de su pueblo", "Jesús lee las Escrituras en la sinagoga de su pueblo. Escucha con atención la Palabra."],
      ["Jesús envía a los Doce de dos en dos", "Jesús envía a los Doce de dos en dos. Caminen juntos por el camino que les confía."],
      ["Cinco panes y dos peces", "Jesús alimenta a la multitud. Comparte con gratitud lo que tienes."],
      ["La confesión de fe de Pedro", "Pedro confiesa su fe en Jesús. Presenta también tu fe ante el Señor."],
      ["El buen samaritano", "Jesús cuenta la parábola del buen samaritano. Acércate al prójimo que necesita ayuda."],
      ["Marta y María", "Escucha a Jesús en casa de Marta y María. Dale tu atención."],
      ["Jesús bendice a los niños", "Jesús bendice a los niños. Recibe con amor a los más pequeños."],
      ["Zaqueo en el árbol", "Jesús se encuentra con Zaqueo. Responde con alegría cuando el Señor te llame."],
      ["Jesús entra en Jerusalén", "Jesús entra en Jerusalén. Recíbelo con alegría."],
      ["La última cena", "Jesús comparte la última cena con sus discípulos. Recuerda su amor."],
      ["Jesús ora en Getsemaní", "Jesús ora en Getsemaní. Busca con él la voluntad de Dios."],
      ["Jesús ante Pilato", "Jesús está ante Pilato. Mira al Señor en su camino de sufrimiento."],
      ["Jesús lleva la cruz al Gólgota", "Jesús camina llevando la cruz. Haz una pausa y recuerda su amor."],
      ["La cruz en el Gólgota", "Mira la cruz de Jesús. Guarda en tu corazón su amor por nosotros."],
      ["La tumba vacía y la resurrección", "En la tumba vacía, escucha la noticia de la resurrección. Alégrate en el Señor que vive."],
      ["Jesús se aparece a Tomás", "Jesús resucitado se encuentra con Tomás. Renueva tu fe en el Señor."],
      ["La confesión de amor de Pedro", "Pedro confiesa su amor por Jesús. Sigue hoy al Señor con amor."],
      ["La ascensión de Jesús", "Contempla la ascensión de Jesús. Lleva sus palabras contigo a la vida diaria."],
    ],
  },
};

export function getGalileeJourneyCopy(lang: Lang): GalileeJourneyLocalizedCopy {
  return COPY[lang] ?? COPY.ko;
}

// Strings are scene IDs (including 04b); numbers are the unique 1–30 stage index.
function getSceneIndex(stageNumber: string | number): number {
  if (typeof stageNumber === "number") return Math.floor(stageNumber) - 1;
  const sceneId = stageNumber.padStart(2, "0");
  return GALILEE_STAGES.findIndex(stage => stage.number === sceneId);
}

export function getGalileeStageLabel(lang: Lang, stageNumber: string | number): string {
  const copy = getGalileeJourneyCopy(lang);
  return copy.scenes[getSceneIndex(stageNumber)]?.[0] ?? copy.fallbackTitle;
}

export function getGalileeStageDescription(lang: Lang, stageNumber: string | number): string {
  const copy = getGalileeJourneyCopy(lang);
  return copy.scenes[getSceneIndex(stageNumber)]?.[1] ?? copy.startNotice;
}

/** Changes presentation only; existing 100-day receipts and badges stay intact. */
export function getGalileeJourneyNotice(lang: Lang, days: number, type: "start" | "complete") {
  const copy = getGalileeJourneyCopy(lang);
  if (type === "complete" && days === 400) {
    return { title: copy.midpointTitle, message: copy.midpointNotice, button: copy.continueButton };
  }
  if (type === "start" && days === 401) {
    return { title: copy.continuationTitle, message: copy.continuationNotice, button: copy.continueButton };
  }
  if (type === "complete") {
    return { title: copy.completionTitle, message: copy.completionNotice, button: copy.completionButton };
  }
  return { title: copy.startTitle, message: copy.startNotice, button: copy.popupButton };
}
