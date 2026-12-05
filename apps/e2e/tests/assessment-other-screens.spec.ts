import { expect, test, type Page } from '@playwright/test';

// PR 631: the other screens of the tests module (list, analytics, attempt report, review queue, manager list) at 1280 and 360 px:
// no sideways scroll, one label look in the filters, no word split in the place column, a gap between a label and its field.
const aid='57100000-0000-4000-8000-000000000001', tid='57100000-0000-4000-8000-000000000002';
const pick=['Каска','Телефон','Перчатки'].map((text,o)=>({id:`o${o}`,text,correct:o!==1,selected:o<2}));
const report={attempt:{id:tid,status:'completed',passed:false,score:3,maxScore:5,percentage:60,startedAt:'2026-11-29T10:00:00Z',completedAt:'2026-11-29T10:20:00Z',durationSeconds:1200,correct:1,total:2,passingScore:80,number:2,of:3},assessment:{id:aid,title:'Охрана труда'},employee:{id:'u',name:'Иванов Иван',email:'i@example.invalid',department:'Цех 1'},organization:{name:'ООО «Пример»'},scoring:'partial',changedSince:true,questions:[{id:'q1',number:1,type:'multiple_choice',title:'Что надеть на работу?',text:null,points:3,score:1,status:'partial',options:pick,rows:[],comment:null},{id:'q2',number:2,type:'matching',title:'Сопоставьте сигналы',text:null,points:2,score:2,status:'correct',options:[],comment:'Проверено вручную',rows:[{index:1,label:'Красный',given:'Стоп',expected:'Стоп',right:true},{index:2,label:'Синий',given:null,expected:'Иди',right:false}]}]};
const lib={id:'a',title:'Безопасность на рабочем месте',status:'published',courseId:'c',courseTitle:'Охрана труда',questionsCount:8,attemptsCount:12,passRate:75,lastAttemptAt:'2026-11-22T10:00:00Z'};
async function mock(page:Page, role:string){
 await page.route('**/api/v1/**', async (route)=>{
  const u=new URL(route.request().url()); const p=u.pathname.replace('/api/v1','');
  if(p==='/auth/me') return route.fulfill({json:{id:'u1',organizationId:'org',email:'a@example.invalid',firstName:'Админ',lastName:'Тестов',roles:[role],locale:'ru',timezone:'UTC',status:'active'}});
  if(p.endsWith('/theme')) return route.fulfill({json:{themeSettings:{}}});
  if(p==='/notifications/unread-count') return route.fulfill({json:{count:0}});
  if(p===`/attempts/${tid}/report`) return route.fulfill({json:report});
  if(p==='/assessments/library') return route.fulfill({json:{items:[lib,{...lib,id:'b',title:'Вводный инструктаж'}],total:2,page:1,pageSize:20}});
  if(p==='/assessment-folders') return route.fulfill({json:{folders:[{id:'f',name:'Охрана',parentId:null,childFolderCount:0,assessmentCount:2,totalAssessmentCount:2}],rootAssessmentCount:2,assessmentCount:4}});
  if(p==='/courses') return route.fulfill({json:{items:[{id:'c',title:'Охрана труда',organizationId:'org'}]}});
  if(p===`/assessments/${aid}/analytics`) return route.fulfill({json:{title:'Охрана труда',folderId:null,count:1,passed:0,places:{course:0,standalone:1,longread:0},average:60,duration:1200,distribution:[],questions:[],dates:[],departments:[],leaders:[],lagging:[],filters:{departments:[],employees:[],groups:[]},pageSize:20,rows:[{id:tid,name:'Иванов Иван',department:'Цех 1',date:'2026-11-29',place:'standalone',percentage:60,score:3,maxScore:5,passed:false}]}});
  if(p==='/assessment-analytics/layout') return route.fulfill({json:{cards:[]}});
  if(p==='/assessment-reviews') return route.fulfill({json:{answers:[{id:'r1',employee:{firstName:'Иван',lastName:'Иванов'},assessment:'Охрана труда',question:'Объясните решение',response:'Я надел каску и перчатки, потому что так требует инструкция по охране труда.',dueAt:'2026-12-08T00:00:00Z',maxScore:5,canReview:true}],next:null}});
  if(p==='/assessments') return route.fulfill({json:[{id:aid,title:'Охрана труда',mode:'graded',status:'published'},{id:tid,title:'Анкета удовлетворённости',mode:'survey',status:'published'}]});
  return route.fulfill({json:[]});
 });
}
const screens: [string, string, string][] = [['list', 'admin', '/admin/assessments'], ['analytics', 'admin', `/admin/assessments/analytics/${aid}`], ['attempt report', 'admin', `/admin/assessments/attempts/${tid}`], ['review queue', 'instructor', '/learn/assessment-reviews?answerId=r1'], ['manager list', 'manager', '/manager/assessments']];
for (const [name, role, url] of screens) for (const width of [1280, 360]) {
  test(`${name} has no sideways scroll at ${width}`, async ({ page }) => {
    await mock(page, role);
    await page.setViewportSize({ width, height: 900 });
    await page.goto(url);
    await page.locator('main h1').first().waitFor();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
}

test('analytics filters share one label look and the place is not split inside a word', async ({ page }) => {
  await mock(page, 'admin');
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`/admin/assessments/analytics/${aid}`);
  await page.locator('.assessment-analytics__place').first().waitFor();
  const sizes = await page.locator('.assessment-analytics__field > span').evaluateAll((nodes) => nodes.map((node) => getComputedStyle(node).fontSize));
  expect(sizes.length).toBeGreaterThan(3);
  expect(new Set(sizes).size).toBe(1);
  const place = page.locator('.assessment-analytics__place').first();
  await expect(place).toHaveText('Самостоятельно');
  expect((await place.boundingBox())!.height).toBeLessThan(30);
});

test('the review form keeps a gap between a label and its field', async ({ page }) => {
  await mock(page, 'instructor');
  await page.setViewportSize({ width: 360, height: 900 });
  await page.goto('/learn/assessment-reviews?answerId=r1');
  const label = await page.locator('.assessment-review__field > span').first().boundingBox();
  const field = await page.locator('.assessment-review__field input').first().boundingBox();
  expect(field!.y - (label!.y + label!.height)).toBeGreaterThanOrEqual(4);
});
