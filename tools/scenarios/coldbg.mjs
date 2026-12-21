export default async function (page) {
  await page.waitForFunction(() => window.__game);
  const r = await page.evaluate(() => window.__game.garden.colliders.list.filter((c) => Math.hypot((c.x ?? 0) - 8.5, (c.z ?? 0) + 25) < 4).map((c) => JSON.stringify(c)));
  console.log(r.join('\n'));
}
