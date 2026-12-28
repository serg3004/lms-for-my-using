import { defineTemplate } from './define.js';

const ru = {
  name: 'Знакомство с продуктом', description: 'Что мы продаём, кому это нужно, из чего состоит и чем отличается.',
  c1: 'Что это за продукт', picture: 'Витрина магазина', lead: 'Опишите продукт одной-двумя фразами: что это и какую задачу решает.',
  benefits: [['Экономит время', 'Назовите, на чём именно'], ['Надёжный', 'Гарантия и поддержка'], ['Простой', 'Начать можно сразу']],
  c2: 'Кому подходит', buyers: [['Частный клиент', 'Что ему важно и какой вариант предложить.'], ['Малый бизнес', 'Какие задачи закрывает продукт.'], ['Крупная компания', 'Условия, сроки и сопровождение.']],
  c3: 'Из чего состоит', levels: [['Главная польза', 'Ради чего покупают'], ['Основные функции', 'Что делает каждый день'], ['Дополнения', 'Что можно подключить'], ['Сервис', 'Доставка, помощь, гарантия']],
  c4: 'Цифры', salesTitle: 'Продажи по кварталам (пример, замените своими)', unit: 'шт.', quarters: ['1 кв.', '2 кв.', '3 кв.', '4 кв.'],
  facts: [['мес.', 'гарантия (пример)'], ['дн.', 'доставка (пример)'], ['%', 'берут повторно (пример)']],
  c5: 'Сравнение и вопросы', compare: [['Признак', 'Наш продукт', 'Обычный вариант'], ['Запуск', 'В тот же день', 'До недели'], ['Поддержка', 'Каждый день', 'По будням'], ['Гарантия', '12 месяцев', '6 месяцев']],
  cards: [['Чем мы лучше?', 'Назовите два отличия'], ['Что если сломается?', 'Порядок гарантии'], ['Сколько стоит?', 'Цена и что в неё входит']],
  tip: 'Замените примеры своими данными и фотографиями товара.',
};
const en: typeof ru = {
  name: 'Product introduction', description: 'What we sell, who needs it, what it is made of and how it differs.',
  c1: 'What the product is', picture: 'A shop front', lead: 'Describe the product in a sentence or two: what it is and what it solves.',
  benefits: [['Saves time', 'Say on what exactly'], ['Reliable', 'Warranty and support'], ['Simple', 'Start straight away']],
  c2: 'Who it suits', buyers: [['Private customer', 'What matters to them and what to offer.'], ['Small business', 'Which tasks the product covers.'], ['Large company', 'Terms, timing and support.']],
  c3: 'What it is made of', levels: [['Main benefit', 'Why people buy it'], ['Core functions', 'What it does every day'], ['Add-ons', 'What can be added'], ['Service', 'Delivery, help, warranty']],
  c4: 'Figures', salesTitle: 'Sales by quarter (example, use your own)', unit: 'units', quarters: ['Q1', 'Q2', 'Q3', 'Q4'],
  facts: [['mo', 'warranty (example)'], ['days', 'delivery (example)'], ['%', 'buy again (example)']],
  c5: 'Comparison and questions', compare: [['Feature', 'Our product', 'The usual one'], ['Setup', 'The same day', 'Up to a week'], ['Support', 'Every day', 'Weekdays'], ['Warranty', '12 months', '6 months']],
  cards: [['Why are we better?', 'Name two differences'], ['What if it breaks?', 'The warranty steps'], ['What does it cost?', 'The price and what it includes']],
  tip: 'Replace the examples with your own figures and product photos.',
};
const kk: typeof ru = {
  name: 'Өніммен танысу', description: 'Не сатамыз, кімге керек, неден тұрады және несімен ерекшеленеді.',
  c1: 'Бұл қандай өнім', picture: 'Дүкен сөресі', lead: 'Өнімді бір-екі сөйлеммен сипаттаңыз: бұл не және қандай мәселені шешеді.',
  benefits: [['Уақыт үнемдейді', 'Нақты неде екенін айтыңыз'], ['Сенімді', 'Кепілдік пен қолдау'], ['Қарапайым', 'Бірден бастауға болады']],
  c2: 'Кімге жарайды', buyers: [['Жеке клиент', 'Оған не маңызды және не ұсыну керек.'], ['Шағын бизнес', 'Өнім қандай міндеттерді жабады.'], ['Ірі компания', 'Шарттар, мерзім және сүйемелдеу.']],
  c3: 'Неден тұрады', levels: [['Басты пайда', 'Не үшін сатып алады'], ['Негізгі мүмкіндіктер', 'Күн сайын не істейді'], ['Қосымшалар', 'Не қосуға болады'], ['Сервис', 'Жеткізу, көмек, кепілдік']],
  c4: 'Сандар', salesTitle: 'Тоқсан бойынша сатылым (мысал, өзіңіздікін қойыңыз)', unit: 'дана', quarters: ['1-тоқсан', '2-тоқсан', '3-тоқсан', '4-тоқсан'],
  facts: [['ай', 'кепілдік (мысал)'], ['күн', 'жеткізу (мысал)'], ['%', 'қайта алады (мысал)']],
  c5: 'Салыстыру және сұрақтар', compare: [['Белгі', 'Біздің өнім', 'Әдеттегі нұсқа'], ['Іске қосу', 'Сол күні', 'Бір аптаға дейін'], ['Қолдау', 'Күн сайын', 'Жұмыс күндері'], ['Кепілдік', '12 ай', '6 ай']],
  cards: [['Біз несімен жақсымыз?', 'Екі айырмашылықты атаңыз'], ['Бұзылса ше?', 'Кепілдік тәртібі'], ['Қанша тұрады?', 'Бағасы және оған не кіреді']],
  tip: 'Мысалдарды өз деректеріңіз бен тауар фотоларымен ауыстырыңыз.',
};
const zh: typeof ru = {
  name: '产品介绍', description: '我们卖什么、谁需要、由什么组成、有何不同。',
  c1: '这是什么产品', picture: '商店橱窗', lead: '用一两句话介绍产品：是什么、解决什么问题。',
  benefits: [['节省时间', '说明具体省在哪里'], ['可靠', '质保和支持'], ['简单', '马上就能用']],
  c2: '适合谁', buyers: [['个人客户', '他看重什么、该推荐什么。'], ['小型企业', '产品能解决哪些任务。'], ['大型公司', '条件、周期和服务。']],
  c3: '产品构成', levels: [['核心价值', '客户为何购买'], ['主要功能', '日常能做什么'], ['增值项', '还能加什么'], ['服务', '配送、帮助、质保']],
  c4: '数据', salesTitle: '季度销量（示例，请替换）', unit: '件', quarters: ['一季度', '二季度', '三季度', '四季度'],
  facts: [['个月', '质保期（示例）'], ['天', '配送时间（示例）'], ['%', '复购率（示例）']],
  c5: '对比与问题', compare: [['项目', '我们的产品', '常见产品'], ['启用', '当天', '最长一周'], ['支持', '每天', '工作日'], ['质保', '12个月', '6个月']],
  cards: [['我们好在哪里？', '说出两点区别'], ['坏了怎么办？', '质保流程'], ['多少钱？', '价格及包含内容']],
  tip: '请用你的数据和产品照片替换示例。',
};

export const product = defineTemplate(
  { id: 'product', accent: '#4338CA', icon: '📦', art: 'shop', layout: 'focus', headingFont: 'rubik', bodyFont: 'inter' },
  { ru, en, kk, zh },
  (w, k) => [
    k.chapter(w.c1, k.art('shop', w.picture, 80), k.text(w.lead), k.cards(['clock', 'shield', 'bulb'], w.benefits)),
    k.chapter(w.c2, k.tabs(w.buyers)),
    k.chapter(w.c3, k.diagram('pyramid', w.levels)),
    k.chapter(w.c4, k.chart('line', w.salesTitle, w.unit, w.quarters, [120, 180, 160, 240]), k.counters([12, 2, 60], w.facts)),
    k.chapter(w.c5, k.table(w.compare), k.cardsToTurn(w.cards), k.note(w.tip)),
  ],
);
