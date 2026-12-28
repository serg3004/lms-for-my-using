/**
 * The standard letters in the four languages. `{{name}}` marks what is filled in when a letter is sent; the same
 * names are what an organization may use in its own wording (stage 28.10, `custom-texts.ts`).
 */
export const LETTER_TEXTS = {
  mail_invitation: {
    ru: { title: 'Приглашение в {{organizationName}}', body: 'Здравствуйте, {{firstName}}!\n\nВас пригласили в «{{organizationName}}». Чтобы войти, перейдите по ссылке и задайте пароль (ссылка действует {{days}} дн.):\n{{link}}\n\nЕсли ссылка не работает или письмо пришло по ошибке, обратитесь к администратору вашей организации.' },
    en: { title: 'Invitation to {{organizationName}}', body: 'Hello, {{firstName}}!\n\nYou have been invited to "{{organizationName}}". Follow the link and set your password to sign in (the link is valid for {{days}} days):\n{{link}}\n\nIf the link does not work or you received this email by mistake, contact your organization administrator.' },
    kk: { title: '{{organizationName}} ұйымына шақыру', body: 'Сәлеметсіз бе, {{firstName}}!\n\nСізді «{{organizationName}}» ұйымына шақырды. Кіру үшін сілтемені ашып, құпиясөз орнатыңыз (сілтеме {{days}} күн жарамды):\n{{link}}\n\nСілтеме жұмыс істемесе немесе хат қателесіп келсе, ұйымыңыздың әкімшісіне хабарласыңыз.' },
    zh: { title: '邀请您加入 {{organizationName}}', body: '{{firstName}}，您好！\n\n您已被邀请加入“{{organizationName}}”。请打开链接并设置密码后登录（链接 {{days}} 天内有效）：\n{{link}}\n\n如果链接无法使用，或您误收了此邮件，请联系所在组织的管理员。' },
  },
  mail_password_reset: {
    ru: { title: 'Восстановление пароля', body: 'Чтобы задать новый пароль, перейдите по ссылке (действует 1 час):\n{{link}}\n\nЕсли вы не запрашивали восстановление, просто проигнорируйте это письмо.' },
    en: { title: 'Password recovery', body: 'To set a new password, follow the link (valid for 1 hour):\n{{link}}\n\nIf you did not ask for it, just ignore this email.' },
    kk: { title: 'Құпия сөзді қалпына келтіру', body: 'Жаңа құпия сөз орнату үшін сілтемеге өтіңіз (1 сағат жарамды):\n{{link}}\n\nЕгер сіз қалпына келтіруді сұрамаған болсаңыз, бұл хатты елемеңіз.' },
    zh: { title: '重置密码', body: '请打开链接设置新密码（1 小时内有效）：\n{{link}}\n\n如果不是您本人申请的，请忽略此邮件。' },
  },
  mail_password_changed: {
    ru: { title: 'Пароль изменён', body: 'Здравствуйте, {{firstName}}!\n\nВаш пароль был изменён {{when}}. Остальные устройства вышли из системы.\n\nЕсли это были не вы, сразу обратитесь к администратору вашей организации.' },
    en: { title: 'Your password was changed', body: 'Hello, {{firstName}}!\n\nYour password was changed on {{when}}. Your other devices were signed out.\n\nIf this was not you, contact your organization administrator right away.' },
    kk: { title: 'Құпия сөз өзгертілді', body: 'Сәлеметсіз бе, {{firstName}}!\n\nСіздің құпия сөзіңіз {{when}} өзгертілді. Басқа құрылғылар жүйеден шықты.\n\nЕгер бұл сіз болмасаңыз, ұйымыңыздың әкімшісіне дереу хабарласыңыз.' },
    zh: { title: '您的密码已更改', body: '{{firstName}}，您好！\n\n您的密码已于 {{when}} 更改，其他设备已退出登录。\n\n如果这不是您本人的操作，请立即联系您所在组织的管理员。' },
  },
  mail_login_locked: {
    ru: { title: 'Вход в вашу учётную запись временно закрыт', body: 'Здравствуйте, {{firstName}}!\n\nВ вашу учётную запись несколько раз пытались войти с неверным паролем. Вход закрыт на {{minutes}} мин.\n\nЕсли это были вы, подождите и попробуйте снова. Если нет, сообщите администратору вашей организации.' },
    en: { title: 'Sign-in to your account is temporarily blocked', body: 'Hello, {{firstName}}!\n\nThere were several attempts to sign in to your account with a wrong password. Sign-in is blocked for {{minutes}} min.\n\nIf it was you, wait and try again. If not, tell your organization administrator.' },
    kk: { title: 'Тіркелгіңізге кіру уақытша жабылды', body: 'Сәлеметсіз бе, {{firstName}}!\n\nТіркелгіңізге қате құпия сөзбен бірнеше рет кіруге әрекет жасалды. Кіру {{minutes}} мин жабылды.\n\nЕгер бұл сіз болсаңыз, күтіп, қайта көріңіз. Болмасаңыз, ұйымыңыздың әкімшісіне хабарлаңыз.' },
    zh: { title: '您的账户已被暂时锁定登录', body: '{{firstName}}，您好！\n\n有人多次使用错误密码尝试登录您的账户，登录已被锁定 {{minutes}} 分钟。\n\n如果是您本人，请稍后再试。如果不是，请告知您所在组织的管理员。' },
  },
  mail_new_sign_in: {
    ru: { title: 'Выполнен вход по QR-коду', body: 'Здравствуйте, {{firstName}}!\n\nВы подтвердили вход по QR-коду на устройстве: {{device}}.\n\nЕсли это были не вы, откройте «Мои устройства» в профиле, завершите этот сеанс и смените пароль.' },
    en: { title: 'Signed in with a QR code', body: 'Hello, {{firstName}}!\n\nYou confirmed a sign-in by QR code on this device: {{device}}.\n\nIf it was not you, open "My devices" in your profile, end this session and change your password.' },
    kk: { title: 'QR-код арқылы кіру орындалды', body: 'Сәлеметсіз бе, {{firstName}}!\n\nСіз мына құрылғыда QR-код арқылы кіруді растадыңыз: {{device}}.\n\nЕгер бұл сіз болмасаңыз, профильдегі «Құрылғыларым» бөлімін ашып, сеансты аяқтаңыз және құпиясөзді ауыстырыңыз.' },
    zh: { title: '已通过二维码登录', body: '{{firstName}}，您好！\n\n您已确认在以下设备上通过二维码登录：{{device}}。\n\n如果不是您本人，请在个人资料中打开“我的设备”，结束该会话并修改密码。' },
  },
  mail_certificate_expiring: {
    ru: { title: 'Срок сертификата заканчивается', body: 'Здравствуйте, {{firstName}}!\n\nСертификат по курсу «{{course}}» действует до {{date}}. Чтобы он не истёк, пройдите курс заново до этой даты:\n{{link}}' },
    en: { title: 'Your certificate is about to expire', body: 'Hello, {{firstName}}!\n\nYour certificate for the course "{{course}}" is valid until {{date}}. To keep it, take the course again before that date:\n{{link}}' },
    kk: { title: 'Сертификаттың мерзімі аяқталуға жақын', body: 'Сәлеметсіз бе, {{firstName}}!\n\n«{{course}}» курсы бойынша сертификат {{date}} дейін жарамды. Мерзімі өтпеу үшін курсты осы күнге дейін қайта өтіңіз:\n{{link}}' },
    zh: { title: '证书即将到期', body: '{{firstName}}，您好！\n\n课程“{{course}}”的证书有效期至 {{date}}。为避免过期，请在该日期前重新学习课程：\n{{link}}' },
  },
  mail_install_link: {
    ru: { title: 'Установка приложения', body: 'Здравствуйте, {{firstName}}!\n\nОткройте ссылку на телефоне: страница покажет, как установить приложение на экран «Домой»:\n{{link}}\n\nЕсли ссылка открылась внутри Telegram или почтового приложения, выберите «Открыть в браузере».' },
    en: { title: 'Install the app', body: 'Hello, {{firstName}}!\n\nOpen the link on your phone: the page shows how to put the app on your home screen:\n{{link}}\n\nIf the link opened inside Telegram or a mail app, choose "Open in browser".' },
    kk: { title: 'Қолданбаны орнату', body: 'Сәлеметсіз бе, {{firstName}}!\n\nСілтемені телефонда ашыңыз: бет қолданбаны «Басты» экранға қалай орнату керегін көрсетеді:\n{{link}}\n\nСілтеме Telegram немесе пошта қолданбасының ішінде ашылса, «Браузерде ашу» таңдаңыз.' },
    zh: { title: '安装应用', body: '{{firstName}}，您好！\n\n请在手机上打开链接：页面会说明如何把应用添加到主屏幕：\n{{link}}\n\n如果链接在 Telegram 或邮件应用内打开，请选择“在浏览器中打开”。' },
  },
  mail_session_link: {
    ru: { title: 'Вам назначена проверка', body: 'Здравствуйте, {{firstName}}!\n\nВам назначена проверка. Откройте ссылку и войдите, нужный экран откроется сразу после входа:\n{{link}}\n\nЕсли ссылка открылась внутри Telegram или почтового приложения, выберите «Открыть в браузере».' },
    en: { title: 'A check is assigned to you', body: 'Hello, {{firstName}}!\n\nA check is assigned to you. Open the link and sign in, the right screen opens right after signing in:\n{{link}}\n\nIf the link opened inside Telegram or a mail app, choose "Open in browser".' },
    kk: { title: 'Сізге тексеру тағайындалды', body: 'Сәлеметсіз бе, {{firstName}}!\n\nСізге тексеру тағайындалды. Сілтемені ашып, жүйеге кіріңіз, қажетті экран кіргеннен кейін бірден ашылады:\n{{link}}\n\nСілтеме Telegram немесе пошта қолданбасының ішінде ашылса, «Браузерде ашу» таңдаңыз.' },
    zh: { title: '已为您分配一项检查', body: '{{firstName}}，您好！\n\n已为您分配一项检查。请打开链接并登录，登录后会直接进入对应页面：\n{{link}}\n\n如果链接在 Telegram 或邮件应用内打开，请选择“在浏览器中打开”。' },
  },
} as const;

export type LetterKey = keyof typeof LETTER_TEXTS;

/** A letter without its link is useless, so own wording must keep the placeholder. */
export const LETTERS_WITH_LINK: readonly LetterKey[] = ['mail_invitation', 'mail_password_reset', 'mail_install_link', 'mail_session_link'];
