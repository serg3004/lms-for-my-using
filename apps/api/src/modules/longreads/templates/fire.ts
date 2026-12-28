import { defineTemplate } from './define.js';

const ru = {
  name: 'Пожарная безопасность', description: 'Причины пожаров, порядок эвакуации, огнетушители и самопроверка.',
  c1: 'Почему это важно', picture: 'Огонь и огнетушитель', lead: 'Напишите, где находятся выходы и кто отвечает за пожарную безопасность.',
  know: [['Телефон', '101 или 112'], ['Выход', 'Укажите ближайший'], ['Сбор', 'Укажите место сбора']],
  c2: 'Причины пожаров', causesTitle: 'Откуда начинается пожар (пример, замените своими данными)', causes: ['Электрика', 'Курение', 'Открытый огонь', 'Прочее'],
  never: ['Не оставляйте приборы включёнными без присмотра', 'Не загромождайте проходы и выходы', 'Не курите вне отведённых мест'],
  c3: 'Действия при пожаре', steps: [['Сообщить', 'Позвоните 101 или 112 и поднимите тревогу'], ['Отключить', 'Если безопасно, выключите оборудование'], ['Выйти', 'Идите к выходу, не пользуйтесь лифтом'], ['Собраться', 'Ждите на месте сбора и отметьтесь']],
  danger: 'Не возвращайтесь в здание за вещами. Жизнь дороже имущества.',
  c4: 'Огнетушитель', use: [['1', 'Сорвите пломбу', 'И выдерните чеку.'], ['2', 'Направьте раструб', 'На основание огня, а не на пламя.'], ['3', 'Нажмите рычаг', 'Тушите с безопасного расстояния, спиной к выходу.']],
  kinds: [['Огнетушитель', 'Что тушит', 'Чего нельзя'], ['Порошковый', 'Почти всё, в том числе электрику', 'Применять в тесном помещении без нужды'], ['Углекислотный', 'Электрику до 1000 В, жидкости', 'Держаться за раструб голой рукой'], ['Водный', 'Дерево, бумагу, ткань', 'Тушить электрику и масло']],
  c5: 'Проверьте себя', cards: [['Горит прибор под напряжением', 'Не водой: порошок или углекислота'], ['Дым в коридоре', 'Пригнуться, идти к выходу'], ['Огонь не тушится за минуту', 'Уходить и закрыть дверь']],
  questions: [['Можно ли ехать на лифте?', 'Нет, только по лестнице.'], ['Кто звонит пожарным?', 'Любой, кто увидел огонь.'], ['Куда идти после выхода?', 'На место сбора.']],
};
const en: typeof ru = {
  name: 'Fire safety', description: 'What starts fires, how to evacuate, extinguishers and a self-check.',
  c1: 'Why it matters', picture: 'A flame and an extinguisher', lead: 'Say where the exits are and who is responsible for fire safety.',
  know: [['Phone', '101 or 112'], ['Exit', 'Name the nearest one'], ['Assembly', 'Name the assembly point']],
  c2: 'What starts fires', causesTitle: 'Where fires start (example, use your own figures)', causes: ['Electrics', 'Smoking', 'Open flame', 'Other'],
  never: ['Do not leave devices on unattended', 'Do not block passages and exits', 'Smoke only where allowed'],
  c3: 'If there is a fire', steps: [['Report', 'Call 101 or 112 and raise the alarm'], ['Switch off', 'If it is safe, switch equipment off'], ['Get out', 'Go to the exit, do not use the lift'], ['Assemble', 'Wait at the assembly point and check in']],
  danger: 'Do not go back into the building for belongings. Life matters more.',
  c4: 'The extinguisher', use: [['1', 'Break the seal', 'And pull out the pin.'], ['2', 'Point the nozzle', 'At the base of the fire, not the flames.'], ['3', 'Squeeze the lever', 'Fight from a safe distance with your back to the exit.']],
  kinds: [['Extinguisher', 'What it puts out', 'Never'], ['Powder', 'Almost anything, electrics too', 'Use in a tiny room without need'], ['CO2', 'Electrics up to 1000 V, liquids', 'Hold the horn with a bare hand'], ['Water', 'Wood, paper, cloth', 'Use on electrics or oil']],
  c5: 'Check yourself', cards: [['A live appliance is burning', 'No water: powder or CO2'], ['Smoke in the corridor', 'Stay low and head for the exit'], ['The fire is not out in a minute', 'Leave and close the door']],
  questions: [['May you use the lift?', 'No, only the stairs.'], ['Who calls the fire brigade?', 'Anyone who sees the fire.'], ['Where do you go after leaving?', 'To the assembly point.']],
};
const kk: typeof ru = {
  name: 'Өрт қауіпсіздігі', description: 'Өрттің себептері, эвакуация тәртібі, өрт сөндіргіштер және өзін-өзі тексеру.',
  c1: 'Бұл неге маңызды', picture: 'Жалын мен өрт сөндіргіш', lead: 'Шығу есіктері қайда және өрт қауіпсіздігіне кім жауапты екенін жазыңыз.',
  know: [['Телефон', '101 немесе 112'], ['Шығу', 'Ең жақынын көрсетіңіз'], ['Жиналу', 'Жиналу орнын көрсетіңіз']],
  c2: 'Өрттің себептері', causesTitle: 'Өрт неден басталады (мысал, өз деректеріңізді қойыңыз)', causes: ['Электр', 'Темекі', 'Ашық от', 'Басқа'],
  never: ['Құралдарды қараусыз қосулы қалдырмаңыз', 'Өтпелер мен шығуларды бөгемеңіз', 'Темекіні тек рұқсат етілген жерде тартыңыз'],
  c3: 'Өрт кезіндегі әрекет', steps: [['Хабарлау', '101 немесе 112 нөміріне қоңырау шалып, дабыл қағыңыз'], ['Өшіру', 'Қауіпсіз болса, жабдықты өшіріңіз'], ['Шығу', 'Шығуға барыңыз, лифт пайдаланбаңыз'], ['Жиналу', 'Жиналу орнында күтіп, белгіленіңіз']],
  danger: 'Заттарыңыз үшін ғимаратқа қайта кірмеңіз. Өмір қымбат.',
  c4: 'Өрт сөндіргіш', use: [['1', 'Пломбаны үзіңіз', 'Сақтандырғышты суырыңыз.'], ['2', 'Түтікті бағыттаңыз', 'Жалынға емес, оттың түбіне.'], ['3', 'Тұтқаны басыңыз', 'Шығуға арқаңызды беріп, қауіпсіз қашықтықтан сөндіріңіз.']],
  kinds: [['Сөндіргіш', 'Нені сөндіреді', 'Болмайды'], ['Ұнтақты', 'Бәрін дерлік, электрді де', 'Тар бөлмеде қажетсіз қолдану'], ['Көмірқышқылды', '1000 В дейінгі электр, сұйықтықтар', 'Түтігін жалаң қолмен ұстау'], ['Сулы', 'Ағаш, қағаз, мата', 'Электр мен майды сөндіру']],
  c5: 'Өзіңізді тексеріңіз', cards: [['Ток берілген құрал жанып жатыр', 'Сумен емес: ұнтақ не көмірқышқыл'], ['Дәлізде түтін', 'Еңкейіп, шығуға бару'], ['Бір минутта сөнбеді', 'Кетіп, есікті жабу']],
  questions: [['Лифтпен жүруге бола ма?', 'Жоқ, тек баспалдақпен.'], ['Өрт сөндірушілерді кім шақырады?', 'Отты көрген кез келген адам.'], ['Шыққаннан кейін қайда барады?', 'Жиналу орнына.']],
};
const zh: typeof ru = {
  name: '消防安全', description: '起火原因、疏散步骤、灭火器和自测。',
  c1: '为什么重要', picture: '火焰和灭火器', lead: '请写明出口位置和消防安全负责人。',
  know: [['电话', '101 或 112'], ['出口', '写明最近的出口'], ['集合', '写明集合地点']],
  c2: '起火原因', causesTitle: '火灾从哪里开始（示例，请替换为你的数据）', causes: ['电气', '吸烟', '明火', '其他'],
  never: ['不要让电器无人看管地运行', '不要堵塞通道和出口', '只在指定区域吸烟'],
  c3: '发生火灾时', steps: [['报警', '拨打 101 或 112 并发出警报'], ['断电', '在安全的情况下关闭设备'], ['撤离', '走向出口，不要乘电梯'], ['集合', '在集合点等待并报到']],
  danger: '不要返回楼内取物品。生命比财物重要。',
  c4: '灭火器', use: [['1', '拆掉铅封', '并拔出保险销。'], ['2', '对准喷管', '对准火焰根部，而不是火苗。'], ['3', '按下压把', '背对出口，在安全距离灭火。']],
  kinds: [['灭火器', '适用范围', '禁忌'], ['干粉', '几乎所有火灾，含电气', '无必要时在狭小空间使用'], ['二氧化碳', '1000 伏以下电气、液体', '徒手握喷筒'], ['水基', '木材、纸张、织物', '扑救电气和油类']],
  c5: '自测', cards: [['带电设备起火', '不能用水：用干粉或二氧化碳'], ['走廊有烟', '弯腰走向出口'], ['一分钟内扑不灭', '撤离并关门']],
  questions: [['可以乘电梯吗？', '不可以，只能走楼梯。'], ['谁来报火警？', '任何发现火情的人。'], ['出楼后去哪里？', '去集合点。']],
};

export const fire = defineTemplate(
  { id: 'fire', accent: '#B42318', icon: '🔥', art: 'fire', layout: 'cards', headingFont: 'montserrat', bodyFont: 'manrope' },
  { ru, en, kk, zh },
  (w, k) => [
    k.chapter(w.c1, k.art('fire', w.picture, 70), k.text(w.lead), k.cards(['phone', 'exit', 'flag'], w.know)),
    k.chapter(w.c2, k.chart('pie', w.causesTitle, '%', w.causes, [45, 25, 15, 15]), k.list(w.never, 'arrow')),
    k.chapter(w.c3, k.diagram('process', w.steps), k.note(w.danger, 'danger')),
    k.chapter(w.c4, k.timeline(w.use), k.divider('slant'), k.table(w.kinds)),
    k.chapter(w.c5, k.cardsToTurn(w.cards), k.accordion(w.questions)),
  ],
);
