export type AttemptReportLocale = 'ru' | 'en' | 'kk' | 'zh';

export type Labels = {
  title: string; employee: string; department: string; test: string; attempt: (number: number, of: number) => string; date: string; status: string;
  passed: string; failed: string; review: string; correct: (correct: number, total: number) => string; percent: string; passing: string; score: string; time: string; leaves: string;
  scoring: string; allOrNothing: string; partial: string; changed: string; yes: string; no: string; none: string;
  types: Record<string, string>; questionStatus: Record<'correct' | 'partial' | 'incorrect' | 'pending', string>;
  points: (score: number, max: number) => string; option: string; right: string; chosen: string; given: string; expected: string; comment: string;
  page: (page: number, pages: number) => string; minutes: (minutes: number, seconds: number) => string; noAnswer: string;
};

export const LABELS: Record<AttemptReportLocale, Labels> = {
  ru: {
    title: 'Результаты прохождения теста', employee: 'Сотрудник', department: 'Подразделение', test: 'Тест', attempt: (n, of) => `${n} из ${of}`, date: 'Дата (UTC)', status: 'Статус',
    passed: 'Сдан', failed: 'Не сдан', review: 'Ожидает проверки', correct: (c, t) => `Верных ответов: ${c} из ${t}`, percent: 'Результат', passing: 'Проходной балл', score: 'Баллы', time: 'Время', leaves: 'Уходы со страницы',
    scoring: 'Вопросы с несколькими ответами', allOrNothing: 'всё или ничего', partial: 'частичный балл', changed: 'После этой попытки тест изменили: показаны вопросы так, как их видел сотрудник.',
    yes: 'Верно', no: 'Неверно', none: '—',
    types: { single_choice: 'Один ответ', multiple_choice: 'Несколько ответов', true_false: 'Верно или неверно', matching: 'Соответствие', ordering: 'Порядок', fill_blank: 'Пропуски', short_answer: 'Короткий ответ', image_drop: 'Объекты на изображении', card_sort: 'Сортировка карточек', hotspot: 'Место на картинке', numeric: 'Число' },
    questionStatus: { correct: 'Верно', partial: 'Частично', incorrect: 'Неверно', pending: 'Ждёт проверки' },
    points: (s, m) => `${s} из ${m} б.`, option: 'Вариант', right: 'Верный', chosen: 'Ответ сотрудника', given: 'Ответ сотрудника', expected: 'Верный ответ', comment: 'Комментарий проверяющего',
    page: (p, n) => `Страница ${p} из ${n}`, minutes: (m, s) => `${m} мин ${s} с`, noAnswer: 'нет ответа',
  },
  en: {
    title: 'Test attempt report', employee: 'Employee', department: 'Department', test: 'Test', attempt: (n, of) => `${n} of ${of}`, date: 'Date (UTC)', status: 'Status',
    passed: 'Passed', failed: 'Failed', review: 'Awaiting review', correct: (c, t) => `Correct answers: ${c} of ${t}`, percent: 'Result', passing: 'Passing score', score: 'Points', time: 'Time', leaves: 'Left the page',
    scoring: 'Multiple-answer questions', allOrNothing: 'all or nothing', partial: 'partial score', changed: 'The test was edited after this attempt: the questions are shown as the employee saw them.',
    yes: 'True', no: 'False', none: '—',
    types: { single_choice: 'Single answer', multiple_choice: 'Multiple answers', true_false: 'True or false', matching: 'Matching', ordering: 'Ordering', fill_blank: 'Fill in the blanks', short_answer: 'Short answer', image_drop: 'Objects on an image', card_sort: 'Card sorting', hotspot: 'Spot on a picture', numeric: 'Number' },
    questionStatus: { correct: 'Correct', partial: 'Partly correct', incorrect: 'Incorrect', pending: 'Awaiting review' },
    points: (s, m) => `${s} of ${m} pts`, option: 'Option', right: 'Correct', chosen: 'Employee answer', given: 'Employee answer', expected: 'Correct answer', comment: 'Reviewer comment',
    page: (p, n) => `Page ${p} of ${n}`, minutes: (m, s) => `${m} min ${s} s`, noAnswer: 'no answer',
  },
  kk: {
    title: 'Тест тапсыру нәтижелері', employee: 'Қызметкер', department: 'Бөлім', test: 'Тест', attempt: (n, of) => `${n} / ${of}`, date: 'Күні (UTC)', status: 'Күйі',
    passed: 'Тапсырды', failed: 'Тапсырмады', review: 'Тексеруді күтуде', correct: (c, t) => `Дұрыс жауаптар: ${c} / ${t}`, percent: 'Нәтиже', passing: 'Өту балы', score: 'Ұпай', time: 'Уақыты', leaves: 'Беттен шығу',
    scoring: 'Бірнеше жауабы бар сұрақтар', allOrNothing: 'не бәрі, не ештеңе', partial: 'ішінара ұпай', changed: 'Бұл әрекеттен кейін тест өзгертілді: сұрақтар қызметкер көрген күйінде көрсетілген.',
    yes: 'Дұрыс', no: 'Бұрыс', none: '—',
    types: { single_choice: 'Бір жауап', multiple_choice: 'Бірнеше жауап', true_false: 'Дұрыс немесе бұрыс', matching: 'Сәйкестік', ordering: 'Реттілік', fill_blank: 'Бос орындар', short_answer: 'Қысқа жауап', image_drop: 'Суреттегі нысандар', card_sort: 'Карточкаларды сұрыптау', hotspot: 'Суреттегі орын', numeric: 'Сан' },
    questionStatus: { correct: 'Дұрыс', partial: 'Ішінара', incorrect: 'Бұрыс', pending: 'Тексеруді күтуде' },
    points: (s, m) => `${s} / ${m} ұпай`, option: 'Нұсқа', right: 'Дұрыс', chosen: 'Қызметкер жауабы', given: 'Қызметкер жауабы', expected: 'Дұрыс жауап', comment: 'Тексерушінің пікірі',
    page: (p, n) => `${p} / ${n} бет`, minutes: (m, s) => `${m} мин ${s} с`, noAnswer: 'жауап жоқ',
  },
  zh: {
    title: '测试作答报告', employee: '员工', department: '部门', test: '测试', attempt: (n, of) => `第 ${n} 次，共 ${of} 次`, date: '日期 (UTC)', status: '状态',
    passed: '已通过', failed: '未通过', review: '待审核', correct: (c, t) => `答对：${c} / ${t}`, percent: '成绩', passing: '及格分', score: '得分', time: '用时', leaves: '离开页面',
    scoring: '多选题', allOrNothing: '全对才得分', partial: '部分得分', changed: '此次作答之后测试已被修改：题目按员工当时看到的内容显示。',
    yes: '正确', no: '错误', none: '—',
    types: { single_choice: '单选', multiple_choice: '多选', true_false: '判断', matching: '匹配', ordering: '排序', fill_blank: '填空', short_answer: '简答', image_drop: '图片拖放', card_sort: '卡片分类', hotspot: '图片上的位置', numeric: '数字' },
    questionStatus: { correct: '正确', partial: '部分正确', incorrect: '错误', pending: '待审核' },
    points: (s, m) => `${s} / ${m} 分`, option: '选项', right: '正确', chosen: '员工答案', given: '员工答案', expected: '正确答案', comment: '审核意见',
    page: (p, n) => `第 ${p} 页，共 ${n} 页`, minutes: (m, s) => `${m} 分 ${s} 秒`, noAnswer: '未作答',
  },
};
