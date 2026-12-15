// End-to-end sequence in an isolated profile. Requires Chrome or Playwright Chromium.
import { chromium } from 'playwright'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const report = []
const log = (message) => {
  report.push(message)
  console.log(message)
}
const browser = await chromium.launch({
  channel: process.env.PW_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
})
const errors = []
const url = process.env.GAME_URL || 'http://localhost:5173'
function monitor(page) {
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (e) => {
    if (e.type() === 'error') errors.push(e.text())
  })
}
// Only schedule the game's real frame callbacks. Physics, input and rendering stay intact.
async function open(width, height, touch = false) {
  const page = await browser.newPage({ viewport: { width, height }, isMobile: touch, hasTouch: touch })
  page.setDefaultTimeout(15000)
  monitor(page)
  await page.addInitScript(() => {
    let now = 1,
      id = 0
    const queue = new Map()
    window.requestAnimationFrame = (callback) => {
      queue.set(++id, callback)
      return id
    }
    window.cancelAnimationFrame = (key) => queue.delete(key)
    window.nextFrame = (ms) => {
      now += ms
      for (const [key, fn] of [...queue]) if (queue.delete(key)) fn(now)
      const ui = document.querySelector('#ui')
      const number = (id) => parseInt(document.getElementById(id)?.textContent, 10)
      return {
        pulses:document.querySelector('#game').dataset.pulses,
        screen: document.body.dataset.screen,
        m: number('meters'),
        speed: number('speed'),
        hp: number('hp'),
        charge: number('charge'),
        kills: number('kills'),
        ...ui.dataset,
      }
    }
  })
  await page.goto(url)
  await ready(page)
  return page
}
const tick = (page, ms = 150) => page.evaluate((ms) => window.nextFrame(ms), ms)
async function ready(page) {
  await tick(page)
  await page.locator('#boot').waitFor({ state: 'detached' })
  await page.evaluate(() => document.fonts.ready)
}
const snap = async (p, name, hud) => {
  if (!hud) await tick(p)
  await p.screenshot({ path: 'evidence/v3/' + name + '.png', animations: 'disabled' })
  if (hud) log(name + ' ' + JSON.stringify(hud))
}
const click = (p, name) =>
  p
    .locator('[data-action=' + name + ']')
    .first()
    .click()
const state = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('dust-run:v1')))
async function advance(page, target, test = () => true) {
  let hud = await tick(page, 17)
  for (let i = 0; i < 700; i++) {
    if (hud.screen === 'result' && target === Infinity) return hud
    assert.equal(hud.screen, 'race', 'Unexpected screen before ' + target + ' m: ' + JSON.stringify(hud))
    if (hud.m >= target && test(hud)) return hud
    hud = await tick(page, hud.m >= target - 5 ? 33 : 150)
  }
  assert.fail('Failed to reach ' + target + ' m: ' + JSON.stringify(hud))
}
try {
  log('Playwright Chrome ' + browser.version() + ' / WebGL2 software rendering')
  const rig = await open(1152,648)
  const legacy = {money:2000,level:4,best:408,runs:6,wins:0,total:1450,sound:false}
  await rig.evaluate(v=>localStorage.setItem('dust-run:v1',JSON.stringify(v)),legacy)
  for(const id of ['stock','wheels','armor','turret']){
    await rig.reload()
    await ready(rig)
    await click(rig,'garage')
    const ramTab=rig.locator('[data-action=tab-ram]')
    await ramTab.focus()
    await rig.keyboard.press('Enter')
    assert(await ramTab.evaluate(el=>document.activeElement===el))
    if(id!=='stock'){
      await click(rig,'tab-'+id)
      await snap(rig,'preview-'+id)
      await click(rig,'module')
      const bought = await state(rig)
      assert(bought.owned[id] && !bought.equipped[id])
      assert.equal(bought.total,legacy.total)
      for(const value of [true,false,true]){
        await click(rig,'module')
        const p=await state(rig)
        assert.equal(p.equipped[id],value)
        assert.equal(p.money,bought.money)
      }
    } else await click(rig,'tab-engine')
    await snap(rig,'garage-'+id)
    const saved=await state(rig)
    await rig.reload()
    await ready(rig)
    assert.deepEqual(await state(rig),saved)
    await click(rig,'start')
    await snap(rig,'start-'+id,await tick(rig,1))
    await rig.keyboard.down('w')
    let shot=false
    for(let i=1;i<=30;i++){
      const h=await tick(rig,100)
      if(Number(h.pulses)>0 && !shot){shot=true;await snap(rig,'pulse',h)}
      if(i===10||i===30)await snap(rig,id+'-'+i/10+'s',h)
    }
    assert.equal(shot,id==='turret')
    if(id==='turret'){
      await snap(rig,'damage-full',await advance(rig,90,h=>h.hp<100))
      await advance(rig,Infinity)
      assert.equal((await state(rig)).runs,legacy.runs+1)
      await snap(rig,'full-result')
    }
    await rig.keyboard.up('w')
    log('PASS configuration '+id)
  }
  await rig.close()
  { const phone=await open(390,844,true)
  await click(phone,'garage')
  await click(phone,'tab-turret')
  await snap(phone,'mobile-garage')
  await phone.setViewportSize({width:844,height:390})
  await phone.waitForTimeout(300)
  await snap(phone,'mobile-landscape')
  await phone.close() }
  if(process.env.MODULES_ONLY){assert.deepEqual(errors,[]);await browser.close();writeFileSync('evidence/v3/modules.txt',report.join('\n'));process.exit(0)}
  const page = await open(1080, 608)
  await snap(page, 'menu')
  await click(page, 'settings')
  await click(page, 'sound')
  assert.equal((await state(page)).sound, false)
  await click(page, 'menu')
  await click(page, 'garage')
  assert(await page.locator('[data-action=buy]').isDisabled())
  await click(page, 'start')
  await page.keyboard.down('ArrowUp')
  const moving = await advance(page, 6)
  await page.keyboard.up('ArrowUp')
  await page.keyboard.press('Escape')
  assert.equal((await tick(page)).screen, 'pause')
  await click(page, 'resume')
  assert.equal(Number(await page.locator('#meters').textContent()), moving.m)
  for (const key of ['ArrowDown', 's', 'a', 'd']) {
    await page.keyboard.down(key)
    const hud = await tick(page)
    if (key === 'ArrowDown' || key === 's') assert(hud.speed < moving.speed)
    await page.keyboard.up(key)
  }
  await click(page, 'pause')
  await click(page, 'start')
  assert.equal(Number(await page.locator('#meters').textContent()), 0)
  log('PASS settings, mute, disabled purchase, keyboard, pause, resume, restart')
  for (let i = 1; i <= 4; i++) {
    await page.keyboard.down('w')
    if (i === 1) {
      await snap(page, 'zombies', await advance(page, 10))
      await page.keyboard.press('F3')
      const debug = await advance(page, 17, (h) => h.kills > 0)
      assert(await page.locator('#colliders').isVisible())
      await snap(page, 'ragdoll-f3', debug)
      await page.keyboard.press('F3')
      assert(await page.locator('#colliders').isHidden())
      await snap(page, 'crate', await advance(page, 35, (h) => Number(h.broken) > 0))
    }
    if (i === 4) {
      const flight = await advance(page, 194, h=>h.airborne==='true')
      assert.equal(flight.airborne, 'true')
      await snap(page, 'flight', flight)
      await snap(page, 'landing', await advance(page, flight.m+1, (h) => h.airborne === 'false'))
      await snap(page, 'horde', await advance(page, 217, (h) => h.kills >= flight.kills))
      await snap(page, 'industrial', await advance(page, 320))
      const damage = await advance(page, 400)
      assert(damage.hp < 100)
      await snap(page, 'damage', damage)
      await advance(page, 460)
      await page.keyboard.down('x')
      const boosting = await tick(page, 100)
      assert.equal(boosting.boosting, 'true')
      assert(boosting.charge < 100)
      await snap(page, 'boost', boosting)
      await snap(page, 'approach', await advance(page, 479))
    }
    await advance(page, Infinity)
    await page.keyboard.up('w')
    if (i === 4) await page.keyboard.up('x')
    const p = await state(page)
    assert.equal(p.runs, i)
    assert.equal(p.level, i)
    assert.equal(p.wins, i === 4 ? 1 : 0)
    assert.equal(
      await page
        .locator('.results h2')
        .innerText()
        .then((s) => s.toLowerCase()),
      i === 4 ? 'финиш!' : 'бак пуст',
    )
    log('PASS run ' + i + ' ' + JSON.stringify(p))
    await snap(page, i === 4 ? 'finish' : 'empty-' + i)
    if (i === 4) break
    await click(page, 'garage')
    if (i === 1) await snap(page, 'garage')
    await click(page, 'buy')
    const bought = await state(page)
    assert.equal(bought.level, i + 1)
    assert(bought.money < p.money)
    await page.reload()
    await ready(page)
    assert.deepEqual(await state(page), bought)
    await click(page, 'start')
  }
  await click(page, 'start')
  await page.locator('#tank').waitFor()
  log('PASS replay and reload persistence')
  await page.keyboard.down('w')
  await advance(page, 2)
  await page.evaluate(() =>
    document.querySelector('#game').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext(),
  )
  await page.getByText(/Связь с видеокартой потеряна/).waitFor()
  log('PASS WebGL context loss in motion')
  await page.close()
  const mobile = await open(390, 844, true)
  await snap(mobile, 'portrait')
  await click(mobile, 'garage')
  await snap(mobile, 'phone-shop')
  await click(mobile, 'start')
  const cdp = await mobile.context().newCDPSession(mobile)
  async function press(...names) {
    const touchPoints = []
    for (const name of names) {
      const b = await mobile.locator('[data-pedal=' + name + ']').boundingBox()
      assert(b, 'Missing pedal ' + name)
      touchPoints.push({ id: touchPoints.length + 1, x: b.x + b.width / 2, y: b.y + b.height / 2 })
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints })
    assert.deepEqual(
      await mobile.locator('.held').evaluateAll((els) => els.map((el) => el.dataset.pedal).sort()),
      names.sort(),
    )
  }
  async function lift() {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    assert.equal(await mobile.locator('.held').count(), 0)
  }
  await press('gas', 'up', 'boost')
  const phone = await advance(mobile, 9)
  assert(phone.charge < 100)
  await snap(mobile, 'phone-race', phone)
  await lift()
  await press('brake', 'down')
  for (let i = 0; i < 4; i++) await tick(mobile)
  assert(Number(await mobile.locator('#speed').textContent()) < phone.speed - 7)
  await lift()
  await mobile.setViewportSize({ width: 844, height: 390 })
  await mobile.waitForTimeout(250)
  for(let i=0;i<8;i++) await tick(mobile,33)
  assert(await mobile.evaluate(()=>document.querySelector('#game').width>document.querySelector('#game').height))
  await snap(mobile, 'landscape')
  log('PASS mobile multitouch, boost, brake, release and rotation')
  await mobile.close()
  const noGL = await browser.newPage()
  monitor(noGL)
  await noGL.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null
  })
  await noGL.goto(url)
  await noGL.getByText(/нужен WebGL 2/).waitFor()
  log('PASS WebGL unavailable message')
  assert.deepEqual(errors, [])
  log('PASS no JS exceptions or console errors')
} catch (error) {
  log('FAIL ' + error.message.split('\n')[0])
  throw error
} finally {
  if (errors.length) log(JSON.stringify(errors))
  writeFileSync('evidence/v3/browser.txt', report.join('\n') + '\n')
  await browser.close()
}
