import { defineTemplate } from './define.js';

const ru = {
  name: 'Информационная безопасность', description: 'Угрозы, пароли, подозрительные письма и что делать, если что-то случилось.',
  c1: 'Что мы защищаем', picture: 'Замок и щит', lead: 'Напишите, какие данные есть у компании и почему их нельзя терять.',
  assets: [['Пароли', 'Только ваши, никому не передавать'], ['Ключи и доступы', 'Не оставлять без присмотра'], ['Письма и файлы', 'Проверять отправителя']],
  c2: 'Угрозы', threats: [['Поддельное письмо', 'Просят срочно перейти по ссылке или прислать пароль.'], ['Чужая флешка', 'Может заразить компьютер. Не подключайте.'], ['Звонок «из поддержки»', 'Настоящая поддержка не спрашивает пароль.']],
  chartTitle: 'Откуда приходят атаки (пример, замените своими данными)', sources: ['Письма', 'Звонки', 'Сайты', 'Носители'],
  c3: 'Пароли', passwords: ['Не короче 12 знаков', 'Разные для разных сервисов', 'Двухшаговый вход там, где он есть', 'Не записывать на бумажке у монитора'],
  layers: [['Ваше внимание', 'Первая защита'], ['Пароль и второй шаг', 'Закрывают вход'], ['Обновления', 'Закрывают дыры'], ['Копии файлов', 'Спасают, если всё же случилось']],
  c4: 'Подозрительное письмо', names: ['Коллега', 'Вы'], talk: ['Пришло письмо от директора: срочно оплатить счёт.', 'Адрес точно его? Проверь буквы после «@».', 'Ой, одна буква другая.', 'Не открывай вложение, сообщи в поддержку.'],
  warn: 'Срочность и просьба никому не говорить — признаки обмана.',
  c5: 'Проверьте себя', cards: [['Просят пароль по телефону', 'Не называть, сообщить в поддержку'], ['Открыли вложение из странного письма', 'Отключить сеть и сразу сообщить'], ['Потеряли пропуск или телефон', 'Сразу сообщить, чтобы отключили доступ']],
  ask: 'Приходили ли вам подозрительные письма?',
};
const en: typeof ru = {
  name: 'Information security', description: 'Threats, passwords, suspicious messages and what to do when something happens.',
  c1: 'What we protect', picture: 'A lock and a shield', lead: 'Say which data the company holds and why it must not be lost.',
  assets: [['Passwords', 'Yours only, never pass them on'], ['Keys and access', 'Never leave them unattended'], ['Mail and files', 'Check the sender']],
  c2: 'Threats', threats: [['A fake message', 'Asks you to follow a link or send a password at once.'], ['A stranger’s flash drive', 'It may infect the computer. Do not plug it in.'], ['A call “from support”', 'Real support never asks for your password.']],
  chartTitle: 'Where attacks come from (example, use your own figures)', sources: ['Mail', 'Calls', 'Websites', 'Drives'],
  c3: 'Passwords', passwords: ['At least 12 characters', 'A different one for each service', 'Two-step sign-in wherever offered', 'No sticky note by the screen'],
  layers: [['Your attention', 'The first defence'], ['Password and second step', 'Lock the door'], ['Updates', 'Close the holes'], ['File copies', 'Save you if it happens anyway']],
  c4: 'A suspicious message', names: ['Colleague', 'You'], talk: ['A message from the director: pay this bill urgently.', 'Is it really their address? Check the letters after “@”.', 'Oh, one letter is different.', 'Do not open the attachment, tell support.'],
  warn: 'Urgency and a request to tell no one are signs of a scam.',
  c5: 'Check yourself', cards: [['Someone asks for your password by phone', 'Do not give it, tell support'], ['You opened an attachment from an odd message', 'Disconnect and report at once'], ['You lost a pass or phone', 'Report at once so access is blocked']],
  ask: 'Have you received suspicious messages?',
};
const kk: typeof ru = {
  name: 'Ақпараттық қауіпсіздік', description: 'Қатерлер, құпиясөздер, күмәнді хаттар және бірдеңе болса не істеу керек.',
  c1: 'Нені қорғаймыз', picture: 'Құлып пен қалқан', lead: 'Компанияда қандай деректер бар және оларды неге жоғалтуға болмайтынын жазыңыз.',
  assets: [['Құпиясөздер', 'Тек сіздікі, ешкімге бермеңіз'], ['Кілттер мен рұқсаттар', 'Қараусыз қалдырмаңыз'], ['Хаттар мен файлдар', 'Жіберушіні тексеріңіз']],
  c2: 'Қатерлер', threats: [['Жалған хат', 'Сілтемеге шұғыл өтуді не құпиясөз жіберуді сұрайды.'], ['Бөтен флешка', 'Компьютерді зақымдауы мүмкін. Қоспаңыз.'], ['«Қолдау қызметінен» қоңырау', 'Нағыз қолдау құпиясөз сұрамайды.']],
  chartTitle: 'Шабуыл қайдан келеді (мысал, өз деректеріңізді қойыңыз)', sources: ['Хаттар', 'Қоңыраулар', 'Сайттар', 'Тасығыштар'],
  c3: 'Құпиясөздер', passwords: ['Кемінде 12 таңба', 'Әр қызметке бөлек', 'Бар жерде екі қадамды кіру', 'Монитор жанына қағазға жазбау'],
  layers: [['Сіздің зейініңіз', 'Бірінші қорғаныс'], ['Құпиясөз және екінші қадам', 'Кіруді жабады'], ['Жаңартулар', 'Тесіктерді жабады'], ['Файл көшірмелері', 'Бәрібір болса, құтқарады']],
  c4: 'Күмәнді хат', names: ['Әріптес', 'Сіз'], talk: ['Директордан хат келді: шотты шұғыл төле.', 'Мекенжайы шынымен соныкі ме? «@» белгісінен кейінгі әріптерді тексер.', 'Ой, бір әрпі басқа.', 'Тіркемені ашпа, қолдауға хабарла.'],
  warn: 'Шұғылдық пен ешкімге айтпауды сұрау — алаяқтық белгісі.',
  c5: 'Өзіңізді тексеріңіз', cards: [['Телефонмен құпиясөз сұрайды', 'Айтпаңыз, қолдауға хабарлаңыз'], ['Күмәнді хаттың тіркемесін аштыңыз', 'Желіден ажыратып, бірден хабарлаңыз'], ['Рұқсатнама не телефон жоғалды', 'Рұқсатты өшіру үшін бірден хабарлаңыз']],
  ask: 'Сізге күмәнді хаттар келді ме?',
};
const zh: typeof ru = {
  name: '信息安全', description: '常见威胁、密码、可疑邮件，以及出事后该怎么办。',
  c1: '我们保护什么', picture: '锁和盾牌', lead: '请写明公司有哪些数据，为什么不能丢失。',
  assets: [['密码', '只属于你，不告诉任何人'], ['钥匙和权限', '不要无人看管'], ['邮件和文件', '核对发件人']],
  c2: '威胁', threats: [['伪造邮件', '催你马上点链接或发送密码。'], ['陌生U盘', '可能感染电脑，不要插入。'], ['“技术支持”来电', '真正的支持人员不会索要密码。']],
  chartTitle: '攻击来自哪里（示例，请替换为你的数据）', sources: ['邮件', '电话', '网站', '存储设备'],
  c3: '密码', passwords: ['至少12个字符', '不同服务用不同密码', '能开两步验证就开启', '不要写在显示器旁的纸条上'],
  layers: [['你的警惕', '第一道防线'], ['密码和第二步验证', '锁住入口'], ['系统更新', '堵住漏洞'], ['文件备份', '出事后能恢复']],
  c4: '可疑邮件', names: ['同事', '你'], talk: ['收到总监的邮件：立刻付这笔账单。', '地址确实是他的吗？看看“@”后面的字母。', '哎，有个字母不一样。', '别打开附件，告诉技术支持。'],
  warn: '催得急、要求保密，都是诈骗的迹象。',
  c5: '自测', cards: [['电话里索要密码', '不告知，并报告技术支持'], ['打开了可疑邮件的附件', '断网并立即报告'], ['丢了门禁卡或手机', '立即报告以便停用权限']],
  ask: '你收到过可疑邮件吗？',
};

export const security = defineTemplate(
  { id: 'security', accent: '#334155', icon: '🔐', art: 'security', layout: 'classic', headingFont: 'inter', bodyFont: 'inter' },
  { ru, en, kk, zh },
  (w, k) => [
    k.chapter(w.c1, k.art('security', w.picture, 60), k.text(w.lead), k.cards(['lock', 'key', 'mail'], w.assets)),
    k.chapter(w.c2, k.accordion(w.threats), k.chart('bar', w.chartTitle, '%', w.sources, [60, 20, 15, 5])),
    k.chapter(w.c3, k.list(w.passwords, 'check'), k.diagram('pyramid', w.layers)),
    k.chapter(w.c4, k.dialogue(w.names, w.talk), k.note(w.warn, 'warning')),
    k.chapter(w.c5, k.cardsToTurn(w.cards), k.reaction(w.ask)),
  ],
);
