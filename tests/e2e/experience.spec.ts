import { expect, test } from '@playwright/test';

test.beforeEach(async ({ request }) => {
  const items = await (await request.get('/api/items')).json();
  for (const item of items) await request.delete(`/api/items/${item.id}`);
});

test('保留切换前的输入，自动提取速记标题，关闭前提醒', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '记个想法' }).click();
  const editor = page.getByRole('dialog', { name: '添加收藏' });
  await editor.getByLabel('速记内容').fill('下周去河边看鸟\n带望远镜');
  await expect(editor.getByLabel('标题', { exact: true })).toHaveValue('下周去河边看鸟');
  await editor.getByRole('tab', { name: '地点' }).click();
  await editor.getByLabel('地址（可选）').fill('城西河岸');
  await editor.getByRole('tab', { name: '速记' }).click();
  await expect(editor.getByLabel('速记内容')).toHaveValue('下周去河边看鸟\n带望远镜');
  await expect(editor.getByRole('button', { name: 'AI 整理' })).toHaveCount(0);
  await editor.getByRole('button', { name: '关闭', exact: true }).click();
  await expect(editor.getByRole('button', { name: '继续编辑' })).toBeFocused();
  await editor.getByRole('button', { name: '继续编辑' }).click();
  await editor.getByRole('button', { name: '收藏', exact: true }).click();
  await expect(editor).toBeHidden();
  await expect(page.getByRole('heading', { name: '下周去河边看鸟' })).toBeVisible();
  await page.getByRole('button', { name: '查看', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '收藏详情' })).toContainText('带望远镜');
});

test('星标可在慢请求期间反点，失败时恢复并提示', async ({ page, request }) => {
  const created = await request.post('/api/items', {
    data: { type: 'note', title: '可撤回的星标', content: '内容' },
  });
  const { id } = await created.json();
  let release = () => {};
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  const writes: boolean[] = [];
  await page.route(`**/api/items/${id}`, async (route) => {
    if (route.request().method() !== 'PATCH') return route.continue();
    writes.push(route.request().postDataJSON().starred);
    if (writes.length === 1) await waiting;
    if (writes.length === 3) return route.fulfill({ status: 500, json: { error: '星标保存失败' } });
    await route.continue();
  });
  await page.goto('/');
  await page.getByRole('button', { name: '添加星标 可撤回的星标' }).click();
  const undo = page.getByRole('button', { name: '取消星标 可撤回的星标' });
  await expect(undo).toHaveAttribute('aria-pressed', 'true');
  await undo.click();
  const star = page.getByRole('button', { name: '添加星标 可撤回的星标' });
  await expect(star).toHaveAttribute('aria-pressed', 'false');
  const secondWrite = page.waitForResponse(
    (response) =>
      response.url().endsWith(id) &&
      response.request().method() === 'PATCH' &&
      !response.request().postDataJSON().starred,
  );
  release();
  await secondWrite;
  await expect.poll(() => writes).toEqual([true, false]);
  await star.click();
  await expect(page.getByRole('status')).toHaveText('星标保存失败');
  await expect(star).toHaveAttribute('aria-pressed', 'false');
});

test('会话失效后重新登录，草稿仍可以保存', async ({ page }) => {
  await page.route('**/api/config', (route) =>
    route.fulfill({
      json: { authenticated: true, requiresPassword: true, aiEnabled: false },
    }),
  );
  await page.route('**/api/session', (route) => route.fulfill({ json: { ok: true } }));
  let expired = false;
  await page.route('**/api/items', (route) => {
    if (route.request().method() === 'POST' && !expired) {
      expired = true;
      return route.fulfill({ status: 401, json: { error: '请先输入访问密码' } });
    }
    return route.continue();
  });
  await page.goto('/');
  await page.getByRole('button', { name: '记个想法' }).click();
  const editor = page.getByRole('dialog', { name: '添加收藏' });
  await editor.getByLabel('速记内容').fill('登录回来还能看到这一句');
  await editor.getByRole('button', { name: '收藏', exact: true }).click();
  const login = page.getByRole('dialog', { name: '重新登录' });
  await expect(login).toBeVisible();
  await login.getByLabel('访问密码').fill('test-only');
  await login.getByRole('button', { name: '继续编辑' }).click();
  await expect(login).toHaveCount(0);
  await expect(editor.getByLabel('速记内容')).toHaveValue('登录回来还能看到这一句');
  await editor.getByRole('button', { name: '收藏', exact: true }).click();
  await expect(page.getByRole('heading', { name: '登录回来还能看到这一句' })).toBeVisible();
});

test('深色和减少动态效果在窄屏侧栏与弹窗生效', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(24, 27, 22)');
  await page.getByRole('button', { name: '打开菜单' }).click();
  const menu = page.getByRole('dialog', { name: '收藏菜单' });
  await expect(menu).toHaveCSS('transition-duration', '0s');
  await menu.getByRole('button', { name: '添加收藏' }).click();
  const editor = page.getByRole('dialog', { name: '添加收藏' });
  await expect(editor).toHaveCSS('transition-duration', '0s, 0s');
  await expect(editor).toHaveCSS('background-color', 'rgb(36, 42, 34)');
  expect(await editor.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(
    await editor.evaluate((element) => element.clientWidth),
  );
  await editor.getByRole('button', { name: '关闭', exact: true }).click();
  await expect(page.locator('body')).not.toHaveCSS('overflow', 'hidden');
});

test('图片上传时关闭编辑器，迟到的响应不能改写下一份草稿', async ({ page }) => {
  let release = () => {};
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/uploads', async (route) => {
    await waiting;
    await route.fulfill({ json: { url: '/uploads/late.png' } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: '添加第一件收藏' }).click();
  const editor = page.getByRole('dialog', { name: '添加收藏' });
  await editor.getByRole('tab', { name: '图片' }).click();
  await editor.locator('input[type=file]').setInputFiles({
    name: '迟到的上传.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==',
      'base64',
    ),
  });
  await expect(editor.getByRole('button', { name: /正在上传/ })).toBeVisible();
  await expect(editor.getByRole('tab', { name: '速记' })).toBeDisabled();
  await editor.getByRole('button', { name: '关闭', exact: true }).click();
  await expect(editor).toBeHidden();
  await page.getByRole('button', { name: '记个想法' }).click();
  await editor.getByLabel('速记内容').fill('下一份草稿');
  release();
  await expect(editor.getByLabel('标题', { exact: true })).toHaveValue('下一份草稿');
  await expect(editor.getByAltText('已选择的图片')).toHaveCount(0);
});

test('长列表逐批显示，搜索仍覆盖全部收藏', async ({ page }) => {
  const stamp = '2026-11-30T12:00:00.000Z';
  const collection = Array.from({ length: 75 }, (_, index) => ({
    id: String(index),
    type: 'note',
    title: `长列表条目 ${index}`,
    url: '',
    content: '正文',
    description: '',
    address: '',
    cover: '',
    source: '',
    author: '',
    tags: [],
    status: 'unread',
    starred: false,
    createdAt: stamp,
    updatedAt: stamp,
  }));
  await page.route('**/api/items', (route) => route.fulfill({ json: collection }));
  await page.goto('/');
  await expect(page.locator('.item-card')).toHaveCount(48);
  await page.getByLabel('搜索收藏').fill('条目 74');
  await expect(page.getByRole('heading', { name: '长列表条目 74' })).toBeVisible();
  await page.getByRole('button', { name: '清空搜索' }).click();
  await expect(page.locator('.item-card')).toHaveCount(48);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(page.locator('.item-card')).toHaveCount(75);
});
