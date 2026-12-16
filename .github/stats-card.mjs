// 生成 README 的 GitHub 统计卡片：profile/stats-light.svg、profile/stats-dark.svg。
// 只读公开数据，Action 自带的 GITHUB_TOKEN 即可。请求失败时直接报错退出，保留旧卡片。
// 本地运行：GITHUB_TOKEN=$(gh auth token) node .github/stats-card.mjs
import { writeFileSync } from 'node:fs'

const USER = process.env.GITHUB_REPOSITORY_OWNER ?? 'Candlest'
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
    langs: ['#2b5c7e', '#64aedb', '#73a854', '#e8ab86', '#b77bb4', '#8b96a1']
  },
  dark: {
    layer: '#1b1f24', track: '#282d34', text: '#e6ebf0', muted: '#99a3ad', primary: '#82bde4',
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
      'User-Agent': 'profile-stats-card',
      ...(token && { Authorization: `Bearer ${token}` })
    }
  })
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status} ${await response.text()}`)
  return response.json()
}

const { followers } = await api(`/users/${USER}`)
const repos = []
for (let page = 1; ; page++) {
  const batch = await api(`/users/${USER}/repos?type=owner&per_page=100&page=${page}`)
  repos.push(...batch.filter((repo) => !repo.fork && !repo.private))
  if (batch.length < 100) break
}
const stars = repos.reduce((sum, repo) => sum + repo.stargazers_count, 0)
const top = repos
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

const W = 640
const PAD = 24
const esc = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function render(color) {
  const barX = 392
  const barMax = 180
  const rowsTop = 34
  const rows = top.map((repo, i) => {
    const y = rowsTop + i * 26
    const width = Math.max(2, Math.round((repo.stargazers_count / top[0].stargazers_count) * barMax))
    const name = repo.name.length > 18 ? repo.name.slice(0, 17) + '…' : repo.name
    return `<text x="230" y="${y + 5}" font-size="15" fill="${color.text}">${esc(name)}</text>
<rect x="${barX}" y="${y - 5}" width="${barMax}" height="10" fill="${color.track}"/><rect x="${barX}" y="${y - 5}" width="${width}" height="10" fill="${color.primary}"/>
<text x="${W - PAD}" y="${y + 5}" text-anchor="end" font-family="${MONO}" font-size="14" fill="${color.text}">${repo.stargazers_count}</text>`
  })
  const barY = 182
  const full = W - PAD * 2
  let x = PAD
  const strip = langs.map(([, size], i) => {
    const width = (size / langTotal) * full
    const rect = `<rect x="${x.toFixed(1)}" y="${barY}" width="${Math.max(1, width - 2).toFixed(1)}" height="10" fill="${color.langs[i]}"/>`
    x += width
    return rect
  })
  const legend = langs.map(([lang, size], i) => {
    const lx = PAD + (i % 3) * 200
    const ly = barY + 34 + Math.floor(i / 3) * 24
    return `<rect x="${lx}" y="${ly - 9}" width="9" height="9" fill="${color.langs[i]}"/><text x="${lx + 17}" y="${ly}" font-size="14" fill="${color.text}">${esc(lang)} <tspan font-family="${MONO}" font-size="13" fill="${color.muted}">${((size / langTotal) * 100).toFixed(1)}%</tspan></text>`
  })
  const H = barY + 34 + Math.ceil(langs.length / 3) * 24 - 2
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" font-family="${SANS}">
<title>${esc(USER)}：${stars} stars，${repos.length} 个公开仓库，${followers} followers</title>
<rect width="${W}" height="${H}" fill="${color.layer}"/>
<text x="${PAD - 3}" y="78" font-size="60" font-weight="300" fill="${color.primary}">${stars}</text>
<text x="${PAD}" y="104" font-size="15" fill="${color.text}">Stars</text>
<text x="${PAD}" y="132" font-family="${MONO}" font-size="13" fill="${color.muted}">${followers} followers</text>
<text x="${PAD}" y="151" font-family="${MONO}" font-size="13" fill="${color.muted}">${repos.length} repos · ${month}</text>
${rows.join('\n')}
${strip.join('')}
${legend.join('\n')}
</svg>
`
}

for (const [theme, color] of Object.entries(THEMES))
  writeFileSync(`profile/stats-${theme}.svg`, render(color))
console.log(`${stars} stars, ${repos.length} repos, ${followers} followers, ${langs.map(([lang]) => lang).join(' ')}`)
