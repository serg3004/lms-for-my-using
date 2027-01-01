import type { Page } from '@playwright/test';

// «Что нового» lists CHANGELOG.md, which every change of the product grows: a new entry changes the height of the list and moves
// everything under it, so the picture of the screen would break with each change. The comparison of pictures therefore gives the page
// the list as it was when the pictures of the reference were taken (the entries at the top then, and one more so «Показать ещё» stays).
// Retake those pictures and change this list together.
const entries: [pr: string, section: string, title: string][] = [
  ['1360', 'Changed', 'Приёмка: организационная структура проще, студия по ролям, списки студии карточками'],
  ['1359', 'Fixed', 'Языки, темы и размеры экранов: телефон, клавиатура, читаемый цвет'],
  ['1358', 'Fixed', 'Портал ученика: тесты и свои курсы открываются, экраны и окна как в эталоне'],
  ['1357', 'Added', 'Урок после ошибки: сам назначается и открывает повторную проверку'],
  ['1356', 'Added', 'Чек-листы: задачи по замечаниям, повтор по расписанию, числа и подпись, заполнение без интернета, новый вид'],
  ['1355', 'Changed', 'Лонгрид: новый вид редактора и чтения, удобное окно блоков, новые эффекты, без человечков'],
  ['1354', 'Added', 'Тесты: вопросы «место на картинке» и «число», темы, пересдача ошибок, время на вопрос'],
  ['1352', 'Added', 'Лонгрид: сценарии с выбором, вопросы в видео, комментарии, словарик, свои блоки, расписание и сертификат'],
  ['1351', 'Fixed', 'Строка критерия чек-листа на узком телефоне'],
];

export async function frozenNews(page: Page) {
  const items = entries.map(([pr, section, title]) => ({ pr, section, title, texts: { ru: title, en: title, kk: title, zh: title } }));
  await page.route('**/changelog', (route) => route.fulfill({ json: { items } }));
}
