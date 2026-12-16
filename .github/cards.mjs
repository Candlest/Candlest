// 生成 README 的卡片：profile/stats-*.svg（星星与语言）、profile/contributions-*.svg（贡献图）。
// 右侧的“最近文章”卡片由博客构建生成（pure-astro-blog 的 src/lib/latest-card.ts），尺寸与 stats 相同。
// 只读公开数据，Action 自带的 GITHUB_TOKEN 即可。请求失败时直接报错退出，保留旧卡片。
// 本地运行：GITHUB_TOKEN=$(gh auth token) node .github/cards.mjs
import { writeFileSync } from 'node:fs'

const USER = process.env.GITHUB_REPOSITORY_OWNER ?? 'Candlest'
// 星星数计入这些组织的公开仓库（本人是 owner）。自带令牌查不到组织角色，所以手工列出
const ORGS = ['sysu-remajor', 'Robotic-Agent', '0x4C5FFFFF']
const TOP_REPOS = 5
const TOP_LANGS = 6
// 语言统计不计入的语言与仓库（沿用原配置）
const SKIP_LANGS = new Set(['HTML', 'CSS', 'SCSS', 'C', 'ASL', 'SMT', 'LLVM'])
const SKIP_REPOS = new Set([
  'Candlest', 'candlest.github.io.old', 'ai-attack-prompt-lab', 'KEN-modify',
  'Yilong15Pro-fix-keyboard', 'SYSU-SCST-Lab-Report-Template', 'typst-rednote',
  'rigos-template', 'quartz-blog'
])

const THEMES = {
  light: {
    layer: '#f4f6f9', track: '#e8edf2', text: '#161a1d', muted: '#5d6670', primary: '#2b5c7e',
    levels: ['#e3e9ef', '#b9dcf0', '#64aedb', '#3b7ba6', '#233f5b'],
    langs: ['#2b5c7e', '#64aedb', '#73a854', '#e8ab86', '#b77bb4', '#8b96a1']
  },
  dark: {
    layer: '#1b1f24', track: '#282d34', text: '#e6ebf0', muted: '#99a3ad', primary: '#82bde4',
    levels: ['#282d34', '#26475e', '#33708f', '#64aedb', '#b5dcf3'],
    langs: ['#82bde4', '#4a86ad', '#8fc274', '#e8ab86', '#c795c4', '#77828d']
  }
}
const SANS = "'Segoe UI', -apple-system, 'PingFang SC', 'HarmonyOS Sans SC', 'Microsoft YaHei', sans-serif"
const MONO = "ui-monospace, 'SF Mono', Consolas, 'Liberation Mono', monospace"

async function api(path) {
  const token = process.env.GITHUB_TOKEN
  const response = await fetch(`https://api.github.com${path}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'profile-cards',
      ...(token && { Authorization: `Bearer ${token}` })
    }
  })
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status} ${await response.text()}`)
  return response.json()
}

async function contributions() {
  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, 'User-Agent': 'profile-cards' },
    body: JSON.stringify({
      query: `query($login: String!) { user(login: $login) { contributionsCollection { contributionCalendar {
        totalContributions weeks { contributionDays { date weekday contributionLevel } } } } } }`,
      variables: { login: USER }
    })
  })
  const json = await response.json()
  if (!response.ok || json.errors) throw new Error(`graphql: ${JSON.stringify(json.errors ?? json)}`)
  return json.data.user.contributionsCollection.contributionCalendar
}

const { followers } = await api(`/users/${USER}`)
async function publicRepos(path) {
  const result = []
  for (let page = 1; ; page++) {
    const batch = await api(`${path}&per_page=100&page=${page}`)
    result.push(...batch.filter((repo) => !repo.fork && !repo.private))
    if (batch.length < 100) return result
  }
}
// 仓库数和语言只统计个人仓库；星星数含组织
const repos = await publicRepos(`/users/${USER}/repos?type=owner`)
const starred = [...repos]
for (const org of ORGS) starred.push(...(await publicRepos(`/orgs/${org}/repos?type=public`)))
const stars = starred.reduce((sum, repo) => sum + repo.stargazers_count, 0)
const top = starred
  .filter((repo) => repo.stargazers_count > 0)
  .sort((a, b) => b.stargazers_count - a.stargazers_count || a.name.localeCompare(b.name))
  .slice(0, TOP_REPOS)

const bytes = new Map()
for (const repo of repos.filter((repo) => !SKIP_REPOS.has(repo.name)))
  for (const [lang, size] of Object.entries(await api(`/repos/${repo.full_name}/languages`)))
    if (!SKIP_LANGS.has(lang)) bytes.set(lang, (bytes.get(lang) ?? 0) + size)
const langs = [...bytes].sort((a, b) => b[1] - a[1]).slice(0, TOP_LANGS)
const langTotal = langs.reduce((sum, [, size]) => sum + size, 0)

// 只写到月份：数字不变时每月也有一次提交，避免仓库 60 天无活动后定时任务被 GitHub 停用
const month = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit' }).format(new Date())

const esc = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
// gap：底部留空，README 里作为与下一张卡片的缝
const svg = (width, height, color, title, body, gap = 0) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height + gap}" viewBox="0 0 ${width} ${height + gap}" role="img" font-family="${SANS}">
<title>${esc(title)}</title>
<rect width="${width}" height="${height}" fill="${color.layer}"/>
${body}
</svg>
`

function renderStats(color) {
  const W = 420
  const PAD = 22
  const full = W - PAD * 2
  const barX = 176
  const barMax = 184
  const rows = top.map((repo, i) => {
    const y = 104 + i * 23
    const width = Math.max(2, Math.round((repo.stargazers_count / top[0].stargazers_count) * barMax))
    const short = repo.name.replace(/\.github\.io$/, '')
    const name = short.length > 18 ? short.slice(0, 17) + '…' : short
    return `<text x="${PAD}" y="${y + 5}" font-size="14" fill="${color.text}">${esc(name)}</text>
<rect x="${barX}" y="${y - 4}" width="${barMax}" height="8" fill="${color.track}"/><rect x="${barX}" y="${y - 4}" width="${width}" height="8" fill="${color.primary}"/>
<text x="${W - PAD}" y="${y + 5}" text-anchor="end" font-family="${MONO}" font-size="13" fill="${color.text}">${repo.stargazers_count}</text>`
  })
  const barY = 222
  let x = PAD
  const strip = langs.map(([, size], i) => {
    const width = (size / langTotal) * full
    const rect = `<rect x="${x.toFixed(1)}" y="${barY}" width="${Math.max(1, width - 2).toFixed(1)}" height="8" fill="${color.langs[i]}"/>`
    x += width
    return rect
  })
  const legend = langs.map(([lang, size], i) => {
    const lx = PAD + (i % 3) * 131
    const ly = barY + 30 + Math.floor(i / 3) * 22
    return `<rect x="${lx}" y="${ly - 8}" width="8" height="8" fill="${color.langs[i]}"/><text x="${lx + 14}" y="${ly}" font-size="12.5" fill="${color.text}">${esc(lang)} <tspan font-family="${MONO}" font-size="11.5" fill="${color.muted}">${Math.round((size / langTotal) * 100)}%</tspan></text>`
  })
  return svg(W, 300, color, `${USER}：${stars} stars，${repos.length} 个公开仓库，${followers} followers`,
    `<text x="${PAD - 2}" y="66" font-size="52" font-weight="300" fill="${color.primary}">${stars}<tspan dx="8" font-size="15" font-weight="400" fill="${color.text}">Stars</tspan></text>
<text x="${W - PAD}" y="46" text-anchor="end" font-family="${MONO}" font-size="12" fill="${color.muted}">${followers} followers</text>
<text x="${W - PAD}" y="64" text-anchor="end" font-family="${MONO}" font-size="12" fill="${color.muted}">${repos.length} repos · ${month}</text>
${rows.join('\n')}
${strip.join('')}
${legend.join('\n')}`, 4)
}

const LEVELS = ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE']
const calendar = await contributions()

function renderContributions(color) {
  const W = 844
  const STEP = 15
  const left = Math.round((W - calendar.weeks.length * STEP + 3) / 2)
  const gridTop = 66
  const cells = calendar.weeks.flatMap((week, x) =>
    week.contributionDays.map(
      (day) =>
        `<rect x="${left + x * STEP}" y="${gridTop + day.weekday * STEP}" width="12" height="12" fill="${color.levels[LEVELS.indexOf(day.contributionLevel)]}"/>`
    )
  )
  // 月份标在该月第一个整周上；离上一个标签太近时不写
  let last = -9
  let previous = ''
  const months = calendar.weeks.flatMap((week, x) => {
    const current = week.contributionDays[0].date.slice(5, 7)
    const changed = current !== previous
    previous = current
    if (!changed || x - last < 3 || x > calendar.weeks.length - 2) return []
    last = x
    return `<text x="${left + x * STEP}" y="${gridTop - 9}" font-family="${MONO}" font-size="11" fill="${color.muted}">${current}</text>`
  })
  return svg(W, 190, color, `最近一年 ${calendar.totalContributions} 次贡献`,
    `<text x="${left}" y="33" font-size="18" font-weight="300" fill="${color.text}">${calendar.totalContributions.toLocaleString('en-US')} contributions</text>
<text x="${W - left}" y="32" text-anchor="end" font-family="${MONO}" font-size="12" fill="${color.muted}">last 12 months</text>
${months.join('')}
${cells.join('')}`)
}

for (const [theme, color] of Object.entries(THEMES)) {
  writeFileSync(`profile/stats-${theme}.svg`, renderStats(color))
  writeFileSync(`profile/contributions-${theme}.svg`, renderContributions(color))
}
console.log(`${stars} stars, ${repos.length} repos, ${followers} followers, ${calendar.totalContributions} contributions`)
