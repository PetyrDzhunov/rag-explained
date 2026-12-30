/**
 * Opens the built page in a real browser, asks a new question with the real models, and checks the result.
 * Usage: npm run build && npm run test:e2e [-- https://deployed.example]
 */
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { preview } from 'vite'

const server = process.argv[2] ? null : await preview({ preview: { port: 4199 } })
const url = process.argv[2] ?? 'http://localhost:4199/'
const proxy = process.env.HTTPS_PROXY
const browser = await chromium.launch({ proxy: proxy ? { server: proxy, bypass: 'localhost' } : undefined })
const context = await browser.newContext({ viewport: { width: 1360, height: 900 } })
if (process.env.LOCAL_RUNTIME) {
  // For networks that block the CDN: serve the same pinned files from node_modules.
  await context.route('https://cdn.jsdelivr.net/npm/onnxruntime-web*/dist/*', async (route) => {
    const file = new URL(route.request().url()).pathname.split('/').pop()
    await route.fulfill({ body: await readFile(`node_modules/onnxruntime-web/dist/${file}`), contentType: file.endsWith('.wasm') ? 'application/wasm' : 'text/javascript', headers: { 'access-control-allow-origin': '*' } })
  })
}
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
const check = (ok, what) => { console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) process.exitCode = 1 }
const top = () => page.locator('ol[aria-label="Re-ranked"] .cell').first().innerText()

try {
  await page.goto(url)
  await page.waitForSelector('.flow')
  check((await page.locator('.flow-body ol').count()) === 4, 'saved run shows four stages')

  await page.getByRole('button', { name: /banana bread/ }).click()
  check(await page.getByText('don’t seem to cover that').isVisible(), 'an off-topic question is refused')

  const question = 'What is reciprocal rank fusion?'
  await page.getByLabel(/^Ask about/).fill(question)
  await page.getByRole('button', { name: 'Ask', exact: true }).click()
  await page.getByText(/^Ran in your browser/).waitFor({ timeout: 180_000 })
  console.log('    ', await page.locator('.status').first().innerText())
  check((await page.locator('.asked').innerText()) === question, 'the new question is shown')
  check(/rank fusion|RRF/i.test(await top()), `top passage is about the topic: ${(await top()).split('\n').slice(0, 2).join(' ')}`)
  check((await page.locator('blockquote mark').innerText()).length > 20, `answer: ${await page.locator('blockquote mark').innerText()}`)

  const t = Date.now()
  await page.getByLabel(/^Ask about/).fill('Who won the football world cup in 1998?')
  await page.keyboard.press('Enter')
  await page.getByText('don’t seem to cover that').waitFor({ timeout: 60_000 })
  check(true, `second question took ${((Date.now() - t) / 1000).toFixed(1)} s, and was refused`)

  await page.setViewportSize({ width: 390, height: 844 })
  check((await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, 'no sideways scrolling on a phone')
  check(errors.length === 0, `no script errors ${errors.join('; ')}`)
} catch (e) {
  console.log(await page.locator('.status').first().innerText().catch(() => ''), errors)
  console.error(e.message); process.exitCode = 1
} finally {
  await browser.close()
  await server?.close()
}
process.exit()
