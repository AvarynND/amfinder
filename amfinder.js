'use strict'

const fs = require('node:fs')

const AUTHOR = 'AvarynDev'
const TIKWM_API = 'https://www.tikwm.com/api'
const YOUTUBE_API = 'https://www.youtube.com/youtubei/v1'
const YOUTUBE_KEY = 'AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8'
const YOUTUBE_CLIENT = { clientName: 'WEB', clientVersion: '2.20250312.04.00', hl: 'id' }

const CORE_TERMS = [
  'presetalightmotion',
  'alightmotionpreset',
  'alightmotion',
  'alight creative',
  'alight',
  'amprem',
]

const BROAD_TERMS = [
  'preset',
  'xml',
  '5mb',
  '5gb',
  'am prem',
  'amp',
  'salin tautan',
]

const REPLY_TERMS = ['preset', 'alight', 'am ', 'xml']
const FILE_HOSTS = ['drive.google.com', 'mediafire.com', 'mega.nz', 'mega.co', 'dropbox.com', 'pastebin.com', 'github.com']
const AM_CONTEXT = /\b(alight\s*motion|preset|xml|am\s*link|shake|cc\b|template|editing\s*pack)\b/i
const URL_PATTERN = /https?:\/\/[^\s<>"')\]]+|www\.[^\s<>"')\]]+|(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s<>"')\]]*)?/gi

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function decodeEntities(value) {
  return String(value || '')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
}

function walk(value, visit) {
  if (!value || typeof value !== 'object') return
  visit(value)
  for (const child of Object.values(value)) walk(child, visit)
}

function requestJson(url, options = {}, timeout = 20000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeout)
  return fetch(url, { ...options, signal: controller.signal })
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return response.json()
    })
    .finally(() => clearTimeout(timer))
}

function normalizeUrl(raw) {
  let value = raw.replace(/[.,;:!?…]+$/, '')
  if (/^www\./i.test(value) || /^[a-z0-9-]+(\.[a-z0-9-]+)+\//i.test(value)) value = `https://${value}`
  try {
    return new URL(value).toString()
  } catch {
    return null
  }
}

function extractCandidates(text) {
  const source = decodeEntities(text)
  const candidates = []
  for (const match of source.matchAll(URL_PATTERN)) {
    const url = normalizeUrl(match[0])
    if (!url || /^https?:\/\/t\.(co|me)(\/|$)/i.test(url)) continue
    const start = match.index || 0
    const end = start + match[0].length
    candidates.push({
      url,
      context: source.slice(Math.max(0, start - 120), Math.min(source.length, end + 120)).replace(/\s+/g, ' ').trim(),
    })
  }
  return candidates
}

function extractLinks(text) {
  return extractCandidates(text).map((item) => item.url)
}

function classifyLink(url, context) {
  let host = ''
  let path = ''
  try {
    const parsed = new URL(url)
    host = parsed.hostname.replace(/^www\./i, '').toLowerCase()
    path = parsed.pathname + parsed.search
  } catch {
    return null
  }

  if (url.toLowerCase().includes('alight') || host === 'alight.link' || host === 'alightmotion.com') {
    return { type: '5mb', confident: true }
  }

  const hasFileExtension = /\.(xml|zip|json)(?=[?#/]|$)/i.test(path)
  const isKnownHost = FILE_HOSTS.some((name) => host === name || host.endsWith(`.${name}`))

  if (host === 'drive.google.com') return { type: 'xml', confident: true }
  if (host === 'mediafire.com' && /\/file\//.test(url)) return { type: 'xml', confident: true }
  if (isKnownHost && hasFileExtension) return { type: 'xml', confident: true }
  if (hasFileExtension && !isKnownHost) return { type: 'xml', confident: false }
  if (isKnownHost && AM_CONTEXT.test(context)) return { type: 'xml', confident: false }

  if (/\.(mp3|m4a|wav|ogg)(\?|$)/i.test(path)) return { type: 'sound', confident: true }
  if (/\.(ttf|otf|woff2?)(\?|$)/i.test(path)) return { type: 'font', confident: true }

  return null
}

function canonicalKey(url) {
  try {
    const parsed = new URL(url)
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase()
    if (host === 'drive.google.com') {
      const id = parsed.pathname.match(/\/d\/([^/]+)/)?.[1] || parsed.searchParams.get('id')
      if (id) return `gdrive:${id}`
    }
    return `${host}${parsed.pathname.replace(/\/$/, '')}${parsed.search}`.toLowerCase()
  } catch {
    return url.toLowerCase()
  }
}

function contextOf(texts) {
  const joined = texts.join(' ').toLowerCase()
  const matched = [...CORE_TERMS, ...BROAD_TERMS].filter((term) => joined.includes(term))
  const core = CORE_TERMS.some((term) => joined.includes(term))
  return { level: core ? 'core' : 'broad', matched }
}

function collectLinks(sources) {
  const presetLinks = []
  const otherLinks = []
  const seen = new Set()

  for (const source of sources) {
    for (const candidate of extractCandidates(source.text)) {
      const key = canonicalKey(candidate.url)
      if (seen.has(key)) continue
      seen.add(key)

      const classification = classifyLink(candidate.url, candidate.context)
      if (classification?.confident) {
        presetLinks.push({
          type: classification.type,
          url: candidate.url,
          source: source.source,
          detail: source.detail,
          verified: true,
          snippet: candidate.context,
        })
      } else {
        otherLinks.push({
          url: candidate.url,
          source: source.source,
          detail: source.detail,
          snippet: candidate.context,
        })
      }
    }
  }

  return { presetLinks, otherLinks, context: contextOf(sources.map((source) => source.text)) }
}

function buildResult(platform, details, sources, scanned) {
  const links = collectLinks(sources)
  return {
    author: AUTHOR,
    platform,
    ok: true,
    found: links.presetLinks.length > 0,
    ...links,
    scanned,
    ...details,
  }
}

async function tikwm(path, params) {
  const query = new URLSearchParams(params)
  const data = await requestJson(`${TIKWM_API}${path}?${query}`)
  if (data.code !== 0) throw new Error(data.msg || `TikWM code ${data.code}`)
  return data.data || {}
}

async function fetchCreatorBio(uniqueId) {
  try {
    const data = await tikwm('/user/info', { unique_id: uniqueId })
    const user = data.user || {}
    return {
      signature: user.signature || '',
      bioLink: user.bioLink?.link || '',
      checked: true,
    }
  } catch {
    return { signature: '', bioLink: '', checked: false }
  }
}

async function fetchTiktokReply(comment, videoId) {
  const data = await tikwm('/comment/reply', { video_id: videoId, comment_id: comment.id, count: 50, cursor: 0 })
  return (data.comments || []).map((reply) => ({
    text: `${reply.text || ''}\n${reply.user?.signature || ''}`,
    source: 'reply',
    detail: reply.user?.unique_id ? `@${reply.user.unique_id}` : '',
  }))
}

async function fetchTiktokComments(key, videoId, maxComments, includeReplies) {
  const comments = []
  let cursor = 0

  for (let page = 0; page < 10 && comments.length < maxComments; page++) {
    const data = await tikwm('/comment/list', { url: key, count: 50, cursor })
    const batch = data.comments || []
    comments.push(...batch)
    if (!data.hasMore || !batch.length || data.cursor === cursor) break
    cursor = data.cursor
    await sleep(250)
  }

  const selected = comments.slice(0, maxComments)
  const replies = []
  if (includeReplies) {
    let scanned = 0
    for (const comment of selected) {
      if (scanned >= 10) break
      const text = `${comment.text || ''} ${comment.user?.signature || ''}`.toLowerCase()
      if (!comment.reply_total || !comment.id || !REPLY_TERMS.some((term) => text.includes(term))) continue
      scanned++
      replies.push(...(await fetchTiktokReply(comment, videoId)))
      await sleep(200)
    }
  }

  const sources = [
    ...selected.map((comment) => ({
      text: `${comment.text || ''}\n${comment.user?.signature || ''}`,
      source: 'comment',
      detail: comment.user?.unique_id ? `@${comment.user.unique_id}` : '',
    })),
    ...replies,
  ]

  return { sources, count: selected.length, replyCount: replies.length }
}

async function scrapeTiktok(input, options) {
  const key = String(input || '').match(/(\d{15,20})/)?.[1] || String(input || '').trim()
  if (!key) throw new Error('URL atau video ID TikTok tidak valid')

  const video = await tikwm('/', { url: key, hd: 0 })
  const author = video.author || {}
  const bio = author.unique_id ? await fetchCreatorBio(author.unique_id) : { signature: '', bioLink: '', checked: false }
  const comments = await fetchTiktokComments(key, video.id || key, options.maxComments, options.includeReplies)

  const sources = [
    ...(video.title ? [{ text: video.title, source: 'description', detail: '' }] : []),
    ...(bio.signature || bio.bioLink
      ? [{ text: `${bio.signature}\n${bio.bioLink}`, source: 'bio', detail: author.unique_id ? `@${author.unique_id}` : '' }]
      : []),
    ...comments.sources,
  ]

  return buildResult('tiktok', {
    videoId: video.id || key,
    videoUrl: `https://www.tiktok.com/@${author.unique_id || ''}/video/${video.id || key}`,
    video: {
      id: video.id,
      description: video.title,
      createTime: video.create_time,
      stats: video.stats,
      cover: video.cover,
      play: video.play,
      region: video.region,
      music: video.music_info,
    },
    authorDetail: {
      uniqueId: author.unique_id,
      nickname: author.nickname,
      avatar: author.avatar,
      bio: bio.signature,
      bioLink: bio.bioLink,
    },
  }, sources, {
    description: !!video.title,
    bioChecked: bio.checked,
    comments: comments.count,
    replies: comments.replyCount,
  })
}

async function youtubePost(path, body) {
  const endpoint = `${YOUTUBE_API}/${path}?key=${YOUTUBE_KEY}&prettyPrint=false`
  return requestJson(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

function findContinuationToken(root) {
  let token = null
  walk(root, (node) => {
    if (!token && node.continuationCommand?.token && /comments-section/.test(node.invalidationGroupId || '')) {
      token = node.continuationCommand.token
    }
  })
  if (!token) {
    walk(root, (node) => {
      if (!token && node.continuationCommand?.token) token = node.continuationCommand.token
    })
  }
  return token
}

function extractYoutubeDescription(nextData) {
  const texts = []
  walk(nextData.contents, (node) => {
    if (Array.isArray(node.runs) && node.runs.every((run) => typeof run.text === 'string')) {
      texts.push(node.runs.map((run) => run.text).join(''))
    }
    if (typeof node.simpleText === 'string') texts.push(node.simpleText)
  })
  return texts
}

function extractYoutubeOwner(nextData) {
  let owner = ''
  walk(nextData.contents, (node) => {
    if (!owner && node.videoOwnerRenderer?.title?.runs) {
      owner = node.videoOwnerRenderer.title.runs.map((run) => run.text).join('')
    }
  })
  return owner
}

async function fetchYoutubeComments(nextData, context, maxComments) {
  const comments = []
  let continuation = findContinuationToken(nextData)

  for (let page = 0; page < 4 && continuation && comments.length < maxComments; page++) {
    const response = await youtubePost('next', { continuation, context })
    walk(response, (node) => {
      const payload = node.commentEntityPayload
      if (!payload?.properties?.content?.content) return
      comments.push({
        text: payload.properties.content.content,
        source: 'comment',
        detail: payload.author?.channelHandle || payload.author?.displayName || '',
      })
    })
    continuation = findContinuationToken(response)
    if (continuation) await sleep(250)
  }

  return comments
}

function youtubeVideoId(input) {
  const value = String(input || '').trim()
  return value.match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([A-Za-z0-9_-]{11})/)?.[1]
    || (/^[A-Za-z0-9_-]{11}$/.test(value) ? value : '')
}

async function scrapeYoutube(input, options) {
  const videoId = youtubeVideoId(input)
  if (!videoId) throw new Error('URL YouTube tidak valid')

  const context = { client: { ...YOUTUBE_CLIENT } }
  const nextData = await youtubePost('next', { videoId, context })
  context.client.visitorData = nextData.responseContext?.visitorData

  const descriptionParts = extractYoutubeDescription(nextData)
  const title = nextData.contents?.twoColumnWatchNextResults?.results?.results?.contents?.[0]?.videoPrimaryInfoRenderer?.title?.runs?.map((run) => run.text).join('') || ''
  const author = extractYoutubeOwner(nextData)
  const description = descriptionParts.filter((part) => part !== title).join('\n')

  const sources = [{ text: `${title}\n${description}`, source: 'description', detail: '' }]
  const comments = options.includeReplies === false
    ? []
    : await fetchYoutubeComments(nextData, context, options.maxComments)
  sources.push(...comments)

  return buildResult('youtube', {
    videoId,
    videoUrl: `https://www.youtube.com/watch?v=${videoId}`,
    video: { id: videoId, title, description, author },
    authorDetail: { uniqueId: author },
  }, sources, {
    description: true,
    comments: comments.length,
    replies: 0,
  })
}

function detectPlatform(input) {
  const value = String(input || '').trim()
  if (/youtube\.com|youtu\.be/i.test(value) || /^[A-Za-z0-9_-]{11}$/.test(value)) return 'youtube'
  return 'tiktok'
}

async function find(input, options = {}) {
  const settings = {
    maxComments: options.maxComments ?? 100,
    includeReplies: options.includeReplies !== false,
  }
  if (detectPlatform(input) === 'youtube') return scrapeYoutube(input, settings)
  return scrapeTiktok(input, settings)
}

async function main() {
  const url = process.argv[2]
  if (!url) {
    console.error(JSON.stringify({ author: AUTHOR, error: 'Usage: node amfinder.js <tiktok|youtube-url> [out.json]' }, null, 2))
    process.exit(1)
  }
  const result = await find(url)
  if (process.argv[3]) fs.writeFileSync(process.argv[3], JSON.stringify(result, null, 2))
  console.log(JSON.stringify(result, null, 2))
}

module.exports = {
  AUTHOR,
  find,
  detectPlatform,
  extractCandidates,
  extractLinks,
  classifyLink,
  canonicalKey,
  contextOf,
}

if (require.main === module) {
  main().catch((error) => {
    console.error(JSON.stringify({ author: AUTHOR, error: error.message }, null, 2))
    process.exit(1)
  })
}
