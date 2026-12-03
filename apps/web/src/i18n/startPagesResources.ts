/** PR 617: texts of the reworked sign-in pages (method switch, full name, organization QR) and of the appearance tabs and start-page backgrounds. */
type Texts = {
  methodEmail: string; methodNumber: string; methodQr: string;
  fullName: string; fullNamePlaceholder: string; fullNameHint: string;
  remember: string;
  orgQr: { hint: string; needOrganization: string; imageLabel: string; openLink: string; note: string };
  appearance: {
    tabs: { main: string; colors: string; presets: string; start: string; json: string };
    presets: { default: string; emerald: string; slate: string; custom: string };
    chooseFile: string; noFile: string;
    start: {
      title: string; hint: string; all: string; perPage: string; empty: string; choose: string; replace: string; remove: string;
      dim: string; pages: { login: string; activate: string; badge: string }; uploaded: string; removed: string; error: string; saved: string; saving: string;
    };
  };
};

export const startPagesResources: Record<'ru' | 'en' | 'kk' | 'zh', Texts> = {
  ru: {
    methodEmail: 'Почта', methodNumber: 'Табельный номер', methodQr: 'QR',
    fullName: 'Ф.И.О.', fullNamePlaceholder: 'Полностью, как в удостоверении личности', fullNameHint: 'Номер и Ф.И.О. только находят вашу запись. Войти можно только с паролем.',
    remember: 'Запомнить организацию, номер и Ф.И.О. на этом устройстве',
    orgQr: {
      hint: 'Введите ID организации и наведите камеру телефона на QR. На телефоне откроется вход, останется ввести номер, Ф.И.О. и пароль.',
      needOrganization: 'Введите ID организации, чтобы получить QR.', imageLabel: 'QR для входа с телефона', openLink: 'Открыть вход на этом устройстве',
      note: 'Код не содержит паролей и личных данных: это только ссылка на вход вашей организации.',
    },
    appearance: {
      tabs: { main: 'Основное', colors: 'Цвета', presets: 'Готовые схемы', start: 'Стартовые страницы', json: 'Импорт и экспорт' },
      presets: { default: 'Синяя по умолчанию', emerald: 'Изумруд', slate: 'Графит', custom: 'Своя схема' },
      chooseFile: 'Выбрать файл', noFile: 'Файл не выбран',
      start: {
        title: 'Фон стартовых страниц', hint: 'Картинка за формой входа, активации и входа по бейджу. Затемнение помогает прочитать текст на любой картинке.',
        all: 'Для всех страниц', perPage: 'Своя картинка для отдельных страниц', empty: 'Изображение не выбрано', choose: 'Выбрать изображение', replace: 'Заменить', remove: 'Убрать',
        dim: 'Затемнение: {{value}}%', pages: { login: 'Вход', activate: 'Активация', badge: 'Вход по бейджу' },
        uploaded: 'Изображение загружено.', removed: 'Изображение убрано.', error: 'Не удалось загрузить изображение. Попробуйте ещё раз.', saved: 'Затемнение сохранено.', saving: 'Сохраняем…',
      },
    },
  },
  en: {
    methodEmail: 'Email', methodNumber: 'Employee number', methodQr: 'QR',
    fullName: 'Full name', fullNamePlaceholder: 'In full, as on your ID document', fullNameHint: 'The number and the full name only find your record. You can sign in only with the password.',
    remember: 'Remember the organization, number and full name on this device',
    orgQr: {
      hint: 'Enter the organization ID and point your phone camera at the QR. The sign-in opens on the phone; enter the number, full name and password.',
      needOrganization: 'Enter the organization ID to get the QR.', imageLabel: 'QR code to sign in from a phone', openLink: 'Open sign-in on this device',
      note: 'The code holds no passwords or personal data: it is only a link to your organization’s sign-in.',
    },
    appearance: {
      tabs: { main: 'General', colors: 'Colors', presets: 'Ready schemes', start: 'Start pages', json: 'Import / export' },
      presets: { default: 'Default blue', emerald: 'Emerald', slate: 'Slate', custom: 'Custom scheme' },
      chooseFile: 'Choose file', noFile: 'No file chosen',
      start: {
        title: 'Start-page background', hint: 'A picture behind the sign-in, activation and badge sign-in forms. Dimming keeps the text readable on any picture.',
        all: 'For all pages', perPage: 'Own picture for individual pages', empty: 'No image chosen', choose: 'Choose image', replace: 'Replace', remove: 'Remove',
        dim: 'Dimming: {{value}}%', pages: { login: 'Sign in', activate: 'Activation', badge: 'Badge sign-in' },
        uploaded: 'Image uploaded.', removed: 'Image removed.', error: 'Unable to upload the image. Try again.', saved: 'Dimming saved.', saving: 'Saving…',
      },
    },
  },
  kk: {
    methodEmail: 'Пошта', methodNumber: 'Табель нөмірі', methodQr: 'QR',
    fullName: 'Т.А.Ә.', fullNamePlaceholder: 'Жеке куәлікте жазылғандай толық', fullNameHint: 'Нөмір мен Т.А.Ә. тек жазбаңызды табады. Тек құпиясөзбен кіруге болады.',
    remember: 'Ұйымды, нөмірді және Т.А.Ә. осы құрылғыда есте сақтау',
    orgQr: {
      hint: 'Ұйым ID енгізіп, телефон камерасын QR-ға бағыттаңыз. Телефонда кіру беті ашылады, нөмірді, Т.А.Ә. және құпиясөзді енгізу жеткілікті.',
      needOrganization: 'QR алу үшін ұйым ID енгізіңіз.', imageLabel: 'Телефоннан кіруге арналған QR', openLink: 'Кіруді осы құрылғыда ашу',
      note: 'Кодта құпиясөздер мен жеке деректер жоқ: бұл ұйымыңыздың кіру бетіне сілтеме ғана.',
    },
    appearance: {
      tabs: { main: 'Негізгі', colors: 'Түстер', presets: 'Дайын схемалар', start: 'Бастапқы беттер', json: 'Импорт және экспорт' },
      presets: { default: 'Әдепкі көк', emerald: 'Зүмірет', slate: 'Графит', custom: 'Өз схемасы' },
      chooseFile: 'Файл таңдау', noFile: 'Файл таңдалмаған',
      start: {
        title: 'Бастапқы беттердің фоны', hint: 'Кіру, іске қосу және бейдж арқылы кіру формаларының артындағы сурет. Қараңғылау кез келген суретте мәтінді оқуға көмектеседі.',
        all: 'Барлық беттер үшін', perPage: 'Жеке беттерге жеке сурет', empty: 'Сурет таңдалмаған', choose: 'Сурет таңдау', replace: 'Ауыстыру', remove: 'Жою',
        dim: 'Қараңғылау: {{value}}%', pages: { login: 'Кіру', activate: 'Іске қосу', badge: 'Бейдж арқылы кіру' },
        uploaded: 'Сурет жүктелді.', removed: 'Сурет жойылды.', error: 'Суретті жүктеу мүмкін болмады. Қайталап көріңіз.', saved: 'Қараңғылау сақталды.', saving: 'Сақталуда…',
      },
    },
  },
  zh: {
    methodEmail: '邮箱', methodNumber: '工号', methodQr: '二维码',
    fullName: '姓名', fullNamePlaceholder: '与身份证件一致的全名', fullNameHint: '工号和姓名只用于查找您的记录，只有输入密码才能登录。',
    remember: '在此设备上记住组织、工号和姓名',
    orgQr: {
      hint: '输入组织 ID，用手机摄像头扫描二维码。手机上会打开登录页，输入工号、姓名和密码即可。',
      needOrganization: '输入组织 ID 以获取二维码。', imageLabel: '用于手机登录的二维码', openLink: '在此设备上打开登录',
      note: '二维码不包含密码或个人数据：它只是您所在组织登录页的链接。',
    },
    appearance: {
      tabs: { main: '基本', colors: '颜色', presets: '预设方案', start: '起始页面', json: '导入 / 导出' },
      presets: { default: '默认蓝', emerald: '祖母绿', slate: '石墨', custom: '自定义方案' },
      chooseFile: '选择文件', noFile: '未选择文件',
      start: {
        title: '起始页面背景', hint: '登录、激活和工牌登录表单后面的图片。压暗可让任何图片上的文字都清晰可读。',
        all: '所有页面', perPage: '为单个页面设置单独的图片', empty: '未选择图片', choose: '选择图片', replace: '替换', remove: '移除',
        dim: '压暗：{{value}}%', pages: { login: '登录', activate: '激活', badge: '工牌登录' },
        uploaded: '图片已上传。', removed: '图片已移除。', error: '无法上传图片，请重试。', saved: '压暗设置已保存。', saving: '正在保存…',
      },
    },
  },
};
