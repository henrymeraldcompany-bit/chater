import {createContext,useContext} from 'react'

export type InterfaceLanguage='en'|'fr'
export const INTERFACE_LANGUAGE_KEY='chater-interface-language-v1'
export function normalizeInterfaceLanguage(value:unknown):InterfaceLanguage{return value==='fr'?'fr':'en'}
export function readInterfaceLanguage():InterfaceLanguage{
 try{return normalizeInterfaceLanguage(localStorage.getItem(INTERFACE_LANGUAGE_KEY))}catch{return 'en'}
}
export function writeInterfaceLanguage(value:InterfaceLanguage):boolean{
 try{localStorage.setItem(INTERFACE_LANGUAGE_KEY,value);return true}catch{return false}
}
// Translate fixed UI labels only. User names, messages, captions and custom list
// names never pass through this dictionary. Unlocalized screens stay English.
const french={
 'Chats':'Discussions','Moments':'Moments','Groups':'Groupes','Calls':'Appels','You':'Vous',
 'All':'Toutes','Unread':'Non lues','Favorites':'Favoris','Archived':'Archivées',
 'Main navigation':'Navigation principale','Settings':'Paramètres','Chat settings':'Paramètres de discussion',
 'Skip to main content':'Aller au contenu principal','Search':'Rechercher','More options':'Plus d’options',
 'Your profile':'Votre profil','Chater account':'Compte Chater','Set up your account':'Configurer votre compte',
 'Search conversations or @username':'Rechercher une discussion ou un @nom',
 'Clear search':'Effacer la recherche','Chat filters':'Filtres de discussion','My lists':'Mes listes',
 'Saved messages · Just for you':'Messages enregistrés · Rien que pour vous',
 'Start a new chat':'Nouvelle discussion','Add a moment':'Ajouter un moment','Make a call':'Passer un appel',
 'Profile':'Profil','Notifications':'Notifications','Privacy and security':'Confidentialité et sécurité',
 'Help':'Aide','Account':'Compte','Close':'Fermer','Appearance':'Apparence','General theme':'Thème général',
 'Dark':'Sombre','Light':'Clair','System':'Système','Follows device':'Selon l’appareil','Light mode':'Mode clair',
 'Dark mode':'Mode sombre','General chat theme':'Thème des discussions','Message bubbles':'Bulles de message',
 'Accent colour':'Couleur d’accentuation','Data usage':'Utilisation des données',
 'Data saver on':'Économie de données activée','Standard':'Standard',
 'Data saver for chat media and Moments':'Économiser les données pour les médias et les Moments',
 'Interface language':'Langue de l’interface',
 'This device only. French covers navigation, the inbox and main settings labels. Other screens and messages remain in their original language.':'Sur cet appareil uniquement. Le français couvre la navigation, la liste des discussions et les principaux libellés des paramètres. Les autres écrans et les messages restent dans leur langue d’origine.',
 'Could not save the language preference on this device.':'Impossible d’enregistrer la langue sur cet appareil.',
 'Your conversations':'Vos discussions','YOUR CHATER INBOX':'VOTRE MESSAGERIE CHATER',
 'Conversations start here.':'Les discussions commencent ici.',
 'Find any Chater member. Sign in to send a message, reply whenever you want, or block an account from contacting you.':'Trouvez un membre de Chater. Connectez-vous pour envoyer un message, répondre à votre convenance ou bloquer un compte.',
 'Start a conversation':'Démarrer une discussion','Find people by username':'Trouver des personnes par nom d’utilisateur',
 'Syncing chat organization…':'Synchronisation des discussions…','Loading your conversations and contacts…':'Chargement de vos discussions et contacts…',
 'YOUR CHATS':'VOS DISCUSSIONS','Your conversations start here.':'Vos discussions commencent ici.',
 'People you add to your Chater contacts will appear here. You can message anyone directly, reply whenever you want, or block an account.':'Les personnes ajoutées à vos contacts Chater apparaîtront ici. Envoyez un message, répondez à votre convenance ou bloquez un compte.',
 'No chats match this selection.':'Aucune discussion ne correspond à cette sélection.',
 'Connect to verify groups in this list.':'Connectez-vous pour vérifier les groupes de cette liste.',
 'Group chat':'Discussion de groupe','Open group ':'Ouvrir le groupe ','Lists for group ':'Listes du groupe ',
 'Unread details for ':'Détails des non-lus pour ','Open conversation with ':'Ouvrir la discussion avec ',
 'Muted chat alerts':'Notifications de discussion en sourdine','You: ':'Vous : ','Start chatting':'Démarrer la discussion',
 'Chat options for ':'Options de discussion pour ','Inbox chat options':'Options de discussion',
 'Unpin':'Désépingler','Pin chat':'Épingler la discussion','Remove from favorites':'Retirer des favoris',
 'Add to favorites':'Ajouter aux favoris','Unarchive':'Désarchiver','Archive chat':'Archiver la discussion',
 'Mark as read':'Marquer comme lue','Mark as unread':'Marquer comme non lue','Unread details':'Détails des non-lus',
 'Add to lists':'Ajouter aux listes','Connect to sync chat organization.':'Connectez-vous pour synchroniser vos discussions.',
 "You're offline. New messages and calls need a connection.":'Vous êtes hors ligne. Les nouveaux messages et les appels nécessitent une connexion.',
 'My QR code':'Mon code QR','Create account':'Créer un compte','Sign in':'Se connecter',
 'Back':'Retour','Find people':'Trouver des personnes','Search names or username':'Rechercher un nom ou un nom d’utilisateur',
 'Choose a colour to personalize buttons, highlights and active navigation.':'Choisissez une couleur pour personnaliser les boutons, les éléments mis en évidence et la navigation active.',
 'Custom HEX colour':'Couleur HEX personnalisée','Apply':'Appliquer',
 'Your general theme is saved to this Chater account and follows the account when you sign in on another phone.':'Votre thème général est enregistré dans votre compte Chater et vous suit lorsque vous vous connectez sur un autre téléphone.',
 'When enabled, chat photos, video, voice messages and Moments wait until you tap to load them. Standard mode automatically previews only nearby chat files up to 1 MB; larger chat files wait for a tap. This choice stays on this device.':'Lorsque cette option est activée, touchez les photos, vidéos, messages vocaux et Moments pour les charger. Le mode standard précharge uniquement les fichiers proches jusqu’à 1 Mo ; les plus gros nécessitent un appui. Ce choix reste sur cet appareil.',
} as const
export type InterfaceLabel=keyof typeof french
export function translateInterface(language:InterfaceLanguage,label:InterfaceLabel):string{return language==='fr'?french[label]:label}
export const InterfaceLanguageContext=createContext<InterfaceLanguage>('en')
export function useInterfaceLanguage(){
 const language=useContext(InterfaceLanguageContext)
 return {language,t:(label:InterfaceLabel)=>translateInterface(language,label)}
}
